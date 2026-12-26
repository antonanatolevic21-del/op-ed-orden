(() => {
  if (window.OC_CATALOG_STORE) return;

  const DATABASE_NAME = 'op-ed-runtime-cache';
  const DATABASE_VERSION = 1;
  const STORE_NAME = 'snapshots';
  const CATALOG_KEY = 'openings-v1';
  const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
  let memoryRows = null;
  let memorySince = 0;
  let readPromise = null;
  let databasePromise = null;
  let storedPromise = null;
  let previewPromise = null;
  let publishedSnapshot = null;
  let publishedPromise = null;
  const publishedListeners = new Set();

  function openDatabase() {
    if (!('indexedDB' in window)) return Promise.resolve(null);
    if (databasePromise) return databasePromise;
    databasePromise = new Promise(resolve => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      const timeout = setTimeout(() => resolve(null), 3000);
      const finish = database => {
        clearTimeout(timeout);
        resolve(database);
      };
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) database.createObjectStore(STORE_NAME);
      };
      request.onsuccess = () => finish(request.result);
      request.onerror = () => finish(null);
      request.onblocked = () => finish(null);
    }).catch(() => null);
    return databasePromise;
  }

  async function read({ refresh = false } = {}) {
    if (readPromise) return readPromise;
    if (memoryRows && !refresh) return { rows: memoryRows, stale: false, since: memorySince };
    readPromise = readSnapshot(refresh);
    try { return await readPromise; }
    finally { readPromise = null; publishedSnapshot = null; }
  }

  async function fetchSnapshot(path, timeoutMs) {
    if (globalThis.AbobaHome) {
      const mirror = await globalThis.AbobaHome.snapshot(path);
      if (mirror) return mirror;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(path, { cache: 'no-cache', signal: controller.signal });
      if (!response.ok) throw new Error(`Snapshot HTTP ${response.status}`);
      return await response.json();
    } finally {
      clearTimeout(timeout);
    }
  }

  async function loadSharedAverages() {
    try { return await fetchSnapshot('./rating-aggregates.snapshot.json', 9000); }
    catch (_) { return null; }
  }

  function mergeSharedAverages(rows, snapshot) {
    try {
      if (!snapshot) return rows;
      if (snapshot.version !== 1 || !Number.isFinite(snapshot.generatedAt) || !Array.isArray(snapshot.rows)) return rows;
      if (!snapshot.rows.every(row => Array.isArray(row) && row.length === 13 && typeof row[0] === 'string'
        && row.slice(1).every(value => Number.isFinite(value) && value >= 0))) return rows;
      const byId = new Map(snapshot.rows.map(row => [row[0], row.slice(1)]));
      return rows.map(row => {
        if (Number(row.ratingAggregateUpdatedAt || 0) > snapshot.generatedAt) return row;
        const values = byId.get(String(row.id)) || Array(12).fill(0);
        const next = { ...row, ratingAggregateVersion: 1, ratingAggregateUpdatedAt: snapshot.generatedAt };
        ['', 'song', 'visual'].forEach((prefix, index) => {
          const key = suffix => prefix ? prefix + suffix : suffix[0].toLowerCase() + suffix.slice(1);
          const [count, sum, adminCount, adminSum] = values.slice(index * 4, index * 4 + 4);
          next[key('RatingCount')] = count;
          next[key('RatingSum')] = sum;
          next[key('RatingAverage')] = count ? sum / count : null;
          next[key('AdminRatingCount')] = adminCount;
          next[key('AdminRatingSum')] = adminSum;
          next[key('AdminRatingAverage')] = adminCount ? adminSum / adminCount : null;
        });
        return next;
      });
    } catch (_) { return rows; }
  }

  async function mergeCatalogUpdates(rows, since) {
    const listUpdates = window.OPED_DB?.listCatalogUpdates || window.OC_CATALOG_UPDATES;
    if (window.OC_CATALOG_ADMIN_WORKSPACE || !listUpdates || !(since > 0)) return rows;
    let timeout;
    try {
      const changes = await Promise.race([
        listUpdates(since),
        new Promise(resolve => { timeout = window.setTimeout(() => resolve([]), 12000); })
      ]);
      if (!changes.length) return rows;
      const byId = new Map(rows.map(row => [String(row.id), row]));
      for (const change of changes) {
        const id = String(change.id);
        if (change.removed) byId.delete(id);
        else byId.set(id, { ...byId.get(id), ...change });
      }
      return [...byId.values()];
    } catch (error) {
      console.warn('Catalog updates unavailable; using published snapshot', error);
      return rows;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  async function readCached() {
    if (memoryRows) return { rows: memoryRows, stale: false, since: memorySince };
    if (!storedPromise) {
      storedPromise = openDatabase().then(database => database ? new Promise(resolve => {
        const transaction = database.transaction(STORE_NAME, 'readonly');
        const request = transaction.objectStore(STORE_NAME).get(CATALOG_KEY);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => resolve(null);
        transaction.onabort = () => resolve(null);
      }) : null).catch(() => null).finally(() => { storedPromise = null; });
    }
    const stored = await storedPromise;
    if (!stored?.rows?.length || !Array.isArray(stored.rows)) return null;
    const savedAt = Number(stored.savedAt || 0);
    return { rows: stored.rows, stale: Date.now() - savedAt > MAX_AGE_MS, savedAt, since: Number(stored.since || 0) };
  }

  function readPreview() {
    if (!previewPromise) {
      previewPromise = fetchSnapshot('./catalog-preview.snapshot.json', 12000).then(preview => {
        if (preview.version !== 1 || !Array.isArray(preview.rows) || !preview.rows.length) return null;
        return preview.rows;
      }).catch(() => null);
    }
    return previewPromise;
  }

  // Full catalog readers still get one completed, reconciled snapshot.
  // The chart can paint a cache or the published base while reconciliation runs.
  function readProgressively(callback) {
    let active = true;
    let shown = null;
    const deliver = snapshot => {
      if (!active || !snapshot?.rows?.length || shown?.rows === snapshot.rows) return;
      shown = snapshot;
      callback(snapshot);
    };
    const published = snapshot => { if (!shown) deliver(snapshot); };
    publishedListeners.add(published);
    if (memoryRows) deliver({ rows: memoryRows, stale: false, since: memorySince });
    else if (publishedSnapshot) published(publishedSnapshot);
    else void readCached().then(snapshot => { if (!shown) deliver(snapshot); });
    const done = read().then(snapshot => { deliver(snapshot); return snapshot; })
      .finally(() => publishedListeners.delete(published));
    return {
      done,
      stop() { active = false; publishedListeners.delete(published); }
    };
  }

  function readPublished({ refresh = false } = {}) {
    if (!publishedPromise || refresh) {
      const pending = fetchSnapshot('./catalog.snapshot.json', 30000).then(snapshot => {
        const rows = Array.isArray(snapshot) ? snapshot : snapshot.rows;
        if (!Array.isArray(rows) || !rows.length) throw new Error('Empty catalog snapshot');
        const savedAt = Number(snapshot.generatedAt || 0);
        return { rows, stale: false, static: true, savedAt, since: Number(snapshot.catalogReadStartedAt || savedAt) };
      }).catch(error => {
        if (publishedPromise === pending) publishedPromise = null;
        throw error;
      });
      publishedPromise = pending;
    }
    return publishedPromise;
  }

  async function readSnapshot(refresh) {
    try {
      const snapshot = await readPublished({ refresh });
      const { rows, savedAt, since } = snapshot;
      publishedSnapshot = snapshot;
      publishedListeners.forEach(listener => listener(publishedSnapshot));
      const [updated, shared] = await Promise.all([
        mergeCatalogUpdates(rows, since),
        loadSharedAverages()
      ]);
      memorySince = since;
      memoryRows = mergeSharedAverages(updated, shared);
      void write(memoryRows);
      return { rows: memoryRows, stale: false, static: true, savedAt, since };
    } catch (_) { /* Keep the last complete catalog available offline. */ }
    if (memoryRows) return { rows: memoryRows, stale: true, since: memorySince };
    const stored = await readCached();
    if (stored) { memoryRows = stored.rows; memorySince = stored.since; }
    return stored;
  }

  async function write(rows) {
    if (!Array.isArray(rows) || !rows.length) return false;
    memoryRows = rows;
    const database = await openDatabase();
    if (!database) return false;
    return new Promise(resolve => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).put({ rows, since: memorySince, savedAt: Date.now() }, CATALOG_KEY);
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => resolve(false);
      transaction.onabort = () => resolve(false);
    });
  }

  function peek() {
    return memoryRows;
  }

  async function clear() {
    memoryRows = null;
    memorySince = 0;
    const database = await openDatabase();
    if (!database) return false;
    return new Promise(resolve => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).delete(CATALOG_KEY);
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => resolve(false);
      transaction.onabort = () => resolve(false);
    });
  }

  // Versioned public-score data lives in a separate record, never in the published files.
  async function publicScores(value) {
    const database = await openDatabase();
    if (!database) return null;
    return new Promise((resolve, reject) => {
      const tx = database.transaction(STORE_NAME, value ? 'readwrite' : 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const request = value ? store.put(value, 'public-scores-v1') : store.get('public-scores-v1');
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }

  window.OC_CATALOG_STORE = { publicScores, read, readPublished, readPreview, readCached, readProgressively, write, peek, clear };
})();

