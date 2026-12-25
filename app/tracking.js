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

  const api = { SEEN, poseAt, hands, frameRate, report, advice, verdict };
  if (typeof module !== 'undefined') module.exports = api; else root.Tracking = api;
})(globalThis);
