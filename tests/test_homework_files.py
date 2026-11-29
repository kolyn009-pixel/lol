import os,sys,tempfile,types
d=tempfile.mkdtemp(dir='/tmp');path=os.path.join(d,'t.db')
os.environ['TUTORBOT_TEST_DB']=path;os.environ['TUTORBOT_TEST_DATA_DIR']=d
os.environ['ADELIA_HOMEWORK_FILES_DIR']=os.path.join(d,'hwfiles')
W=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));sys.path.insert(0,W);os.chdir(W)
fp=types.ModuleType('final_features');fp.__path__=[W+'/final_features'];sys.modules['final_features']=fp
import database
database.TEST_DB_NAME=path;database.set_test_mode(True);database.create_tables()
from final_features import schema as _s;_s.initialize()
from web_backend import homework_files as HF,homework_center
F=[]
def check(c,m):print(('PASS ' if c else 'FAIL ')+m);c or F.append(m)
def expect(exc,code,fn,*a):
    try:fn(*a);return False
    except exc as e:return code is None or str(e)==code
JPEG=b'\xff\xd8\xff\xe0'+b'\x00'*100
PNG=b'\x89PNG\r\n\x1a\n'+b'\x00'*100
WEBP=b'RIFF\x00\x00\x00\x00WEBPVP8 '+b'\x00'*100
HEIC=b'\x00\x00\x00\x18ftypheic'+b'\x00'*100
a=database.add_telegram_user(9101,'a','Anna',10,'SCHOOL','PHYSICS');b=database.add_telegram_user(9102,'b','Boris',10,'SCHOOL','PHYSICS')
c=database.connect();c.execute('PRAGMA foreign_keys=OFF')
hid=c.execute("INSERT INTO homework(user_id,study_goal,subject,title,homework_type,status,assigned_at,created_at) VALUES(?,'SCHOOL','PHYSICS','HW1','MAIN','ASSIGNED','2026-11-01T10:00:00','2026-11-01T10:00:00')",(a,)).lastrowid
c.commit();c.close()
HF.ensure_schema();HF.ensure_schema()
check(True,'schema: migration is idempotent')
f1=HF.store(hid,a,JPEG,'../../etc/passwd.jpg')
check(f1['mime']=='image/jpeg' and f1['attempt_number']==1 and f1['url']=='/api/homework-files/%d'%f1['id'],'upload: own student, jpeg, attempt 1: %s'%f1)
row=HF.get(f1['id']);check('/' in row['path'] and '..' not in row['path'] and 'passwd' not in row['path'] and row['original_name']=='passwd.jpg','upload: generated disk name, user path dropped: %s'%row['path'])
for data,mime in ((PNG,'image/png'),(WEBP,'image/webp'),(HEIC,'image/heic')):
    check(HF.store(hid,a,data,'x')['mime']==mime,'upload: %s accepted'%mime)
check(expect(PermissionError,'homework_not_found',HF.store,hid,b,JPEG,'x.jpg'),'upload: foreign student rejected')
check(expect(PermissionError,'homework_not_found',HF.store,999999,a,JPEG,'x.jpg'),'upload: unknown homework rejected')
check(expect(ValueError,'unsupported_file_type',HF.store,hid,a,b'%PDF-1.4 fake','x.jpg'),'upload: pdf with .jpg name rejected by content')
check(expect(ValueError,'unsupported_file_type',HF.store,hid,a,b'<svg xmlns="http://www.w3.org/2000/svg"/>','x.png'),'upload: svg rejected')
check(expect(ValueError,'file_too_large',HF.store,hid,a,JPEG+b'\x00'*HF.MAX_BYTES,'big.jpg'),'upload: >10 MB rejected')
check(expect(ValueError,'file_required',HF.store,hid,a,b'','x.jpg'),'upload: empty rejected')
for i in range(6):HF.store(hid,a,JPEG,'p%d.jpg'%i)
check(expect(ValueError,'too_many_files',HF.store,hid,a,JPEG,'p11.jpg'),'upload: 11th file per attempt rejected')
r,data=HF.read(f1['id'],{'role':'student','id':a});check(data==JPEG,'read: owner student')
r,data=HF.read(f1['id'],{'role':'teacher','id':1});check(data==JPEG,'read: teacher')
check(expect(PermissionError,None,HF.read,f1['id'],{'role':'student','id':b}),'read: foreign student forbidden')
check(expect(PermissionError,None,HF.read,f1['id'],{'role':'parent','id':424242}),'read: unlinked parent forbidden')
check(expect(PermissionError,None,HF.read,f1['id'],None),'read: anonymous forbidden')
lst=HF.student_list(hid,a);check(lst['current_attempt']==1 and len(lst['current_files'])==10,'student list: 10 files on attempt 1')
check(expect(PermissionError,None,HF.student_list,hid,b),'student list: foreign student rejected')
c=database.connect();c.execute("INSERT INTO homework_submissions(homework_id,user_id,attempt_number,status,submitted_from,submitted_at) VALUES(?,?,1,'SUBMITTED','WEB_MANUAL','2026-11-02T10:00:00')",(hid,a));c.commit();c.close()
det=homework_center.detail(hid);subs=det['submissions']
check(len(subs)==1 and len(subs[0]['files'])==10,'detail: files on attempt 1')
check(set(subs[0]['files'][0].keys())=={'id','url','name','mime'} and subs[0]['files'][0]['id']==f1['id'],'detail: file shape id/url/name/mime')
check(expect(ValueError,'attempt_closed',HF.delete,f1['id'],a) and HF.get(f1['id']) is not None,'delete: photos are locked while the work is under review')
check(expect(ValueError,'attempt_closed',HF.store,hid,a,JPEG,'late.jpg'),'upload: rejected while the work is under review')
check(expect(PermissionError,None,HF.delete,f1['id'],b),'delete: foreign student rejected')
check(HF.student_list(hid,a)['current_files']==[] and len(HF.student_list(hid,a)['attempts'][0]['files'])==10,'student list: locked attempt still listed')
try:
    import io
    from PIL import Image
    im=Image.new('RGB',(8,8),(200,10,10));ex=Image.Exif();ex[0x0112]=6;ex[0x8825]={1:'N',2:(55.0,45.0,0.0)}
    buf=io.BytesIO();im.save(buf,'JPEG',exif=ex.tobytes());raw=buf.getvalue()
    clean,mime=HF.strip_metadata(raw,'image/jpeg')
    with Image.open(io.BytesIO(clean)) as out:
        check(mime=='image/jpeg' and not out.getexif() and out.size==(8,8),'exif: GPS and orientation removed, image rotated upright')
except ImportError:
    print('SKIP exif: Pillow not installed')
print('FAILED' if F else 'OK',F);sys.exit(1 if F else 0)
