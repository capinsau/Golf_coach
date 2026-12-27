const test = require('node:test'), assert = require('node:assert'), F = require('../app/figure.js');
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m}: ${a} not near ${b}`), A = 9 / 16;
const body = () => { const w = Array.from({ length: 33 }, () => [0, -.6, 0]), at = { 7: [.07, -.65, 0], 8: [-.07, -.65, 0], 0: [0, -.65, -.12], 11: [.18, -.5, 0], 12: [-.18, -.5, 0], 23: [.1, 0, 0], 24: [-.1, 0, 0], 25: [.12, .45, 0], 26: [-.12, .45, 0], 27: [.14, .85, 0], 28: [-.14, .85, 0], 29: [.14, .9, .03], 30: [-.14, .9, .03], 31: [.16, .9, -.12], 32: [-.16, .9, -.12], 15: [.05, 0, -.4], 16: [-.05, 0, -.4] }; for (const i in at) w[i] = at[i]; return w; };
const film = (w, s = .4) => w.map(q => [.5 + q[0] * s / A, .5 + q[1] * s, 1]);
const frames = () => Array.from({ length: 12 }, (_, i) => { const w = body(); return { t: i / 30, w, p: film(w) }; });
test('the figure is life size and matches the picture from the camera', () => {
  const f = frames(), m = F.build(f, { aspect: A, slow: 1, setup: 0 }), q = m.path[5].q; assert.equal(m.path.length, 12);
  near(q[11][0] - q[12][0], .36, .01, 'shoulders'); near(q[15][2], -.4, .001, 'hands toward the camera'); near(F.project(q[11], 0, 0)[0], q[11][0], 1e-9, 'unturned');
});
test('turning a face-on right-hander to down the line puts the ball side on the right and the target ahead', () => {
  const y = F.turnFor('face', 'dtl', 'right'), hands = F.project([0, 0, -.4], y, 0), target = F.project([1, 0, 0], y, 0); near(hands[0], .4, 1e-9, 'hands'); near(target[2], 1, 1e-9, 'target');
  const l = F.turnFor('face', 'dtl', 'left'); near(F.project([0, 0, -.4], l, 0)[0], -.4, 1e-9, 'left hands'); near(F.project([-1, 0, 0], l, 0)[2], 1, 1e-9, 'left target');
  const b = F.turnFor('dtl', 'face', 'right'); near(F.project([0, 0, 1], b, 0)[0], 1, 1e-9, 'target right'); near(F.project([.4, 0, 0], b, 0)[2], -.4, 1e-9, 'hands near'); assert.equal(F.turnFor('dtl', 'dtl', 'left'), 0);
});
test('from above, the side facing the viewer points down the screen', () => near(F.project([0, 0, -.4], 0, Math.PI / 2)[1], .4, 1e-9, 'hands'));
test('a camera looking down does not leave one foot in the air', () => {
  const f = frames().map(q => { const w = q.w.map((x, i) => i % 2 && i > 22 ? [x[0], x[1], x[2] + .5] : x); return { ...q, w, p: film(w.map(x => [x[0], x[1] - x[2] * .2, x[2]])) }; });
  const m = F.build(f, { aspect: A, slow: 1, setup: 0 }), q = m.path[3].q; near(q[31][1], q[32][1], .01, 'feet level');
});
test('no depth data means no figure', () => assert.equal(F.build(frames().map(f => ({ ...f, w: null })), { aspect: A, slow: 1 }), null));
test('down the line, a tilted phone does not make the golfer lean along the target line', () => {
  const f = frames().map(q => ({ ...q, w: q.w.map(x => [x[0], x[1], x[2] + x[1] * .4]) })), m = F.build(f, { aspect: A, slow: 1, setup: 0, view: 'dtl' }), q = m.path[3].q;
  near((q[11][2] + q[12][2]) / 2, (q[29][2] + q[31][2] + q[30][2] + q[32][2]) / 4, .02, 'upright');
});
test('the figure shows between frames too, and not where nobody was tracked', () => {
  const f = frames(), m = F.build(f, { aspect: A, slow: 1, setup: 0 }); m.path[3].q = m.path[3].q.map(q => [q[0] + 1, q[1], q[2]]);
  near(F.at(m, 2.5 / 30, .15)[0][0] - m.path[2].q[0][0], .5, 1e-6, 'halfway'); assert.ok(F.at(m, 0, .15)); assert.equal(F.at(m, 3, .15), null);
});
