const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('events-app.js','utf8');
const section = (start,end) => source.slice(source.indexOf(start), source.indexOf(end,source.indexOf(start)));
const context = { escapeHtml: text => text.replaceAll('&','&amp;'), compareNatural: (a,b) => a.localeCompare(b) };

test.before(async () => {
  context.GAME_ENTITY_GROUPS = (await import('../event-exclusion-ui.js')).GAME_ENTITY_GROUPS;
  vm.runInNewContext(section('    function normalizeGameExclusions(', '    const SCORE_WORDS') +
    section('    const gameNameCache', '    function guessUserOptions') +
    section('    function gameExcludedEntityOptions(', '    function bindGameExclusionSelect'),context);
});

test('all three game pickers start with only the saved exclusions in the DOM', () => {
  assert.equal(context.gameExcludedEntityOptions(), '');
  const selected = ['performer::A&B','performer::A&B','studio::Example'];
  const markup = context.gameExcludedEntityOptions(selected);
  assert.equal(markup.match(/<option /g).length,2);
  assert.match(markup,/performer::A&amp;B/);
  for(const id of ['guess','bw','blind']) {
    assert.ok(source.includes('id="ev-' + id + '-excluded" class="ev-exclusion-native" multiple hidden'));
    assert.ok(source.includes("bindGameExclusionSelect('#ev-" + id + "-excluded'"));
  }
});

test('the first search reads one category only and reuses it across renders', () => {
  let reads = 0;
  context.openings = [{get performers(){reads++;return ['A','a','B'];},get directors(){assert.fail();}}];
  assert.deepEqual([...context.guessUniqueValues('performers')],['A','B']);
  context.guessUniqueValues('performers');
  assert.equal(reads,1);
});

test('exclusion tokens still distinguish equally named studios, directors, franchises and artists', () => {
  for(const {kind,field} of context.GAME_ENTITY_GROUPS) {
    const row = {[field]:['name']};
    assert(context.openingHasExcludedEntity(row,[kind+'::name']));
    assert(!context.openingHasExcludedEntity(row,['other::name']));
    assert(!context.openingHasExcludedEntity(row,[]));
  }
});
