"""Adelia web API v7: groups, Google reconnect, Telemost lifecycle and Web Push."""
from __future__ import annotations

from datetime import datetime
from http.server import ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from web_backend import api as v1
from web_backend import api_v6
from web_backend import event_campaign, formula_schema_repair, google_calendar_oauth
from web_backend import group_lessons, group_lesson_access, group_portal, open_event_admin
from web_backend import lesson_join, otp_secret, public_trial_access, public_trial_channel
from web_backend import student_onboarding, student_regular_booking, student_social_profile
from web_backend import telemost_runtime, telemost_settings, web_push, monthly_allowance, teacher_manual_booking
from web_backend.stage12_indexes import ensure_indexes
from web_backend.robokassa_api import RobokassaMixin
from web_backend.legal_api import LegalMixin
from web_backend.learning_hub_api import LearningHubMixin, GET_PATHS as LEARNING_GET, POST_PATHS as LEARNING_POST

from web_backend.group_workspace_api import GroupWorkspaceMixin
from web_backend.group_media_api import GroupMediaMixin
from web_backend.receipt_tools_api import ReceiptToolsMixin
from web_backend.student_accounts_api import StudentAccountsMixin
from web_backend.day_off_api import DayOffMixin

from web_backend.self_study_api import SelfStudyMixin, GET_PATHS as SELF_STUDY_GET, POST_PATHS as SELF_STUDY_POST
from web_backend.self_study_pwa import serve as serve_study_pwa

from web_backend.acquisition_api import AcquisitionMixin

from web_backend.sport_api import SportMixin

from web_backend.public_group_registration_api import PublicGroupRegistrationMixin

