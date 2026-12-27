// Playing two swings together. Pure functions: how the clips line up in time, and how big to draw each golfer.
// A side is a saved swing's tracking: {marks, slow, from, to, cut, touched, frames}. u is the shared clock, in real seconds with impact at 0.
(function (root) {
  const ALL = ['setup', 'top', 'impact', 'finish'];
  // mode 'steps' meets at every position; 'impact' meets only there, each at its own true speed.
  function line(a, b, mode) {
    const late = [a, b].some(s => s.cut && !s.touched?.includes('setup')), use = mode === 'impact' ? ['impact'] : late ? ALL.slice(1) : ALL;
    const real = (s, n) => (s.marks[n] - s.marks.impact) / s.slow, ref = Object.fromEntries(use.map(n => [n, (real(a, n) + real(b, n)) / 2]));
    const side = s => { const k = []; for (const n of use) if (!k.length || (s.marks[n] > k.at(-1)[1] && ref[n] > k.at(-1)[0])) k.push([ref[n], s.marks[n]]); return { s, k }; };
    // One table read either way: i = 0 from clock to video time, i = 1 back again. Outside the known positions time runs at true speed.
    const read = ({ s, k }, x, i) => {
      const o = 1 - i, sl = i ? 1 / s.slow : s.slow, z = k.at(-1); if (x <= k[0][i]) return k[0][o] + (x - k[0][i]) * sl; if (x >= z[i]) return z[o] + (x - z[i]) * sl;
      const j = k.findIndex(q => q[i] > x), p = k[j - 1], q = k[j]; return p[o] + (x - p[i]) / (q[i] - p[i]) * (q[o] - p[o]);
    };
    const S = [side(a), side(b)], back = (i, t) => read(S[i], t, 1), both = f => [f(a, 0), f(b, 1)];
    const start = Math.max(Math.min(...both((s, i) => back(i, s.marks.setup))) - 0.3, Math.min(...both((s, i) => back(i, s.from))));
    const end = Math.min(Math.max(...both((s, i) => back(i, s.marks.finish))) + 0.4, Math.max(...both((s, i) => back(i, s.to))));
    return {
      start, end, late,
      when: n => n in ref ? ref[n] : back(0, a.marks[n]),
      video: (i, u) => { const s = S[i].s, t = read(S[i], u, 0); return Math.min(s.to, Math.max(s.from, t)); },
      rate: (i, u) => { const s = S[i].s, t = read(S[i], u, 0); return t < s.from || t > s.to ? 0 : (read(S[i], u + 1e-4, 0) - t) / 1e-4; } // video seconds per real second, 0 when the clip has run out
    };
  }
  // Draw both golfers the same size, standing on the same spot. Sides need {p: pose at setup, ratio: video width / height}. Returns each video's place in a W by H box.
  function frame(sides, W, H) {
    const m = sides.map(({ p, ratio }) => { const foot = Math.max(p[27][1], p[28][1]), body = Math.max(0.15, foot - (p[7][1] + p[8][1]) / 2); return { ratio, foot, body, x: (p[27][0] + p[28][0]) / 2, h: Math.max(H, W / ratio) }; });
    const want = Math.min(0.66, Math.max(0.5, ...m.map(q => q.body * q.h / H))) * H;
    return m.map(q => { const h = want / q.body, w = h * q.ratio; return { left: W / 2 - q.x * w, top: 0.86 * H - q.foot * h, width: w, height: h }; });
  }
  const api = { line, frame };
  if (typeof module !== 'undefined') module.exports = api; else root.Compare = api;
})(globalThis);
