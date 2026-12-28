// Finds the key positions in a tracked swing and measures them. Pure functions; frames are {t, p, w} as in tracking.js.
(function (root) {
  const T = typeof module !== 'undefined' ? require('./tracking.js') : root.Tracking;
  const NAMES = ['setup', 'top', 'impact', 'finish'];
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.min(a[2], b[2])];
  const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

  // Playing time between two moments, not counting frozen pictures (phones often hold the first frame of a slow-motion clip).
  function span(frames, a, b) {
    const d = frames.slice(1).map((q, i) => q.t - frames[i].t), most = 3 * median(d);
    return d.reduce((s, x, i) => s + (frames[i].t >= a - 1e-6 && frames[i + 1].t <= b + 1e-6 ? Math.min(x, most) : 0), 0);
  }

  // Positions come from the hands: up to the top, down to the ball, up to the finish.
  function find(frames, aspect, late = 0.04, rest = 0.05, { most = 0.05, drift = 0.02 } = {}) {
    const f = frames.filter(q => q.p && T.hands(q.p)), n = f.length;
    if (n < 12) return null;
    const w = Math.max(1, Math.round(n / 300));
    const smooth = a => a.map((_, i) => { let s = 0, k = 0; for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) { s += a[j]; k++; } return s / k; });
    const h = f.map(q => T.hands(q.p)), x = smooth(h.map(q => q[0] * aspect)), y = smooth(h.map(q => -q[1]));
    const v = smooth(x.map((_, i) => { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); return Math.hypot(x[b] - x[a], y[b] - y[a]) / (f[b].t - f[a].t || 1); }));
    // Impact: a deep dip with a high on both sides, passed at speed (a pause between two swings is deep but still).
    const pre = [], post = []; for (let i = 0; i < n; i++) pre[i] = Math.max(y[i], pre[i - 1] ?? -9); for (let i = n - 1; i >= 0; i--) post[i] = Math.max(y[i], post[i + 1] ?? -9);
    let imp = 0, best = 0; for (let i = 0; i < n; i++) { const s = Math.max(0, Math.min(pre[i], post[i]) - y[i]) * v[i]; if (s > best) { best = s; imp = i; } }
    for (let dir = -1, at = imp; dir < 2; dir += 2) for (let i = at; i >= 0 && i < n && y[i] <= y[at]; i += dir) if (y[i] < y[imp]) imp = i;
    const depth = Math.min(pre[imp], post[imp]) - y[imp];
    const torso = median(f.map(q => { const a = mid(q.p[11], q.p[12]), b = mid(q.p[23], q.p[24]); return Math.hypot((a[0] - b[0]) * aspect, a[1] - b[1]); }));
    if (depth < torso * 0.5) return null; // hands never went up, down and up again
    const climb = dir => { let best = imp; for (let i = imp; i >= 0 && i < n; i += dir) { if (y[i] > y[best]) best = i; else if (y[best] - y[imp] > depth * 0.6 && y[best] - y[i] > depth * 0.3) break; } return best; };
    const low = imp;
    // Top: the middle of the time the hands stay near their highest. The very highest frame can come well before the club turns round.
    const hi = climb(-1); let a = hi, b = hi; for (let i = hi; i >= 0 && y[hi] - y[i] < depth * rest * 3; i--) if (y[hi] - y[i] < depth * rest) a = i; for (let i = hi; i < imp && y[hi] - y[i] < depth * rest * 3; i++) if (y[hi] - y[i] < depth * rest) b = i;
    let top = hi; for (let i = a; i <= b; i++) if (Math.abs(f[i].t - (f[a].t + f[b].t) / 2) <= Math.abs(f[top].t - (f[a].t + f[b].t) / 2)) top = i;
    // The hands bottom out just before the club meets the ball, so move on a little while they stay low. Some golfers keep them low long after impact, hence the limit.
    const down = f[low].t - f[top].t; while (imp + 1 < n && y[imp + 1] - y[low] < depth * late && (imp === low || f[imp + 1].t - f[low].t <= down * most)) imp++;
    // Setup: the last still moment with the hands low, before the takeaway.
    let fast = 0; for (let i = top; i >= 0 && y[i] > y[imp] - depth; i--) fast = Math.max(fast, v[i]);
    let setup = top, still = false;
    for (let i = top; i >= 0; i--) { if (y[top] - y[i] > depth * 0.6 && v[i] < fast * 0.07 ) { setup = i; still = true; break; } }
    if (!still) { setup = 0; for (let i = 0; i < top; i++) if (y[top] - y[i] > depth * 0.6 && v[i] <= v[setup]) setup = i; }
    // In a slow takeaway the hands creep, or even pause, while the club is already moving. Go back to where they had been in one place for a while, if that is close by.
    if (still) for (let i = setup, j = i; i > 0 && f[setup].t - f[i].t < down; i--) { while (j > 0 && f[i].t - f[j].t < down * 0.5) j--; if (f[i].t - f[j].t < down * 0.5) break; if (Math.hypot(x[i] - x[j], y[i] - y[j]) < depth * drift) { setup = i; break; } }
    // Finish: the first settled moment once the hands are up again.
    const peak = Math.max(...v.slice(top, Math.min(n, imp + (imp - top) + 1))), end = climb(1); let fin = end, calm = false;
    for (let i = imp; i < n; i++) if (y[i] - y[imp] > depth * 0.6 && v[i] < peak * 0.12) { fin = i; calm = true; break; }
    const cut = setup < 4; // still moment is the very start of the clip, so the real setup was probably not filmed
    return { cut, setup: f[setup].t, top: f[top].t, impact: f[imp].t, finish: f[fin].t, unsure: [(!still || cut) && 'setup', !calm && 'finish'].filter(Boolean) };
  }

  // Middle value of the frames around t, to calm single-frame jitter.
  function around(frames, t, key = 'p') {
    const i = frames.reduce((b, q, k) => Math.abs(q.t - t) < Math.abs(frames[b].t - t) ? k : b, 0);
    const s = [i - 1, i, i + 1].map(k => frames[k]).filter(q => q && q[key] && Math.abs(q.t - t) < 0.15).map(q => q[key]);
    return s.length ? s[0].map((_, j) => [0, 1, 2].map(k => median(s.map(p => p[j][k])))) : null;
  }
  const deg = r => r * 180 / Math.PI;
  function bend(a, b, c, k) { // 0 = straight
    const u = [(a[0] - b[0]) * k, a[1] - b[1]], w = [(c[0] - b[0]) * k, c[1] - b[1]];
    return 180 - deg(Math.acos(Math.max(-1, Math.min(1, (u[0] * w[0] + u[1] * w[1]) / (Math.hypot(...u) * Math.hypot(...w) || 1)))));
  }
  // The tracker also estimates each joint in 3D (w, in metres). Rough, but it does not assume the golfer stood square to the camera.
  function bend3(a, b, c) {
    const u = a.map((x, i) => x - b[i]), w = c.map((x, i) => x - b[i]);
    return 180 - deg(Math.acos(Math.max(-1, Math.min(1, u.reduce((s, x, i) => s + x * w[i], 0) / (Math.hypot(...u) * Math.hypot(...w) || 1)))));
  }
  function turn3(p, q, l, r) { // how far the line between two joints turned, seen from above
    const yaw = w => deg(Math.atan2(w[l][2] - w[r][2], w[l][0] - w[r][0])), d = Math.abs(yaw(q) - yaw(p));
    return d > 180 ? 360 - d : d;
  }
  // Standing height in picture units, from the longest clear view of shin, thigh and trunk (77.9% of height, ankle to shoulder).
  function stature(frames, k) {
    const len = (a, b) => { const s = frames.filter(q => q.p).map(q => { const m = i => Array.isArray(i) ? mid(q.p[i[0]], q.p[i[1]]) : q.p[i], A = m(a), B = m(b); return Math.hypot((A[0] - B[0]) * k, A[1] - B[1]); }).sort((x, y) => x - y); return s[Math.floor(s.length * 0.9)] || 0; };
    return (Math.max(len(27, 25), len(28, 26)) + Math.max(len(25, 23), len(26, 24)) + len([23, 24], [11, 12])) / 0.779;
  }
  // Playback slower than life: compare the downswing with a usual one of about 0.27 s.
  const slowBy = m => [1, 2, 4, 8].reduce((a, b) => { const e = f => Math.abs(Math.log((m.impact - m.top) / f / 0.27)); return e(b) < e(a) ? b : a; });

  // o: {view, hand, aspect, height (inches), slow}. Distances in inches, angles in degrees.
  function measure(frames, m, o) {
    if (!(m.setup < m.top && m.top < m.impact)) return null;
    const k = o.aspect, S = around(frames, m.setup), U = around(frames, m.top), I = around(frames, m.impact);
    if (!S || !U || !I) return null;
    const inch = o.height / stature(frames, k), right = o.hand === 'right', way = right ? 1 : -1; // target (face-on) or ball (down the line) is to the right of the picture for right-handers
    const seen = (ps, ids) => ps.every(p => ids.every(i => p[i][2] >= T.SEEN));
    const dx = (p, a, b) => (mid(p[a], p[b])[0] - mid(S[a], S[b])[0]) * k * inch * way;
    const back = span(frames, m.setup, m.top), down = span(frames, m.top, m.impact);
    const out = { back: back / o.slow, down: down / o.slow, ratio: back / down };
    // Fast, blurred hands can fool the tracker while it still reports being sure. An arm that suddenly looks much shorter than at setup gives it away.
    const reach = (p, l) => { const [a, b, c] = l ? [11, 13, 15] : [12, 14, 16], d = (x, y) => Math.hypot((p[x][0] - p[y][0]) * k, p[x][1] - p[y][1]); return d(a, b) + d(b, c); }, near = (o.view === 'face') === right; // lead arm face-on, trail arm down the line
    out.lost = reach(I, near) < 0.8 * reach(S, near);
    const [S3, U3, I3] = [m.setup, m.top, m.impact].map(t => around(frames, t, 'w')), deep = S3 && U3 && I3;
    if (deep) Object.assign(out, { shoulderTurn: turn3(S3, U3, 11, 12), hipTurn: turn3(S3, U3, 23, 24) });
    if (o.view === 'face') {
      const [a, b, c] = right ? [11, 13, 15] : [12, 14, 16];
      const turn = (l, r) => { const g = p => (p[l][0] - p[r][0]); return deg(Math.acos(Math.max(-1, Math.min(1, g(U) / g(S))))); };
      Object.assign(out, {
        head: { top: dx(U, 7, 8), impact: dx(I, 7, 8), sure: true },
        hips: { top: dx(U, 23, 24), impact: dx(I, 23, 24), sure: seen([S, U, I], [23, 24]) },
        arm: { top: deep ? bend3(U3[a], U3[b], U3[c]) : bend(U[a], U[b], U[c], k), impact: deep ? bend3(I3[a], I3[b], I3[c]) : bend(I[a], I[b], I[c], k), sure: seen([U], [a, b, c]), sureImpact: seen([I], [a, b, c]) && !out.lost }
      });
      if (!deep) Object.assign(out, { shoulderTurn: turn(11, 12), hipTurn: turn(23, 24) });
      const hs = T.hands(S), mt = T.hands(around(frames, m.setup + (m.top - m.setup) * 0.5) || U);
      out.flipped = hs && mt ? (mt[0] - hs[0]) * way > 0.02 : false;
    } else {
      const spine = p => { const s = mid(p[11], p[12]), h = mid(p[23], p[24]); return deg(Math.atan2((s[0] - h[0]) * k * way, h[1] - s[1])); };
      Object.assign(out, {
        spine: { setup: spine(S), top: spine(U), impact: spine(I), sure: seen([S, U, I], [11, 12, 23, 24]) },
        // Room for the hands: how far the hand nearer the camera is in front of the knee nearer the camera, toward the ball.
        room: (() => { const [h, n] = right ? [16, 26] : [15, 25], gap = p => (p[h][0] - p[n][0]) * k * inch * way; return { setup: gap(S), impact: gap(I), knee: (I[n][0] - S[n][0]) * k * inch * way, sure: seen([S, I], [h, n]) && !out.lost }; })(),
        toBall: { top: dx(U, 23, 24), impact: dx(I, 23, 24), sure: seen([S, U, I], [23, 24]) }
      });
      out.flipped = out.spine.setup < -5;
    }
    // Shoulders and hips look wide from the front and narrow from behind the hands.
    const d = (a, b) => Math.hypot((a[0] - b[0]) * k, a[1] - b[1]), wide = (d(S[11], S[12]) + d(S[23], S[24])) / 2 / (d(mid(S[11], S[12]), mid(S[23], S[24])) || 1);
    out.wrongView = o.view === 'face' ? wide < 0.3 : wide > 0.5;
    return out;
  }
  // Casting check: the moments to look at. Level is when the lead forearm first comes level with the ground on the way down.
  // Late is 0.04 s before impact, only worth asking for in slow motion.
  function castTimes(frames, m, o) {
    const [e, w] = o.hand === 'right' ? [13, 15] : [14, 16];
    const q = frames.find(q => q.p && q.t > m.top && q.t < m.impact && q.p[w][1] >= q.p[e][1]);
    if (!q) return null;
    const out = { top: m.top, level: q.t }, late = m.impact - 0.04 * o.slow;
    if (o.fps * o.slow >= 100 && late > q.t) out.late = late;
    return out;
  }
  // Wrist angle held, from two points [x, y] marked on the shaft: 0 = shaft in line with the forearm, 90 = square to it.
  function hinge(p, hand, k, a, b) {
    const [e, w] = hand === 'right' ? [13, 15] : [14, 16], far = q => Math.hypot((q[0] - p[w][0]) * k, q[1] - p[w][1]);
    if (far(a) > far(b)) [a, b] = [b, a]; // from the grip outward, whichever was marked first
    return bend(p[e], p[w], [p[w][0] + b[0] - a[0], p[w][1] + b[1] - a[1]], k);
  }
  const api = { castTimes, hinge, NAMES, stature, span, find, measure, slowBy };
  if (typeof module !== 'undefined') module.exports = api; else root.Swing = api;
})(globalThis);
