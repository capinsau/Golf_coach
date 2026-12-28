const $ = id => document.getElementById(id), B = globalThis.Ball, F = globalThis.Flight, v = $('v'), c = $('c'), g = c.getContext('2d');
// rest: the predicted part after the last tracked point, [{t, x, y}]. land: where the person says it comes down. full: show the whole path, whatever the time.
// ball: where it lay {x, y, r} and hit: the time it was struck. pts: [{t, x, y}] in the air. Places are parts of the picture, 0 to 1.
const st = { load: 0, fps: 30, shown: 0, busy: false, stop: false, ball: null, hit: null, pts: [], mode: null, aim: null, finish: true, land: null, rest: null, odd: false, high: false, full: false, color: '#ffe14d', url: null, out: null };
const RVFC = 'requestVideoFrameCallback' in HTMLVideoElement.prototype, wait = ms => new Promise(r => setTimeout(r, ms));
const fail = m => { $('err').textContent = m || ''; $('err').hidden = !m; };

// Move to time t and resolve with the time of the picture really shown there.
function seek(t) {
  return new Promise((ok, no) => {
    let done = false, id, seen;
    const end = x => { if (done) return; done = true; clearTimeout(late); v.removeEventListener('seeked', on); if (RVFC) v.cancelVideoFrameCallback(id); x == null ? no(new Error('seek')) : ok(x); };
    const on = () => RVFC ? setTimeout(() => end(seen ?? v.currentTime), 90) : end(v.currentTime);
    const late = setTimeout(() => end(null), 5000);
    const got = (_, m) => { seen = m.mediaTime; if (Math.abs(seen - t) < 1.5 / st.fps) end(seen); else if (!done) id = v.requestVideoFrameCallback(got); };
    if (RVFC) id = v.requestVideoFrameCallback(got);
    v.addEventListener('seeked', on); v.currentTime = Math.min(Math.max(t, 0), v.duration);
  });
}
async function findRate() {
  if (!RVFC) return 30; const times = []; let on = true;
  const f = (_, m) => { times.push(m.mediaTime); if (on) v.requestVideoFrameCallback(f); }; v.requestVideoFrameCallback(f); v.playbackRate = 0.25;
  try { await v.play(); await wait(1300); } catch {} on = false; v.pause();
  const d = times.slice(1).map((t, i) => t - times[i]).filter(x => x > 0.001).sort((a, b) => a - b); if (d.length < 3) return 30;
  const r = 1 / d[d.length >> 1], n = [24, 25, 30, 50, 60, 100, 120, 240].reduce((a, b) => Math.abs(b - r) < Math.abs(a - r) ? b : a); return Math.abs(n - r) / n < 0.08 ? n : r;
}

