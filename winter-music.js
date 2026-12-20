(() => {
  const player = document.querySelector('.oc-winter-player');
  if (!player) return;

  const audio = player.querySelector('audio');
  const button = player.querySelector('button');
  const volume = player.querySelector('input');
  const status = player.querySelector('[role="status"]');
  const tracks = [...player.querySelectorAll('[data-winter-track]')];
  let trackIndex = 0;
  const volumeKey = 'aboba-winter-volume';
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  let context;
  let gain;

  try {
    const saved = localStorage.getItem(volumeKey);
    if (saved !== null && Number.isFinite(Number(saved))) volume.value = saved;
  } catch {
    // The player also works when storage is disabled.
  }

  function applyVolume() {
    const level = Number(volume.value) / 100;
    if (gain) gain.gain.setTargetAtTime(level, context.currentTime, .02);
    else audio.volume = level;
  }

  function updateButton() {
    const label = audio.paused ? 'Включить рождественскую музыку' : 'Поставить рождественскую музыку на паузу';
    button.setAttribute('aria-label', label);
    button.title = label;
    button.textContent = audio.paused ? '♫' : 'Ⅱ';
  }

  volume.addEventListener('input', () => {
    applyVolume();
    try { localStorage.setItem(volumeKey, volume.value); } catch {}
  });

  function loadTrack(index) {
    tracks[trackIndex].removeAttribute('aria-current');
    trackIndex = index;
    const track = tracks[trackIndex];
    track.setAttribute('aria-current', 'true');
    audio.src = track.dataset.winterTrack;
  }

  async function startMusic() {
    button.disabled = true;
    status.textContent = '';
    try {
      if (!context && AudioContext) {
        context = new AudioContext();
        gain = context.createGain();
        context.createMediaElementSource(audio).connect(gain).connect(context.destination);
        audio.volume = 1;
      }
      applyVolume();
      const ready = context?.resume();
      await Promise.all([audio.play(), ready]);
    } catch {
      audio.pause();
      status.textContent = 'Не удалось включить музыку. Попробуй ещё раз.';
    } finally {
      button.disabled = false;
      updateButton();
    }
  }

  button.addEventListener('click', () => {
    if (!audio.paused) audio.pause();
    else void startMusic();
  });
  audio.addEventListener('ended', () => {
    loadTrack((trackIndex + 1) % tracks.length);
    void startMusic();
  });
  audio.addEventListener('play', updateButton);
  audio.addEventListener('pause', updateButton);
  audio.addEventListener('error', () => {
    status.textContent = 'Не удалось загрузить музыку.';
    updateButton();
  });

  loadTrack(0);
  player.hidden = false;
})();
