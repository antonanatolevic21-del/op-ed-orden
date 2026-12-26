// Set only together with the exact HTTPS connect-src in index.html and events.html.
// Never accept a mirror URL from user input, query parameters or localStorage.
(() => {
  const origin = 'https://flawlessly-dazzled-crappie.cloudpub.ru';
  if (!origin || new URL(origin).protocol !== 'https:' || new URL(origin).origin !== origin) return;
  let offlineUntil = 0;
  const dirty = new Map();
  async function get(path, ms, valid, signal) {
    if (Date.now() < offlineUntil || signal?.aborted) return null;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel);
    const timer = setTimeout(cancel, ms);
    try {
      const response = await fetch(origin + '/v1/' + path, {
        signal: controller.signal, credentials: 'omit', cache: 'no-store',
        redirect: 'error', referrerPolicy: 'no-referrer'
      });
      if (!response.ok) {
        if (response.status === 404 || response.status === 503) return null;
        throw Error('Mirror unavailable');
      }
      const result = await response.json();
      if (!valid(result)) throw Error('Invalid mirror data');
      return result;
    } catch {
      if (!signal?.aborted) offlineUntil = Date.now() + 60000;
      return null;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  }
  globalThis.AbobaHome = {
    snapshot(path) {
      const name = path.replace(/^\.\//, '');
      if (!['catalog.snapshot.json','catalog-preview.snapshot.json','rating-aggregates.snapshot.json'].includes(name)) return null;
      const full = name === 'catalog.snapshot.json';
      return get(name, full ? 3200 : 850, data =>
        Number.isFinite(data?.generatedAt) && Array.isArray(data.rows) && data.rows.length > 0 &&
        (full || data.version === 1) &&
        (name.startsWith('rating-') ? data.rows.every(r => Array.isArray(r) && r.length === 13 &&
          typeof r[0] === 'string' && r.slice(1).every(Number.isFinite)) :
          data.rows.every(r => typeof r?.id === 'string' && typeof r.title === 'string')));
    },
    invalidate(id) {
      const until = Date.now() + 150000;
      dirty.set(id, until);
      try { localStorage.setItem('oc-home-dirty:' + id, String(until)); } catch {}
    },
    async votes(id, signal) {
      if (!/^[\w-]{1,128}$/.test(id)) return null;
      let until = dirty.get(id) || 0;
      try {
        const key = 'oc-home-dirty:' + id;
        const stamp = Number(localStorage.getItem(key));
        if (stamp && stamp <= Date.now()) localStorage.removeItem(key);
        until = Math.max(until, stamp);
      } catch {}
      if (Date.now() < until) return null;
      dirty.delete(id);
      const data = await get('votes/' + id, 1200, value =>
        value?.version === 1 && value.openingId === id && Array.isArray(value.rows) &&
        value.rows.every(r => typeof r?.nickname === 'string' && typeof r.nicknameKey === 'string' &&
          r.id === r.nicknameKey + '__' + id &&
          [r.score,r.songScore,r.visualScore].every(v => v == null || Number.isFinite(v))), signal);
      return dirty.has(id) ? null : data?.rows ?? null;
    }
  };
})();
