const CACHE='adelia-student-journal-20261129';
const NETWORK_LIMIT_MS=4500;
const boundedFetch=request=>Promise.race([fetch(request),new Promise((_,reject)=>setTimeout(()=>reject(new Error('network_timeout')),NETWORK_LIMIT_MS))]);
const SHELL=['/app/cabinet/student.html','/app/experience.css','/app/formula_explorer.js','/app/lesson_planner.js','/app/study_experience.js','/app/vendor/katex.min.js','/app/reliability.js','/app/reliability.css',
 '/app/','/app/manifest.webmanifest','/app/assets/icons/adelia-icon-32.png?v=20260925-brand4','/app/assets/icons/adelia-icon-180.png?v=20260925-brand4','/app/assets/icons/adelia-icon-192.png?v=20260925-brand4','/app/assets/icons/adelia-icon-512.png?v=20260925-brand4',
 '/app/student_clean.css','/app/student_time.css','/app/pwa_connection_status.css','/app/student_chat.css','/app/student_next_step.css','/app/student_homework_plus.css','/app/formulas.css','/app/student_booking_ui.css','/app/group_events_ui.css','/app/desktop_payment.css',
 '/app/online_payment.js','/app/pwa.js','/app/install_runtime.js','/app/student_time.js','/app/pwa_connection_status.js','/app/app.js','/app/auth_flow_v2.js','/app/app_shell_plus.js','/app/student_boot.js','/app/student_booking_ui.js','/app/group_events_ui.js','/app/desktop_payment.js',
 '/app/student_messenger_v2.js','/app/student_next_step.js','/app/student_stage1_home.js','/app/student_stage2_lessons.js','/app/student_stage3_learning.js','/app/student_stage4_workspace.js','/app/student_formulas.js'
];
const ICON='/app/assets/icons/adelia-icon-180.png?v=20260925-brand4';
const BADGE='/app/assets/icons/adelia-icon-32.png?v=20260925-brand4';
const TYPE_META={
 invoice:{emoji:'💳',title:'Новый счёт'},
 payment:{emoji:'✅',title:'Оплата подтверждена'},
 receipt:{emoji:'🧾',title:'Чек обработан'},
 lesson:{emoji:'🎓',title:'Занятие'},
 lesson_start:{emoji:'🎥',title:'Занятие начинается'},
 telemost:{emoji:'🎥',title:'Ссылка на занятие'},
 schedule:{emoji:'🗓️',title:'Расписание изменилось'},
 homework:{emoji:'📚',title:'Домашнее задание'},
 homework_review:{emoji:'✍️',title:'Работа проверена'},
 message:{emoji:'💬',title:'Новое сообщение'},
 reminder:{emoji:'⏰',title:'Напоминание'},
 test:{emoji:'💜',title:'Аделия работает'}
};
function notificationView(payload){
 const data=payload&&typeof payload.data==='object'&&payload.data?payload.data:{};
 const type=String(data.type||'').toLowerCase();
 const meta=TYPE_META[type];
 let title=String(payload?.title||meta?.title||'Аделия').trim();
 if(meta&&!/^[\p{Extended_Pictographic}]/u.test(title))title=`${meta.emoji} ${title}`;
 if(!meta&&title==='Аделия')title='💜 Аделия';
 const financial=['invoice','payment','payment_review','payment_reversed','receipt'].includes(type);if(financial)title='💳 Оплата в Аделии';
 return {title,body:financial?'Детали доступны после входа в приложение.':String(payload?.body||''),url:String(payload?.url||'/app/'),tag:String(payload?.tag||`adelia-${type||'notice'}`),data};
}
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>Promise.allSettled(SHELL.map(url=>cache.add(url)))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>(key.startsWith('adelia-shell-')||key.startsWith('adelia-student-'))&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()))});
self.addEventListener('message',event=>{if(event.data?.type==='SKIP_WAITING')self.skipWaiting()});
self.addEventListener('push',event=>{
 let payload={};try{payload=event.data?.json()||{}}catch(_){try{payload={body:event.data?.text()||''}}catch(__){}}
 const view=notificationView(payload);
 const options={body:view.body,icon:ICON,badge:BADGE,tag:view.tag,renotify:false,silent:false,timestamp:Date.now(),data:{url:view.url,...view.data}};
 event.waitUntil(self.registration.showNotification(view.title,options));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();const raw=event.notification?.data?.url||'/app/';let target;
 try{const u=new URL(raw,self.location.origin);target=u.origin===self.location.origin?u.href:new URL('/app/',self.location.origin).href}catch(_){target=new URL('/app/',self.location.origin).href}
 event.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{for(const client of list){try{const u=new URL(client.url);if(u.origin===self.location.origin&&u.pathname.startsWith('/app/')){if('navigate' in client)client.navigate(target);return client.focus()}}catch(_){}}return clients.openWindow?clients.openWindow(target):undefined}));
});
/* Страница «нет сети» в стиле «Журнал»: белая бумага, чернила, один акцент. */
function offlinePage(home,text){
 const html='<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#FFFFFF"><title>Нет сети — Аделия</title><style>'
 +'body{margin:0;background:#FFFFFF;color:#111111;font:16px/1.55 Inter,system-ui,-apple-system,"Segoe UI",sans-serif}'
 +'main{max-width:560px;margin:0 auto;padding:56px 20px}'
 +'.k{display:block;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#6B6B6B;border-bottom:1px solid #111111;padding-bottom:10px}'
 +'h1{font:400 clamp(30px,7vw,40px)/1.12 "Playfair Display",Georgia,"Times New Roman",serif;margin:28px 0 14px}h1 em{color:#5B3CC4}'
 +'p{margin:0 0 28px;color:#333333}nav{border-top:1px solid #E5E5E5;padding-top:16px;display:flex;gap:24px;flex-wrap:wrap}'
 +'a{color:#111111;text-underline-offset:4px}a.go{font-weight:600}'
 +'</style></head><body><main><span class="k">Аделия / нет сети</span><h1>Сейчас <em>нет</em> соединения</h1><p>'+text+'</p>'
 +'<nav><a class="go" href="">Попробовать снова</a><a href="'+home+'">На главную</a></nav></main></body></html>';
 return new Response(html,{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
/* Сначала сеть (ждём не дольше NETWORK_LIMIT_MS), потом сохранённая копия; если копии нет — всё-таки дожидаемся сети. */
function networkFirst(request,{cacheKey,fallback,page=false}={}){
 const key=cacheKey||request;
 const save=response=>{if(response&&response.ok&&cacheKey!==false){const copy=response.clone();caches.open(CACHE).then(c=>c.put(key,copy)).catch(()=>{})}return response};
 const live=fetch(request).then(save);
 live.catch(()=>{}); /* после таймаута ответ всё равно сохранится, а ошибка не попадёт в консоль */
 const limited=Promise.race([live,new Promise((_,reject)=>setTimeout(()=>reject(new Error('network_timeout')),NETWORK_LIMIT_MS))]);
 return limited.catch(async()=>{
  /* для страниц версия в адресе не важна; скрипты и стили отдаём только той же версии, чтобы не смешать старое с новым */
  const cached=(await caches.match(key))||(page?await caches.match(key,{ignoreSearch:true}):undefined);
  if(cached)return cached;
  try{return await live}catch(_){return fallback?fallback():Response.error()}
 });
}
self.addEventListener('fetch',event=>{
 const request=event.request;if(request.method!=='GET')return;
 const url=new URL(request.url);if(url.origin!==self.location.origin||url.pathname.startsWith('/api/')||url.pathname==='/app/teacher.html')return;
 if(request.mode==='navigate'&&url.pathname.startsWith('/app/')){
  /* Главная и страницы «Журнала» сохраняются: без сети откроется последняя загруженная версия. */
  const keep=url.pathname==='/app/'||/^\/app\/cabinet\/[\w-]+\.html$/.test(url.pathname);
  event.respondWith(networkFirst(request,{page:true,cacheKey:keep?url.pathname:false,fallback:()=>offlinePage('/app/','Я не вижу интернета. Проверь подключение и попробуй снова: расписание, задания и сообщения появятся, как только сеть вернётся.')}));
  return;
 }
 const code=/\.(?:js|css|svg|png|woff2?)$/.test(url.pathname)||url.pathname.endsWith('/manifest.webmanifest');
 if(code){event.respondWith(networkFirst(request));return}
 event.respondWith(caches.match(request).then(cached=>cached||boundedFetch(request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(c=>c.put(request,copy))}return response})))
});
