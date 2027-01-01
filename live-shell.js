(() => {
  if (window.OC_CATALOG_ADMIN_WORKSPACE) {
    document.querySelectorAll('link[data-live-theme]').forEach(link => link.remove());
    const compact = document.querySelector('#oc-view-compact');
    if (compact) compact.textContent = 'Компактный · 5 в ряд';
    return;
  }
  const events = !!document.querySelector('.ev-root');
  const root = document.documentElement;
  const mobile = matchMedia('(max-width: 900px)');
  const links = [
    ['chart','Каталог','M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],
    ['entity-studios','Альбомы','M4 4v16 M8 4v16 M12 4v16 M16 4l5 16'],
    ['music','Музыка','M10 17V5l10-2v12 M10 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0 M20 15a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0'],
    ['profile','Профиль','M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21a8 8 0 0 1 16 0'],
    ['discovery','Открытия','M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M16 8l-3 5-5 3 3-5z'],
    ['top100','Рейтинги','M4 20v-8 M10 20V4 M16 20V9 M22 20V6'],
    ['tier','Тир-лист','M7 5h14 M7 12h14 M7 19h14 M3 5h.2 M3 12h.2 M3 19h.2'],
    ['season','Сезоны','M3 5h18v16H3z M3 10h18 M8 3v4 M16 3v4'],
    ['events','Ивенты','M8 6h8q4 0 5 6l1 6q-1 4-6-2H8q-5 6-6 2l1-6q1-6 5-6 M6 11h4 M8 9v4 M15 12h.2 M18 10h.2']
  ];
  const url = id => id==='events'?'events.html':id==='music'?'index.html?music=1':'index.html?view='+id;
  const rail = document.createElement('nav');
  rail.id='ab-rail';
  rail.setAttribute('aria-label','Разделы Абобы');
  rail.innerHTML='<a href="index.html" class="ab-logo"><img src="aboba-wordmark.png" alt="Абоба"></a>'+
    links.map(([id,label,path])=>`<a href="${url(id)}" data-page="${id}" title="${label}" aria-label="${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg><span>${label}</span></a>`).join('');
  const toggle=document.createElement('button');
  toggle.id='ab-toggle';
  toggle.setAttribute('aria-controls',rail.id);
  document.body.prepend(rail,toggle);
  let compact=false, open=false, music=false, musicExpanded=false;
  try { compact=localStorage.getItem('ab-small')==='1' } catch {}
  function update(){
    const activeMusic=document.body.classList.contains('am-active');
    if(music!==activeMusic) musicExpanded=false;
    music=activeMusic;
    const collapsed=mobile.matches?!open:music?!musicExpanded:compact;
    const state=[collapsed,mobile.matches,music,document.querySelector('.oc-tab-btn.active')?.dataset.tab,document.querySelector('#oc-entity-panel')?.className,!!document.querySelector('.oc-topbar')].join('|');
    if(update.last===state)return;
    update.last=state;
    root.classList.toggle('ab-small',collapsed);
    rail.inert=mobile.matches&&collapsed;
    toggle.textContent=collapsed?'☰':'‹';
    toggle.title=collapsed?'Развернуть меню':'Свернуть меню';
    toggle.setAttribute('aria-label',toggle.title);
    toggle.setAttribute('aria-expanded',String(!collapsed));
    const active=events?'events':music?'music':!document.querySelector('#oc-entity-panel.hidden')?'entity-studios':document.querySelector('.oc-tab-btn.active')?.dataset.tab;
    const header=document.querySelector('.oc-topbar');
    if(header) header.dataset.section=links.find(([id])=>id===(active==='stats'?'top100':active))?.[1]||'';
    for(const a of rail.querySelectorAll('[data-page]')){
      if(a.dataset.page===(active==='stats'?'top100':active)) a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    }
  }
  toggle.onclick=()=>{
    if(mobile.matches) open=!open;
    else if(music) musicExpanded=!musicExpanded;
    else {compact=!compact;try{localStorage.setItem('ab-small',compact?'1':'0')}catch{}}
    update();
  };
  document.addEventListener('keydown',e=>{if(open&&e.key==='Escape'){open=false;update();toggle.focus()}});
  document.addEventListener('click',e=>{if(open&&!toggle.contains(e.target)){open=false;update()}});
  rail.addEventListener('click',e=>{
    const id=e.target.closest('a')?.dataset.page;
    if(!id||events||id==='events'||e.ctrlKey||e.metaKey||e.shiftKey)return;
    const target=document.querySelector(id==='music'?'.am-nav':id==='entity-studios'?'[data-entity-home="studios"]':'.oc-tab-btn[data-tab="'+id+'"]');
    if(!target)return;
    e.preventDefault();
    if(music&&id==='entity-studios') document.querySelector('[data-tab="chart"]').click();
    target.click();
    window.scrollTo(0,0);
    update();
  });
  const observer=new MutationObserver(update);
  [document.body,...document.querySelectorAll('.oc-tab-btn,#oc-entity-panel')].forEach(el=>observer.observe(el,{attributes:true,attributeFilter:['class']}));
  mobile.addEventListener('change',update);
  update();
})();
