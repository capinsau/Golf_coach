// Saved swings: what is kept, how two are compared, and what a backup may contain. Pure functions.
(function (root) {
  // goal: [low, high] to aim for, in line with the coaching. noise: a change smaller than this could just be tracking error.
  const deg = x => `${Math.round(x)}\u00b0`, inch = (x, a, b) => Math.abs(x) < 0.05 ? '0 in' : `${Math.abs(x).toFixed(1)} in ${x > 0 ? a : b}`;
  const tgt = x => inch(x, 'forward', 'back');
  const METRICS = [
    { id: 'tempo', name: 'Tempo', get: r => r.ratio, setup: true, goal: [2.5, 3.5], noise: 0.5, show: x => `${x.toFixed(1)} to 1`, aim: '2.5 to 3.5' },
    { id: 'cast', name: 'Wrist angle held', view: 'face', get: r => r.cast?.level, goal: [80, null], noise: 10, show: deg, aim: '80\u00b0 or more' },
    { id: 'armTop', name: 'Lead arm bend, top', view: 'face', get: r => r.arm?.sure ? r.arm.top : null, goal: [null, 35], noise: 8, show: deg, aim: 'under 35\u00b0' },
    { id: 'armImpact', impact: true, name: 'Lead arm bend, impact', view: 'face', get: r => r.arm?.sure && r.arm.sureImpact !== false ? r.arm.impact : null, goal: [null, 35], noise: 8, show: deg, aim: 'under 35\u00b0' },
    { id: 'headTop', name: 'Head, top', view: 'face', get: r => r.head?.sure ? r.head.top : null, setup: true, goal: [-3, 1.5], noise: 0.8, show: tgt, aim: 'under 3 in back' },
    { id: 'headImpact', impact: true, name: 'Head, impact', view: 'face', get: r => r.head?.sure ? r.head.impact : null, setup: true, goal: [-4, null], noise: 0.8, show: tgt, aim: 'under 4 in back' },
    { id: 'hipsTop', name: 'Hips, top', view: 'face', get: r => r.hips?.sure ? r.hips.top : null, setup: true, goal: [-2.5, null], noise: 0.8, show: tgt, aim: 'under 2.5 in back' },
    { id: 'hipsImpact', impact: true, name: 'Hips, impact', view: 'face', get: r => r.hips?.sure ? r.hips.impact : null, setup: true, goal: [1, null], noise: 0.8, show: tgt, aim: '1 in or more forward' },
    { id: 'posture', impact: true, name: 'Posture change', view: 'dtl', get: r => r.spine?.sure ? r.spine.impact - r.spine.setup : null, setup: true, goal: [-8, 10], noise: 4, show: x => Math.abs(x) < 0.5 ? '0\u00b0' : `${Math.abs(Math.round(x))}\u00b0 ${x > 0 ? 'lower' : 'taller'}`, aim: 'under 8\u00b0 taller' },
    { id: 'toBall', impact: true, name: 'Hips toward ball', view: 'dtl', get: r => r.toBall?.sure ? r.toBall.impact : null, setup: true, goal: [null, 1.5], noise: 0.8, show: x => inch(x, 'in', 'out'), aim: 'under 1.5 in' },
    { id: 'room', impact: true, name: 'Hand room change', view: 'dtl', get: r => r.room?.sure ? r.room.impact - r.room.setup : null, setup: true, goal: [-1.5, null], noise: 1, show: x => inch(x, 'more', 'less'), aim: 'under 1.5 in less' },
    { id: 'shoulders', name: 'Shoulder turn', get: r => r.shoulderTurn, setup: true, goal: [50, null], noise: 15, show: x => `${Math.round(x / 5) * 5}\u00b0`, aim: '50\u00b0 or more (rough)' }
  ];
  const forView = view => METRICS.filter(m => !m.view || m.view === view);
  // Flat numbers for one swing. Anything hidden, or measured from a setup that was not filmed, is left empty.
  const numbers = (r, view, noSetup) => Object.fromEntries(forView(view).map(m => { const x = (m.setup && noSetup) || (m.impact && r.noImpact) ? null : m.get(r); return [m.id, Number.isFinite(x) ? Math.round(x * 100) / 100 : null]; }));
  const off = (m, x) => m.goal[0] != null && x < m.goal[0] ? m.goal[0] - x : m.goal[1] != null && x > m.goal[1] ? x - m.goal[1] : 0;
  // From swing a to swing b, judged by distance from the goal.
  function change(m, a, b) {
    if (a == null || b == null) return 'none';
    const d = off(m, a) - off(m, b);
    if (Math.abs(b - a) < m.noise || d === 0) return off(m, a) || off(m, b) ? 'same' : 'fine';
    return d > 0 ? 'better' : 'worse';
  }
  const order = list => [...list].sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : a.saved - b.saved);
  const PICS = ['setup', 'top', 'impact', 'finish'];
  // A backup is only a file someone picked, so keep just the fields and shapes this app writes.
  function clean(s) {
    if (!s || typeof s !== 'object' || !/^[\w-]{1,60}$/.test(s.id) || !['face', 'dtl'].includes(s.view) || !/^\d{4}-\d\d-\d\d$/.test(s.day) || !Number.isFinite(s.saved)) return null;
    const nums = {}, pics = {}; for (const m of forView(s.view)) nums[m.id] = Number.isFinite(s.nums?.[m.id]) ? s.nums[m.id] : null;
    for (const p of PICS) if (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s.pics?.[p] || '')) pics[p] = s.pics[p];
    return { id: s.id, day: s.day, saved: s.saved, view: s.view, hand: s.hand === 'left' ? 'left' : 'right', note: String(s.note ?? '').slice(0, 60), focus: String(s.focus ?? '').slice(0, 80), nums, pics };
  }
  const pack = list => JSON.stringify({ app: 'golf-swing-coach', version: 1, swings: list });
  function unpack(text) {
    let d; try { d = JSON.parse(text); } catch { return null; }
    return d?.app === 'golf-swing-coach' && Array.isArray(d.swings) ? d.swings.map(clean).filter(Boolean) : null;
  }
  const api = { METRICS, PICS, forView, numbers, off, change, order, clean, pack, unpack };
  if (typeof module !== 'undefined') module.exports = api; else root.History = api;
})(globalThis);
