import os,sys,tempfile,types
d=tempfile.mkdtemp(dir='/tmp');path=os.path.join(d,'t.db')
os.environ['TUTORBOT_TEST_DB']=path;os.environ['TUTORBOT_TEST_DATA_DIR']=d
W=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));sys.path.insert(0,W);os.chdir(W)
fp=types.ModuleType('final_features');fp.__path__=[W+'/final_features'];sys.modules['final_features']=fp
import database
database.TEST_DB_NAME=path;database.set_test_mode(True);database.create_tables()
from final_features import schema as _s;_s.initialize()
from web_backend import teacher_cabinet_extras as X,teacher_portal,group_lessons,group_finance
from datetime import timedelta
F=[]
def check(c,m):print(('PASS ' if c else 'FAIL ')+m);c or F.append(m)
check(X.balances()=={'items':{}},'balances: empty')
group_lessons.ensure_schema();group_finance.ensure_schema()
tz,now=teacher_portal._teacher_now()
r=X.build(now);check(r=={'items':[],'total_amount':0},'unpaid: empty')
a=database.add_telegram_user(9001,'a','Anna',10,'SCHOOL','PHYSICS');b=database.add_telegram_user(9002,'b','Boris',10,'SCHOOL','PHYSICS')
c=database.connect();c.execute('PRAGMA foreign_keys=OFF')
c.execute("INSERT INTO study_groups(name,subject,study_goal,price_per_lesson,created_at,updated_at) VALUES('G1','PHYSICS','OGE',700,'x','x')")
soon=(now+timedelta(days=2)).isoformat(timespec='seconds');far=(now+timedelta(days=30)).isoformat(timespec='seconds')
c.execute("INSERT INTO group_lessons(id,group_id,start_time,end_time,price_per_student,created_at,updated_at) VALUES(1,1,?,?,700,'x','x')",(soon,soon))
c.execute("INSERT INTO group_lessons(id,group_id,start_time,end_time,price_per_student,created_at,updated_at) VALUES(2,1,?,?,700,'x','x')",(far,far))
for lid in (1,2):
    for u in (a,b):c.execute("INSERT INTO group_lesson_participants(lesson_id,user_id,created_at,updated_at) VALUES(?,?,'x','x')",(lid,u))
c.execute("INSERT INTO group_payments(group_id,user_id,payment_kind,group_lesson_id,unit_price,total_amount,status,created_at) VALUES(1,?,'SINGLE',1,700,700,'PAID','x')",(a,))
c.execute("INSERT INTO lesson_packages(user_id,payment_id,study_goal,subject,lessons_total,lessons_used,price_per_lesson,amount_paid,status,created_at) VALUES(?,1,'SCHOOL','PHYSICS',8,3,1000,0,'ACTIVE','x')",(a,))
c.execute("INSERT INTO lesson_packages(user_id,payment_id,study_goal,subject,lessons_total,lessons_used,price_per_lesson,amount_paid,status,created_at) VALUES(?,2,'SCHOOL','PHYSICS',4,4,1000,0,'ACTIVE','x')",(b,))
c.execute("INSERT INTO lesson_packages(user_id,payment_id,study_goal,subject,lessons_total,lessons_used,price_per_lesson,amount_paid,status,created_at) VALUES(?,3,'SCHOOL','PHYSICS',4,0,1000,0,'EXPIRED','x')",(b,))
c.commit();c.close()
r=X.build(now)
check([(i['lesson_id'],i['name']) for i in r['items']]==[(1,'Boris')],'unpaid: only Boris for the lesson in 2 days, paid Anna and far lesson skipped: %s'%r['items'])
check(r['total_amount']==700 and r['items'][0]['price']==700,'unpaid: price from group')
bal=X.balances()['items'];check(bal=={str(a):5,str(b):0},'balances: active packages only: %s'%bal)
h=X.pay_hint(b);check(h['last_lessons_count'] is None and h['balance_lessons']==0,'pay_hint: no paid payments -> no suggestion: %s'%h)
c=database.connect();c.execute('PRAGMA foreign_keys=OFF')
c.execute("INSERT INTO payments(user_id,total_amount,lessons_count,price_per_lesson,status,created_at,study_goal,subject,payment_type,subtotal) VALUES(?,8000,8,1000,'PAID','x','SCHOOL','PHYSICS','CARD',8000)",(a,))
c.execute("INSERT INTO payments(user_id,total_amount,lessons_count,price_per_lesson,status,created_at,study_goal,subject,payment_type,subtotal) VALUES(?,4000,4,1000,'PAID','x','SCHOOL','PHYSICS','CARD',4000)",(a,))
c.execute("INSERT INTO payments(user_id,total_amount,lessons_count,price_per_lesson,status,created_at,study_goal,subject,payment_type,subtotal) VALUES(?,1000,1,1000,'WAITING','x','SCHOOL','PHYSICS','CARD',1000)",(a,))
c.commit();c.close()
h=X.pay_hint(a);check(h['last_lessons_count']==4 and h['last_amount']==4000 and h['balance_lessons']==5,'pay_hint: latest PAID payment, WAITING ignored: %s'%h)
wk=X.group_lessons_range(now.date().isoformat()+'T00:00:00',(now+timedelta(days=7)).date().isoformat()+'T00:00:00')
check([x['id'] for x in wk['items']]==[1] and wk['items'][0]['participants']==2 and wk['items'][0]['group_name']=='G1','range: only lessons in the window: %s'%[x['id'] for x in wk['items']])
allr=X.group_lessons_range(now.date().isoformat()+'T00:00:00',(now+timedelta(days=60)).date().isoformat()+'T00:00:00')
check([x['id'] for x in allr['items']]==[1,2],'range: ordered by start time')
try:X.group_lessons_range('','');check(False,'range: empty bounds rejected')
except ValueError:pass
print('FAILED' if F else 'OK',F);sys.exit(1 if F else 0)
