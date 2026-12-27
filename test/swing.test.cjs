const test = require('node:test'), assert = require('node:assert'), W = require('../app/swing.js');
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m}: ${a} should be ${b}`);
// A simulated face-on golfer, 70 in tall and 0.7 of the picture high, still for 1 s, then 0.9 s back, 0.3 s down, 0.6 s through.
const IN = 0.7 / 70, A = 0.75, ease = u => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, u)))) / 2;
function golfer({ fps = 120, lefty = false, slow = 1, practice = false } = {}) {
  const out = [], one = 4, len = practice ? 8 : 4;
  for (let i = 0; i < len * fps; i++) {
    const t = (i / fps) % one, b = ease((t - 1) / .9), d = ease((t - 1.9) / .3);
    const top = b - d, P = Array.from({ length: 33 }, () => [.5, .5, 1]), dir = lefty ? -1 : 1;
    const set = (n, x, y) => P[n] = [.5 + dir * x * IN / A, y, 1];
    const [L, R] = lefty ? [[12, 14, 16, 24, 26, 28, 8], [11, 13, 15, 23, 25, 27, 7]] : [[11, 13, 15, 23, 25, 27, 7], [12, 14, 16, 24, 26, 28, 8]];
    const hip = -1 * top + 3 * d, head = -2 * top + 0.5 * d, sh = 8 * Math.cos(top * Math.PI / 2), hw = 4 * Math.cos(top * Math.PI / 4);
    const Y = h => .9 - h * IN;                                   // h inches above the ground
    // Hands swing on an arc: speeding up to the bottom (0.03 s before impact, as in the real sample clip), then slowing to the finish.
    const at = 2.17, q = Math.PI / 2, u = Math.min(1, (t - 1.9) / (at - 1.9)), w = Math.min(1, (t - at) / (2.8 - at));
    const th = t < 1.9 ? -q * b : t < at ? -q * (1 - u * u) : q * 1.15 * (1 - (1 - w) ** 2) * (1 - ease((t - 3) / .9)); // then lowers the club
    const hx = 14 * Math.sin(th), hy = 30 + 30 * (1 - Math.cos(th));
    set(L[5], 6, Y(2.73)); set(R[5], -6, Y(2.73)); set(L[4], 5, Y(19.95)); set(R[4], -5, Y(19.95));
    set(L[3], hip + hw, Y(37.1)); set(R[3], hip - hw, Y(37.1)); set(L[0], sh, Y(57.26)); set(R[0], -sh, Y(57.26));
    set(L[2], hx, Y(hy)); set(R[2], hx, Y(hy)); set(L[1], (sh + hx) / 2, (Y(57.26) + Y(hy)) / 2); set(R[1], (-sh + hx) / 2, (Y(57.26) + Y(hy)) / 2);
    set(L[6], head + 1, Y(66)); set(R[6], head - 1, Y(66));
    out.push({ t: i / fps * slow, p: P });
  }
  return out;
}
const o = (x = {}) => ({ view: 'face', hand: 'right', aspect: A, height: 70, slow: 1, ...x });
for (const lefty of [false, true]) test(`face-on, ${lefty ? 'left' : 'right'}-handed`, () => {
  const f = golfer({ lefty }), m = W.find(f, A), r = W.measure(f, m, o({ hand: lefty ? 'left' : 'right' }));
  near(m.setup, 1, .12, 'setup'); near(m.top, 1.9, .05, 'top'); near(m.impact, 2.2, .03, 'impact'); near(m.finish, 2.8, .15, 'finish');
  near(r.ratio, 3, .5, 'tempo'); near(r.head.top, -2, .3, 'head'); near(r.hips.top, -1, .2, 'hips top'); near(r.hips.impact, 3, .3, 'hips impact');
  near(r.arm.top, 0, 2, 'arm'); near(r.shoulderTurn, 90, 8, 'shoulders'); near(r.hipTurn, 45, 5, 'hips turn'); assert.equal(r.flipped, false);
});
test('wrong camera angle is noticed', () => { const f = golfer(), m = W.find(f, A); assert.equal(W.measure(f, m, o()).wrongView, false); assert.equal(W.measure(f, m, o({ view: 'dtl' })).wrongView, true); });
test('wrong hand is noticed', () => { const f = golfer({ lefty: true }); assert.equal(W.measure(f, W.find(f, A), o()).flipped, true); });
test('slowed playback keeps the ratio and corrects seconds', () => {
  const f = golfer({ fps: 240, slow: 8 }), m = W.find(f, A), s = W.slowBy(m), r = W.measure(f, m, o({ slow: s }));
  assert.equal(s, 8); near(r.down, .3, .04, 'down'); near(r.ratio, 3, .5, 'ratio');
});
test('two swings in one clip still give one swing in order', () => { const m = W.find(golfer({ practice: true }), A); assert.ok(m.setup < m.top && m.top < m.impact && m.impact < m.finish && m.impact - m.top < .4); near(m.impact % 4, 2.2, .04, 'impact'); });
test('no swing gives nothing', () => assert.equal(W.find(golfer().slice(0, 100), A), null));
test('positions out of order are refused', () => assert.equal(W.measure(golfer(), { setup: 2, top: 1, impact: 3 }, o()), null));
test('3D turn does not need a square setup', () => {
  const spin = a => { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180), w = Array.from({ length: 33 }, () => [0, 0, 0]); for (const [l, r, h] of [[11, 12, .2], [23, 24, .12]]) { w[l] = [h * c, 0, h * s]; w[r] = [-h * c, 0, -h * s]; } w[13] = [0, 0, 0]; w[15] = [-w[11][0], 0, -w[11][2]]; return w; };
  const f = golfer().map(q => ({ ...q, w: spin(q.t < 1.5 ? 20 : -60) })), r = W.measure(f, W.find(f, A), o());
  near(r.shoulderTurn, 80, .01, 'shoulders'); near(r.hipTurn, 80, .01, 'hips'); near(r.arm.top, 0, .01, 'arm');
});
test('a frozen first frame is not counted, and a clip cut at the start says so', () => {
  const f = golfer().map(q => q.t > 1.3 ? { ...q, t: q.t + 2 } : q).filter(q => q.t === 1.3 || q.t > 1.3 && q.t < 5.5 || Math.abs(q.t - 1.3) < .004), m = W.find(f, A);
  assert.equal(m.cut, true); near(W.measure(f, m, o()).back, .6, .06, 'back');
  assert.equal(W.find(golfer(), A).cut, false);
});
test('wrist angle from two marks, in either order', () => {
  const p = Array.from({ length: 33 }, () => [.5, .5, 1]); p[13] = [.7, .5, 1]; p[15] = [.5, .5, 1]; // forearm points left, level
  const up = [[.5, .45], [.5, .2]], line = [[.45, .5], [.2, .5]], out = [[.5 - .1 / A, .4], [.5 - .3 / A, .2]];
  near(W.hinge(p, 'right', A, ...up), 90, .01, 'square'); near(W.hinge(p, 'right', A, ...up.reverse()), 90, .01, 'reversed'); near(W.hinge(p, 'right', A, ...line), 0, .01, 'in line'); near(W.hinge(p, 'right', A, ...out), 45, .01, 'half');
});
test('casting moments run in order, and the last needs slow motion', () => {
  const f = golfer(), m = W.find(f, A), s = W.castTimes(f, m, { hand: 'right', slow: 1, fps: 120 }), n = W.castTimes(f, m, { hand: 'right', slow: 1, fps: 30 });
  assert.ok(s.top < s.level && s.level < s.late && s.late < m.impact); assert.equal(n.late, undefined);
});
test('hand room is the gap from back knee to hands, toward the ball, for either hand', () => {
  const pose = (wx, kx, flip) => { const p = Array.from({ length: 33 }, () => [.4, .5, 1]); const at = { 7: [.45, .2], 8: [.45, .2], 11: [.45, .3], 12: [.45, .3], 13: [.46, .4], 14: [.46, .4], 15: [wx, .5], 16: [wx, .5], 23: [.35, .5], 24: [.35, .5], 25: [kx, .7], 26: [kx, .7], 27: [.38, .9], 28: [.38, .9] };
    for (const i in at) p[i] = [flip ? 1 - at[i][0] : at[i][0], at[i][1], 1]; return p; };
  const run = flip => { const f = Array.from({ length: 61 }, (_, i) => ({ t: i / 30, p: i > 45 ? pose(.5, .46, flip) : pose(.55, .42, flip) })); return W.measure(f, { setup: .2, top: 1, impact: 1.8, finish: 1.95 }, { view: 'dtl', hand: flip ? 'left' : 'right', aspect: A, height: 70, slow: 1 }).room; };
  const r = run(false), l = run(true); assert.ok(r.sure && r.setup > 0 && r.knee > 0); near(r.impact / r.setup, .04 / .13, .02, 'ratio'); near(l.impact, r.impact, .01, 'left-hander'); 
});
test('arms lost in the blur at impact are noticed', () => {
  const f = golfer(), m = W.find(f, A); assert.equal(W.measure(f, m, o()).lost, false); assert.equal(W.measure(f, m, o()).arm.sureImpact, true);
  for (const q of f) if (Math.abs(q.t - m.impact) < .15) for (const i of [13, 15]) q.p[i] = q.p[11].map((x, j) => j < 2 ? x + (q.p[i][j] - x) * .6 : x);
  const r = W.measure(f, m, o()); assert.equal(r.lost, true); assert.equal(r.arm.sureImpact, false); assert.equal(r.arm.sure, true);
});
test('a slow takeaway with a pause does not move setup late, and a long hold puts top in the middle', () => {
  // Slowed 8 times: hands creep for 0.15 s before the backswing, wait 0.2 s at the top, and stay low after impact.
  const f = golfer({ fps: 240 }).map(q => ({ ...q })), hold = [], add = 0.2; for (const q of f) { hold.push(q); if (Math.abs(q.t - 1.9) < 1e-6) for (let i = 1; i < add * 240; i++) hold.push({ t: q.t + i / 240, p: q.p.map((x, j) => j === 15 || j === 16 ? [x[0], x[1] + .012 * i / (add * 240), x[2]] : x) }); }
  hold.forEach((q, i) => { q.t = (i / 240) * 8; }); const m = W.find(hold, A); near(m.top / 8, 2.0, .06, 'top'); near(m.impact / 8, 2.4, .03, 'impact'); near(m.setup / 8, 1, .12, 'setup');
});
