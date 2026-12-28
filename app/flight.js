// Follows the ball after it is hit. The ball is something small that is in one place now and was not there a few pictures ago
// or a few pictures later. Those spots are joined into the smoothest quick path that starts where the ball lay.
// Pictures here are {w, h, g: how white each pixel is}. Positions are in pixels.
(function (root) {
  function gray(img) { const { w, h, data } = img, g = new Uint8Array(w * h); for (let i = 0; i < g.length; i++) g[i] = Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]); return { w, h, g }; }
  // Small things in `now` that differ from both `before` and `after`, as [{x, y, peak, n: pixels, long: length over width}].
  function moving(before, now, after, max, floor = 11) {
    const { w, h } = now, d = new Uint8Array(w * h), out = [], seen = new Uint8Array(w * h);
    for (let i = 0; i < d.length; i++) { const a = now.g[i] - before.g[i], b = after ? now.g[i] - after.g[i] : a; if ((a > 0) === (b > 0)) d[i] = Math.min(255, Math.abs(a), Math.abs(b)); }
    const stack = [];
    for (let i = 0; i < d.length; i++) {
      if (d[i] < floor || seen[i]) continue; seen[i] = 1; stack.push(i);
      let n = 0, s = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0, peak = 0;
      while (stack.length) {
        const k = stack.pop(), x = k % w, y = (k - x) / w, v = d[k]; n++; s += v; sx += x * v; sy += y * v; xx += x * x * v; yy += y * y * v; xy += x * y * v; if (v > peak) peak = v;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const u = x + a, z = y + b, j = z * w + u; if (u >= 0 && z >= 0 && u < w && z < h && !seen[j] && d[j] >= floor) { seen[j] = 1; stack.push(j); } }
      }
      if (n < 2 || n > max || peak < floor + 5) continue;
      const x = sx / s, y = sy / s, a = xx / s - x * x, b = yy / s - y * y, c = xy / s - x * y, r = Math.sqrt((a - b) ** 2 / 4 + c * c), m = (a + b) / 2;
      out.push({ x, y, peak, n, long: Math.sqrt((m + r + 0.2) / Math.max(0.2, m - r + 0.2)) });
    }
    return out.sort((p, q) => q.peak * Math.sqrt(q.n) - p.peak * Math.sqrt(p.n)).slice(0, 160);
  }
  // Simulator screens flicker. Compare with pictures at the distance where the flicker is in step, so it cancels out.
  function stride(pics) {
    const cost = k => { let s = 0, n = 0; for (let i = 0; i + k < pics.length; i += 2) { const a = pics[i].g, b = pics[i + k].g; for (let j = 0; j < a.length; j += 37) { s += Math.abs(a[j] - b[j]); n++; } } return n ? s / n : 0; };
    return [3, 2, 4].reduce((a, b) => cost(b) < cost(a) * 0.7 ? b : a);
  }
  // spots[i]: what moved in the i-th picture after the hit (i from 1). start: {x, y, d} where the ball lay. Returns [{i, x, y}].
  function follow(spots, start, size) {
    // A fast ball can leave the picture while the slower club is still in it, so do not hold its short path against it.
    const worth = s => { if (s.w == null) { const x = s.x + s.v[0], y = s.y + s.v[1], out = size && (x < 0 || y < 0 || x > size.w || y > size.h); s.w = s.score + (out ? s.score / s.pts.length * Math.max(0, 7 - s.pts.length) : 0); } return s.w; };
    let live = [{ x: start.x, y: start.y, i: 0, v: null, score: 0, pts: [] }], best = null; const px = Math.max(2, start.d * 0.15);
    for (let i = 1; i < spots.length; i++) {
      const next = [];
      for (const s of live) {
        const k = i - s.i;
        if (k > (s.pts.length > 3 ? 4 : 3)) continue; next.push(s);
        for (const c of spots[i] || []) {
          const dx = (c.x - s.x) / k, dy = (c.y - s.y) / k, sp = Math.hypot(dx, dy); let side = 0, drop = 0;
          if (!s.v) { if (sp < start.d * 0.5 || sp > start.d * 16) continue; }
          else {
            const was = Math.hypot(...s.v), ux = s.v[0] / was, uy = s.v[1] / was, on = dx * ux + dy * uy; side = Math.abs(dx * uy - dy * ux);
            const first = s.pts.length === 1; if (on < was * (first ? 0.35 : 0.55) - px / k || on > was * (first ? 1.6 : 1.3) + px / k || side > was * (first ? 0.25 : 0.14) + px / k) continue;
            drop = Math.abs(on - was) / (was + px); side /= was + px;
          }
          next.push({ x: c.x, y: c.y, i, v: s.v && s.pts.length > 1 ? [s.v[0] * 0.4 + dx * 0.6, s.v[1] * 0.4 + dy * 0.6] : [dx, dy], score: s.score + 1 + Math.min(1, c.peak / 90) + 0.8 * Math.min(1, c.n / (0.5 * start.d ** 2)) - 0.12 * Math.min(6, Math.max(0, c.long - 5)) - side * 5 - drop * 0.8 - (k - 1) * 0.7, pts: [...s.pts, { i, x: c.x, y: c.y }] });
        }
      }
      next.sort((a, b) => b.score - a.score); live = next.slice(0, 400);
      for (const s of live) if (s.pts.length >= 3 && (!best || worth(s) > worth(best))) best = s;
    }
    const p = best ? best.pts : [];
    while (p.length > 3 && p.at(-1).i - p.at(-2).i > 2) p.pop(); // a last spot after a long gap is more likely something else
    return p;
  }
  const api = { gray, moving, stride, follow };
  if (typeof module !== 'undefined') module.exports = api; else root.Flight = api;
})(globalThis);