// ---- Drawing
function trace(x, W, H, t) { // the path up to time t: solid where the ball was seen, dashed where it is predicted
  if (st.hit == null || t < st.hit - 0.4 / st.fps) return;
  const till = l => l.filter(q => q.t <= t + 0.4 / st.fps), xy = q => [q.x * W, q.y * H], seen = [st.ball, ...till(st.pts)].map(xy), rest = st.finish && st.rest ? till(st.rest) : [], u = Math.max(W, H) / 1280; x.lineCap = x.lineJoin = 'round';
  const line = p => { x.beginPath(); x.moveTo(...p[0]); for (let i = 1; i < p.length - 1; i++) x.quadraticCurveTo(...p[i], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2); x.lineTo(...p.at(-1)); x.stroke(); };
  const both = p => { if (p.length < 2) return; x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 9 * u; line(p); x.strokeStyle = st.color; x.lineWidth = 5.5 * u; line(p); };
  if (rest.length) { x.setLineDash([13 * u, 13 * u]); both([seen.at(-1), ...rest.map(xy)]); x.setLineDash([]); }
  both(seen);
  if (rest.length && rest.length === st.rest.length) { const [a, b] = xy(rest.at(-1)); x.fillStyle = st.color; x.strokeStyle = 'rgba(0,0,0,.45)'; x.lineWidth = 2 * u; x.beginPath(); x.arc(a, b, 7 * u, 0, 7); x.fill(); x.stroke(); }
}
// Work out the rest of the flight from the tracked part, and fit it into the time that is left in the video.
function plan() {
  st.rest = null; if (st.hit == null || !st.pts.length) return; const W = v.videoWidth, H = v.videoHeight, last = st.pts.at(-1).t;
  const guess = land => F.predict(st.pts.map(q => ({ t: q.t - st.hit, x: q.x * W, y: q.y * H })), { x: st.ball.x * W, y: st.ball.y * H, d: st.ball.r * 2 * W }, { w: W, h: H }, land), own = guess(), p = st.land ? guess({ x: st.land.x * W, y: st.land.y * H }) : own;
  st.high = !!(st.land && own?.pts.length && st.land.y * H < own.pts.at(-1).y - H * 0.03); // well above where the ground meets the sky
  if (!p || p.pts.length < 2) return; // A net or a screen ends the flight early, or bends it. A long look at a real flight may stray a little more from the model.
  const seen = (last - st.hit) / p.slow; st.odd = seen < 0.35 || p.off / (Math.max(W, H) / 1280) > 1.2 + seen; const from = last - st.hit, long = p.pts.at(-1).t - from, k = Math.min(1, Math.max(1.5, v.duration - last - 0.3) / long, 6 / long);
  st.rest = p.pts.map(q => ({ t: last + (q.t - from) * k, x: q.x / W, y: q.y / H }));
}
function draw() {
  const W = c.width, H = c.height, u = Math.max(2, Math.min(W, H) / 200); g.clearRect(0, 0, W, H); trace(g, W, H, st.full || st.shown > v.duration - 2.5 / st.fps ? Infinity : st.shown);
  if (st.ball && (st.hit == null || st.shown <= st.hit + 0.4 / st.fps)) { g.strokeStyle = st.color; g.lineWidth = u; g.beginPath(); g.arc(st.ball.x * W, st.ball.y * H, Math.max(st.ball.r * W * 1.5, u * 4), 0, 7); g.stroke(); }
  if (st.mode === 'fix') for (const q of st.pts) { const on = Math.abs(q.t - st.shown) < 0.5 / st.fps; g.fillStyle = on ? '#fff' : 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(q.x * W, q.y * H, on ? u * 2.2 : u, 0, 7); g.fill(); }
  if (st.aim) { // a magnified view in the corner away from the finger
    const [x, y] = st.aim, R = Math.min(W, H) * 0.2, z = 4 * W / v.videoWidth, cx = x < 0.5 ? W - R - u * 3 : R + u * 3, cy = R + u * 3, s = R / z;
    g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip(); g.fillStyle = '#000'; g.fillRect(cx - R, cy - R, 2 * R, 2 * R); g.drawImage(v, x * v.videoWidth - s, y * v.videoHeight - s, 2 * s, 2 * s, cx - R, cy - R, 2 * R, 2 * R); g.restore();
    g.strokeStyle = '#fff'; g.lineWidth = u; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke(); g.strokeStyle = '#ff4d42'; g.lineWidth = u * 0.6;
    for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { g.beginPath(); g.moveTo(cx + a * R * 0.12, cy + b * R * 0.12); g.lineTo(cx + a * R * 0.5, cy + b * R * 0.5); g.stroke(); }
    g.beginPath(); g.arc(x * W, y * H, u * 3, 0, 7); g.stroke();
  }
}
function show(t) { if (Math.abs(t - st.shown) > 0.3 / st.fps) st.full = false; st.shown = t; $('now').textContent = t.toFixed(2) + ' s'; if (document.activeElement !== $('scrub') || !v.paused) $('scrub').value = 1000 * t / (v.duration || 1); draw(); }
if (RVFC) { const tick = (_, m) => { if (!st.busy) show(m.mediaTime); v.requestVideoFrameCallback(tick); }; v.requestVideoFrameCallback(tick); }
else { const tick = () => { if (!st.busy && v.currentTime !== st.shown) show(v.currentTime); requestAnimationFrame(tick); }; tick(); }
function fit() {
  if (!v.videoWidth) return; const wide = innerWidth >= 980, room = wide ? $('viewer').clientWidth - 32 : innerWidth, tall = innerHeight * (wide ? 0.78 : 0.62), w = Math.min(room, tall * v.videoWidth / v.videoHeight), h = w * v.videoHeight / v.videoWidth, d = Math.min(devicePixelRatio || 1, 3);
  $('box').style.width = w + 'px'; $('box').style.height = h + 'px'; c.width = Math.round(w * d); c.height = Math.round(h * d); draw();
}
addEventListener('resize', fit);

