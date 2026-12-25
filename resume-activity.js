export const resumableGames = Object.freeze({
  bestworst: 'Угадай лучшее / худшее',
  codenames: 'Кодовые имена',
  whoami: 'Кто я?',
  blindtier: 'Слепой тир-лист'
});

const roomModes = ['bestworst', 'codenames', 'whoami'];
const storageKey = uid => 'op-ed-resume-game-v1:' + uid;

export function isResumableRoom(room, uid) {
  return Boolean(uid && ['picking', 'playing'].includes(room?.status)
    && (room.hostUid === uid || room.memberUids?.includes(uid)));
}

export function readGameActivity(uid) {
  if (!uid) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(uid)) || 'null');
    if (!saved || !Number.isFinite(saved.savedAt)) return null;
    if (saved.mode === 'blindtier' || (roomModes.includes(saved.mode) && /^[\w-]{1,100}$/.test(saved.room))) return saved;
  } catch (_) {}
  return null;
}

export function saveGameActivity(uid, mode, room = '', touch = false) {
  if (!uid) return;
  const previous = readGameActivity(uid);
  if (!touch && previous?.mode === mode && previous.room === room) return;
  try {
    localStorage.setItem(storageKey(uid), JSON.stringify({ mode, room, savedAt: Date.now() }));
  } catch (_) {}
}

export function clearGameActivity(uid, mode, room = '') {
  const saved = readGameActivity(uid);
  if (saved?.mode !== mode || saved.room !== room) return;
  try { localStorage.removeItem(storageKey(uid)); } catch (_) {}
}
