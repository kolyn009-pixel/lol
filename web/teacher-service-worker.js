const CACHE='adelia-teacher-shell-v13';
/* Новый кабинет «Журнал»: оболочка (stale-while-revalidate) и последние ответы API (сеть, при ошибке — кэш).
   Имена кэшей не начинаются с adelia-teacher-shell-, чтобы чистка старых версий их не трогала. */
const CAB_SHELL='adelia-teacher-cab-shell-v1';
const CAB_API='adelia-teacher-cab-api-v2';
const CAB_ASSET_RE=/^\/app\/(tokens\.css|cabinet\/|assets\/|fonts\/)/;
const NO_CACHE_API_RE=/^\/api\/(auth\/|[^?]*\/file|[^?]*upload|.*messages\/file)/i;
const cacheable=r=>r&&r.status===200&&r.type==='basic';
async function swr(request,key){
  const cache=await caches.open(CAB_SHELL);
  const hit=await cache.match(key)||await cache.match(key,{ignoreSearch:true});
  const net=fetch(request).then(r=>{if(cacheable(r))cache.put(key,r.clone());return r});
  if(hit){net.catch(()=>{});return hit}
  return net;
}
const CAB_API_TTL=24*3600*1000;
async function cabApi(request){
  const cache=await caches.open(CAB_API);
  try{
    const r=await fetch(request);
    if(r.status===401||r.status===403){await caches.delete(CAB_API);return r}
    if(cacheable(r)){
      const h=new Headers(r.headers);h.set('X-Adelia-Cached-At',String(Date.now()));
      const body=await r.clone().blob();
      cache.put(request.url,new Response(body,{status:200,headers:h}));
    }
    return r;
  }catch(err){
    const hit=await cache.match(request.url);
    if(!hit)throw err;
    if(Date.now()-Number(hit.headers.get('X-Adelia-Cached-At')||0)>CAB_API_TTL){cache.delete(request.url);throw err}
    const h=new Headers(hit.headers);h.set('X-Adelia-Cache','1');
    return new Response(await hit.blob(),{status:200,headers:h});
  }
}
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  let u;try{u=new URL(req.url)}catch(_){return}
  if(u.origin!==self.location.origin)return;
  if(req.mode==='navigate'&&u.pathname.startsWith('/teacher/cabinet/')){
    event.respondWith(swr(req,u.origin+u.pathname));return;
  }
  if(CAB_ASSET_RE.test(u.pathname)&&/\.(js|css|html|png|svg|woff2?)$/.test(u.pathname)&&req.mode!=='navigate'){
    event.respondWith(swr(req,req.url));return;
  }
  if(u.pathname.startsWith('/api/teacher/')&&req.headers.get('X-Adelia-Cab')==='1'&&!NO_CACHE_API_RE.test(u.pathname)){
    event.respondWith(cabApi(req));
  }
});
const ICON='/app/assets/icons/adelia-icon-180.png?v=20260925-brand4';
const BADGE='/app/assets/icons/adelia-icon-32.png?v=20260925-brand4';
const TYPE_META={
 registration:{emoji:'👋',title:'Новый ученик'},
 invoice:{emoji:'💳',title:'Счёт отправлен'},
 payment:{emoji:'💰',title:'Поступила оплата'},
 receipt:{emoji:'🧾',title:'Новый чек'},
 lesson:{emoji:'🎓',title:'Занятие'},
 lesson_start:{emoji:'🎥',title:'Занятие начинается'},
 telemost:{emoji:'🎥',title:'Телемост готов'},
 schedule:{emoji:'🗓️',title:'Изменение расписания'},
 homework:{emoji:'📚',title:'Домашнее задание'},
 homework_review:{emoji:'✍️',title:'Работа ученика'},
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
  const financial=['invoice','payment','payment_review','receipt'].includes(type);if(financial)title='💳 Оплата в Аделии';
  return {title,body:financial?'Детали доступны после входа в приложение.':String(payload?.body||''),url:String(payload?.url||'/teacher/'),tag:String(payload?.tag||`adelia-teacher-${type||'notice'}`),data};
}
self.addEventListener('install',event=>{event.waitUntil(self.skipWaiting())});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>(key.startsWith('adelia-teacher-shell-')&&key!==CACHE)||(key.startsWith('adelia-teacher-cab-api-')&&key!==CAB_API)).map(key=>caches.delete(key)))).then(()=>self.clients.claim()))});
self.addEventListener('message',event=>{if(event.data?.type==='SKIP_WAITING')self.skipWaiting();if(event.data?.type==='CLEAR_API_CACHE')event.waitUntil(caches.delete(CAB_API))});
self.addEventListener('push',event=>{
  let payload={};try{payload=event.data?.json()||{}}catch(_){try{payload={body:event.data?.text()||''}}catch(__){}}
  const view=notificationView(payload);
  const options={body:view.body,icon:ICON,badge:BADGE,tag:view.tag,renotify:false,silent:false,timestamp:Date.now(),data:{url:view.url,...view.data}};
  event.waitUntil(self.registration.showNotification(view.title,options));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();const raw=event.notification?.data?.url||'/teacher/';let target;
  try{const u=new URL(raw,self.location.origin);target=u.origin===self.location.origin?u.href:new URL('/teacher/',self.location.origin).href}catch(_){target=new URL('/teacher/',self.location.origin).href}
  event.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{for(const client of list){try{const u=new URL(client.url);if(u.origin===self.location.origin&&u.pathname.startsWith('/teacher/')){if('navigate' in client)client.navigate(target);return client.focus()}}catch(_){}}return clients.openWindow?clients.openWindow(target):undefined}));
});
