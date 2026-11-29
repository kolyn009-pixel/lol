"""Read-only helpers for the Journal teacher cabinet.

GET /api/teacher/group/unpaid: who has not paid for upcoming group lessons.

Status per participant comes from group_finance.financial_status_for_lesson, the same check
that blocks access when a group lesson starts. Nothing is written except idempotent schema setup.
"""
from __future__ import annotations
from datetime import timedelta
import database
from web_backend import group_finance, teacher_portal

DAYS_AHEAD = 14
DAYS_BACK = 7
TTL = 30.0
FINAL = ('CANCELLED', 'COMPLETED')


def build(now=None):
    if now is None:
        _, now = teacher_portal._teacher_now()
    start = (now - timedelta(days=DAYS_BACK)).isoformat(timespec='seconds')
    end = (now + timedelta(days=DAYS_AHEAD)).isoformat(timespec='seconds')
    conn = database.connect()
    try:
        if not conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='group_lessons'").fetchone():
            return {'items': [], 'total_amount': 0}
        cols = {r[1] for r in conn.execute('PRAGMA table_info(group_lesson_participants)').fetchall()}
        rsvp = "AND COALESCE(p.rsvp_status,'UNKNOWN')<>'NOT_GOING'" if 'rsvp_status' in cols else ''
        rows = conn.execute(
            "SELECT l.id lesson_id,l.group_id,l.start_time,l.status,g.name group_name,g.subject,p.user_id,u.name "
            "FROM group_lessons l JOIN study_groups g ON g.id=l.group_id "
            "JOIN group_lesson_participants p ON p.lesson_id=l.id JOIN users u ON u.id=p.user_id "
            "WHERE l.start_time>=? AND l.start_time<? AND COALESCE(l.status,'') NOT IN (%s) "
            "AND p.attendance_status='EXPECTED' %s ORDER BY l.start_time,u.name COLLATE NOCASE"
            % (','.join('?' * len(FINAL)), rsvp),
            (start, end) + FINAL).fetchall()
    finally:
        conn.close()
    items, total = [], 0
    for r in rows:
        try:
            st = group_finance.financial_status_for_lesson(int(r['lesson_id']), int(r['user_id']))
        except ValueError:
            continue
        if st.get('covered'):
            continue
        price = int(st.get('price_per_lesson') or 0)
        total += price
        items.append({'lesson_id': int(r['lesson_id']), 'group_id': int(r['group_id']), 'group_name': r['group_name'],
                      'subject': r['subject'], 'start_time': r['start_time'], 'user_id': int(r['user_id']),
                      'name': r['name'], 'price': price})
    return {'items': items, 'total_amount': total}


def unpaid(teacher_id=0):
    return teacher_portal._cached(('group-unpaid', int(teacher_id or 0)), TTL, build)


def balances():
    """GET /api/teacher/finance/balances: lessons left on active packages per student, one query.

    Same rule as finance_reporting.student_finance: sum of max(0, total-used) over ACTIVE packages."""
    conn = database.connect()
    try:
        if not conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='lesson_packages'").fetchone():
            return {'items': {}}
        rows = conn.execute("SELECT user_id,SUM(MAX(0,COALESCE(lessons_total,0)-COALESCE(lessons_used,0))) n FROM lesson_packages "
                            "WHERE UPPER(COALESCE(status,''))='ACTIVE' GROUP BY user_id").fetchall()
    finally:
        conn.close()
    return {'items': {str(int(r['user_id'])): int(r['n'] or 0) for r in rows}}


def pay_hint(user_id):
    """GET /api/teacher/finance/pay-hint?user_id=: what to suggest when marking a payment (read-only).

    last_lessons_count — size of the student's latest confirmed payment, so the usual package is one tap away."""
    uid = int(user_id)
    conn = database.connect()
    try:
        row = conn.execute("SELECT lessons_count,total_amount FROM payments WHERE user_id=? AND status='PAID' "
                           "AND COALESCE(lessons_count,0) BETWEEN 1 AND 100 ORDER BY id DESC LIMIT 1", (uid,)).fetchone()
        left = 0
        if conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='lesson_packages'").fetchone():
            left = int(conn.execute("SELECT COALESCE(SUM(MAX(0,COALESCE(lessons_total,0)-COALESCE(lessons_used,0))),0) FROM lesson_packages "
                                    "WHERE user_id=? AND UPPER(COALESCE(status,''))='ACTIVE'", (uid,)).fetchone()[0] or 0)
    finally:
        conn.close()
    return {'user_id': uid, 'last_lessons_count': int(row['lessons_count']) if row else None,
            'last_amount': int(row['total_amount'] or 0) if row else None, 'balance_lessons': left}


def group_lessons_range(start, end, limit=400):
    """Group lessons with start_time in [start, end), same fields as /api/teacher/group-lessons."""
    start, end = str(start or '')[:19], str(end or '')[:19]
    if len(start) < 10 or len(end) < 10:
        raise ValueError('invalid_range')
    conn = database.connect()
    try:
        if not conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='group_lessons'").fetchone():
            return {'items': []}
        cols = {r[1] for r in conn.execute('PRAGMA table_info(group_lesson_participants)').fetchall()}
        att = "(SELECT COUNT(*) FROM group_lesson_participants p WHERE p.lesson_id=l.id AND p.attendance_status IN ('PRESENT','LEFT'))" if 'attendance_status' in cols else '0'
        rows = conn.execute(
            "SELECT l.*,g.name group_name,g.subject,g.study_goal,"
            "(SELECT COUNT(*) FROM group_lesson_participants p WHERE p.lesson_id=l.id) participants,"
            + att + " attended FROM group_lessons l JOIN study_groups g ON g.id=l.group_id "
            "WHERE datetime(l.start_time)>=datetime(?) AND datetime(l.start_time)<datetime(?) "
            "ORDER BY datetime(l.start_time) LIMIT ?",
            (start, end, max(1, min(int(limit), 400)))).fetchall()
    finally:
        conn.close()
    return {'items': [dict(r) for r in rows]}
