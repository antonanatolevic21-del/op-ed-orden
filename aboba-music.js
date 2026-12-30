// One persistent HTMLAudioElement. Only the site's verified uploads are served.
export function mountMusic({filtered,catalog=filtered,lookup,closeCard}){
 const bridge=window.OC_APP_BRIDGE, toolbar=document.querySelector('.oc-catalog-toolbar')
 if(!toolbar||document.querySelector('#ab-music'))return
 const host=document.createElement('div')
 host.id='ab-music'
 document.querySelector('#oc-main-panel').before(host)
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
 entry.innerHTML='<button data-music="filter">'+svg('play')+'Слушать по фильтру</button>'
 toolbar.before(entry)
 const nav=document.createElement('a')
 nav.className='am-nav'
 const studioURL=active=>{const u=new URL(location.href);if(active)u.searchParams.set('music','1');else u.searchParams.delete('music');return u.pathname+u.search+u.hash}
 const onMusic=()=>new URLSearchParams(location.search).get('music')==='1'
 nav.href=studioURL(true)
 nav.innerHTML=svg('note')+'Музыка'
 const style=document.createElement('style')
 style.textContent=`
 #ab-music-entry,.ab-music-actions{display:flex;gap:7px;flex-wrap:wrap;margin:8px 0}
 #ab-music-entry button,.ab-music-actions button{display:inline-flex;align-items:center;gap:7px;border-radius:12px;background:#281e32;border:1px solid #55415e;color:#ffe1ef;padding:8px 13px;font:650 13px system-ui;cursor:pointer}
 .ab-music-actions button{font-size:12px;padding:5px 9px}
 #ab-music-entry button:hover,.ab-music-actions button:hover{border-color:#ffabc9}
 #opedchart-root .am-nav{flex:none;display:inline-flex;align-items:center;gap:6px;min-height:38px;border-radius:11px;color:#b9efd4;font:650 14px system-ui;padding:7px 12px;text-decoration:none}
 #opedchart-root .am-nav:hover,#opedchart-root .am-nav[aria-current]{background:#153129;color:#72f1ad}
 body.am-active #opedchart-root .oc-tab-panel,body.am-active #oc-main-panel{display:none!important}
 body.am-active #opedchart-root .oc-topbar-nav .oc-tab-btn.active{background:none;border-color:transparent;color:inherit}
 body.am-active .oc-winter-decor,body.am-active .oc-winter-player,body.am-playing .oc-winter-player,body.am-playing .oc-winter-tree{display:none!important}
 @media(max-width:387px){#opedchart-root .oc-topbar-brand{zoom:.56}#opedchart-root .am-nav svg{display:none}}
 #ab-music{display:block;width:100%;margin:auto}
 @media(max-width:680px){#opedchart-root .am-nav{font-size:12px;padding:7px;gap:3px}}
 `
 document.head.append(style)
 root.innerHTML=`<style>
 :host{font:14px/1.45 Inter,system-ui,sans-serif;color:#f6faf8;--green:#69edab;--muted:#a3b2ac;color-scheme:dark;display:block}
 *{box-sizing:border-box} [hidden]{display:none!important}
 button,input,select{font:inherit;color:inherit}button,select{cursor:pointer}
 button{background:transparent;border:0;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:36px;min-width:36px;padding:7px;flex:none}
 button:hover,button[aria-pressed=true]{background:#ffffff12;color:var(--green)}
 button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--green)}
 .studio{display:grid;grid-template-columns:clamp(196px,21%,286px) minmax(0,1fr);gap:10px;background:#090c0b;padding:10px;border-radius:20px;min-height:70vh;isolation:isolate;text-align:left}
 aside,main{background:#121615;border-radius:14px;min-width:0}
 aside{padding:18px 12px;display:flex;flex-direction:column;gap:4px}
 h2,h3,p{margin:0}h2{font-size:23px;margin:0 10px 18px;font-weight:800;letter-spacing:-.8px;display:flex;align-items:center;gap:9px}h2 svg{color:var(--green);width:24px;height:24px}
 .tabs,.library{display:grid;gap:4px;min-width:0}.tabs button,.library button{justify-content:flex-start;text-align:left;gap:12px;padding:11px;min-width:0;color:#c1cbc6;font-weight:600}
 .tabs button[aria-pressed=true],.library button[aria-pressed=true]{background:#24372f;color:var(--green)}
 .library{max-height:48vh;overflow:auto;scrollbar-width:thin;scrollbar-color:#40564b transparent}
 .library button{padding:6px 9px;font-size:13px;font-weight:500;gap:9px}
 .library b{display:grid;place-items:center;flex:none;width:34px;height:34px;border-radius:7px;background:linear-gradient(130deg,#336653,#20372e)}
 .library span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 .aside-label{margin:16px 8px 7px;padding-top:14px;border-top:1px solid #29342f;display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--muted)}
 .hero{border-radius:14px 14px 0 0;background:radial-gradient(ellipse at 12% 0%,#32645288,transparent 70%),linear-gradient(150deg,#1d4437,#162921 65%,#121615);display:flex;align-items:center;gap:24px;padding:24px 28px 20px}
 .album{width:clamp(110px,12vw,165px);aspect-ratio:1;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;overflow:hidden;border-radius:10px;box-shadow:0 8px 22px #0005;flex:none}
 .album .cover{width:100%;height:100%;min-height:0;border-radius:0;object-fit:cover}
 .album span:nth-child(2),.album span:nth-child(3){background:#355d4d}
 .hero section{min-width:0;flex:1}
 h3{font-size:clamp(32px,3.8vw,60px);font-weight:820;line-height:1.12;letter-spacing:-.045em;overflow-wrap:anywhere;margin:8px 0}
 .eyebrow{font-size:11px;letter-spacing:1.9px;text-transform:uppercase;font-weight:700;color:#9beac2}
 .total{color:#c4d6ce;font-size:13px}
 main{padding-bottom:10px;overflow:hidden}
 .controls,.line,.transport,.row,.tools,.footer,.head,.dock,.seek{display:flex;align-items:center;gap:8px}
 .tools{padding:12px 24px;flex-wrap:wrap}
 .tools button,select,.field{border:1px solid #ffffff14;background:#ffffff0b;border-radius:22px;padding:9px 16px;font-weight:550;font-size:13px}
 .tools button:hover,.field:hover{background:#ffffff18}
 option{background:#191f1c}
 select,.field{flex:1;min-width:125px;max-width:100%;height:40px}
 .tools .primary,.transport [data-c=toggle]{background:var(--green);color:#082116;border:none;font-weight:750}
 .tools .primary:hover,.transport [data-c=toggle]:hover{background:#90ffc4;color:#082116}
 .tools .primary{padding:12px 20px}.tools button[aria-pressed=true]{color:#102a20;background:#d7f8e6}
 .tools .kind{padding:7px 12px}
 .hint,.status{font-size:12px;color:var(--muted);margin:0 24px 6px}
 .status{color:var(--green)}.status:empty,.hint:empty{display:none}
 .items{min-height:145px;margin:0 12px}
 .row,.head{padding:7px 12px;gap:12px;border-radius:9px}
 .head{margin:0 12px 4px;color:#94a19b;font-size:12px;border-bottom:1px solid #ffffff14;border-radius:0}
 .head .name{flex:1}.number{text-align:center;width:22px;flex:none;color:#91a398;font-size:13px;font-variant-numeric:tabular-nums}
 .row:hover{background:#ffffff0b}.row.active{color:var(--green);background:#20332a}
 .row.active .number{color:var(--green)}
 .row button:not(.copy){color:#a1b4aa}.row button:hover{color:var(--green)}
 .row .cover{width:42px;height:42px;cursor:pointer}
 .row .copy{padding:3px 0}.row .copy:hover{background:none}
 .tag{background:#232d28;padding:4px 9px;border-radius:7px;font:600 11px system-ui;color:#b9cebf}
 .copy{min-width:0;flex:1;text-align:left;display:block;padding:4px}
 strong,small{display:block;text-overflow:ellipsis;overflow:hidden;white-space:nowrap}
 strong{font-weight:600}small{color:var(--muted);font-size:12px;margin-top:3px}
 .cover{width:48px;height:48px;border-radius:6px;object-fit:cover;flex:none;background:#224334;display:grid;place-items:center;color:var(--green)}
 .footer{justify-content:space-between;padding:8px 24px}
 .empty{color:var(--muted);padding:30px 12px;text-align:center}
 .dock{position:fixed;inset:auto 0 0;margin:auto;z-index:1140;background:#101512;border-top:1px solid #34463d;box-shadow:0 -4px 24px #0004;padding:12px max(16px,calc((100vw - 1300px)/2)) max(12px,env(safe-area-inset-bottom));gap:10px}
 .dock .copy{max-width:320px}.dock .copy:hover{background:transparent}
 .transport{gap:4px}.transport [data-c=toggle]{border-radius:50%;width:41px;height:41px}
 .seek{flex:1;min-width:90px;font-variant-numeric:tabular-nums;font-size:11px;color:var(--muted)}
 input[type=range]{width:100%;min-width:35px;margin:0;accent-color:var(--green);cursor:pointer}
 .volume{display:flex;align-items:center;width:108px;gap:4px;flex:none}.volume input{max-width:66px}
 @media(max-width:995px){.volume{display:none}}
 .dock [data-c=repeat][data-one=true]::after{content:'1';font-size:10px}
 @media(max-width:960px){
 .studio{grid-template-columns:1fr}aside{padding:6px 8px;flex-direction:row;align-items:center}
 .library,.aside-label{display:none}h2{margin:0 8px;font-size:18px}.tabs{display:flex;flex:1}.tabs button{padding:10px;gap:6px}
 .hero{gap:16px;padding:20px}.tools{padding:10px 15px}
 .dock{gap:4px}.dock .cover{width:36px;height:36px}
 }
 @media(max-width:720px){
 .studio{gap:6px;padding:4px;border-radius:14px}h2{display:none}.tabs button{font-size:12px;padding:8px 4px;flex:1;justify-content:center;gap:5px}
 .tabs button svg{width:15px}.hero{padding:16px 12px;gap:14px}.album{width:88px}h3{font-size:26px;margin:5px 0}.eyebrow{font-size:10px}
 .tools{gap:6px;padding:10px}.tools button,.tools .primary,.tools .kind{font-size:12px;padding:7px 11px;min-height:34px}
 .tools .field,select{order:-1;flex:0 0 100%;width:100%}.hint,.status{margin:3px 12px 8px}
 .row,.head{padding:6px;gap:5px}.items,.head{margin:0 4px}.number,.tag{display:none}.row .cover{width:36px;height:36px}.row button{min-width:29px;padding:5px}
 .row .copy{font-size:13px}.row small{font-size:11px}.footer{padding:6px 12px}
 .dock{display:grid;grid-template-columns:34px minmax(0,1fr) auto auto auto;gap:2px;padding:7px 9px max(8px,env(safe-area-inset-bottom))}
 .dock .copy{font-size:12px}.dock small{font-size:11px}.dock .cover{width:32px;height:32px}
 .dock .seek{grid-column:1/-1;grid-row:2;height:21px}
 .dock button{min-width:29px;padding:4px}.transport{gap:0}.transport [data-c=toggle]{width:34px;height:34px}
 .dock [data-c=shuffle],.dock [data-c=repeat],.dock [data-c=saveone]{display:none}
 .controls{display:flex;justify-content:center;padding-bottom:8px;gap:5px;font-size:12px}
 }
 @media(min-width:721px){.controls{display:none}}
 @media(max-width:410px){.tabs button svg{display:none}.tools button svg{width:14px}.tools button,.tools .primary,.tools .kind{padding:6px 8px}.album{width:72px}.tabs button{font-size:11px}.hero h3{font-size:23px}}
 </style>
 <audio crossorigin="anonymous" preload="auto"></audio>
 <div class="studio" hidden>
 <aside><h2>${svg('note')}Музыка</h2>
 <nav class="tabs">${btn('catalog','note','Обзор',true)}${btn('queue','list','Очередь',true)}${btn('saved','add','Плейлисты',true)}</nav>
 <div class="aside-label">Моя библиотека${btn('new','add','Создать плейлист')}</div><div class="library"></div>
 </aside>
 <main>
 <div class="hero"><div class="album" aria-hidden="true"></div><section><div class="eyebrow">Абоба • Музыка</div><h3></h3><div class="total"></div></section></div>
 <div class="tools"></div><div class="controls"></div><div class="hint"></div><div class="status" role="status"></div>
 <div class="head"><span class="number">#</span><span class="name">Трек и исполнитель</span><span>Действия</span></div>
 <div class="items"></div><div class="footer"></div></main></div>
 <div class="space" hidden style="height:112px"></div>
 <section class="dock" aria-label="Плеер" hidden></section>`
 const audio=qs('audio'),panel=qs('.studio'),dock=qs('.dock'),items=qs('.items')
 const aac=!audio.canPlayType('audio/webm; codecs="opus"')||/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
 const file=e=>/^https:\/\/na[ew]dist\.animemusicquiz\.com\/([\w.-]+\.webm)(?:[?#]|$)/i.exec(e?.link||'')?.[1]
 const url=e=>'https://ordennom.ru/aboba-audio?source='+encodeURIComponent(file(e))+'&format='+(aac?'aac':'webm')
 const title=e=>e?.sameSongTitle||e?.title||'Без названия'
 const sub=e=>[e?.type,e?.sameSongTitle?e.title:'',e?.performers?.join(', ')].filter(Boolean).join(' · ')
 const art=e=>{try{const u=new URL(e.image||e.fallbackImage||'',location.href);return (e.image||e.fallbackImage)&&u.protocol==='https:'?u.href:''}catch{return ''}}
 const pic=e=>art(e)?'<img loading="lazy" referrerpolicy="no-referrer" class="cover" decoding="async" alt="" src="'+h(art(e))+'">':'<span class="cover">'+svg('note')+'</span>'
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
  document.body.classList.toggle('am-playing',!!e)
  dock.hidden=qs('.space').hidden=qs('.controls').hidden=!e
  const summary=e?pic(e)+'<button class="copy" data-c="show">'+info(e,notice||sub(e))+'</button>':''
  const mix=btn('shuffle','shuffle','Перемешать')
  const repeat=btn('repeat','repeat',['Без повтора','Повтор очереди','Повтор трека'][mode])
  dock.innerHTML=e?summary+mix+transport()+repeat+'<div class="seek"><span></span><input aria-label="Позиция" type="range" step=".1"><span></span></div><div class="volume">'+btn('mute',audio.muted||!audio.volume?'mute':'sound','Звук')+'<input aria-label="Громкость" type="range" min="0" max="1" step=".01" value="'+(audio.muted?0:audio.volume)+'"></div>'+btn('saveone','add','В плейлист')+btn('show','list','Очередь')+btn('stop','close','Закрыть плеер'):''
  qs('.controls').innerHTML=e?mix+repeat+'<small>'+['Без повтора','Вся очередь','Один трек'][mode]+'</small>'+btn('saveone','add','Текущий трек',true):''
  root.querySelectorAll('[data-c=shuffle]').forEach(x=>x.setAttribute('aria-pressed',String(mixed)))
  root.querySelectorAll('[data-c=repeat]').forEach(x=>{x.setAttribute('aria-pressed',String(!!mode));x.dataset.one=String(mode===2)})
  if(!panel.hidden)mark()
  clock()
 }
 function mark(){
  for(const node of items.children)if(node.hasAttribute('data-i'))node.classList.toggle('active',!!current()&&key(shown[+node.dataset.i])===key(current()))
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
  if(!panel.hidden&&view==='queue'&&page!==Math.floor(pos/PAGE)){page=Math.floor(pos/PAGE);fill()}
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
 try{const v=localStorage.getItem('ab-music-level');if(v!==null)audio.volume=+v}catch{}
 function volume(v){
  audio.volume=Math.min(1,Math.max(0,v));audio.muted=false
  try{localStorage.setItem('ab-music-level',audio.volume)}catch{}
  const range=qs('.volume input')
  if(range){range.value=audio.volume;qs('[data-c=mute]').innerHTML=svg(audio.volume?'sound':'mute')}
 }
 root.addEventListener('input',e=>{
  if(e.target.closest('.volume'))volume(+e.target.value)
  else if(e.target.type==='range')audio.currentTime=+e.target.value
 })
 root.addEventListener('wheel',e=>{
  if(e.target.closest('.volume')&&e.deltaY&&!e.ctrlKey&&!e.metaKey){e.preventDefault();volume((audio.muted?0:audio.volume)-Math.sign(e.deltaY)*.05)}
 },{passive:false})
 let pending=null,kind='',timer,chartScroll=0,sourceList=null,index=[],base=[],version=0,albumKey='',filterMode=false
 const PAGE=20, normalize=value=>String(value ?? '').normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[\p{P}\p{S}\s]+/gu,' ').trim()
 const compact=v=>v.replaceAll(' ','')
 const searchCache=new WeakMap()
 function indexed(e){
  let text=searchCache.get(e)
  if(text===undefined){
   const parts=[e.title,e.sameSongTitle,...(e.alternativeTitles||[]),...(e.performers||[]),e.type,e.year].filter(Boolean).map(normalize)
   text=parts.join(' ')+' '+parts.map(compact).join(' ')
   searchCache.set(e,text)
  }
  return text
 }
 const available=()=>filterMode?filtered():catalog()
 function prepare(){
  const list=available()
  if(sourceList===list)return
  sourceList=list;base=playable(list);index=new Array(base.length)
  const id=++version
  let i=0
  function batch(){
   if(id!==version||panel.hidden)return
   const until=performance.now()+4
   while(i<base.length&&performance.now()<until){index[i]=indexed(base[i]);i++}
   if(i<base.length)setTimeout(batch,15)
  }
  setTimeout(batch,20)
 }
 function draw(){
  clearTimeout(timer)
  root.querySelectorAll('.tabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.c===view)))
  const all=rows()
  if(!selected())selection=all[0]?.id||''
  const choices=all.map(p=>'<option value="'+h(p.id)+'" '+(p.id===selection?'selected':'')+'>'+h(p.title)+' · '+p.trackIds.length+'</option>').join('')
  const saved=view==='saved',browse=view==='catalog',q=view==='queue'
  qs('.library').innerHTML=all.map((p,i)=>'<button data-c="pick" data-key="'+i+'" aria-pressed="'+(saved&&p.id===selection)+'"><b>'+svg('note')+'</b><span>'+h(p.title)+'<small>'+p.trackIds.length+' треков</small></span></button>').join('')||'<button data-c="new">'+svg('add')+'Новый плейлист</button>'
  const controls=qs('.tools')
  controls.innerHTML=(saved&&choices?'<select aria-label="Плейлист">'+choices+'</select>':'')+
    (browse?'<input type="search" class="field" placeholder="Трек, аниме или исполнитель" aria-label="Поиск музыки" value="'+h(search)+'">':'')+
    (q||saved&&pending?'':'<button class="primary" data-c="all">'+svg('play')+'Слушать</button>')+
    (browse?['','OP','ED'].map((k,i)=>'<button class="kind" data-c="kind" data-kind="'+k+'" aria-pressed="'+(kind===k)+'">'+['Все','OP','ED'][i]+'</button>').join('')+'<button data-c="scope" aria-pressed="'+filterMode+'">По фильтру</button>':'')+
    (saved?(pending&&choices?btn('append','add','Добавить',true):'')+'<button data-c="new">Новый</button>'+(!pending&&choices?'<button data-c="rename">Переименовать</button><button data-c="delete">Удалить</button>':''):'<button data-c="save">В плейлист</button>')
  qs('.hint').textContent=browse?(filterMode?'Применены фильтры из каталога.':''):q?'Изменения очереди не меняют сохранённый плейлист.':(pending?'Добавить: '+(pending.length===1?title(pending[0]):pending.length+' треков')+'. ':'')+'Плейлисты видны в подборках профиля. До 200 треков в каждом.'
  if(browse){
   prepare()
   qs('.field').oninput=e=>{
    search=e.target.value;page=0;clearTimeout(timer)
    timer=setTimeout(()=>{timer=0;fill()},120)
   }
  }
  if(qs('select'))qs('select').onchange=e=>{selection=e.target.value;page=0;draw()}
  fill()
 }
 function fill(){
  const q=view==='queue',saved=view==='saved'
  if(q)shown=queue
  else if(saved)shown=playable((selected()?.trackIds||[]).map(id=>lookup(String(id))))
  else{
   const words=normalize(search).split(' ').filter(Boolean)
   shown=!kind&&!words.length?base:base.filter((e,i)=>{
    if(kind&&kind!==e.type)return false
    if(!words.length)return true
    const text=index[i]??(index[i]=indexed(e))
    return words.every(w=>text.includes(w))
   })
  }
  page=Math.max(0,Math.min(page,Math.ceil(shown.length/PAGE)-1))
  const visible=shown.slice(page*PAGE,page*PAGE+PAGE)
  qs('h3').textContent=q?'Очередь':saved?(selected()?.title||'Плейлисты'):filterMode?'Из каталога':kind==='OP'?'Опенинги':kind==='ED'?'Эндинги':'Опенинги и эндинги'
  qs('.total').textContent='Треков: '+shown.length.toLocaleString('ru-RU')
  const covers=shown.slice(0,4)
  const id=covers.map(key).join(',')
  if(id!==albumKey||!qs('.album').children.length){
   albumKey=id
   qs('.album').innerHTML=Array.from({length:4},(_,i)=>covers[i]?pic(covers[i]):'<span class="cover">'+svg('note')+'</span>').join('')
  }
  items.innerHTML=visible.map((e,k)=>{
   const i=page*PAGE+k
   return '<div class="row" data-i="'+i+'"><span class="number">'+(i+1)+'</span>'+pic(e)+'<button class="copy" data-c="single">'+info(e)+'</button><span class="tag">'+h(e.type)+'</span>'+
   (q?btn('up','up','Выше')+btn('down','down','Ниже'):btn('enqueue','add','В очередь'))+
   (saved||q?btn('remove','close','Убрать'):btn('one','list','В плейлист'))+'</div>'
  }).join('')||'<div class="empty">'+(q?'Выбери треки в обзоре':saved?(rows().length?'Нет доступных треков':'Создай плейлист или выбери трек в обзоре'):!sourceList?.length?'Загружаем каталог…':'Ничего не нашли. Попробуй другое название или измени фильтры.')+'</div>'
  mark()
  qs('.footer').innerHTML='<small>'+(shown.length>PAGE?'Страница '+(page+1)+' из '+Math.ceil(shown.length/PAGE):'')+'</small>'+(shown.length>PAGE?'<div>'+btn('back','prev','Назад')+btn('forward','next','Далее')+'</div>':'')
  if(qs('[data-c=back]')){qs('[data-c=back]').disabled=!page;qs('[data-c=forward]').disabled=(page+1)*PAGE>=shown.length}
 }
 function open(name,add=null,fromHistory=false){
  if(panel.hidden){
   chartScroll=window.scrollY
   if(!fromHistory&&!onMusic())history.pushState({...history.state,music:true},'',studioURL(true))
   document.body.classList.add('am-active')
   nav.setAttribute('aria-current','page')
   panel.hidden=false
  }
  pending=add;view=name;page=name==='queue'?Math.max(0,Math.floor(pos/PAGE)):0
  if(name!=='catalog')search=''
  status('');draw();paint();window.scrollTo(0,0)
 }
 function close(restore=true){
  if(panel.hidden)return
  clearTimeout(timer);panel.hidden=true;nav.removeAttribute('aria-current')
  document.body.classList.remove('am-active')
  if(onMusic())history.replaceState(history.state,'',studioURL(false))
  items.replaceChildren();shown=[];pending=null;sourceList=null;base=[];index=[];version++
  if(restore)window.scrollTo(0,chartScroll)
 }
 function place(){
  const chart=document.querySelector('.oc-topbar-nav [data-tab="chart"]')||document.querySelector('.oc-tabs [data-tab="chart"]')
  if(chart&&nav.parentNode!==chart.parentNode)chart.after(nav)
 }
 place()
 const top=document.querySelector('#opedchart-root')
 if(top)new MutationObserver(place).observe(top,{childList:true})
 nav.onclick=e=>{if(e.metaKey||e.ctrlKey||e.shiftKey)return;e.preventDefault();open('catalog')}
 window.addEventListener('popstate',()=>onMusic()?open('catalog',null,true):close())
 document.addEventListener('click',e=>{
  if(!e.isTrusted||panel.hidden||e.target.closest('.am-nav')||e.ctrlKey||e.metaKey)return
  const tab=e.target.closest('.oc-tab-btn,.oc-topbar-brand,.oc-topbar-events')
  if(!tab)return
  if(tab.dataset.tab==='chart'&&bridge.snapshot().activeTab==='chart'){
   e.preventDefault();e.stopImmediatePropagation();close()
  }else close(false)
 },true)
 root.addEventListener('error',e=>{
  if(e.target.matches?.('img.cover')){const fallback=document.createElement('span');fallback.className='cover';fallback.innerHTML=svg('note');e.target.replaceWith(fallback)}
 },true)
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
  const b=ev.target.closest('[data-c]')||ev.target.closest('.row .cover');if(!b)return
  const a=b.dataset.c||'single',i=Number(b.closest('.row')?.dataset.i),e=shown[i]
  if(timer&&view==='catalog'&&['save','all'].includes(a)){clearTimeout(timer);timer=0;fill()}
  if(a==='pick'){selection=rows()[+b.dataset.key]?.id;open('saved',pending);return}
  if(a==='kind'){kind=b.dataset.kind;page=0;draw();return}
  if(a==='scope'){filterMode=!filterMode;page=0;draw();return}
  if(a==='new'&&view!=='saved')open('saved')
  if(['catalog','queue','saved'].includes(a))return open(a)
  if(['append','new','rename','delete'].includes(a)||a==='remove'&&view==='saved')return void edit(a,e)
  if(['up','down','remove'].includes(a))return change(i,a)
  switch(a){
   case 'single':if(view==='queue'){failed=0;start(i)}else begin(shown,i);break
   case 'all':if(shown.length){begin(shown)}else status('Нет доступных треков');break
   case 'one':open('saved',[e]);break
   case 'saveone':open('saved',[current()]);break
   case 'save':if(!shown.length)status('Сначала выбери треки');else if(shown.length>200)status('В подборку помещается 200 треков. Сузь выборку.');else open('saved',shown.slice());break
   case 'enqueue':enqueue(e);break
   case 'back':page--;fill();qs('.tools').scrollIntoView();break
   case 'forward':page++;fill();qs('.tools').scrollIntoView();break
   case 'show':open('queue');break
   
   case 'stop':stop();if(!panel.hidden&&view==='queue')draw();break
   case 'prev':prev();break
   case 'next':next();break
   case 'toggle':toggle();break
   case 'mute':if(!audio.volume)volume(.5);else audio.muted=!audio.muted;paint();break
   case 'repeat':mode=(mode+1)%3;paint();break
   case 'shuffle':{
    const keep=current()
    mixed=!mixed
    if(mixed){
     queue=queue.filter(x=>x!==keep)
     for(let j=queue.length-1;j>0;j--){const k=Math.floor(Math.random()*(j+1));[queue[j],queue[k]]=[queue[k],queue[j]]}
     queue.unshift(keep)
    }else queue=original.slice()
    pos=queue.indexOf(keep);page=Math.floor(pos/PAGE);draw();paint();break
   }
  }
 })
 panel.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape')close()})
 entry.onclick=ev=>{
  const a=ev.target.closest('button')?.dataset.music
  if(a==='open')open(current()?'queue':'catalog')
  if(a==='filter'){const list=playable(filtered());if(list.length)begin(list);else{filterMode=true;open('catalog')}}
 }
 if(onMusic())open('catalog',null,true)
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
   if(b.dataset.c==='save'){closeCard();open('saved',[e])}
   else if(b.dataset.c==='listen'){closeCard();begin([e])}
   else{enqueue(e);b.textContent='В очереди ✓'}
  }
  node.append(box)
 }
 if(card){new MutationObserver(decorate).observe(card,{childList:true});decorate()}
 let account=bridge.snapshot().currentUser?.uid
 window.addEventListener('oped:app-data-updated',()=>{
  const uid=bridge.snapshot().currentUser?.uid
  if(account&&account!==uid){stop();close();selection='';pending=null}
  account=uid
  if(!panel.hidden&&!saving){
   if(view==='catalog'&&sourceList!==available()){prepare();fill()}
   if(view==='saved')draw()
  }
 })
}
