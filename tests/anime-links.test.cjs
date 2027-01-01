const test = require('node:test');
const assert = require('node:assert/strict');

test('Direct links only, with an independent Shikimori ID', async () => {
  const { animeLinks } = await import('../anime-links.js?v=2');
  assert.equal(animeLinks({ title: 'Unknown' }), '');
  assert.equal(animeLinks({ animeRefs: ['bad', -1, 0, null] }), '');
  const pair = animeLinks({ animeRefs: [19429, 19429, 0, 0] });
  assert.match(pair, /myanimelist.net\/anime\/19429"/);
  assert.match(pair, /anilist.co\/anime\/19429"/);
  assert.doesNotMatch(pair, /shikimori|search|\?/);
});

test('English and romaji work independently of Russian titles, ambiguous matches require year', async () => {
  const { exact } = await import('../anime-match.js');
  const rows = require('../anime-names.json');
  for (const name of ['Botan Kamiina Fully Blossoms When Drunk', 'Kamiina Botan, Yoeru Sugata wa Yuri no Hana']) {
    assert.deepEqual(exact(rows, name, 2026)[0], [61186, 187869, 0, 61186]);
  }
  const doubles = [[[1], [1994], ['Test']], [[2], [2026], ['Test']]];
  assert.equal(exact(doubles, 'Test', 0), null);
  assert.equal(exact(doubles, 'Test', 1995), null);
  assert.deepEqual(exact(doubles, 'Test', 2026)[0], [2]);
});

test('Chosen difficulty starts at the selected level, then adapts to guesses', async () => {
  const { difficulty } = await import('../weekly-quiz.js');
  const track = { id: 'x', quizDifficulty: 5 };
  assert.equal(difficulty(track, 1, 0, new Map()), 5);
  assert.equal(difficulty(track, 1, 0, new Map([['x', { count: 30, hits: 30 }]])), 1);
  assert.equal(difficulty({ quizDifficulty: 0, animeRefs: [1, 1, 60, 1] }, 0, 0, new Map()), 1);
});

test('PopoloCrois uses the verified 2003 IDs', async () => {
  const { animeLinks } = await import('../anime-links.js?v=3');
  const ids = require('../anime-ids.json').yWh0u43vUAD8y5WWOETw;
  assert.equal(animeLinks({animeRefs:ids}).match(/592"/g).length, 3);
});

test('repair fills only missing fields with compatible identifiers', async () => {
  const { mergeRefs } = await import('../anime-match.js');
  assert.deepEqual(mergeRefs([1,0,45,1],[1,2,0,1]),[1,2,45,1]);
  assert.equal(mergeRefs([1,0,0,0],[2,3,0,2]),null);
  assert.equal(mergeRefs([1,0,0,0],[0,2,0,0]),null);
  assert.equal(mergeRefs([1,2,0,1],[1,2,0,1]),null);
});

test('retry after a failed lookup, respect opt-out, year and existing links', async t => {
  const { repairTrack } = await import('../anime-match.js?test-retry');
  let online = false;
  t.mock.method(global,'fetch',async url => ({ok:true,json:async () =>
    url.startsWith('./') || !online ? [] : url.includes('shikimori') ?
    [{id:592,russian:'Пополокруа',name:'PopoloCrois',aired_on:'2003-10-05'}] :
    {data:{Page:{media:[{id:592,idMal:592,seasonYear:2003,title:{romaji:'PopoloCrois'},synonyms:[]}]}}}
  }));
  const entry = {title:'Пополокруа',year:2003};
  let writes = 0;
  const save = async () => ++writes;
  await repairTrack(entry,save);
  online = true;
  await repairTrack({...entry,year:1998},save);
  await repairTrack({...entry,skipAnimeMatch:true},save);
  assert.equal(writes,0);
  await repairTrack(entry,save);
  await repairTrack(entry,save);
  assert.equal(writes,1);
  assert.deepEqual(entry.animeRefs,[592,592,0,592]);
});
