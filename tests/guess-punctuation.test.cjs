const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('events-app.js', 'utf8');
const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
const code = section('    function getOpeningTitle(', '    function normalizeOpening(row)') +
  section('    function guessFieldsMatch(', '    function guessOpeningMatches(') +
  section('    function guessTitleCatalog()', '    function buildGuessOptions(');
function game(openings) {
  const ctx = { openings, compareNatural: (a,b) => a.localeCompare(b,'ru'),
    guessFilters:{type:'OP',answerTarget:'song',answerMode:'manual'} };
  vm.runInNewContext(code, ctx);
  ctx.search = query => Array.from(ctx.matchingGuessSuggestions(query), item => item.value);
  return ctx;
}
test('manual suggestions cross punctuation without losing original titles or aliases', () => {
  const op = {type:'OP',title:'Код: Крушитель',alternativeTitles:['Code:Breaker']};
  const ctx = game([op,{type:'OP',title:'Альдноа.Зеро'}, {type:'ED',title:'Альдноа.Зеро 2'}]);
  for (const q of ['код кру','Код:Крушитель','код.крушитель','code breaker','CODEBREAKER']) {
    assert.equal(ctx.search(q)[0],op.title);
  }
  assert.equal(ctx.search('альдноа зеро')[0],'Альдноа.Зеро');
  assert(ctx.evaluateGuessAnswer(op,'код крушитель').correct);
  assert(!ctx.evaluateGuessAnswer(op,'код').correct);
  assert(!ctx.evaluateGuessAnswer(op,'...').correct);
  assert(ctx.guessFieldsMatch([op.title],'код кру'));
  ctx.guessFilters.type='ED';
  assert.deepEqual(ctx.search('альдноазеро'),['Альдноа.Зеро 2']);
  ctx.openings = [];
  assert.deepEqual(ctx.search('альдноазеро'),[]);
});
test('distinct punctuation-only seasons retain exact scoring and their own suggestions',()=>{
  const rows = ['Кэйон!','Кэйон!!'].map(title=>({title,type:'OP'}));
  const ctx = game(rows);
  assert.equal(ctx.search('кэйон').length,2);
  assert.equal(ctx.search('кэйон!!')[0],rows[1].title);
  assert(!ctx.evaluateGuessAnswer(rows[0],rows[1].title).correct);
  assert(!ctx.evaluateGuessAnswer(rows[1],'Кэйон').correct);
  assert(ctx.evaluateGuessAnswer(rows[0],rows[0].title).exact);
  ctx.guessFilters.answerMode='four';
  assert(!ctx.evaluateGuessAnswer(rows[1],rows[0].title).correct);
});
test('franchises, mixed type labels, Unicode and literal symbol searches',()=>{
  const row = {title:'Re:Zero',type:'OP',franchises:['Сёстры — Минами']};
  const ctx = game([row]);
  ctx.guessFilters.type='';
  assert.deepEqual(ctx.search('re zero op'),['Re:Zero OP']);
  assert.deepEqual(ctx.search(':'),['Re:Zero OP']);
  assert.deepEqual(ctx.search('...'),[]);
  assert.deepEqual(ctx.search('   '),[]);
  ctx.guessFilters.answerTarget='franchise';
  assert.deepEqual(ctx.search('сестры минами'),['Сёстры — Минами']);
  assert(ctx.evaluateGuessAnswer(row,'сестры минами').correct);
  ctx.guessFilters.answerMode='four';
  assert(!ctx.evaluateGuessAnswer(row,'сестры минами').correct);
});
