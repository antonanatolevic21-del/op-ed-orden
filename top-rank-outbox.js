import { awaitWriteConfirmation } from './firestore-local-cache.js?v=1';

const retryable = new Set(['aborted', 'cancelled', 'deadline-exceeded', 'resource-exhausted', 'unavailable', 'unauthenticated']);

export function createTopRankOutbox({ storage, currentUid, submit, online, locks, onBlocked }) {
  const active = new Map();
  let lastEnqueuedAt = 0;
  const prefix = uid => `oc-top-rank-outbox-v1:${uid}:`;
  const read = key => JSON.parse(storage.getItem(key) || 'null');
  const jobs = uid => Object.keys(storage).filter(key => key.startsWith(prefix(uid))).sort()
    .map(key => [key, read(key)]).filter(([, job]) => job && !job.blocked);
  const order = value => ({ OP: value?.OP || [], ED: value?.ED || [] });
  const fingerprint = value => JSON.stringify(order(value));

  function flush(uid) {
    if (!uid || currentUid() !== uid || !online()) return Promise.resolve();
    if (active.has(uid)) return active.get(uid);
    async function drain() {
      while (currentUid() === uid && online()) {
        const next = jobs(uid)[0];
        if (!next) return;
        const [key, job] = next;
        try {
          await submit(job);
          storage.removeItem(key);
        } catch (error) {
          if (currentUid() !== uid || !online() || retryable.has(error?.code)) return;
          job.blocked = String(error?.message || 'Не удалось отправить топ-100.');
          storage.setItem(key, JSON.stringify(job));
          onBlocked?.(job);
        }
      }
    }
    const pending = (locks ? locks.request(prefix(uid), drain) : drain())
      .finally(() => active.delete(uid));
    active.set(uid, pending);
    return pending;
  }

  async function save(uid, nickname, ranks) {
    if (!uid || currentUid() !== uid) throw new Error('Войди в свой аккаунт, чтобы сохранить топ-100.');
    lastEnqueuedAt = Math.max(Date.now(), lastEnqueuedAt + 1);
    const id = `${String(lastEnqueuedAt).padStart(13, '0')}-${crypto.randomUUID()}`;
    const key = prefix(uid) + id;
    const baseOrder = ranks?.expectedOrder;
    if (baseOrder && !ranks.metadataOnly) {
      const previous = jobs(uid).findLast(([, job]) => job.nickname === nickname && !job.ranks?.metadataOnly)?.[1];
      if (previous?.baseOrder && fingerprint(baseOrder) === fingerprint(previous.baseOrder)) {
        ranks = { ...ranks, expectedOrder: order(previous.ranks) };
      }
    }
    storage.setItem(key, JSON.stringify({ id, uid, nickname, ranks, baseOrder }));
    return awaitWriteConfirmation(flush(uid).then(() => {
      const job = read(key);
      if (job?.blocked) throw new Error(job.blocked);
      return { pending: Boolean(job) };
    })).then(result => result.pending ? { pending: true } : result.value);
  }

  return { save, flush };
}
