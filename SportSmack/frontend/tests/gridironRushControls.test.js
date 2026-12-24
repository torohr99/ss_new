const test = require('node:test');
const assert = require('node:assert/strict');
const { fieldPointFromClient, isPointerDrag, nearestReceiverToPoint } = require('../lib/games/gridironRushControls');

test('maps mouse coordinates into the field coordinate system', () => {
  assert.deepEqual(fieldPointFromClient(150, 250, { left: 100, top: 200, width: 200, height: 100 }), { x: 25, y: 50 });
});

test('clamps pointer positions at the field boundary', () => {
  assert.deepEqual(fieldPointFromClient(500, -20, { left: 0, top: 0, width: 100, height: 100 }), { x: 100, y: 0 });
});

test('rejects a missing or zero-sized field rectangle', () => {
  assert.throws(() => fieldPointFromClient(10, 10, null), TypeError);
  assert.throws(() => fieldPointFromClient(10, 10, { left: 0, top: 0, width: 0, height: 100 }), TypeError);
});

test('distinguishes a click from a deliberate pointer drag', () => {
  assert.equal(isPointerDrag(10, 10, 15, 15), false);
  assert.equal(isPointerDrag(10, 10, 30, 10), true);
});

test('selects the receiver nearest to the pointer release position', () => {
  const receivers = [{ id: 'left' }, { id: 'middle' }, { id: 'right' }];
  const routes = { left: { x: 15, y: 30 }, middle: { x: 50, y: 20 }, right: { x: 85, y: 30 } };
  const selected = nearestReceiverToPoint(receivers, player => routes[player.id], { x: 80, y: 32 });
  assert.equal(selected.receiver.id, 'right');
});

test('returns null when no receiver can be selected', () => {
  assert.equal(nearestReceiverToPoint([], () => ({ x: 0, y: 0 }), { x: 0, y: 0 }), null);
});

test('ignores invalid route endpoints when selecting a receiver', () => {
  const receivers = [{ id: 'bad' }, { id: 'good' }];
  const selected = nearestReceiverToPoint(receivers, player => player.id === 'bad' ? null : { x: 50, y: 50 }, { x: 49, y: 49 });
  assert.equal(selected.receiver.id, 'good');
});
