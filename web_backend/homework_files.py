"""Photos of a student's homework solution, attached to a submission attempt.

Files live outside the web root under <db dir>/storage/homework_submission_files
(or ADELIA_HOMEWORK_FILES_DIR).  The name on disk is generated here; the user's
filename is kept only as metadata.  The real type is taken from the file bytes,
not from the client header.
"""
from __future__ import annotations

import os
import re
import uuid
from pathlib import Path

import database
from database import connect, now_iso

MAX_BYTES = 10 * 1024 * 1024
MAX_FILES_PER_ATTEMPT = 10
ALLOWED_MIME = {'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic'}
_REL_RE = re.compile(r'^[a-f0-9]{2}/[a-f0-9]{32}\.(jpg|png|webp|heic)$')
_HEIC_BRANDS = {b'heic', b'heix', b'heim', b'heis', b'hevc', b'hevx', b'mif1', b'msf1', b'heif'}


_SCHEMA_READY = set()


def _attempt_still_open(conn, hid, uid, attempt):
    """Inside the write transaction: nobody has submitted this attempt (or a later one) meanwhile."""
    return not conn.execute('SELECT 1 FROM homework_submissions WHERE homework_id=? AND user_id=? AND attempt_number>=? LIMIT 1',
                            (hid, uid, attempt)).fetchone()


def ensure_schema():
    from database import current_db_name
    try:
        key = str(current_db_name())
    except Exception:
        key = None
    if key is not None and key in _SCHEMA_READY:
        return
    _ensure_schema()
    if key is not None:
        _SCHEMA_READY.add(key)


def _ensure_schema():
    conn = connect()
    try:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS homework_submission_files (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                homework_id INTEGER NOT NULL,
                user_id INTEGER NOT NULL,
                attempt_number INTEGER NOT NULL DEFAULT 1,
                path TEXT NOT NULL,
                mime TEXT NOT NULL,
                size INTEGER NOT NULL,
                original_name TEXT,
                created_at TEXT NOT NULL
            )
        """)
        conn.execute("CREATE INDEX IF NOT EXISTS idx_hw_submission_files_attempt ON homework_submission_files(homework_id, user_id, attempt_number)")
        conn.commit()
    finally:
        conn.close()


def _root() -> Path:
    custom = str(os.getenv('ADELIA_HOMEWORK_FILES_DIR') or '').strip()
    root = Path(custom) if custom else Path(database.current_db_name()).resolve().parent / 'storage' / 'homework_submission_files'
    root.mkdir(parents=True, exist_ok=True)
    return root


def sniff_mime(data):
    head = bytes(data[:32])
    if head.startswith(b'\xff\xd8\xff'):
        return 'image/jpeg'
    if head.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'image/png'
    if head[:4] == b'RIFF' and head[8:12] == b'WEBP':
        return 'image/webp'
    if head[4:8] == b'ftyp' and head[8:12] in _HEIC_BRANDS:
        return 'image/heic'
    return None


def _safe_name(value):
    name = os.path.basename(str(value or 'photo').replace('\\', '/')).strip() or 'photo'
    return re.sub(r'[\x00-\x1f"]+', '_', name)[:180]


def _target_attempt(homework_id, user_id):
    from web_backend.assessment import homework_lifecycle
    life = homework_lifecycle(int(homework_id), int(user_id))
    if not life.get('exists'):
        raise PermissionError('homework_not_found')
    if life.get('can_submit'):
        return int(life.get('next_attempt_number') or 1), True
    if life.get('pending_review'):
        # Работа уже у преподавателя: набор фото зафиксирован, менять его нельзя.
        raise ValueError('attempt_closed')
    raise ValueError(life.get('reason') or 'homework_completed')


def strip_metadata(data, mime):
    """Remove EXIF (including GPS) by re-encoding with Pillow, applying orientation first.
    Without Pillow (or for HEIC without a decoder) the original bytes are kept; the student
    cabinet re-encodes photos in the browser before upload, which also drops EXIF."""
    try:
        from PIL import Image, ImageOps
    except Exception:
        return data, mime
    fmt = {'image/jpeg': 'JPEG', 'image/png': 'PNG', 'image/webp': 'WEBP'}.get(mime)
    if not fmt:
        return data, mime
    try:
        import io
        with Image.open(io.BytesIO(data)) as im:
            im = ImageOps.exif_transpose(im)
            if fmt == 'JPEG' and im.mode not in ('RGB', 'L'):
                im = im.convert('RGB')
            out = io.BytesIO()
            im.save(out, fmt, **({'quality': 90} if fmt in ('JPEG', 'WEBP') else {}))
        clean = out.getvalue()
        return (clean, mime) if clean and len(clean) <= MAX_BYTES else (data, mime)
    except Exception:
        return data, mime


def descriptor(row):
    return {'id': int(row['id']), 'url': f"/api/homework-files/{int(row['id'])}", 'name': row['original_name'] or 'photo',
            'mime': row['mime'], 'size': int(row['size'] or 0), 'attempt_number': int(row['attempt_number'] or 1), 'created_at': row['created_at']}


def store(homework_id, user_id, data, original_name=None):
    """Attach one photo to the open (not yet submitted) attempt of the student's own homework."""
    ensure_schema()
    hid, uid = int(homework_id), int(user_id)
    data = bytes(data or b'')
    if not data:
        raise ValueError('file_required')
    if len(data) > MAX_BYTES:
        raise ValueError('file_too_large')
    mime = sniff_mime(data)
    if mime not in ALLOWED_MIME:
        raise ValueError('unsupported_file_type')
    data, mime = strip_metadata(data, mime)
    attempt, _open = _target_attempt(hid, uid)
    root = _root()
    token = uuid.uuid4().hex
    rel = f'{token[:2]}/{token}{ALLOWED_MIME[mime]}'
    blob = root / rel
    conn = connect()
    conn.isolation_level = None
    written = False
    try:
        conn.execute('BEGIN IMMEDIATE')
        if not conn.execute('SELECT 1 FROM homework WHERE id=? AND user_id=?', (hid, uid)).fetchone():
            raise PermissionError('homework_not_found')
        if not _attempt_still_open(conn, hid, uid, attempt):
            raise ValueError('attempt_closed')
        count = conn.execute('SELECT COUNT(*) FROM homework_submission_files WHERE homework_id=? AND user_id=? AND attempt_number=?', (hid, uid, attempt)).fetchone()[0]
        if int(count) >= MAX_FILES_PER_ATTEMPT:
            raise ValueError('too_many_files')
        blob.parent.mkdir(parents=True, exist_ok=True)
        with open(blob, 'xb') as fh:
            fh.write(data)
        written = True
        os.chmod(blob, 0o640)
        cur = conn.execute('INSERT INTO homework_submission_files(homework_id,user_id,attempt_number,path,mime,size,original_name,created_at) VALUES(?,?,?,?,?,?,?,?)',
                           (hid, uid, attempt, rel, mime, len(data), _safe_name(original_name), now_iso()))
        fid = int(cur.lastrowid)
        conn.execute('COMMIT')
    except BaseException:
        try:
            conn.execute('ROLLBACK')
        except Exception:
            pass
        if written:
            try:
                blob.unlink()
            except OSError:
                pass
        raise
    finally:
        conn.close()
    row = get(fid)
    return descriptor(row)


