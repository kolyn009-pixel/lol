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
