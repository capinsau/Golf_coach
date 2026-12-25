const test = require('node:test'), assert = require('node:assert'), H = require('../app/history.js');
const M = id => H.METRICS.find(m => m.id === id), J = 'data:image/jpeg;base64,AAAA';
const swing = (x = {}) => ({ id: 'a-1', day: '2026-01-02', saved: 5, view: 'face', hand: 'right', note: '7 iron', focus: '', nums: { tempo: 3, armTop: 50 }, pics: { top: J }, ...x });
test('change is judged against the goal and ignores small wobble', () => {
  assert.equal(H.change(M('armTop'), 65, 45), 'better'); assert.equal(H.change(M('armTop'), 45, 65), 'worse'); assert.equal(H.change(M('armTop'), 50, 47), 'same');
  assert.equal(H.change(M('armTop'), 10, 30), 'fine'); assert.equal(H.change(M('headTop'), -5, -2), 'better'); assert.equal(H.change(M('cast'), 55, 85), 'better'); assert.equal(H.change(M('tempo'), null, 3), 'none');
});
test('hidden or unfilmed parts are left empty', () => {
  const r = { ratio: 3, shoulderTurn: 60, arm: { top: 40, impact: 20, sure: false }, head: { top: -1, impact: -1, sure: true }, hips: { top: 0, impact: 1, sure: true }, cast: { level: 60 } };
  const n = H.numbers(r, 'face', true); assert.equal(n.tempo, null); assert.equal(n.armTop, null); assert.equal(n.headTop, null); assert.equal(n.cast, 60); assert.equal(H.numbers(r, 'face', false).headTop, -1); assert.ok(!('posture' in n));
});
test('backup round trip', () => { const b = H.unpack(H.pack([swing()])); assert.equal(b.length, 1); assert.equal(b[0].nums.armTop, 50); assert.equal(b[0].pics.top, J); });
test('a bad backup cannot get in', () => {
  assert.equal(H.unpack('nope'), null); assert.equal(H.unpack('{"swings":[]}'), null);
  const b = H.unpack(H.pack([swing({ id: '"><img>' }), null, swing({ day: 'x' }), swing({ pics: { top: 'https://x.test/a.jpg', setup: J + '"onload=' }, nums: { tempo: '<b>' }, extra: 1 })]));
  assert.equal(b.length, 1); assert.deepEqual(b[0].pics, {}); assert.equal(b[0].nums.tempo, null); assert.ok(!('extra' in b[0]));
});
test('order is by day, then by when it was saved', () => assert.deepEqual(H.order([swing({ id: 'c', day: '2026-02-01' }), swing({ id: 'b', saved: 9 }), swing({ id: 'a' })]).map(s => s.id), ['a', 'b', 'c']));
