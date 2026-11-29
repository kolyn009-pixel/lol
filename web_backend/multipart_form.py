"""Minimal multipart/form-data parser replacing cgi.FieldStorage (removed in Python 3.13).

Keeps the small surface the API uses: `'name' in form`, `form['file']` with `.filename`, `.file`, `.type`,
and `form.getfirst(name, default)`.
"""
from __future__ import annotations
import io
from email.parser import BytesParser
from email.policy import HTTP


class Field:
    def __init__(self, name, value, filename=None, content_type=None):
        self.name = name
        self.filename = filename
        self.type = content_type or ('application/octet-stream' if filename else 'text/plain')
        self.value = value
        self.file = io.BytesIO(value if isinstance(value, bytes) else str(value).encode())


class MultipartForm:
    def __init__(self, fields):
        self._fields = {}
        for f in fields:
            self._fields.setdefault(f.name, []).append(f)

    def __contains__(self, name):
        return name in self._fields

    def __getitem__(self, name):
        items = self._fields[name]
        return items[0] if len(items) == 1 else items

    def keys(self):
        return list(self._fields)

    def getfirst(self, name, default=None):
        items = self._fields.get(name)
        if not items:
            return default
        f = items[0]
        if f.filename is not None:
            return f.value
        return f.value.decode('utf-8', 'replace') if isinstance(f.value, bytes) else f.value


def parse(body: bytes, content_type: str) -> MultipartForm:
    if not str(content_type or '').lower().startswith('multipart/form-data'):
        raise ValueError('multipart_required')
    msg = BytesParser(policy=HTTP).parsebytes(b'Content-Type: ' + content_type.encode('latin-1') + b'\r\n\r\n' + body)
    if not msg.is_multipart():
        raise ValueError('multipart_invalid')
    fields = []
    for part in msg.iter_parts():
        if part.get_content_disposition() != 'form-data':
            continue
        name = part.get_param('name', header='content-disposition')
        if not name:
            continue
        filename = part.get_filename()
        payload = part.get_payload(decode=True) or b''
        fields.append(Field(name, payload, filename, part.get_content_type() if filename is not None else None))
    return MultipartForm(fields)
