// Finds the ball: a small round white thing near the ground that is there at the top of the swing and gone after impact.
// Pure functions over pictures {w, h, data: RGBA}. Positions and sizes are in pixels of that picture.
(function (root) {
  // How white each pixel is (the darkest of its colors, so grass and mats stay dark), summed so any box can be averaged at once.
  function prepare(img) {
    const { w, h, data } = img, W = w + 1, sum = new Float64Array(W * (h + 1)), white = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, v = Math.min(data[i], data[i + 1], data[i + 2]); white[y * w + x] = v; row += v; sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row; } }
    return { w, h, white, sum, data };
  }
  function box(m, x, y, r) { // total and area of a square around x, y
    const a = Math.max(0, Math.round(x - r)), b = Math.min(m.w, Math.round(x + r) + 1), c = Math.max(0, Math.round(y - r)), d = Math.min(m.h, Math.round(y + r) + 1), W = m.w + 1;
    return b <= a || d <= c ? [0, 0] : [m.sum[d * W + b] - m.sum[c * W + b] - m.sum[d * W + a] + m.sum[c * W + a], (b - a) * (d - c)];
  }
  // How much a spot stands out from what is around it.
  function contrast(m, x, y, d) { const [i, n] = box(m, x, y, d * 0.3), [a, p] = box(m, x, y, d * 0.75), [b, q] = box(m, x, y, d * 1.15); return n && q > p ? i / n - (b - a) / (q - p) : 0; }
  // The same, but every direction has to be darker, so shafts, lines and shoe edges do not count.
  function roundness(m, x, y, d) {
    const [i, n] = box(m, x, y, d * 0.3); if (!n) return 0; let low = 255;
    for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6, u = Math.round(x + Math.cos(a) * d * 0.95), v = Math.round(y + Math.sin(a) * d * 0.95); if (u < 0 || v < 0 || u >= m.w || v >= m.h) return 0; low = Math.min(low, i / n - m.white[v * m.w + u]); }
    return low;
  }
  const best = (m, x, y, d, reach) => { let b = { x, y, s: -1 }; for (let v = -reach; v <= reach; v++) for (let u = -reach; u <= reach; u++) { const s = contrast(m, x + u, y + v, d); if (s > b.s) b = { x: x + u, y: y + v, s }; } return b; };
  // Ball-like spots, strongest first. size: a rough ball width to look for.
  function spots(m, size) {
    const out = [];
    for (const k of [0.7, 0.9, 1.15, 1.5, 1.9, 2.4]) {
      const d = size * k, step = Math.max(1, Math.floor(d / 5));
      for (let y = Math.ceil(d); y < m.h - d; y += step) for (let x = Math.ceil(d); x < m.w - d; x += step) {
        if (contrast(m, x, y, d) < 30) continue;
        const p = best(m, x, y, d, step), r = roundness(m, p.x, p.y, d); if (r > 18 && r > p.s * 0.35) out.push({ x: p.x, y: p.y, d, s: p.s, r });
      }
    }
    out.sort((a, b) => b.s * b.d ** 0.5 - a.s * a.d ** 0.5);
    return out.filter((a, i) => !out.slice(0, i).some(b => Math.hypot(a.x - b.x, a.y - b.y) < Math.max(a.d, b.d)));
  }
  // before: ball still there. after: pictures from after it has gone. Returns the best spot that was there and is not any more.
  function find(before, after, size) {
    const list = spots(before, size).slice(0, 60).map(p => ({ ...p, left: Math.max(...after.map(m => best(m, p.x, p.y, p.d, Math.ceil(p.d * 0.8)).s)) / p.s })).filter(p => p.left < 0.45 && p.s >= 45);
    return list[0] || null;
  }
  // Is it still there? Follows a phone that is moving slightly. Changes spot in place when it is.
  function there(m, spot) {
    const p = best(m, spot.x, spot.y, spot.d, Math.ceil(spot.d * 0.4)), ok = p.s > spot.s * 0.5 && roundness(m, p.x, p.y, spot.d) > spot.r * 0.3;
    if (ok) { spot.x = p.x; spot.y = p.y; } return ok;
  }
  // Someone pointed at it: the most ball-like spot close by.
  function near(m, x, y, size, reach = size * 1.5) {
    const far = p => Math.hypot(p.x - x, p.y - y), s = spots(m, size).filter(p => far(p) < Math.max(reach, p.d * 1.2)); return s.sort((a, b) => b.s * (1 - far(b) / reach / 3) - a.s * (1 - far(a) / reach / 3))[0] || null;
  }
  // seen: [{t, ok}] in order. The last frame with the ball, once it stays away for good. Null when it never leaves, or was not steadily there.
  function leaves(seen) {
    let i = seen.length - 1; while (i >= 0 && !seen[i].ok) i--;
    return i < 1 || seen.length - 1 - i < 2 || seen.slice(0, i + 1).filter(q => q.ok).length < (i + 1) * 0.85 ? null : { last: seen[i].t, gone: seen[i + 1].t };
  }
  // How different the ball's own spot looks in one picture and in a later one, when only the ground is left. High when the club is on it.
  function covered(m, later, spot) {
    const r = Math.max(2, Math.round(spot.d * 0.45)); let s = 0, n = 0;
    for (let y = Math.max(0, spot.y - r); y <= Math.min(m.h - 1, spot.y + r); y++) for (let x = Math.max(0, spot.x - r); x <= Math.min(m.w - 1, spot.x + r); x++) { const i = (y * m.w + x) * 4; for (let c = 0; c < 3; c++) s += Math.abs(m.data[i + c] - later.data[i + c]); n += 3; }
    return n ? s / n : 0;
  }
  const api = { prepare, contrast, roundness, spots, find, near, there, leaves, covered };
  if (typeof module !== 'undefined') module.exports = api; else root.Ball = api;
})(globalThis);
