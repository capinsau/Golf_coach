const test = require('node:test'), assert = require('node:assert'), B = require('../app/ball.js');
// A green mat with a white line, a shoe-like patch and, when asked, a ball.
function mat(ball, dx = 0) {
  const w = 300, h = 200, data = new Uint8ClampedArray(w * h * 4), put = (x, y, v) => { const i = (y * w + x) * 4; data[i] = v; data[i + 1] = Math.max(v, 60); data[i + 2] = v; data[i + 3] = 255; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 20 + (x * 7 + y * 13) % 9; if (Math.abs(x - 40 - y * .3) < 3) v = 210; if (x > 100 && x < 150 && y > 30 && y < 52) v = 190; if (ball && Math.hypot(x - 220 - dx, y - 130) < 7) v = 230; put(x, y, v); }
  return B.prepare({ w, h, data });
}
test('finds the ball, not the line or the shoe', () => { const b = B.find(mat(true), [mat(false), mat(false)], 13); assert.ok(b && Math.hypot(b.x - 220, b.y - 130) < 2.5, JSON.stringify(b)); });
test('no ball, or one that never goes, is not reported', () => { assert.equal(B.find(mat(false), [mat(false)], 13), null); assert.equal(B.find(mat(true), [mat(true)], 13), null); });
test('pointing near the ball finds it, pointing at the mat does not', () => { const b = B.near(mat(true), 226, 124, 13); assert.ok(b && Math.hypot(b.x - 220, b.y - 130) < 2.5); assert.equal(B.near(mat(true), 250, 60, 13), null); });
test('follows a slightly moving phone and notices when the ball goes', () => {
  const b = B.find(mat(true), [mat(false)], 13), seen = []; for (let i = 0; i < 20; i++) seen.push({ t: i / 30, ok: B.there(mat(i < 12, i), b) });
  const l = B.leaves(seen); assert.equal(l.last, 11 / 30); assert.equal(l.gone, 12 / 30);
});
test('flicker is not a ball leaving', () => { assert.equal(B.leaves([1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 0].map((ok, t) => ({ t, ok: !!ok }))), null); assert.equal(B.leaves([1, 1, 1, 1].map((ok, t) => ({ t, ok: true }))), null); assert.equal(B.leaves([0, 0, 0].map((x, t) => ({ t, ok: false }))), null); });
test('a club covering the ball is told apart from bare ground', () => {
  const spot = { x: 220, y: 130, d: 13 }, club = mat(false); for (let y = 122; y < 140; y++) for (let x = 212; x < 230; x++) { const i = (y * 300 + x) * 4; club.data[i] = club.data[i + 1] = club.data[i + 2] = 120; }
  assert.ok(B.covered(club, mat(false), spot) > 40); assert.ok(B.covered(mat(false), mat(false), spot) < 5);
});
