"""Self-test: multipart parser that replaced cgi.FieldStorage."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from web_backend import multipart_form
pdf = b'%PDF-1.4\n\x00\xff binary \r\n--not-a-boundary\r\n%%EOF'
body = (b'--XyZ\r\nContent-Disposition: form-data; name="title"\r\n\r\n\xd0\x9e\xd0\x93\xd0\xad\r\n'
        b'--XyZ\r\nContent-Disposition: form-data; name="grade"\r\n\r\n9\r\n'
        b'--XyZ\r\nContent-Disposition: form-data; name="file"; filename="\xd0\xb7\xd0\xb0\xd0\xb4\xd0\xb0\xd1\x87\xd0\xb8.pdf"\r\nContent-Type: application/pdf\r\n\r\n' + pdf + b'\r\n'
        b'--XyZ--\r\n')
f = multipart_form.parse(body, 'multipart/form-data; boundary=XyZ')
assert 'file' in f and 'missing' not in f
item = f['file']
assert item.filename == 'задачи.pdf', item.filename
assert item.type == 'application/pdf'
assert item.file.read() == pdf
assert f.getfirst('title') == 'ОГЭ' and f.getfirst('grade') == '9' and f.getfirst('nope', 'd') == 'd'
try:
    multipart_form.parse(b'x', 'application/json'); raise SystemExit('should fail')
except ValueError:
    pass
print('multipart form selftest: OK')
