const test = require('node:test'), assert = require('node:assert'), C = require('../app/coach.js');
const face = (x = {}) => ({ ratio: 3, shoulderTurn: 80, hipTurn: 40, head: { top: -1, impact: -1, sure: true }, hips: { top: -1, impact: 1.5, sure: true }, arm: { top: 15, impact: 15, sure: true }, ...x });
const dtl = (x = {}) => ({ ratio: 3, shoulderTurn: 80, hipTurn: 40, spine: { setup: 30, top: 30, impact: 29, sure: true }, toBall: { top: 0, impact: 0, sure: true }, room: { setup: 9, impact: 10, knee: 0, sure: true }, ...x });
const ids = (r, o) => C.advise(r, { view: 'face', trust: 'good', ...o }).picks.map(p => p.id);
test('a sound swing gets praise and no faults', () => { for (const [r, view] of [[face(), 'face'], [dtl(), 'dtl']]) { const a = C.advise(r, { view, trust: 'good' }); assert.deepEqual(a.picks, []); assert.ok(a.good.length >= 3); } });
test('at most two, worst first, one per body part', () => {
  const r = face({ arm: { top: 90, impact: 70, sure: true }, head: { top: -4, impact: -9, sure: true }, hips: { top: -3, impact: -.2, sure: true }, ratio: 2 });
  assert.deepEqual(ids(r), ['head-behind', 'arm-top']);
});
test('each fault is found on its own', () => {
  const cases = [['head-forward', face({ head: { top: 3, impact: 0, sure: true } })], ['sway', face({ hips: { top: -4, impact: 1.5, sure: true } })], ['no-shift', face({ hips: { top: -1, impact: -1, sure: true } })], ['arm-impact', face({ arm: { top: 10, impact: 60, sure: true } })],
    ['quick', face({ ratio: 1.5 })], ['slow', face({ ratio: 6 })], ['short-turn', face({ shoulderTurn: 15 })], ['no-room', dtl({ room: { setup: 9, impact: 5, knee: 2, sure: true } }), 'dtl'], ['hips-in', dtl({ toBall: { top: 0, impact: 3, sure: true } }), 'dtl'], ['stand-up', dtl({ spine: { setup: 35, top: 33, impact: 20, sure: true } }), 'dtl'], ['dip', dtl({ spine: { setup: 20, top: 20, impact: 38, sure: true } }), 'dtl']];
  for (const [id, r, view = 'face'] of cases) assert.deepEqual(ids(r, { view }), [id]);
});
test('no advice from numbers that cannot be trusted', () => {
  const bad = face({ arm: { top: 70, impact: 20, sure: true }, head: { top: -8, impact: -8, sure: true }, ratio: 1.2 });
  assert.equal(C.advise(bad, { view: 'face', trust: 'poor' }).stop, 'tracking'); assert.equal(C.advise({ ...bad, wrongView: true }, { view: 'face', trust: 'good' }).stop, 'settings'); assert.equal(C.advise(null, {}).stop, 'positions');
  assert.deepEqual(ids(bad, { noSetup: true }), ['arm-top']);
  const hid = C.advise({ ...bad, arm: { ...bad.arm, sure: false } }, { view: 'face', trust: 'good' }); assert.ok(!hid.picks.some(p => p.group === 'arm')); assert.deepEqual(hid.skip.hidden, ['arm']);
});
test('every rule is complete', () => { for (const q of C.RULES) for (const k of ['title', 'why', 'drill', 'next', 'at']) assert.ok(q[k], q.id + ' ' + k); });
test('casting is only judged once the shaft is marked', () => {
  assert.deepEqual(ids(face()), []); assert.deepEqual(ids(face({ cast: { top: 100, level: 50, late: 10 } })), ['cast']); assert.deepEqual(ids(face({ cast: { top: 100, level: 95, late: 40 } })), []);
  assert.deepEqual(ids(face({ cast: { top: null, level: 50, late: null } })), ['cast']); assert.deepEqual(ids(face({ cast: { top: 60, level: 55, late: 10 } })), []); assert.deepEqual(ids(face({ cast: { top: 90, level: null, late: 10 } })), []);
});
test('hips and hand room are one fault, so only the bigger one shows', () => {
  const a = C.advise(dtl({ toBall: { top: 0, impact: 2, sure: true }, room: { setup: 9, impact: 3, knee: 2, sure: true } }), { view: 'dtl', trust: 'good' }); assert.deepEqual(a.picks.map(p => p.id), ['no-room']);
  const h = C.advise(dtl({ room: { setup: 9, impact: 3, knee: 2, sure: false } }), { view: 'dtl', trust: 'good' }); assert.deepEqual(h.picks, []); assert.ok(h.skip.hidden.includes('room'));
});
test('faults at impact wait until a doubtful impact is confirmed', () => {
  const r = face({ hips: { top: -1, impact: -1.3, sure: true }, arm: { top: 15, impact: 60, sure: true, sureImpact: false } });
  assert.deepEqual(ids(r), ['no-shift']); const a = C.advise({ ...r, noImpact: true }, { view: 'face', trust: 'good' }); assert.deepEqual(a.picks, []); assert.ok(a.skip.impact);
});
const H = require('../app/history.js'), side = (id, x) => { const m = H.METRICS.find(q => q.id === id); return H.off(m, x) * (m.goal[0] != null && x < m.goal[0] ? -1 : 1); };
test('every number explains itself, with the drill for the way it is off', () => {
  for (const [key, g] of Object.entries(C.GUIDE)) for (const [id, pair] of Object.entries(g.fix)) { const m = H.METRICS.find(q => q.id === id); assert.ok(m, id);
    m.goal.forEach((b, i) => { assert.equal(!!pair[i], b != null, `${id} side ${i}`); if (b == null) return; const e = C.explain(key, { [id]: b + (i ? 5 : -5) }, side); assert.equal(e.state, 'off'); assert.equal(e.faults[0].rule, pair[i]); assert.ok(e.faults[0].steps.length); }); }
  const t = C.explain('tempo', { tempo: 1.8 }, side, { back: .64, down: .36 }); assert.equal(t.faults[0].drill, 'Three and one'); assert.match(t.faults[0].goal, /0\.9 s or longer/);
  assert.match(C.explain('tempo', { tempo: 5 }, side, { back: 1.5, down: .3 }).faults[0].goal, /1\.1 s or shorter|1\.0 s or shorter/);
  assert.equal(C.explain('tempo', { tempo: 3 }, side).state, 'ok'); assert.equal(C.explain('head', { headTop: null, headImpact: null }, side).state, 'none'); assert.equal(C.explain('head', { headTop: 0, headImpact: null }, side).state, 'part');
  assert.equal(C.explain('spine', {}, side).state, 'info'); assert.equal(C.explain('nothing', {}, side), null);
});
