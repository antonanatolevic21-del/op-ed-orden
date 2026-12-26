const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

test('Firestore uses one persistent cache for all callers of the same app', async () => {
  const { getSiteFirestore, awaitWriteConfirmation } = await import('../firestore-local-cache.js');
  const app = {};
  const database = {};
  let initializations = 0;
  const api = {
    persistentMultipleTabManager: () => 'multiple tabs',
    persistentLocalCache: settings => settings,
    initializeFirestore(actualApp, settings) {
      initializations++;
      assert.equal(actualApp, app);
      assert.equal(settings.localCache.tabManager, 'multiple tabs');
      return database;
    }
  };
  assert.equal(getSiteFirestore(app, api), database);
  assert.equal(getSiteFirestore(app, api), database);
  assert.equal(initializations, 1);
  let confirm;
  const write = new Promise(resolve => { confirm = resolve; });
  assert.deepEqual(await awaitWriteConfirmation(write, 1), { pending: true });
  confirm('sent');
  assert.deepEqual(await awaitWriteConfirmation(write, 1), { pending: false, value: 'sent' });
});

test('a different account cannot replay pending edits and quota errors preserve them', async () => {
  const { createTopRankOutbox } = await import('../top-rank-outbox.js');
  const storage = {};
  Object.defineProperties(storage, {
    getItem: { value: key => storage[key] ?? null },
    setItem: { value: (key, value) => { storage[key] = value; } },
    removeItem: { value: key => { delete storage[key]; } }
  });
  let uid = 'Owner';
  let available = false;
  let quota = true;
  const attemptedOrders = [];
  const blocked = [];
  const order = value => ({ OP: [value], ED: [] });
  let saved = order('before');
  const options = {
    storage,
    currentUid: () => uid,
    online: () => available,
    onBlocked: job => blocked.push(job),
    async submit(job) {
      assert.equal(job.uid, uid);
      attemptedOrders.push(job.ranks.OP[0]);
      if (quota) throw Object.assign(new Error('Quota exceeded'), { code: 'resource-exhausted' });
      if (JSON.stringify(job.ranks.expectedOrder) !== JSON.stringify(saved)) throw new Error('conflicting order');
      saved = { OP: job.ranks.OP, ED: job.ranks.ED };
    }
  };

  const original = createTopRankOutbox(options);
  for (const id of ['first', 'second', 'third']) {
    assert.deepEqual(await original.save(uid, 'Nickname', { ...order(id), expectedOrder: saved }), { pending: true });
  }
  assert.equal(Object.keys(storage).length, 3);
  assert.deepEqual(attemptedOrders, []);

  const reloaded = createTopRankOutbox(options);
  available = true;
  uid = 'SomeoneElse';
  await reloaded.flush(uid);
  await reloaded.flush('Owner');
  assert.deepEqual(attemptedOrders, []);
  uid = 'Owner';
  await reloaded.flush(uid);
  assert.deepEqual(attemptedOrders, ['first']);
  assert.equal(Object.keys(storage).length, 3);

  quota = false;
  await reloaded.flush(uid);
  assert.deepEqual(attemptedOrders, ['first', 'first', 'second', 'third']);
  assert.deepEqual(saved, order('third'));
  assert.equal(Object.keys(storage).length, 0);

  await assert.rejects(reloaded.save(uid, 'Nickname', { ...order('mine'), expectedOrder: order('before') }), /conflicting order/);
  assert.equal(blocked.length, 1);
  assert.equal(Object.keys(storage).length, 1);
  assert.equal(JSON.parse(Object.values(storage)[0]).ranks.OP[0], 'mine');
  await reloaded.flush(uid);
  assert.equal(attemptedOrders.filter(id => id === 'mine').length, 1);
});

test('opening a card fetches vote fields without requesting comments', async () => {
  const script = source('firebase-app.js');
  let request;
  const context = vm.createContext({
    AbortController,
    auth: { currentUser: null },
    appCheckInstance: null,
    firebaseConfig: { projectId: 'test-project' },
    async fetch(url, options) {
      request = { url, ...options };
      return { ok: true, json: async () => [
        { document: { name: 'project/ratings/abc', fields: { score: { integerValue: '8' }, comment: { stringValue: 'test' } } } }
      ] };
    }
  });
  vm.runInContext(script.slice(script.indexOf('    function watchOpeningVotes('), script.indexOf('    function watchRatingsForOpening(')), context);
  const rows = await new Promise((resolve, reject) => context.watchOpeningVotes('track', resolve, reject));
  assert.match(request.url, /documents:runQuery$/);
  const query = JSON.parse(request.body).structuredQuery;
  assert.deepEqual(query.select.fields.map(field => field.fieldPath), ['nickname', 'nicknameKey', 'avatar', 'score', 'songScore', 'visualScore']);
  assert.equal(query.where.fieldFilter.value.stringValue, 'track');
  assert.equal(rows[0].score, '8');
  assert.equal(rows[0].comment, undefined);
});

