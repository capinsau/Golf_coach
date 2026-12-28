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
  // ---- The rest of the flight. A golf ball flight (gravity, drag, lift from spin) seen by a phone behind it is fitted to the
  // points that were tracked, leaning on what golf shots are normally like, and then run on until the ball is back at the height it started from.
  // Meters and seconds. X right, Y up, Z away from the phone.
  function fly(q, size, start, far) { // q: the numbers being fitted. Returns places in the picture every STEP seconds until it lands, or until `far`.
    const [S, up, side, lift, bend, hy, lf, lz] = q, f = Math.exp(lf), z0 = f * 0.0427 / start.d * Math.exp(lz), out = [];
    let x = (start.x - size.w / 2) * z0 / f, y = (hy - start.y) * z0 / f, z = z0; const y0 = y;
    let vx = S * Math.cos(up) * Math.sin(side), vy = S * Math.sin(up), vz = S * Math.cos(up) * Math.cos(side), top = y;
    for (let n = 0; n <= 600; n++) {
      out.push([size.w / 2 + f * x / z, hy - f * y / z]); if ((n > 5 && y < y0) || (far && n * STEP > far) || z < 0.3) break; top = Math.max(top, y);
      const v = Math.hypot(vx, vy, vz), g = Math.hypot(vx, vz) || 1e-6, L = lift * v; // lift pushes square to the flight, bend pushes sideways
      const ax = -DRAG * v * vx - L * vy * vx / g + bend * v * vz, ay = -9.81 - DRAG * v * vy + L * g, az = -DRAG * v * vz - L * vy * vz / g - bend * v * vx;
      x += vx * STEP + ax * STEP * STEP / 2; y += vy * STEP + ay * STEP * STEP / 2; z += vz * STEP + az * STEP * STEP / 2; vx += ax * STEP; vy += ay * STEP; vz += az * STEP;
    }
    out.carry = Math.hypot(x, z - z0); out.top = top - y0; return out;
  }
  const STEP = 0.02, DRAG = 0.0046, at = (path, t) => { const k = Math.min(path.length - 1.001, Math.max(0, t / STEP)), i = Math.floor(k), u = k - i, a = path[i], b = path[i + 1] || a; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; };
  // pts: [{t: video seconds since the hit, x, y}] in pixels. start: {x, y, d}. land: optional {x, y} where the person says it comes down.
  // Returns {pts: the places after the last tracked one, off: how badly the tracked part fits, in pixels, slow: how many times the video is slowed}.
  function predict(pts, start, size, land) {
    if (pts.length < (land ? 3 : 6)) return null; const every = Math.max(1, Math.floor(pts.length / 24)), use = pts.filter((p, i) => i % every === 0 || i === pts.length - 1), big = Math.max(size.w, size.h), px = big / 640;
    const mean = [58, 0.27, 0, 0.0031, 0, size.h * 0.57, Math.log(big * 0.74), 0, 0], sd = [15, 0.12, 0.2, 0.0008, 0.0006, size.h * 0.06, 0.15, 0.25, 0.012]; let best = null;
    for (const slow of [1, 4, 8]) {
      const left = q => {
        const last = use.at(-1).t / slow + q[8], path = fly(q, size, start, land ? 0 : last + STEP), r = [];
        for (const p of use) { const a = at(path, p.t / slow + q[8]); r.push((a[0] - p.x) / px, (a[1] - p.y) / px); }
        for (let i = 0; i < 9; i++) r.push((q[i] - mean[i]) / sd[i]);
        if (land) { const e = path.at(-1); r.push((e[0] - land.x) / px, (e[1] - land.y) / px); } return r;
      }, cost = r => r.reduce((s, v) => s + v * v, 0);
      let q = [...mean]; q[2] = Math.atan2(use.at(-1).x - start.x, big * 0.74) * 0.5; let r = left(q), c = cost(r), damp = 0.01;
      for (let round = 0; round < 60; round++) {
        const J = q.map((v, i) => { const h = sd[i] * 1e-3, b = [...q]; b[i] += h; return left(b).map((e, k) => (e - r[k]) / h); }); let moved = false, gain = 0;
        for (let tries = 0; tries < 8 && !moved; tries++) {
          const A = J.map((a, i) => [...J.map((b, j) => a.reduce((s, v, k) => s + v * b[k], 0) * (i === j ? 1 + damp : 1)), -a.reduce((s, v, k) => s + v * r[k], 0)]), d = solve(A), b = q.map((v, i) => v + d[i]), rr = left(b), cc = cost(rr);
          if (cc < c) { gain = (c - cc) / c; q = b; r = rr; c = cc; damp = Math.max(1e-6, damp / 4); moved = true; } else damp *= 5;
        }
        if (!moved || gain < 1e-5) break;
      }
      if (!best || c < best.c) best = { c, q, r, slow };
    }
    const { q, r, slow } = best, path = fly(q, size, start), end = (path.length - 1) * STEP, last = pts.at(-1), t0 = last.t / slow + q[8], a = at(path, t0), gap = [last.x - a[0], last.y - a[1]], out = [];
    for (let t = t0 + 0.04; t < end + 0.04; t += 0.04) { const p = at(path, Math.min(t, end)), k = Math.max(0, 1 - (t - t0) / Math.max(0.2, (end - t0) * 0.6)); out.push({ t: (Math.min(t, end) - q[8]) * slow, x: p[0] + gap[0] * k, y: p[1] + gap[1] * k }); } // starts exactly where the tracking stopped
    return { pts: out, off: Math.sqrt(r.slice(0, use.length * 2).reduce((s, v) => s + v * v, 0) / use.length) * px, slow, q, carry: path.carry, top: path.top };
  }
  function solve(A) { // Gaussian elimination
    const n = A.length; for (let i = 0; i < n; i++) { let m = i; for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[m][i])) m = k; [A[i], A[m]] = [A[m], A[i]]; const v = A[i][i] || 1e-12; for (let k = i + 1; k < n; k++) { const f = A[k][i] / v; for (let j = i; j <= n; j++) A[k][j] -= f * A[i][j]; } }
    const x = Array(n).fill(0); for (let i = n - 1; i >= 0; i--) { let s = A[i][n]; for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j]; x[i] = s / (A[i][i] || 1e-12); } return x;
  }
  const api = { gray, moving, stride, follow, fly, predict };
  if (typeof module !== 'undefined') module.exports = api; else root.Flight = api;
})(globalThis);