class Handler(PublicGroupRegistrationMixin, SportMixin, AcquisitionMixin, StudentAccountsMixin, SelfStudyMixin, DayOffMixin, ReceiptToolsMixin, GroupMediaMixin, GroupWorkspaceMixin, LearningHubMixin, LegalMixin, RobokassaMixin, api_v6.Handler):
    server_version="AdeliaWeb/7.10"
    def _redirect(self,location):
        self.send_response(302);self.send_header("Location",str(location));self.send_header("Cache-Control","no-store");self.send_header("Content-Length","0");self.end_headers()
    def _teacher_registration_push(self,user_id):
        try:
            import database
            user=database.get_user(int(user_id));name=str(user['name'] or 'Новый ученик') if user else 'Новый ученик'
            conn=database.connect();rows=conn.execute("SELECT DISTINCT entity_id FROM web_push_subscriptions WHERE role='teacher' AND enabled=1").fetchall();conn.close()
            for row in rows:
                from web_backend import teacher_push_queue
                teacher_push_queue.enqueue(int(row['entity_id']),'registration','web-registration:'+str(int(user_id)))
        except Exception as exc:print('[web-api] registration push error:',type(exc).__name__,repr(exc),flush=True)
    def _homework_files_get(self,path):
        from web_backend import homework_files
        auth=self._auth()
        if not auth:return self._json(401,{'error':'unauthorized'})
        try:
            if path=='/api/student/homework/files':
                if str(auth.get('role') or '')!='student':return self._json(403,{'error':'forbidden'})
                hid=int(parse_qs(urlparse(self.path).query).get('homework_id',[''])[0])
                return self._json(200,homework_files.student_list(hid,int(auth['id'])))
            fid=int(path.rsplit('/',1)[-1])
            row,data=homework_files.read(fid,auth)
            return self._file({'content':data,'filename':row['original_name'] or 'photo','mime_type':row['mime']})
        except (TypeError,ValueError):return self._json(400,{'error':'invalid_request'})
        except PermissionError as exc:return self._json(404,{'error':'homework_not_found' if str(exc)=='homework_not_found' else 'file_not_found'})
        except FileNotFoundError:return self._json(404,{'error':'file_not_found'})
        except Exception as exc:print('[web-api] homework files GET error:',type(exc).__name__,flush=True);return self._json(500,{'error':'server_error'})
    def _homework_files_post(self,path):
        from web_backend import homework_files
        if not self._same_origin_write():return self._json(403,{'error':'cross_origin_forbidden'})
        student=self._student()
        if not student:return self._json(401,{'error':'unauthorized'})
        uid=int(student['id'])
        try:
            if path.endswith('/delete'):
                body=self._body()
                if body is None:return self._json(400,{'error':'invalid_json'})
                return self._json(200,homework_files.delete(int(body.get('file_id')),uid))
            if not self.headers.get('Content-Length'):return self._json(411,{'error':'length_required'})
            if int(self.headers.get('Content-Length','0') or 0)>homework_files.MAX_BYTES+256*1024:
                return self._json(413,{'error':'file_too_large','max_bytes':homework_files.MAX_BYTES})
            form=self._multipart();item=form['file'] if form is not None and 'file' in form else None
            if isinstance(item,list):return self._json(400,{'error':'one_file_per_request'})
            if item is None or not getattr(item,'filename',None):raise ValueError('file_required')
            hid=int(form.getfirst('homework_id','0'))
            data=item.file.read(homework_files.MAX_BYTES+1)
            return self._json(200,{'status':'ok','file':homework_files.store(hid,uid,data,item.filename)})
        except PermissionError as exc:return self._json(404,{'error':str(exc) or 'homework_not_found'})
        except ValueError as exc:
            code=str(exc) or 'invalid_request'
            status={'file_too_large':413,'unsupported_file_type':415,'too_many_files':409,'homework_completed':409,'attempt_pending_review':409,'attempt_closed':409}.get(code,400)
            return self._json(status,{'error':code,'max_bytes':homework_files.MAX_BYTES,'max_files':homework_files.MAX_FILES_PER_ATTEMPT})
        except TypeError:return self._json(400,{'error':'invalid_request'})
        except Exception as exc:print('[web-api] homework files POST error:',type(exc).__name__,flush=True);return self._json(500,{'error':'server_error'})
    def do_GET(self):
        _hp=urlparse(self.path).path
        if _hp=='/api/student/homework/files' or _hp.startswith('/api/homework-files/'):return self._homework_files_get(_hp)
        if urlparse(self.path).path=='/api/teacher/today':
            auth=self._teacher()
            if not auth:return self._json(401,{'error':'unauthorized'})
            try:
                from web_backend import teacher_today
                return self._json(200,teacher_today.today(int(auth.get('id') or 0)))
            except Exception as exc:
                print('[web-api] teacher today error:',type(exc).__name__,repr(exc),flush=True);return self._json(500,{'error':'internal_error'})
        if urlparse(self.path).path in {'/api/teacher/group/unpaid','/api/teacher/finance/balances','/api/teacher/finance/pay-hint','/api/teacher/group-lessons/range'}:
            auth=self._teacher()
            if not auth:return self._json(401,{'error':'unauthorized'})
            try:
                from web_backend import teacher_cabinet_extras as extras
                if urlparse(self.path).path.endswith('/balances'):return self._json(200,extras.balances())
                if urlparse(self.path).path.endswith('/group-lessons/range'):
                    rq=parse_qs(urlparse(self.path).query)
                    try:return self._json(200,extras.group_lessons_range(rq.get('start',[''])[0],rq.get('end',[''])[0]))
                    except (TypeError,ValueError):return self._json(400,{'error':'invalid_range'})
                if urlparse(self.path).path.endswith('/pay-hint'):
                    try:uid=int(parse_qs(urlparse(self.path).query).get('user_id',[''])[0])
                    except (TypeError,ValueError):return self._json(400,{'error':'invalid_user_id'})
                    return self._json(200,extras.pay_hint(uid))
                return self._json(200,extras.unpaid(int(auth.get('id') or 0)))
            except Exception as exc:
                print('[web-api] teacher cabinet extras error:',type(exc).__name__,repr(exc),flush=True);return self._json(500,{'error':'internal_error'})
        parsed=urlparse(self.path);path=parsed.path;q=parse_qs(parsed.query)
        if serve_study_pwa(self,path):return
        if path in SELF_STUDY_GET:return self.self_study_route(path,q)
        if self.legal_get(path,q) or self.legal_parent_gate(path):return
        if path in LEARNING_GET:return self.learning_get(path,q)
        if self.robokassa_get(path):return
        if path=="/api/push/status":
            auth=self._auth()
            if not auth:return self._json(401,{"error":"unauthorized"})
            try:return self._json(200,{**web_push.status(auth),"public_key":web_push.public_key()})
            except PermissionError:return self._json(401,{"error":"unauthorized"})
            except Exception as exc:print("[web-api] push status error:",type(exc).__name__,repr(exc),flush=True);return self._json(500,{"error":"server_error"})
        if path=="/api/teacher/groups":
            if not self._teacher():return self._json(401,{"error":"unauthorized"})
            try:return self._json(200,{"items":group_portal.teacher_groups_overview()})
            except Exception as exc:print("[web-api] teacher groups error:",type(exc).__name__,repr(exc),flush=True);return self._json(500,{"error":"server_error"})
        if path=="/api/teacher/group-lesson":
            if not self._teacher():return self._json(401,{"error":"unauthorized"})
            try:
                lid=int((q.get("id")or[""])[0]);data=open_event_admin.group_lesson_detail(lid)
                return self._json(200,data) if data else self._json(404,{"error":"group_lesson_not_found"})
            except (TypeError,ValueError) as exc:return self._json(409,{"error":str(exc)or"invalid_request"})
            except Exception as exc:print("[web-api] group lesson detail error:",type(exc).__name__,repr(exc),flush=True);return self._json(500,{"error":"server_error"})
        if path=="/api/teacher/telemost/settings":
            if not self._teacher():return self._json(401,{"error":"unauthorized"})
            try:return self._json(200,telemost_settings.snapshot())
            except Exception as exc:print("[web-api] telemost settings error:",type(exc).__name__,repr(exc),flush=True);return self._json(500,{"error":"server_error"})
        if path=="/api/teacher/google-calendar/status":
            if not self._teacher():return self._json(401,{"error":"unauthorized"})
            try:return self._json(200,google_calendar_oauth.status())
            except Exception as exc:print("[web-api] google calendar status error:",type(exc).__name__,repr(exc),flush=True);return self._json(500,{"error":"server_error"})
        if path=="/api/integrations/google/callback":
            try:
                params=parse_qs(parsed.query,keep_blank_values=True);state=str((params.get("state")or[""])[0])
                google_calendar_oauth.verify_state(state)
                google_calendar_oauth.complete_callback(parsed.query)
                return self._redirect(google_calendar_oauth.teacher_redirect("connected"))
            except PermissionError:return self._redirect(google_calendar_oauth.teacher_redirect("denied"))
            except ValueError:return self._redirect(google_calendar_oauth.teacher_redirect("invalid_state"))
            except Exception as exc:print("[web-api] google oauth error:",type(exc).__name__,repr(exc),flush=True);return self._redirect(google_calendar_oauth.teacher_redirect("failed"))
        return super().do_GET()
    def do_POST(self):
        path=urlparse(self.path).path
        if path in {'/api/student/homework/files/upload','/api/student/homework/files/delete'}:return self._homework_files_post(path)
        if path in SELF_STUDY_POST:return self.self_study_route(path,write=True)
        if self.legal_post(path) or self.legal_parent_gate(path):return
        if path in LEARNING_POST:return self.learning_post(path)
        if self.robokassa_post(path):return
        if path in {"/api/push/subscribe","/api/push/unsubscribe","/api/push/test"}:
            if not self._same_origin_write():return self._json(403,{"error":"cross_origin_forbidden"})
            auth=self._auth()
            if not auth:return self._json(401,{"error":"unauthorized"})
            body=self._body()
            if body is None:return self._json(400,{"error":"invalid_json"})
            try:
                if path.endswith('/subscribe'):return self._json(200,web_push.subscribe(auth,body.get('subscription'),self.headers.get('User-Agent')))
                if path.endswith('/unsubscribe'):return self._json(200,web_push.unsubscribe(auth,body.get('endpoint')))
                from web_backend.push_device_test import send_test
                return self._json(200,send_test(auth,body.get('subscription_id'),body.get('workspace')))
            except PermissionError:return self._json(401,{"error":"unauthorized"})
            except ValueError as exc:return self._json(400,{"error":str(exc)})
            except Exception as exc:print("[web-api] push POST error:",type(exc).__name__,repr(exc),flush=True);return self._json(500,{"error":"server_error"})
        if path=="/api/teacher/lesson/create":
            if not self._same_origin_write():return self._json(403,{"error":"cross_origin_forbidden"})
            if not self._teacher():return self._json(401,{"error":"unauthorized"})
            body=self._body()
            if body is None:return self._json(400,{"error":"invalid_json"})
            try:return self._json(200,teacher_manual_booking.create(body.get("user_id"),body.get("start_time"),body.get("duration_minutes")or 60,body.get("payment_mode")or"AWAITING_PAYMENT"))
            except (TypeError,ValueError) as exc:return self._json(409,{"error":str(exc)or"invalid_request"})
            except Exception as exc:print("[web-api] teacher manual booking error:",type(exc).__name__,repr(exc),flush=True);return self._json(500,{"error":"server_error"})
        if path=="/api/teacher/crm/student/monthly-allowance":
            if not self._same_origin_write():return self._json(403,{"error":"cross_origin_forbidden"})
            if not self._teacher():return self._json(401,{"error":"unauthorized"})
            body=self._body()
            if body is None:return self._json(400,{"error":"invalid_json"})
            try:return self._json(200,monthly_allowance.configure(int(body.get('user_id')),int(body.get('lessons_per_month') or 0),body.get('active',True),body.get('label'),body.get('grant_now',True)))
            except (TypeError,ValueError) as exc:return self._json(409,{"error":str(exc)or"invalid_request"})
            except Exception as exc:print('[web-api] monthly allowance error:',type(exc).__name__,repr(exc),flush=True);return self._json(500,{'error':'server_error'})
        if path=="/api/onboarding/complete":
            if not self._same_origin_write():return self._json(403,{"error":"cross_origin_forbidden"})
            if not v1._allowed(self.client_address[0]):return self._json(429,{"error":"too_many_attempts"})
            body=self._body()
            if body is None:return self._json(400,{"error":"invalid_json"})
            try:
                result=student_onboarding.complete(body.get('token'),body.get('login'),body.get('password'),body.get('continuation_code'));self._teacher_registration_push(result['user_id']);return self._json(200,{'status':'ok','user_id':result['user_id'],'login':result['login'],'redirect':result['redirect'],'schedule_request_ids':result.get('schedule_request_ids',[])},cookie=result['session_token'])
            except PermissionError as exc:return self._json(403,{'error':str(exc)or'forbidden'})
            except ValueError as exc:return self._json(409,{'error':str(exc)or'invalid_request'})
            except Exception as exc:print('[web-api] onboarding complete error:',type(exc).__name__,repr(exc),flush=True);return self._json(500,{'error':'server_error'})
        if path in {"/api/teacher/lesson/open-entry","/api/teacher/lesson/mark-arrived","/api/teacher/lesson/finish"}:
            if not self._same_origin_write():return self._json(403,{"error":"cross_origin_forbidden"})
            if not self._teacher():return self._json(401,{"error":"unauthorized"})
            body=self._body()
            if body is None:return self._json(400,{"error":"invalid_json"})
            try:
                lid=int(body.get("lesson_id"))
                if path.endswith("/open-entry"):
                    result=telemost_runtime.start_individual(lid)
                    if result.get("status")!="opened":return self._json(409,{"error":result.get("status","open_entry_failed"),**result})
                    meeting=result.get("telemost")or{}
                    return self._json(200,{**result,"status":"ok","opened_at":result.get("opened_at")or datetime.now().isoformat(timespec="seconds"),"meeting_url":meeting.get("join_url")})
                if path.endswith("/mark-arrived"):
                    result=lesson_join.teacher_mark_arrived(lid);return self._json(200,result) if result.get("status")=="ok" else self._json(409,{"error":result.get("status","mark_arrived_failed")})
                result=telemost_runtime.finish_individual(lid,body.get("attendance_status","PRESENT"),body.get("tutor_comment"),body.get("mode","NOW"));return self._json(200,result) if result.get("status")=="ok" else self._json(409,{"error":result.get("status","finish_failed")})
            except (TypeError,ValueError) as exc:return self._json(409,{"error":str(exc)or"invalid_request"})
            except Exception as exc:print("[web-api] lesson lifecycle error:",type(exc).__name__,repr(exc),flush=True);return self._json(500,{"error":"server_error"})
        if path in {"/api/teacher/group-lesson/start","/api/teacher/group-lesson/finish"}:
            if not self._same_origin_write():return self._json(403,{"error":"cross_origin_forbidden"})
            teacher=self._teacher()
            if not teacher:return self._json(401,{"error":"unauthorized"})
            body=self._body()
            if body is None:return self._json(400,{"error":"invalid_json"})
            try:
                lid=int(body.get("lesson_id"));result=telemost_runtime.start_group(lid,int(teacher["admin_telegram_id"])) if path.endswith("/start") else telemost_runtime.finish_group(lid);return self._json(200,result)
            except (TypeError,ValueError) as exc:return self._json(409,{"error":str(exc)or"invalid_request"})
            except Exception as exc:print("[web-api] group lifecycle error:",type(exc).__name__,repr(exc),flush=True);return self._json(500,{"error":"server_error"})
        if path in {"/api/student/group-lesson/rsvp","/api/student/lesson/rsvp"}:
            if not self._same_origin_write():return self._json(403,{"error":"cross_origin_forbidden"})
            student=self._student()
            if not student:return self._json(401,{"error":"unauthorized"})
            body=self._body()
            if body is None:return self._json(400,{"error":"invalid_json"})
            try:
                lid=int(body.get("lesson_id"));uid=int(student["id"]);result=group_lesson_access.set_student_rsvp(lid,uid,body.get("status")) if path.endswith("group-lesson/rsvp") else lesson_join.set_attendance_intent(lid,uid,body.get("status"));return self._json(200,result)
            except PermissionError as exc:return self._json(403,{"error":str(exc)or"forbidden"})
            except (TypeError,ValueError) as exc:return self._json(409,{"error":str(exc)or"invalid_request"})
        if path=="/api/teacher/telemost/settings":
            if not self._same_origin_write():return self._json(403,{"error":"cross_origin_forbidden"})
            if not self._teacher():return self._json(401,{"error":"unauthorized"})
            body=self._body()
            if body is None:return self._json(400,{"error":"invalid_json"})
            try:return self._json(200,telemost_settings.update(body))
            except ValueError as exc:return self._json(409,{"error":str(exc)or"invalid_request"})
            except Exception as exc:print("[web-api] telemost settings save error:",type(exc).__name__,repr(exc),flush=True);return self._json(500,{"error":"server_error"})
        if path=="/api/teacher/group/create":
            if not self._same_origin_write():return self._json(403,{"error":"cross_origin_forbidden"})
            teacher=self._teacher()
            if not teacher:return self._json(401,{"error":"unauthorized"})
            body=self._body()
            if body is None:return self._json(400,{"error":"invalid_json"})
            try:
                weekday=int(body.get("weekday"));duration=int(body.get("duration_minutes")or 60);start_time=str(body.get("start_time")or"").strip();datetime.strptime(start_time,"%H:%M")
                if weekday<0 or weekday>6:raise ValueError("invalid_weekday")
                if duration<30 or duration>240:raise ValueError("invalid_duration")
                group=group_lessons.create_group(body.get("name"),body.get("subject")or"PHYSICS",body.get("study_goal")or"SCHOOL",body.get("price_per_lesson")or 0,max_members=body.get("max_members")or 8,min_attendees=body.get("min_attendees")or 2,description=body.get("description"),board_url=body.get("board_url"),recruitment_status=body.get("recruitment_status")or"OPEN",chat_mode=body.get("chat_mode")or"OPEN",created_by=int(teacher["admin_telegram_id"]))
                slot=group_lessons.add_initial_slot(int(group["id"]),weekday,start_time,duration);lesson=None;first=str(body.get("first_lesson_at")or"").strip()
                if first:lesson=group_lessons.generate_lesson(int(group["id"]),int(slot["slot_id"]),datetime.fromisoformat(first).isoformat())
                return self._json(200,{"status":"ok","group":group,"slot":slot,"lesson":lesson})
            except (TypeError,ValueError) as exc:return self._json(409,{"error":str(exc)or"invalid_request"})
            except Exception as exc:print("[web-api] group create error:",type(exc).__name__,repr(exc),flush=True);return self._json(500,{"error":"server_error"})
        if path=="/api/teacher/google-calendar/connect":
            teacher=self._teacher()
            if not teacher:return self._json(401,{"error":"unauthorized"})
            if not self._same_origin_write():return self._json(403,{"error":"cross_origin_forbidden"})
            try:return self._json(200,google_calendar_oauth.authorization_url(int(teacher["admin_telegram_id"])))
            except (FileNotFoundError,RuntimeError) as exc:return self._json(409,{"error":str(exc)})
            except Exception as exc:print("[web-api] google connect error:",type(exc).__name__,repr(exc),flush=True);return self._json(500,{"error":"server_error"})
        return super().do_POST()

def main():
    if not otp_secret.configured():raise SystemExit("ADELIA_OTP_SECRET must be set to at least 32 bytes")
    from web_backend import group_visuals
    group_visuals.ensure_schema()
    from web_backend import day_off_planner
    day_off_planner.ensure_schema();day_off_planner.start_worker()
    ensure_indexes();formula_schema_repair.ensure_schema();open_event_admin.choices();event_campaign.ensure_schema();student_social_profile.ensure_schema();group_portal.ensure_schema();group_lesson_access.ensure_schema();lesson_join.ensure_schema();student_onboarding.ensure_schema();public_trial_access.ensure_schema();public_trial_channel.ensure_schema();student_regular_booking.ensure_schema();web_push.ensure_schema();monthly_allowance.ensure_schema();print(f"Adelia web API v7.10 listening on http://{v1.HOST}:{v1.PORT}");ThreadingHTTPServer((v1.HOST,v1.PORT),Handler).serve_forever()
if __name__=="__main__":main()

