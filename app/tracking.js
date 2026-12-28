// Pure functions over tracked frames. A frame is {t, p}: t in seconds, p = 33 points [x, y, visibility] or null,
// w = the same points in 3D as [x, y, z] metres, when the tracker gives them.
(function (root) {
  const SEEN = 0.5, HZ = [24, 25, 30, 50, 60, 100, 120, 240];

  // Pose at time t, blended between the two nearest tracked frames. Null when tracking has a gap there.
  function poseAt(frames, t, maxGap = 0.15) {
    if (!frames.length) return null;
    let lo = 0, hi = frames.length - 1;
    if (t <= frames[0].t) return frames[0].t - t < maxGap ? frames[0].p : null;
    if (t >= frames[hi].t) return t - frames[hi].t < maxGap ? frames[hi].p : null;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (frames[m].t <= t) lo = m; else hi = m; }
    const a = frames[lo], b = frames[hi], gap = b.t - a.t;
    if (!a.p || !b.p || gap > maxGap) { const n = t - a.t < b.t - t ? a : b; return Math.abs(n.t - t) < maxGap ? n.p : null; }
    const k = (t - a.t) / gap;
    return a.p.map((q, i) => q.map((v, j) => v + (b.p[i][j] - v) * k));
  }

  // Both hands hold the club, so a hidden hand is taken to be with the visible one.
  function hands(p) {
    const a = p[15], b = p[16];
    if (a[2] < 0.2 && b[2] < 0.2) return null;
    const k = a[2] ** 2 / (a[2] ** 2 + b[2] ** 2);
    return [a[0] * k + b[0] * (1 - k), a[1] * k + b[1] * (1 - k)];
  }

  // Feet stay planted for most of a swing, but the tracker lets a half-hidden foot slide about. Hold such a foot where it
  // usually is over a stretch of about one swing (len, in seconds of video), which still follows a drifting camera or a real
  // step. After the swing (until), when people walk off, it follows sooner. A clearly seen foot only loses its small jitter, so a lifting heel still shows. Changes the frames in place.
  function steady(frames, len, aspect, until = Infinity, setup = null) {
    const f = frames.filter(q => q.p); if (f.length < 5) return frames;
    const mid = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
    const tall = mid(f.map(q => Math.hypot((q.p[27][0] - q.p[11][0]) * aspect, q.p[27][1] - q.p[11][1]))) / 0.78 || 1;
    const rolling = (i, j, width) => { const v = f.map(q => q.p[i][j]); let a = 0, b = 0; return f.map(q => { while (f[a].t < q.t - width / 2) a++; while (b < f.length && f[b].t <= q.t + width / 2) b++; return mid(v.slice(a, b)); }); };
    // During the swing a hidden foot is not allowed to slide at all: it stays at one distance from the other, clear foot's toe,
    // which only moves if the camera does. Goes back before setup for as long as that toe had been planted there.
    const plant = (ids, other) => {
      if (mid(f.map(q => q.p[other][2])) < 0.9) return;
      const at = f.reduce((b, q, n) => Math.abs(q.t - setup) < Math.abs(f[b].t - setup) ? n : b, 0), O = [0, 1].map(j => rolling(other, j, len / 2));
      const away = n => Math.hypot((O[0][n] - O[0][at]) * aspect, O[1][n] - O[1][at]) / tall;
      let a = at; while (a > 0 && away(a - 1) < 0.015) a--;
      let b = at; while (b + 1 < f.length && f[b + 1].t <= until) b++;
      // Small shifts of that toe are its own, not the camera's, and once the ball is gone (about three quarters through) it may lift or turn.
      const last = f.reduce((k, q, n) => q.t <= setup + len * 0.75 ? n : k, at);
      const go = [0, 1].map(j => f.map((_, n) => { const k = Math.min(last, Math.max(a, n)); return (O[j][k] - O[j][at]) * Math.max(0, 1 - 0.015 / (away(k) || 1)); }));
      const fade = len / 5, side = q => Math.min(1, a ? Math.max(0, 1 - (f[a].t - q.t) / fade) : 1, b < f.length - 1 ? Math.max(0, 1 - (q.t - f[b].t) / fade) : 1);
      for (const i of ids) {
        const near = f.slice(a, b + 1).map((q, n) => ({ q: q.p[i], n: a + n })), still = near.filter(({ n }) => n <= at); // standing at address is when the tracker gets a half-hidden foot right
        const top = still.length > 4 ? still : [...near].sort((x, y) => y.q[2] - x.q[2]).slice(0, Math.max(5, near.length >> 1)); // or else where it was seen best
        const keep = [0, 1].map(j => mid(top.map(({ q, n }) => q[j] - go[j][n])));
        f.forEach((q, n) => { const k = side(q), p = q.p[i]; q.p[i] = [p[0] + (go[0][n] + keep[0] - p[0]) * k, p[1] + (go[1][n] + keep[1] - p[1]) * k, p[2]]; });
      }
    };
    for (const [ankle, heel, toe, knee] of [[27, 29, 31, 25], [28, 30, 32, 26]]) {
      const hidden = mid(f.map(q => q.p[ankle][2])) < 0.9;
      for (const i of [ankle, heel, toe]) {
        const long = [0, 1].map(j => rolling(i, j, hidden ? len * 2 : len)), quick = [0, 1].map(j => rolling(i, j, len / 5));
        const after = f.map(q => Math.min(1, Math.max(0, (q.t - until) / (len / 5)))), [X, Y] = [0, 1].map(j => long[j].map((x, n) => x + (quick[j][n] - x) * after[n]));
        f.forEach((q, n) => {
          const p = q.p[i], off = Math.hypot((p[0] - X[n]) * aspect, p[1] - Y[n]) / tall, u = hidden ? 0 : Math.min(1, Math.max(0, (off - 0.015) / 0.02)), k = u * u * (3 - 2 * u);
          q.p[i] = [X[n] + (p[0] - X[n]) * k, Y[n] + (p[1] - Y[n]) * k, p[2]];
        });
      }
      if (hidden && setup !== null) plant([ankle, heel, toe], ankle === 27 ? 32 : 31);
      if (hidden) for (const i of [ankle, heel, toe, knee]) { const v = mid(f.map(q => q.p[i][2])); for (const q of f) q.p[i] = [q.p[i][0], q.p[i][1], i === knee ? v : Math.min(v, SEEN - 0.01)]; } // always drawn the same way, instead of flickering between sure and unsure
      if (hidden) { const X = rolling(knee, 0, len / 6), Y = rolling(knee, 1, len / 6); f.forEach((q, n) => q.p[knee] = [X[n], Y[n], q.p[knee][2]]); }
    }
    calm(f, len, aspect, tall, until);
    return frames;
  }

  // The tracker's guess for each joint trembles from picture to picture even when the golfer is still. Fit a short line through the
  // neighbouring pictures, long enough to flatten the tremble. Where a joint really moves fast that line falls behind, so a
  // much shorter one takes over. Head, trunk and legs get the full effect; arms, which move fastest, only the short one.
  function calm(f, len, aspect, tall, until = Infinity) {
    const fit = (v, half) => f.map((q, n) => { // weighted straight line around each frame, read off at that frame
      let s = 0, sx = 0, sy = 0, xx = 0, xy = 0;
      for (const dir of [-1, 1]) for (let j = dir < 0 ? n : n + 1; j >= 0 && j < f.length; j += dir) {
        const d = f[j].t - q.t; if (Math.abs(d) >= half) break;
        const w = (1 - (d / half) ** 2) ** 2; s += w; sx += w * d; sy += w * v[j]; xx += w * d * d; xy += w * d * v[j];
      }
      const det = s * xx - sx * sx; return det > 1e-12 * s * s ? (sy * xx - sx * xy) / det : sy / s;
    });
    const clean = v => v.map((x, n) => n && n < v.length - 1 ? Math.max(Math.min(v[n - 1], v[n + 1]), Math.min(x, Math.max(v[n - 1], v[n + 1]))) : x); // drops one-picture spikes
    const run = (key, i, scale, unit) => {
      if (!f.every(q => q[key])) return;
      const arm = i > 12 && i < 23, raw = scale.map((_, j) => f.map(q => q[key][i][j]));
      const gap = (a, b) => Math.hypot(...scale.map((k, j) => (raw[j][a] - raw[j][b]) * k)) / unit;
      for (let n = 1; n < f.length - 1; n++) if (Math.min(gap(n, n - 1), gap(n, n + 1)) > Math.max(0.08, gap(n - 1, n + 1) * 1.5)) for (const v of raw) v[n] = (v[n - 1] + v[n + 1]) / 2; // leapt away and straight back
      const short = raw.map(v => fit(arm ? v : clean(v), len * 0.02)), long = arm ? short : raw.map(v => fit(clean(v), len * 0.1)), trend = arm ? short : raw.map(v => fit(clean(v), len * 0.05)); // a tremble cancels out of the trend, real movement does not
      f.forEach((q, n) => {
        const off = Math.hypot(...scale.map((k, j) => (trend[j][n] - long[j][n]) * k)) / unit, u = Math.min(1, Math.max(0, (off - 0.006) / 0.012)), k = u * u * (3 - 2 * u);
        q[key][i] = [...scale.map((_, j) => long[j][n] + (short[j][n] - long[j][n]) * k), ...q[key][i].slice(scale.length)];
      });
    };
    // An arm behind the body or behind the other arm is only guessed at, and the guess hops about. Where a joint is not clearly
    // seen, lead it along a steadier curve through the pictures where it was seen better. A clearly seen joint is left alone.
    const t = f.map(q => q.t), sure = [], half = Math.max(len * 0.07, (t.at(-1) - t[0]) / (t.length - 1) * 3.1);
    for (let i = 13; i < 23; i++) { const w = fit(f.map(q => q.p[i][2]), len * 0.05); f.forEach((q, n) => q.p[i] = [q.p[i][0], q.p[i][1], Math.min(1, Math.max(0, w[n]))]); sure[i] = f.map(q => q.p[i][2]); }
    const lead = (key, i, scale) => {
      if (!f.every(q => q[key]) || !sure[i].some(v => v < 0.9)) return; const G = glide(t, scale.map((k, j) => f.map(q => q[key][i][j] * k)), half, sure[i].map(v => 0.02 + v ** 4));
      f.forEach((q, n) => { const u = Math.min(1, Math.max(0, (0.92 - sure[i][n]) / 0.2)), k = u * u * (3 - 2 * u); q[key][i] = [...scale.map((c, j) => q[key][i][j] + (G[j][n] / c - q[key][i][j]) * k), ...q[key][i].slice(scale.length)]; });
    };
    // Both hands hold the club, so a hidden hand cannot be far from one that is clearly seen.
    const hold = () => { for (const q of f) { if (q.t > until) break; const p = q.p; for (const [a, b] of [[15, 16], [16, 15]]) { const u = Math.min(1, Math.max(0, (p[a][2] - p[b][2] - 0.1) / 0.15)), dx = (p[b][0] - p[a][0]) * aspect, dy = p[b][1] - p[a][1], d = Math.hypot(dx, dy) / tall, lim = 0.09; if (u && d > lim) { const k = 1 + ((lim + (d - lim) * 0.2) / d - 1) * u; p[b] = [p[a][0] + dx * k / aspect, p[a][1] + dy * k, p[b][2]]; } } } };
    hold();
    for (let i = 0; i < f[0].p.length; i++) { run('p', i, [aspect, 1], tall); run('w', i, [1, 1, 1], 1.7); if (i > 12 && i < 23) { lead('p', i, [aspect, 1]); lead('w', i, [1, 1, 1]); } }
    hold();
  }

  // Read each point off a smooth curve fitted through its neighbours (a weighted parabola), so shakes go but corners stay.
  // t: times. dims: [[x...], [y...], ...]. trust: how much each point counts. Points far off the curve are made to count less.
  function glide(t, dims, half, trust) {
    const mid = a => [...a].sort((x, y) => x - y)[a.length >> 1], N = t.length;
    const fit = (v, w8, n) => {
      const S = [0, 0, 0, 0, 0], Y = [0, 0, 0]; let s = 0;
      for (const dir of [-1, 1]) for (let j = dir < 0 ? n : n + 1; j >= 0 && j < N; j += dir) { const d = (t[j] - t[n]) / half; if (Math.abs(d) >= 1) break; let k = (1 - d * d) ** 2 * w8[j]; for (let i = 0; i < 5; i++) { S[i] += k; if (i < 3) Y[i] += k * v[j]; k *= d; } s++; }
      const [a, b, c, d, e] = S, det = a * (c * e - d * d) - b * (b * e - c * d) + c * (b * d - c * c);
      return s < 5 || det < 1e-7 * a ** 3 ? (a ? Y[0] / a : v[n]) : (Y[0] * (c * e - d * d) - b * (Y[1] * e - d * Y[2]) + c * (Y[1] * d - c * Y[2])) / det;
    };
    let w = trust;
    for (let i = 0; i < 2; i++) { const off = t.map((_, n) => Math.hypot(...dims.map(v => v[n] - fit(v, w, n)))), lim = Math.max(1e-4, mid(off) * 5); w = off.map((o, n) => trust[n] * (o < lim ? (1 - (o / lim) ** 2) ** 2 + 0.001 : 0.001)); }
    return dims.map(v => t.map((_, n) => fit(v, w, n)));
  }

  // The line the hands draw, for showing only: smooth, and gliding from one hand to the other when one is hidden.
  // Returns [t, x, y] for every frame, or null where the hands are lost.
  function handPath(frames, len, aspect) {
    const out = frames.map(() => null); let run = [];
    const finish = () => {
      const r = run; run = []; if (r.length < 2) return; const t = r.map(q => q.t), gap = (t.at(-1) - t[0]) / (t.length - 1), half = Math.max(len * 0.06, gap * 3.1);
      const k = r.map(q => { let s = 0, m = 0; for (const o of r) { const d = Math.abs(o.t - q.t) / (half * 1.5); if (d < 1) { s += (1 - d) * o.k; m += 1 - d; } } return s / m; });
      const [X, Y] = glide(t, [r.map((q, n) => (q.a[0] * k[n] + q.b[0] * (1 - k[n])) * aspect), r.map((q, n) => q.a[1] * k[n] + q.b[1] * (1 - k[n]))], half, t.map(() => 1));
      r.forEach((q, n) => out[q.n] = [q.t, X[n] / aspect, Y[n]]);
    };
    frames.forEach((q, n) => { const p = q.p; if (!p || !hands(p)) return finish(); const a = p[15], b = p[16]; run.push({ n, t: q.t, a, b, k: a[2] ** 2 / (a[2] ** 2 + b[2] ** 2) }); });
    finish(); return out;
  }

  // Frame rate from presentation times, snapped to a usual camera rate when close.
  function frameRate(times) {
    const d = times.slice(1).map((t, i) => t - times[i]).filter(x => x > 0.001).sort((a, b) => a - b);
    if (d.length < 3) return null;
    const f = 1 / d[d.length >> 1], near = HZ.reduce((a, b) => Math.abs(b - f) < Math.abs(a - f) ? b : a);
    return Math.abs(near - f) / near < 0.08 ? near : f;
  }

  // How far the tracking can be trusted. Percentages are of all frames looked at.
  function report(frames) {
    const n = frames.length || 1, got = frames.filter(f => f.p);
    const share = test => Math.round(100 * got.filter(f => test(f.p)).length / n);
    const seen = (p, ids) => ids.every(i => p[i][2] >= SEEN);
    const inside = q => q[0] > 0.01 && q[0] < 0.99 && q[1] > 0.01 && q[1] < 0.99;
    let jumps = 0;
    for (let i = 1; i < frames.length; i++) {
      const a = frames[i - 1], b = frames[i];
      if (a.p && b.p && b.t - a.t < 0.06) {
        const mid = p => [(p[23][0] + p[24][0]) / 2, (p[23][1] + p[24][1]) / 2], m = mid(a.p), k = mid(b.p);
        if (Math.hypot(m[0] - k[0], m[1] - k[1]) > 0.08) jumps++;
      }
    }
    return {
      found: share(() => true),
      body: share(p => seen(p, [11, 12, 23, 24])),
      legs: share(p => seen(p, [25, 27]) || seen(p, [26, 28])),
      oneHand: share(p => p[15][2] >= SEEN || p[16][2] >= SEEN),
      bothHands: share(p => seen(p, [15, 16])),
      inFrame: share(p => [0, 27, 28].every(i => inside(p[i]))),
      jumps
    };
  }

  // fps and sampled are per second of real life, so slow motion counts in full.
  function advice(r, view, fps, sampled) {
    const out = [];
    if (r.found < 95) out.push('Some frames have no skeleton. Film in brighter light, with nobody else in the picture.');
    if (r.inFrame < 90) out.push('Your head or feet leave the picture. Move the phone back.');
    if (r.jumps > 2) out.push('The skeleton jumps between places. Check it stays on you and not on someone behind you.');
    if (r.found >= 95 && r.oneHand < 80) out.push(`Your hands are often hidden or blurred. ${fps < 100 ? 'Film in slow motion, with' : 'Try brighter light, and keep'} the phone at hand height.`);
    if (view === 'dtl' && r.bothHands < 80) out.push('One arm is hidden behind the other for part of the swing. That is normal from this angle; film face-on to judge your arms.');
    if (fps < 100) out.push(`This video has about ${Math.round(fps)} frames a second, so the downswing covers only a few. Slow motion (120 or 240) shows far more.`);
    if (sampled < 100 && sampled < fps * 0.9) out.push('This clip is long, so some frames were skipped. Trim it closer to the swing and track again.');
    return out;
  }
  const verdict = r => r.found < 80 || r.inFrame < 60 || r.jumps > 8 ? 'poor'
    : r.found < 95 || r.body < 80 || r.inFrame < 90 || r.jumps > 2 ? 'fair' : 'good';

  const api = { SEEN, poseAt, hands, glide, handPath, steady, calm, frameRate, report, advice, verdict };
  if (typeof module !== 'undefined') module.exports = api; else root.Tracking = api;
})(globalThis);
