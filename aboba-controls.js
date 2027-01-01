const paths = {
  play: 'M6 4v16l13-8Z',
  pause: 'M8 5v14M16 5v14',
  replay: 'M3 4v6h6M3.3 10a9 9 0 1 1 1.8 7',
  volume: 'M3 9h4l5-4v14l-5-4H3ZM16 9a5 5 0 0 1 0 6M19 5a10 10 0 0 1 0 14',
  mute: 'M3 9h4l5-4v14l-5-4H3ZM16 9l6 6m0-6-6 6',
  expand: 'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
  shrink: 'M4 10h6V4m4 0v6h6m0 4h-6v6m-4 0v-6H4',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  pip: 'M3 5h18v14H3ZM11 11h7v5h-7Z',
  link: 'M14 4h6v6M20 4 9 15M10 5H5v14h14v-5',
  buffer: 'M5 11a7 7 0 1 1 14 0M12 7v9m-4-4 4 4 4-4M4 17v3h16v-3'
};

const icon = name => '<svg viewBox="0 0 24 24" aria-hidden="true" class="abp-' + name + '"><path d="' + paths[name] + '"/></svg>';
const action = (name, label) => '<button type="button" data-abp="' + name + '" title="' + label + '" aria-label="' + label + '">' + icon(name) + '</button>';
const time = value => {
  const seconds = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
};
const clamp = (v, max) => Math.max(0, Math.min(v, max));
const label = (button, value, name) => {
  button.title = value;
  button.setAttribute('aria-label', value);
  if (name) button.innerHTML = icon(name);
};

const soundKey = 'aboba.player.sound.v1';
let preference = { volume: 0.2, muted: false, audible: 0.2 };
function restoreSound(video) {
  try {
    const saved = JSON.parse(localStorage.getItem(soundKey));
    if (Number.isFinite(saved?.volume) && saved.volume >= 0 && saved.volume <= 1 && typeof saved.muted === 'boolean') {
      preference = { volume: saved.volume, muted: saved.muted,
        audible: saved.volume || (Number.isFinite(saved.audible) && saved.audible > 0 && saved.audible <= 1 ? saved.audible : 0.2) };
    }
  } catch { /* Keep the tab's preference if storage is unavailable. */ }
  video.volume = preference.volume;
  video.muted = preference.muted;
}

