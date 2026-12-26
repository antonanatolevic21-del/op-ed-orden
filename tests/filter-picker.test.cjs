const test = require('node:test');
const assert = require('node:assert/strict');
let suggest;
test.before(async () => { ({ suggest } = await import('../filter-picker.js')); });

test('empty filter never scans the directory or displays suggestions', () => {
  const values = { [Symbol.iterator]() { assert.fail('unexpected scan'); } };
  for (const text of ['', '  ', '\t']) assert.deepEqual(suggest(values, text, []), []);
});

test('filter matches exact names before prefixes and substrings, ignoring case and ё', () => {
  const names = ['Две сестры', 'Сёстры Минами', 'Сёстры', 'Сестринство'];
  assert.deepEqual(suggest(names, ' СЕСТРЫ ', []), ['Сёстры','Сёстры Минами','Две сестры']);
  assert.deepEqual(suggest(names, 'сестры', ['Сёстры Минами']), ['Сёстры','Две сестры']);
  assert.deepEqual(suggest(names, 'нет такого', []), []);
});

test('a single character returns at most eight choices, including late matches', () => {
  const names = Array.from({length:4000}, (_,i) => 'Studio A' + i);
  names.push('Asread.', 'A');
  const matches = suggest(names, 'a', []);
  assert.equal(matches.length, 8);
  assert.deepEqual(matches.slice(0,2), ['A','Asread.']);
  assert.deepEqual(suggest(names, 'a3999', []), ['Studio A3999']);
});
