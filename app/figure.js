// 3D figure. Across and up come from the video itself; only depth comes from the tracker's 3D guess,
// so the figure matches the picture from the camera's side and gets rougher as you turn it.
// Axes in metres: x to the right of the picture, y down, z away from the camera.
(function (root) {
  const mid = (a, b) => a.map((x, i) => (x + b[i]) / 2), median = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  // o: {aspect, slow, setup, view}. Returns {path: [{t, q: 33 points, h: hands}], ground}
  function build(frames, o) {
    const ok = frames.filter(f => f.p && f.w); if (ok.length < 3) return null;
    const k = o.aspect, ids = [11, 12, 23, 24, 25, 26, 27, 28];
    const spread = (pts, kx) => { const c = mid(pts[23], pts[24]); return ids.reduce((s, i) => s + Math.hypot((pts[i][0] - c[0]) * kx, pts[i][1] - c[1]), 0); };
    const size = median(ok.map(f => spread(f.w, 1) / (spread(f.p, k) || 1)));
    const near = t => ok.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a), S = near(o.setup ?? ok[0].t), c = mid(S.p[23], S.p[24]);
    const win = 0.035 * o.slow; // steadies depth, which jitters more than the rest
    let lo = 0; const raw = ok.map((f, n) => {
      while (ok[lo].t < f.t - win) lo++;
      const a = Math.min(lo, Math.max(0, n - 1)); let b = n; while (b + 1 < ok.length && (ok[b + 1].t <= f.t + win || b === n)) b++;
      return f.p.map((q, i) => { let s = 0; for (let j = a; j <= b; j++) s += ok[j].w[i][2]; return [(q[0] - c[0]) * k * size, (q[1] - c[1]) * size, s / (b - a + 1)]; });
    });
    // The line the hands draw is the same smooth one as on the video. It rides along as an extra point while the figure is levelled.
    const T = root.Tracking, t = ok.map(f => f.t), flat = T && T.handPath(ok, 1.3 * o.slow, k), deep = raw.map(q => (q[15][2] + q[16][2]) / 2), Z = T ? T.glide(t, [deep], Math.max(0.12 * o.slow, (t.at(-1) - t[0]) / (t.length - 1) * 4.1), t.map(() => 1))[0] : deep;
    raw.forEach((q, i) => { const l = flat?.[i], m = mid(q[15], q[16]); q.push(l ? [(l[1] - c[0]) * k * size, (l[2] - c[1]) * size, Z[i]] : [m[0], m[1], Z[i]]); });
    // A phone looking slightly down shows the farther foot higher. Level the feet using setup.
    const s = raw[ok.indexOf(S)], L = mid(s[29], s[31]), R = mid(s[30], s[32]), dz = L[2] - R[2], tilt = Math.abs(dz) > 0.15 ? Math.max(-0.5, Math.min(0.5, (L[1] - R[1]) / dz)) : 0, z0 = (L[2] + R[2]) / 2;
    for (const f of raw) for (const q of f) q[1] -= tilt * (q[2] - z0);
    // Down the line, depth runs along the target line, where a golfer stands close to upright at setup. A tilted phone makes them lean, so take that out.
    if (o.view === 'dtl') { const up = mid(s[11], s[12]), low = mid(L, R), lean = Math.max(-0.7, Math.min(0.7, (up[2] - low[2]) / ((up[1] - low[1]) || 1))), y0 = low[1]; for (const f of raw) for (const q of f) q[2] -= lean * (q[1] - y0) + low[2]; }
    const foot = mid(L, R), hs = raw.map(f => f.pop());
    return { foot, path: ok.map((f, i) => ({ t: f.t, q: raw[i], h: hs[i] })), ground: Math.max(...[29, 30, 31, 32].map(i => s[i][1])) + 0.03 };
  }
  // The figure at any moment, blended between frames. Null where the tracker had nobody for a while.
  function at(model, t, gap) {
    const a = model.path, n = a.length; let lo = 0, hi = n - 1; if (t <= a[0].t) return a[0].t - t < gap ? a[0].q : null; if (t >= a[hi].t) return t - a[hi].t < gap ? a[hi].q : null;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m].t <= t) lo = m; else hi = m; }
    const d = a[hi].t - a[lo].t, k = d ? (t - a[lo].t) / d : 0; if (d > gap) return Math.min(k, 1 - k) * d < gap / 2 ? a[k < 0.5 ? lo : hi].q : null;
    return a[lo].q.map((q, i) => q.map((x, j) => x + (a[hi].q[i][j] - x) * k));
  }
  // Move a figure so it stands where another one does.
  function onto(model, base) {
    const d = [base.foot[0] - model.foot[0], base.ground - model.ground, base.foot[2] - model.foot[2]], go = q => q.map((x, i) => x + d[i]);
    return { ...model, ground: base.ground, foot: base.foot, path: model.path.map(f => ({ t: f.t, q: f.q.map(go), h: go(f.h) })) };
  }
  // yaw turns the viewer around the golfer, pitch lifts the viewer up to straight above.
  function project(q, yaw, pitch) {
    const x = q[0] * Math.cos(yaw) + q[2] * Math.sin(yaw), z = q[2] * Math.cos(yaw) - q[0] * Math.sin(yaw);
    return [x, q[1] * Math.cos(pitch) - z * Math.sin(pitch), q[1] * Math.sin(pitch) + z * Math.cos(pitch)];
  }
  // Where to stand to see the golfer from `want`, given where the phone was. The target is to the right face-on for a right-hander.
  function turnFor(filmed, want, hand) { const s = hand === 'right' ? 1 : -1; return filmed === want ? 0 : (filmed === 'face' ? -1 : 1) * s * Math.PI / 2; }

  const hull = pts => { // outline around a set of points
    const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const half = list => { const h = []; for (const q of list) { while (h.length > 1 && turn(h.at(-2), h.at(-1), q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
    return [...half(p), ...half([...p].reverse())];
  };
  // v: {yaw, pitch, hand, filmed, now, colors: {lead, trail, path}, tint: one color for the whole golfer, bare: no ground}
  function paint(g, W, H, model, pts, v) {
    g.clearRect(0, 0, W, H); if (!model) return;
    const u = Math.min(H / 2.45, W / 1.75), up = v.pitch / (Math.PI / 2), cy = H * (0.5 + 0.04 * (1 - up)), px = q => { const [x, y, z] = project(q, v.yaw, v.pitch), f = 5 / (5 + z); return [W / 2 + x * u * f, cy + y * u * f, z, u * f]; };
    const line = (a, b, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); };
    // Ground, with the line to the target
    if (!v.bare) {
    const y = model.ground, way = v.filmed === 'face' ? [v.hand === 'right' ? 1 : -1, 0] : [0, 1], G = (a, b) => px([a * way[0] - b * way[1], y, a * way[1] + b * way[0]]);
    for (let i = -3; i <= 3; i++) { const n = i * 0.3; line(G(-0.9, n), G(0.9, n), 'rgba(255,255,255,.16)', W / 400); line(G(n, -0.9), G(n, 0.9), 'rgba(255,255,255,.16)', W / 400); }
    const tip = G(1.05, 0), b1 = G(0.93, 0.07), b2 = G(0.93, -0.07); line(G(0, 0), tip, 'rgba(255,255,255,.55)', W / 200); line(b1, tip, 'rgba(255,255,255,.55)', W / 200); line(b2, tip, 'rgba(255,255,255,.55)', W / 200);
    if (Math.abs(tip[0] - W / 2) > u * 0.4) { g.fillStyle = 'rgba(255,255,255,.8)'; g.font = `${Math.round(Math.max(W / 24, 11 * (v.dpr || 1)))}px "Hanken Grotesk", system-ui, sans-serif`; g.textAlign = tip[0] > W / 2 ? 'right' : 'left'; g.fillText('Target', Math.min(W - 4, Math.max(4, tip[0])), tip[1] + H * 0.045); }
    }
    const items = [], m = v.marks, done = model.path.filter(q => q.t <= v.now + 0.001 && (!m || (q.t >= m.setup - 0.001 && q.t <= m.finish + 0.001))), skip = Math.max(1, Math.floor(done.length / 220));
    const dots = done.filter((_, i) => i % skip === 0 || i === done.length - 1), pt = dots.map(q => px(q.h)), half = (a, b) => a.map((x, i) => (x + b[i]) / 2), n = pt.length - 1;
    for (let i = 0; i <= n && n; i++) { const b = pt[i], a = i ? half(pt[i - 1], b) : b, e = i < n ? half(b, pt[i + 1]) : b, old = m && v.now > m.top + 0.001 && dots[i].t <= m.top + 0.001; items.push([b[2], () => { g.strokeStyle = old ? `color-mix(in srgb, ${v.colors.path} 50%, #26302b)` : v.colors.path; g.lineWidth = W / 130; g.lineCap = 'round'; g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(b[0], b[1], e[0], e[1]); g.stroke(); }]); }
    if (pts) {
      const P = pts.map(px), skin = v.tint || '#e3b48f', cloth = v.tint || '#e9eee9', legs = v.tint || '#8fa597';
      const shade = (x0, y0, x1, y1, col) => { const s = g.createLinearGradient(x0, y0, x1, y1); s.addColorStop(0, `color-mix(in srgb, ${col}, #fff 22%)`); s.addColorStop(0.45, col); s.addColorStop(1, `color-mix(in srgb, ${col}, #000 38%)`); return s; };
      const ball = (q, r, col) => { const R = r * q[3]; g.fillStyle = shade(q[0] - R, q[1] - R, q[0] + R, q[1] + R, col); g.beginPath(); g.arc(q[0], q[1], R, 0, 7); g.fill(); };
      const ring = (q, r) => Array.from({ length: 14 }, (_, i) => [q[0] + Math.cos(i * Math.PI / 7) * r * q[3], q[1] + Math.sin(i * Math.PI / 7) * r * q[3]]);
      const solid = (list, col) => { const h = hull(list.flatMap(([q, r]) => ring(q, r))), xs = h.map(a => a[0]), ys = h.map(a => a[1]); g.fillStyle = shade(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), col); g.strokeStyle = 'rgba(6,24,14,.55)'; g.lineWidth = W / 420; g.lineJoin = 'round'; g.beginPath(); h.forEach((a, i) => g[i ? 'lineTo' : 'moveTo'](a[0], a[1])); g.closePath(); g.fill(); g.stroke(); };
      const limb = (a, b, ra, rb, col) => items.push([(P[a][2] + P[b][2]) / 2, () => solid([[P[a], ra], [P[b], rb]], col)]);
      const right = v.hand === 'right', cL = right ? v.colors.lead : v.colors.trail, cR = right ? v.colors.trail : v.colors.lead;
      items.push([(P[11][2] + P[12][2] + P[23][2] + P[24][2]) / 4, () => solid([[P[11], 0.065], [P[12], 0.065], [P[23], 0.085], [P[24], 0.085]], cloth)]);
      for (const [s, e, w, col] of [[11, 13, 15, cL], [12, 14, 16, cR]]) { limb(s, e, 0.058, 0.043, col); limb(e, w, 0.043, 0.03, col); items.push([P[w][2] - 0.01, () => ball(P[w], 0.043, skin)]); }
      for (const [h, n, a, heel, toe] of [[23, 25, 27, 29, 31], [24, 26, 28, 30, 32]]) { limb(h, n, 0.088, 0.062, legs); limb(n, a, 0.06, 0.042, legs); limb(heel, toe, 0.04, 0.036, v.tint || '#f4f4f0'); }
      const head = mid(pts[7], pts[8]), nose = pts[0], d = nose.map((x, i) => x - head[i]), len = Math.hypot(...d) || 1, brim = px(head.map((x, i) => x + d[i] / len * 0.17 - (i === 1 ? 0.045 : 0))), hd = px(head), neck = px(mid(pts[11], pts[12]));
      items.push([(hd[2] + neck[2]) / 2 + 0.03, () => solid([[neck, 0.05], [hd, 0.05]], skin)], [hd[2], () => ball(hd, 0.108, skin)], [(hd[2] + brim[2]) / 2 - 0.001, () => solid([[px(head.map((x, i) => x - (i === 1 ? 0.06 : 0))), 0.075], [brim, 0.035]], v.tint || '#fff')]);
      items.sort((a, b) => b[0] - a[0]).forEach(i => i[1]());
      if (up > 0.7) for (const [a, b, col] of [[23, 24, v.tint || '#fff'], [11, 12, v.tint || v.colors.path]]) { line(P[a], P[b], 'rgba(0,0,0,.6)', W / 45); line(P[a], P[b], col, W / 75); }
    } else items.forEach(i => i[1]());
  }
  const api = { build, at, onto, project, turnFor, paint, hull };
  if (typeof module !== 'undefined') module.exports = api; else root.Figure = api;
})(globalThis);