// All controls operate on the same decoder, including when switching to a Blob.
export function setupControls(frame, video, listen, signal, notify, context={}) {
  const bar = frame.querySelector('.abp-bar');
  bar.innerHTML = `
    <input class="abp-seek" type="range" min="0" max="0" step="0.1" value="0" aria-label="Позиция видео" disabled>
    <div class="abp-row">
      ${action('play', 'Воспроизвести (K)')}
      ${action('volume', 'Выключить звук (M)')}
      <input class="abp-volume-range" type="range" min="0" max="1" value="1" step="0.01" aria-label="Громкость">
      <span class="abp-time">0:00 / –:––</span>

      ${action('camera', 'Сохранить кадр (PNG)')}
      ${action('pip', 'Картинка в картинке')}
      ${action('expand', 'На весь экран (F)')}
    </div>`;
  frame.querySelector('[data-abp="buffer"]')?.insertAdjacentHTML('afterbegin', icon('buffer'));
  frame.querySelector('.abp-tools a')?.insertAdjacentHTML('beforeend', icon('link'));
  const $ = selector => bar.querySelector(selector);
  const play = $('[data-abp="play"]'), mute = $('[data-abp="volume"]');
  const pip = $('[data-abp="pip"]'), expand = $('[data-abp="expand"]');
  const seek = $('.abp-seek'), volume = $('.abp-volume-range'), clock = $('.abp-time');
  let hideTimer, scrubbing = false, tapped = false;
  const duration = () => Number.isFinite(video.duration) ? video.duration : 0;
  const pct = n => (clamp(n, 1) * 100).toFixed(2) + '%';

  function reveal() {
    clearTimeout(hideTimer);
    frame.classList.remove('abp-idle');
    if (!bar.hidden && !scrubbing) {
      hideTimer = setTimeout(() => {if(!frame.querySelector('.abp-volume-range:active,.abp-bar :is(button,input):hover,.abp-tools :hover'))frame.classList.add('abp-idle')}, matchMedia('(hover:hover)').matches?250:1800);
    }
  }
  signal.addEventListener('abort', () => clearTimeout(hideTimer), { once: true });

  function timeline() {
    const total = duration();
    const at = scrubbing ? Number(seek.value) : video.currentTime;
    seek.disabled = !total;
    if (total) seek.max = total;
    if (!scrubbing) seek.value = at || 0;
    const buffered = video.buffered;
    const end = buffered.length ? buffered.end(buffered.length - 1) : 0;
    seek.style.setProperty('--pos', pct(total ? at / total : 0));
    seek.style.setProperty('--loaded', pct(total ? end / total : 0));
    const text = time(at + 0.001) + ' / ' + (total ? time(total + 0.001) : '–:––');
    if (clock.textContent !== text) {
      clock.textContent = text;
      seek.setAttribute('aria-valuetext', text);
    }
  }

  function state() {
    if (video.ended) label(play, 'Сначала (K)', 'replay');
    else if (video.paused) label(play, 'Воспроизвести (K)', 'play');
    else label(play, 'Пауза (K)', 'pause');
    reveal();
  }
  restoreSound(video);
  let previousVolume = video.volume, previousMute = video.muted;
  function sound() {
    if (video.volume !== previousVolume || video.muted !== previousMute) {
      previousVolume = video.volume;
      previousMute = video.muted;
      preference = { volume: video.volume, muted: video.muted, audible: video.volume || preference.audible };
      try { localStorage.setItem(soundKey, JSON.stringify(preference)); } catch { /* Tab only. */ }
    }
    const silent = video.muted || !video.volume;
    label(mute, silent ? 'Включить звук (M)' : 'Выключить звук (M)', silent ? 'mute' : 'volume');
    volume.value = silent ? 0 : video.volume;
    volume.style.setProperty('--pos', pct(Number(volume.value)));
    volume.setAttribute('aria-valuetext', Math.round(Number(volume.value) * 100) + '%');
  }
  function setVolume(value) {
    video.volume = clamp(value, 1);
    video.muted = !video.volume;
    sound();
  }
  function toggleMute() {
    if (!video.volume) setVolume(preference.audible);
    else { video.muted = !video.muted; sound(); }
  }
  function toggle() {
    if (!video.paused) { video.pause(); return; }
    if (video.ended) video.currentTime = 0;
    video.play().catch(error => {
      if (!signal.aborted && error.name === 'NotAllowedError') notify('Нажми «Воспроизвести»');
    });
  }
  const wide = () => frame.classList.contains('abp-wide');
  const fullRoot=context.root||frame;
  const full = () => document.fullscreenElement === fullRoot || wide();
  function resize() {
    label(expand, full() ? 'Свернуть (F)' : 'На весь экран (F)', full() ? 'shrink' : 'expand');
    reveal();
  }
  // Use the top layer without moving the video node (which resets playback)
  // when the browser doesn't allow exclusive fullscreen.
  function windowMode(on) {
    if (signal.aborted && on) return;
    frame.classList.toggle('abp-wide', on);
    if (on && frame.showPopover) {
      frame.setAttribute('popover', 'manual');
      try { frame.showPopover(); } catch { frame.removeAttribute('popover'); }
    } else frame.removeAttribute('popover');
    if (!signal.aborted) {
      frame.focus({ preventScroll: true });
      resize();
    }
  }
  signal.addEventListener('abort', () => { if (wide()) windowMode(false); }, { once: true });
  async function fullscreen() {
    if (wide()) return windowMode(false);
    try {
      if (full()) await document.exitFullscreen();
      else if (document.fullscreenEnabled && fullRoot.requestFullscreen) await fullRoot.requestFullscreen();
      else windowMode(true);
    } catch { if (!full()) windowMode(true); }
  }
  // Bind the OS mini-player to this decoder even if it entered PiP paused.
  const media = navigator.mediaSession;
  let ownsMini = false;
  function syncMini() {
    if (ownsMini) media.playbackState = video.paused || video.ended ? 'paused' : 'playing';
  }
  function releaseMini() {
    if (!ownsMini) return;
    ownsMini = false;
    if (document.pictureInPictureElement && document.pictureInPictureElement !== video) return;
    for (const action of ['play', 'pause']) {
      try { media.setActionHandler(action, null); } catch {}
    }
    media.playbackState = 'none';
  }
  function bindMini() {
    if (!media?.setActionHandler || ownsMini || signal.aborted) return;
    ownsMini = true;
    try {
      media.setActionHandler('play', () => {
        if (video.paused || video.ended) {
          if (video.ended) video.currentTime = 0;
          video.play().catch(() => notify('Не удалось продолжить видео'));
        }
      });
      media.setActionHandler('pause', () => video.pause());
      syncMini();
    } catch { releaseMini(); }
  }
  listen(video, 'enterpictureinpicture', bindMini);
  listen(video, 'leavepictureinpicture', releaseMini);
  for (const event of ['play', 'playing', 'pause', 'ended']) listen(video, event, syncMini);
  signal.addEventListener('abort', releaseMini, { once: true });

  pip.hidden = !(document.pictureInPictureEnabled && video.requestPictureInPicture);
  listen(document, 'fullscreenchange', resize);
  listen(expand, 'click', fullscreen);
  const shot = $('[data-abp="camera"]');
  function encodeFrame(source) {
    const canvas = document.createElement('canvas');
    canvas.width = source.videoWidth;
    canvas.height = source.videoHeight;
    if (!canvas.width || !canvas.height) throw Error('no frame');
    canvas.getContext('2d').drawImage(source, 0, 0);
    return new Promise((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('encode')), 'image/png'));
  }
  async function capture(at) {
    try { return await encodeFrame(video); }
    catch (e) { if (e.name !== 'SecurityError' || !context.frameSource) throw e; }
    const source = await context.frameSource();
    if (!source || signal.aborted) throw Error('source');
    const aux = document.createElement('video');
    aux.muted = true;
    aux.playsInline = true;
    aux.crossOrigin = 'anonymous';
    aux.preload = 'auto';
    try {
      await new Promise((resolve,reject) => {
        const stop = () => {clearTimeout(timer);signal.removeEventListener('abort',fail);aux.onseeked=aux.onloadedmetadata=aux.onerror=null};
        const fail = () => {stop();reject(Error('frame'))};
        const timer = setTimeout(fail,18000);
        signal.addEventListener('abort',fail,{once:true});
        aux.onerror = fail;
        aux.onloadedmetadata = () => {
          aux.currentTime = Number.isFinite(aux.duration) ? Math.min(at, Math.max(0,aux.duration-.001)) : at;
        };
        aux.onseeked = () => {stop();resolve()};
        aux.src = source;
      });
      return await encodeFrame(aux);
    } finally { aux.removeAttribute('src');aux.load(); }
  }
  const covers = window.OC_APP_BRIDGE;
  if (context.id && context.scope !== 'blind' && covers?.canSaveCover?.(context.id)) {
    const cover = document.createElement('button');
    cover.type = 'button';
    cover.textContent = 'На обложку';
    cover.title = 'Сохранить текущий кадр как обложку трека в WebP';
    cover.className = 'abp-cover-save';
    frame.querySelector('.abp-tools').append(cover);
    listen(cover, 'click', async () => {
      if (cover.disabled) return;
      if (video.readyState < 2 || video.seeking) return notify('Дождись появления кадра');
      cover.disabled = true;
      cover.textContent = 'Предпросмотр…';
      try {
        const image = await capture(video.currentTime);
        if (signal.aborted) return;
        if (!await covers.saveTrackCover(context.id, image, { fromPlayer: true })) return;
        notify('Кадр сохранён как обложка WebP ✓');
      } catch (error) {
        notify(error.name === 'SecurityError' ? 'Источник не разрешает сохранить кадр' : error.message);
      } finally {
        cover.disabled = false;
        cover.textContent = 'На обложку';
      }
    });
  }
  listen(shot,'click',async () => {
    if (shot.disabled) return;
    if (video.readyState < 2 || video.seeking) return notify('Дождись появления кадра');
    const at = video.currentTime;
    const ending = frame.dataset.kind === 'ED';
    const kind = ending ? 'Эндинг' : 'Опенинг';
    const raw = context.title || context.root?.querySelector('#oc-card-title,.oc-eval-title')?.firstChild?.textContent || 'Кадр';
    const clean = raw.replace(/[\\/:*?"<>|\x00-\x1f]/g,' - ').replace(/\s+/g,' ').trim();
    const suffix = clean.match(/\s+[-–—·]\s*(опенинг|эндинг|OP|ED)(?=\s|\d|$)(.*)$/iu);
    const matches = suffix && (ending ? /^(эндинг|ED)$/iu : /^(опенинг|OP)$/iu).test(suffix[1]);
    const anime = (matches ? clean.slice(0,suffix.index) : clean).trim() || 'Кадр';
    const number = matches ? suffix[2].trim() : String(context.trackNumber || '').trim();
    const ms = Math.round(at*1000);
    const stamp = [Math.floor(ms/60000),Math.floor(ms/1000)%60,ms%1000].map((n,i)=>String(n).padStart(i===2?3:2,'0')).join('-');
    const label = kind + (number ? ' '+number.slice(0,35) : '');
    const suggestedName = Array.from(anime).slice(0,78).join('')+' — '+label+' — '+stamp+'.png';
    shot.disabled=true;
    let writable;
    try {
      // Capture immediately. Open the picker in the same user gesture.
      const result = capture(at).then(blob=>({blob}),error=>({error}));
      let handle;
      if (typeof window.showSaveFilePicker==='function') {
        try {
          handle=await window.showSaveFilePicker({id:'aboba-frame',suggestedName,types:[{description:'Кадр PNG',accept:{'image/png':['.png']}}]});
        } catch(e) { if(e.name!=='SecurityError'&&e.name!=='NotAllowedError') throw e; }
      }
      const {blob,error}=await result;
      if(error)throw error;
      if(handle){
        writable=await handle.createWritable();
        await writable.write(blob);await writable.close();writable=null;
        notify('Кадр сохранён');
      }else{
        const a=document.createElement('a');
        a.download=suggestedName;a.href=URL.createObjectURL(blob);
        a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
        notify('Снимок передан в загрузки браузера');
      }
    }catch(e){
      if(writable)await writable.abort().catch(()=>{});
      if(e.name!=='AbortError'&&!signal.aborted)notify('Не удалось сохранить кадр. Проверь доступ к видео и папке');
    }finally{shot.disabled=false}
  });

  listen(pip, 'click', async () => {
    try {
      if (document.pictureInPictureElement === video) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch { notify('Режим «Картинка в картинке» недоступен'); }
  });
  listen(play, 'click', toggle);
  listen(mute, 'click', toggleMute);
  for (const control of [mute, volume]) {
    listen(control, 'wheel', e => {
      if (e.ctrlKey || e.metaKey || !e.deltaY) return;
      e.preventDefault();
      reveal();
      const level = video.muted ? 0 : video.volume;
      setVolume((Math.round(level * 100) - Math.sign(e.deltaY) * 5) / 100);
    });
  }
  listen(volume, 'input', () => setVolume(Number(volume.value)));
  listen(seek, 'pointerdown', () => { scrubbing = true; });
  listen(seek, 'input', () => { if (duration()) video.currentTime = Number(seek.value); timeline(); });
  const release = () => { if (scrubbing) { scrubbing = false; timeline(); reveal(); } };
  listen(window, 'pointerup', release);
  listen(window, 'pointercancel', release);
  listen(seek, 'blur', release);
  listen(video, 'volumechange', sound);
  for (const event of ['timeupdate', 'progress', 'durationchange', 'loadedmetadata', 'seeking', 'seeked', 'emptied']) listen(video, event, timeline);
  for (const event of ['play', 'playing', 'pause', 'ended']) listen(video, event, state);
  listen(frame, 'pointermove', e => { if (e.pointerType === 'mouse') reveal(); });
  listen(frame, 'pointerdown', e => {
    tapped = e.pointerType !== 'mouse' && frame.classList.contains('abp-idle');
    reveal();
  });
  listen(frame, 'focusin', reveal);listen(frame,'pointerleave',reveal);
  listen(video, 'click', e => {
    frame.focus({ preventScroll: true });
    if (!tapped && !bar.hidden && e.detail <= 2) toggle();
    tapped = false;
  });
  listen(video, 'dblclick', () => { if (!bar.hidden) void fullscreen(); });
  listen(frame, 'keydown', e => {
    if(e.target.closest('textarea'))return;
    if (e.key === 'Escape' && wide()) {
      e.preventDefault();
      e.stopPropagation();
      windowMode(false);
      return;
    }
    if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    if (e.code === 'Space') e.stopPropagation();
    if (bar.hidden || e.target.closest('select')) return;
    if (e.code === 'Space' && e.target.closest('a,button')) return;
    if (e.target.closest('input') && e.code.startsWith('Arrow')) return;
    const commands = {
      KeyK: toggle, Space: toggle, KeyM: toggleMute, KeyF: fullscreen,
      ArrowLeft: () => { if (duration()) video.currentTime = clamp(video.currentTime - (video.paused ? .1 : 5), duration()); },
      ArrowRight: () => { if (duration()) video.currentTime = clamp(video.currentTime + (video.paused ? .1 : 5), duration()); },
      ArrowUp: () => setVolume(video.volume + 0.05), ArrowDown: () => setVolume(video.volume - 0.05)
    };
    if (!Object.hasOwn(commands, e.code)) return;
    e.preventDefault();
    e.stopPropagation();
    reveal();
    if (!e.repeat || e.code.startsWith('Arrow')) commands[e.code]();
  });
  extendPlayer(frame,video,bar,listen,signal,notify,reveal,context);
  sound();
  timeline();
  state();
  return { reveal, timeline };
}

function extendPlayer(frame,video,bar,listen,signal,notify,reveal,context={}){
 const q=s=>frame.querySelector(s), row=q('.abp-row'), id=context.id, nav=context.nav
 const button=(name,text,tip)=>{const b=document.createElement('button');b.type='button';b.className='ap-'+name;b.textContent=text;b.title=tip;b.setAttribute('aria-label',tip);return b}
 const node=(name,root=frame)=>{const x=document.createElement('div');x.className='ap-'+name;root.append(x);return x}
 const add=(name,text,tip)=>{const b=button(name,text,tip);row.insertBefore(b,q('[data-abp=camera]'));return b}
 const first=add('first','|◀','С начала (0)'),loop=add('loop','↻','Режим окончания'),mark=add('mark','⚑','Поставить метку (Shift)'),history=add('past','◷','Недавно смотрел')
 row.prepend(first);row.prepend(q('[data-abp=play]'))
 mark.innerHTML='⚑ <span>Метка</span> <kbd>Shift</kbd>'
 const guide=document.createElement('small');guide.className='ap-guide';guide.textContent='1–9 к меткам';mark.after(guide)
 const ticks=node('ticks',bar), panel=node('panel'),end=node('end'),note=node('note'),actions=node('actions',note),caption=node('caption',note),body=node('body',note)
 const edit=button('edit','Изменить','Изменить комментарий'),del=button('del','','Удалить метку'),close=button('close','×','Скрыть')
 const trash='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M5 6l1 15h12l1-15M10 10v7m4-7v7M9 6V3h6v3"/></svg>'
 actions.append(edit,del,close)
 const hint=button('add-note','','Добавить комментарий')
 hint.removeAttribute('title')
 hint.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-6 4V5a2 2 0 0 1 2-2Z M9 10.5h6 M12 7.5v6"/></svg>Добавить комментарий'
 caption.before(hint)
 hint.onclick=()=>{if(!hint.hidden)edit.click()}
 const editor=node('editor',note),input=document.createElement('textarea'),commit=button('commit','Сохранить','Сохранить (Enter)'),cancel=button('cancel','Отмена','Отменить')
 input.placeholder='Комментарий · Enter — сохранить';input.maxLength=140;input.rows=2;input.setAttribute('aria-label','Комментарий к метке');editor.append(input,cancel,commit)
 panel.hidden=end.hidden=note.hidden=editor.hidden=true
 let timer,leave,held=null,active=-1,marks=[],store,ready=false,writing=false,queued=false,epoch=0,confirmed=[],mode=0,historyTimer,showing=''
 const pref='aboba-player-end-v1'
 try{mode=Number(localStorage.getItem(pref))||0}catch{}
 function modeSet(n){
  mode=n;video.loop=n===1;loop.textContent=['↻','∞','↤'][n];loop.title=['Финальный экран','По кругу','На паузу в начале'][n];loop.setAttribute('aria-label','Режим · '+loop.title)
  loop.classList.toggle('ap-active',!!n)
 }
 modeSet(mode)
 function dismiss(){clearTimeout(timer);clearTimeout(leave);active=-1;note.hidden=editor.hidden=true;note.classList.remove('intent','editing','confirm');input.value='';paint()}
 function delay(){clearTimeout(timer);if(!note.matches(':hover')&&editor.hidden&&!note.hidden&&!note.classList.contains('confirm'))timer=setTimeout(dismiss,3000)}
 function hide(){panel.hidden=true;showing=''}
 function menu(kind){const on=showing!==kind;hide();dismiss();if(!on)return false;showing=kind;panel.hidden=false;panel.replaceChildren();return true}
 const focus=()=>frame.focus({preventScroll:true})
 const at=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')+','+Math.floor(t*10)%10
 function jump(t,play=false){
  if(!Number.isFinite(video.duration))return
  hide();end.hidden=true;dismiss();video.pause();video.currentTime=Math.min(t,video.duration)
  if(play)video.play().catch(()=>notify('Нажми «Воспроизвести»'))
  focus();reveal()
 }
 function paint(){
  ticks.replaceChildren()
  if(!Number.isFinite(video.duration)||!video.duration)return
  marks.forEach((m,j)=>{
   const b=button('tick',String(j+1),at(m.t)+' · '+(m.note||'Метка '+(j+1)))
   b.style.left=Math.max(1,Math.min(99,100*m.t/video.duration))+'%'
   b.classList.toggle('ap-active',active===j)
   b.onclick=()=>show(j,true);ticks.append(b)
  })
 }
 function show(j,seek=false){
  const m=marks[j];if(!m)return notify('Нет метки '+(j+1))
  if(seek)jump(m.t)
  clearTimeout(leave);note.classList.remove('intent','editing','confirm');active=j;note.hidden=false;editor.hidden=true
  actions.hidden=body.hidden=false;caption.textContent='Метка '+(j+1)+' · '+at(m.t);body.textContent=m.note;body.hidden=!m.note;edit.hidden=!m.note;hint.hidden=!!m.note;edit.textContent='Изменить';del.innerHTML=trash
  edit.onclick=()=>{clearTimeout(timer);video.pause();note.classList.add('editing');hint.hidden=actions.hidden=body.hidden=true;editor.hidden=false;input.value=m.note;input.focus()}
  del.onclick=()=>{
   clearTimeout(timer);note.classList.add('confirm');caption.textContent='Удалить метку '+(j+1)+'?';hint.hidden=true;edit.hidden=false;del.textContent='Удалить';edit.textContent='Отмена';edit.onclick=()=>show(j)
   del.onclick=()=>{marks.splice(j,1);dismiss();save();focus()}
  }
  paint();delay()
 }
 for(const text of [caption,body])listen(text,'pointerenter',()=>{clearTimeout(leave);clearTimeout(timer);note.classList.add('intent')})
 listen(note,'pointerenter',()=>{clearTimeout(leave);clearTimeout(timer)})
 listen(note,'pointerleave',()=>{leave=setTimeout(()=>note.classList.remove('intent'),180);delay()})
 close.onclick=()=>{dismiss();focus()}
 cancel.onclick=()=>{show(active);focus()}
 commit.onclick=()=>{if(editor.hidden||!marks[active])return;marks[active].note=input.value.trim().slice(0,140);show(active);save();focus()}
 listen(input,'keydown',e=>{e.stopPropagation();if(e.isComposing)return;if(e.key==='Escape'){e.preventDefault();cancel.click()}if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();if(!e.repeat)commit.click()}})
 const copy=a=>a.map(m=>({...m}))
 let pendingTimes=[],stateOfMarks='initial'
 const messages={loading:'Загружаю метки…',login:'Войдите для сохранения меток',auth:'Не удалось подтвердить вход. Войдите заново',denied:'Сервер отклонил запрос меток (403)',server:'Ошибка сервера меток',timeout:'Сервер меток не ответил вовремя',network:'Нет соединения с сервисом меток'}
 function receive(values,status){
  if(status==='loading'||status==='login')pendingTimes=[]
  stateOfMarks=status
  if(signal.aborted)return
  ready=['ready','pending','local','conflict'].includes(status)
  if(!ready){epoch++;writing=queued=false}
  const changed=JSON.stringify(confirmed)!==JSON.stringify(values)
  confirmed=copy(values)
  if(writing)return
  if(changed||!ready){dismiss();marks=copy(values);paint()}
  mark.title=ready?'Поставить метку (Shift)':messages[status]||'Метки не загружены'
  if(status==='pending')notify('Метки на устройстве · ждём соединения')
  if(status==='conflict')notify('Конфликт меток · локальная версия сохранена отдельно')
  if(ready&&pendingTimes.length){
   const times=pendingTimes.splice(0)
   if(status==='ready')notify('')
   for(const t of times)addMark(t)
  }else if(!ready&&status!=='loading'&&pendingTimes.length){
   pendingTimes=[];notify(mark.title+' · Метка не сохранена')
  }
 }
 function connect(){
  if(!id)mark.title='Метки доступны в карточке';if(!id||store||signal.aborted)return
  const open=context.connect||window.connectAbobaMarks
  if(open)store=open(id,receive)
 }
 connect();listen(window,'aboba-account-ready',connect)
 async function save(){
  if(writing){queued=true;return}
  const g=epoch;writing=true
  try{
   do{queued=false;const next=copy(marks);await store.save(next);if(g!==epoch)return;confirmed=next;if(stateOfMarks==="local")notify("Метка на устройстве · ждём соединения")}while(queued)
  }catch(e){if(!signal.aborted&&g===epoch){dismiss();marks=copy(confirmed);paint();notify('Изменение не сохранено. Проверь подключение и метки.')}}
  finally{if(g===epoch)writing=false}
 }
 function addMark(t){
  if(!ready){
   if(store?.retry&&stateOfMarks!=='login'&&stateOfMarks!=='initial'&&Number.isFinite(video.duration)){
    if(pendingTimes.length<9)pendingTimes.push(t)
    const reason=mark.title
    store.retry()
    return notify(stateOfMarks==='loading'?'Запомнил момент, загружаю метки…':reason+' · Повторяю запрос')
   }
   return notify(mark.title)
  }
  if(!Number.isFinite(video.duration))return
  if(marks.length>=9)return notify('Уже 9 меток')
  if(!end.hidden)jump(0)
  marks.push({t:Math.round(t*1000)/1000,note:''});show(marks.length-1);save()
 }
 mark.onclick=()=>{addMark(end.hidden?video.currentTime:0);focus()}
 first.onclick=()=>jump(0,!video.paused)
 loop.onclick=()=>{
  if(!menu('mode'))return
  ;['Финальный экран','По кругу','В начало на паузу'].forEach((label,j)=>{
   const b=button('choice',label,label);b.classList.toggle('ap-active',mode===j)
   b.onclick=()=>{modeSet(j);try{localStorage.setItem(pref,String(j))}catch{}hide();if(!end.hidden&&j)jump(0,j===1);focus()};panel.append(b)
  })
 }
 const historyKey='aboba-recent-v2:'+String(context.user||'guest')+':'+String(context.scope||'catalog')
 function recent(){try{const a=JSON.parse(localStorage.getItem(historyKey));return Array.isArray(a)?a.filter(x=>typeof x==='string').slice(0,20):[]}catch{return []}}
 function remember(){if(!id||!nav)return;try{localStorage.setItem(historyKey,JSON.stringify([id,...recent().filter(x=>x!==id)].slice(0,20)))}catch{}}
 let watched=0,previous=0,recorded=false
 listen(video,'timeupdate',()=>{const t=video.currentTime;if(!video.paused&&t>previous&&t-previous<1)watched+=t-previous;previous=t;if(!recorded&&watched>=10){recorded=true;remember()}})
 history.hidden=!nav?.recent
 history.onclick=()=>{
  if(!menu('recent'))return
  panel.textContent='Недавно смотрел'
  for(const x of recent()){const name=nav.recent(x);if(!name||x===id)continue
   const b=button('choice',name,name);b.onclick=()=>go('recent',x);panel.append(b)}
  if(!panel.children.length)panel.append(' · пока пусто')
  const b=button('choice','Очистить','Очистить историю');b.onclick=()=>{try{localStorage.removeItem(historyKey)}catch{}hide()};panel.append(b)
 }
 const prev=button('edge','','Предыдущая заставка'),next=button('edge','',nav?.label||'Следующая заставка')
 for(const [b,d] of [[prev,'left'],[next,'right']]){
  b.removeAttribute('title');b.dataset.side=d;b.innerHTML='<svg viewBox="0 0 32 48" aria-hidden="true"><path d="M10 4l11.55 20L10 44"/></svg>';frame.append(b)
  b.hidden=!nav?.can(d);b.onclick=()=>go(d)
 }
 function go(side,key){if(!editor.hidden&&!confirm('Закрыть несохранённый комментарий?'))return;if(writing)return notify('Сохраняю метку…');if(nav){editor.hidden=true;nav.move(side,key)}}
 const replay=button('again','↻ Ещё раз','Смотреть ещё раз')
 replay.onclick=()=>jump(0,true);end.append(replay)
 if(nav?.rate){const rate=button('rate','Оценить','Открыть оценку в карточке');rate.onclick=nav.rate;end.append(rate)}
 if(!next.hidden){const more=button('next',nav.label,nav.label);more.onclick=()=>go('right');end.append(more)}
 if(!history.hidden){const past=button('past','Недавние','Недавно смотрел');past.onclick=history.onclick;end.append(past)}
 listen(video,'ended',()=>{remember();if(!mode){if(editor.hidden)dismiss();end.hidden=false}else jump(0,mode===1)})
 listen(video,'play',()=>{end.hidden=true;hide()})
 listen(video,'seeking',()=>{if(!video.ended)end.hidden=true})
 listen(video,'loadedmetadata',paint)
 listen(video,'ratechange',()=>{if(video.playbackRate!==1)video.playbackRate=1})
 listen(frame,'keydown',e=>{
  if(e.target.closest('textarea,select,[contenteditable],input:not([type=range])')||e.ctrlKey||e.altKey||e.metaKey||!editor.hidden)return
  if(e.key==='Shift'){if(!e.repeat)held=end.hidden?video.currentTime:0;return}
  held=null
  if(e.shiftKey||e.repeat)return
  if(/^(Digit|Numpad)[1-9]$/.test(e.code)){e.preventDefault();e.stopPropagation();show(+e.code.slice(-1)-1,true)}
  if(e.code==='Digit0'){e.preventDefault();jump(0)}
  if(e.code==='KeyR'){e.preventDefault();loop.click()}
 })
 listen(frame,'keyup',e=>{if(e.key==='Shift'&&held!==null){const t=held;held=null;if(editor.hidden&&!e.ctrlKey&&!e.altKey&&!e.metaKey)addMark(t)}})
 listen(window,'blur',()=>held=null)
 listen(frame,'focusout',e=>{if(!frame.contains(e.relatedTarget))held=null})
 listen(frame,'pointerdown',e=>{if(!e.target.closest('.ap-panel,.ap-loop,.ap-past'))hide()})
 signal.addEventListener('abort',()=>{store?.close();clearTimeout(timer);clearTimeout(leave);clearTimeout(historyTimer)},{once:true})
}
