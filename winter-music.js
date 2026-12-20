(() => {
  const player = document.querySelector('.oc-winter-player');
  if (!player) return;

  const audio = player.querySelector('audio');
  const button = player.querySelector('[data-winter-play]');
  const skipButtons = player.querySelectorAll('[data-winter-step]');
  const volume = player.querySelector('input');
  const status = player.querySelector('[role="status"]');
  const playlistButtons = player.querySelectorAll('[data-winter-playlist]');
  const allTracks = [...player.querySelectorAll('[data-winter-track]')];
  let tracks = [];
  let playlist = 'classic';
  let trackIndex = 0;
  let starting = false;
  const volumeKey = 'aboba-winter-volume';
  const playlistKey = 'aboba-winter-playlist';
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  let context;
  let gain;

  try {
    const saved = localStorage.getItem(volumeKey);
    if (localStorage.getItem(playlistKey) === 'anime') playlist = 'anime';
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

  function loadPlaylist(category) {
    playlist = category;
    tracks = allTracks.filter(track => {
      track.removeAttribute('aria-current');
      track.hidden = (track.dataset.winterCategory || 'classic') !== category;
      return !track.hidden;
    });
    playlistButtons.forEach(control => {
      control.setAttribute('aria-pressed', String(control.dataset.winterPlaylist === category));
    });
    trackIndex = 0;
    loadTrack(0);
  }

  function loadTrack(index) {
    tracks[trackIndex].removeAttribute('aria-current');
    trackIndex = index;
    const track = tracks[trackIndex];
    track.setAttribute('aria-current', 'true');
    audio.src = track.dataset.winterTrack;
  }

  async function startMusic() {
    starting = true;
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
      starting = false;
      updateButton();
    }
  }

  function switchTrack(step, keepPlaying = !audio.paused) {
    if (starting) return;
    audio.pause();
    status.textContent = '';
    loadTrack((trackIndex + step + tracks.length) % tracks.length);
    if (keepPlaying) void startMusic();
  }

  button.addEventListener('click', () => {
    if (starting) return;
    if (!audio.paused) audio.pause();
    else void startMusic();
  });
  skipButtons.forEach(control => {
    control.addEventListener('click', () => switchTrack(Number(control.dataset.winterStep)));
  });
  playlistButtons.forEach(control => {
    control.addEventListener('click', () => {
      const category = control.dataset.winterPlaylist;
      if (starting || category === playlist) return;
      const keepPlaying = !audio.paused;
      audio.pause();
      status.textContent = '';
      loadPlaylist(category);
      try { localStorage.setItem(playlistKey, category); } catch {}
      if (keepPlaying) void startMusic();
    });
  });
  audio.addEventListener('ended', () => switchTrack(1, true));
  audio.addEventListener('play', updateButton);
  audio.addEventListener('pause', updateButton);
  audio.addEventListener('error', () => {
    status.textContent = 'Не удалось загрузить музыку.';
    updateButton();
  });

  loadPlaylist(playlist);
  player.hidden = false;
})();
