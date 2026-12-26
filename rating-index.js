// The few views comparing users need a matrix of public scores. The Firestore
// cache has the same read permissions as the source. Never copy raw document
// IDs, owner UIDs, personal marks, comments or other profile fields into it.
const day = 86400000;
const overlap = 120000;
const finite = value => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);

function project(data) {
  const openingId = String(data.openingId || '');
  const nickname = String(data.nickname || data.nicknameKey || '');
  const nicknameKey = String(data.nicknameKey || nickname.trim().toLowerCase().replace(/[^a-zа-яё0-9_-]+/gi, '_').slice(0, 60));
  if (!openingId || !nicknameKey) return null;
  const [score, songScore, visualScore] = [data.score, data.songScore, data.visualScore].map(finite);
  return { id: nicknameKey + '__' + openingId, openingId, nickname, nicknameKey, score, songScore, visualScore };
}

function hasScore(row) {
  return row.score != null || row.songScore != null || row.visualScore != null;
}

export function packScores(rows, since, fullAt, builtAt = Date.now()) {
  const people = [], votes = [], byName = new Map();
  for (const row of rows) {
    const data = project(row);
    if (!data || !hasScore(data)) continue;
    const { openingId, nickname, nicknameKey, score, songScore, visualScore } = data;
    const pair = [nickname, nicknameKey];
    const key = JSON.stringify(pair);
    if (!byName.has(key)) { byName.set(key, people.length); people.push(pair); }
    votes.push([openingId, byName.get(key), score, songScore, visualScore]);
  }
  return { version: 1, since, fullAt, builtAt, payload: JSON.stringify([people, votes]) };
}

export function unpackScores(source) {
  if (source?.version !== 1 || !(source.since > 0) || !(source.fullAt > 0)) return null;
  try {
    const [people, votes] = JSON.parse(source.payload);
    return new Map(votes.map(([openingId, index, score, songScore, visualScore]) => {
      const [nickname, nicknameKey] = people[index];
      const id = nicknameKey + '__' + openingId;
      return [id, { id, openingId, nickname, nicknameKey, score, songScore, visualScore }];
    }));
  } catch { return null; }
}

let memory;
export function watchPublicScores(api, receive, fail) {
  const { db, doc, getDocFromServer, collection, query, where, Timestamp, onSnapshot, setDoc, isAdmin, store } = api;
  let active = true;
  let stop = () => {};
  const reference = doc(db, 'meta', 'publicScoresV1');
  async function start() {
    const started = Date.now();
    const local = memory || await store?.publicScores?.().catch(() => null);
    if (!active) return;
    let shared;
    try {
      shared = (await getDocFromServer(reference)).data();
    } catch (error) {
      // Do not retry a quota error with a much larger query.
      const offline = unpackScores(local);
      if (active && offline) receive([...offline.values()]);
      else if (active) fail(error);
      return;
    }
    if (!active) return;
    // Never publish a browser's local data. An admin always starts with server data.
    const publisher = isAdmin();
    const useLocal = !publisher && !(shared?.invalidatedAt?.toMillis?.() > (local?.fullAt || 0))
      && local?.since > (shared?.since || 0)
      && local.fullAt >= (shared?.fullAt || 0) && local.since <= started + overlap;
    const newest = useLocal ? local : shared;
    const baseline = unpackScores(newest);
    const rebuild = !baseline || (publisher && started - newest.fullAt > 30 * day);
    const source = collection(db, 'ratings');
    const target = rebuild ? source : query(source, where('updatedAt', '>=', Timestamp.fromMillis(newest.since - overlap)));
    const fullAt = rebuild ? started : newest.fullAt;
    let remote = false;
    let written = false;
    if (baseline) receive([...baseline.values()]);
    stop = onSnapshot(target, { includeMetadataChanges: true }, snapshot => {
      if (!active || snapshot.metadata.fromCache) return;
      if (remote && !snapshot.docChanges().length && snapshot.metadata.hasPendingWrites) return;
      remote = true;
      // A cleared vote still has updatedAt, but no public scores. Applying the
      // complete delta also reconciles changes made while this tab stays open.
      const map = new Map(rebuild ? [] : baseline);
      let since = rebuild ? 0 : newest.since;
      for (const item of snapshot.docs) {
        const data = item.data();
        const stamp = data.updatedAt?.toMillis?.();
        if (stamp > since && stamp <= started) since = stamp;
        const row = project(data);
        if (!row) continue;
        if (hasScore(row)) map.set(row.id, row); else map.delete(row.id);
      }
      const rows = [...map.values()];
      receive(rows);
      if (!active || snapshot.metadata.hasPendingWrites) return;
      // Prefer a timestamp actually seen on the server to the device clock.
      const packed = packScores(rows, since || started, fullAt, started);
      memory = packed;
      void store?.publicScores?.(packed).catch(() => {});
      if (!written && publisher && isAdmin() && (rebuild || started - shared.builtAt > 6 * 3600000)
          && new TextEncoder().encode(packed.payload).length < 950000) {
        written = true;
        void setDoc(reference, packed).catch(error => console.warn('Shared score cache unavailable', error));
      }
    }, error => {
      if (active && !remote && !baseline) fail(error);
      else console.warn('Public scores are offline', error);
    });
  }
  void start().catch(error => { if (active) fail(error); });
  return () => { active = false; stop(); };
}
