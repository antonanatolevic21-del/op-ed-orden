// One persistent HTMLAudioElement. Only the site's verified uploads are served.
export function mountMusic({filtered,lookup,closeCard}){
 const bridge=window.OC_APP_BRIDGE, toolbar=document.querySelector('.oc-catalog-toolbar')
 if(!toolbar||document.querySelector('#ab-music'))return
 const host=document.createElement('div')
 host.id='ab-music'
 document.body.append(host)
 const root=host.attachShadow({mode:'open'})
 const icon={
 play:'M6 4l13 8-13 8Z',pause:'M8 5v14M16 5v14',prev:'M5 5v14M19 5L8 12l11 7Z',next:'M19 5v14M5 5l11 7-11 7Z',
 list:'M4 5h16M4 12h16M4 19h9M17 16l4 3-4 3Z',close:'M6 6l12 12M6 18L18 6',
 note:'M9 17V5l11-2v12M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M20 15a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0',
 add:'M5 12h14M12 5v14',up:'M5 15l7-7 7 7',down:'M5 9l7 7 7-7',
 shuffle:'M3 6h3c6 0 6 12 12 12h3m-3-3 3 3-3 3M3 18h3c2 0 3-2 4-3m4-6q1-3 4-3h3m-3-3 3 3-3 3',
 repeat:'M20 10V8a3 3 0 0 0-3-3H5l3-3M5 5l3 3M4 14v2a3 3 0 0 0 3 3h12l-3 3m3-3-3-3'}
 const svg=n=>'<svg width="19" height="19" viewBox="0 0 24 24" fill="'+(['play','prev','next'].includes(n)?'currentColor':'none')+'" stroke="currentColor" stroke-width="'+(n==='pause'?4:1.9)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+icon[n]+'"/></svg>'
 const btn=(act,n,label,visible=false)=>'<button data-c="'+act+'" title="'+label+'" aria-label="'+label+'">'+svg(n)+(visible?label:'')+'</button>'
 const h=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
 const qs=s=>root.querySelector(s)
 const entry=document.createElement('div')
 entry.id='ab-music-entry'
 entry.innerHTML='<button data-music="open">'+svg('note')+'Музыка</button><button data-music="filter">'+svg('play')+'Слушать по фильтру</button>'
 toolbar.before(entry)
 const style=document.createElement('style')
 style.textContent='#ab-music-entry,.ab-music-actions{display:flex;gap:7px;flex-wrap:wrap;margin:8px 0} #ab-music-entry button,.ab-music-actions button{display:inline-flex;align-items:center;gap:7px;border-radius:12px;background:#281e32;border:1px solid #55415e;color:#ffe1ef;padding:8px 13px;font:650 13px system-ui;cursor:pointer} #ab-music-entry button:first-child{background:#ffaccb;color:#261422;border-color:transparent} .ab-music-actions button{font-size:12px;padding:5px 9px} #ab-music-entry button:hover,.ab-music-actions button:hover{border-color:#ffabc9;filter:brightness(1.12)}'
 document.head.append(style)
 root.innerHTML=`<style>
 :host{font:14px/1.4 Inter,system-ui,sans-serif;color:#f9f4ff;--pink:#ffa8c7;--muted:#c0b3ce;color-scheme:dark}
 *{box-sizing:border-box} [hidden]{display:none!important}
 button,input,select{font:inherit;color:inherit}button,select{cursor:pointer}
 button{background:transparent;border:0;border-radius:11px;display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:36px;min-width:36px;padding:6px;flex:none}
 button:hover,button[aria-pressed=true]{background:#433049;color:var(--pink)}button:disabled{opacity:.4;cursor:default}
 button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--pink);outline-offset:1px}
 .dock,dialog{background:#1b1624;color:#fff4fb;border:1px solid #514057;box-shadow:0 12px 50px #0009}
 .dock{position:fixed;inset:auto 12px max(12px,env(safe-area-inset-bottom));margin:auto;max-width:920px;border-radius:20px;z-index:1140;padding:10px 14px;display:flex;align-items:center;gap:10px}
 .line,.transport,header,.row,.tools,.tabs{display:flex;align-items:center;gap:6px}
 .transport{gap:2px}.copy{min-width:0;flex:1;text-align:left;display:block;padding:4px 6px}
 strong,small{display:block;text-overflow:ellipsis;overflow:hidden;white-space:nowrap}small{color:var(--muted);font-size:12px;margin-top:3px}
 .cover{width:48px;height:48px;border-radius:11px;object-fit:cover;flex:none;background:#493148;display:grid;place-items:center;color:var(--pink)}
 .seek{display:flex;align-items:center;gap:6px;flex:1;min-width:100px;font-variant-numeric:tabular-nums;font-size:11px;color:var(--muted)}
 input[type=range]{width:100%;min-width:35px;margin:0;accent-color:var(--pink);cursor:pointer}
 .transport [data-c=toggle],.primary{background:var(--pink);color:#281427;font-weight:700}
 .transport [data-c=toggle]{border-radius:50%;width:40px;height:40px}
 dialog{width:min(660px,96vw);padding:20px;border-radius:22px;max-height:91dvh;overflow:auto;scrollbar-width:thin}
 dialog[open]{display:flex;flex-direction:column;max-height:92dvh}dialog>*{flex:none}dialog .items{flex:1 1 auto;min-height:84px}dialog::backdrop{background:#06030bcc;backdrop-filter:blur(4px)}
 header{justify-content:space-between}h2{font-size:23px;margin:0;letter-spacing:-.7px}
 .tabs{margin:14px 0;overflow:auto;scrollbar-width:thin;background:#110d18;border-radius:13px;padding:4px}
 .tabs button{flex:1;font-weight:600;white-space:nowrap;font-size:13px}
 .tools{flex-wrap:wrap;margin-bottom:10px}
 .tools button,select,.field{border:1px solid #493750;background:#2c2237;border-radius:10px;padding:8px 12px}
 select,.field{flex:1;min-width:110px;width:100%;max-width:100%;height:39px}
 .tools .primary{background:var(--pink);color:#291224}.tools .primary:hover,.transport [data-c=toggle]:hover{background:#ffcade;color:#291224}
 .items{overflow:auto;max-height:42dvh;min-height:120px;scrollbar-color:#82678f transparent;scrollbar-width:thin;overscroll-behavior:contain}
 .row{padding:7px 3px;border-bottom:1px solid #34273e}.row .cover{width:37px;height:37px;border-radius:8px}
 .row.active{color:var(--pink);background:#352337;border-radius:10px}
 .hint,.status{font-size:12px;color:var(--muted);margin:7px 0}.status{color:var(--pink)}
 .footer{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:12px}
 .now{border-top:1px solid #493750;margin-top:10px;padding-top:10px}
 .empty{color:var(--muted);padding:24px 12px;text-align:center}
 @media(max-width:680px){
 dialog{padding:13px}.dock{gap:1px;flex-wrap:wrap;inset:auto 5px max(5px,env(safe-area-inset-bottom));padding:8px}
 .dock .cover{width:34px;height:34px}.dock .copy{font-size:12px}
 .dock .seek{order:10;flex:0 0 100%;height:20px}.row{gap:1px}.row button{min-width:30px}
 .tools button{padding:7px 9px}.tabs button{font-size:12px;padding:5px}.transport{gap:0}
 .now .cover{display:none}.now .copy{font-size:12px}
 }@media(max-width:380px){.dock .cover,.row .cover{display:none}.dock button{min-width:30px}}
 </style>
 <audio crossorigin="anonymous" preload="auto"></audio>
 <div class="space" hidden style="height:112px"></div>
 <section class="dock" aria-label="Плеер" hidden></section>
 <dialog aria-label="Музыка"><header><h2>Музыка</h2>${btn('dismiss','close','Свернуть')}</header>
 <nav class="tabs"><button data-c="catalog">Каталог</button><button data-c="queue">Очередь</button><button data-c="saved">Плейлисты</button></nav>
 <div class="tools"></div><div class="hint"></div><div class="status" role="status"></div>
 <div class="items"></div><div class="footer"></div><section class="now"></section></dialog>`
 const audio=qs('audio'),dialog=qs('dialog'),dock=qs('.dock'),items=qs('.items')
 const aac=!audio.canPlayType('audio/webm; codecs="opus"')||/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
 const file=e=>/^https:\/\/na[ew]dist\.animemusicquiz\.com\/([\w.-]+\.webm)(?:[?#]|$)/i.exec(e?.link||'')?.[1]
 const url=e=>'https://ordennom.ru/aboba-audio?source='+encodeURIComponent(file(e))+'&format='+(aac?'aac':'webm')
 const title=e=>e?.sameSongTitle||e?.title||'Без названия'
 const sub=e=>[e?.type,e?.sameSongTitle?e.title:'',e?.performers?.join(', ')].filter(Boolean).join(' · ')
 const art=e=>{try{const u=new URL(e.image||e.fallbackImage||'',location.href);return (e.image||e.fallbackImage)&&u.protocol==='https:'?u.href:''}catch{return ''}}
 const pic=e=>art(e)?'<img loading="lazy" referrerpolicy="no-referrer" class="cover" alt="" src="'+h(art(e))+'">':'<span class="cover">'+svg('note')+'</span>'
 const info=(e,s=sub(e))=>'<strong>'+h(title(e))+'</strong><small>'+h(s)+'</small>'
 const key=e=>String(e.id)
 const playable=a=>a.filter(e=>file(e))
 const rows=()=>bridge.profileData()?.collections||[]
 const time=t=>isFinite(t)?Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0'):'0:00'
 let queue=[],original=[],pos=-1,mode=0,mixed=false,view='catalog',selection='',page=0,search='',shown=[],failed=0,notice='',saving=false,preloaded='',serial=0
 const current=()=>queue[pos]
 const selected=()=>rows().find(p=>p.id===selection)
 const status=t=>qs('.status').textContent=t
 const nextIndex=()=>pos+1<queue.length?pos+1:mode===1?0:-1
 const transport=()=>'<div class="transport">'+btn('prev','prev','Предыдущий')+btn('toggle',audio.paused?'play':'pause',audio.paused?'Слушать':'Пауза')+btn('next','next','Следующий')+'</div>'
 function clock(){
  root.querySelectorAll('.seek').forEach(el=>{
   const range=el.querySelector('input')
   range.max=audio.duration||1;range.value=audio.currentTime||0
   range.disabled=!Number.isFinite(audio.duration)
   el.firstElementChild.textContent=time(audio.currentTime)
   el.lastElementChild.textContent=time(audio.duration)
  })
 }
 function paint(){
  const e=current()
  qs('.now').hidden=!e
  dock.hidden=qs('.space').hidden=!e
  const summary=e?pic(e)+'<button class="copy" data-c="show">'+info(e,notice||sub(e))+'</button>':''
  dock.innerHTML=e?summary+transport()+'<div class="seek"><span></span><input aria-label="Позиция" type="range" step=".1"><span></span></div>'+btn('show','list','Очередь')+btn('stop','close','Закрыть плеер'):''
  qs('.now').innerHTML=e?'<div class="line">'+summary+transport()+'</div><div class="line">'+btn('shuffle','shuffle','Перемешать')+btn('repeat','repeat',['Без повтора','Повтор очереди','Повтор трека'][mode])+ '<small>'+['Без повтора','Вся очередь','Один трек'][mode]+'</small><span style="flex:1"></span>'+btn('saveone','add','В плейлист',true)+'</div>':''
  const mix=qs('[data-c=shuffle]'),repeat=qs('[data-c=repeat]')
  mix?.setAttribute('aria-pressed',String(mixed));repeat?.setAttribute('aria-pressed',String(!!mode))
  clock()
 }
 function toggle(){if(audio.paused){if(audio.error){failed=0;start(pos)}else play()}else audio.pause()}
 function play(){
  const n=serial
  audio.play().catch(err=>{if(n===serial&&err.name==='NotAllowedError'){notice='Нажми ▶ для продолжения';paint()}})
 }
 function media(){
  if(!navigator.mediaSession||!current())return
  const m=navigator.mediaSession,e=current()
  try{m.metadata=new MediaMetadata({title:title(e),artist:sub(e),album:'Абоба',artwork:art(e)?[{src:art(e)}]:[]})}catch{}
  for(const [name,fn] of Object.entries({play,pause:()=>audio.pause(),previoustrack:prev,nexttrack:next,seekto:d=>{if(isFinite(d.seekTime))audio.currentTime=d.seekTime}})){
   try{m.setActionHandler(name,fn)}catch{}
  }
 }
 function start(i){
  if(!queue[i])return
  pos=i;serial++;notice='Загрузка…'
  document.querySelectorAll('video,audio').forEach(x=>{if(!x.paused)x.pause()})
  audio.src=url(current());play();media();paint()
  if(dialog.open&&view==='queue'){page=Math.floor(pos/40);draw()}
 }
 function next(){const i=nextIndex();failed=0;if(i>=0)start(i);else if(queue.length)start(0)}
 function prev(){failed=0;if(audio.currentTime>4)audio.currentTime=0;else start(pos>0?pos-1:queue.length-1)}
 function begin(list,i=0){
  if(!list.length){status('Нет доступных треков');return}
  queue=list.slice();original=queue.slice();mixed=false;failed=0;start(i)
 }
 function stop(){
  serial++;audio.pause();audio.removeAttribute('src');audio.load();queue=[];original=[];pos=-1;notice='';mixed=false;paint()
  if(navigator.mediaSession){navigator.mediaSession.metadata=null;for(const n of ['play','pause','nexttrack','previoustrack','seekto'])try{navigator.mediaSession.setActionHandler(n,null)}catch{}}
 }
 audio.onended=()=>{if(mode===2)start(pos);else if(nextIndex()>=0)start(nextIndex());else{notice='Очередь закончилась';paint()}}
 audio.onerror=()=>{
  if(!current()||!audio.hasAttribute('src'))return
  if(++failed<Math.min(5,queue.length)&&nextIndex()>=0){status('Недоступный трек пропущен');start(nextIndex())}
  else{notice='Не удалось загрузить. Нажми ▶ ещё раз';paint()}
 }
 audio.onplaying=()=>{
  failed=0;notice='';paint();media()
  const e=queue[nextIndex()]
  if(e&&url(e)!==preloaded&&mode!==2&&!navigator.connection?.saveData){
   preloaded=url(e)
   fetch(preloaded,{method:'HEAD',credentials:'omit'}).catch(()=>{})
  }
 }
 audio.onpause=()=>{if(current())paint()}
 audio.ontimeupdate=audio.ondurationchange=clock
 document.addEventListener('play',e=>{if(e.target instanceof HTMLMediaElement&&e.target!==audio)audio.pause()},true)
 root.addEventListener('input',e=>{if(e.target.type==='range')audio.currentTime=+e.target.value})
 let pending=null
 function draw(){
  root.querySelectorAll('.tabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.c===view)))
  const all=rows()
  if(!selected())selection=all[0]?.id||''
  const choices=all.map(p=>'<option value="'+h(p.id)+'" '+(p.id===selection?'selected':'')+'>'+h(p.title)+' · '+p.trackIds.length+'</option>').join('')
  const saved=view==='saved',catalog=view==='catalog',q=view==='queue'
  const controls=qs('.tools')
  controls.innerHTML=(saved&&choices?'<select aria-label="Плейлист">'+choices+'</select>':'')+
    (catalog?'<input class="field" placeholder="Поиск по выборке" aria-label="Поиск по выборке" value="'+h(search)+'">':'')+
    (q?'':saved&&pending?'':'<button class="primary" data-c="all">'+svg('play')+'Слушать</button>')+
    (saved?(pending&&choices?btn('append','add','Добавить',true):'')+'<button data-c="new">Новый</button>'+(!pending&&choices?'<button data-c="rename">Переименовать</button><button data-c="delete">Удалить</button>':''):'<button data-c="save">В плейлист</button>')
  qs('.hint').textContent=catalog?'Выборка из общего чарта с текущими фильтрами.':q?'Изменения очереди не меняют сохранённый плейлист.':(pending?'Добавить: '+(pending.length===1?title(pending[0]):pending.length+' треков')+'. ':'')+'Плейлисты видны в подборках профиля. До 200 треков в каждом.'
  if(catalog)qs('.field').oninput=e=>{search=e.target.value;page=0;fill()}
  if(qs('select'))qs('select').onchange=e=>{selection=e.target.value;page=0;fill()}
  fill()
 }
 function fill(){
  const q=view==='queue',saved=view==='saved'
  shown=q?queue:saved?playable((selected()?.trackIds||[]).map(id=>lookup(String(id)))):playable(filtered()).filter(e=>!search||[title(e),e.title,sub(e)].join(' ').toLowerCase().includes(search.toLowerCase()))
  page=Math.max(0,Math.min(page,Math.ceil(shown.length/40)-1))
  items.innerHTML=shown.slice(page*40,page*40+40).map((e,k)=>{
   const i=page*40+k
   return '<div class="row '+((q?i===pos:current()&&key(e)===key(current()))?'active':'')+'" data-i="'+i+'">'+pic(e)+'<button class="copy" data-c="single">'+info(e)+'</button>'+
   (q?btn('up','up','Выше')+btn('down','down','Ниже'):btn('enqueue','add','В очередь'))+
   (saved||q?btn('remove','close','Убрать'):btn('one','list','В плейлист'))+'</div>'
  }).join('')||'<div class="empty">'+(q?'Выбери треки в каталоге':saved?(rows().length?'Нет доступных треков':'Создай плейлист или выбери трек в каталоге'):'Нет треков. Проверь фильтры или дождись загрузки каталога.')+'</div>'
  items.scrollTop=0
  qs('.footer').innerHTML='<small>'+shown.length+' треков'+(shown.length>40?' · Страница '+(page+1)+' из '+Math.ceil(shown.length/40):'')+'</small>'+(shown.length>40?'<div>'+btn('back','prev','Назад')+btn('forward','next','Далее')+'</div>':'')
 }
 function open(name,add=null){
  pending=add;view=name;page=name==='queue'?Math.max(0,Math.floor(pos/40)):0;search='';status('')
  if(!dialog.open)dialog.showModal()
  draw();paint()
 }
 function enqueue(e){
  if(!current()){begin([e]);return}
  if(queue.some(x=>key(x)===key(e))){status('Уже в очереди');return}
  queue.push(e);original.push(e);status('Добавлено в очередь')
 }
 async function edit(action,e){
  if(saving)return
  const user=bridge.snapshot().currentUser
  if(!user?.authenticated){status('Для сохранения войди в аккаунт Абобы.');return}
  const profile=bridge.profileData()
  if(!profile||profile.authUid&&profile.authUid!==user.uid){status('Дождись загрузки профиля и попробуй снова.');return}
  let lists=structuredClone(rows()),p=lists.find(x=>x.id===selection)
  if(action==='new'){
   if(lists.length>=40){status('В профиле уже 40 подборок');return}
   const name=prompt('Название плейлиста')?.trim()
   if(!name)return
   p={id:'music_'+crypto.randomUUID(),title:name.slice(0,100),description:'',trackIds:[]};lists.push(p)
  }
  if(!p)return
  if(action==='delete'){
   if(!confirm('Удалить подборку «'+p.title+'» из профиля?'))return
   lists=lists.filter(x=>x!==p)
  }
  if(action==='rename'){
   const name=prompt('Название плейлиста',p.title)?.trim()
   if(!name)return
   p.title=name.slice(0,100)
  }
  if(action==='remove'){
   if(!confirm('Убрать трек из подборки «'+p.title+'»?'))return
   p.trackIds=p.trackIds.filter(id=>String(id)!==key(e))
  }
  if(pending&&['new','append'].includes(action)){
   const ids=[...new Set([...p.trackIds,...pending.map(key)])]
   if(ids.length>200){status('Больше 200 треков. Сузь выборку или добавляй по одному.');return}
   p.trackIds=ids
  }
  try{
   saving=true;status('Сохраняю…')
   await bridge.saveCollections(lists)
   pending=null;selection=p.id;page=0;draw();status('Сохранено в подборках профиля')
  }catch{status('Не получилось сохранить. Проверь соединение и аккаунт.')}finally{saving=false}
 }
 function change(i,action){
  const keep=current(),e=queue[i]
  if(action==='remove'){
   queue.splice(i,1);original=original.filter(x=>x!==e)
   if(!queue.length)stop()
   else if(e===keep)start(Math.min(i,queue.length-1))
   else pos=queue.indexOf(keep)
  }else{
   const j=i+(action==='up'?-1:1)
   if(!queue[j])return
   ;[queue[i],queue[j]]=[queue[j],queue[i]];pos=queue.indexOf(keep)
   mixed=false;original=queue.slice()
  }
  draw();paint()
 }
 root.addEventListener('click',ev=>{
  if(ev.target===dialog){const r=dialog.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)dialog.close();return}
  const b=ev.target.closest('[data-c]');if(!b)return
  const a=b.dataset.c,i=Number(b.closest('.row')?.dataset.i),e=shown[i]
  if(['catalog','queue','saved'].includes(a))return open(a)
  if(['append','new','rename','delete'].includes(a)||a==='remove'&&view==='saved')return void edit(a,e)
  if(['up','down','remove'].includes(a))return change(i,a)
  switch(a){
   case 'single':if(view==='queue'){failed=0;start(i)}else{begin(shown,i);open('queue')}break
   case 'all':if(shown.length){begin(shown);open('queue')}else status('Нет доступных треков');break
   case 'one':open('saved',[e]);break
   case 'saveone':open('saved',[current()]);break
   case 'save':if(!shown.length)status('Сначала выбери треки');else if(shown.length>200)status('В подборку помещается 200 треков. Сузь выборку.');else open('saved',shown.slice());break
   case 'enqueue':enqueue(e);break
   case 'back':page--;fill();break
   case 'forward':page++;fill();break
   case 'show':open('queue');break
   case 'dismiss':dialog.close();break
   case 'stop':stop();break
   case 'prev':prev();break
   case 'next':next();break
   case 'toggle':toggle();break
   case 'repeat':mode=(mode+1)%3;paint();break
   case 'shuffle':{
    const keep=current()
    mixed=!mixed
    if(mixed){
     queue=queue.filter(x=>x!==keep)
     for(let j=queue.length-1;j>0;j--){const k=Math.floor(Math.random()*(j+1));[queue[j],queue[k]]=[queue[k],queue[j]]}
     queue.unshift(keep)
    }else queue=original.slice()
    pos=queue.indexOf(keep);page=Math.floor(pos/40);draw();paint();break
   }
  }
 })
 dialog.addEventListener('keydown',e=>e.stopPropagation())
 entry.onclick=ev=>{
  const a=ev.target.closest('button')?.dataset.music
  if(a==='open')open(current()?'queue':'catalog')
  if(a==='filter'){const list=playable(filtered());if(list.length)begin(list);else open('catalog')}
 }
 const card=document.querySelector('#oc-opening-modal')
 function decorate(){
  const node=card.querySelector('.oc-opening-title-block')
  if(!node||node.querySelector('.ab-music-actions'))return
  const e=lookup(card.querySelector('[data-entry-id]')?.dataset.entryId)
  if(!file(e))return
  const box=document.createElement('div')
  box.className='ab-music-actions'
  box.innerHTML=btn('listen','note','Слушать',true)+btn('add','add','В очередь',true)+btn('save','list','В плейлист',true)
  box.onclick=ev=>{
   const b=ev.target.closest('button');if(!b)return
   ev.stopPropagation()
   if(b.dataset.c==='save')open('saved',[e])
   else if(b.dataset.c==='listen'){closeCard();begin([e])}
   else{enqueue(e);b.textContent='В очереди ✓'}
  }
  node.append(box)
 }
 if(card){new MutationObserver(decorate).observe(card,{childList:true});decorate()}
 let account=bridge.snapshot().currentUser?.uid
 window.addEventListener('oped:app-data-updated',()=>{
  const uid=bridge.snapshot().currentUser?.uid
  if(account&&account!==uid){stop();dialog.close();selection='';pending=null}
  account=uid
  if(dialog.open&&!saving&&(!shown.length||view==='saved'))draw()
 })
}
