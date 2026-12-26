import { bufferWebm, isNaedist } from './naedist-buffer.js?v=1';

const stallMs = 8000;
const megabytes = bytes => (bytes / (1024 * 1024)).toFixed(1).replace('.', ',') + ' МБ';

// Keep native media controls, inline playback, PiP, and the site's space shortcut.
// The same video element survives a change of source, including its volume.
export function mount(target, url, type, frameClass = '') {
  if (!target?.isConnected || !isNaedist(url)) return false;
  const frame = document.createElement('div');
  frame.className = 'ab-player ' + frameClass;
  frame.dataset.kind = type === 'ED' ? 'ED' : 'OP';
  frame.innerHTML = `
    <video controls playsinline preload="none" aria-label="Видео ${frame.dataset.kind}"></video>
    <div class="abp-tools">
      <button type="button" data-abp="buffer" title="Загрузить видео по частям и смотреть без остановок">
        <svg width="15" height="15" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2v10m-4-4 4 4 4-4M3 12v4h14v-4"/></svg>
        <span>В буфер</span>
      </button>
      <a target="_blank" rel="noopener noreferrer" aria-label="Открыть оригинал в новой вкладке">Оригинал ↗</a>
    </div>
    <div class="abp-wait" role="status" hidden>Ждём видео. Если оно не запустится за 8 секунд, загрузим его по частям.</div>
    <div class="abp-overlay" hidden>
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
  const video = find('video');
  const tools = find('.abp-tools');
  const pending = find('.abp-wait');
  const overlay = find('.abp-overlay');
  const status = overlay.querySelector('[role=status]');
  const progress = find('progress');
  const size = find('.abp-size');
  const button = name => find('[data-abp="' + name + '"]');
  find('a').href = url;

  let phase = '', generation = 0, stream = null, blobUrl = '';
  let position = 0, speed = 1, watchTimer, fadeTimer, lastMovement, lastTime;
  const lifetime = new AbortController();
  const listen = (element, event, fn) => element.addEventListener(event, fn, { signal: lifetime.signal });
  const playingSource = () => phase === 'direct' || phase === 'buffered';

  function reveal() {
    clearTimeout(fadeTimer);
    tools.classList.remove('abp-idle');
    if (playingSource() && !video.paused && pending.hidden) {
      fadeTimer = setTimeout(() => tools.classList.add('abp-idle'), 2800);
    }
  }

  function stopMedia() {
    if (playingSource()) {
      if (Number.isFinite(video.currentTime) && video.readyState >= 1) position = video.currentTime;
      speed = video.playbackRate || speed;
    }
    generation++;
    clearInterval(watchTimer);
    clearTimeout(fadeTimer);
    stream?.abort();
    stream = null;
    video.pause();
    video.removeAttribute('src');
    video.load();
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blobUrl = '';
  }

  function setPhase(next, message = '') {
    phase = frame.dataset.phase = next;
    pending.hidden = true;
    overlay.hidden = playingSource();
    video.controls = playingSource();
    button('buffer').hidden = next !== 'direct';
    button('cancel').hidden = next !== 'loading';
    button('retry').hidden = button('direct').hidden = next === 'loading';
    progress.hidden = next !== 'loading';
    progress.removeAttribute('value');
    size.textContent = '';
    status.textContent = message;
    reveal();
  }

  function interrupt(message) {
    stopMedia();
    setPhase('stopped', message);
    if (frame.contains(document.activeElement)) button('retry').focus({ preventScroll: true });
  }

  function mediaError() {
    if (phase === 'direct') void buffer(true);
    else if (phase === 'buffered') interrupt('Браузер не смог воспроизвести WebM.');
  }

  function watch() {
    clearInterval(watchTimer);
    lastTime = video.currentTime;
    lastMovement = performance.now();
    watchTimer = setInterval(() => {
      if (!playingSource() || video.ended || video.paused) {
        clearInterval(watchTimer);
        pending.hidden = true;
        return;
      }
      const idle = performance.now() - lastMovement;
      if (video.currentTime !== lastTime) {
        lastTime = video.currentTime;
        lastMovement = performance.now();
        if (!pending.hidden) { pending.hidden = true; reveal(); }
      } else if (idle >= stallMs) {
        if (phase === 'direct') void buffer(true);
        else interrupt('Не удалось запустить видео из буфера.');
      } else if (phase === 'direct' && idle >= 1400 && pending.hidden) {
        pending.hidden = false;
        reveal();
      }
    }, 750);
  }

  function playSource(blob, autoplay) {
    const current = generation;
    if (blob) blobUrl = URL.createObjectURL(blob);
    setPhase(blob ? 'buffered' : 'direct');
    video.preload = 'metadata';
    video.src = blobUrl || url;
    video.playbackRate = speed;
    if (autoplay) {
      watch();
      video.play().catch(error => {
        if (current !== generation || error.name === 'AbortError') return;
        // A browser can require a second tap after an asynchronous download.
        if (error.name === 'NotAllowedError') { clearInterval(watchTimer); reveal(); return; }
        mediaError();
      });
    }
  }

  async function buffer(automatic) {
    if (lifetime.signal.aborted || phase === 'loading') return;
    const resume = automatic || !video.paused || phase === 'stopped' || video.ended;
    stopMedia();
    const current = generation;
    const controller = new AbortController();
    stream = controller;
    const title = automatic ? 'Соединение прервалось. Загружаем по частям' : 'Загружаем видео в буфер';
    setPhase('loading', title);
    if (!automatic || frame.contains(document.activeElement)) button('cancel').focus({ preventScroll: true });
    try {
      const file = await bufferWebm(url, {
        signal: controller.signal,
        progress({ loaded, total, attempt }) {
          if (current !== generation) return;
          const text = attempt ? 'Повтор загрузки части · ' + attempt + ' из 2' : title;
          if (status.textContent !== text) status.textContent = text;
          if (total) {
            progress.max = total;
            progress.value = loaded;
            size.textContent = Math.floor(100 * loaded / total) + '% · ' + megabytes(loaded) + ' из ' + megabytes(total);
          } else size.textContent = megabytes(loaded);
        }
      });
      if (current !== generation || !frame.isConnected) return;
      stream = null;
      playSource(file, resume);
    } catch (error) {
      if (current !== generation || controller.signal.aborted) return;
      interrupt(error instanceof TypeError ? 'Не удалось соединиться с Naedist.' : error.message);
    }
  }

  listen(video, 'loadedmetadata', () => {
    if (!playingSource() || !video.readyState) return;
    if (position > 0 && position < video.duration) video.currentTime = position;
    position = 0;
  });
  listen(video, 'play', () => { if (playingSource()) { watch(); reveal(); } });
  listen(video, 'pause', () => { pending.hidden = true; reveal(); });
  listen(video, 'error', () => { if (video.error && video.hasAttribute('src')) mediaError(); });
  listen(frame, 'pointermove', reveal);
  listen(frame, 'pointerdown', reveal);
  listen(frame, 'keydown', event => {
    if (event.code === 'Space' && event.target.closest('button, a, video')) event.stopPropagation();
  });
  listen(button('buffer'), 'click', () => void buffer(false));
  listen(button('cancel'), 'click', () => interrupt('Загрузка отменена'));
  listen(button('retry'), 'click', () => void buffer(false));
  listen(button('direct'), 'click', () => { stopMedia(); playSource(null, true); });
  target.replaceWith(frame);

  // Cards and queues replace their contents, while the events dialog is hidden.
  // Observe only the ancestor chain, never every mutation in the catalog.
  function dispose() {
    if (lifetime.signal.aborted) return;
    lifetime.abort();
    observer.disconnect();
    stopMedia();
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
  playSource(null, true);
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
  mount(dialog.querySelector('div'), link.href, kind);
}

window.AbobaPlayer = { mount, isNaedist };
document.addEventListener('click', openThumbnail);