def get(file_id):
    ensure_schema()
    conn = connect()
    try:
        return conn.execute('SELECT * FROM homework_submission_files WHERE id=?', (int(file_id),)).fetchone()
    finally:
        conn.close()


def can_access(auth, row):
    if not auth or not row:
        return False
    role = str(auth.get('role') or '')
    if role == 'teacher':
        return True
    if role == 'student':
        return int(auth.get('id') or 0) == int(row['user_id'])
    if role == 'parent':
        from web_backend.parent_portal import _assert_link
        try:
            _assert_link(int(auth['id']), int(row['user_id']))
            return True
        except (PermissionError, KeyError, TypeError, ValueError):
            return False
    return False


def read(file_id, auth):
    """Return (row, bytes). PermissionError if the caller may not see it, FileNotFoundError if missing."""
    row = get(file_id)
    if not row:
        raise FileNotFoundError('file_not_found')
    if not can_access(auth, row):
        raise PermissionError('forbidden')
    rel = str(row['path'] or '')
    if not _REL_RE.fullmatch(rel):
        raise FileNotFoundError('file_not_found')
    root = _root().resolve()
    blob = (root / rel).resolve()
    if root not in blob.parents or not blob.is_file():
        raise FileNotFoundError('file_not_found')
    return row, blob.read_bytes()


def files_by_attempt(homework_id, user_id=None):
    ensure_schema()
    conn = connect()
    try:
        sql = 'SELECT * FROM homework_submission_files WHERE homework_id=?'
        params = [int(homework_id)]
        if user_id is not None:
            sql += ' AND user_id=?'
            params.append(int(user_id))
        rows = conn.execute(sql + ' ORDER BY attempt_number, id', params).fetchall()
    finally:
        conn.close()
    out = {}
    for r in rows:
        out.setdefault(int(r['attempt_number'] or 1), []).append(descriptor(r))
    return out


def student_list(homework_id, user_id):
    ensure_schema()
    conn = connect()
    try:
        if not conn.execute('SELECT 1 FROM homework WHERE id=? AND user_id=?', (int(homework_id), int(user_id))).fetchone():
            raise PermissionError('homework_not_found')
    finally:
        conn.close()
    try:
        attempt, _open = _target_attempt(homework_id, user_id)
    except ValueError:
        attempt = None
    grouped = files_by_attempt(homework_id, user_id)
    return {'homework_id': int(homework_id), 'current_attempt': attempt, 'max_files': MAX_FILES_PER_ATTEMPT, 'max_bytes': MAX_BYTES,
            'current_files': grouped.get(attempt, []) if attempt else [],
            'attempts': [{'attempt_number': k, 'files': v} for k, v in sorted(grouped.items())]}


def delete(file_id, user_id):
    """A student removes own photo, only while that attempt is still open (not yet submitted)."""
    row = get(file_id)
    if not row or int(row['user_id']) != int(user_id):
        raise PermissionError('file_not_found')
    attempt, _open = _target_attempt(int(row['homework_id']), int(user_id))
    if int(row['attempt_number']) != attempt:
        raise ValueError('attempt_closed')
    conn = connect()
    conn.isolation_level = None
    try:
        conn.execute('BEGIN IMMEDIATE')
        if not _attempt_still_open(conn, int(row['homework_id']), int(user_id), attempt):
            conn.execute('ROLLBACK')
            raise ValueError('attempt_closed')
        conn.execute('DELETE FROM homework_submission_files WHERE id=? AND user_id=?', (int(file_id), int(user_id)))
        conn.execute('COMMIT')
    finally:
        conn.close()
    rel = str(row['path'] or '')
    if _REL_RE.fullmatch(rel):
        try:
            (_root() / rel).unlink()
        except OSError:
            pass
    return {'status': 'ok', 'id': int(file_id)}