// ---- Steps
function view() {
  const has = st.hit != null; for (const id of ['prev', 'play', 'next', 'scrub', 'fix', 'again', 'del', 'cut', 'make', 'file']) $(id).disabled = st.busy; for (const e of document.querySelectorAll('fieldset input')) e.disabled = st.busy;
  $('work').hidden = !st.busy; $('s1').hidden = !v.videoWidth || st.busy || has; $('s2').hidden = $('s3').hidden = !has || st.busy; $('fixer').hidden = st.mode !== 'fix'; $('fix').setAttribute('aria-pressed', st.mode === 'fix'); $('fix').textContent = st.mode === 'fix' ? 'Done fixing' : 'Fix the trace'; $('landing').setAttribute('aria-pressed', st.mode === 'land'); $('landing').textContent = st.mode === 'land' ? 'Now press where it lands' : 'Move where it lands'; $('guess').hidden = !st.land; $('landing').disabled = st.busy || st.pts.length < 3 || !st.finish; $('fin').checked = st.finish;
  $('m4').textContent = st.rest ? (st.odd && !st.land ? 'The ball did not move like one in free flight. That is normal with a net or a simulator screen, so this part may look wrong.' : st.high ? 'That spot looks like it is up in the sky, so the ball seems to stop in mid air. Try lower down, near where the ground meets the sky, or use the app\'s guess.' : st.land ? 'The dashed line is worked out from the part the camera saw and the landing you set.' : 'The dashed line is a guess, worked out from the part the camera saw. It does not know about slopes, wind or the bounce.') : 'There are too few tracked points to work out the rest. Add more with Fix the trace, or set where it lands.';
  $('box').classList.toggle('pick', !st.busy && !!st.mode);
  $('make').disabled = st.busy || !st.pts.length; const [a, b] = range(); $('m3').textContent = !st.pts.length ? 'Add at least one point to the trace first.' : `${(b - a).toFixed(1)} s of video. Keep this page open while it is made.`; draw();
}
const busy = (on, m = '') => { st.busy = on; $('wm').textContent = m; $('wp').value = 0; view(); };
const changed = () => { plan(); if (st.out) URL.revokeObjectURL(st.out.url); st.out = null; $('dl').hidden = $('share').hidden = true; $('make').textContent = 'Export the video'; $('make').classList.add('main'); view(); };
function reset() { Object.assign(st, { ball: null, hit: null, pts: [], mode: 'ball', aim: null, finish: true, land: null, rest: null, full: false }); $('m1').textContent = 'Move to a moment before the hit when the ball is lying still and easy to see, then tap it on the video.'; changed(); }
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) openVideo(f); };
async function openVideo(f) { // also called by the app's own Open video button
  st.stop = true; const load = ++st.load; fail(); v.pause(); if (st.url) URL.revokeObjectURL(st.url); st.url = URL.createObjectURL(f);
  try { await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = no; v.src = st.url; v.load(); setTimeout(no, 20000); }); } catch { if (load === st.load) { $('viewer').hidden = true; fail('This browser cannot open that video. Chrome or Safari usually can. On a Samsung phone, turn off high-efficiency video in the camera settings.'); } return; }
  if (load !== st.load) return; $('viewer').hidden = false; $('intro').hidden = true; reset(); fit(); busy(true, 'Opening the video'); st.fps = await findRate(); if (load !== st.load) return;
  v.playbackRate = 1; try { show(await seek(0)); } catch {} busy(false);
}
const step = async n => { if (st.busy) return; v.pause(); const from = st.shown; st.busy = true; let t = from; try { t = await seek(from + (n + 0.4) / st.fps); } catch {} st.busy = false; show(t); };
$('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
$('scrub').oninput = e => { if (st.busy) return; v.pause(); v.currentTime = e.target.value / 1000 * v.duration; };
$('play').onclick = () => { if (st.busy) return; if (v.paused) { if (v.currentTime > v.duration - 0.1) v.currentTime = 0; v.play(); } else v.pause(); };
v.onplay = () => $('play').textContent = 'Pause'; v.onpause = () => $('play').textContent = 'Play';
$('stop').onclick = () => st.stop = true;
const place = e => { const r = $('box').getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
$('box').onpointerdown = e => { if (st.busy || !st.mode) return; v.pause(); $('box').setPointerCapture(e.pointerId); st.aim = place(e); draw(); };
$('box').onpointermove = e => { if (st.aim) { st.aim = place(e); draw(); } };
$('box').onpointercancel = () => { st.aim = null; draw(); };
$('box').onpointerup = e => {
  if (!st.aim) return; const [x, y] = place(e); st.aim = null; if (st.mode === 'ball') return find(x, y);
  if (st.mode === 'land') { st.land = { x, y }; st.mode = null; changed(); st.full = true; return draw(); }
  if (st.shown <= st.hit + 0.4 / st.fps) { $('m2').textContent = 'The ball has not been hit yet in this picture. Step forward first.'; return draw(); }
  st.pts = [...st.pts.filter(q => Math.abs(q.t - st.shown) > 0.5 / st.fps), { t: st.shown, x, y }].sort((a, b) => a.t - b.t); $('m2').textContent = 'Point set. Step on to check the next one.'; changed();
};
$('del').onclick = () => { st.pts = st.pts.filter(q => Math.abs(q.t - st.shown) > 0.5 / st.fps); changed(); };
$('cut').onclick = () => { st.pts = st.pts.filter(q => q.t <= st.shown + 0.4 / st.fps); changed(); };
$('fix').onclick = () => { st.mode = st.mode === 'fix' ? null : 'fix'; view(); }; $('again').onclick = () => reset();
$('fin').onchange = e => { st.finish = e.target.checked; if (!st.finish && st.mode === 'land') st.mode = null; changed(); st.full = true; draw(); }; $('landing').onclick = () => { v.pause(); st.mode = st.mode === 'land' ? null : 'land'; st.full = true; view(); }; $('guess').onclick = () => { st.land = null; changed(); st.full = true; draw(); };
$('col').onchange = e => { st.color = e.target.value; changed(); }; $('part').onchange = changed;

// ---- Finding the ball and following it
async function find(x, y) {
  const load = st.load, k = Math.min(1, 900 / Math.min(v.videoWidth, v.videoHeight)), W = Math.round(v.videoWidth * k), H = Math.round(v.videoHeight * k), el = document.createElement('canvas'), q = el.getContext('2d', { willReadFrequently: true }), size = Math.min(W, H) / 40, dt = 1 / st.fps, end = v.duration - 0.6 * dt, t0 = st.shown;
  const over = m => { busy(false); st.mode = 'ball'; $('m1').textContent = m; view(); }, gone = () => load !== st.load;
  // The ball lies still, so only a small patch around it is needed until it is hit.
  const side = Math.round(size * 16), px = Math.round(Math.min(W - side, Math.max(0, x * W - side / 2))), py = Math.round(Math.min(H - side, Math.max(0, y * H - side / 2)));
  const patch = () => { el.width = el.height = side; q.drawImage(v, px / k, py / k, side / k, side / k, 0, 0, side, side); return B.prepare({ w: side, h: side, data: q.getImageData(0, 0, side, side).data }); };
  const none = 'Nothing there looks like a ball. Move to a picture where it is clearly in view, and tap right on it.', first = patch(), spot = B.near(first, x * W - px, y * H - py, size, size * 2.5) || B.near(first, x * W - px, y * H - py, size / 2, size * 2.5) || { x: Math.round(x * W - px), y: Math.round(y * H - py), d: size * 0.6, s: 1, r: 99 }; // the club can hide it at address, so look again as it moves away
  
  st.ball = { x: (spot.x + px) / W, y: (spot.y + py) / H, r: spot.d / 2 / W }; st.mode = null; st.stop = false; busy(true, 'Waiting for the hit');
  try {
    // Look a few times a second for the last time it is there, then at every picture after that.
    const b = { ...spot }; let last = t0, from = t0;
    for (let t = t0; t < end; t += 0.2) { if (st.stop) return over('Stopped. Tap the ball to try again.'); const at = await seek(t + 0.4 * dt); if (gone()) return; 
      // The club can hide part of the ball at first. Once a clearly better ball shows in the same place, use that one.
      const m = patch(), full = [size, size / 2].map(z => B.near(m, b.x, b.y, z, Math.max(b.d, size * 0.6))).filter(p => p && p.s * p.d ** 0.5 > b.s * b.d ** 0.5 * 1.25).sort((p, q) => q.s * q.d ** 0.5 - p.s * p.d ** 0.5)[0];
      if (full) Object.assign(b, full); if (full || B.there(m, b)) last = at; $('wp').value = (t - t0) / (end - t0) * 0.4; }
    if (b.s < 55) return over(none);
    let hit = last; for (let i = 1; i <= Math.ceil(0.2 / dt) + 1 && last + i * dt < end; i++) { const at = await seek(last + (i + 0.4) * dt); if (gone()) return; if (B.there(patch(), b)) hit = at; else if (at - hit > 3.5 * dt) break; }
    if (hit > end - 3 * dt) return over('The ball never leaves in this video. Check that the shot is in it, then tap the ball again.');
    // Now the whole picture, to see where it goes.
    $('wm').textContent = 'Following the ball'; const pics = new Map(), spots = [[]], time = [hit], lead = 4, start = { x: b.x + px, y: b.y + py, d: b.d }; el.width = W; el.height = H;
    const whole = async i => { if (pics.has(i)) return pics.get(i); const want = hit + i * dt; if (want > end || want < 0) return null; const at = await seek(want + 0.4 * dt); q.drawImage(v, 0, 0, W, H); const p = F.gray({ w: W, h: H, data: q.getImageData(0, 0, W, H).data }); p.t = at; pics.set(i, p); return p; };
    const early = []; for (let i = -lead; i <= 8; i++) { const p = await whole(i); if (gone()) return; if (p) early.push(p); }
    const n = F.stride(early); let path = [], i = 1, stopAt = 60;
    for (;; stopAt += 60) {
      for (; i <= stopAt; i++) {
        if (st.stop) break; const now = await whole(i), after = await whole(i + n), before = await whole(i - n) || pics.get(Math.min(...pics.keys())); if (gone()) return; if (!now) break;
        spots[i] = F.moving(before, now, after, b.d ** 2 * 8); time[i] = now.t; pics.delete(i - n - 1); $('wp').value = 0.4 + 0.6 * Math.min(1, i / stopAt);
      }
      path = F.follow(spots, start, { w: W, h: H }); if (st.stop || i <= stopAt || stopAt >= 300 || !path.length || path.at(-1).i < stopAt - 6) break;
    }
    st.ball = { r: b.d / 2 / W, x: start.x / W, y: start.y / H }; st.hit = hit; st.pts = path.map(p => ({ t: time[p.i], x: p.x / W, y: p.y / H }));
  } catch (e) { console.error(e); if (!gone()) over('That video did not load properly. Try again.'); return; }
  try { await seek((st.pts.at(-1)?.t ?? st.hit) + 0.4 * dt); } catch {} if (gone()) return;
  busy(false); if (!st.pts.length) { st.mode = 'fix'; $('m2').textContent = 'The hit was found, but the ball could not be followed after it. Step forward and add points where you can see it.'; } else $('m2').textContent = `Followed the ball for ${st.pts.length} pictures. Play it and check that the solid line stays on the ball.`;
  changed(); if (st.odd) { st.finish = false; view(); } show(st.pts.at(-1)?.t ?? st.hit); st.full = true; draw();
}

// ---- Making the video: every picture is drawn with the trace and written to a new file
function range() { const all = document.querySelector('[name=part]:checked').value === 'all', d = v.duration || 0, done = st.finish && st.rest ? st.rest.at(-1).t : 0; if (all || st.hit == null) return [0, Math.max(d, done && done + 0.8)]; const last = st.pts.at(-1)?.t ?? st.hit; return [Math.max(0, st.hit - 2), Math.max(Math.min(d, Math.max(last, done) + 1.5), done && done + 0.8)]; }
async function codec(W, H) {
  const bitrate = Math.min(24e6, Math.round(W * H * st.fps * 0.13));
  for (const [kind, id] of [['avc', 'avc1.64002a'], ['avc', 'avc1.640033'], ['avc', 'avc1.4d002a'], ['avc', 'avc1.42002a'], ['vp9', 'vp09.00.41.08']]) {
    const cfg = { codec: id, width: W, height: H, bitrate, framerate: Math.round(st.fps), latencyMode: 'quality', ...(kind === 'avc' && { avc: { format: 'avc' } }) }; try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return [kind, cfg]; } catch {}
  }
  return null;
}
$('make').onclick = async () => {
  if (st.busy || !st.pts.length) return; changed(); fail(); v.pause(); st.mode = null; const load = st.load, back = st.shown, [a, z] = range(), k = Math.min(1, 1920 / Math.max(v.videoWidth, v.videoHeight)), W = Math.round(v.videoWidth * k / 2) * 2, H = Math.round(v.videoHeight * k / 2) * 2;
  st.stop = false; busy(true, 'Making the video'); let enc, bad;
  try {
    const use = globalThis.VideoEncoder && globalThis.Mp4Muxer && await codec(W, H); if (!use) { busy(false); return fail('This browser cannot make videos. Use an up-to-date Chrome, or Safari on iOS 16.4 or later.'); }
    const mux = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: use[0], width: W, height: H }, fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
    enc = new VideoEncoder({ output: (x, m) => mux.addVideoChunk(x, m), error: e => bad = e }); enc.configure(use[1]);
    const el = document.createElement('canvas'); el.width = W; el.height = H; const x = el.getContext('2d'), dt = 1 / st.fps, n = Math.floor((z - a) / dt - 0.5); let was = -1, count = 0;
    for (let i = 0; i <= n; i++) {
      if (st.stop || bad) break; const want = a + (i + 0.4) * dt, over = want > v.duration - 0.3 * dt; // past the end, hold the last picture while the path finishes
      const t = over ? was + dt : await seek(want); if (load !== st.load) { enc.close(); return; } if (t <= was) continue; was = t;
      x.drawImage(v, 0, 0, W, H); trace(x, W, H, t); const f = new VideoFrame(el, { timestamp: Math.round(t * 1e6), duration: Math.round(dt * 1e6) }); enc.encode(f, { keyFrame: count++ % 60 === 0 }); f.close();
      while (enc.encodeQueueSize > 6 && !bad) await wait(5); $('wp').value = i / n;
    }
    if (bad) throw bad; if (st.stop) enc.close();
    else {
      await enc.flush(); mux.finalize(); enc.close(); const d = new Date(), name = `ball-trace-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.mp4`, file = new File([mux.target.buffer], name, { type: 'video/mp4' });
      st.out = { url: URL.createObjectURL(file), file, count }; $('dl').href = st.out.url; $('dl').download = name; $('dl').textContent = `Download (${Math.max(0.1, file.size / 1e6).toFixed(1)} MB)`; $('dl').hidden = false; $('share').hidden = !navigator.canShare?.({ files: [file] }); $('make').textContent = 'Export again'; $('make').classList.remove('main');
    }
  } catch (e) { console.error(e); if (load === st.load) fail('The video could not be made. Try "Around the shot", or close other apps and try again.'); }
  if (load !== st.load) return; try { await seek(back + 0.4 / st.fps); } catch {} busy(false); show(back); if (st.out) $('m3').textContent = 'Your video is ready.';
};
$('share').onclick = () => navigator.share({ files: [st.out.file] }).catch(() => {});
globalThis.ballTrack = st; globalThis.ballOpen = openVideo; globalThis.ballPause = () => v.pause();
