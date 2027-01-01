import { bufferWebm, isNaedist } from './naedist-buffer.js?v=6';
import { createStream, aheadAt, reserveSeconds } from './aboba-stream.js?v=4';
import { setupControls } from './aboba-controls.js?v=credits1';

function report(message) {
  window.AbobaVideoCheck?.(message);
}

const megabytes = bytes => (bytes / (1024 * 1024)).toFixed(1).replace('.', ',') + ' МБ';

export function mount(target, url, type, frameClass = '', cover = target?.querySelector('img')) {
  if (!target?.isConnected || !isNaedist(url)) return false;
  const frame = document.createElement('div');
  frame.className = 'ab-player ' + frameClass;
  frame.dataset.kind = type === 'ED' ? 'ED' : 'OP';
  frame.tabIndex = 0;
  frame.setAttribute('role', 'group');
  frame.setAttribute('aria-label', 'Плеер АБОБА · ' + frame.dataset.kind);
  frame.innerHTML = `
    <video playsinline preload="none" aria-label="Видео ${frame.dataset.kind}"></video>
    <div class="abp-tools">
      <button type="button" data-abp="buffer" title="Дождаться полной загрузки и смотреть без остановок">
        <span>В буфер</span><span class="abp-percent"></span>
      </button>
      <a target="_blank" rel="noopener noreferrer" aria-label="Открыть оригинал в новой вкладке">Оригинал</a>
    </div>
    <div class="abp-bar" hidden></div>
    <div class="abp-wait" role="status" hidden></div>
    <div class="abp-overlay">
      <div class="abp-panel">
        <strong role="status"></strong>
        <progress aria-label="Загружено"></progress>
        <span class="abp-size"></span>
        <div class="abp-actions">
          <button type="button" data-abp="cancel">Отменить</button>
          <button type="button" data-abp="retry">Повторить</button>
          <button type="button" data-abp="direct">Напрямую</button>
        </div>
      </div>
    </div>`;
  const find = selector => frame.querySelector(selector);
  const video = find('video'), bar = find('.abp-bar'), pending = find('.abp-wait');
  const overlay = find('.abp-overlay'), status = overlay.querySelector('[role=status]');
  const progress = find('progress'), size = find('.abp-size'), percent = find('.abp-percent');
  const button = name => find('[data-abp="' + name + '"]');
  find('a').href = url;

  const badge = document.createElement('span');
  badge.className = 'abp-storage';
  badge.textContent = 'АБОБА';
  let storage = '', relayUrl = '', viaRelay = false, deadline;
  function clearStorage() {
    clearTimeout(deadline);
    storage = relayUrl = '';
    viaRelay = false;
    badge.remove();
  }
  async function preferStorage() {
    const preferRelay = new URLSearchParams(location.search).get('abobaRoute') === 'relay';
    const lookup = transfer = new AbortController();
    const timeout = setTimeout(() => lookup.abort(), preferRelay ? 10000 : 4500);
    const current = revision;
    setPhase('starting', 'Проверяем хранилище');
    const began = performance.now();
    report('Запрашиваем ссылку у VPS…');
    let candidate, backup, reason = 'Некорректный ответ VPS';
    try {
      const endpoint = new URL('https://ordennom.ru/aboba-video');
      endpoint.searchParams.set('source', new URL(url).pathname.slice(1));
      const response = await (globalThis.AbobaFetch||fetch)(endpoint, { signal: lookup.signal, cache: 'no-store', credentials: 'omit', redirect: 'error' });
      if (response.status === 204) reason = 'Файл не привязан на VPS';
      else if (!response.ok) reason = 'VPS вернул HTTP ' + response.status;
      if (response.status === 200) {
        const data = await response.json();
        if (/^[a-f0-9]{48}$/.test(data.relay)) {
          endpoint.searchParams.set('relay', data.relay);
          backup = endpoint.href;
        }
        const signed = new URL(data.url);
        if (signed.origin === 'https://s3.twcstorage.ru' && !signed.username && !signed.password &&
            /^\/aboba-videos\/videos\/[a-f0-9]{64}\.webm$/.test(signed.pathname)) candidate = signed.href;
      }
    } catch (error) {
      reason = lookup.signal.aborted ? (preferRelay ? 'VPS не ответил за 10 с' : 'VPS не ответил за 4,5 с') :
        error.name === 'TypeError' ? 'Нет соединения с VPS или запрос заблокирован' : 'Ошибка ответа VPS';
    }
    finally { clearTimeout(timeout); }
    if (revision !== current || lifetime.signal.aborted || !frame.isConnected) return;
    transfer = null;
    if (!candidate) {
      report(reason + ' · Оригинал');
      return start();
    }
    const elapsed = Math.round(performance.now() - began);
    if (preferRelay && backup) {
      report('VPS ответил за ' + elapsed + ' мс · Ждём кадр через VPS');
      useStorage(backup, true);
      return;
    }
    report('VPS ответил за ' + elapsed + ' мс · Ждём кадр S3');
    relayUrl = backup || '';
    useStorage(candidate, false);
  }

  function storageFailed(reason) {
    if (!storage || lifetime.signal.aborted || !frame.isConnected) return;
    if (!viaRelay && relayUrl) {
      const next = relayUrl;
      detach();
      report(reason + ' · Пробуем через VPS');
      useStorage(next, true);
      return;
    }
    report(reason + ' · Оригинал');
    start();
  }

  function useStorage(src, relay) {
    const current = revision;
    storage = src;
    viaRelay = relay;
    if (relay) video.crossOrigin = 'anonymous';
    setPhase('direct');
    button('buffer').hidden = true;
    // Give the relay time to obtain upstream headers and buffer the first frame.
    const firstFrameLimit = relay ? 22000 : 8000;
    deadline = setTimeout(() => {
      if (!storage || current !== revision) return;
      storageFailed(relay ? 'Нет кадра через VPS за 22 с' : 'Нет кадра S3 за 8 с');
    }, firstFrameLimit);
    video.preload = 'auto';
    video.src = storage;
    play();
  }

  const lifetime = new AbortController();
  const listen = (element, event, fn) => element.addEventListener(event, fn, { signal: lifetime.signal });
  let phase = '', transfer, stream, file, objectUrl = '', revision = 0;
  let position = 0, resume = true, watchTimer, noticeTimer, lastMovement, lastTime;
  let filling = false, stalls = 0, startedAt = 0;
  const playable = () => ['stream', 'buffered', 'direct'].includes(phase);
  function notify(message) {
    if (lifetime.signal.aborted) return;
    clearTimeout(noticeTimer);
    pending.textContent = message;
    pending.hidden = !message;
    if (message) noticeTimer = setTimeout(() => { pending.hidden = true; }, 2200);
  }
  const controls = setupControls(frame, video, listen, lifetime.signal, notify,{id:target.dataset.trackId,title:target.dataset.shotTitle,...target.abContext,frameSource:async()=>{
    if(!storage)return url;
    const endpoint=new URL('https://ordennom.ru/aboba-video');
    endpoint.searchParams.set('source',new URL(url).pathname.slice(1));
    const response=await (globalThis.AbobaFetch||fetch)(endpoint,{signal:AbortSignal.timeout(7000),credentials:'omit',cache:'no-store',redirect:'error'});
    const data=await response.json();
    if(!/^[a-f0-9]{48}$/.test(data.relay))throw Error('relay');
    endpoint.searchParams.set('relay',data.relay);
    return endpoint.href;
  }});

  // Cutout from https://tenor.com/ru/view/yuru-camp-shima-rin-anime-gif-25741595
  const loader = new Image(), still = new Image();
  loader.className = 'abp-rin';
  still.className = 'abp-still';
  loader.alt = still.alt = '';
  still.referrerPolicy = 'no-referrer';
  listen(still, 'error', () => still.remove());
  listen(loader, 'error', () => loader.remove());
  function intro() {
    frame.classList.add('abp-intro');
    const src = typeof cover === 'string' ? cover : cover?.currentSrc || cover?.src;
    if (src) {
      still.src = src;
      still.style.objectPosition = 'center ' + (cover.style?.getPropertyValue('--oc-cover-y') || '50%');
      frame.append(still);
    }
    loader.src = new URL('./player/rin.webp?v=5', import.meta.url);
    frame.append(loader);
  }
  function finishIntro() {
    frame.classList.remove('abp-intro');
    still.remove();
    loader.remove();
  }

  function setPhase(next, message = '') {
    const moveFocus = frame.contains(document.activeElement);
    phase = frame.dataset.phase = next;
    notify('');
    const loading = next === 'loading' || next === 'starting';
    overlay.hidden = playable();
    bar.hidden = !overlay.hidden;
    button('buffer').hidden = !(next === 'direct' || (next === 'stream' && transfer));
    button('cancel').hidden = !loading;
    button('retry').hidden = button('direct').hidden = loading;
    progress.hidden = !loading;
    status.textContent = message;
    if (moveFocus && (!frame.contains(document.activeElement) || document.activeElement?.closest('[hidden]'))) {
      (loading ? button('cancel') : playable() ? frame : button('retry')).focus({ preventScroll: true });
    }
    controls.reveal();
    controls.timeline();
  }

  function detach() {
    clearStorage();
    revision++;
    filling = false;
    delete pending.dataset.stall;
    clearInterval(watchTimer);
    if (video.readyState >= 1 && Number.isFinite(video.currentTime)) {
      position = video.ended ? 0 : video.currentTime;
    }
    stream?.close();
    stream = null;
    video.pause();
    video.removeAttribute('src');
    video.removeAttribute('crossorigin');
    video.load();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = '';
  }
  function stop() {
    finishIntro();
    transfer?.abort();
    transfer = null;
    file = null;
    detach();
    progress.removeAttribute('value');
    size.textContent = percent.textContent = '';
  }
  function interrupt(message) {
    stop();
    setPhase('stopped', message);
    if (frame.contains(document.activeElement)) button('retry').focus({ preventScroll: true });
  }
  function mediaError() {
    if (storage) {
      return storageFailed('Ошибка видео ' + (viaRelay ? 'VPS' : 'S3') + ' (' + (video.error?.code || 'play') + ')');
    }
    if (stream) waitForFile(true);
    else if (phase === 'direct') start(true);
    else if (phase === 'buffered') interrupt('Браузер не смог воспроизвести WebM.');
  }

  function watch() {
    clearInterval(watchTimer);
    lastTime = video.currentTime;
    lastMovement = performance.now();
    watchTimer = setInterval(() => {
      if (!playable() || video.ended || video.paused) { clearInterval(watchTimer); return; }
      const idle = performance.now() - lastMovement;
      if (video.currentTime !== lastTime) {
        lastTime = video.currentTime;
        lastMovement = performance.now();
        if (pending.dataset.stall) { delete pending.dataset.stall; notify(''); controls.reveal(); }
      } else if (idle >= (viaRelay ? 22000 : 8000)) {
        if (storage) storageFailed(viaRelay ? 'Видео через VPS остановилось' : 'Видео S3 остановилось');
        else if (phase === 'direct') start(true);
        else if (stream) waitForFile(true);
        else interrupt('Не удалось запустить видео из буфера.');
      } else if (idle >= 1200 && pending.hidden) {
        pending.dataset.stall = 'true';
        notify(transfer ? 'Буферизация ' + (percent.textContent || size.textContent) : viaRelay ? 'Загрузка через VPS…' : 'Ждём видео…');
        controls.reveal();
      }
    }, 500);
  }

  function source(value, autoplay) {
    if (value) objectUrl = URL.createObjectURL(value);
    video.preload = 'auto';
    video.src = objectUrl || url;
    if (autoplay) play();
  }

  function play() {
    const current = revision;
    video.play().catch(error => {
      if (current !== revision || error.name === 'AbortError') return;
      if (error.name === 'NotAllowedError') {
        resume = false;
        if (storage) report('Браузер ждёт нажатия ▶');
        finishIntro();
        notify('Нажми ▶ для воспроизведения');
        controls.reveal();
        return;
      }
      mediaError();
    });
  }

  // Keep the existing download and decoder. Only resume a pause we initiated.
  function releaseReserve() {
    if (!filling) return;
    filling = false;
    notify('');
  }

  function checkReserve() {
    if (!filling || !stream || phase !== 'stream') return;
    const at = video.currentTime;
    const ahead = aheadAt(video.buffered, at);
    const target = reserveSeconds({
      duration: video.duration, at, rate: video.playbackRate, stalls,
      elapsed: (performance.now() - startedAt) / 1000, delivered: at + ahead
    });
    if (!transfer || ahead >= target) {
      releaseReserve();
      play();
      return;
    }
    clearTimeout(noticeTimer);
    pending.hidden = false;
    pending.textContent = 'Запас ' + Math.floor(ahead) + ' из ' + Math.ceil(target) + ' с · Нажми ▶, чтобы начать сразу';
  }

  function buildReserve() {
    filling = true;
    video.pause();
    clearInterval(watchTimer);
    delete pending.dataset.stall;
    checkReserve();
  }

  function useFile() {
    const completed = file;
    file = null;
    detach();
    setPhase('buffered');
    source(completed, resume);
  }

  // Switch decoders without restarting the transfer, even on a SourceBuffer
  // error or when the user explicitly chooses to wait for the full file.
  function waitForFile(automatic) {
    if (phase === 'stream') resume = automatic && video.error ? true : filling || !video.paused || video.ended;
    if (file) { useFile(); return; }
    if (!transfer) return;
    detach();
    setPhase('loading', 'Загружаем видео в буфер');
    if (frame.contains(document.activeElement)) button('cancel').focus({ preventScroll: true });
  }

  async function start(fullOnly = false) {
    if (lifetime.signal.aborted) return;
    resume = phase !== 'direct' || !video.paused || video.ended || !!video.error;
    stop();
    if (!fullOnly) intro();
    stalls = 0;
    startedAt = performance.now();
    const controller = transfer = new AbortController();
    if (!fullOnly && typeof MediaSource === 'undefined') {
      transfer = null;
      setPhase('direct');
      source(null, true);
      return;
    }
    if (!fullOnly) {
      try {
        stream = createStream();
        setPhase('starting', 'Загружаем начало видео');
        // Request playback in the click handler. Only a later underrun
        // should cause an intentional wait for a reserve.
        source(stream.media, true);
      } catch { waitForFile(true); }
    } else setPhase('loading', 'Загружаем видео в буфер');
    try {
      const completed = await bufferWebm(url, {
        signal: controller.signal,
        timeoutMs: 8000,
        concurrency: 4,
        fastStart: !!stream,
        async onPart(part, { whole }) {
          if (controller.signal.aborted || !stream) return;
          if (whole) { waitForFile(true); return; }
          const current = stream;
          try {
            await current.append(part);
            if (stream === current) { controls.timeline(); checkReserve(); }
          } catch {
            if (stream === current) waitForFile(true);
          }
        },
        progress({ loaded, total, attempt }) {
          if (controller.signal.aborted) return;
          const title = phase === 'starting' ? 'Загружаем начало видео' : 'Загружаем видео в буфер';
          const text = attempt ? 'Повтор загрузки части · ' + attempt + ' из 2' : title;
          if (status.textContent !== text) status.textContent = text;
          if (total) {
            progress.max = total;
            progress.value = loaded;
            percent.textContent = Math.floor(100 * loaded / total) + '%';
            size.textContent = percent.textContent + ' · ' + megabytes(loaded) + ' из ' + megabytes(total);
          } else size.textContent = megabytes(loaded);
        }
      });
      if (controller.signal.aborted || !frame.isConnected) return;
      transfer = null;
      file = completed;
      button('buffer').hidden = true;
      if (stream) {
        try {
          stream.finish();
          if (phase === 'starting') setPhase('stream');
          else checkReserve();
          controls.timeline();
          return;
        } catch { /* An unsupported WebM layout still works as one Blob. */ }
      }
      useFile();
    } catch (error) {
      if (controller.signal.aborted) return;
      interrupt(error instanceof TypeError ? 'Не удалось соединиться с видеосервером.' : error.message);
    }
  }

  listen(video, 'loadedmetadata', () => {
    if (!video.readyState || !video.hasAttribute('src')) return;
    if (position > 0 && position < video.duration) video.currentTime = position;
    position = 0;
  });
  function showStorage() {
    if (!storage || video.readyState < 2 || video.error || video.currentSrc !== storage || badge.isConnected) return;
    clearTimeout(deadline);
    frame.append(badge);
    report(viaRelay ? 'Первый кадр из S3 через VPS получен' : 'Первый кадр из S3 получен');
  }
  listen(video, 'playing', showStorage);
  listen(video, 'loadeddata', () => {
    if (video.readyState >= 2) {
      showStorage();
      still.remove();
      if (video.paused) finishIntro();
    }
    if (phase === 'starting' && stream && video.readyState >= 2) {
      setPhase('stream');
    }
    if (playable() && !video.paused) watch();
  });
  listen(video, 'playing', finishIntro);
  listen(video, 'waiting', () => {
    if (phase !== 'stream' || !transfer || video.seeking || video.paused || video.ended || video.currentTime < 0.1) return;
    // Decoder scheduling can emit waiting even with several seconds available.
    // Only extend the reserve when playback has actually reached the data edge.
    if (aheadAt(video.buffered, video.currentTime) > 0.5 * video.playbackRate) return;
    stalls++;
    buildReserve();
  });
  listen(video, 'ratechange', checkReserve);
  listen(video, 'seeking', releaseReserve);
  listen(video, 'play', () => {
    if (playable()) { releaseReserve(); if (!video.paused) watch(); }
  });
  listen(video, 'pause', () => {
    if (video.paused && video.readyState >= 2) finishIntro();
    if (video.paused && !filling) notify('');
  });
  listen(video, 'error', () => { if (video.error && video.hasAttribute('src')) mediaError(); });
  listen(button('buffer'), 'click', () => {
    if (phase === 'stream') waitForFile(false);
    else if (phase === 'direct') start(true);
  });
  listen(button('cancel'), 'click', () => { report('Загрузка отменена'); interrupt('Загрузка отменена'); });
  listen(button('retry'), 'click', () => start());
  listen(button('direct'), 'click', () => { report('Оригинал выбран вручную'); stop(); setPhase('direct'); source(null, true); });
  const trackId=target.abContext?.id || target.dataset.trackId
  if(trackId && target.abContext?.scope!=='blind' && document.querySelector('#ab-music')){
    const add=document.createElement('button')
    add.type='button'
    add.title='Добавить в плейлист'
    add.setAttribute('aria-label',add.title)
    add.textContent='＋'
    add.className='abp-add-playlist'
    add.style.cssText='font-size:19px;line-height:1;padding:4px 8px'
    listen(add,'click',event=>{
      event.stopPropagation()
      window.dispatchEvent(new CustomEvent('aboba:add-track',{detail:{id:trackId}}))
    })
    const heart=document.createElement('button')
    heart.type='button'
    heart.className='abp-favorite'
    heart.hidden=true
    heart.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.7 5.7a5.6 5.6 0 0 0-7.9 0l-.8.8-.8-.8a5.6 5.6 0 0 0-7.9 7.9L12 22l8.7-8.4a5.6 5.6 0 0 0 0-7.9Z"/></svg>'
    const favorite=(toggle=false)=>{
      const detail={id:String(trackId),toggle}
      window.dispatchEvent(new CustomEvent('aboba:video-favorite',{detail}))
      heart.hidden=typeof detail.liked!=='boolean'
      heart.title=detail.liked?'Убрать из избранного':'Добавить в избранное'
      heart.setAttribute('aria-label',heart.title)
      heart.setAttribute('aria-pressed',String(!!detail.liked))
    }
    listen(window,'aboba:favorites-updated',()=>favorite())
    listen(heart,'click',event=>{event.stopPropagation();favorite(true)})
    favorite()
    frame.querySelector('.abp-tools').prepend(heart,add)
  }
  target.replaceWith(frame);
  // Cards and queues replace their contents, while the events dialog is hidden.
  // Observe only the ancestor chain, never every mutation in the catalog.
  function dispose() {
    if (lifetime.signal.aborted) return;
    lifetime.abort();
    observer.disconnect();
    clearTimeout(noticeTimer);
    stop();
  }
  const observer = new MutationObserver(() => {
    if (!frame.isConnected || frame.closest('.hidden, [hidden], dialog:not([open])')) dispose();
  });
  for (let parent = frame.parentElement; parent; parent = parent.parentElement) {
    observer.observe(parent, { childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'open'] });
  }
  listen(window, 'pagehide', event => {
    if (event.persisted) interrupt('Воспроизведение остановлено');
    else dispose();
  });
  void preferStorage();
  frame.focus({ preventScroll: true });
  return true;
}

