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
const body = (n, move) => Array.from({ length: n }, (_, i) => { const p = pose(.5); p[11] = [.5, .2, 1]; for (const j of [27, 28, 29, 30, 31, 32]) p[j] = [.5, .8, 1]; move(p, i); return { t: i / 30, p, w: p.map(q => [q[0], q[1], 0]) }; });
const tremble = i => .004 * Math.sin(i * 2.1) + .003 * Math.sin(i * 1.3);
test('a trembling head and knee are held still', () => { const f = T.steady(body(200, (p, i) => { p[0][0] += tremble(i); p[25][1] += tremble(i + 5); }), 6, .56); for (const q of f.slice(5, -5)) { assert.ok(Math.abs(q.p[0][0] - .5) < .001); assert.ok(Math.abs(q.p[25][1] - .5) < .001); assert.ok(Math.abs(q.w[0][0] - .5) < .001); } });
test('real movement gets through on time', () => { const at = i => .1 / (1 + Math.exp(-(i - 100) / 4)), f = T.steady(body(200, (p, i) => { p[25][0] = .5 + at(i); }), 6, .56); f.forEach((q, i) => assert.ok(Math.abs(q.p[25][0] - .5 - at(i)) < .01)); assert.ok(Math.abs(f[100].p[25][0] - .55) < .001); });
test('a wrist that leaps away for one picture is put back', () => { const f = T.steady(body(100, (p, i) => { p[15][0] = i === 50 ? .9 : .3 + i * .001; }), 3, .56); assert.ok(Math.abs(f[50].p[15][0] - .35) < .001); });
test('a hidden foot stays put through the whole swing, follows the camera and never flickers', () => {
  const make = pan => body(300, (p, i) => { for (const j of [28, 30, 32]) p[j] = [.4 + pan * i, .8, 1]; for (const j of [27, 29, 31]) p[j] = [.5 + pan * i + .0002 * i + .01 * Math.sin(i / 9), .75, i % 20 < 10 ? .45 : .65]; p[25][2] = i % 20 < 10 ? .45 : .65; });
  for (const [pan, to, most] of [[0, 235, .001], [.0003, 170, .03]]) { const f = T.steady(make(pan), 5, .56, 8, 2), x = f.slice(30, to).map((q, i) => q.p[31][0] - pan * (i + 30)); assert.ok(Math.max(...x) - Math.min(...x) < most, `${pan}: ${Math.max(...x) - Math.min(...x)}`); }
  const f = T.steady(make(0), 5, .56, 8, 2); assert.equal(new Set(f.map(q => q.p[27][2])).size, 1); assert.ok(f[0].p[27][2] < T.SEEN); assert.equal(new Set(f.map(q => q.p[25][2] < T.SEEN)).size, 1);
});
test('the hands\' line is smooth, keeps its corner and ignores a hop to a hidden hand', () => {
  const T = require('../app/tracking.js'), f = Array.from({ length: 90 }, (_, i) => { const t = i / 60, x = 0.5 + 0.2 * Math.sin(t * 4), y = 0.5 - 0.2 * Math.cos(t * 4), n = 0.004 * Math.sin(i * 2.3), p = Array.from({ length: 33 }, () => [0.5, 0.5, 1]); p[15] = [x + n, y - n, 1]; p[16] = i > 40 && i < 44 ? [x + 0.15, y, 0.6] : [x + n, y + n, 0.9]; return { t, p }; });
  T.handPath(f, 1.5, 1).slice(4, -4).forEach(([t, x, y]) => assert.ok(Math.hypot(x - 0.5 - 0.2 * Math.sin(t * 4), y - 0.5 + 0.2 * Math.cos(t * 4)) < 0.012, `${t} ${x} ${y}`));
});
test('a hidden hand stays near the one that is seen', () => {
  const T = require('../app/tracking.js'), f = Array.from({ length: 80 }, (_, i) => { const p = Array.from({ length: 33 }, (_, k) => [0.5, k / 33, 1]); p[27] = [0.5, 0.9, 1]; p[28] = [0.5, 0.9, 1]; p[11] = [0.5, 0.25, 1]; p[15] = [0.5, 0.5, 1]; p[16] = [i > 30 && i < 50 ? 0.8 : 0.53, 0.5, 0.6]; return { t: i / 60, p }; });
  T.steady(f, 1.2, 1); for (const q of f) assert.ok(Math.hypot(q.p[16][0] - q.p[15][0], q.p[16][1] - q.p[15][1]) < 0.17); assert.ok(f.every(q => Math.abs(q.p[15][0] - 0.5) < 0.01));
});
