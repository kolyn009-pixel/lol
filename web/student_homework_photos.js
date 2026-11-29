(()=>{
'use strict';
if(window.__hwPhotos)return;window.__hwPhotos=true;
const MAX_BYTES=10*1024*1024;
if(!document.querySelector('link[data-hwp-css]')){const l=document.createElement('link');l.rel='stylesheet';l.href='/app/student_homework_photos.css?v=20261129-photo3';l.dataset.hwpCss='1';document.head.append(l)}
const ERR={file_required:'Выбери фото.',homework_not_found:'Не нашла это задание. Обнови страницу.',too_many_files:'Можно прикрепить до 10 фото.',homework_completed:'Работа уже принята, фото добавить нельзя.',file_too_large:'Фото больше 10 МБ, попробуй сжать.',unsupported_file_type:'Подойдут фото JPG, PNG, WEBP или HEIC.',attempt_closed:'Работа уже у преподавателя, фото поменять нельзя.'};
/* Перед загрузкой фото пересохраняется в JPEG до 2000 px: так оно легче, повёрнуто правильно и без EXIF (там бывает геолокация). */
async function shrink(f){try{if(!window.createImageBitmap||!/^image\//.test(f.type||''))return f;const bm=await createImageBitmap(f,{imageOrientation:'from-image'});const k=Math.min(1,2000/Math.max(bm.width,bm.height));const c=document.createElement('canvas');c.width=Math.round(bm.width*k);c.height=Math.round(bm.height*k);c.getContext('2d').drawImage(bm,0,0,c.width,c.height);bm.close&&bm.close();const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.85));if(!b)return f;return new File([b],(f.name||'photo').replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg'})}catch(_){return f}}
const msg=e=>ERR[e&&e.code]||'Не получилось загрузить фото. Попробуй ещё раз.';
async function call(path,opt){const r=await fetch('/api'+path,{credentials:'same-origin',...opt});const j=await r.json().catch(()=>({}));if(!r.ok){const e=new Error(j.error||'error');e.code=j.error;throw e}return j}
function mount(anchor,id){
 if(!anchor||anchor.dataset.hwpDone)return;anchor.dataset.hwpDone='1';
 const box=document.createElement('section');box.className='hw-photos-box';box.setAttribute('aria-label','Фото решения');
 box.innerHTML='<p class="hwp-label">Фото решения</p><p class="hwp-hint">Сфотографируй решение из тетради. До 10 фото, каждое до 10 МБ.</p><input class="hwp-input" type="file" accept="image/*" multiple tabindex="-1"><button type="button" class="hwp-add">Добавить фото</button><p class="hwp-status" role="status" aria-live="polite"></p><p class="hwp-error" role="alert"></p><ul class="hwp-grid"></ul>';
 const input=box.querySelector('input'),add=box.querySelector('.hwp-add'),st=box.querySelector('.hwp-status'),er=box.querySelector('.hwp-error'),grid=box.querySelector('.hwp-grid');
 anchor.parentNode.insertBefore(box,anchor);
 /* Работа отправлена (кнопка сдачи исчезла): фото остаются для просмотра, менять их уже нельзя. */
 const lockObs=new MutationObserver(()=>{if(!anchor.isConnected){box.classList.add('hwp-locked');st.textContent=files.length?'Фото отправлены вместе с работой: '+files.length:'';lockObs.disconnect()}});lockObs.observe(box.parentNode,{childList:true,subtree:true});
 let max=10,files=[];
 function draw(){grid.replaceChildren();files.forEach((f,i)=>{const li=document.createElement('li');li.className='hwp-item';const im=document.createElement('img');im.src=f.url;im.alt='Фото решения '+(i+1);im.loading='lazy';const b=document.createElement('button');b.type='button';b.className='hwp-del';b.textContent='×';b.setAttribute('aria-label','Удалить фото '+(i+1));b.onclick=async()=>{b.disabled=true;er.textContent='';try{await call('/student/homework/files/delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({file_id:f.id})});files=files.filter(x=>x.id!==f.id);draw()}catch(e){b.disabled=false;er.textContent=e.code?msg(e):'Не получилось удалить фото. Попробуй ещё раз.'}};li.append(im,b);grid.append(li)});add.disabled=files.length>=max;st.textContent=files.length?'Прикреплено: '+files.length+' из '+max:''}
 async function refresh(){try{const d=await call('/student/homework/files?homework_id='+encodeURIComponent(id));max=d.max_files||10;files=d.current_files||[];draw()}catch{}}
 add.onclick=()=>input.click();
 input.onchange=async()=>{const list=[...input.files];input.value='';er.textContent='';let n=0;add.disabled=true;
  for(const f of list){
   if(files.length>=max){er.textContent=ERR.too_many_files;break}
   n++;st.textContent='Загружаю… '+f.name;
   const g=await shrink(f);
   if(g.size>MAX_BYTES){er.textContent=ERR.file_too_large;continue}
   try{const fd=new FormData();fd.append('homework_id',id);fd.append('file',g);const r=await call('/student/homework/files/upload',{method:'POST',body:fd});if(r.file)files.push(r.file);draw()}catch(e){er.textContent=msg(e);if(e.code==='too_many_files'||e.code==='homework_completed'||e.code==='attempt_closed')break}
  }
  st.textContent=files.length?'Прикреплено: '+files.length+' из '+max:'';add.disabled=files.length>=max};
 refresh();
}
function scan(){const root=document.querySelector('#content');if(!root)return;const id=root.dataset.activeHomework;if(!id)return;
 mount(document.querySelector('#manualHwSubmit'),id);mount(document.querySelector('#studentSubmitHw'),id)}
new MutationObserver(scan).observe(document.body,{childList:true,subtree:true});scan();
})();