function openThumbnail(event) {
  if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  const link = event.target.closest?.('a.oc-image-link[href], a.ev-thumb-link[href]');
  if (!link || !isNaedist(link.href) || typeof HTMLDialogElement === 'undefined') return;
  const dialog = document.createElement('dialog');
  dialog.className = 'abp-dialog';
  dialog.innerHTML = '<header><h2></h2><button type="button" aria-label="Закрыть видео">×</button></header><div></div>';
  const title = link.querySelector('img')?.alt || link.parentElement.querySelector('.oc-name')?.textContent.trim()
    || link.title.replace(/^Открыть видео:?\s*/, '') || 'Видео';
  dialog.querySelector('h2').textContent = title;
  dialog.setAttribute('aria-label', title);
  const close = () => dialog.close();
  dialog.querySelector('button').addEventListener('click', close);
  dialog.addEventListener('click', e => { if (e.target === dialog) close(); });
  dialog.addEventListener('keydown', e => {
    if (e.key === 'Escape' || e.code === 'Space') e.stopPropagation();
  });
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
  event.preventDefault();
  const kind = link.dataset.trackType || (link.parentElement.querySelector('.oc-type-tag.ED') ? 'ED' : 'OP');
  dialog.querySelector('div').dataset.shotTitle=link.dataset.shotTitle||title;
  dialog.querySelector('div').dataset.trackId=link.dataset.trackId||'';
  mount(dialog.querySelector('div'), link.href, kind, '', link.querySelector('img'));
}

window.AbobaPlayer = { mount, isNaedist };
document.addEventListener('click', openThumbnail);

const requested = new URLSearchParams(location.search).get('abobaTrack');
if (/^[a-zA-Z0-9_-]{1,100}$/.test(requested || '')) {
  function openRequested() {
    const app = window.OC_APP_BRIDGE;
    const data = app?.snapshot?.();
    if (!data?.currentUser?.authenticated || !data.entries?.some(row => row.id === requested)) return;
    window.removeEventListener('oped:app-ready', openRequested);
    window.removeEventListener('oped:app-data-updated', openRequested);
    app.openTrack(requested);
  }
  window.addEventListener('oped:app-ready', openRequested);
  window.addEventListener('oped:app-data-updated', openRequested);
  openRequested();
}
