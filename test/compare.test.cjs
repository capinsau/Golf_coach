const test = require('node:test'), assert = require('node:assert'), C = require('../app/compare.js');
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-3, `${m}: ${a} not ${b}`);
const quick = { marks: { setup: 1, top: 1.75, impact: 2, finish: 2.5 }, slow: 1, from: 0, to: 3, cut: false, touched: [] };
const slow = { marks: { setup: 8, top: 16, impact: 18.4, finish: 24 }, slow: 8, from: 4, to: 30, cut: false, touched: [] };
test('two clips at different speeds meet at every position', () => {
  const l = C.line(quick, slow, 'steps'); for (const n of ['setup', 'top', 'impact', 'finish']) { near(l.video(0, l.when(n)), quick.marks[n], n); near(l.video(1, l.when(n)), slow.marks[n], n); }
  near(l.when('impact'), 0, 'clock'); assert.ok(l.start < l.when('setup') && l.end > l.when('finish'));
});
test('video time only ever moves forward, and its rate matches', () => {
  for (const mode of ['steps', 'impact']) { const l = C.line(quick, slow, mode); for (const i of [0, 1]) for (let u = l.start; u < l.end; u += .01) { assert.ok(l.video(i, u + .01) >= l.video(i, u)); if (l.rate(i, u) && l.rate(i, u + .001)) near((l.video(i, u + .001) - l.video(i, u)) / 10, l.rate(i, u + .0005) / 1e4, 'rate'); } }
});
test('meeting only at impact keeps each true speed', () => {
  const l = C.line(quick, slow, 'impact'); near(l.video(0, 0), 2, 'a'); near(l.video(1, 0), 18.4, 'b'); near(l.rate(0, -.5), 1, 'a'); near(l.rate(1, -.5), 8, 'b'); near(l.video(1, -.1), 17.6, 'b before'); near(l.video(0, l.when('top')), 1.75, 'top');
});
test('a clip that starts mid-swing is not lined up at setup, and holds when it runs out', () => {
  const cut = { marks: { setup: 5, top: 6, impact: 8, finish: 12 }, slow: 8, from: 5, to: 12, cut: true, touched: [] }, l = C.line(quick, cut, 'steps');
  assert.equal(l.late, true); near(l.video(1, l.when('top')), 6, 'top'); assert.equal(l.video(1, l.start), 5); assert.equal(l.rate(1, l.start), 0); near(l.video(0, l.when('setup')), 1, 'setup of the first');
  assert.equal(C.line(quick, { ...cut, touched: ['setup'] }, 'steps').late, false);
});
test('both golfers come out the same size on the same spot', () => {
  const p = (x, top, foot) => { const q = Array.from({ length: 33 }, () => [x, top, 1]); q[27] = [x - .05, foot, 1]; q[28] = [x + .05, foot, 1]; return q; };
  const s = [{ p: p(.5, .3, .9), ratio: 9 / 16 }, { p: p(.3, .4, .7), ratio: 16 / 9 }], f = C.frame(s, 180, 300);
  const size = f.map((r, i) => (s[i].p[27][1] - s[i].p[7][1]) * r.height); near(size[0], size[1], 'size'); f.forEach((r, i) => { near(r.left + (i ? .3 : .5) * r.width, 90, 'middle'); near(r.top + s[i].p[27][1] * r.height, 258, 'feet'); near(r.width / r.height, s[i].ratio, 'shape'); });
});
