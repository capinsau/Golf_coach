const test = require('node:test'), assert = require('node:assert'), F = require('../app/flight.js');
const W = 240, H = 320, start = { x: 150, y: 290, d: 8 }, ball = i => [150 - 2 * i, 290 - 14 * i + 0.25 * i * i];
// Grass-like noise, a ball climbing and slowing, and a club swinging away to the left. flick: a screen that alternates.
function pic(i, { hit = true, flick = false } = {}) {
  const data = new Uint8ClampedArray(W * H * 4), dot = (cx, cy, r, v) => { for (let y = Math.max(0, Math.ceil(cy - r)); y <= Math.min(H - 1, cy + r); y++) for (let x = Math.max(0, Math.ceil(cx - r)); x <= Math.min(W - 1, cx + r); x++) if (Math.hypot(x - cx, y - cy) <= r) data.fill(v, (y * W + x) * 4, (y * W + x) * 4 + 3); };
  for (let k = 0; k < W * H; k++) data.fill(50 + (k * 31) % 7 + (flick && i % 2 && Math.floor(k / W) < 120 && (k % 9) < 3 ? 60 : 0), k * 4, k * 4 + 3);
  if (i > 0) for (let s = 0; s < 30; s++) dot(150 - 9 * i - s, 285 - 6 * i - s, 1, 110);
  if (hit) dot(...(i <= 0 ? [150, 290] : ball(i)), 4, 235); return F.gray({ w: W, h: H, data });
}
function run(opt) { const P = Array.from({ length: 24 }, (_, i) => pic(i - 4, opt)), n = F.stride(P.slice(0, 12)), S = [[]]; for (let i = 1; i + 4 + n < P.length; i++) S[i] = F.moving(P[i + 4 - n], P[i + 4], P[i + 4 + n], 512); return { n, path: F.follow(S, start, { w: W, h: H }) }; }
const onBall = p => p.length >= 10 && p.every(q => Math.hypot(q.x - ball(q.i)[0], q.y - ball(q.i)[1]) < 3);
test('follows the ball and not the club', () => { const { path } = run(); assert.ok(onBall(path), JSON.stringify(path)); });
test('a flickering screen is cancelled out', () => { const { n, path } = run({ flick: true }); assert.equal(n % 2, 0); assert.ok(onBall(path), JSON.stringify(path)); });
test('nothing moving gives no path', () => { assert.deepEqual(F.follow([[], [], [], [], []], start, { w: W, h: H }), []); });
test('predicts the rest of the flight from the first part', () => {
  const size = { w: 720, h: 1280 }, from = { x: 470, y: 1010, d: 13 }, path = F.fly([62, 0.24, -0.05, 0.0033, 0.0002, 740, Math.log(980), 0.05], size, from), all = path.map((p, i) => ({ t: i * 0.02, x: p[0], y: p[1] })), r = F.predict(all.slice(2, 52), from, size), end = r.pts.at(-1), real = all.at(-1);
  assert.equal(r.slow, 1); assert.ok(r.off < 1.5); assert.ok(Math.hypot(end.x - real.x, end.y - real.y) < 60, JSON.stringify([end, real])); assert.ok(Math.hypot(r.pts[0].x - all[51].x, r.pts[0].y - all[51].y) < 8);
  const told = F.predict(all.slice(2, 52), from, size, { x: 380, y: 760 }).pts.at(-1); assert.ok(Math.hypot(told.x - 380, told.y - 760) < 25, JSON.stringify(told));
});
test('too few points give no prediction', () => assert.equal(F.predict([{ t: 0.1, x: 1, y: 1 }], { x: 0, y: 0, d: 10 }, { w: 720, h: 1280 }), null));
