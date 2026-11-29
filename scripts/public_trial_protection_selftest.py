"""Self-test: public trial booking protections (consent, phone, LINKING cap, per-visitor limiter)."""
import os, sys, tempfile
from datetime import datetime, timedelta
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
os.environ['ADELIA_DB_PATH'] = os.path.join(tempfile.mkdtemp(), 'trial.db')
import database
database.create_tables()
from web_backend import public_trial
from web_backend import api as v1

def slot(h):
    s = (datetime.now() + timedelta(days=2)).replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(hours=h)
    return s.isoformat(timespec='seconds'), (s + timedelta(hours=1)).isoformat(timespec='seconds')

def expect_error(code, **kw):
    try:
        public_trial.create(**kw)
    except ValueError as e:
        assert str(e) == code, (code, str(e))
        return
    raise AssertionError('expected ' + code)

base = dict(name='Анна', subject='Физика', grade='9', source='WEB')
a, b = slot(9)
expect_error('consent_required', selected_slot_start=a, selected_slot_end=b, **base)
expect_error('phone_invalid', phone='123', consent=True, selected_slot_start=a, selected_slot_end=b, **base)
r = public_trial.create(phone='+7 900 123-45-67', consent=True, selected_slot_start=a, selected_slot_end=b, **base)
assert r['request_status'] == 'NEW', r
row = public_trial.get(r['request_id'])
assert row['consent_at'], row
expect_error('trial_slot_taken', phone='+7 900 123-45-68', consent=True, selected_slot_start=a, selected_slot_end=b, **base)
for i in range(public_trial.MAX_ACTIVE_LINKING):
    s, e = slot(10 + i)
    assert public_trial.create(consent=True, selected_slot_start=s, selected_slot_end=e, **base)['request_status'] == 'LINKING'
s, e = slot(20)
expect_error('trial_busy', consent=True, selected_slot_start=s, selected_slot_end=e, **base)

# Limiter: buckets and visitors are independent.
assert all(v1._allowed('1.1.1.1', 'auth-code') for _ in range(12))
assert not v1._allowed('1.1.1.1', 'auth-code')
assert v1._allowed('2.2.2.2', 'auth-code')
assert v1._allowed('1.1.1.1', 'trial-status', 45)
class H:  # bare handler without _client_ip
    client_address = ('9.9.9.9', 1)
class P(H):
    def _client_ip(self): return '5.5.5.5'
assert v1.client_ip(H()) == '9.9.9.9' and v1.client_ip(P()) == '5.5.5.5'
print('public trial protection selftest: OK')

# Phone fallback after a LINKING request was created.
linking_id = [r for r in [public_trial.get(i) for i in range(1, 20)] if r and r['status'] == 'LINKING'][0]['id']
try:
    public_trial.attach_phone(linking_id, '12'); raise AssertionError('short phone accepted')
except ValueError as e:
    assert str(e) == 'phone_invalid'
res = public_trial.attach_phone(linking_id, '+7 (900) 111-22-33')
assert res['request_status'] == 'NEW' and public_trial.get(linking_id)['phone'] == '+7 (900) 111-22-33'
assert public_trial.attach_phone(linking_id, '+7 900 111-22-33')['request_status'] == 'NEW'  # повтор не ломается
print('phone fallback: OK')