test('quota fallback keeps only public vote fields, limits retries and isolates tracks', async () => {
  const script = source('firebase-app.js');
  const storage = new Map();
  let requests = 0;
  const context = vm.createContext({
    AbortController, auth: { currentUser: null }, appCheckInstance: null, firebaseConfig: { projectId: 'test' },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    db: {}, collection: () => 'ratings', query: (_, id) => id, where: (_, op, id) => id,
    getDocsFromCache: async id => ({ docs: id === 'other' ? [{
      id: 'local', data: () => ({ nickname: 'Local', score: 6, comment: 'private', personalScore: 4 })
    }] : [] }),
    async fetch() {
      if (++requests > 1) return { ok: false, status: 429 };
      return { ok: true, json: async () => [{ document: { name: 'ratings/user', fields: {
        nickname: { stringValue: 'First' }, score: { integerValue: '8' }
      } } }] };
    }
  });
  vm.runInContext(script.slice(script.indexOf('    function watchOpeningVotes('), script.indexOf('    function watchRatingsForOpening(')), context);
  const load = id => new Promise((resolve, reject) => context.watchOpeningVotes(id, (rows, info) => resolve({ rows, info }), reject));
  assert.equal((await load('first')).info, undefined);
  assert.equal((await load('first')).rows[0].nickname, 'First');
  assert.equal(requests, 1, 'reopening a card within one minute costs no read');
  const key = 'oc-public-votes-v1:first';
  storage.set(key, JSON.stringify({...JSON.parse(storage.get(key)), at:Date.now()-61000}));
  const prior = await load('first');
  assert.equal(prior.info.cached, true);
  assert.equal(prior.rows[0].nickname, 'First');
  const other = await load('other');
  assert.equal(other.rows.length, 1);
  assert.equal(other.rows[0].nickname, 'Local');
  assert.equal(other.rows[0].comment, undefined);
  assert.equal(other.rows[0].personalScore, undefined);
  await assert.rejects(load('unknown'), /429/);
  assert.equal(requests, 2);
});

test('card avatars use local profiles during a quota failure and share the online refresh', async () => {
  const script = source('firebase-app.js');
  const tick = () => new Promise(resolve => setImmediate(resolve));
  let networkReads = 0, backoff = 0, complete;
  const context = vm.createContext({
    db:{}, doc:(_,collection,key)=>key, normalizeNickname:key=>key.toLowerCase(), console,
    localStorage:{getItem:()=>String(backoff)},
    getDocFromCache:async key=>{
      if (key === 'unknown') throw Error('missing');
      return {data:()=>({avatar:'🙂',avatarImage:'cached',authUid:'private',bio:'private'})};
    },
    getDoc:()=>{ networkReads++; return new Promise(resolve=>{complete=resolve;}); }
  });
  vm.runInContext(script.slice(script.indexOf('    const voterProfiles = new Map();'), script.indexOf('    function watchOpeningVotes(')), context);
  const seen = [];
  const receive = result => seen.push(JSON.parse(JSON.stringify(result)));
  context.loadVoterProfiles(['Member','unknown'],receive,{cacheOnly:true});
  await tick();
  assert.deepEqual(seen.at(-1),[{id:'member',avatar:'🙂',avatarImage:'cached'}]);
  backoff = Date.now()+60000;
  context.loadVoterProfiles(['Member'],receive);
  await tick();
  assert.equal(networkReads,0);
  backoff = 0;
  context.loadVoterProfiles(['Member','member'],receive);
  context.loadVoterProfiles(['member'],receive);
  await tick();
  assert.equal(networkReads,1);
  complete({data:()=>({avatarImage:'updated'})});
  await tick();
  assert.equal(seen.at(-1)[0].avatarImage,'updated');
  context.loadVoterProfiles(['Member'],receive,{cacheOnly:true});
  await tick();
  assert.equal(seen.at(-1)[0].avatarImage,'updated');
  assert.equal(networkReads,1);
  const before = seen.length;
  const cancel = context.loadVoterProfiles(['other'],receive);
  cancel(); await tick();
  assert.equal(seen.length,before);
  assert.equal(networkReads,1);
});
