const test = require('node:test'), assert = require('node:assert'), T = require('../app/tracking.js');
const pose = (x, vis = 1) => Array.from({ length: 33 }, () => [x, 0.5, vis]);
test('blends between frames', () => assert.ok(Math.abs(T.poseAt([{ t: 0, p: pose(.2) }, { t: .1, p: pose(.4) }], .05)[0][0] - .3) < 1e-9));
test('no pose inside a long gap or past the ends', () => {
  const f = [{ t: 0, p: pose(.2) }, { t: 1, p: pose(.4) }];
  assert.equal(T.poseAt(f, .5), null); assert.equal(T.poseAt(f, 2), null); assert.equal(T.poseAt([], 0), null);
});
test('snaps frame rate', () => { for (const r of [30, 60, 240]) assert.equal(T.frameRate(Array.from({ length: 20 }, (_, i) => i / (r * .999))), r); assert.equal(T.frameRate([0]), null); });
test('verdicts', () => {
  const mk = (n, f) => Array.from({ length: n }, (_, i) => ({ t: i / 30, p: f(i) }));
  assert.equal(T.verdict(T.report(mk(30, () => pose(.5)))), 'good');
  assert.equal(T.verdict(T.report(mk(30, () => null))), 'poor');
  assert.equal(T.verdict(T.report(mk(30, i => i % 10 ? pose(.5) : null))), 'fair');
  assert.equal(T.verdict(T.report(mk(30, i => pose(i % 2 ? .2 : .8)))), 'poor');
});
test('slow motion is not told to use slow motion', () => {
  const r = T.report([{ t: 0, p: pose(.5) }]);
  assert.ok(!T.advice(r, 'face', 240, 140).length); assert.ok(T.advice(r, 'face', 30, 30).some(s => /Slow motion/.test(s)));
});
