import {stageNames} from './music-readings.js?v=1'
// One persistent HTMLAudioElement. Only the site's verified uploads are served.
export function mountMusic({filtered,catalog=filtered,lookup,closeCard,scores,loadSongTitles,artistAlbums,releaseAlbums,normalizeImage}){
 scores??={avg:e=>{const values=Object.values(e.scores||{}).filter(Number.isFinite);return values.length?values.reduce((a,b)=>a+b,0)/values.length:null},mine:e=>window.OC_APP_BRIDGE.userScore(e.id),compare:(x,op,y)=>Number.isFinite(x)&&({'>':x>y,'<':x<y,'>=':x>=y,'<=':x<=y,'=':Math.abs(x-y)<.05})[op],allowed:(e,c,m,t)=>!(c&&e.isChinese||m&&e.isMovie||t&&e.isShortened)}
 const bridge=window.OC_APP_BRIDGE, toolbar=document.querySelector('.oc-catalog-toolbar')
 if(!toolbar||document.querySelector('#ab-music'))return
 const host=document.createElement('div')
 host.id='ab-music'
 document.querySelector('#oc-main-panel').before(host)
 const root=host.attachShadow({mode:'open'})
 const icon={
 copySong:'M9 9h12v12H9z M15 6V3H3v12h3',
 thumb:'M7 10v11H3V10zM7 10l5-7q1-2 2 0c1 2 0 4 0 6h5q3 0 2 3l-2 7q-.5 2-3 2H7',
 sound:'M3 9h4l5-4v14l-5-4H3ZM16 9a5 5 0 0 1 0 6M19 5a10 10 0 0 1 0 14',mute:'M3 9h4l5-4v14l-5-4H3ZM16 9l6 6M22 9l-6 6',
 heart:'M12 21 3.6 12.6C-2 6.7 6.5-.3 12 6.2 17.5-.3 26 6.7 20.4 12.6Z',
 people:'M15 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 21v-2a6 6 0 0 1 6-5h4a6 6 0 0 1 6 5v2M18 5a4 4 0 0 1 0 7M20 15q3 1 3 6',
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
 const studioURL=active=>{const u=new URL(location.href);u.searchParams.delete('artist');if(active)u.searchParams.set('music','1');else u.searchParams.delete('music');return u.pathname+u.search+u.hash}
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
 .dock .load-report{position:absolute;bottom:calc(100% + 8px);left:50%;transform:translateX(-50%);width:min(680px,calc(100vw - 20px));display:flex;align-items:center;gap:10px;padding:12px 14px;background:#1a231f;border:1px solid #45594f;border-radius:14px;box-shadow:0 6px 24px #0006;text-align:left;white-space:normal;box-sizing:border-box}
 .dock .load-report[hidden]{display:none}
 .load-report>div{flex:1;min-width:0;overflow-wrap:anywhere;user-select:text}
 .dock .load-report strong,.dock .load-report small{display:block;white-space:normal;font-size:13px;line-height:1.4;color:#fff}
 .dock .load-report small{color:#b4c9bd;font-size:12px;margin-top:3px}
 .dock .load-report [data-c=report-copy]{color:var(--green);font-size:13px;padding:6px 10px;background:#293b32}
 .dock .load-report [data-c=report-hide]{font-size:21px}
 @media(max-width:550px){.dock .load-report{display:grid;grid-template-columns:1fr auto;gap:6px}.load-report>div{grid-column:1/-1}.load-report button{justify-self:start}}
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
 .tabs button{padding:10px 9px}
 .tabs svg{flex:none}
 .heart[aria-pressed=true],.row .heart[aria-pressed=true]{color:#70edb0}
 .heart[aria-pressed=true] svg{fill:currentColor}
 .artists{display:grid;grid-template-columns:repeat(auto-fill,minmax(158px,1fr));gap:12px;padding:8px 10px 15px}
 .artist-card{position:relative;min-width:0;background:#1a211e;border-radius:15px;overflow:hidden}
 .artist-card>button:first-child{width:100%;display:block;text-align:left;padding:13px 13px 16px}
 .artist-card .cover{width:100%;height:auto;aspect-ratio:1;border-radius:50%;margin:0 auto 13px;object-fit:cover}
 .artist-card .disc{display:grid;place-items:center;position:relative;isolation:isolate;background:repeating-radial-gradient(circle,#fff1 0 1px,transparent 1px 5px),conic-gradient(from 25deg,#151919,#303336,#111514,#33393a,#141619);box-shadow:0 6px 12px #0005}
 .disc::before{content:'';position:absolute;inset:19%;border-radius:50%;background:linear-gradient(140deg,hsl(var(--tone) 65% 70%),hsl(calc(var(--tone) + 32) 50% 32%));z-index:-1}
 .disc span{font-size:clamp(20px,2.4vw,36px);font-weight:850;letter-spacing:-.06em;color:#fff;text-shadow:0 1px 6px #0003}
 .artist-card>button:first-child:hover .disc{transform:rotate(-5deg)}
 .artist-card .heart{position:absolute;top:8px;right:8px;background:#0b1412eb;border-radius:50%}
 .artist-card .heart:hover{background:#21533f}
 .track{overflow:hidden}
 .song-line{display:flex;align-items:center;gap:4px;min-width:0}
 .dock .song-line{flex:1;max-width:380px}
 .dock .song-line .heart{flex:none;padding:5px;min-width:30px;min-height:30px}
 .dock .song-line .heart:hover{color:var(--green)}
 @media(max-width:720px){.dock .song-line{gap:0}}
 .song-line button.copy-song,.dock .song-line button.copy-song{min-width:25px;min-height:25px;padding:4px;flex:none;color:#a6bcb2}
 .song-line button.copy-song:hover{color:var(--green);background:#ffffff14}
 .song-line .copy-song svg{height:15px;width:15px}
 .row .title,.row .by{min-height:0;min-width:0;display:block;padding:0;max-width:100%;text-align:left;color:inherit}
 .row .title:hover,.row .by:hover{text-decoration:underline;background:none;color:var(--green)}
 .fresh-label{display:inline-block;background:#204638;color:#8effc5;border-radius:4px;padding:0 5px;margin-right:5px;font-weight:700;font-size:11px}
 .row .credits{margin-top:3px;color:var(--muted);font-size:12px;line-height:1.55;white-space:normal;overflow-wrap:anywhere}
 .row .by{display:inline;padding:0;border-radius:0;font:inherit;white-space:normal}
 .insights{padding:0 24px}.insights:empty{display:none}
 .numbers,.privacy,.leaders{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:#b9c9bf;margin:10px 0}
 .numbers span{background:#1d3028;border-radius:10px;padding:10px 14px;flex:auto}
 .numbers b{color:#8bf7bf;font-size:18px;margin-left:6px}
 .privacy span{flex:1;min-width:158px}.privacy button,.leaders button{color:var(--green);background:#25342e;padding:6px 10px;min-height:32px}
 .masters{display:flex;gap:8px;flex-wrap:wrap;margin:8px 20px}
 .masters:empty{display:none}.masters button{background:#21392f;color:#adf2cf;padding:8px 12px;border-radius:20px}
 .row .unavailable{font-size:11px;color:#adbbbc;max-width:84px}
 @media(max-width:960px){.tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));flex:1;gap:3px}.tabs button{padding:6px;justify-content:center;min-height:32px}.studio aside{align-self:start}}
 @media(max-width:720px){.insights{padding:0 11px}.tabs button{font-size:12px;min-width:0;gap:4px;padding:5px 2px}.artists{grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;padding:5px}.artist-card>button:first-child{padding:10px}.artist-card .heart{min-width:30px;min-height:30px;padding:4px}.numbers span{padding:5px 8px}.numbers b{font-size:15px}.row .credits{font-size:11px}.row .unavailable{max-width:48px}.row .heart{padding:3px;min-width:25px}.masters{margin:8px 10px}.tabs svg{display:none}.row .title{padding:0}}
 .picker{position:fixed;inset:0;margin:auto;background:#18201d;border:1px solid #35443d;box-shadow:0 20px 70px #0009;border-radius:20px;padding:18px;color:#f4faf6;width:min(410px,94vw);max-width:94vw;max-height:min(680px,90dvh);font:14px/1.35 Inter,system-ui,sans-serif;overscroll-behavior:contain}
 .picker[open]{display:flex;flex-direction:column;gap:12px}
 .picker::backdrop{background:#020606a8}
 .picker header,.picker footer,.picker label,.add-new,.p-title{display:flex;align-items:center;gap:10px}
 .picker header{justify-content:space-between;font-size:19px;font-weight:750}
 .picker footer{border-top:1px solid #ffffff19;padding-top:12px;justify-content:flex-end}
 .picker footer button{font-weight:650;padding:9px 16px;border-radius:24px}
 .picker button:disabled{opacity:.42;cursor:default}
 .picker .field{flex:none;padding:9px 13px;width:100%;border-radius:11px}
 .picker .results{overflow:auto;overscroll-behavior:contain;min-height:44px;scrollbar-width:thin;scrollbar-color:#456957 transparent}
 .picker label{padding:7px;cursor:pointer;border-radius:10px}
 .picker label:hover{background:#ffffff0b}
 .picker label:has(input:checked){background:#1f382c}
 .picker label:has(input:disabled){opacity:.7;cursor:default}
 .picker input[type=checkbox]{accent-color:var(--green);height:19px;width:19px;flex:none}
 .picker .p-icon{border-radius:8px;display:grid;place-items:center;background:linear-gradient(145deg,#467362,#204034);width:38px;height:38px;flex:none}
 .picker .p-meta{flex:1;min-width:0}
 .picker .p-title{background:#101715;border-radius:12px;padding:8px}
 .picker .p-title .cover{width:38px;height:38px}
 .add-new{color:var(--green);justify-content:flex-start;padding:6px 8px}
 .picker .p-note{font-size:12px;color:#acbfb6}
 .picker .p-msg{font-size:13px;color:#ffcaab}
 .picker .p-msg:empty{display:none}
 .picker .newname{display:flex;gap:7px}
 .picker .newname input{flex:1}
 .picker .primary{background:var(--green);color:#082116}
 .toast{position:fixed;bottom:110px;left:50%;transform:translateX(-50%);background:#d6ffeb;color:#113426;border-radius:14px;font-weight:650;padding:12px 20px;box-shadow:0 8px 24px #0006;z-index:2147483640;width:max-content;max-width:92vw}
 @media(max-width:600px){.picker{margin:auto 0 0;width:100%;max-width:100%;max-height:88dvh;border-radius:21px 21px 0 0;padding:16px 16px max(16px,env(safe-area-inset-bottom))}.picker .field{font-size:16px}}
 .filters{margin:0 22px 10px;padding:14px;border:1px solid #35443e;background:#171e1b;border-radius:15px}
 .fhead,.checks,.fgroup{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
 .fhead{justify-content:space-between;margin-bottom:12px}
 .fhead button{font-size:12px;color:var(--green);background:#243830;padding:6px 10px}
 .fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(204px,100%),1fr));gap:10px}
 .fields label{display:flex;flex-direction:column;gap:5px;font-size:12px;min-width:0;color:#c3d3cc}
 .fields .fgroup{display:grid;grid-template-columns:1fr 1fr}
 .fields input,.fields select{order:0;flex:none;min-width:0;width:100%;height:37px;box-sizing:border-box;background:#101613;border:1px solid #39483f;border-radius:9px;padding:6px 10px;color:#ebfff5;font-size:13px;font-weight:450}
 .fields input:disabled,.fields select:disabled{opacity:.55}
 .checks{gap:9px 16px;margin:12px 0 0}
 .checks label{display:flex;align-items:center;gap:6px;cursor:pointer;font-size:12px}
 .checks input{accent-color:var(--green);width:15px;height:15px;margin:0}
 .tools [data-c=filters]{display:inline-flex;gap:6px;align-items:center}
 @media(max-width:720px){.filters{margin:0 8px 10px;padding:10px}.fields{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.fields input,.fields select{font-size:14px;padding:5px}.fields .fgroup{gap:4px;grid-template-columns:45% minmax(0,1fr)}.fields .sort{grid-column:1/-1}.fhead{gap:4px}.fhead button{min-height:32px}.checks{display:grid;grid-template-columns:1fr 1fr}}
 .dock [data-c=saveone]{border:1.5px solid currentColor;border-radius:50%;min-width:26px;width:26px;min-height:26px;height:26px;padding:3px;color:var(--green)}
 @media(max-width:720px){.dock{grid-template-columns:34px minmax(0,1fr) auto auto auto auto}.dock [data-c=saveone]{display:inline-flex;margin:0 3px}}
 @media(max-width:379px){.dock{grid-template-columns:minmax(0,1fr) auto auto auto auto}.dock .cover{display:none}}
 .editor form{display:grid;gap:14px}.editor .ed-body{display:flex;align-items:flex-start;gap:12px}
 .editor .ed-fields{min-width:0;flex:1;overflow-wrap:anywhere}
 .editor .p-icon{width:50px;height:50px;border-radius:12px;background:linear-gradient(145deg,#347954,#1c3e33);color:#abfcd5}
 .editor .p-icon svg{width:25px;height:25px}
 .editor label{display:block;color:#ccded4;padding:0 0 7px;font-size:12px;cursor:default}
 .editor label:hover{background:none}.editor .field{background:#0d1411;border:1px solid #456357}
 .editor .field:focus{outline:2px solid var(--green)}
 .editor input+.p-note{margin-top:10px}
 .editor .p-note{line-height:1.55}.editor .danger{background:#ffb1b8;color:#40131d}
 .editor .danger:hover{background:#ffc9cf}.editor form button[disabled]{opacity:.5}
 @media(max-width:390px){.editor .p-icon{display:none}}
 .artform{display:flex;align-items:center;gap:14px;background:#111916;border:1px dashed #405e50;padding:12px;border-radius:14px}
 .artform .preview{width:85px;height:85px;flex:none;display:grid;place-items:center;background:linear-gradient(135deg,#367858,#244139);color:#aff7d2;border-radius:10px}
 .preview svg{width:32px;height:32px}
 .plist-thumb,.custom-art{width:100%;height:100%;object-fit:cover;border-radius:inherit;min-width:0;min-height:0}
 .custom-art{grid-column:1/-1;grid-row:1/-1}
 .artform .choose{background:#264538;color:#abffcf;padding:7px 9px;font-size:13px;font-weight:650}
 .artform .erase,.artform .bad{color:#ffbabb;font-size:12px}
 .artform small{white-space:normal;margin-top:6px}
 .inline-art .preview{width:62px;height:62px}.inline-art .artform{padding:9px}
 .picker:has(.inline-art:not([hidden])){max-height:91dvh}
 .picker .results:empty{display:none}
 @media(max-width:390px){.artform{gap:9px;padding:8px}.artform .preview{width:68px;height:68px}.artform .choose{font-size:12px}}
 .shelf{padding:10px 24px 0}
 .shelf-header,.shift,.tiles{display:flex;align-items:center;gap:8px}
 .shelf-header{margin-bottom:10px;font-size:16px}
 .shelf-header strong{flex:1}
 .shelf-header button{background:#ffffff0b;border-radius:22px;font-size:13px;padding:7px 13px}
 .shelf-header button:disabled{opacity:.35;cursor:default}
 .shift{gap:4px}.shift button{padding:6px;min-width:32px;min-height:32px}
 .tiles{position:relative;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-color:#456957 transparent;scrollbar-width:thin;padding-bottom:5px;align-items:stretch}
 .tile{position:relative;display:block;width:clamp(128px,11vw,162px);padding:9px;text-align:left;border-radius:13px;border:1px solid transparent;background:#1a211e}
 .tile[aria-pressed=true]{border-color:#68edac;background:#203b30;color:#95ffcb}
 .tile[aria-pressed=true]::after{content:'✓';position:absolute;top:15px;right:15px;width:23px;height:23px;border-radius:50%;background:#69edab;color:#092119;display:grid;place-items:center;font-weight:800;box-shadow:0 2px 6px #0005}
 .tile:focus-visible{outline-offset:-3px}
 .tile-img{display:grid;width:100%;aspect-ratio:1;border-radius:8px;overflow:hidden;grid-template-columns:1fr;grid-template-rows:1fr;margin-bottom:9px;background:linear-gradient(140deg,#4c8270,#203e39 70%,#1d3331)}
 .library b.liked-cover,.tile-img.liked-cover{background:linear-gradient(140deg,#5226b4,#7367d7 55%,#a7e9dd);color:white}.liked-cover svg{fill:currentColor}
 .tile-img.mosaic{grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(2,minmax(0,1fr))}
 .tile-img .cover,.tile-img .plist-thumb{width:100%;height:100%;min-height:0;min-width:0;border-radius:0;object-fit:cover}
 .tile-img.blank{place-items:center;color:#bcfddd}.blank svg{width:34%;height:34%}
 .tile strong{font-size:14px}.tile small{margin-top:2px}
 @media(max-width:720px){.shelf{padding:7px 10px 0}.shelf-header{font-size:14px;gap:5px}.shelf-header button{padding:5px 8px;min-height:30px;font-size:12px}.shift button{padding:4px;min-width:27px}.tile{width:115px;padding:7px}.tile strong{font-size:13px}.tile-img{margin-bottom:6px}}
 .reactions{display:flex;align-items:center;gap:3px;flex:none}
 .reactions button[data-vote="-1"] svg{transform:rotate(180deg)}
 .row .reactions button[aria-pressed=true]{color:#79f1b8;background:#20503f}
 .row .reactions button[data-vote="-1"][aria-pressed=true]{color:#ffadb5;background:#552e38}
 .row .reactions button[aria-pressed=true] svg{fill:currentColor}
 .tools [data-c=saveMix]{color:var(--green);border-color:#397359}
 @media(max-width:720px){.row:has(.reactions){display:grid;grid-template-columns:37px minmax(0,1fr) repeat(3,30px);row-gap:2px}.row:has(.reactions) .track{grid-column:2/-1}.row .reactions{grid-column:2;justify-self:start;gap:6px}.row .reactions button{min-width:36px}.row:has(.reactions) .cover{grid-row:1}.row:has(.reactions) .track{grid-row:1}}
 </style>
 <audio crossorigin="anonymous" preload="auto"></audio>
 <div class="studio" hidden>
 <aside><h2>${svg('note')}Музыка</h2>
 <nav class="tabs">${btn('catalog','note','Обзор',true)}${btn('artists','people','Исполнители',true)}${btn('mixes','shuffle','Миксы',true)}${btn('favorites','heart','Избранное',true)}${btn('queue','list','Очередь',true)}${btn('saved','add','Плейлисты',true)}</nav>
 <div class="aside-label">Моя библиотека${btn('new','add','Создать плейлист')}</div><div class="library"></div>
 </aside>
 <main>
 <div class="hero"><div class="album" aria-hidden="true"></div><section><div class="eyebrow">Абоба • Музыка</div><h3></h3><div class="total"></div></section></div>
 <section class="shelf" hidden><div class="shelf-header"><strong>Мои плейлисты</strong><span class="shift" hidden>${btn('leftShelf','prev','Предыдущие плейлисты')}${btn('rightShelf','next','Следующие плейлисты')}</span>${btn('new','add','Новый',true)}</div><div class="tiles" role="group" aria-label="Выбор плейлиста"></div></section>
 <div class="tools"></div><section class="filters" hidden></section><div class="controls"></div><div class="hint"></div><div class="status" role="status"></div>
 <div class="insights"></div><div class="masters"></div><div class="head"><span class="number">#</span><span class="name">Трек и исполнитель</span><span>Действия</span></div>
 <div class="items"></div><div class="footer"></div></main></div>
 <div class="space" hidden style="height:112px"></div>
 <section class="dock" aria-label="Плеер" hidden></section>
 <dialog class="picker" aria-label="Добавить в плейлист"></dialog>
 <dialog class="editor picker" aria-labelledby="ed-heading"></dialog><div class="toast" role="status" hidden></div>`
 const audio=qs('audio'),panel=qs('.studio'),dock=qs('.dock'),items=qs('.items')
 const aac=!audio.canPlayType('audio/webm; codecs="opus"')||/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
 const file=e=>/^https:\/\/na[ew]dist\.animemusicquiz\.com\/([\w.-]+\.webm)(?:[?#]|$)/i.exec(e?.link||'')?.[1]
 const url=e=>'https://ordennom.ru/aboba-audio?source='+encodeURIComponent(file(e))+'&format='+(aac?'aac':'webm')
 // AniSongDB metadata is keyed only by exact catalog filenames.
 let titles={},titlesLoading=false
 const song=e=>e?.songTitle||titles[file(e)]?.[0]||''
 const credit=e=>titles[file(e)]?.[1]||e?.performers?.join(', ')||''
 const queryText=e=>[song(e)||e?.sameSongTitle,credit(e)].filter(Boolean).join(' — ')
 function loadTitles(){
  if(titlesLoading)return
  titlesLoading=true
  const source=loadSongTitles?loadSongTitles():fetch(new URL('./song-titles.json?v=1',import.meta.url)).then(r=>r.json())
  source.then(data=>{
   titles=data;searchCache=new WeakMap();if(sourceList)buildIndex()
   if(!panel.hidden)fill()
   if(current()){paint();media()}
   if(card)decorate()
  }).catch(()=>{titlesLoading=false})
 }
 function copySongButton(e){
  if(!song(e)&&!e?.sameSongTitle)return ''
  return '<button class="copy-song" data-c="copySong" aria-label="Копировать название и исполнителя" title="Копировать: '+h(queryText(e))+'">'+svg('copySong')+'</button>'
 }
 async function copySong(e){return copyText(queryText(e))}
 async function copyText(text,diagnostic=false){
  try{await navigator.clipboard.writeText(text)}
  catch{
   const tmp=document.createElement('textarea')
   tmp.value=text;tmp.style.cssText='position:fixed;top:0;opacity:0'
   document.body.append(tmp);tmp.select()
   try{if(!document.execCommand('copy'))throw Error()}catch{toast('Не удалось скопировать. Проверь доступ к буферу обмена.');return}finally{tmp.remove()}
  }
  if(diagnostic){const button=report.querySelector('[data-c=report-copy]');button.textContent='Скопировано';setTimeout(()=>button.textContent='Скопировать',1500);return}
  toast('Скопировано: '+text)
 }
 const title=e=>song(e)||e?.sameSongTitle||e?.title||'Без названия'
 const sub=e=>song(e)?credit(e):[e?.type,e?.sameSongTitle?e.title:'',e?.performers?.join(', ')].filter(Boolean).join(' · ')
 const art=e=>{try{const u=new URL(e.image||e.fallbackImage||'',location.href);return (e.image||e.fallbackImage)&&u.protocol==='https:'?u.href:''}catch{return ''}}
 const pic=e=>art(e)?'<img loading="lazy" referrerpolicy="no-referrer" class="cover" decoding="async" alt="" src="'+h(art(e))+'">':'<span class="cover">'+svg('note')+'</span>'
 const info=(e,s=sub(e))=>'<strong>'+h(title(e))+'</strong><small>'+h(s)+'</small>'
 const key=e=>String(e.id)
 const playable=a=>a.filter(e=>file(e))
 const rows=()=>bridge.profileData()?.collections||[]
 const time=t=>isFinite(t)?Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0'):'0:00'
 let queue=[],original=[],pos=-1,mode=0,mixed=false,view='catalog',selection='',page=0,search='',shown=[],failed=0,notice='',saving=false,ahead=null,activeBlob='',serial=0
 const current=()=>queue[pos]
 const favoriteId=':favorites'
 const favoriteList=()=>({id:favoriteId,title:'Избранные песни',trackIds:[...lib.tracks].reverse()})
 const selected=()=>selection===favoriteId?favoriteList():rows().find(p=>p.id===selection)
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
 const report=document.createElement('aside')
 report.className='load-report'
 report.hidden=true
 report.innerHTML='<div><strong role="status"></strong><small></small></div><button type="button" data-c="report-copy">Скопировать</button><button type="button" data-c="report-hide" aria-label="Закрыть сообщение">×</button>'
 let reportTimer,reportId='',reportStart=0,reportText='',lastIssue=''
 function hideReport(){
  clearTimeout(reportTimer);report.hidden=true;reportId='';lastIssue=''
 }
 function reportLoad(reason,detail='',remember=false){
  const e=current()
  if(!e)return
  clearTimeout(reportTimer)
  if(reportId!==key(e))lastIssue=''
  reportId=key(e)
  const seconds=Math.round((performance.now()-reportStart)/1000)
  const state=['нет метаданных','есть метаданные','данных для старта пока мало','идёт буферизация','данные доступны'][audio.readyState]
  const network=['нет запроса','ожидание','загрузка','источник не выбран'][audio.networkState]
  const snapshot=[title(e),file(e),aac?'AAC':'WebM',seconds+' с',state,network,'позиция '+Math.floor(audio.currentTime||lastPosition||0)+' с',detail].filter(Boolean).join(' · ')
  reportText=[reason,snapshot,lastIssue].filter(Boolean).join('\n')
  if(remember)lastIssue=reason+' '+detail
  report.querySelector('strong').textContent=reason
  report.querySelector('small').textContent=snapshot
  if(report.hidden)report.querySelector('[data-c=report-copy]').textContent='Скопировать'
  report.hidden=false
 }
 function mediaIssue(){
  const code=audio.error?.code
  return [null,'Браузер прервал загрузку','Ошибка сети при загрузке аудио','Браузер не смог декодировать аудио','Браузер не смог открыть источник аудио'][code]||'Ошибка воспроизведения'
 }
 function httpIssue(code){
  return ({403:'Сервер отклонил запрос',404:'Файл не найден',410:'Файл больше недоступен',416:'Сервер отклонил диапазон байтов',422:'Не удалось подготовить аудио',429:'Слишком много запросов',502:'Ошибка получения аудио на сервере',503:'Сервис временно недоступен',504:'Сервер не дождался ответа'})[code]||'Неожиданный ответ сервера'
 }
 function paint(){
  const e=current()
  document.body.classList.toggle('am-playing',!!e)
  dock.hidden=qs('.space').hidden=qs('.controls').hidden=!e
  const summary=e?pic(e)+'<div class="song-line"><button class="copy" data-c="show">'+info(e,notice||sub(e))+'</button>'+copySongButton(e)+heart('like',key(e),lib.tracks.has(key(e)))+'</div>':''
  const mix=btn('shuffle','shuffle','Перемешать')
  const repeat=btn('repeat','repeat',['Без повтора','Повтор очереди','Повтор трека'][mode])
  dock.innerHTML=e?summary+mix+transport()+repeat+'<div class="seek"><span></span><input aria-label="Позиция" type="range" step=".1"><span></span></div><div class="volume">'+btn('mute',audio.muted||!audio.volume?'mute':'sound','Звук')+'<input aria-label="Громкость" type="range" min="0" max="1" step=".01" value="'+(audio.muted?0:audio.volume)+'"></div>'+btn('saveone','add','В плейлист')+btn('show','list','Очередь')+btn('stop','close','Закрыть плеер'):''
  if(e)dock.append(report)
  qs('.controls').innerHTML=e?mix+repeat+'<small>'+['Без повтора','Вся очередь','Один трек'][mode]+'</small>':''
  root.querySelectorAll('[data-c=shuffle]').forEach(x=>x.setAttribute('aria-pressed',String(mixed)))
  root.querySelectorAll('[data-c=repeat]').forEach(x=>{x.setAttribute('aria-pressed',String(!!mode));x.dataset.one=String(mode===2)})
  if(!panel.hidden)mark()
  clock()
 }
 function mark(){
  if(view==='artists')return
  for(const node of items.children)if(node.hasAttribute('data-i')&&shown[+node.dataset.i])node.classList.toggle('active',!!current()&&key(shown[+node.dataset.i])===key(current()))
 }
 let resumeTimer=0
 function cancelResume(){clearTimeout(resumeTimer);resumeTimer=0}
 function reloadAt(position,finalAttempt=false){
  if(!current())return
  cancelResume();serial++
  notice='Загрузка…'
  audio.src=activeBlob||url(current())+(needsReload?'&retry='+Date.now():'')
  needsReload=false
  // Setting the default playback position before metadata arrives preserves the user gesture.
  if(position>0)audio.currentTime=position
  play(finalAttempt);paint()
 }
 function resume(){
  if(!current()||!audio.paused)return
  cancelResume()
  const at=audio.currentTime,n=serial
  hideReport();reportStart=performance.now()
  if(audio.error||needsReload){retried=false;reloadAt(at||lastPosition);return}
  play()
  if(audio.ended)return
  const stuck=()=>n===serial&&!audio.paused&&!audio.ended&&Math.abs(audio.currentTime-at)<.04
  resumeTimer=setTimeout(()=>{
   if(!stuck())return
   let seekable=false
   for(let i=0;i<audio.seekable.length;i++)if(audio.seekable.start(i)<=at&&at<=audio.seekable.end(i))seekable=true
   if(seekable)audio.currentTime=at
   resumeTimer=setTimeout(()=>{if(stuck())reloadAt(at)},1700)
  },950)
 }
 function toggle(){if(audio.paused)resume();else audio.pause()}
 // Some browsers leave play() pending forever on a stalled range request.
 let startup=null,needsReload=false
 function clearStartup(){
  const job=startup
  startup=null
  if(job){clearInterval(job.pulse);clearTimeout(job.probeTimer);clearTimeout(job.hint);clearTimeout(job.timer);job.controller.abort()}
 }
 async function readAudioResponse(r,job,live){
  const total=Number(r.headers.get('content-length'))||0
  const kb=n=>Math.ceil(n/1024)+' КБ'
  const reader=r.body?.getReader()
  if(!reader)return r.blob()
  const parts=[]
  let received=0,lastPaint=-1000
  function update(){
   job.detail='HTTP '+r.status+' · '+kb(received)+(total?' из '+kb(total):'')
   if(performance.now()-lastPaint<800||!live()||report.hidden)return
   lastPaint=performance.now()
   reportLoad(received?'Получаем аудио':'Сервер ответил, ждём первые байты',job.detail)
  }
  update()
  try{
   while(live()){
    const {value,done}=await reader.read()
    if(done)break
    received+=value.byteLength
    if(received>20000000)throw new RangeError('size')
    parts.push(value)
    update()
   }
   return new Blob(parts,{type:r.headers.get('content-type')})
  }finally{reader.releaseLock()}
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)startup?.check()})
 window.addEventListener('pageshow',()=>startup?.check())
 function watchStartup(finalAttempt=false){
  clearStartup()
  const job=startup={controller:new AbortController(),serial,deadline:Date.now()+(finalAttempt?6500:26500)}
  const live=()=>startup===job&&serial===job.serial&&current()&&!audio.paused&&!audio.ended
  job.check=()=>{
   if(startup!==job||serial!==job.serial||!current())return
   if(Date.now()>=job.deadline){
    failStart('Время ожидания истекло',job.detail,true)
    return
   }
   if(!job.retrying||report.hidden)return
   const secs=Math.max(0,Math.ceil((job.deadline-Date.now())/1000))
   const text=job.detail+(job.probe?' · '+job.probe:'')
   reportLoad('Повторная загрузка · осталось '+secs+' с',text)
  }
  job.pulse=setInterval(job.check,1000)
  job.hint=setTimeout(()=>{if(live()&&!job.retrying)reportLoad(finalAttempt?'Файл получен, ждём запуска в браузере':audio.readyState===0?'Браузер ещё не получил данные о треке':'Ждём данные для воспроизведения')},3000)
  function failStart(reason,detail,expired=false){
   if(!expired&&!live())return
   if(job.probe)detail=[detail,job.probe].filter(Boolean).join(' · ')
   reportLoad(!navigator.onLine?'Браузер сообщает об отсутствии сети':reason||(finalAttempt?'Файл получен, но воспроизведение не началось':'Повторный запрос не завершился за 18 с'),detail)
   lastPosition=audio.currentTime||lastPosition
   clearStartup();cancelResume();serial++;needsReload=true
   audio.pause();audio.removeAttribute('src');audio.load();releaseBlob()
   notice=navigator.onLine?'Не загрузилось. Нажми ▶ для повтора':'Нет сети. Нажми ▶ после подключения'
   paint()
  }
  async function retry(){
   if(!live())return
   if(finalAttempt||!navigator.onLine){failStart();return}
   job.retrying=true
   job.deadline=Math.min(job.deadline,Date.now()+18000)
   notice='Повторная загрузка…';paint()
   job.detail='Повторный запрос · ждём ответ сервера'
   reportLoad('Запрашиваем файл целиком',job.detail,true)
   job.timer=setTimeout(job.check,18000)
   // Test response headers independently only when the full request is also silent.
   job.probeTimer=setTimeout(()=>{
    if(!live()||job.headers)return
    job.probe='проверка HEAD…'
    fetch(url(current())+'&check='+Date.now(),{method:'HEAD',credentials:'omit',cache:'no-store',redirect:'error',signal:job.controller.signal})
     .then(r=>{job.probe='HEAD '+r.status}).catch(e=>{job.probe='HEAD '+e.name})
   },4000)
   try{
    // Bypass a wedged partial response. Keep the stream if it recovers first.
    const r=await fetch(url(current())+'&retry='+Date.now(),{credentials:'omit',redirect:'error',cache:'no-store',signal:job.controller.signal})
    job.headers=true
    if(r.status!==200||!r.headers.get('content-type')?.startsWith('audio/')||Number(r.headers.get('content-length'))>20000000){
     failStart(r.status!==200?httpIssue(r.status):Number(r.headers.get('content-length'))>20000000?'Аудиофайл больше 20 МБ':'Сервер вернул не аудио','HTTP '+r.status);return
    }
    const blob=await readAudioResponse(r,job,live)
    if(!live())return
    if(!blob.size||blob.size>20000000){failStart(blob.size?'Аудиофайл больше 20 МБ':'Получен пустой файл','HTTP '+r.status);return}
    const at=audio.currentTime||lastPosition
    job.detail='HTTP '+r.status+' · '+Math.ceil(blob.size/1024)+' КБ'
    if(!report.hidden)reportLoad('Файл получен. Запускаем воспроизведение',job.detail,true)
    releaseBlob();activeBlob=URL.createObjectURL(blob)
    reloadAt(at,true)
   }catch(err){if(live())failStart(err instanceof RangeError?'Аудиофайл больше 20 МБ':'Не удалось получить аудио при повторной загрузке',job.detail+' · '+err.name)}
  }
  job.timer=setTimeout(()=>{
   if(finalAttempt||!audio.readyState&&!navigator.connection?.saveData)retry()
   else job.timer=setTimeout(retry,5000)
  },finalAttempt?6000:3000)
 }
 function play(finalAttempt=false){
  const n=serial
  watchStartup(finalAttempt)
  audio.play().catch(err=>{
   if(n!==serial||audio.error)return
   if(err.name==='AbortError'&&!audio.paused)return
   clearStartup()
   reportLoad(err.name==='NotAllowedError'?'Браузер заблокировал запуск звука':'Браузер прервал запуск',err.name)
   notice=err.name==='NotAllowedError'?'Нажми ▶ для продолжения':'Нажми ▶ для повтора'
   paint()
  })
 }
 function media(){
  if(!navigator.mediaSession||!current())return
  const m=navigator.mediaSession,e=current()
  try{m.metadata=new MediaMetadata({title:title(e),artist:sub(e),album:'Абоба',artwork:art(e)?[{src:art(e)}]:[]})}catch{}
  for(const [name,fn] of Object.entries({play:resume,pause:()=>audio.pause(),previoustrack:prev,nexttrack:next,seekto:d=>{if(isFinite(d.seekTime))audio.currentTime=d.seekTime}})){
   try{m.setActionHandler(name,fn)}catch{}
  }
 }
 function cancelAhead(){
  const previous=ahead
  ahead=null
  previous?.controller.abort()
 }
 function releaseBlob(){
  if(activeBlob)URL.revokeObjectURL(activeBlob)
  activeBlob=''
 }
 function warmNext(){
  const next=queue[nextIndex()]
  const src=next&&mode!==2&&!navigator.connection?.saveData&&next!==current()?url(next):''
  if(ahead?.src===src)return
  cancelAhead()
  if(!src||audio.paused||audio.readyState<2)return
  const job={src,controller:new AbortController(),blob:null}
  ahead=job
  const timeout=setTimeout(()=>job.controller.abort(),60000)
  fetch(src,{credentials:'omit',signal:job.controller.signal,redirect:'error',priority:'low'})
   .then(async r=>{
    if(r.status!==200||!r.headers.get('content-type')?.startsWith('audio/')||Number(r.headers.get('content-length'))>20000000){
     await r.body?.cancel();throw Error('audio unavailable')
    }
    const blob=await r.blob()
    if(!blob.size||blob.size>20000000)throw Error('size')
    if(ahead===job)job.blob=blob
   }).catch(()=>{if(ahead===job)ahead=null}).finally(()=>clearTimeout(timeout))
 }
 let queueSession='',lastPosition=0,positionStamp=0,retried=false
 const queueKey=()=>storageKey()+':queue'
 function keepQueue(){
  if(!queue.length||!current())return
  try{
   queueSession=crypto.randomUUID()
   localStorage.setItem(queueKey(),JSON.stringify({session:queueSession,ids:queue.map(key),order:mixed?original.map(key):null,pos,mode}))
   keepPosition(true)
  }catch{queueSession=''}
 }
 function keepPosition(force=false){
  if(!queueSession||!current()||!force&&Date.now()-positionStamp<5000)return
  positionStamp=Date.now()
  try{localStorage.setItem(queueKey()+':time',JSON.stringify({session:queueSession,at:lastPosition}))}catch{}
 }
 function savedQueue(){
  try{
   const data=JSON.parse(localStorage.getItem(queueKey()))
   if(!Array.isArray(data?.ids)||!data.ids.length||!data.ids[data.pos])return null
   const stamp=JSON.parse(localStorage.getItem(queueKey()+':time'))
   return {...data,at:stamp?.session===data.session&&Number.isFinite(stamp.at)?Math.max(0,stamp.at):0}
  }catch{return null}
 }
 function restoreQueue(){
  const data=savedQueue()
  if(!data||current())return
  const tracks=playable(data.ids.map(id=>lookup(id)))
  if(!tracks.length){toast('Очередь пока недоступна. Дождись загрузки каталога.');return}
  const i=tracks.findIndex(e=>key(e)===data.ids[data.pos])
  mode=[0,1,2].includes(data.mode)?data.mode:0
  queue=tracks;original=Array.isArray(data.order)?playable(data.order.map(id=>lookup(id))):queue.slice()
  mixed=!!data.order;failed=0
  start(Math.max(0,i),i<0?0:data.at)
  draw()
 }
 function forgetQueue(){
  try{
   if(queueSession&&savedQueue()?.session===queueSession){
    localStorage.removeItem(queueKey());localStorage.removeItem(queueKey()+':time')
   }
  }catch{}
  queueSession=''
 }
 window.addEventListener('pagehide',()=>keepPosition(true))
 document.addEventListener('visibilitychange',()=>{if(document.hidden)keepPosition(true)})
 function start(i,at=0,skipped=false){
  if(!queue[i])return
  if(!skipped)hideReport()
  else if(!report.hidden){report.querySelector('strong').textContent='Трек пропущен. '+report.querySelector('strong').textContent;reportTimer=setTimeout(hideReport,20000)}
  reportStart=performance.now()
  clearStartup();needsReload=false;retried=false;lastPosition=at
  cancelResume();loadTitles();playedOnce=false;baseline=0;pos=i;serial++;notice='Загрузка…'
  document.querySelectorAll('video,audio').forEach(x=>{if(!x.paused)x.pause()})
  const source=url(current())
  const ready=ahead?.src===source?ahead.blob:null
  cancelAhead()
  const previous=activeBlob
  activeBlob=ready?URL.createObjectURL(ready):''
  audio.src=activeBlob||source
  if(at>0)audio.currentTime=at
  keepQueue();qs('.tools [data-c=restoreQueue]')?.remove()
  if(previous)URL.revokeObjectURL(previous)
  play();media();paint()
  if(!panel.hidden&&view==='queue'&&page!==Math.floor(pos/PAGE)){page=Math.floor(pos/PAGE);fill()}
 }
 function next(){const i=nextIndex();failed=0;if(i>=0)start(i);else if(queue.length)start(0)}
 function prev(){failed=0;if(audio.currentTime>4)audio.currentTime=0;else start(pos>0?pos-1:queue.length-1)}
 function begin(list,i=0){
  if(!list.length){status('Нет доступных треков');return}
  queue=list.slice();original=queue.slice();mixed=false;failed=0;start(i)
 }
 function stop(preserve=false){
  if(preserve){keepPosition(true);queueSession=''}else forgetQueue()
  hideReport();clearStartup();needsReload=false;cancelResume();serial++;cancelAhead();audio.pause();audio.removeAttribute('src');audio.load();releaseBlob();queue=[];original=[];pos=-1;notice='';mixed=false;paint()
  if(navigator.mediaSession){navigator.mediaSession.metadata=null;for(const n of ['play','pause','nexttrack','previoustrack','seekto'])try{navigator.mediaSession.setActionHandler(n,null)}catch{}}
 }
 audio.onended=()=>{clearStartup();if(mode===2)start(pos);else if(nextIndex()>=0)start(nextIndex());else{forgetQueue();notice='Очередь закончилась';paint()}}
 audio.onerror=()=>{
  if(!current()||!audio.hasAttribute('src'))return
  clearStartup()
  const at=audio.currentTime||lastPosition
  reportLoad(navigator.onLine?mediaIssue():'Браузер сообщает об отсутствии сети','MediaError '+(audio.error?.code||'?')+(activeBlob?' · из памяти':' · поток'),true)
  if(activeBlob){releaseBlob();reloadAt(at);return}
  if(!navigator.onLine){notice='Нет сети. Нажми ▶ после подключения';paint();return}
  if(!retried){
   retried=true
   const n=serial
   notice='Проверяем доступность…';paint()
   fetch(url(current()),{method:'HEAD',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(6000)})
    .then(r=>[r.status,'']).catch(err=>[0,err.name]).then(([code,error])=>{
     if(n!==serial||!current()||!audio.error)return
     reportLoad(!code?'Проверка сервера не удалась':code>=400?httpIssue(code):mediaIssue()+' при доступном файле',code?'Проверка HEAD · HTTP '+code:error)
     if([404,410,422].includes(code)){unavailable();return}
     if(!code||code===429||code>=500){notice='Сервис временно недоступен. Нажми ▶ для повтора';paint();return}
     reloadAt(at)
    })
   return
  }
  unavailable()
 }
 function unavailable(){
  if(++failed<Math.min(5,queue.length)&&nextIndex()>=0){status('Недоступный трек пропущен');start(nextIndex(),0,true)}
  else{notice='Не удалось загрузить. Нажми ▶ ещё раз';paint()}
 }
 audio.onplaying=()=>{
  if(!report.hidden&&reportId===key(current())){
   report.querySelector('strong').textContent='Воспроизведение началось. Подробности задержки можно скопировать.'
   reportText='Воспроизведение началось после задержки.\n'+reportText
   reportId=''
   reportTimer=setTimeout(hideReport,12000)
  }
  clearStartup();needsReload=false;failed=0;notice='';paint();media()
  warmNext()
 }
 audio.onpause=()=>{if(audio.paused){if(startup&&!audio.error){clearStartup();hideReport();notice=''}cancelResume();keepPosition(true)}if(current())paint()}
 audio.onwaiting=()=>{if(!startup&&current()&&!audio.paused&&!audio.ended&&!audio.error){reportStart=performance.now();notice='Загрузка…';paint();watchStartup()}}
 audio.ontimeupdate=()=>{if(current()&&!audio.error&&audio.readyState>=1){lastPosition=audio.currentTime;keepPosition()}clock();record()};audio.ondurationchange=clock
 // Only signal once per audible playback, including muted videos that get unmuted later.
 let focusChannel
 try{focusChannel=new BroadcastChannel('aboba:music:focus:v1')}catch{}
 function interruptMusic(){
  if(!audio.paused){cancelResume();audio.pause()}
 }
 if(focusChannel)focusChannel.onmessage=event=>{
  if(event.data==='playing')interruptMusic()
 }
 const audiblePlayers=new WeakSet()
 function syncPlayback(event){
  const player=event.target
  if(!(player instanceof HTMLMediaElement))return
  if(player.paused||player.ended||player.muted||player.volume===0){
   audiblePlayers.delete(player);return
  }
  if(player.readyState<2||audiblePlayers.has(player))return
  audiblePlayers.add(player)
  if(player!==audio)interruptMusic()
  focusChannel?.postMessage('playing')
 }
 for(const type of ['playing','volumechange','pause','ended','emptied']){
  document.addEventListener(type,syncPlayback,true)
  // The music element lives in a shadow root.
  audio.addEventListener(type,syncPlayback)
 }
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
 let kind='',timer,chartScroll=0,sourceList=null,index=[],base=[],version=0,albumKey='',filterMode=false
 const PAGE=20, normalize=value=>String(value ?? '').normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[\p{P}\p{S}\s]+/gu,' ').trim()
 const compact=v=>v.replaceAll(' ','')
 // Common stage names and English readings that aren't predictable from romaji.
 const romaji={shi:'ши',chi:'чи',tsu:'цу',sha:'ша',shu:'шу',sho:'шо',cha:'ча',chu:'чу',cho:'чо',sh:'ш',ch:'ч',ts:'ц',ja:'джа',ji:'джи',jo:'джо',ju:'джу',ya:'я',yu:'ю',yo:'ё',ye:'е',ei:'эй',ai:'ай',ou:'о',oo:'о',uu:'у',ph:'ф',th:'т',qu:'кв',a:'а',b:'б',c:'к',d:'д',e:'е',f:'ф',g:'г',h:'х',i:'и',j:'дж',k:'к',l:'л',m:'м',n:'н',o:'о',p:'п',q:'к',r:'р',s:'с',t:'т',u:'у',v:'в',w:'в',x:'кс',y:'и',z:'з'}
 const syllables=new RegExp(Object.keys(romaji).join('|'),'g')
 const readings=new Map()
 function reading(name){
  if(!name||!/[a-z]/i.test(name))return ''
  if(readings.has(name))return readings.get(name)
  const text=normalize(name.normalize('NFD').replace(/\p{M}/gu,''))
  const basic=text.replace(syllables,k=>romaji[k])
  const alt=basic.replaceAll('ши','си').replaceAll('чи','ти').replaceAll('дж','дз').replaceAll('ё','йо')
  const literal=text.replace(/[a-z]/g,k=>romaji[k])
  const result=[...new Set([basic,alt,literal,stageNames.get(compact(text))].filter(Boolean).map(normalize))].join('|')
  readings.set(name,result)
  return result
 }
 let searchCache=new WeakMap()
 const exactKeys=new Map()
 function exactName(name,q){
  if(!name)return false
  let keys=exactKeys.get(name)
  if(!keys){
   keys=[compact(normalize(name)),...compact(reading(name)).split('|')]
   exactKeys.set(name,keys)
  }
  return keys.includes(q)
 }
 function exactFirst(list,test){
  const first=[],rest=[]
  for(const item of list)(test(item)?first:rest).push(item)
  return first.concat(rest)
 }
 function indexed(e){
  let text=searchCache.get(e)
  if(text===undefined){
   const parts=[song(e),credit(e),e.title,e.sameSongTitle,...(e.alternativeTitles||[]),...(e.performers||[]),e.type,e.year].filter(Boolean).map(normalize)
   for(const name of [song(e),...(e.performers||[])]){
    const alias=reading(name)
    if(alias)parts.push(alias)
   }
   text=parts.join(' ')+' '+parts.map(compact).join(' ')
   searchCache.set(e,text)
  }
  return text
 }
 // Correct only the music input. Leave valid queries and ambiguous matches intact.
 const enKeys="\u0060qwertyuiop[]asdfghjkl;'zxcvbnm,."
 const ruKeys="ёйцукенгшщзхъфывапролджэячсмитьбю"
 function remapKeys(value,from,to){
  return value.replace(/./gu,c=>{
   if(from===enKeys&&c===':')return 'Ж'
   if(from===enKeys&&c==='"')return 'Э'
   const lower=c.toLowerCase(),i=from.indexOf(lower)
   if(i<0)return c
   return c===lower?to[i]:to[i].toUpperCase()
  })
 }
 function includesWords(text,words){
  for(const w of words)if(!text.includes(w))return false
  return true
 }
 let searchHit=null
 function correctedQuery(value,artistsOnly){
  searchHit=null
  const field=qs('.tools input[type=search]')
  if(!field||field.value!==value||field.dataset.composing||value.length>180)return value
  const norm=normalize(value),term=compact(norm)
  if(term.length<3)return value
  const cyr=/[а-яё]/i.test(value),lat=/[a-z]/i.test(value)
  // A stray layout key inside a word must not be interpreted as a separate search term.
  const keyAfterRu=/[а-яё][\[\];',.:\x22]/i.test(value)
  const splitWord=keyAfterRu||/[а-яё][a-z]|[a-z][а-яё]/i.test(value)
  const has=(query,phrase=false)=>{
   const q=normalize(query)
   if(!q)return false
   if(artistsOnly){
    const part=compact(q)
    return artistOrder.some(a=>a.query.includes(part))
   }
   if(phrase)return index.some(text=>text.includes(q))
   const words=q.split(' ')
   const hits=[]
   for(let i=0;i<index.length;i++)if(includesWords(index[i],words))hits.push(base[i])
   if(hits.length)searchHit={q,items:hits}
   return !!hits.length
  }
  if(!splitWord&&has(value))return value
  const options=[]
  if(lat||keyAfterRu)options.push(remapKeys(value,enKeys,ruKeys))
  if(cyr&&!keyAfterRu)options.push(remapKeys(value,ruKeys,enKeys))
  let found=splitWord?options.filter(q=>has(q,true)):[]
  if(!found.length){
   if(splitWord&&has(value))return value
   found=options.filter(q=>has(q))
  }
  if(found.length!==1)return value
  const start=field.selectionStart,end=field.selectionEnd,direction=field.selectionDirection
  field.value=found[0]
  field.setSelectionRange(start,end,direction)
  return found[0]
 }
 root.addEventListener('compositionstart',e=>{
  if(e.target.matches('.tools input[type=search]'))e.target.dataset.composing='1'
 })
 root.addEventListener('compositionend',e=>{
  if(!e.target.matches('.tools input[type=search]'))return
  delete e.target.dataset.composing
  e.target.oninput?.(e)
 })
 const available=()=>filterMode?filtered():catalog()
 function prepare(){
  const list=available()
  if(sourceList===list)return
  sourceList=list;base=playable(list);buildIndex()
 }
 function buildIndex(){
  // Keep the first keystroke independent of the slower phonetic index.
  const id=++version
  index=base.map(e=>searchCache.get(e)??[e.title,song(e),e.sameSongTitle,credit(e),...(e.performers||[]),...(e.alternativeTitles||[]),e.type,e.year].join(' ').toLowerCase().replace(/ё/g,'е'))
  let i=0
  function batch(){
   if(id!==version||panel.hidden)return
   const until=performance.now()+4
   while(i<base.length&&performance.now()<until){index[i]=indexed(base[i]);i++}
   if(i<base.length)yieldBatch()
   else if(view==='catalog'&&search&&!timer)fill()
  }
  function yieldBatch(){
   if(globalThis.scheduler?.yield)globalThis.scheduler.yield().then(batch)
   else setTimeout(batch,0)
  }
  yieldBatch()
 }
 // History stays local. Account favorites sync separately.
 const artistId=name=>String(name||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()
 const artistsOf=e=>[...new Set((e?.performers||[]).map(artistId).filter(Boolean))]
 const identity=()=>{const u=bridge.snapshot().currentUser;return u?.authenticated&&u.uid?'user:'+u.uid:'guest'}
 let owner=identity(),localOK=true,playedOnce=false,baseline=0,artist='',artistQuery='',artistList=[],savedOnly=false,artistPage=0
 let loaded,byArtist,byId,artistOrder,mixKind='daily',mix=[],artistSort='count',artistType='',mixInfo=''
 const storageKey=()=> 'aboba:music:library:v1:'+owner
 function readLibrary(){
  let d
  try{d=JSON.parse(localStorage.getItem(storageKey())||'{}')}catch{localOK=false}
  const ids=x=>new Set(Array.isArray(x)?x.filter(v=>typeof v==='string'):[])
  return {prefsMigrated:d?.prefsMigrated===true,includeNew:d?.includeNew!==false,votes:new Map(Array.isArray(d?.votes)?d.votes.filter(v=>Array.isArray(v)&&typeof v[0]==='string'&&[1,-1].includes(v[1])):[]),daily:d?.daily||null,artists:ids(d?.artists),tracks:ids(d?.tracks),enabled:d?.enabled===true,events:Array.isArray(d?.events)?d.events.filter(v=>typeof v?.id==='string'&&Number.isFinite(v.at)).slice(-500):[]}
 }
 let lib=readLibrary()
 function persist(){
  try{localStorage.setItem(storageKey(),JSON.stringify({...lib,votes:[...lib.votes],artists:[...lib.artists],tracks:[...lib.tracks]}));localOK=true}
  catch{localOK=false;status('Браузер заблокировал сохранение. Изменения действуют до перезагрузки.')}
 }
 // One durable queue per signed-in account. Imports never override a server removal.
 const favoriteGroups=['tracks','artists']
 const favoriteKey=()=>storageKey()+':changes'
 let syncing=null,revision=-1,retryTimer=0,retryDelay=3000,lastRead=0,offline=false
 let pending=[]
 const acknowledged=new Set()
 let dirty=false,mixWait=0,provisional=false,historySync=false
 const historyKey=()=>storageKey()+':history-sync'
 function readPending(){
  try{
   const data=JSON.parse(localStorage.getItem(favoriteKey()))
   if(!Array.isArray(data))return null
   return data.filter(c=>Array.isArray(c)&&typeof c[1]==='string'&&c[1]&&c[1].length<=1024&&
    [...favoriteGroups,'vote','voteImport','setting','settingImport','listen','clearHistory'].includes(c[0]))
  }catch{return null}
 }
 function savePending(){
  try{localStorage.setItem(favoriteKey(),JSON.stringify(pending));dirty=false}
  catch{dirty=true}
 }
 function mergePending(){
  const disk=readPending()?.filter(c=>!acknowledged.has(c[3]))
  if(!disk)return
  if(!dirty){pending=disk;return}
  const known=new Set(pending.map(c=>c[3]))
  pending=[...disk.filter(c=>!known.has(c[3])),...pending]
 }
 function applyPending(){
  for(const [kind,id,val] of pending){
   if(favoriteGroups.includes(kind)){
    if(val)lib[kind].add(id)
    else lib[kind].delete(id)
   }else if(kind==='vote'||kind==='voteImport'){
    if(val)lib.votes.set(id,val);else lib.votes.delete(id)
   }else if(kind.startsWith('setting'))lib.includeNew=val
   else if(kind==='clearHistory')lib.events=[]
   else if(kind==='listen'&&historySync&&!lib.events.some(e=>e.id===id&&e.at===val))lib.events.push({id,at:val})
  }
  lib.events=lib.events.slice(-500)
 }
 const operation=(kind,id,value)=>[kind,id,value,crypto.randomUUID()]
 function initFavorites(){
  clearTimeout(retryTimer);clearTimeout(mixWait);mixWait=0;provisional=false
  syncing=null;revision=-1;retryDelay=3000;offline=false;lastRead=0;pending=[];dirty=false;historySync=false
  if(owner==='guest')return
  try{historySync=lib.enabled&&localStorage.getItem(historyKey())==='yes'}catch{}
  acknowledged.clear()
  const saved=readPending()
  pending=(saved??favoriteGroups.flatMap(group=>[...lib[group]].map(id=>operation(group,id,'import')))).map(c=>c[3]?c:operation(...c))
  if(!lib.prefsMigrated){
   for(const [id,val] of lib.votes)pending.push(operation('voteImport',id,val))
   if(!lib.includeNew)pending.push(operation('settingImport','includeNew',false))
  }
  if(!historySync&&!dirty)pending=pending.filter(c=>c[0]!=='listen')
  applyPending();savePending()
  if(!dirty&&!lib.prefsMigrated){lib.prefsMigrated=true;persist()}
 }
 function favoritesNote(){
  if(owner==='guest')return 'Гостевое избранное хранится в этом браузере.'
  if(dirty&&pending.length)return 'Не закрывай вкладку. Изменения пока хранятся только в памяти.'
  if(offline)return 'Нет связи с сервером. Повторим синхронизацию автоматически.'
  if(pending.length||revision<0)return 'Синхронизируем избранное с аккаунтом…'
  return 'Избранное синхронизировано с аккаунтом.'
 }
 function syncHint(){
  if(panel.hidden)return
  if(view==='favorites'||view==='saved'&&selection===favoriteId)qs('.hint').textContent=favoritesNote()
 }
 function changedFavorite(group,id,on){
  if(owner==='guest')return
  mergePending()
  if(group!=='listen')pending=pending.filter(c=>c[0]!==group||c[1]!==id)
  pending.push(operation(group,id,on))
  savePending()
  syncFavorites()
 }
 function refreshFavorites(){
  notifyVideoFavorites()
  if(current())paint()
  if(panel.hidden)return
  if(view==='mixes'){makeMix();draw()}
  else if(view==='saved'||view==='favorites'||view==='artist'||view==='artists')draw()
  else{
   libraryButtons(rows(),false)
   if(!timer)fill()
  }
 }
 function syncFavorites(){
  if(owner==='guest'||syncing||identity()!==owner)return
  const account=owner,library=lib,lock=favoriteKey()
  const active=()=>library===lib&&owner===account&&identity()===account
  clearTimeout(retryTimer)
  const work=async()=>{
   if(!active())return
   let changed=false
   do{
    mergePending()
    if(!historySync||!lib.enabled)pending=pending.filter(c=>c[0]!=='listen')
    const sent=pending.slice(0,100),more=pending.length>sent.length,withHistory=historySync&&lib.enabled
    const result=await window.OPED_DB.syncMusicFavorites(account.slice(5),{protocol:2,history:withHistory,revision,changes:sent,more})
    if(!active())return
    const full=!result.partial&&!result.unchanged
    if(!Number.isSafeInteger(result.revision)||result.partial&&!more||full&&!favoriteGroups.every(k=>Array.isArray(result[k])))throw Error('Invalid sync result')
    const done=new Set(sent.map(c=>c[3]))
    mergePending()
    pending=pending.filter(c=>!done.has(c[3]))
    if(full){
     const old=JSON.stringify([[...lib.tracks],[...lib.artists],[...lib.votes],lib.includeNew,lib.events])
     for(const k of favoriteGroups)lib[k]=new Set(result[k])
     if(Array.isArray(result.votes))lib.votes=new Map(result.votes)
     if(typeof result.includeNew==='boolean')lib.includeNew=result.includeNew
     if(historySync&&withHistory&&Array.isArray(result.events))lib.events=result.events.slice(-500)
     applyPending()
     changed=changed||old!==JSON.stringify([[...lib.tracks],[...lib.artists],[...lib.votes],lib.includeNew,lib.events])
     persist()
    }
    if(sent.length){savePending();if(dirty){for(const id of done)acknowledged.add(id)}else acknowledged.clear()}
    if(!result.partial)revision=result.revision
    offline=false;lastRead=Date.now();retryDelay=3000
    if(withHistory!==(historySync&&lib.enabled))revision=-1
   }while((pending.length||revision<0)&&active())
   if(changed||view==='mixes'&&(provisional||mixWait))refreshFavorites()
   syncHint()
  }
  syncing=(navigator.locks?navigator.locks.request(lock,work):work()).catch(()=>{
   if(!active())return
   if(!offline&&pending.length)toast(dirty?'Изменения только в памяти. Не закрывай вкладку до восстановления связи.':localOK?'Изменения на устройстве. Повторим отправку автоматически.':'Не удалось сохранить избранное')
   offline=true;syncHint();if(mixWait&&!panel.hidden&&view==='mixes'){makeMix();draw()}
   retryTimer=setTimeout(syncFavorites,retryDelay)
   retryDelay=Math.min(60000,retryDelay*2)
  }).finally(()=>{if(library===lib)syncing=null})
 }
 initFavorites()
 window.addEventListener('online',syncFavorites)
 window.addEventListener('storage',e=>{
  if(e.key===historyKey()){historySync=lib.enabled&&e.newValue==='yes';revision=-1;if(!historySync)pending=pending.filter(c=>c[0]!=='listen');syncFavorites()}
  if(e.key===favoriteKey()&&e.newValue==='[]')syncFavorites()
 })
 document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&(!panel.hidden||current()))syncFavorites()
 })
 setInterval(()=>{if(!document.hidden&&(!panel.hidden||current())&&Date.now()-lastRead>20000)syncFavorites()},30000)
 function buildArtists(){
  const list=catalog()
  if(loaded===list&&byId?.size===list.length)return
  loaded=list;byArtist=new Map();byId=new Map()
  for(const e of list){
   byId.set(key(e),e)
   for(const name of e.performers||[]){
    const id=artistId(name)
    if(!id)continue
    let a=byArtist.get(id)
    if(!a){a={id,name:String(name).trim(),songs:[],query:compact(normalize(name))+" "+compact(reading(name))};byArtist.set(id,a)}
    if(a.songs.at(-1)!==e)a.songs.push(e)
   }
  }
  artistOrder=[...byArtist.values()].sort((a,b)=>b.songs.length-a.songs.length||a.name.localeCompare(b.name,'ru'))
 }
 function secondsPlayed(){
  let t=0
  for(let i=0;i<audio.played.length;i++)t+=audio.played.end(i)-audio.played.start(i)
  return t
 }
 function record(){
  if(!lib.enabled||playedOnce||!current()||!Number.isFinite(audio.duration)||audio.duration<=0||audio.error)return
  if(secondsPlayed()-baseline<Math.min(30,audio.duration/2))return
  playedOnce=true
  lib.events.push({id:key(current()),at:Date.now()})
  lib.events=lib.events.slice(-500);persist()
  if(historySync)changedFavorite("listen",key(current()),lib.events.at(-1).at)
  if(view==='mixes'&&mixKind!=='votes'&&!panel.hidden)stats()
 }
 function analyze(){
  const popular=new Map(),plays=new Map()
  for(const {id} of lib.events){
   const e=byId.get(id)
   if(!e)continue
   plays.set(id,1+(plays.get(id)||0))
   for(const a of artistsOf(e))popular.set(a,1+(popular.get(a)||0))
  }
  return {popular,plays}
 }
 function setHistorySync(on){
  try{localStorage.setItem(historyKey(),on?'yes':'no')}catch{if(on){toast('Не удалось сохранить согласие на этом устройстве');return}}
  historySync=on;revision=-1
  mergePending();pending=pending.filter(c=>c[0]!=='listen')
  if(on)for(const e of lib.events)pending.push(operation('listen',e.id,e.at))
  savePending();syncFavorites();stats()
  if(!on)toast('Синхронизация отключена. Ранее сохранённая история осталась на сервере.')
 }
 function stats(){
  const {popular,plays}=analyze()
  const top=[...popular].sort((a,b)=>b[1]-a[1]).slice(0,3)
  qs('.insights').innerHTML='<div class="numbers"><span>Прослушиваний <b>'+lib.events.length+'</b></span><span>Треков <b>'+plays.size+'</b></span><span>Исполнителей <b>'+popular.size+'</b></span></div>'+
   (top.length?'<div class="leaders">Чаще слушаешь '+top.map(([id,n])=>'<button data-c="artist" data-artist="'+h(id)+'">'+h(byArtist.get(id)?.name)+' · '+n+'</button>').join('')+'</div>':'')+
   '<div class="privacy"><span>История '+(lib.enabled?'включена':'выключена')+'. '+(historySync?'В аккаунте':'В этом браузере')+', последние 500 прослушиваний. Засчитываем 30 секунд или половину короткого трека.</span><button data-c="tracking">'+(lib.enabled?'Выключить':'Включить историю')+'</button>'+(owner!=='guest'&&(lib.enabled||historySync)?'<button data-c="historySync" aria-pressed="'+historySync+'">'+(historySync?'Отключить синхронизацию истории':'Синхронизировать историю')+'</button>':'')+(lib.events.length||historySync?'<button data-c="clear">Очистить</button>':'')+'</div>'
 }
 function calendarDay(){
  const now=new Date()
  return [now.getFullYear(),now.getMonth()+1,now.getDate()].join('-')
 }
 function reactions(e){
  const value=lib.votes.get(key(e))
  const thumb=(direction,label)=>'<button data-c="react" data-id="'+h(key(e))+'" data-vote="'+direction+'" aria-pressed="'+(value===direction)+'" aria-label="'+label+'" title="'+label+'">'+svg('thumb')+'</button>'
  return '<span class="reactions">'+thumb(1,'Нравится · больше похожего')+thumb(-1,'Не нравится · меньше похожего')+'</span>'
 }
 function react(b){
  const id=b.dataset.id,choice=Number(b.dataset.vote)
  const before=lib.votes.get(id)
  lib.votes.delete(id)
  if(before!==choice)lib.votes.set(id,choice)
  persist();changedFavorite('vote',id,lib.votes.get(id)||0)
  if(mixKind==='votes'&&choice===before){makeMix();fill()}
  else for(const button of b.parentNode.children)button.setAttribute('aria-pressed',String(+button.dataset.vote===lib.votes.get(id)))
  toast(!localOK?'Не удалось сохранить в браузере':before===choice?'Оценка снята':choice===1?'Больше похожих в следующих миксах':'Трек исключён из следующих миксов')
 }
 function preferences(){
  const blocked=new Set(),liked=new Set(),musicians=new Map(),series=new Map()
  const bump=(map,id,delta)=>map.set(id,(map.get(id)||0)+delta)
  for(const [id,vote] of lib.votes){
   const e=byId.get(id)
   if(!e)continue
   const ref=e.sameSongGroupId||file(e)||key(e)
   blocked.delete(ref);liked.delete(ref)
   ;(vote<0?blocked:liked).add(ref)
   const names=artistsOf(e)
   for(const a of names)bump(musicians,a,vote/Math.sqrt(names.length))
   for(const name of e.franchises||[])bump(series,name,vote)
  }
  return {blocked,liked,musicians,series}
 }
 let newIds=new Set()
 function seasonRules(day){
  const [year,month,date]=day.split('-').map(Number)
  const season=['winter','spring','summer','fall'][Math.floor((month-1)/3)]
  const stamp=year+'-'+String(month).padStart(2,'0')+'-'+String(date).padStart(2,'0')
  const active=month%3!==0
  let offset=0
  for(const ch of owner)offset=(offset*31+ch.codePointAt(0))>>>0
  const serial=Math.floor(Date.UTC(year,month-1,date)/86400000)
  const target=[9,12,8,11,7,10][(serial+offset)%6]
  function classify(e){
   if(!e)return 0
   if(e.releaseDate)return e.releaseDate>stamp?-1:Number(e.releaseDate.startsWith(stamp.slice(0,active?4:7))&&(!active||Math.ceil(Number(e.releaseDate.slice(5,7))/3)===Math.ceil(month/3)))
   return Number(active&&Number(e.year)===year&&e.season===season)
  }
  return {classify,active,target}
 }
 function makeMix(){
  newIds=new Set()
  buildArtists()
  if(mixKind==='votes'){
   mix=[...lib.votes.keys()].reverse().map(id=>byId.get(id)).filter(Boolean)
   mixInfo='Здесь можно изменить оценку или снять её повторным нажатием. Оценки миксов хранятся отдельно от рейтингов каталога.'
   return
  }
  const day=calendarDay(),rules=seasonRules(day)
  if(!loaded.length){mix=[];mixInfo='Загружаем каталог…';return}
  const waiting=owner!=='guest'&&revision<0
  if(waiting&&lib.daily?.day!==day&&!offline&&!provisional){
   mix=[];mixInfo='Загружаем избранное для микса…'
   if(!mixWait)mixWait=setTimeout(()=>{mixWait=0;provisional=true;if(view==='mixes'&&!panel.hidden){makeMix();draw()}},2500)
   return
  }
  clearTimeout(mixWait);mixWait=0
  const lastDay=lib.daily
  if(lib.daily?.day!==day||!['daily','repeat','discover'].every(k=>Array.isArray(lib.daily?.[k]?.ids))){
   const last=lib.daily
   const recent=Array.isArray(last?.recent)?last.recent.filter(Array.isArray).slice(0,4):[]
   if(last?.day&&last.day!==day)recent.unshift(['daily','discover'].flatMap(k=>last[k]?.shownIds??(lib.includeNew?last[k]?.ids:last[k]?.older)??last[k]?.ids??[]).slice(0,120))
   const batch={day,recent}
   const previous=new Set(recent.flat().map(id=>byId.get(id)).filter(Boolean).map(songGroup))
   const usedToday=new Set(),pool=mixPool(rules)
   for(const name of ['daily','discover','repeat']){
    batch[name]=compose(name,day,previous,usedToday,rules,pool)
    for(const id of [...batch[name].ids,...batch[name].older])usedToday.add(songGroup(byId.get(id)))
   }
   lib.daily=batch;provisional=waiting
  }
  const saved=lib.daily[mixKind]
  newIds=new Set(saved.ids.filter(id=>rules.classify(byId.get(id))===1))
  const ids=lib.includeNew?saved.ids:saved.older||saved.ids.filter(id=>!newIds.has(id))
  mix=playable(ids.map(id=>byId.get(id)))
  if(provisional&&waiting&&lastDay!==lib.daily){
   lib.daily=lastDay;mixInfo='Временная подборка до синхронизации избранного.';return
  }
  provisional=false
  const delivered=[...new Set([...(saved.shownIds||[]),...ids])]
  if(lastDay!==lib.daily||delivered.length!==saved.shownIds?.length){saved.shownIds=delivered;persist()}
  mixInfo=saved.info+' Обновление раз в день по местному времени.'
 }
 function updateDay(){
  if(!panel.hidden&&view==='mixes'&&mixKind!=='votes'&&lib.daily?.day!==calendarDay()&&!document.hidden){
   page=0;makeMix();draw()
  }
 }
 document.addEventListener('visibilitychange',updateDay)
 setInterval(updateDay,60000)
 function songGroup(e){return e.sameSongGroupId||file(e)||key(e)}
 function mixPool(rules){
  const pref=preferences()
  const {plays}=analyze(),weights=new Map(),groups=new Set();let candidates=[]
  const group=songGroup,hearts=new Set()
  const add=(a,n)=>weights.set(a,(weights.get(a)||0)+n)
  for(const a of lib.artists)add(a,5)
  for(const id of lib.tracks){
   const e=byId.get(id);if(!e)continue
   hearts.add(group(e));groups.add(group(e));for(const a of artistsOf(e))add(a,3)
  }
  for(const {id,at} of lib.events){
   const e=byId.get(id);if(!e||pref.blocked.has(group(e)))continue
   groups.add(group(e));const w=1/(1+Math.max(0,Date.now()-at)/2592000000)
   for(const a of artistsOf(e))add(a,w)
  }
  const picks=new Set()
  if(owner!=='guest'){
   for(const p of rows())for(const id of p.trackIds||[]){
    const e=byId.get(String(id))
    if(!e||picks.has(key(e)))continue
    picks.add(key(e));groups.add(group(e))
    for(const a of artistsOf(e))add(a,.75)
   }
  }
  const personalized=!!(lib.votes.size||weights.size||lib.tracks.size||plays.size||picks.size)
  const related=new Map()
  for(const [a,w] of weights){
   for(const track of byArtist.get(a)?.songs||[]){
    if(track.performers?.length<2)continue
    for(const partner of artistsOf(track))if(!weights.has(partner))related.set(partner,Math.min(3,(related.get(partner)||0)+w/track.performers.length))
   }
  }
  for(const e of loaded){
   if(!file(e))continue
   const id=key(e),n=plays.get(id)||0,fav=lib.tracks.has(id)||picks.has(id),known=groups.has(group(e))
   const ref=group(e)
   if(pref.blocked.has(ref))continue
   const names=artistsOf(e)
   let weight=0
   for(const a of names)weight=Math.max(weight,weights.get(a)||related.get(a)||0)
   let bias=0
   for(const a of names)bias+=pref.musicians.get(a)||0
   for(const name of e.franchises||[])bias+=(pref.series.get(name)||0)*.55
   const positive=pref.liked.has(ref)
   const warm=positive||bias>0
   const relevance=(.08+Math.min(weight,10)+(fav?5:0)+Math.min(n,4))*(bias<0 ? 0.12 : 1)+Math.min(Math.max(bias,0),3)*6+(positive?12:0)
   const novelty=rules.classify(e)
   if(novelty<0)continue
   candidates.push({novelty,id,names,n,relevance,known:known||positive,group:ref,series:e.franchises||[],favorite:hearts.has(ref),match:warm||bias>=0&&!!(fav||weight||n)})
  }
  return {pool:candidates,personalized}
 }
 function compose(mixKind,day,previous,usedToday,rules,{pool,personalized}){
  let seed=127
  for(const ch of owner+'|'+day+'|'+mixKind)seed=(Math.imul(seed,31)+ch.codePointAt(0))>>>0
  const roll=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed+.5)/4294967296}
  let candidates=[]
  for(const row of pool){
   if(mixKind==='repeat'&&!row.n||mixKind==='discover'&&row.known)continue
   const score=mixKind==='repeat'?row.n+roll()*.15:Math.pow(roll(),1/row.relevance)
   candidates.push({row,score})
  }
  candidates.sort((a,b)=>b.score-a.score)
  candidates=candidates.map(x=>x.row)
  const used=new Set(),counts=new Map(),seriesCount=new Map(),mix=[],older=[]
  let favorites=0,newCount=0
  const boost=rules.active&&mixKind!=='repeat'
  function take(pass){
   for(const row of candidates){
    if(mix.length>=30||pass.personal&&mix.length>=21||pass.season&&newCount>=rules.target)break
    if(used.has(row.group)||row.favorite&&favorites>=2)continue
    if(pass.season&&!row.novelty||pass.personal&&!row.match)continue
    if(row.novelty&&boost&&(newCount>=rules.target||previous.has(row.group)))continue
    if(pass.fresh&&previous.has(row.group))continue
    if(mixKind==='discover'&&usedToday.has(row.group))continue
    if(row.names.some(a=>counts.get(a)>=pass.limit)||row.series.some(a=>seriesCount.get(a)>=pass.limit))continue
    used.add(row.group);mix.push(row)
    if(row.novelty)newCount++
    if(row.favorite)favorites++
    for(const a of row.names)counts.set(a,(counts.get(a)||0)+1)
    for(const a of row.series)seriesCount.set(a,(seriesCount.get(a)||0)+1)
   }
  }
  if(boost)take({limit:1,fresh:true,season:true})
  const passes=mixKind==='repeat'?[{limit:30}]:[
   {limit:1,fresh:true,personal:true},{limit:1,fresh:true},
   {limit:2,fresh:true},{limit:2},{limit:30}
  ]
  for(const pass of passes)take(pass)
  if(boost)for(let i=mix.length-1;i>0;i--){
   const j=Math.floor(roll()*(i+1));[mix[i],mix[j]]=[mix[j],mix[i]]
  }
  const ids=mix.map(row=>row.id)
  for(const row of mix)if(!row.novelty)older.push(row.id)
  if(newCount){
   candidates=candidates.filter(row=>!row.novelty)
   mix.length=0;used.clear();counts.clear();seriesCount.clear();favorites=0
   for(const pass of passes)take(pass)
   older.splice(0,older.length,...mix.map(row=>row.id))
  }
  const info=mixKind==='repeat'?'Треки по числу прослушиваний в этом браузере на момент создания.':!personalized?'Стартовая подборка. Добавь избранное или включи историю для следующего микса.':mixKind==='discover'?'Незнакомые песни с учётом любимых исполнителей. Без песен из избранного, подборок и истории на момент создания.':'Учитываем оценки миксов, избранное, подборки профиля и прослушивания.'
  return {ids,older,info:info+(mixKind==='discover'?'':' Не больше двух треков из избранного.')}
 }
 function heart(action,id,on,label=''){
  const title=on?'Убрать из избранного':'В избранное'
  return '<button class="heart" data-c="'+action+'" data-id="'+h(id)+'" title="'+title+'" aria-label="'+title+'" aria-pressed="'+on+'">'+svg('heart')+(label?(on?'В избранном':'В избранное'):'')+'</button>'
 }
 function toggleFavorite(group,id){
  const set=lib[group]
  if(set.has(id))set.delete(id);else set.add(id)
  persist();changedFavorite(group,id,set.has(id))
  if(group==='tracks')notifyVideoFavorites()
  if(!panel.hidden){
   if(group==='tracks'){
    if(view==='saved')draw()
    else libraryButtons(rows(),false)
   }
   if(view==='favorites'||view==='artists'&&savedOnly||view==='catalog'&&(filters.liked||filters.following))fill()
  }
  for(const b of root.querySelectorAll('.heart')){
    if(b.dataset.id!==id||(b.dataset.c==='follow')!==(group==='artists'))continue
    const on=set.has(id)
    b.setAttribute('aria-pressed',String(on))
    b.title=on?'Убрать из избранного':'В избранное'
    b.setAttribute('aria-label',b.title)
    if(b.closest('.tools'))b.outerHTML=heart(b.dataset.c,id,on,true)
  }
  const message=set.has(id)?(owner==='guest'?'В избранном гостя':'В избранном'):'Удалено из избранного'
  const note=owner==='guest'&&!localOK?'Не удалось сохранить в браузере':offline||dirty?favoritesNote():message
  if(panel.hidden)toast(note);else status(note)
  syncHint()
 }
 function artistLinks(e){
  const links=(e.performers||[]).map(n=>'<button class="by" data-c="artist" data-artist="'+h(artistId(n))+'">'+h(n)+'</button>').join(', ')
  return '<div class="copy track"><div class="song-line"><button class="title" data-c="single" title="'+h(title(e))+'"><strong>'+h(title(e))+'</strong></button>'+copySongButton(e)+'</div><div class="credits">'+(view==='mixes'&&lib.includeNew&&newIds.has(key(e))?'<span class="fresh-label">Новое</span>':'')+(song(e)||e.sameSongTitle?h(e.title)+' · ':'')+(links||h(credit(e)||e.type))+'</div></div>'
 }
 const portraits=new Map(),brokenPortraits=new Set()
 let portraitSource
 function loadPortraits(){
  const cards=artistAlbums?.()
  if(!cards||cards===portraitSource)return
  portraitSource=cards;portraits.clear()
  for(const card of cards){
   if(card.type!=='performers'||!card.image||!card.value)continue
   const url=art({image:normalizeImage(card.image)})
   if(url&&!brokenPortraits.has(url))portraits.set(artistId(card.value),url)
  }
 }
 window.addEventListener('oped:entity-cards-updated',()=>{
  if(!panel.hidden&&(view==='artist'||view==='artists')){
   loadPortraits()
   if(view==='artists')artistDirectory()
   else album(shown)
  }
 })
 function portrait(id,hero=false){
  const src=portraits.get(id)
  if(!src)return ''
  return '<img class="'+(hero?'custom-art':'cover')+'" data-portrait="'+h(id)+'" alt="" referrerpolicy="no-referrer" decoding="async" loading="lazy" src="'+h(src)+'">'
 }
 function vinyl(a){
  let tone=0
  for(const c of a.id)tone=(tone*31+c.codePointAt(0))%360
  const words=a.name.split(/\s+/)
  const letters=words.length>1?[Array.from(words[0])[0],Array.from(words.at(-1))[0]]:Array.from(a.name).slice(0,2)
  return '<span class="cover disc" aria-hidden="true" style="--tone:'+tone+'"><span>'+h(letters.join('').toUpperCase())+'</span></span>'
 }
 function artistCards(list){
  return list.map(a=>'<div class="artist-card"><button data-c="artist" data-artist="'+h(a.id)+'">'+(portrait(a.id)||vinyl(a))+'<strong>'+h(a.name)+'</strong><small>Треков: '+a.songs.length+'</small></button>'+heart('follow',a.id,lib.artists.has(a.id))+'</div>').join('')
 }
 function specialTools(){
  const select=(a,label,selected)=>'<button data-c="'+a+'" aria-pressed="'+selected+'">'+label+'</button>'
  const listenAll='<button class="primary" data-c="all">'+svg('play')+'Слушать</button>'
  const actions=listenAll+'<button data-c="save">В плейлист</button>'
  const filter='<input class="field" type="search" placeholder="Поиск исполнителя" aria-label="Поиск исполнителя" value="'+h(artistQuery)+'">'
  const tools=qs('.tools'),hint=qs('.hint')
  if(view==='artists'){
   tools.innerHTML=filter+select('following','В избранном',savedOnly)+select('alphabet','А — Я',artistSort==='name')
   hint.textContent='Совместные треки есть у каждого исполнителя.'
   qs('.field').oninput=e=>{artistQuery=e.target.value;page=0;clearTimeout(timer);timer=setTimeout(()=>{timer=0;fill()},35)}
  }else if(view==='artist'){
   tools.innerHTML='<button data-c="artists">← Исполнители</button>'+actions+heart('follow',artist,lib.artists.has(artist),true)+['','OP','ED'].map(t=>'<button data-c="type" data-value="'+t+'" aria-pressed="'+(artistType===t)+'">'+(t||'Все')+'</button>').join('')
   hint.textContent=''
  }else if(view==='favorites'){
   tools.innerHTML=actions+'<button data-c="exportFavorites">Экспорт избранного</button>'
   hint.textContent=favoritesNote()
  }else if(view==='mixes'){
   tools.innerHTML=select('daily','Для тебя',mixKind==='daily')+select('discover','Открытия',mixKind==='discover')+select('repeatMix','На повторе',mixKind==='repeat')+select('votes','Мои оценки',mixKind==='votes')+(mixKind==='votes'?'':select('includeNew','Новинки '+(lib.includeNew?'✓':'выкл.'),lib.includeNew)+listenAll+'<button data-c="saveMix">Сохранить как плейлист</button>')
   hint.textContent=mixInfo+(mixKind==='votes'?'':' Лайк и дизлайк влияют на следующие миксы. Сердце добавляет в избранное.')
   if(mixKind!=='votes')stats()
  }
 }
 function artistDirectory(){
  artistQuery=correctedQuery(artistQuery,true)
  const q=compact(normalize(artistQuery))
  artistList=artistOrder.filter(a=>(!savedOnly||lib.artists.has(a.id))&&(!q||a.query.includes(q)))
  if(q.length>=3&&artistSort!=='name')artistList=exactFirst(artistList,a=>exactName(a.name,q))
  if(artistSort==='name')artistList.sort((a,b)=>a.name.localeCompare(b.name,'ru'))
  page=Math.max(0,Math.min(page,Math.ceil(artistList.length/PAGE)-1))
  artistPage=page
  qs('h3').textContent='Исполнители'
  qs('.total').textContent='Исполнителей: '+artistList.length.toLocaleString('ru-RU')
  album(artistList.slice(0,4).map(a=>a.songs[0]))
  items.innerHTML=artistList.length?'<div class="artists">'+artistCards(artistList.slice(page*PAGE,page*PAGE+PAGE))+'</div>':'<div class="empty">'+(!loaded.length?'Загружаем каталог…':savedOnly?'Добавь исполнителя в избранное с помощью сердца':'Нет совпадений')+'</div>'
  pagination(artistList.length)
 }
 function showArtist(id){
  artist=id;artistType=''
  open('artist')
 }
 function handleLibrary(a,b){
  switch(a){
   case 'artist':showArtist(b.dataset.artist);break
   case 'artists':case 'favorites':case 'mixes':open(a);break
   case 'follow':toggleFavorite('artists',b.dataset.id);break
   case 'like':toggleFavorite('tracks',b.dataset.id);break
   case 'type':artistType=b.dataset.value;page=0;draw();break
   case 'following':savedOnly=!savedOnly;page=0;draw();break
   case 'alphabet':artistSort=artistSort==='name'?'count':'name';page=0;draw();break
   case 'react':react(b);break
   case 'includeNew':
    lib.includeNew=!lib.includeNew;persist();changedFavorite('setting','includeNew',lib.includeNew);page=0;makeMix();draw();break
   case 'saveMix':
    if(!mix.length){toast('В миксе пока нет треков');break}
    edit('new',null,{ids:mix.map(key),title:qs('h3').textContent+' · '+new Date().toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'})})
    break
   case 'daily':case 'discover':case 'votes':case 'repeatMix':
    mixKind=a==='repeatMix'?'repeat':a
    page=0;makeMix();draw();break
   case 'exportFavorites':{
    const rows=[...lib.tracks].map(id=>{const e=lookup(id);return e?{id,song:title(e),artist:credit(e),anime:e.title}:{id}})
    const data={tracks:rows,artists:[...lib.artists].map(id=>({id,name:byArtist?.get(id)?.name||id}))}
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
    link.download='aboba-favorites-'+calendarDay()+'.json';link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);break
   }
   case 'historySync':
    if(owner==='guest')break
    if(!historySync){
     editor.innerHTML='<header>Синхронизация истории</header><p>Передать последние 500 прослушиваний из этого браузера в личный аккаунт на сервере Абобы и сохранять там новые? На других устройствах историю нужно подключить отдельно. Синхронизацию можно выключить в любой момент.</p><footer><button data-dismiss>Отмена</button><button class="primary" data-enable>Включить</button></footer>'
     const account=owner
     ed('[data-enable]').onclick=()=>{editor.close();if(account===owner&&lib.enabled)setHistorySync(true)}
     editor.showModal()
    }else setHistorySync(false)
    break
   case 'tracking':
    lib.enabled=!lib.enabled;if(!lib.enabled&&historySync)setHistorySync(false);baseline=secondsPlayed();persist();stats()
    status(localOK?(lib.enabled?'История включена на этом устройстве':'Новые прослушивания не сохраняются'):'Не удалось сохранить настройку');break
   case 'clear':edit('clear');break
   default:return false
  }
  return true
 }
 const safeCover=p=>typeof p?.cover==='string'&&p.cover.length<=12000&&/^data:image\/(?:webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(p.cover)?p.cover:''
 const thumb=p=>safeCover(p)?'<img alt="" class="plist-thumb" src="'+safeCover(p)+'">':svg('note')
 const artForm='<div class="artform"><div class="preview"></div><div><button type="button" class="choose">Выбрать обложку</button><button type="button" class="erase" hidden>Убрать</button><small>JPG, PNG или WebP · до 12 МБ</small><small class="bad" role="status"></small></div><input hidden type="file" accept="image/png,image/jpeg,image/webp" aria-label="Файл обложки"></div>'
 async function thumbnail(file){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>12*1024*1024)throw Error()
  const src=URL.createObjectURL(file)
  try{
   const img=new Image()
   img.src=src;await img.decode()
   const w=img.naturalWidth,h=img.naturalHeight,edge=Math.min(w,h)
   if(!edge||w*h>60000000)throw Error()
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{alpha:false})
   for(const size of [320,256,192,144,96]){
    canvas.width=canvas.height=Math.min(size,edge)
    ctx.fillStyle='#192620';ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(img,(w-edge)/2,(h-edge)/2,edge,edge,0,0,canvas.width,canvas.height)
    for(const quality of [.84,.65,.46]){
     let data=canvas.toDataURL('image/webp',quality)
     if(!data.startsWith('data:image/webp'))data=canvas.toDataURL('image/jpeg',quality)
     if(safeCover({cover:data}))return data
    }
   }
   throw Error()
  }finally{URL.revokeObjectURL(src)}
 }
 function attachArt(box,state,onChange){
  const button=box.querySelector('.choose'),erase=box.querySelector('.erase'),input=box.querySelector('input'),error=box.querySelector('.bad')
  const sync=()=>{
   box.querySelector('.preview').innerHTML=thumb(state)
   erase.hidden=!state.cover
   button.textContent=state.busy?'Подготовка…':state.cover?'Заменить обложку':'Выбрать обложку'
   button.disabled=erase.disabled=!!state.busy
   onChange()
  }
  button.onclick=()=>input.click()
  erase.onclick=()=>{state.cover='';error.textContent='';sync()}
  input.onchange=async()=>{
   const file=input.files[0];input.value=''
   if(!file)return
   error.textContent='';state.busy=true;sync()
   try{state.cover=await thumbnail(file)}
   catch{error.textContent='Не удалось открыть файл. Выбери JPG, PNG или WebP до 12 МБ.'}
   finally{state.busy=false;if(box.isConnected)sync()}
  }
  sync()
 }
 function trackCount(n){
  const word=n%100>=11&&n%100<=14?'треков':n%10===1?'трек':[2,3,4].includes(n%10)?'трека':'треков'
  return n+' '+word
 }
 function libraryButtons(all,saved){
  const item=(p,i,art,count)=>'<button data-c="pick" data-key="'+i+'" aria-pressed="'+(saved&&p.id===selection)+'">'+art+'<span>'+h(p.title)+'<small>'+trackCount(count)+'</small></span></button>'
  qs('.library').innerHTML=item({id:favoriteId,title:'Избранные песни'},-1,'<b class="liked-cover">'+svg('heart')+'</b>',lib.tracks.size)+
   (all.map((p,i)=>item(p,i,'<b>'+thumb(p)+'</b>',p.trackIds.length)).join('')||'<button data-c="new">'+svg('add')+'Новый плейлист</button>')
 }
 function notifyVideoFavorites(){window.dispatchEvent(new Event('aboba:favorites-updated'))}
 window.addEventListener('aboba:video-favorite',ev=>{
  const e=lookup(String(ev.detail?.id||''))
  if(!file(e)||owner!==identity())return
  if(ev.detail.toggle===true)toggleFavorite('tracks',key(e))
  ev.detail.liked=lib.tracks.has(key(e))
 })
 window.addEventListener('aboba:add-track',ev=>{
  const e=lookup(String(ev.detail?.id||''))
  if(e&&file(e))pickLists([e])
 })
 const picker=qs('.picker')
 let toastTimer,activePick=null
 const popup=s=>picker.querySelector(s)
 function toast(message){
  const node=qs('.toast')
  node.textContent=message;node.hidden=false
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.hidden=true,2800)
 }
 function pickLists(tracks){
  if(saving||picker.open||!tracks.length)return
  const user=bridge.snapshot().currentUser
  activePick={uid:user?.uid,ids:[...new Set(tracks.map(key))],chosen:new Set(),newName:''}
  const name=tracks.length===1?title(tracks[0]):'Треков: '+activePick.ids.length
  const permitted=user?.authenticated
  picker.innerHTML='<header>Добавить в плейлист<button data-do="close" aria-label="Закрыть">'+svg('close')+'</button></header>'+
   '<div class="p-title">'+pic(tracks[0])+'<div class="p-meta"><strong>'+h(name)+'</strong><small>'+h(tracks.length===1?sub(tracks[0]):'Выбранные треки')+'</small></div></div>'+
   (!permitted?'<p>Войди в аккаунт Абобы, чтобы сохранять плейлисты.</p><footer><button data-do="close">Отмена</button><button class="primary" data-do="login">Войти</button></footer>':
   '<input class="field find" type="search" aria-label="Найти плейлист" placeholder="Найти плейлист" autocomplete="off">'+
   '<button class="add-new" data-do="create">'+svg('add')+'Новый плейлист</button>'+
   '<div class="newname" hidden><input class="field" placeholder="Название плейлиста" maxlength="100" aria-label="Название плейлиста"><button data-do="cancelnew" aria-label="Отменить создание">'+svg('close')+'</button></div>'+
   '<div class="inline-art" hidden></div><div class="results"></div><div class="p-msg" role="status"></div><div class="p-note">Видно в подборках профиля · До 200 треков</div>'+
   '<footer><button data-do="close">Отмена</button><button class="primary" data-do="done" disabled>Готово</button></footer>')
  if(permitted){
   popup('.find').oninput=renderChoices
   popup('.newname input').oninput=e=>{activePick.newName=e.target.value.trim();updateChoice()}
   renderChoices()
  }
  picker.showModal()
 }
 function updateChoice(){
  if(!activePick||!popup('.results'))return
  const count=activePick.chosen.size+Number(!!activePick.newName)
  const done=popup('[data-do=done]')
  done.disabled=!!activePick.busy||!count||saving||(!popup('.newname').hidden&&!activePick.newName)
  done.textContent=saving?'Сохранение…':count?'Готово · '+count:'Готово'
 }
 function renderChoices(){
  if(!activePick||!popup('.results'))return
  const term=compact(normalize(popup('.find').value))
  const all=rows()
  const choices=all.filter(p=>compact(normalize(p.title)).includes(term))
  popup('.results').innerHTML=choices.map(p=>{
   const n=p.trackIds.length
   const add=new Set([...p.trackIds.map(String),...activePick.ids]).size-n
   const full=n+add>200
   const state=!add?'Уже добавлено':full?'Не хватает места':n+' / 200'
   if(!add||full)activePick.chosen.delete(p.id)
   return '<label><span class="p-icon">'+thumb(p)+'</span><span class="p-meta"><strong>'+h(p.title)+'</strong><small>'+state+'</small></span><input type="checkbox" value="'+h(p.id)+'" '+(!add||activePick.chosen.has(p.id)?'checked ':'')+(!add||full?'disabled':'')+'></label>'
  }).join('')||'<small>'+(term?'Совпадений нет':'Создай свой первый плейлист')+'</small>'
  popup('[data-do=create]').disabled=all.length>=40
  updateChoice()
 }
 picker.onchange=e=>{
  if(e.target.type!=='checkbox'||!activePick)return
  if(e.target.checked)activePick.chosen.add(e.target.value)
  else activePick.chosen.delete(e.target.value)
  updateChoice()
 }
 async function commitPick(){
  if(saving||!activePick)return
  const {uid,ids,chosen,newName}=activePick
  const message=t=>{popup('.p-msg').textContent=t}
  const user=bridge.snapshot().currentUser,profile=bridge.profileData()
  if(!user?.authenticated||user.uid!==uid||!profile||profile.authUid&&profile.authUid!==uid)return message('Профиль изменился или загружается. Открой окно заново.')
  const baseLists=structuredClone(rows()),lists=structuredClone(baseLists)
  if(newName&&lists.length>=40)return message('В профиле уже 40 подборок.')
  const destinations=lists.filter(p=>chosen.has(p.id))
  if(destinations.length!==chosen.size)return message('Список плейлистов изменился. Открой окно заново.')
  if(newName){
   const p={id:'music_'+crypto.randomUUID(),title:newName,description:'',trackIds:[]}
   if(activePick.cover)p.cover=activePick.cover
   lists.push(p);destinations.push(p)
  }
  if(!destinations.length)return
  for(const p of destinations){
   p.trackIds=[...new Set([...p.trackIds.map(String),...ids])]
   if(p.trackIds.length>200)return message('В «'+p.title+'» не хватает места.')
  }
  const pick=activePick
  try{
   saving=true;updateChoice();popup('.results').inert=true
   for(const el of picker.querySelectorAll('input,button'))el.disabled=true
   await bridge.saveCollections(lists,baseLists)
   if(activePick!==pick)return
   picker.close()
   const msg=destinations.length===1?'Добавлено в «'+destinations[0].title+'»':'Добавлено в плейлисты: '+destinations.length
   toast(msg)
   if(!panel.hidden){
    if(view==='saved')draw()
    else libraryButtons(rows(),false)
   }
  }catch{if(activePick===pick)message('Не удалось сохранить. Попробуй ещё раз.')}
  finally{
   saving=false
   if(activePick===pick&&picker.open){
    popup('.results').inert=false
    for(const el of picker.querySelectorAll('input,button'))el.disabled=false
    renderChoices()
   }
  }
 }
 picker.addEventListener('keydown',e=>{
  e.stopPropagation()
  if(e.key==='Enter'&&e.target.matches('.newname input')&&!popup('[data-do=done]').disabled){e.preventDefault();void commitPick()}
 })
 picker.oncancel=e=>{if(saving)e.preventDefault()}
 picker.onclose=()=>{activePick=null}
 picker.onclick=e=>{
  e.stopPropagation()
  if(saving)return
  if(e.target===picker){
   const r=picker.getBoundingClientRect()
   if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)picker.close()
   return
  }
  switch(e.target.closest('[data-do]')?.dataset.do){
   case 'close':picker.close();break
   case 'login':picker.close();bridge.requestLogin();break
   case 'done':void commitPick();break
   case 'create':popup('.add-new').hidden=true;popup('.newname').hidden=false;popup('.inline-art').hidden=false;popup('.inline-art').innerHTML=artForm;attachArt(popup('.inline-art .artform'),activePick,updateChoice);popup('.newname input').focus();updateChoice();break
   case 'cancelnew':activePick={...activePick,newName:'',cover:'',busy:false};popup('.inline-art').replaceChildren();popup('.inline-art').hidden=true;popup('.newname input').value='';popup('.newname').hidden=true;popup('.add-new').hidden=false;updateChoice();break
  }
 }

 let filtersOpen=false
 const filtersBox=qs('.filters')
 const defaults=()=>({from:'',to:'',season:'',sort:'',performers:'',studios:'',directors:'',franchises:'',rating:'',mine:'',opRating:'>=',opMine:'>=',liked:false,following:false,noChina:false,noMovies:false,noShort:false})
 let filters=defaults()
 const metaCache=new WeakMap()
 function metadata(e,field){
  let dict=metaCache.get(e)
  if(!dict){dict={};metaCache.set(e,dict)}
  return dict[field]??=(e[field]||[]).map(name=>compact(normalize(name)))
 }
 function criteria(){
  const f=filters,tests=[]
  if(f.from)tests.push(e=>e.year&&+e.year>=+f.from)
  if(f.to)tests.push(e=>e.year&&+e.year<=+f.to)
  if(f.season)tests.push(e=>e.season===f.season)
  for(const field of ['performers','studios','directors','franchises']){
   const terms=f[field].split(',').map(x=>compact(normalize(x))).filter(Boolean)
   if(terms.length)tests.push(e=>metadata(e,field).some(name=>terms.some(t=>name.includes(t))))
  }
  if(f.rating!=='')tests.push(e=>scores.compare(scores.avg(e),f.opRating,+f.rating))
  if(f.mine!=='')tests.push(e=>scores.compare(scores.mine(e),f.opMine,+f.mine))
  if(f.noChina||f.noMovies||f.noShort)tests.push(e=>scores.allowed(e,f.noChina,f.noMovies,f.noShort))
  if(f.liked)tests.push(e=>lib.tracks.has(key(e)))
  if(f.following)tests.push(e=>artistsOf(e).some(id=>lib.artists.has(id)))
  return tests
 }
 function sortTracks(list){
  if(!filters.sort)return list
  const sorted=list.slice()
  if(filters.sort==='title')return sorted.sort((a,b)=>title(a).localeCompare(title(b),'ru'))
  if(filters.sort==='year'||filters.sort==='old'){
   const k=filters.sort==='year'?-1:1
   return sorted.sort((a,b)=>!a.year&&!b.year?0:!a.year?1:!b.year?-1:k*(a.year-b.year))
  }
  const score=filters.sort==='mine'?scores.mine:scores.avg
  return sorted.map(e=>({e,n:score(e)??-1})).sort((a,b)=>b.n-a.n).map(x=>x.e)
 }
 function updateBadge(){
  const button=qs('[data-c=filters]')
  if(!button)return
  const n=Object.keys(filters).filter(k=>!['opMine','opRating'].includes(k)&&filters[k]).length+Number(filterMode)
  button.textContent='Фильтры'+(n?' · '+n:'')
  button.setAttribute('aria-expanded',String(filtersOpen));button.setAttribute('aria-pressed',String(!!(filtersOpen||n)))
 }
 function drawFilters(){
  filtersBox.hidden=view!=='catalog'||!filtersOpen
  updateBadge()
  if(filtersBox.hidden)return
  const logged=bridge.snapshot().currentUser?.authenticated
  const options=(k,rows,disabled=false)=>'<select aria-label="'+h(k==='opMine'?'Сравнение своей оценки':k==='opRating'?'Сравнение средней оценки':k==='season'?'Сезон':'Сортировка')+'" name="'+k+'" '+(disabled?'disabled':'')+'>'+rows.map(([v,label])=>'<option value="'+h(v)+'" '+(filters[k]===v?'selected':'')+'>'+h(label)+'</option>').join('')+'</select>'
  const field=(k,label,ph='',type='search')=>'<label>'+label+'<input autocomplete="off" type="'+type+'" '+(type==='number'?'min="1900" max="2200"':'')+' name="'+k+'" value="'+h(filters[k])+'" placeholder="'+ph+'"></label>'
  const compare=(k,op,label,disabled=false)=>'<label>'+label+'<span class="fgroup">'+options(op,[['>=','≥'],['>','>'],['=','='],['<=','≤'],['<','<']],disabled)+'<input type="number" aria-label="'+label+'" name="'+k+'" value="'+h(filters[k])+'" step="0.1" min="0" max="'+(k==='mine'?bridge.ratingConfig().max:10)+'" placeholder="'+(disabled?'Войти':'Балл')+'" '+(disabled?'disabled':'')+'></span></label>'
  const toggle=(k,label)=>'<label><input type="checkbox" name="'+k+'" '+(filters[k]?'checked':'')+'>'+label+'</label>'
  filtersBox.innerHTML='<div class="fhead"><strong>Фильтры и сортировка</strong><button data-c="resetFilters">Сбросить фильтры</button></div><div class="fields">'+
   field('from','Год от','Любой','number')+field('to','Год до','Любой','number')+
   '<label>Сезон'+options('season',[['','Все'],['winter','Зима'],['spring','Весна'],['summer','Лето'],['fall','Осень']])+'</label>'+
   '<label class="sort">Сортировка'+options('sort',[['','Как в каталоге'],['title','По названию'],['year','Сначала новые'],['old','Сначала старые'],['rating','По рейтингу'],...(logged?[['mine','По моей оценке']]:[])])+'</label>'+
   field('performers','Исполнитель','Например, LiSA')+field('studios','Студия','Все студии')+field('directors','Режиссёр','Все режиссёры')+field('franchises','Франшиза','Все франшизы')+
   compare('rating','opRating','Средняя оценка')+compare('mine','opMine','Моя оценка',!logged)+'</div><div class="checks">'+
   toggle('liked','Любимые треки')+toggle('following','Любимые артисты')+toggle('noChina','Без китайских')+toggle('noMovies','Без фильмов')+toggle('noShort','Без коротких')+
   '<label><input type="checkbox" name="scope" '+(filterMode?'checked':'')+'>Учитывать фильтры каталога</label></div>'
 }
 filtersBox.oninput=e=>{
  const x=e.target
  if(x.name==='scope'){filterMode=x.checked;page=0;draw();return}
  if(!Object.hasOwn(filters,x.name))return
  filters[x.name]=x.type==='checkbox'?x.checked:x.value
  page=0;updateBadge();clearTimeout(timer)
  if(x.type==='search'||x.type==='number')timer=setTimeout(()=>{timer=0;fill()},140)
  else{timer=0;fill()}
 }
 const shelf=qs('.shelf'),strip=qs('.tiles')
 function shelfArrows(){
  const max=strip.scrollWidth-strip.clientWidth
  qs('.shift').hidden=max<2
  qs('[data-c=leftShelf]').disabled=strip.scrollLeft<2
  qs('[data-c=rightShelf]').disabled=strip.scrollLeft>=max-2
 }
 strip.addEventListener('scroll',shelfArrows,{passive:true})
 new ResizeObserver(shelfArrows).observe(strip)
 function collectionArt(p){
  if(p.id===favoriteId)return '<span class="tile-img blank liked-cover">'+svg('heart')+'</span>'
  if(safeCover(p))return '<span class="tile-img">'+thumb(p)+'</span>'
  const covers=[]
  for(const id of p.trackIds){
   const e=lookup(String(id))
   if(e&&art(e))covers.push(e)
   if(covers.length===4)break
  }
  if(!covers.length)return '<span class="tile-img blank">'+svg('note')+'</span>'
  const collage=covers.length===4
  return '<span class="tile-img'+(collage?' mosaic':'')+'">'+(collage?covers:covers.slice(0,1)).map(pic).join('')+'</span>'
 }
 function showShelf(all,saved){
  shelf.hidden=!saved
  if(!saved){strip.replaceChildren();return}
  const before=strip.scrollLeft
  const focused=strip.contains(root.activeElement)
  strip.innerHTML=[favoriteList(),...all].map((p,index)=>{
   const i=index-1
   const n=p.trackIds.length
   return '<button class="tile" data-c="pick" data-key="'+i+'" title="'+h(p.title)+'" aria-pressed="'+(selection===p.id)+'">'+collectionArt(p)+'<strong>'+h(p.title)+'</strong><small>'+trackCount(n)+'</small></button>'
  }).join('')
  strip.hidden=false
  strip.scrollLeft=before
  const active=strip.querySelector('[aria-pressed=true]')
  if(active){
   if(active.offsetLeft<before)strip.scrollLeft=active.offsetLeft
   else if(active.offsetLeft+active.offsetWidth>before+strip.clientWidth)strip.scrollLeft=active.offsetLeft+active.offsetWidth-strip.clientWidth
   if(focused)active.focus({preventScroll:true})
  }
  shelfArrows()
 }
 function draw(){
  clearTimeout(timer);timer=0
  qs('.insights').replaceChildren()
  qs('.masters').replaceChildren()
  qs('.head').hidden=view==='artists'
  root.querySelectorAll('.tabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.c===(view==='artist'?'artists':view))))
  const all=rows()
  if(!selected())selection=all[0]?.id||favoriteId
  const saved=view==='saved',browse=view==='catalog',q=view==='queue'
  libraryButtons(all,saved)
  showShelf(all,saved)
  if(['artist','artists','favorites','mixes'].includes(view)){
   filtersBox.hidden=true;buildArtists();if(view==='artist'||view==='artists')loadPortraits();specialTools();fill();return
  }
  const controls=qs('.tools')
  controls.innerHTML=
    (browse?'<input type="search" class="field" placeholder="Трек, аниме или исполнитель" aria-label="Поиск музыки" value="'+h(search)+'">':'')+
    (q?'':'<button class="primary" data-c="all">'+svg('play')+'Слушать</button>')+
    (browse?['','OP','ED'].map((k,i)=>'<button class="kind" data-c="kind" data-kind="'+k+'" aria-pressed="'+(kind===k)+'">'+['Все','OP','ED'][i]+'</button>').join('')+'<button data-c="filters">Фильтры</button>':'')+
    (saved?(selection!==favoriteId?'<button data-c="rename">Название и обложка</button><button data-c="delete">Удалить</button>':''):'<button data-c="save">В плейлист</button>')
  qs('.hint').textContent=browse?(filterMode?'Применены фильтры из каталога.':''):q?'Изменения очереди не меняют сохранённый плейлист.':selection===favoriteId?favoritesNote():'Плейлисты видны в подборках профиля. До 200 треков в каждом.'
  if((q||browse)&&!current()){
   const resumeData=savedQueue()
   if(resumeData)controls.insertAdjacentHTML('beforeend','<button data-c="restoreQueue">Продолжить · '+time(resumeData.at)+'</button>')
  }
  drawFilters()
  if(browse){
   prepare()
   qs('.field').oninput=e=>{
    search=e.target.value;page=0;clearTimeout(timer)
    timer=setTimeout(()=>{timer=0;fill()},35)
   }
  }
  fill()
 }
 function fill(){
  const q=view==='queue',saved=view==='saved'
  if(view==='artists'){shown=[];artistDirectory();return}
  if(view==='artist'){
   shown=(byArtist.get(artist)?.songs||[]).filter(e=>!artistType||e.type===artistType)
   qs('.hint').textContent=shown.some(e=>!file(e))?'При воспроизведении треки без аудио пропускаются.':''
  }else if(view==='favorites'){
   shown=[...lib.tracks].reverse().map(id=>byId.get(id)).filter(Boolean)
   const savedArtists=[...lib.artists].reverse().map(id=>byArtist.get(id)).filter(Boolean)
   qs('.masters').innerHTML=savedArtists.slice(0,12).map(a=>'<button data-c="artist" data-artist="'+h(a.id)+'">'+h(a.name)+'</button>').join('')+(savedArtists.length>12?'<button data-c="showLiked">Все исполнители</button>':'')
  }else if(view==='mixes')shown=mix
  else if(q)shown=queue
  else if(saved)shown=playable((selected()?.trackIds||[]).map(id=>lookup(String(id))))
  else{
   search=correctedQuery(search,false)
   const words=normalize(search).split(' ').filter(Boolean)
   const tests=criteria()
   const found=searchHit&&searchHit.q===words.join(' ')?searchHit.items:null
   shown=!kind&&!tests.length&&(found||!words.length)?(found||base):(found||base).filter((e,i)=>{
    if(tests.length&&!tests.every(test=>test(e)))return false
    if(kind&&kind!==e.type)return false
    if(found||!words.length)return true
    return includesWords(index[i],words)
   })
   const term=words.join('')
   if(term.length>=3&&!filters.sort&&shown.length>1){
    shown=exactFirst(shown,e=>exactName(song(e),term)||(e.performers||[]).some(name=>exactName(name,term))||compact(normalize(e.title))===term)
   }
   shown=sortTracks(shown)
   if(filters.from&&filters.to&&+filters.from>+filters.to)status('Начальный год больше конечного');else if(qs('.status').textContent==='Начальный год больше конечного')status('')
  }
  page=Math.max(0,Math.min(page,Math.ceil(shown.length/PAGE)-1))
  const visible=shown.slice(page*PAGE,page*PAGE+PAGE)
  qs('h3').textContent=view==='artist'?(byArtist.get(artist)?.name||'Исполнитель'):view==='favorites'?'Избранное':view==='mixes'?({daily:'Для тебя',discover:'Открытия',repeat:'На повторе',votes:'Мои оценки'})[mixKind]:q?'Очередь':saved?(selected()?.title||'Плейлисты'):filterMode?'Из каталога':kind==='OP'?'Опенинги':kind==='ED'?'Эндинги':'Опенинги и эндинги'
  qs('.total').textContent='Треков: '+shown.length.toLocaleString('ru-RU')+(view==='mixes'&&mixKind!=='votes'?' · '+new Date().toLocaleDateString('ru-RU',{day:'numeric',month:'long'}):'')
  album(shown)
  items.innerHTML=visible.map((e,k)=>{
   const i=page*PAGE+k
   return '<div class="row" data-i="'+i+'"><span class="number">'+(i+1)+'</span>'+pic(e)+artistLinks(e)+'<span class="tag">'+h(e.type)+'</span>'+(view==='mixes'?reactions(e):'')+heart('like',key(e),lib.tracks.has(key(e)))+
   (!file(e)?'<span class="unavailable">Без аудио</span>':
   (q?btn('up','up','Выше')+btn('down','down','Ниже'):btn('enqueue','add','В очередь'))+
   (saved&&selection!==favoriteId||q?btn('remove','close','Убрать'):btn('one','list','В плейлист')))+'</div>'
  }).join('')||'<div class="empty">'+(view==='favorites'||saved&&selection===favoriteId?'Нажми на сердечко рядом с треком, чтобы добавить его сюда.':view==='mixes'&&mixKind==='votes'?'Лайки и дизлайки из миксов появятся здесь.':view==='mixes'&&mixWait?'Загружаем микс…':view==='mixes'?'Для этого микса нужны прослушивания. Новая подборка появится завтра.':view==='artist'?'Нет треков этого типа.':q?'Выбери треки в обзоре':saved?(rows().length?'Нет доступных треков':'Создай плейлист или выбери трек в обзоре'):!sourceList?.length?'Загружаем каталог…':'Ничего не нашли. Попробуй другое название или измени фильтры.')+'</div>'
  mark()
  pagination(shown.length)
 }
 function album(shown){
  if(view==='artist'&&portraits.has(artist)){
   const id='portrait:'+artist+':'+portraits.get(artist)
   if(albumKey!==id)qs('.album').innerHTML=portrait(artist,true)
   albumKey=id;return
  }
  const custom=view==='saved'?safeCover(selected()):''
  if(custom){
   if(albumKey!==custom)qs('.album').innerHTML='<img class="custom-art" alt="Обложка плейлиста" src="'+custom+'">'
   albumKey=custom;return
  }
  const covers=shown.slice(0,4)
  const id=covers.map(key).join(',')
  if(id!==albumKey||!qs('.album').children.length){
   albumKey=id
   qs('.album').innerHTML=Array.from({length:4},(_,i)=>covers[i]?pic(covers[i]):'<span class="cover">'+svg('note')+'</span>').join('')
  }
 }
 function pagination(count){
  qs('.footer').innerHTML='<small>'+(count>PAGE?'Страница '+(page+1)+' из '+Math.ceil(count/PAGE):'')+'</small>'+(count>PAGE?'<div>'+btn('back','prev','Назад')+btn('forward','next','Далее')+'</div>':'')
  if(qs('[data-c=back]')){qs('[data-c=back]').disabled=!page;qs('[data-c=forward]').disabled=(page+1)*PAGE>=count}
 }
 function open(name,fromHistory=false){
  loadTitles()
  if(Date.now()-lastRead>5000)syncFavorites()
  if(panel.hidden){
   chartScroll=window.scrollY
   if(!fromHistory&&!onMusic())history.pushState({...history.state,music:true},'',studioURL(true))
   document.body.classList.add('am-active')
   nav.setAttribute('aria-current','page')
   panel.hidden=false
  }
  if(!fromHistory){
   const u=new URL(location.href)
   if(name==='artist'&&u.searchParams.get('artist')!==artist){
    u.searchParams.set('artist',artist)
    history.pushState({...history.state,music:true},'',u)
   }else if(name!=='artist'&&u.searchParams.has('artist'))history.replaceState(history.state,'',studioURL(true))
  }
  view=name;if(view==='mixes')makeMix();page=name==='artists'?artistPage:name==='queue'?Math.max(0,Math.floor(pos/PAGE)):0
  if(name!=='catalog')search=''
  status('');draw();paint();window.scrollTo(0,0)
 }
 function close(restore=true){
  if(panel.hidden)return
  if(portraitSource)releaseAlbums?.()
  clearTimeout(timer);panel.hidden=true;nav.removeAttribute('aria-current')
  document.body.classList.remove('am-active')
  if(onMusic())history.replaceState(history.state,'',studioURL(false))
  items.replaceChildren();shown=[];sourceList=null;base=[];index=[];version++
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
 function restoreMusic(){
  if(!onMusic()){close();return}
  const last=view
  artist=artistId(new URLSearchParams(location.search).get('artist'))
  artistType=''
  open(artist?'artist':last==='artist'?'artists':'catalog',true)
 }
 window.addEventListener('popstate',restoreMusic)
 document.addEventListener('click',e=>{
  if(!e.isTrusted||panel.hidden||e.target.closest('.am-nav')||e.ctrlKey||e.metaKey)return
  const tab=e.target.closest('.oc-tab-btn,.oc-topbar-brand,.oc-topbar-events')
  if(!tab)return
  if(tab.dataset.tab==='chart'&&bridge.snapshot().activeTab==='chart'){
   e.preventDefault();e.stopImmediatePropagation();close()
  }else close(false)
 },true)
 root.addEventListener('error',e=>{
  if(e.target.matches?.('img[data-portrait]')){
   const id=e.target.dataset.portrait
   brokenPortraits.add(e.target.src)
   if(portraits.get(id)===e.target.src)portraits.delete(id)
   if(e.target.classList.contains('custom-art'))album(shown)
   else if(byArtist?.has(id))e.target.outerHTML=vinyl(byArtist.get(id))
   return
  }
  if(e.target.matches?.('img.cover')){const fallback=document.createElement('span');fallback.className='cover';fallback.innerHTML=svg('note');e.target.replaceWith(fallback)}
 },true)
 function enqueue(e){
  if(!current()){begin([e]);return}
  if(queue.some(x=>key(x)===key(e))){status('Уже в очереди');return}
  queue.push(e);original.push(e);keepQueue();warmNext();status('Добавлено в очередь')
 }
 const editor=qs('.editor')
 const ed=s=>editor.querySelector(s)
 editor.addEventListener('keydown',e=>e.stopPropagation())
 editor.oncancel=e=>{if(saving)e.preventDefault()}
 editor.onclick=e=>{
  e.stopPropagation()
  if(saving)return
  const r=editor.getBoundingClientRect()
  if(e.target.closest('[data-dismiss]')||e.target===editor&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))editor.close()
 }
 function edit(action,e,snapshot=null){
  if(saving||editor.open||picker.open)return
  const uid=bridge.snapshot().currentUser?.uid
  const list=selected(),id=list?.id,write=action!=='clear'
  const text=action==='new'||action==='rename'
  if(write&&!bridge.snapshot().currentUser?.authenticated){
   editor.innerHTML='<header><span id="ed-heading">Плейлисты</span><button data-dismiss aria-label="Закрыть">'+svg('close')+'</button></header><p>Чтобы сохранять плейлисты, войди в аккаунт Абобы.</p><footer><button data-dismiss>Отмена</button><button class="primary" data-login>Войти</button></footer>'
   ed('[data-login]').onclick=()=>{editor.close();bridge.requestLogin()}
   editor.showModal();return
  }
  if(write&&action!=='new'&&(!list||list.id===favoriteId))return
  const [heading,label,description]={
   new:snapshot?['Сохранить микс','Сохранить','Треков: '+snapshot.ids.length+'. Сохраним весь микс по порядку в подборках профиля. Плейлист не будет обновляться автоматически.']:['Новый плейлист','Создать','Плейлист появится в подборках профиля. Можно добавить до 200 треков.'],
   rename:['Изменить плейлист','Сохранить','Название и обложка видны в подборках профиля.'],
   delete:['Удалить плейлист?','Удалить','«'+(list?.title||'')+'» исчезнет из подборок профиля. Восстановить плейлист будет нельзя.'],
   remove:['Убрать трек?','Убрать','«'+title(e)+'» будет удалён из плейлиста «'+(list?.title||'')+'».'],
   clear:['Очистить историю?','Очистить',historySync?'Удалить историю прослушиваний из аккаунта и этого браузера? Сегодняшние миксы на этом устройстве тоже очистятся. Избранное останется.':'История прослушиваний и сегодняшние миксы исчезнут из этого браузера. Избранное останется.']
  }[action]
  editor.innerHTML='<header><span id="ed-heading">'+heading+'</span><button data-dismiss aria-label="Закрыть">'+svg('close')+'</button></header>'+
   '<form><div class="ed-body">'+(text?'':'<div class="p-icon">'+svg('list')+'</div>')+'<div class="ed-fields">'+
   (text?'<label for="ed-name">Название плейлиста</label><input id="ed-name" class="field" placeholder="Например, В дорогу" autocomplete="off" maxlength="100" required>':'')+
   '<p class="p-note">'+h(description)+'</p></div></div>'+(text?artForm:'')+'<div class="p-msg" role="alert"></div>'+
   '<footer><button type="button" data-dismiss>Отмена</button><button type="submit" class="'+(text?'primary':'danger')+'">'+label+'</button></footer></form>'
  const image={cover:action==='rename'?safeCover(list):''}
  const input=ed('#ed-name'),submit=ed('[type=submit]')
  if(text){
   input.value=action==='rename'?list.title:(snapshot?.title||'')
   input.oninput=()=>{submit.disabled=image.busy||!input.value.trim()||action==='rename'&&input.value.trim()===list.title&&image.cover===safeCover(list);ed('.p-msg').textContent=''}
   attachArt(ed('.artform'),image,input.oninput)
  }
  editor.showModal()
  if(input){input.focus({preventScroll:true});input.select()}else ed('footer [data-dismiss]').focus()
  ed('form').onsubmit=async ev=>{
   ev.preventDefault()
   if(saving||submit.disabled)return
   if(!write){
    if(historySync){mergePending();pending=pending.filter(c=>c[0]!=='listen');savePending();changedFavorite('clearHistory','all',true)}
    lib.events=[];baseline=secondsPlayed();if(lib.daily)lib.daily.recent=[]
    if(lib.daily)for(const k of ['daily','discover','repeat'])lib.daily[k]={ids:[],info:'История очищена. Новый микс появится завтра.'}
    persist();makeMix();draw();editor.close()
    if(localOK)status('История очищена')
    return
   }
   const msg=t=>ed('.p-msg').textContent=t
   const user=bridge.snapshot().currentUser,profile=bridge.profileData()
   if(!user?.authenticated||user.uid!==uid||!profile||profile.authUid&&profile.authUid!==uid)return msg('Профиль недоступен. Открой окно заново.')
   const baseLists=structuredClone(rows()),lists=structuredClone(baseLists)
   let p=lists.find(x=>x.id===id)
   if(action==='new'){
    if(lists.length>=40)return msg('В профиле уже 40 подборок.')
    p={id:'music_'+crypto.randomUUID(),title:input.value.trim(),description:'',trackIds:snapshot?.ids||[]}
    lists.push(p)
   }else if(!p||p.title!==list.title||safeCover(p)!==safeCover(list)||action==='delete'&&JSON.stringify(p.trackIds)!==JSON.stringify(list.trackIds))return msg('Плейлист изменился. Открой окно заново.')
   else if(action==='delete')lists.splice(lists.indexOf(p),1)
   else if(action==='rename')p.title=input.value.trim()
   else if(action==='remove')p.trackIds=p.trackIds.filter(x=>String(x)!==key(e))
   if(text){if(image.cover)p.cover=image.cover;else delete p.cover}
   try{
    saving=true
    for(const node of editor.querySelectorAll('input,button'))node.disabled=true
    submit.textContent='Сохраняю…'
    await bridge.saveCollections(lists,baseLists)
    if(bridge.snapshot().currentUser?.uid!==uid)return
    editor.close()
    selection=action==='delete'?lists[0]?.id||'':p.id
    if(view==='saved'){if(action!=='remove')page=0;draw()}else libraryButtons(rows(),false)
    toast(({new:'Плейлист создан',rename:'Плейлист обновлён',remove:'Трек убран',delete:'Плейлист удалён'})[action])
   }catch{msg('Не удалось сохранить. Проверь соединение и попробуй снова.')}
   finally{
    saving=false;submit.textContent=label
    for(const node of editor.querySelectorAll('input,button'))node.disabled=false
   }
  }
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
  keepQueue();warmNext();draw();paint()
 }
 root.addEventListener('click',ev=>{
  const b=ev.target.closest('[data-c]')||ev.target.closest('.row .cover');if(!b)return
  const a=b.dataset.c||'single',i=Number(b.closest('.row')?.dataset.i),e=shown[i]
  if(timer&&view==='catalog'&&['save','all'].includes(a)){clearTimeout(timer);timer=0;fill()}
  if(a==='report-copy')return void copyText(reportText,true)
  if(a==='report-hide')return hideReport()
  if(a==='copySong')return void copySong(e||current())
  if(a==='showLiked'){savedOnly=true;artistPage=0;artistQuery='';open('artists');return}
  if(handleLibrary(a,b))return
  if(a==='leftShelf'||a==='rightShelf'){strip.scrollBy({left:(a==='leftShelf'?-1:1)*strip.clientWidth*.85,behavior:'smooth'});return}
  if(a==='pick'){selection=b.dataset.key==='-1'?favoriteId:rows()[+b.dataset.key]?.id;if(b.classList.contains('tile')){page=0;status('');draw()}else open('saved');return}
  if(a==='kind'){kind=b.dataset.kind;page=0;draw();return}
  if(a==='filters'){filtersOpen=!filtersOpen;drawFilters();return}
  if(a==='resetFilters'){filters=defaults();filterMode=false;kind='';search='';page=0;status('');draw();return}

  if(['catalog','queue','saved'].includes(a))return open(a)
  if(['new','rename','delete'].includes(a)||a==='remove'&&view==='saved')return void edit(a,e)
  if(['up','down','remove'].includes(a))return change(i,a)
  switch(a){
   case 'single':if(!file(e)){status('Аудио для этого трека пока недоступно');break}
    if(view==='queue'){failed=0;start(i)}else{const tracks=playable(shown);begin(tracks,tracks.indexOf(e))}break
   case 'all':if(shown.length){begin(playable(shown))}else status('Нет доступных треков');break
   case 'one':pickLists([e]);break
   case 'saveone':pickLists([current()]);break
   case 'save':if(!shown.length)status('Сначала выбери треки');else if(shown.length>200)status('В подборку помещается 200 треков. Сузь выборку.');else pickLists(shown.slice());break
   case 'enqueue':enqueue(e);break
   case 'back':page--;fill();qs('.tools').scrollIntoView();break
   case 'forward':page++;fill();qs('.tools').scrollIntoView();break
   case 'restoreQueue':restoreQueue();break
   case 'show':open('queue');break
   
   case 'stop':stop();if(!panel.hidden&&view==='queue')draw();break
   case 'prev':prev();break
   case 'next':next();break
   case 'toggle':toggle();break
   case 'mute':if(!audio.volume)volume(.5);else audio.muted=!audio.muted;paint();break
   case 'repeat':mode=(mode+1)%3;keepQueue();warmNext();paint();break
   case 'shuffle':{
    const keep=current()
    mixed=!mixed
    if(mixed){
     queue=queue.filter(x=>x!==keep)
     for(let j=queue.length-1;j>0;j--){const k=Math.floor(Math.random()*(j+1));[queue[j],queue[k]]=[queue[k],queue[j]]}
     queue.unshift(keep)
    }else queue=original.slice()
    pos=queue.indexOf(keep);page=Math.floor(pos/PAGE);keepQueue();warmNext();draw();paint();break
   }
  }
 })
 panel.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape')close()})
 entry.onclick=ev=>{
  const a=ev.target.closest('button')?.dataset.music
  if(a==='open')open(current()?'queue':'catalog')
  if(a==='filter'){const list=playable(filtered());if(list.length)begin(list);else{filterMode=true;open('catalog')}}
 }
 if(onMusic())restoreMusic()
 else if(pending.length)syncFavorites()
 const card=document.querySelector('#oc-opening-modal')
 function decorate(){
  const node=card.querySelector('.oc-opening-title-block')
  if(!node)return
  const e=lookup(card.querySelector('[data-entry-id]')?.dataset.entryId)
  if(!e)return
  if(!titlesLoading&&file(e))loadTitles()
  if((song(e)||e.sameSongTitle)&&!node.querySelector('.ab-song-line')){
   const line=document.createElement('div')
   line.className='ab-music-actions ab-song-line'
   line.innerHTML='<span>'+h(queryText(e))+'</span>'+btn('copySong','copySong','Копировать',true)
   line.querySelector('button').onclick=ev=>{ev.stopPropagation();copySong(e)}
   node.append(line)
  }
  if(!file(e)||node.querySelector('.ab-music-actions:not(.ab-song-line)'))return
  const box=document.createElement('div')
  box.className='ab-music-actions'
  box.innerHTML=btn('listen','note','Слушать',true)+btn('add','add','В очередь',true)+btn('save','list','В плейлист',true)
  box.onclick=ev=>{
   const b=ev.target.closest('button');if(!b)return
   ev.stopPropagation()
   if(b.dataset.c==='save'){pickLists([e])}
   else if(b.dataset.c==='listen'){closeCard();begin([e])}
   else{enqueue(e);b.textContent='В очереди ✓'}
  }
  node.append(box)
 }
 if(card){new MutationObserver(decorate).observe(card,{childList:true});decorate()}
 let account=bridge.snapshot().currentUser?.uid
 window.addEventListener('oped:app-data-updated',()=>{
  const uid=bridge.snapshot().currentUser?.uid
  if(account&&account!==uid){stop(true);close();selection='';if(picker.open)picker.close()}
  if(editor.open&&uid!==account)editor.close()
  if(picker.open&&activePick?.uid!==uid)picker.close()
  account=uid
  const nextOwner=identity()
  if(owner!==nextOwner){owner=nextOwner;lib=readLibrary();initFavorites();syncFavorites();filters=defaults();baseline=secondsPlayed();mix=[];if(current())paint();if(!panel.hidden){if(view==='mixes')makeMix();draw()}}
  if(document.querySelector('.abp-favorite'))notifyVideoFavorites()
  if(picker.open&&!saving&&activePick?.uid===uid)renderChoices()
  if(!panel.hidden&&!saving){
   if(view==='catalog'&&sourceList!==available()){prepare();fill()}
   if(view==='saved')draw()
   if(['artist','artists','favorites','mixes'].includes(view)&&loaded!==catalog()){
    if(view==='mixes')makeMix()
    buildArtists();fill()
   }
  }
 })
}
