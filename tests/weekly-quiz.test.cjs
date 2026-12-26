const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('Monday MSK and mid-season changeover', async () => {
  const { weekInfo } = await import('../weekly-quiz.js');
  const at = date => weekInfo(Date.parse(date));
  assert.equal(at('2026-11-15T20:59Z').season, 'summer');
  assert.equal(at('2026-11-15T21:00Z').season, 'fall');
  assert.equal(at('2027-02-14T20:59Z').year, 2026);
  assert.equal(at('2027-02-14T21:00Z').season, 'winter');
  assert.equal(at('2027-05-17').season, 'spring');
  assert.equal(at('2027-08-16').season, 'summer');
});

test('Weekly OP and ED sets are repeatable with 12 priority slots and different songs', async () => {
  const { weekInfo, lineup, difficulty } = await import('../weekly-quiz.js');
  const rows = require('../catalog.snapshot.json').rows;
  const byId = new Map(rows.map(row => [row.id, row]));
  const week = weekInfo(Date.parse('2026-12-26'));
  const level = row => difficulty(row, 0, 0, new Map());
  for (const type of ['OP', 'ED']) {
    const ids = lineup(rows, type, week, level);
    assert.deepEqual(ids, lineup([...rows].reverse(), type, week, level));
    assert.equal(ids.length, 90);
    const set = ids.slice(0, 30).map(id => byId.get(id));
    assert.equal(new Set(set.map(row => row.sameSongGroupId || row.id)).size, 30);
    assert.ok(set.every(row => row.type === type && row.link));
    assert.equal(set.filter(row => row.year === 2026 && row.season === 'fall').length, 12);
    assert.notDeepEqual(ids, lineup(rows, type, weekInfo(Date.parse('2026-12-29')), level));
  }
});

test('Difficulty responds to first results while the current week stays frozen', async () => {
  const { difficulty, statistics } = await import('../weekly-quiz.js');
  const ids = Array.from({length: 30}, (_, i) => String(i));
  const profiles = Array.from({length: 20}, () => ({
    weeklyQuiz: { '2026-12-21-OP': { ids, hits: '10'.repeat(15) } }
  }));
  assert.equal(statistics(profiles, '2026-12-21').size, 0);
  const totals = statistics(profiles, '2026-12-28');
  assert.equal(difficulty({id:'0'}, 0, 0, totals), 1);
  assert.equal(difficulty({id:'1'}, 1, 0, totals), 5);
});

test('Repeat delivery cannot count a rating twice', async () => {
  const documents = new Map([['openings/t', {ratingSum:6, ratingCount:1}]]);
  const db = {
    doc: name => name, collection: name => ({doc:id => name + '/' + id}),
    runTransaction: callback => callback({
      get: async key => ({exists:documents.has(key), data:()=>documents.get(key)}),
      create: (key, data) => documents.set(key, data),
      set: (key, patch) => documents.set(key, {...documents.get(key), ...patch})
    })
  };
  const ctx = { exports:{}, require: () => ({
    initializeApp(){}, getFirestore:()=>db, FieldValue:{serverTimestamp:()=>1},
    onDocumentWritten: (_, handler) => handler
  }) };
  vm.runInNewContext(fs.readFileSync('functions/index.js','utf8'), ctx);
  const event = {id:'event-one', data:{after:{exists:true,data:()=>({openingId:'t',score:10})}}};
  await ctx.exports.updateRatingAggregates(event);
  await ctx.exports.updateRatingAggregates(event);
  assert.equal(documents.get('openings/t').ratingCount, 2);
  assert.equal(documents.get('openings/t').ratingAverage, 8);
});

test('Deleted tracks disappear from a cached snapshot', async () => {
  const window = { setTimeout, clearTimeout, OPED_DB:{listCatalogUpdates:async()=>[{id:'old',removed:true}]} };
  const ctx = {window, console, setTimeout, clearTimeout, AbortController,
    fetch: async () => ({ok:true,json:async()=>({generatedAt:1,rows:[{id:'old'},{id:'keep'}]})})};
  vm.runInNewContext(fs.readFileSync('catalog-store.js','utf8'), ctx);
  const {rows} = await window.OC_CATALOG_STORE.read();
  assert.deepEqual(Array.from(rows, row => row.id), ['keep']);
});
