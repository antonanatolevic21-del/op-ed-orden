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
