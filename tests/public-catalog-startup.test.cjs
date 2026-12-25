const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('index-app.js', 'utf8');
const read = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
const section = read('    let catalogPreviewRows = [];', '    function renderCatalogPreview()');
const tick = () => new Promise(resolve => setImmediate(resolve));

(async () => {
  let publish, reject, used = 0, rendered = 0;
  const published = new Promise((resolve, fail) => { publish = resolve; reject = fail; });
  const ctx = vm.createContext({
    activeTab: 'chart', entries: [], firebaseOpenings: [], openingsScopeKey: '',
    remoteDataState: { openings: { started: false } },
    window: { OC_CATALOG_STORE: {
      readPreview: async () => null,
      readCached: async () => null,
      readPublished: () => published
    }},
    listContainer: null,
    rebuildEntriesFromFirebase() { used += 1; },
    render() { rendered += 1; }
  });
  vm.runInContext(section, ctx);
  ctx.startPublicCatalog();
  publish({ rows: [{ id: 'public' }] });
  await tick();
  assert.equal(ctx.openingsScopeKey, 'all');
  assert.equal(ctx.firebaseOpenings[0].id, 'public');
  assert.equal(used, 1, 'published catalog opens without an auth module');

  const pendingFailure = new Promise((_, fail) => { reject = fail; });
  ctx.window.OC_CATALOG_STORE.readPublished = () => pendingFailure;
  ctx.startPublicCatalog();
  reject(new Error('timeout'));
  await tick();
  assert.equal(rendered, 1);
  assert.equal(vm.runInContext('publicCatalogFailed', ctx), true);

  const chart = read('    function render() {', '      const pager = paginationHtml(\'chart\'');
  const voted = { id: 'a', title: 'Test', scores: { Viewer: 9 } };
  const topPager = { innerHTML: '' };
  const renderedCards = [];
  const renderCtx = vm.createContext({
    populateProfileUsers() {}, updateAccountDashboard() {},
    activeTab: 'chart', entries: [voted], openingsScopeKey: 'all', chartPage: 1,
    editingId: '', PAGE_SIZE: 50, filters: {}, sortMode: 'added_desc', myName: 'Viewer',
    resultCountEl: { textContent: '' }, $: () => topPager,
    applyFilters: rows => rows, applySort: rows => rows, clampPage: value => value,
    pageSlice: rows => ({ start: 0, items: rows }), avg: () => 9, visibleAverageMarkup: () => '9',
    avatarFor: () => '🐱', escapeHtml: String, formatScore: String, renderFilterStat() {},
    scoreFor: () => 9, personalScoreFor: () => null, isPersonalScale: () => false,
    ratingCount: () => 1, MIN_PUBLIC_VOTES: 3, ratingMin: () => 1, ratingMax: () => 10,
    scaleStep: () => 1, formatInputScore: String, isCatalogAdmin: () => false,
    renderUnifiedEntryCard: (entry, options) => { renderedCards.push(options.votesHtml); return entry.title; }
  });
  vm.runInContext('let catalogPreviewRows;\n' + chart + '\n}', renderCtx);
  renderCtx.render();
  assert.match(renderedCards[0], /🐱 Viewer: 9/);
  console.log('Passed: catalog starts independently of sign-in, failed loads get an error state, and rated homepage cards render normally.');
})().catch(error => { console.error(error); process.exitCode = 1; });
