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
const feet = (n, vis, move) => Array.from({ length: n }, (_, i) => { const p = pose(.5); p[11] = [.5, .2, 1]; for (const j of [27, 29, 31]) p[j] = [.5 + move(i), .8, vis]; for (const j of [28, 30, 32]) p[j] = [.4, .8, 1]; return { t: i / 30, p }; });
test('a half-hidden foot that jumps is held still', () => { const f = T.steady(feet(90, .7, i => i > 40 && i < 50 ? .1 : 0), 1.5, .56); assert.ok(f.every(q => Math.abs(q.p[27][0] - .5) < 1e-9)); });
test('a clear foot that really moves still moves', () => { const f = T.steady(feet(90, .99, i => i > 60 && i < 75 ? .1 : i % 3 * .002), 1.5, .56); assert.ok(Math.abs(f[68].p[27][0] - .6) < .001); assert.ok(Math.abs(f[20].p[27][0] - f[21].p[27][0]) < .001); });
test('a hidden foot that steps away for good is followed', () => { const f = T.steady(feet(120, .7, i => i > 60 ? .2 : 0), 1, .56); assert.ok(Math.abs(f[100].p[27][0] - .7) < 1e-9); });
test('after the swing a hidden foot is followed sooner', () => { const f = T.steady(feet(150, .7, i => i > 90 ? .2 : 0), 1.5, .56, 2.8); assert.ok(Math.abs(f[100].p[27][0] - .7) < 1e-9); assert.ok(Math.abs(f[80].p[27][0] - .5) < 1e-9); });
