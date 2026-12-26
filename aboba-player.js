import { bufferWebm, isNaedist } from './naedist-buffer.js?v=6';
import { createStream, aheadAt, reserveSeconds } from './aboba-stream.js?v=4';
import { setupControls } from './aboba-controls.js?v=5';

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
      <button type="button" data-abp="parts" title="Перейти на последовательную загрузку частями">Частями</button>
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
          <button type="button" data-abp="retry">Повторить частями</button>
          <button type="button" data-abp="direct">Через браузер</button>
        </div>
      </div>
    </div>`;
  const find = selector => frame.querySelector(selector);
  const video = find('video'), bar = find('.abp-bar'), pending = find('.abp-wait');
  const overlay = find('.abp-overlay'), status = overlay.querySelector('[role=status]');
  const progress = find('progress'), size = find('.abp-size'), percent = find('.abp-percent');
  const button = name => find('[data-abp="' + name + '"]');
  find('a').href = url;

  const lifetime = new AbortController();
  const listen = (element, event, fn) => element.addEventListener(event, fn, { signal: lifetime.signal });
  let phase = '', transfer, stream, file, objectUrl = '', revision = 0;
  let position = 0, resume = true, watchTimer, noticeTimer, lastMovement, lastTime;
  let connectionTimer, slowTimer, fallbackAllowed = true;
  let filling = false, stalls = 0, startedAt = 0;
  let reserveTimer, lastUnderrun = -Infinity;
  const playable = () => ['stream', 'buffered', 'direct'].includes(phase);
  function notify(message) {
    if (lifetime.signal.aborted) return;
    clearTimeout(noticeTimer);
    pending.textContent = message;
    pending.hidden = !message;
    if (message) noticeTimer = setTimeout(() => { pending.hidden = true; }, 2200);
  }
  const controls = setupControls(frame, video, listen, lifetime.signal, notify);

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
    const loading = next === 'loading' || next === 'starting' || next === 'connecting';
    button('parts').hidden = !['connecting', 'direct'].includes(next);
    overlay.hidden = playable();
    bar.hidden = !overlay.hidden;
    button('buffer').hidden = !(next === 'direct' || (next === 'stream' && transfer));
    button('cancel').hidden = !loading;
    button('retry').hidden = loading;
    button('direct').hidden = next === 'connecting';
    progress.hidden = !loading || next === 'connecting';
    status.textContent = message;
    if (moveFocus && (!frame.contains(document.activeElement) || document.activeElement?.closest('[hidden]'))) {
      (loading ? button('cancel') : playable() ? frame : button('retry')).focus({ preventScroll: true });
    }
    controls.reveal();
    controls.timeline();
  }

  function clearConnection() {
    clearTimeout(connectionTimer);
    clearTimeout(slowTimer);
    frame.classList.remove('abp-slow');
  }

  function detach() {
    clearConnection();
    revision++;
    clearTimeout(reserveTimer);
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
    if (stream) waitForFile(true);
    else if (phase === 'direct' || phase === 'connecting') fallback();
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
      } else if (idle >= 8000) {
        if (phase === 'direct') fallback();
        else if (stream) waitForFile(true);
        else interrupt('Не удалось запустить видео из буфера.');
      } else if (idle >= 1200 && pending.hidden) {
        pending.dataset.stall = 'true';
        notify(transfer ? 'Буферизация ' + (percent.textContent || size.textContent) : 'Ждём видео…');
        controls.reveal();
      }
    }, 500);
  }

  // Let the browser demux the original WebM progressively, without waiting
  // for a complete cluster or issuing concurrent Range requests at startup.
  function connect(automatic = true) {
    if (lifetime.signal.aborted) return;
    stop();
    fallbackAllowed = automatic;
    lastUnderrun = -Infinity;
    intro();
    setPhase('connecting', 'Подключение к видеосерверу');
    slowTimer = setTimeout(() => {
      frame.classList.add('abp-slow');
      controls.reveal();
    }, 3000);
    // The playback watchdog starts after loadeddata. An unresponsive server
    // may never produce that event, so bound the initial connection separately.
    connectionTimer = setTimeout(fallback, 8000);
    source(null, true);
  }

  function fallback() {
    if (!fallbackAllowed) {
      interrupt('Браузер не смог загрузить видео. Попробуй загрузку частями.');
      return;
    }
    void start(false, true);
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
        if (phase === 'connecting') {
          clearConnection();
          setPhase('direct');
        }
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
    clearTimeout(reserveTimer);
    filling = false;
    notify('');
  }

  function checkReserve() {
    if (!filling) return;
    const at = video.currentTime;
    const ahead = aheadAt(video.buffered, at);
    const native = phase === 'direct';
    const remaining = video.duration > at ? video.duration - at : Infinity;
    const target = native ? Math.min(remaining, 4 * video.playbackRate) : reserveSeconds({
      duration: video.duration, at, rate: video.playbackRate, stalls,
      elapsed: (performance.now() - startedAt) / 1000, delivered: at + ahead
    });
    if ((!native && !transfer) || ahead >= target) {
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
    if (phase === 'direct') {
      // Some browsers suspend native downloads during pause. Bound our own
      // pause so the browser can resume or the stall watchdog can take over.
      reserveTimer = setTimeout(() => {
        if (!filling) return;
        releaseReserve();
        play();
      }, 6000);
    }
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
    finishIntro();
    setPhase('loading', automatic ? 'Загружаем файл целиком' : 'Загружаем видео в буфер');
    if (frame.contains(document.activeElement)) button('cancel').focus({ preventScroll: true });
  }

  async function start(fullOnly = false, automatic = false) {
    if (lifetime.signal.aborted) return;
    resume = automatic || filling || phase !== 'direct' || !video.paused || video.ended || !!video.error;
    stop();
    stalls = 0;
    startedAt = performance.now();
    const controller = transfer = new AbortController();
    if (!fullOnly && typeof MediaSource !== 'undefined') {
      try {
        stream = createStream();
        setPhase('starting', 'Загружаем видео частями');
        // Request playback in the click handler. Only a later underrun
        // should cause an intentional wait for a reserve.
        source(stream.media, resume);
      } catch { waitForFile(true); }
    } else setPhase('loading', 'Загружаем видео в буфер');
    try {
      const completed = await bufferWebm(url, {
        signal: controller.signal,
        timeoutMs: 8000,
        concurrency: 1,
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
          const title = phase === 'starting' ? 'Загружаем видео частями' : 'Загружаем файл целиком';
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
  function firstFrame() {
    if (video.readyState < 2 || !video.hasAttribute('src')) return;
    if (phase === 'connecting') {
      clearConnection();
      finishIntro();
      setPhase('direct');
    } else if (phase === 'starting' && stream) {
      setPhase('stream');
    }
    if (playable() && !video.paused) watch();
  }
  listen(video, 'loadeddata', firstFrame);
  listen(video, 'playing', firstFrame);
  listen(video, 'waiting', () => {
    if (video.seeking || video.paused || video.ended || video.currentTime < 0.1) return;
    if (phase !== 'direct' && !(phase === 'stream' && transfer)) return;
    // Decoder scheduling can emit waiting even with several seconds available.
    // Only extend the reserve when playback has actually reached the data edge.
    if (aheadAt(video.buffered, video.currentTime) > 0.5 * video.playbackRate) return;
    if (phase === 'direct') {
      const now = performance.now();
      const repeated = now - lastUnderrun < 10000;
      lastUnderrun = now;
      if (!repeated) return;
      lastUnderrun = -Infinity;
    } else stalls++;
    buildReserve();
  });
  // A slow but advancing native download is worth preserving, especially
  // after seeking. Do not start over just because playback is still waiting.
  listen(video, 'progress', () => {
    if (phase !== 'direct') return;
    if (filling) checkReserve();
    else if (!video.paused && video.buffered.length) lastMovement = performance.now();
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
  listen(button('parts'), 'click', () => start());
  listen(button('buffer'), 'click', () => {
    if (phase === 'stream') waitForFile(false);
    else if (phase === 'direct') start(true);
  });
  listen(button('cancel'), 'click', () => interrupt('Загрузка отменена'));
  listen(button('retry'), 'click', () => start());
  listen(button('direct'), 'click', () => connect(false));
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
  connect();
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
  mount(dialog.querySelector('div'), link.href, kind, '', link.querySelector('img'));
}

window.AbobaPlayer = { mount, isNaedist };
document.addEventListener('click', openThumbnail);
