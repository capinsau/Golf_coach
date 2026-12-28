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
