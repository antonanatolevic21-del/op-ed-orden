const paths = {
  play: 'M6 4v16l13-8Z',
  pause: 'M8 5v14M16 5v14',
  replay: 'M3 4v6h6M3.3 10a9 9 0 1 1 1.8 7',
  volume: 'M3 9h4l5-4v14l-5-4H3ZM16 9a5 5 0 0 1 0 6M19 5a10 10 0 0 1 0 14',
  mute: 'M3 9h4l5-4v14l-5-4H3ZM16 9l6 6m0-6-6 6',
  expand: 'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
  shrink: 'M4 10h6V4m4 0v6h6m0 4h-6v6m-4 0v-6H4',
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
export function setupControls(frame, video, listen, signal, notify) {
  const bar = frame.querySelector('.abp-bar');
  bar.innerHTML = `
    <input class="abp-seek" type="range" min="0" max="0" step="0.1" value="0" aria-label="Позиция видео" disabled>
    <div class="abp-row">
      ${action('play', 'Воспроизвести (K)')}
      ${action('volume', 'Выключить звук (M)')}
      <input class="abp-volume-range" type="range" min="0" max="1" value="1" step="0.01" aria-label="Громкость">
      <span class="abp-time">0:00 / –:––</span>
      <span class="abp-rate"><span>1×</span>
        <select aria-label="Скорость воспроизведения" title="Скорость воспроизведения">
          ${[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map(n => '<option value="' + n + '"' + (n === 1 ? ' selected' : '') + '>' + String(n).replace('.', ',') + '×</option>').join('')}
        </select>
      </span>
      ${action('pip', 'Картинка в картинке')}
      ${action('expand', 'На весь экран (F)')}
    </div>`;
  frame.querySelector('[data-abp="buffer"]').insertAdjacentHTML('afterbegin', icon('buffer'));
  frame.querySelector('.abp-tools a').insertAdjacentHTML('beforeend', icon('link'));
  const $ = selector => bar.querySelector(selector);
  const play = $('[data-abp="play"]'), mute = $('[data-abp="volume"]');
  const pip = $('[data-abp="pip"]'), expand = $('[data-abp="expand"]');
  const seek = $('.abp-seek'), volume = $('.abp-volume-range'), clock = $('.abp-time');
  const speed = $('select'), rate = $('.abp-rate span');
  let hideTimer, scrubbing = false, tapped = false;
  const duration = () => Number.isFinite(video.duration) ? video.duration : 0;
  const pct = n => (clamp(n, 1) * 100).toFixed(2) + '%';

  function reveal() {
    clearTimeout(hideTimer);
    frame.classList.remove('abp-idle');
    if (!video.paused && !bar.hidden && !scrubbing) {
      hideTimer = setTimeout(() => frame.classList.add('abp-idle'), 2600);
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
  const full = () => document.fullscreenElement === frame || wide();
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
      else if (document.fullscreenEnabled && frame.requestFullscreen) await frame.requestFullscreen();
      else windowMode(true);
    } catch { if (!full()) windowMode(true); }
  }
  pip.hidden = !(document.pictureInPictureEnabled && video.requestPictureInPicture);
  listen(document, 'fullscreenchange', resize);
  listen(expand, 'click', fullscreen);
  listen(pip, 'click', async () => {
    try {
      if (document.pictureInPictureElement === video) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch { notify('Режим «Картинка в картинке» недоступен'); }
  });
  listen(play, 'click', toggle);
  listen(mute, 'click', toggleMute);
  listen(volume, 'input', () => setVolume(Number(volume.value)));
  listen(speed, 'change', () => { video.defaultPlaybackRate = video.playbackRate = Number(speed.value); });
  listen(video, 'ratechange', () => {
    speed.value = video.playbackRate;
    rate.textContent = String(video.playbackRate).replace('.', ',') + '×';
  });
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
  listen(frame, 'focusin', reveal);
  listen(video, 'click', e => {
    frame.focus({ preventScroll: true });
    if (!tapped && !bar.hidden && e.detail <= 2) toggle();
    tapped = false;
  });
  listen(video, 'dblclick', () => { if (!bar.hidden) void fullscreen(); });
  listen(frame, 'keydown', e => {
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
      ArrowLeft: () => { if (duration()) video.currentTime = clamp(video.currentTime - 5, duration()); },
      ArrowRight: () => { if (duration()) video.currentTime = clamp(video.currentTime + 5, duration()); },
      ArrowUp: () => setVolume(video.volume + 0.05), ArrowDown: () => setVolume(video.volume - 0.05)
    };
    if (!Object.hasOwn(commands, e.code)) return;
    e.preventDefault();
    e.stopPropagation();
    reveal();
    if (!e.repeat || e.code.startsWith('Arrow')) commands[e.code]();
  });
  sound();
  timeline();
  state();
  return { reveal, timeline };
}
