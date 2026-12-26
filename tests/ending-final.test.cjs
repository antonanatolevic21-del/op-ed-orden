const test = require('node:test');
const assert = require('node:assert/strict');

test('ED final moves insert without losing or duplicating tracks', async () => {
  const { moveEnding } = await import('../ending-final.js');
  const order = ['a','b','c','d'];
  assert.deepEqual(moveEnding(order, 'd', 2), ['a','d','b','c']);
  assert.deepEqual(moveEnding(order, 'a', 3), ['b','c','a','d']);
  assert.deepEqual(moveEnding(order, 'a', 0), order);
  for (const id of order) for (let rank = 1; rank <= order.length; rank++) {
    const next = moveEnding(order, id, rank);
    assert.equal(next[rank - 1], id);
    assert.deepEqual(next.filter(k => k !== id), order.filter(k => k !== id));
  }
});

test('ED annual results require an invited UID and a full commented permutation', async () => {
  const { completeBallot, finalBallots } = await import('../ending-final.js');
  const selectedOpeningIds = ['a','b'];
  const state = { id:'ending_2026_final', selectedOpeningIds, participantBindings:[{authUid:'abc'}] };
  const valid = { id: state.id + '__abc', ownerUid:'abc', seasonKey:state.id, stage:'final',
    order:['b','a'], comments:{a:'Отлично',b:'Лучший'} };
  assert.ok(completeBallot(selectedOpeningIds, valid));
  assert.equal(completeBallot(selectedOpeningIds,{...valid,order:['a','a']}),false);
  assert.equal(completeBallot(selectedOpeningIds,{...valid,comments:{a:'OK',b:'  '}}),false);
  assert.equal(finalBallots(state, [{...valid,ownerUid:'other'}])[0].ballot, undefined);
  assert.equal(finalBallots(state, [{...valid,stage:'first'}])[0].ballot, undefined);
  assert.equal(finalBallots(state, [valid])[0].ballot, valid);
});
