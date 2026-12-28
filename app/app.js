import { FilesetResolver, PoseLandmarker } from './lib/vision_bundle.js';

// The pose library reports usage statistics to Google; keep everything on this device instead.
const send = globalThis.fetch.bind(globalThis);
globalThis.fetch = (u, o) => /odml\.pa\.googleapis\.com/.test(u?.url ?? u) ? Promise.resolve(new Response('')) : send(u, o);

const T = globalThis.Tracking, S = globalThis.Swing, C = globalThis.Coach, H = globalThis.History, F = globalThis.Figure, P = globalThis.Compare, B = globalThis.Ball, $ = id => document.getElementById(id);
const v = $('v'), c = $('c'), g = c.getContext('2d');
const MAX_FRAMES = 700;
const RED = '#ff5a4f', BLUE = '#3fc6ff', LIME = '#d9f25c';
const state = { frames: [], fps: 30, from: 0, to: 0, busy: false, stop: false, body: true, path: true, shown: 0, url: null, load: 0 };

// ---- Settings, remembered on this device
const OPTS = {
  view: ['Camera angle', [['face', 'Face-on'], ['dtl', 'Down the line']]],
  hand: ['You swing', [['right', 'Right-handed'], ['left', 'Left-handed']]],
  model: ['Tracking', [['full', 'Standard'], ['heavy', 'Finer, slower']]]
};
const set = { view: 'face', hand: 'right', model: 'full', height: 70 };
try { const s = JSON.parse(localStorage.getItem('swing-settings') || '{}'); for (const k in OPTS) if (OPTS[k][1].some(o => o[0] === s[k])) set[k] = s[k]; if (s.height >= 48 && s.height <= 84) set.height = s.height; } catch {}
const save = () => { try { localStorage.setItem('swing-settings', JSON.stringify(state.mine || set)); } catch {} };
const seg = (name, list, cur) => list.map(([val, label]) => `<label><input type="radio" id="${name}-${val}" name="${name}" value="${val}"${val === cur ? ' checked' : ''}><span>${label}</span></label>`).join('');
$('sets').innerHTML = Object.entries(OPTS).map(([k, [title, list]]) => `<fieldset><legend>${title}</legend><div class="seg">${seg(k, list, set[k])}</div></fieldset>`).join('');
$('speeds').innerHTML = seg('speed', [['1', 'Full'], ['0.5', '½'], ['0.25', '¼'], ['0.125', '⅛']], '0.25');
$('sets').addEventListener('change', e => {
  set[e.target.name] = e.target.value; if (state.mine && e.target.name === 'model') state.mine.model = set.model;
  if (e.target.name === 'hand') state.cast = null;
  if (/hand|view/.test(e.target.name)) view3.yaw = view3.pitch = 0;
  save(); guide(); draw(); if (state.frames.length) { showReport(); showNumbers(); }
});

// ---- Tabs. My swings takes the whole page, so the video is out of sight there.
const TABS = ['video', 'coach', 'numbers', 'ball', 'swings'];
async function tab(n) {
  if (n === 'swings') { endTour(); v.pause(); for (let i = 0; i < 80 && state.busy; i++) await wait(100); } else sPause();
  document.body.dataset.tab = n; for (const t of TABS) { $('p-' + t).hidden = t !== n; $('tab-' + t).setAttribute('aria-selected', t === n); $('tab-' + t).tabIndex = t === n ? 0 : -1; }
  if (n !== 'swings') fit();
}
const tabsReady = () => { const none = $('meas').hidden; $('tab-coach').disabled = $('tab-numbers').disabled = $('tab-ball').disabled = none; if (none && /coach|numbers|ball/.test(document.body.dataset.tab)) tab('video'); };
const pick = async t => { if (document.body.dataset.tab === t) return; const done = tab(t), y = $('tabs').parentElement.getBoundingClientRect().top; if (y < 0 || t === 'swings') scrollTo({ top: t === 'swings' ? 0 : scrollY + y }); await done; };
for (const t of TABS) $('tab-' + t).onclick = () => pick(t);
$('tabs').onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d) return; e.preventDefault(); const l = TABS.filter(t => !$('tab-' + t).disabled), t = l[(l.indexOf(document.body.dataset.tab) + d + l.length) % l.length]; tab(t); $('tab-' + t).focus(); };
// Swipe sideways on the sections: to the left for the next one, to the right for the one before.
{
  const area = $('tabs').parentElement, calm = matchMedia('(prefers-reduced-motion: reduce)'); let s = null;
  const beside = d => { const l = TABS.filter(t => !$('tab-' + t).disabled); return l[l.indexOf(document.body.dataset.tab) + d]; };
  const move = x => { if (!calm.matches) s.panel.style.transform = x ? `translateX(${x}px)` : ''; };
  const back = x => { s.panel.style.transform = ''; if (x && !calm.matches) s.panel.animate([{ transform: `translateX(${x}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' }); };
  area.addEventListener('touchstart', e => {
    if (s) { back(0); s = null; } const p = e.touches[0];
    // Leave alone: things that are dragged themselves, a zoomed page, and the screen edge, where phones have their own back swipe.
    if (e.touches.length > 1 || (globalThis.visualViewport?.scale ?? 1) > 1.05 || p.clientX < 24 || p.clientX > innerWidth - 24 || e.target.closest('#sfig,#castc,#ballc,video,svg[role],.sbox,input:not([type=radio]):not([type=checkbox]),textarea,select')) return;
    s = { x: p.clientX, y: p.clientY, at: e.timeStamp, on: false, panel: $('p-' + document.body.dataset.tab) };
  }, { passive: true });
  area.addEventListener('touchmove', e => {
    if (!s) return; const p = e.touches[0], dx = p.clientX - s.x, dy = p.clientY - s.y;
    if (!s.on) { if (Math.hypot(dx, dy) < 10) return; if (Math.abs(dx) < Math.abs(dy) * 1.5) { s = null; return; } s.on = true; }
    s.dx = dx; move(beside(dx < 0 ? 1 : -1) ? dx * 0.6 : dx * 0.15);
  }, { passive: true });
  const end = async e => {
    if (!s) return; const { dx = 0, on, at } = s, d = dx < 0 ? 1 : -1, to = beside(d), quick = Math.abs(dx) / Math.max(1, e.timeStamp - at) > 0.4;
    if (!on || e.type === 'touchcancel' || !to || Math.abs(dx) < (quick ? 40 : area.clientWidth * 0.28)) { back(on ? dx * (to ? 0.6 : 0.15) : 0); s = null; return; }
    back(0); s = null; await pick(to); if (!calm.matches) $('p-' + to).animate([{ transform: `translateX(${d * 60}px)`, opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' });
  };
  area.addEventListener('touchend', end); area.addEventListener('touchcancel', end);
}
const ICON = { Play: 'M7 4.5v15L20 12z', Pause: 'M6.500 5h4v14h-4zM13.500 5h4v14h-4z'.replaceAll('.500', '.5') };
const playing = (id, on) => { const n = on ? 'Pause' : 'Play'; $(id).setAttribute('aria-label', n); $(id).querySelector('path').setAttribute('d', ICON[n]); };

// ---- Filming guide, seen from above with the target at the top
function guide() {
  const right = set.hand === 'right', face = set.view === 'face';
  const X = x => right ? x : 300 - x;            // mirror for left-handers
  const phone = face ? [X(262), 140, right ? -90 : 90] : [X(122), 236, 0];
  const cone = face ? `${X(252)},140 ${X(70)},72 ${X(70)},208` : `${X(122)},226 ${X(62)},60 ${X(182)},60`;
  $('plan').innerHTML = `
    <polygon points="${cone}" fill="#fff" opacity=".14"/>
    <path d="M${X(158)} 212V34" stroke="#fff" stroke-width="2" stroke-dasharray="5 6"/>
    <path d="M${X(158)} 34V8" stroke="#fff" stroke-width="2.5"/><path d="M${X(158)} 8l${right ? 20 : -20} 7l${right ? -20 : 20} 7z" fill="#ff5a4f"/>
    <text x="${X(right ? 184 : 184)}" y="24" fill="#fff" font-size="15" text-anchor="${right ? 'start' : 'end'}">Target</text>
    <ellipse cx="${X(92)}" cy="116" rx="17" ry="7" fill="#0c100e"/><ellipse cx="${X(92)}" cy="164" rx="17" ry="7" fill="#0c100e"/>
    <ellipse cx="${X(84)}" cy="140" rx="17" ry="33" fill="#6cd19a"/>
    <path d="M${X(88)} 113L${X(120)} 137M${X(88)} 167L${X(120)} 143" stroke="#e8b48f" stroke-width="8" stroke-linecap="round"/>
    <circle cx="${X(99)}" cy="140" r="13" fill="#5a3a26"/><path d="M${X(120)} 140H${X(150)}" stroke="#dfe6e1" stroke-width="3"/>
    <circle cx="${X(158)}" cy="140" r="4.5" fill="#fff"/>
    <g transform="translate(${phone[0]} ${phone[1]}) rotate(${phone[2]})"><rect x="-15" y="-6" width="30" height="12" rx="3" fill="#111" stroke="#fff" stroke-width="2"/></g>
    <text x="${face ? X(262) : X(122) + (right ? 24 : -24)}" y="${face ? 176 : 241}" fill="#fff" font-size="15" text-anchor="${face ? 'middle' : right ? 'start' : 'end'}">Phone</text>`;
  $('gh').textContent = face ? 'Film from in front of you' : 'Film from behind your hands';
  $('gl').innerHTML = [face ? 'Point the phone at your chest, square to the target line.' : 'Point the phone at the target, in line with your hands.',
    'Rest it at hand height so it stays still.', 'Keep your head, feet and full arm swing in the picture.', 'Use slow motion if you can, in good light.'].map(s => `<li>${s}</li>`).join('');
}

// ---- Drawing
let fitW = 0;
function fit() {
  const wide = $('box').parentElement.clientWidth; if (!v.videoWidth || !wide) return; fitW = wide;
  const r = v.videoWidth / v.videoHeight, full = Math.min(wide, 1000), on = threeOn(), two = on && r < 0.8; // upright videos leave room for the figure beside them
  const w = Math.min(two ? (full - 24) / 2 : full, Math.max(260, innerHeight * (innerWidth >= 980 ? 0.46 : 0.58)) * r), fh = two ? w / r : Math.min(full * 0.9, innerHeight * 0.5), fw = two ? w : Math.min(full - 24, fh);
  $('box').parentElement.classList.toggle('two', two); $('box').parentElement.classList.toggle('stack3', on && !two); $('fig').hidden = $('figbar').hidden = !on;
  $('box').style.width = w + 'px'; $('box').style.height = w / r + 'px';
  const d = Math.min(devicePixelRatio || 1, 3); c.width = Math.round(w * d); c.height = Math.round(w / r * d);
  $('fig').style.width = fw + 'px'; $('fig').style.height = fh + 'px'; $('fig').width = Math.round(fw * d); $('fig').height = Math.round(fh * d);
  draw();
}
// ---- 3D figure
const view3 = { on: true, yaw: 0, pitch: 0 }; try { view3.on = localStorage.getItem('swing-3d') !== 'off'; } catch {}
let model3 = null, key3 = [];
const has3 = () => state.frames.length > 2 && !state.busy && state.steadied && !!state.marks, threeOn = () => view3.on && !state.tour && has3() && !!get3();
function get3() {
  const key = [state.frames, state.slow, state.marks?.setup, set.view]; if (key.some((x, i) => x !== key3[i])) { key3 = key; model3 = F.build(state.frames, { aspect: aspect(), slow: state.slow || 1, setup: state.marks?.setup, view: set.view }); }
  return model3;
}
function draw3() {
  if ($('fig').hidden) return;
  F.paint($('fig').getContext('2d'), $('fig').width, $('fig').height, get3(), get3() && F.at(get3(), state.shown, 0.15), { ...view3, hand: set.hand, filmed: set.view, now: state.shown, marks: state.marks, dpr: Math.min(devicePixelRatio || 1, 3), colors: { lead: RED, trail: BLUE, path: LIME } });
  const up = view3.pitch > 1.5, is = n => up ? n === 'up' : view3.pitch === 0 && n !== 'up' && Math.abs(view3.yaw - F.turnFor(set.view, n, set.hand)) < 0.01;
  for (const b of $('figv').children) b.setAttribute('aria-pressed', is(b.dataset.v));
  $('fign').textContent = up ? 'Yellow line: shoulders. White line: hips.' : is(set.view) ? 'Drag to turn it.' : 'Depth is a guess from one camera, so this side is rough.';
}
function show3() { $('t3d').hidden = !has3() || !get3(); $('t3d').setAttribute('aria-pressed', view3.on); fit(); }
$('t3d').onclick = () => { view3.on = !view3.on; try { localStorage.setItem('swing-3d', view3.on ? 'on' : 'off'); } catch {} show3(); };
$('figv').onclick = e => { const n = e.target.dataset.v; if (!n) return; view3.pitch = n === 'up' ? Math.PI / 2 : 0; view3.yaw = F.turnFor(set.view, n === 'up' ? 'face' : n, set.hand); draw3(); };
$('fig').onpointerdown = e => { $('fig').setPointerCapture(e.pointerId); view3.drag = [e.clientX, e.clientY]; };
$('fig').onpointermove = e => {
  if (!view3.drag) return; const [x, y] = view3.drag; view3.drag = [e.clientX, e.clientY]; view3.yaw -= (e.clientX - x) * 0.012;
  if (e.pointerType === 'mouse') view3.pitch = Math.min(Math.PI / 2, Math.max(0, view3.pitch + (e.clientY - y) * 0.01)); draw3();
};
$('fig').onpointerup = $('fig').onpointercancel = () => view3.drag = null;
$('fig').onkeydown = e => { const s = { ArrowLeft: 1, ArrowRight: -1 }[e.key]; if (s) { e.preventDefault(); e.stopPropagation(); view3.yaw += s * 0.15; draw3(); } };
function draw() { g.clearRect(0, 0, c.width, c.height); paint(g, c.width, c.height, state.shown, state); if (state.tour?.show) mark(g, c.width, c.height, state.tour.show, state.shown); ringBall(); draw3(); }
// The hands' line is worked out once for each set of frames.
const lines = new WeakMap();
function handLine(f, m, ratio) {
  const len = m?.finish > m?.setup ? m.finish - m.setup : Math.max(1, (f.at(-1).t - f[0].t) / 3), key = [f.length, len.toFixed(2), state.steadied, state.calmed, state.busy && f === state.frames].join(), had = lines.get(f); if (had?.key === key) return had.line;
  const line = T.handPath(f, len, ratio); lines.set(f, { key, line }); return line;
}
// How tall the golfer stands in the picture, as a share of its height.
const talls = new WeakMap();
function tall(f) {
  const had = talls.get(f); if (had?.n === f.length) return had.x;
  const l = f.filter(q => q.p).map(({ p }) => (p[27][1] + p[28][1] - p[7][1] - p[8][1]) / 2).sort((a, b) => a - b), x = l[Math.floor(l.length * 0.8)] || 0.5; talls.set(f, { n: f.length, x }); return x;
}
// The golfer in the same solid shapes as the 3D figure, but slimmer and see-through. What the camera cannot see fades instead of guessing out loud.
function body(g, W, H, p, tall, right) {
  const k = tall / 1.6, P = p.map(q => [q[0] * W, q[1] * H]), shape = parts => {
    const path = new Path2D(); for (const part of parts) { Figure.hull(part.flatMap(([q, r]) => Array.from({ length: 16 }, (_, i) => [q[0] + Math.cos(i * Math.PI / 8) * r * k, q[1] + Math.sin(i * Math.PI / 8) * r * k]))).forEach((a, i) => path[i ? 'lineTo' : 'moveTo'](...a)); path.closePath(); } return path;
  };
  const put = (parts, col, alpha) => {
    const path = shape(parts), xs = parts.flat().map(([q]) => q[0]), ys = parts.flat().map(([q]) => q[1]), s = g.createLinearGradient(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys) + 1);
    s.addColorStop(0, `color-mix(in srgb, ${col}, #fff 25%)`); s.addColorStop(0.5, col); s.addColorStop(1, `color-mix(in srgb, ${col}, #000 22%)`);
    g.globalAlpha = alpha * 0.5; g.strokeStyle = '#06180e'; g.lineWidth = Math.max(1, k * 0.012); g.lineJoin = 'round'; g.stroke(path); g.globalAlpha = alpha; g.fillStyle = s; g.fill(path);
  };
  const seen = ids => { const x = Math.min(1, Math.max(0, (Math.min(...ids.map(i => p[i][2])) - 0.3) / 0.45)); return x * x * (3 - 2 * x); };
  g.save(); g.setLineDash([]);
  put([[[P[11], 0.03], [P[12], 0.03], [P[23], 0.035], [P[24], 0.035]]], '#e9eee9', 0.32);
  const legs = [[23, 25, 27, 29, 31], [24, 26, 28, 30, 32]].map(l => ({ l, s: seen(l) })).sort((a, b) => a.s - b.s);
  for (const { l: [h, n, a, heel, toe], s } of legs) put([[[P[h], 0.04], [P[n], 0.032]], [[P[n], 0.032], [P[a], 0.024]], [[P[a], 0.024], [P[heel], 0.022]], [[P[heel], 0.022], [P[toe], 0.02]]], '#e9eee9', 0.3 + 0.5 * s);
  const arms = [[11, 13, 15, right ? RED : BLUE], [12, 14, 16, right ? BLUE : RED]].map(l => ({ l, s: seen(l.slice(0, 3)) })).sort((a, b) => a.s - b.s);
  for (const { l: [sh, e, w, col], s } of arms) put([[[P[sh], 0.036], [P[e], 0.028]], [[P[e], 0.028], [P[w], 0.021]]], col, 0.18 + 0.7 * s);
  g.globalAlpha = 0.9; g.beginPath(); g.arc((P[7][0] + P[8][0]) / 2, (P[7][1] + P[8][1]) / 2, k * 0.115, 0, 7); g.lineWidth = Math.max(2, k * 0.018); g.strokeStyle = '#fff'; g.stroke();
  g.restore();
}
// opt: {body, path}, plus {frames, hand, marks} for a swing other than the open one
function paint(g, W, H, now, opt) {
  const u = Math.max(2, Math.min(W, H) / 130), f = opt.frames || state.frames;
  if (opt.path && f.length && !(opt === state && state.tour?.show)) {
    g.lineJoin = g.lineCap = 'round'; g.setLineDash([]);
    const m = opt.marks, back = [], down = []; let was = null; // from setup to finish, with the backswing fainter so the two do not tangle
    for (const q of handLine(f, m, W / H)) {
      if (!q || (m && q[0] < m.setup - 0.001)) { was = null; continue; }
      if (m && q[0] > m.finish + 0.001) break;
      const past = q[0] > now + 0.001; if (past && !(was && now > was[0])) break;
      const k = past ? (now - was[0]) / (q[0] - was[0]) : 1, at = past ? was.map((x, i) => x + (q[i] - x) * k) : q, to = m && at[0] <= m.top + 0.001 ? back : down;
      if (!was) to.push([]); else if (to === down && m && !down.length) to.push([[was[1] * W, was[2] * H]]);
      to.at(-1).push([at[1] * W, at[2] * H]); if (past) break; was = q;
    }
    for (const [runs, a] of [[back, now > (m?.top ?? 0) + 0.001 ? 0.4 : 1], [down, 1]]) for (const [col, w] of [['rgba(0,0,0,.35)', 1.7], [LIME, 1]]) {
      g.globalAlpha = a; g.lineWidth = u * w; g.strokeStyle = col; g.beginPath();
      for (const l of runs) l.forEach((q, i) => { if (!i) return g.moveTo(...q); const o = l[Math.max(0, i - 2)], b = l[i - 1], d = l[Math.min(l.length - 1, i + 1)]; g.bezierCurveTo(b[0] + (q[0] - o[0]) / 6, b[1] + (q[1] - o[1]) / 6, q[0] - (d[0] - b[0]) / 6, q[1] - (d[1] - b[1]) / 6, ...q); });
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  const p = opt.body && T.poseAt(f, now);
  if (!p) return;
  body(g, W, H, p, tall(f) * H, (opt.hand || set.hand) === 'right');
}
// ---- Time and playback
const RVFC = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
const secs = t => t.toFixed(2) + ' s';
function show(t) {
  state.shown = t; $('now').textContent = secs(t);
  if (document.activeElement !== $('scrub') || !v.paused) $('scrub').value = Math.round(1000 * t / (v.duration || 1));
  draw(); showPick();
}
if (RVFC) { const tick = (_, m) => { if (!state.busy) show(m.mediaTime); v.requestVideoFrameCallback(tick); }; v.requestVideoFrameCallback(tick); }
else { const tick = () => { if (!state.busy && Math.abs(state.shown - v.currentTime) > 0.001) show(v.currentTime); requestAnimationFrame(tick); }; tick(); }

const wait = ms => new Promise(r => setTimeout(r, ms));
// Move to time t and resolve with the time of the frame really shown there.
function seek(t) {
  return new Promise((ok, no) => {
    let done = false, id, seen;
    const end = x => { if (done) return; done = true; clearTimeout(late); v.removeEventListener('seeked', on); if (RVFC) v.cancelVideoFrameCallback(id); x == null ? no(new Error('seek')) : ok(x); };
    const on = () => RVFC ? setTimeout(() => end(seen ?? v.currentTime), 90) : end(v.currentTime);
    const late = setTimeout(() => end(null), 4000);
    // A frame from an earlier seek can still turn up first, so wait for one that belongs to t.
    const got = (_, m) => { seen = m.mediaTime; if (Math.abs(seen - t) < 1.5 / state.fps) end(seen); else if (!done) id = v.requestVideoFrameCallback(got); };
    if (RVFC) id = v.requestVideoFrameCallback(got);
    v.addEventListener('seeked', on);
    v.currentTime = Math.min(Math.max(t, 0), v.duration);
  });
}
// Play a moment slowly and time the frames; this also makes phones load the picture.
async function findRate() {
  if (!RVFC) return 30;
  const times = []; let on = true;
  const f = (_, m) => { times.push(m.mediaTime); if (on) v.requestVideoFrameCallback(f); };
  v.requestVideoFrameCallback(f); v.playbackRate = 0.25;
  try { await v.play(); await wait(1300); } catch {}
  on = false; v.pause();
  return T.frameRate(times) || 30;
}
const speed = () => +document.querySelector('[name=speed]:checked').value;
async function toggle() {
  if (state.tour) return $('tnext').click();
  if (state.busy) return;
  if (!v.paused) return v.pause();
  if (v.currentTime >= state.to - 0.03 || v.currentTime < state.from - 0.05) v.currentTime = state.from;
  v.playbackRate = speed(); try { await v.play(); } catch { fail('This browser would not play the video. Tap Play again.'); }
}
function step(n) { if (state.busy) return; endTour(); v.pause(); v.currentTime = Math.min(v.duration, Math.max(0, state.shown + (n + 0.4) / state.fps)); }
v.addEventListener('play', () => playing('pp', true)); v.addEventListener('pause', () => playing('pp', false));
v.addEventListener('timeupdate', () => { if (!state.busy && !v.paused && v.currentTime >= state.to) v.pause(); });
$('pp').onclick = $('box').onclick = toggle; $('back').onclick = () => step(-1); $('fwd').onclick = () => step(1);
$('speeds').onchange = () => v.playbackRate = speed();
$('scrub').oninput = e => { if (state.busy) return; endTour(); v.pause(); v.currentTime = e.target.value / 1000 * v.duration; };
for (const [id, k] of [['tBody', 'body'], ['tPath', 'path']]) $(id).onclick = () => { state[k] = !state[k]; $(id).setAttribute('aria-pressed', state[k]); draw(); };
addEventListener('keydown', e => {
  if (document.body.dataset.mode === 'ball') return;
  if ($('play').hidden || /INPUT|BUTTON/.test(e.target.tagName)) return;
  const f = { ' ': toggle, ArrowLeft: () => step(-1), ArrowRight: () => step(1) }[e.key]; if (f) { e.preventDefault(); f(); }
});
new ResizeObserver(() => { if ($('box').parentElement.clientWidth !== fitW) fit(); }).observe($('box').parentElement); addEventListener('resize', fit);

// ---- Choosing a video and the part to track
const fail = m => { $('err').textContent = m || ''; $('err').hidden = !m; };
const range = () => $('range').textContent = `Tracking ${secs(state.from)} to ${secs(state.to)}`;
$('file').onchange = e => { const file = e.target.files[0]; e.target.value = ''; if (!file) return; if (document.body.dataset.mode === 'ball') $('bt').contentWindow.ballOpen?.(file); else if (!state.busy) openVideo(file); };

// ---- Swing coach or ball tracking. The ball tracker has a frame of its own, so its video and trace stay apart from the swing.
function mode() {
  const ball = location.hash === '#ball'; if (ball === (document.body.dataset.mode === 'ball')) return;
  if (ball) { endTour(); v.pause(); sPause(); if (!$('bt').getAttribute('src')) $('bt').src = 'ball-tracking/'; } else $('bt').contentWindow?.ballPause?.();
  document.body.dataset.mode = ball ? 'ball' : 'coach'; $('bt').hidden = !ball; $(ball ? 'mball' : 'mcoach').setAttribute('aria-current', 'page'); $(ball ? 'mcoach' : 'mball').removeAttribute('aria-current'); scrollTo(0, 0); if (!ball) fit();
}
addEventListener('hashchange', mode); $('mcoach').onclick = () => location.hash = 'coach'; $('mball').onclick = document.querySelector('[data-ball]').onclick = () => location.hash = 'ball';
// A reopened swing brings its own angle, hand and height. state.mine holds the person's usual settings until they choose a new video.
function useSettings(s) {
  Object.assign(set, s); for (const k in OPTS) $(`${k}-${set[k]}`).checked = true; $('height').value = set.height; guide();
}
// kept: { swing, track } when reopening a saved swing, so it does not need tracking again.
async function openVideo(file, kept) {
  const load = ++state.load; endTour(); sPause(); fail(); v.pause(); state.savedId = null; state.cast = null; clearBall(); state.file = file; $('kvid').checked = false; $('knote').value = kept?.swing.note || ''; $('kday').value = kept?.swing.day || dayOf(file.lastModified);
  if (kept) { state.mine ||= { ...set }; const { view, hand, height } = kept.track; useSettings({ view, hand, height }); } else if (state.mine) { useSettings(state.mine); state.mine = null; }
  if (state.url) URL.revokeObjectURL(state.url);
  $('marks').textContent = '';
  Object.assign(state, { frames: [], marks: null, url: URL.createObjectURL(file), shown: 0 });
  for (const id of ['play', 'rep', 'meas', 'coach', 'cast', 'keep', 'trim', 'box', 'fig', 'figbar', 't3d']) $(id).hidden = true; view3.yaw = view3.pitch = 0;
  $('guide').hidden = false; $('pos').textContent = ''; tabsReady(); tab(kept ? 'coach' : 'video'); draw();
  try {
    await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = no; v.src = state.url; v.load(); setTimeout(no, 20000); });
    if (load !== state.load) return;
    if (!isFinite(v.duration) || !v.videoWidth) throw 0;
  } catch { if (load === state.load) fail('This video could not be opened here. Try one from your phone\'s camera, or save it as an MP4 (H.264).'); return; }
  $('guide').hidden = true; $('box').hidden = $('play').hidden = false; fit();
  setBusy(true); $('busy').hidden = true;
  const fps = await findRate(); if (load !== state.load) return;
  setBusy(false); Object.assign(state, { fps, from: 0, to: v.duration }); $('trim').hidden = false; $('go').textContent = kept ? 'Track again' : 'Track my swing';
  if (!kept) { range(); v.currentTime = 0; return; }
  const { touched, ...track } = kept.track; Object.assign(state, track, { touched: new Set(touched), steadied: true, pick: 'setup', savedId: kept.swing.id, calmed: track.calmed }); range();
  if (state.calmed !== CALM) settle(state.found ? state.marks : null, state.to - state.from); // kept by a version that did not take the shake out
  $('kvid').checked = true; $('meas').hidden = false; tabsReady(); tab('coach'); goTo('setup'); showNumbers(); showReport(); $('kmsg').textContent = '';
}
const KEEP = ['fps', 'sampled', 'from', 'to', 'frames', 'marks', 'found', 'unsure', 'cut', 'slow', 'slowSet', 'calmed'];
const trackData = () => ({ ...Object.fromEntries(KEEP.map(k => [k, state[k]])), touched: [...state.touched], view: set.view, hand: set.hand, height: set.height,
  cast: state.cast?.done ? { list: state.cast.list, steps: state.cast.steps, done: state.cast.done, now: null, before: null } : null });
const edge = (k, t) => { state[k] = t; if (state.to - state.from < 0.3) { k === 'from' ? state.to = v.duration : state.from = 0; } range(); };
$('sIn').onclick = () => edge('from', Math.min(state.shown, v.duration - 0.3)); $('sOut').onclick = () => edge('to', Math.max(state.shown, 0.3));
$('sAll').onclick = () => { state.from = 0; state.to = v.duration; range(); };

// ---- Tracking
let kit = null, vision = null;
// The larger model is stored in two parts because Cloudflare refuses any file over 25 MiB.
const MODEL = { full: { size: 9398198, files: ['pose_full.bin'] }, heavy: { size: 30664242, files: ['pose_heavy_0.bin', 'pose_heavy_1.bin'] } };
async function bytes(model, onPart) {
  const { size, files } = MODEL[model], parts = []; let n = 0;
  for (const f of files) {
    const r = await fetch(`./lib/${f}`).catch(() => null); if (!r?.ok) throw new Error('download');
    const rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onPart(n, size); }
  }
  if (n !== size) throw new Error('download');
  const all = new Uint8Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; } return all;
}
async function getKit(model, delegate) {
  if (kit && kit.model === model && kit.delegate === delegate) return kit;
  vision ||= await FilesetResolver.forVisionTasks(new URL('./lib', import.meta.url).href.replace(/\/$/, ''));
  const data = kit?.model === model ? kit.data : await bytes(model, (n, s) => busy(`Loading the tracker, ${(n / 1e6).toFixed(0)} of ${(s / 1e6).toFixed(0)} MB`, n / s));
  kit?.pose?.close(); kit = null;
  const pose = await PoseLandmarker.createFromOptions(vision, { baseOptions: { modelAssetBuffer: data.slice(), delegate }, runningMode: 'VIDEO', numPoses: 1 });
  return kit = { model, delegate, data, pose, clock: 0 };
}
const busy = (m, x) => { $('bmsg').textContent = m; $('bar').value = x; };
function setBusy(b) {
  state.busy = b; $('busy').hidden = !b; for (const el of document.querySelectorAll('main button,main input,.viewer button:not(#stop),.viewer input,#tab-swings')) el.disabled = b;
  $('fl').style.opacity = b ? 0.45 : '';
}
$('stop').onclick = () => state.stop = true;

async function scan(k) {
  const step = Math.max(1 / state.fps, (state.to - state.from) / MAX_FRAMES), n = Math.max(2, Math.floor((state.to - state.from) / step));
  const s = Math.min(1, 960 / Math.max(v.videoWidth, v.videoHeight)), pic = document.createElement('canvas');
  pic.width = Math.round(v.videoWidth * s); pic.height = Math.round(v.videoHeight * s);
  const x = pic.getContext('2d', { willReadFrequently: k.delegate === 'CPU' }), frames = []; state.frames = frames; state.steadied = false; state.cast = null; state.sampled = 1 / step;
  k.clock += 1000; const base = k.clock; let last = -1, missed = 0, spent = 0;
  for (let i = 0; i < n && !state.stop; i++) {
    let t; try { t = await seek(state.from + (i + 0.5) * step); missed = 0; } catch { if (++missed > 3) throw new Error('seek'); continue; }
    if (t <= last) continue; last = t;
    x.drawImage(v, 0, 0, pic.width, pic.height);
    k.clock = Math.max(k.clock + 1, base + Math.round((t - state.from) * 1000));
    const t0 = performance.now(), res = k.pose.detectForVideo(pic, k.clock), lm = res.landmarks[0], w3 = res.worldLandmarks?.[0];
    if (frames.length >= 3) spent += performance.now() - t0; // the first few include warm-up
    frames.push({ t, p: lm ? lm.map(q => [q.x, q.y, q.visibility ?? 0]) : null, w: w3 ? w3.map(q => [q.x, q.y, q.z]) : null });
    if (k.delegate === 'GPU' && frames.length === 12 && (!frames.some(f => f.p) || spent / 9 > 250)) return false; // graphics chip returns nothing, or is slower than the processor
    show(t); busy(`Tracking frame ${i + 1} of ${n}`, (i + 1) / n);
  }
  return true;
}
$('go').onclick = async () => {
  if (state.busy) return; endTour();
  fail(); v.pause(); state.stop = false; $('rep').hidden = $('meas').hidden = $('coach').hidden = $('cast').hidden = $('keep').hidden = true; state.cast = null; clearBall(); state.savedId = null; $('marks').textContent = $('pos').textContent = ''; tabsReady(); setBusy(true); busy('Loading the tracker', 0);
  let part = 'load';
  try {
    let k; try { k = await getKit(set.model, 'GPU'); } catch (e) { if (e.message === 'download') throw e; k = await getKit(set.model, 'CPU'); }
    part = 'scan'; let ok = false; try { ok = await scan(k); } catch (e) { if (k.delegate === 'CPU' || e.message === 'seek') throw e; }
    if (!ok && !state.stop) await scan(await getKit(set.model, 'CPU'));
  } catch (e) {
    console.error(e); state.frames = [];
    fail(part === 'load' ? 'The tracker did not load. Check your connection and try again.' : 'Tracking stopped partway. Keep this page open while it works, and try a shorter section.');
  }
  setBusy(false);
  if (state.stop) state.frames = [];
  v.currentTime = state.from; draw();
  if (state.frames.length) { locate(); $('go').textContent = 'Track again'; scrollTo({ top: 0 }); }
};
function showReport() {
  const r = T.report(state.frames), q = T.verdict(r);
  $('rh').textContent = r.found === 0 ? 'No golfer found in this section' : { good: 'Body tracking looks solid', fair: 'Tracking is usable, with gaps', poor: 'Tracking is not reliable here' }[q];
  $('bars').innerHTML = [['Golfer found', r.found], ['Whole body in picture', r.inFrame], ['Shoulders and hips clear', r.body], ['A leg clear', r.legs], ['At least one hand clear', r.oneHand]]
    .map(([n, x]) => `<span>${n}</span><b><i style="width:${x}%"></i></b><span>${x}%</span>`).join('');
  $('tips').innerHTML = [...T.advice(r, set.view, state.fps * state.slow, state.sampled * state.slow), 'Watch it in slow motion and check that the lines stay on you. Clear does not always mean exact.'].map(s => `<li>${s}</li>`).join('');
  $('rep').hidden = false;
}

// ---- Swing positions and measurements
const LABEL = { setup: 'Setup', top: 'Top', impact: 'Impact', finish: 'Finish' };
$('height').innerHTML = Array.from({ length: 37 }, (_, i) => i + 48).map(h => `<option value="${h}">${Math.floor(h / 12)}\u2032${h % 12}\u2033 (${Math.round(h * 2.54)} cm)</option>`).join('');
$('height').value = set.height;
$('height').onchange = e => { set.height = +e.target.value; if (state.mine) state.mine.height = set.height; save(); showNumbers(); };
$('slow').onchange = e => { state.slow = +e.target.value; state.slowSet = true; showNumbers(); showReport(); };
const aspect = () => v.videoWidth / v.videoHeight;
const CALM = 3; // raise when steadying improves, so kept videos are done again on opening
const settle = (m, span) => { T.steady(state.frames, m ? m.finish - m.setup : span / 3, aspect(), m ? m.finish + (m.finish - m.setup) / 4 : undefined, m ? m.setup : null); state.calmed = CALM; };
function locate() {
  const m = S.find(state.frames, aspect()), span = state.to - state.from;
  if (!state.steadied) { settle(m, span); state.steadied = true; }
  state.marks = m || Object.fromEntries(S.NAMES.map((n, i) => [n, state.from + span * (i + 0.5) / 4]));
  state.found = !!m; state.unsure = m?.unsure || []; state.pick = 'setup'; state.slow = m ? S.slowBy(m) : 1; state.slowSet = false; state.touched = new Set();
  state.cut = !!m?.cut;
  $('meas').hidden = false; tabsReady(); if (document.body.dataset.tab === 'video') tab(m ? 'coach' : 'numbers'); goTo('setup'); showNumbers(); showReport();
}

// ---- Coaching
const AT = { level: 'With your lead forearm level', setup: 'At setup', top: 'At the top', impact: 'At impact' };
const PART = { arm: 'your lead arm', head: 'your head', hips: 'your hips', posture: 'your posture', room: 'the room for your hands' };
function showCoach(r, ready) {
  const box = $('coach'), noSetup = state.unsure.includes('setup') && !state.touched.has('setup');
  const a = ready ? C.advise(r, { view: set.view, trust: T.verdict(T.report(state.frames)), noSetup }) : { stop: 'positions' };
  box.hidden = false; state.advice = a;
  const stop = { positions: 'Set the swing positions under Numbers first, then your coaching will appear here.', settings: 'The camera angle or right- and left-handed setting does not match this video. Fix that first, then your coaching will appear here.',
    tracking: 'The tracking was not reliable enough to coach from. See the filming tips under Numbers and try another video.' }[a.stop];
  const n = a.picks?.length || 0, thin = !n && !a.good?.length;
  $('ch').textContent = stop ? 'No coaching for this one yet' : n ? (n === 1 ? 'One thing to work on' : 'Two things to work on') : thin ? 'Not enough to coach from' : 'Nothing stands out to fix';
  $('cp').textContent = stop || (n ? `${n > 1 ? 'Start with the first and leave the second until it feels easier. ' : ''}One swing can mislead, so check that it shows up in two or three before you change anything.`
    : thin ? 'What could be measured looks fine, but too much was missing to say more. Film another swing.' : 'Everything measured is inside the general guide ranges. Film from the other angle to check the rest.');
  $('tourgo').hidden = !n;
  $('tipsets').innerHTML = (a.picks || []).map((p, i) => `<article><figure><canvas id="shot${i}" hidden></canvas><figcaption>${AT[p.at]}${p.setup && ['head', 'hips', 'spine', 'room'].includes(p.show) ? `. The dashed line shows ${p.show === 'room' ? 'the room you had at setup' : 'where you started'}.` : ''}</figcaption></figure>
    <div><h3>${p.title}</h3><p>${p.see}${p.size < 0.25 ? ' This one is only just outside the range.' : ''}</p><p>${p.why}</p></div><div class="drill"><h4>Drill: ${p.drill}</h4><ol>${p.steps.map(s => `<li>${s}</li>`).join('')}</ol><p><strong>In your next video, look for:</strong> ${p.next}.</p></div></article>`).join('');
  $('good').innerHTML = (a.good || []).map(s => `<li>${s}</li>`).join(''); $('goodbox').hidden = !a.good?.length;
  const miss = [a.skip?.setup && 'Your setup was not filmed, so head, hips, posture, tempo and turn were left out.', a.skip?.impact && 'Impact needs checking, so anything measured there was left out. Set it under Numbers to add it. Slow motion avoids this.', a.skip?.hidden.length && `Part of the body was hidden, so ${a.skip.hidden.map(k => PART[k]).join(' and ')} ${a.skip.hidden.length > 1 ? 'were' : 'was'} left out.`].filter(Boolean).join(' ');
  $('cnote').textContent = stop ? '' : `${miss} Based on the four swing positions under the video, so check those first. The ranges are general guides and have not been reviewed by an instructor. Stop any drill that hurts.`.trim();
  if (n) shots(a.picks);
}
// Pictures of the video at each point, with the part that matters picked out.
async function reach(want) {
  for (let k = 0; k < 4; k++) { const t = await seek(want + 0.4 / state.fps); if (Math.abs(t - want) <= 1.5 / state.fps) return t; }
  return null;
}
let shotRun = 0;
async function shots(picks) {
  const run = ++shotRun; if (state.busy) return;
  const back = state.marks[state.pick]; state.busy = true;
  for (let i = 0; i < picks.length && run === shotRun; i++) {
    try {
      const want = picks[i].at === 'level' ? state.cast.steps.level.t : state.marks[picks[i].at], t = await reach(want);
      const el = $('shot' + i); if (!el || run !== shotRun) break;
      if (t == null) continue; // never show a picture of the wrong moment
      el.dataset.t = t;
      const s = Math.min(1, 720 / v.videoWidth); el.width = Math.round(v.videoWidth * s); el.height = Math.round(v.videoHeight * s);
      const x = el.getContext('2d'); x.drawImage(v, 0, 0, el.width, el.height);
      paint(x, el.width, el.height, t, { body: true }); mark(x, el.width, el.height, picks[i].show, t); el.hidden = false;
      el.setAttribute('role', 'img'); el.setAttribute('aria-label', `${AT[picks[i].at]}: ${picks[i].title}`);
    } catch {}
  }
  state.busy = false;
  if (state.marks) { v.currentTime = Math.min(v.duration, back + 0.4 / state.fps); showPick(); }
}
function mark(x, W, H, what, t) {
  const p = T.poseAt(state.frames, t), s = T.poseAt(state.frames, state.marks.setup); if (!p || !s) return;
  const u = Math.max(2, Math.min(W, H) / 130), right = set.hand === 'right', m = (q, a, b) => [(q[a][0] + q[b][0]) / 2 * W, (q[a][1] + q[b][1]) / 2 * H];
  const line = (pts, dash) => { x.setLineDash(dash ? [u * 3, u * 2.4] : []); x.lineCap = dash ? 'butt' : 'round'; x.lineJoin = 'round';
    for (const [w, col] of [[u * 3.4, 'rgba(0,0,0,.55)'], [u * 2, LIME]]) { x.lineWidth = w; x.strokeStyle = col; x.beginPath(); pts.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](...q)); x.stroke(); } x.setLineDash([]); };
  const pt = i => [p[i][0] * W, p[i][1] * H];
  if (what === 'arm') line((right ? [11, 13, 15] : [12, 14, 16]).map(pt));
  if (what === 'shaft') { line((right ? [13, 15] : [14, 16]).map(pt)); line(state.cast.steps.level.taps.map(q => [q[0] * W, q[1] * H])); }
  if (what === 'room') {
    const [h, n] = right ? [16, 26] : [15, 25], y = (p[h][1] + p[n][1]) / 2 * H, x0 = p[n][0] * W, cap = (a, z) => { line([[a, z - u * 3], [a, z + u * 3]]); };
    line([[x0, y], [p[h][0] * W, y]]); cap(x0, y); cap(p[h][0] * W, y); line([[x0, y + u * 8], [x0 + (s[h][0] - s[n][0]) * W, y + u * 8]], true);
  }
  if (what === 'shoulders') line([11, 12].map(pt));
  if (what === 'spine') { line([m(s, 23, 24), m(s, 11, 12)], true); line([m(p, 23, 24), m(p, 11, 12)]); }
  if (what === 'head' || what === 'hips') {
    const [a, b] = what === 'head' ? [7, 8] : [23, 24], now = m(p, a, b), was = m(s, a, b), h = H * 0.11;
    line([[was[0], was[1] - h], [was[0], was[1] + h]], true); x.beginPath(); x.arc(now[0], now[1], u * (what === 'head' ? 5 : 2.5), 0, 7); x.lineWidth = u * 2; x.strokeStyle = LIME; x.stroke();
  }
}
// ---- Guided replay: play the swing, stop at each thing to work on, zoom in and say what is wrong
const JOINTS = { arm: r => r ? [11, 13, 15] : [12, 14, 16], shaft: r => r ? [13, 15] : [14, 16], shoulders: () => [11, 12], spine: () => [11, 12, 23, 24], head: () => [7, 8], hips: () => [23, 24], room: r => r ? [16, 26] : [15, 25] };
function zoom(show, t) {
  const p = show && T.poseAt(state.frames, t); let css = '';
  if (p) {
    const q = JOINTS[show](set.hand === 'right').map(i => p[i]), xs = q.map(a => a[0]), ys = q.map(a => a[1]), mid = a => (Math.min(...a) + Math.max(...a)) / 2, size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const z = Math.min(2, Math.max(1, 0.5 / size)), off = (a, to) => Math.min(0, Math.max(1 - z, to - z * a)) * 100; // keep the picture filling the box, and the point clear of the caption
    css = `translate(${off(mid(xs), 0.5)}%, ${off(mid(ys), 0.36)}%) scale(${z})`;
  }
  v.style.transform = c.style.transform = css;
}
function endTour() { if (!state.tour) return; state.tour.next?.(); state.tour = null; v.pause(); $('tour').hidden = true; zoom(); fit(); }
function say(title, text, next) { $('tt').textContent = title; $('tp').textContent = text; $('tnext').textContent = next; $('tnext').hidden = !next; }
async function playTo(t, me) {
  v.playbackRate = me.rate; try { await v.play(); } catch {}
  let idle = 0; while (state.tour === me && state.shown < t - 0.5 / state.fps && !v.ended && idle < 20) { idle = v.paused ? idle + 1 : 0; await wait(25); }
  if (state.tour === me) v.pause();
}
$('tgo').onclick = async () => {
  for (let i = 0; i < 80 && state.busy; i++) await wait(100); // the pictures below may still be loading
  const picks = state.advice?.picks; if (state.busy || !picks?.length || !state.marks) return; endTour();
  const time = p => p.at === 'level' ? state.cast.steps.level.t : state.marks[p.at], stops = [...picks].sort((a, b) => time(a) - time(b)), m = state.marks, from = Math.max(state.from, m.setup);
  const me = state.tour = { rate: Math.min(2, Math.max(0.25, (m.impact - from) / 4)) }, go = async t => { state.busy = true; let x = null; try { x = await reach(t); } catch {} state.busy = false; if (state.tour === me) show(x ?? t); return x; };
  const tap = () => new Promise(ok => me.next = ok);
  fit(); $('box').parentElement.scrollIntoView({ block: 'start' }); $('tour').hidden = false; say('Watch your swing', `It will stop at ${stops.length === 1 ? 'the one thing' : 'the two things'} to work on.`, ''); $('tstop').focus({ preventScroll: true });
  await go(from); await wait(900);
  for (const p of stops) {
    if (state.tour !== me) return; me.show = null; zoom(); await playTo(time(p), me); if (state.tour !== me) return;
    const t = await go(time(p)); if (state.tour !== me) return;
    if (t != null) { me.show = p.show; draw(); zoom(p.show, t); }
    say(p.title, p.see, 'Next'); await tap(); if (state.tour !== me) return;
  }
  me.show = null; zoom(); say('', '', ''); $('tour').hidden = true; draw(); await playTo(m.finish, me); if (state.tour !== me) return;
  $('tour').hidden = false; say(`Work on this first: ${picks[0].drill}`, picks[0].steps.join(' '), 'Watch again'); await tap(); if (state.tour === me) { endTour(); $('tgo').click(); }
};
$('tnext').onclick = e => { e.stopPropagation(); const f = state.tour?.next; if (f) { state.tour.next = null; f(); } };
$('tstop').onclick = e => { e.stopPropagation(); endTour(); };
$('tour').onclick = e => e.stopPropagation();
function goTo(n) { endTour(); state.pick = n; v.pause(); v.currentTime = Math.min(v.duration, state.marks[n] + 0.4 / state.fps); showMarks(); }
const at = n => Math.abs(state.shown - state.marks[n]) < 0.6 / state.fps;
function showPick() {
  if (!state.marks || $('meas').hidden) return;
  const confirm = state.pick === 'impact' && state.result?.noImpact && at('impact');
  $('move').textContent = confirm ? 'Impact is right here' : `Move ${LABEL[state.pick].toLowerCase()} to this frame`; $('move').disabled = state.busy || (at(state.pick) && !confirm);
}
function showMarks() {
  const m = state.marks;
  $('pos').innerHTML = S.NAMES.map(n => `<button data-n="${n}" id="pos-${n}" aria-pressed="${n === state.pick}">${LABEL[n]}<small>${secs(m[n])}</small></button>`).join('');
  $('marks').innerHTML = S.NAMES.map(n => `<i style="left:${Math.min(100, Math.max(0, 100 * m[n] / v.duration))}%"></i>`).join('');
  $('mhelp').textContent = !state.found ? 'I could not find a full swing here, so these are placeholders. Choose each position, move the video to it, then set it.'
    : 'Tap each one under the video to check it. If it is off, step to the right frame and move it. Impact is the hardest to find, so check that the club is at the ball.' + (state.unsure.length ? ` Check ${state.unsure.join(' and ')} closely: the clip may start or end too near the swing.` : '');
  showPick();
}
$('pos').onclick = e => { const b = e.target.closest('button'); if (b && !state.busy) { goTo(b.dataset.n); $('pos-' + state.pick).focus({ preventScroll: true }); } };
$('move').onclick = () => { state.marks[state.pick] = state.shown; state.touched.add(state.pick); if (/top|impact/.test(state.pick)) state.cast = null; showNumbers(); };
$('auto').onclick = () => locate();
const inches = x => `${Math.abs(x).toFixed(1)} in`, cm = x => `${Math.abs(x * 2.54).toFixed(0)} cm`;
const shift = (x, plus, minus) => Math.abs(x) < 0.5 ? 'almost none' : `${inches(x)} (${cm(x)}) ${x > 0 ? plus : minus}`;
const five = x => Math.round(x / 5) * 5;
// A bar with the guide range shaded and a dot where this swing falls.
function gauge(id, x) {
  const m = H.METRICS.find(q => q.id === id); if (x == null) return ''; const [a, b] = m.goal, ends = [a, b, x].filter(q => q != null); let lo = Math.min(...ends), hi = Math.max(...ends);
  const pad = Math.max(hi - lo, m.noise * 2) * 0.35; lo -= pad; hi += pad; const at = q => Math.min(100, Math.max(0, 100 * (q - lo) / (hi - lo))), l = a == null ? 0 : at(a), r = b == null ? 100 : at(b), ok = !H.off(m, x);
  return `<dd class="gauge"><b><i style="left:${l}%;width:${r - l}%"></i><u style="left:${at(x)}%"></u></b><span><span>Aim for ${m.aim}</span><span class="${ok ? 'in' : 'out'}">${ok ? '\u2713 On target' : 'Outside'}</span></span></dd>`;
}
function rows(r) {
  const d = x => Math.round(x) + '\u00b0', out = [['Tempo', `${r.ratio.toFixed(1)} to 1`, `Backswing ${r.back.toFixed(2)} s, downswing ${r.down.toFixed(2)} s`, true, 'tempo', 'tempo']];
  if (set.view === 'face') {
    const tgt = ['toward the target', 'away from the target'];
    const arm = x => x < 8 ? 'close to straight' : `bent about ${five(x)}\u00b0`;
    out.push(['Head movement', inches(r.head.top), `At the top: ${shift(r.head.top, ...tgt)}. At impact: ${shift(r.head.impact, ...tgt)}.`, r.head.sure, 'headTop', 'head'],
      ['Hip sway', inches(r.hips.top), `At the top: ${shift(r.hips.top, ...tgt)}. At impact: ${shift(r.hips.impact, ...tgt)}.`, r.hips.sure, 'hipsTop', 'hips'],
      ['Lead arm bend', `${five(r.arm.top)}\u00b0`, `At the top: ${arm(r.arm.top)}. At impact: ${r.arm.sureImpact ? arm(r.arm.impact) : 'not clear, the tracker lost your arms'}.`, r.arm.sure, 'armTop', 'arm']);
  } else {
    const c = r.spine.impact - r.spine.setup;
    const rm = r.room.impact - r.room.setup;
    out.push(['Hand room', Math.abs(rm) < 0.5 ? 'Steady' : `${inches(rm)} ${rm > 0 ? 'more' : 'less'}`, `Gap from back knee to hands: ${inches(r.room.setup)} at setup, ${inches(r.room.impact)} at impact.`, r.room.sure, 'room', 'room'],
      ['Spine angle at setup', d(r.spine.setup), 'Forward tilt from upright', r.spine.sure, , 'spine'],
      ['Posture change', d(Math.abs(c)), `From setup to impact: ${Math.abs(c) < 2 ? 'almost none' : c < 0 ? 'you stood up' : 'you bent over more'}. Tilt was ${d(r.spine.top)} at the top and ${d(r.spine.impact)} at impact.`, r.spine.sure, 'posture', 'posture'],
      [`Hips ${r.toBall.impact < -0.5 ? 'away from' : 'toward'} the ball`, Math.abs(r.toBall.impact) < 0.5 ? 'Steady' : inches(r.toBall.impact), `At the top: ${shift(r.toBall.top, 'toward the ball', 'away from it')}. At impact: ${shift(r.toBall.impact, 'toward the ball', 'away from it')}.`, r.toBall.sure, 'toBall', 'toBall']);
  }
  if (r.shoulderTurn != null) for (const [n, x, id, key] of [['Shoulder turn', r.shoulderTurn, 'shoulders', 'shoulders'], ['Hip turn', r.hipTurn, , 'hipTurn']]) out.push([n, `about ${five(x)}\u00b0`, 'From setup to the top. Rough: could be 15\u00b0 out either way.', true, id, key]);
  return out;
}
// Opens under a number: what it means, what to do about it, and a drill.
function help(key, flat, r, open) {
  const e = C.explain(key, flat, (id, x) => { const m = H.METRICS.find(q => q.id === id); return H.off(m, x) * (m.goal[0] != null && x < m.goal[0] ? -1 : 1); }, r); if (!e) return '';
  const drill = q => `<h4>Drill: ${q.drill}</h4><ol>${q.steps.map(s => `<li>${s}</li>`).join('')}</ol>`, picks = state.advice?.picks || [];
  const later = e.state === 'off' && picks.length && !picks.some(p => e.faults.some(f => f.family === (p.family || p.group))) ? '<p>This is not one of your main points in Coaching, so leave it until those feel easier.</p>' : '';
  const say = { ok: '<p>You are on target, so there is nothing to fix. If it slips, use this drill.</p>', part: '<p>What could be measured is on target, but part of it was not clear in this video.</p>', none: '<p>This was not clear enough in this video to judge. This is the usual drill for it.</p>', info: '', off: later }[e.state];
  const body = e.state === 'off' ? e.faults.map(f => `<h4>${f.title}</h4><p>${f.why}</p>${f.goal ? `<p>${f.goal}</p>` : ''}${drill(f)}<p><strong>In your next video, look for:</strong> ${f.next}.</p>`).join('') : drill(e);
  return `<dd class="help"><details data-k="${key}"${open ? ' open' : ''}><summary>${e.state === 'off' ? 'How to improve' : e.state === 'info' ? 'What this means' : 'What this means and how to keep it'}</summary><div><p>${e.means}</p>${say}${body}${e.check ? `<p>${e.check}</p>` : ''}</div></details></dd>`;
}
$('nums').onclick = e => { if (e.target.closest('details') || String(getSelection())) return; const d = e.target.closest('#nums > div')?.querySelector('details'); if (d) d.open = !d.open; }; // the whole card opens it
function showNumbers() {
  endTour();
  if (!state.marks || $('meas').hidden) return;
  showMarks();
  const ready = state.found || S.NAMES.slice(0, 3).every(n => state.touched?.has(n));
  if (ready && !state.found && !state.slowSet) state.slow = S.slowBy(state.marks);
  $('slow').value = state.slow;
  const r = ready ? S.measure(state.frames, state.marks, { view: set.view, hand: set.hand, aspect: aspect(), height: set.height, slow: state.slow }) : null;
  if (r) r.noImpact = r.lost && !state.touched.has('impact');
  if (r && state.cast?.done) r.cast = state.cast.done;
  state.result = r; show3(); showCoach(r, ready); showCast(); showBall(); showKeep();
  const flat = r && !r.wrongView && !r.flipped ? H.numbers(r, set.view, state.unsure.includes('setup') && !state.touched.has('setup')) : {};
  const opened = new Set([...$('nums').querySelectorAll('details[open]')].map(d => d.dataset.k)), fine = r && !r.wrongView && !r.flipped;
  $('nums').innerHTML = r ? rows(r).map(([n, big, sub, sure, id, key]) => `<div><dt>${n}</dt><dd class="big">${big}</dd>${sure && id ? gauge(id, flat[id]) : ''}<dd class="sub">${sub}${sure ? '' : ' Partly hidden, so this is a guess.'}</dd>${fine ? help(key, flat, r, opened.has(key)) : ''}</div>`).join('') : '';
  const w = !ready ? 'Set setup, top and impact to see your numbers.' : !r ? 'These positions need to run in order, setup, then top, then impact, on frames with a skeleton.'
    : r.wrongView ? `This looks like a ${set.view === 'face' ? 'down-the-line' : 'face-on'} video. Change the camera angle under Video, or these numbers will be wrong.`
    : r.flipped ? 'This does not match your settings. Check right- or left-handed, or whether the video is mirrored.'
    : r.noImpact ? 'The tracker lost your arms in the blur around impact, so impact may be a frame or two out. Tap Impact under the video, step to the frame where the club meets the ball, then set it.'
    : state.cut && !state.touched.has('setup') ? 'This clip seems to start after your swing began, so tempo and anything measured from setup may be off. Next time, start filming a second or two earlier.' : '';
  $('warn').textContent = w; $('warn').hidden = !w;
  $('snote').textContent = 'Tap a number to see how to improve it. The targets are general guides, not reviewed by an instructor. Stop any drill that hurts. Distances are estimates scaled from your height. ' + (state.slowSet ? '' : state.slow > 1 ? `The downswing looks slowed, so I guessed ${state.slow} times. Change it if that is wrong. It affects the seconds, not the tempo ratio.` : 'I guessed that this video plays in real time. Change it if it was slowed down.');
}

// ---- Ball: found by what is there at the top of the swing and gone after impact
function clearBall() { state.ball = null; $('ballpick').hidden = $('ballres').hidden = true; $('ballpics').textContent = ''; }
function ringBall() { // on the video, for as long as the ball is there
  const b = state.ball; if (!b?.last || state.tour || state.shown > b.last + 0.4 / state.fps) return;
  const q = b.path.reduce((a, x) => Math.abs(x[0] - state.shown) < Math.abs(a[0] - state.shown) ? x : a), u = Math.max(2, Math.min(c.width, c.height) / 130);
  g.setLineDash([]); g.lineWidth = u; g.strokeStyle = LIME; g.beginPath(); g.arc(q[1] * c.width, q[2] * c.height, Math.max(b.r * c.width * 1.3, u * 3), 0, 7); g.stroke();
}
// The part of the picture below the knees, small enough to search quickly.
function ground() {
  const p = T.poseAt(state.frames, state.marks.top, 1), k = Math.min(1, 1080 / v.videoWidth), W = Math.round(v.videoWidth * k), H = Math.round(v.videoHeight * k);
  const y0 = Math.min(H - 40, Math.max(0, Math.floor((p ? Math.min(p[25][1], p[26][1]) : 0.5) * H)));
  const el = document.createElement('canvas'); el.width = W; el.height = H - y0; const x = el.getContext('2d', { willReadFrequently: true });
  return { W, H, y0, el, size: S.stature(state.frames, aspect()) * H / set.height * 1.68, // a golf ball is 1.68 in across
    grab() { x.drawImage(v, 0, y0 / k, v.videoWidth, v.videoHeight - y0 / k, 0, 0, W, H - y0); return B.prepare({ w: W, h: H - y0, data: x.getImageData(0, 0, W, H - y0).data }); } };
}
const BALLNO = {
  none: 'No ball found. That is right for a practice swing. If there is one, it may be out of the picture, hard to see against the ground, or touching a shoe. Try pointing to it yourself.',
  stays: 'The ball could not be followed up to the moment it leaves. Check that Impact is roughly right under the video, or try a clip with a steadier phone and more light.',
  order: 'Set top and impact in the right order under Numbers first.', stop: 'Stopped.', tap: 'There is nothing that looks like a ball there. Tap right on it.', frame: 'That video did not load properly. Try again.' };
async function findBall(tap) {
  if (state.busy) return; const m = { ...state.marks }, down = m.impact - m.top; endTour(); v.pause();
  if (!(down > 0)) { state.ball = { no: 'order' }; return showBall(); }
  const load = state.load, gone = () => load !== state.load, G = ground(), end = v.duration - 0.6 / state.fps; let out = null, at = state.shown;
  state.stop = false; clearBall(); setBusy(true); busy('Looking for the ball', 0);
  const pic = async t => { await seek(Math.min(end, t) + 0.4 / state.fps); return G.grab(); };
  try {
    const first = await pic(m.top); let spot;
    if (tap) spot = B.near(first, tap[0] * G.W, tap[1] * G.H - G.y0, G.size); else { const after = []; for (const k of [0.45, 0.6]) after.push(await pic(m.impact + down * k)); spot = B.find(first, after, G.size); }
    if (!spot) out = { no: tap ? 'tap' : 'none' };
    // Then go through every picture around impact. If it had already gone at the start, impact was marked late, so begin at the top.
    for (const from of [m.impact - down * 0.35, m.top]) {
      if (!spot || out) break; const b = { ...spot }, seen = [], path = [], step = 1 / state.fps, n = Math.ceil((Math.min(end, m.impact + down * 0.55) - from) / step); let was = -1, next = null, late = null; // the first picture without the ball, and the newest one
      for (let i = 0; i <= n; i++) {
        if (state.stop) { out = { no: 'stop' }; break; } if (gone()) return;
        const t = await seek(from + (i + 0.4) * step); if (t === was) continue; was = t; const g = G.grab(), ok = B.there(g, b); seen.push({ t, ok }); late = g; if (ok) { path.push([t, b.x / G.W, (b.y + G.y0) / G.H]); next = null; } else next ||= g;
        busy('Watching the ball', i / n);
      }
      const l = !out && B.leaves(seen); if (l) out = { ...l, hidden: B.covered(next, late, b) > 40, path, r: b.d / 2 / G.W, times: seen.map(q => q.t) };
    }
    out ||= { no: 'stays' }; if (out.last != null) out.hit = out.hidden ? out.gone : out.last; // at normal speed the club can already be on the ball, hiding it
  } catch (e) { console.error(e); out = { no: 'frame' }; }
  if (gone()) return;
  if (out.last != null) { state.ball = out; try { await ballPics(gone); } catch (e) { console.error(e); } if (gone()) return; at = out.hit; } else state.ball = out;
  try { await seek(at + 0.4 / state.fps); } catch {} if (gone()) return;
  setBusy(false); show(at); showBall();
}
async function ballPics(gone) { // the last picture with the ball, and the next two
  const b = state.ball, i = b.times.indexOf(b.last), q = b.path.at(-1), side = Math.min(v.videoWidth, v.videoHeight) * 0.42; $('ballpics').textContent = '';
  const x0 = Math.min(v.videoWidth - side, Math.max(0, q[1] * v.videoWidth - side / 2)), y0 = Math.min(v.videoHeight - side, Math.max(0, q[2] * v.videoHeight - side * 0.62));
  for (const [n, t] of b.times.slice(i, i + 3).entries()) {
    await seek(t + 0.1 / state.fps); if (gone()) return; const f = document.createElement('figure'), el = document.createElement('canvas'), cap = document.createElement('figcaption'); el.width = el.height = Math.min(720, Math.round(side));
    el.getContext('2d').drawImage(v, x0, y0, side, side, 0, 0, el.width, el.height); el.setAttribute('role', 'img'); cap.textContent = ['Ball still there', b.hidden ? 'Club on the ball' : 'Next picture', 'One after'][n]; el.setAttribute('aria-label', cap.textContent); f.append(el, cap); $('ballpics').append(f);
  }
}
function showBall() {
  const b = state.ball, ok = b?.last != null; $('ballres').hidden = !ok; $('ballgo').textContent = b && !b.no ? 'Find it again' : 'Find the ball'; $('ballgo').classList.toggle('main', !ok);
  $('ballp').textContent = !b ? 'Finds the ball and the picture where the club hits it. That shows when impact really happened, which makes your tempo and impact numbers more accurate.' : ok ? 'Found it. Check the ring on the video and the pictures below.' : BALLNO[b.no];
  if (!ok || !state.marks) return;
  const m = state.marks, off = m.impact - b.hit, same = Math.abs(off) < 0.6 / state.fps, fits = b.hit > m.top && b.hit < m.finish, real = Math.abs(off) / (state.slow || 1), out = [];
  out.push(['Ball is hit', secs(b.hit), same ? 'Impact is marked at this moment.' : `Impact is marked ${Math.abs(off).toFixed(2)} s ${off < 0 ? 'before' : 'after'} this on the video${state.slow > 1 ? `, which is ${real.toFixed(3)} s in real time` : ''}.${fits ? '' : ' It does not fall between your Top and Finish positions, so check those first.'}`]);
  const real2 = state.fps * state.slow; out.push(['How exact this is', `within ${Math.max(1, Math.round(1000 / real2))} ms`, real2 >= 200 ? 'As good as a phone gets.' : 'Slow motion would narrow this down.']);
  if (set.view === 'dtl' && !(state.result?.wrongView || state.result?.flipped)) {
    const p = T.poseAt(state.frames, m.top, 0.3), way = set.hand === 'right' ? 1 : -1, q = b.path[0], gap = p && ((q[1] - (p[31][0] + p[32][0]) / 2) * aspect() * way) / S.stature(state.frames, aspect()) * set.height;
    if (gap > 5 && gap < 60) out.push(['Toes to ball', `about ${Math.round(gap)} in (${Math.round(gap * 2.54)} cm)`, 'Rough, and it can be several inches out. Only compare it between videos filmed from the same spot, with the same club.']);
  }
  $('balln').innerHTML = out.map(([n, big, sub]) => `<div><dt>${n}</dt><dd class="big">${big}</dd><dd class="sub">${sub}</dd></div>`).join('');
  $('balluse').hidden = same || !fits;
}
$('ballgo').onclick = () => findBall();
$('balluse').onclick = () => { if (state.busy || state.ball?.last == null) return; state.marks.impact = state.ball.hit; state.touched.add('impact'); state.cast = null; showNumbers(); $('ballp').textContent = 'Impact now uses the ball. Your tempo, impact numbers and coaching have been worked out again.'; };
$('balltap').onclick = async () => {
  if (state.busy) return; endTour(); v.pause(); const load = state.load; state.busy = true; try { await reach(state.marks.top); } catch {} state.busy = false; if (load !== state.load) return;
  const el = $('ballc'), k = Math.min(1, 1080 / v.videoWidth); el.width = Math.round(v.videoWidth * k); el.height = Math.round(v.videoHeight * k * 0.55); el.getContext('2d').drawImage(v, 0, v.videoHeight * 0.45, v.videoWidth, v.videoHeight * 0.55, 0, 0, el.width, el.height); $('ballpick').hidden = false;
};
$('ballc').onclick = e => { const r = $('ballc').getBoundingClientRect(); findBall([(e.clientX - r.left) / r.width, 0.45 + (e.clientY - r.top) / r.height * 0.55]); };
$('ballx').onclick = () => $('ballpick').hidden = true;

// ---- Casting check: the person marks the shaft on two or three frames, because the club is too blurred to find reliably
const STEP = { top: ['At the top', 'Top'], level: ['Lead forearm level', 'Forearm level'], late: ['Just before impact', 'Just before impact'] };
const pic = document.createElement('canvas');
function showCast() {
  const ok = set.view === 'face' && state.found && state.result && !state.result.wrongView && !state.result.flipped; $('cast').hidden = !ok; if (!ok) return;
  const k = state.cast, open = !!k?.now, fast = state.fps * state.slow >= 100;
  $('caststep').hidden = !open; $('castgo').hidden = open; $('castb').textContent = k?.done ? 'Check again' : 'Check for casting';
  const d = k?.done, five = x => Math.round(x / 5) * 5;
  let say = 'Casting is letting the wrist angle go too early on the way down. The app follows your body, not the club, so you mark the shaft on ' + (fast ? 'three' : 'two') + ' frames and it measures the angle.' + (fast ? '' : ' This clip is at normal speed, so the club may be blurred. Slow motion works much better.');
  if (k?.none) say = 'The app could not find the moment your lead forearm is level in this clip, so it cannot check for casting. Check the top and impact positions under the video, then try again.';
  if (d) say = d.level == null ? 'Without the forearm-level frame there is not enough to judge casting. Try a clip where the club stays in the picture.'
    : d.top != null && d.top - d.level < 15 && d.level < 70 ? 'You hold on to the angle you have, but you do not set much of it going back. That is a different thing from casting.'
    : d.level >= 80 ? 'No sign of casting here. You keep most of your wrist angle until your forearm is level.' : d.level >= 70 ? 'Borderline. You lose some wrist angle early, but not a lot. Check another swing.'
    : 'It looks like you are casting. Too much wrist angle has gone by the time your forearm is level.';
  $('castp').textContent = say;
  $('castn').innerHTML = d && !open ? ['top', 'level', 'late'].filter(n => d[n] != null).map(n => `<div><dt>${STEP[n][1]}</dt><dd class="big">about ${five(d[n])}°</dd><dd class="sub">${{ top: 'Wrist angle set at the top.', level: 'This one decides it. 80° or more is good, under 70° suggests casting.', late: 'For interest only: blur makes this one rough.' }[n]}</dd></div>`).join('') : '';
}
$('castb').onclick = async () => {
  if (state.busy || !state.marks) return;
  const t = S.castTimes(state.frames, state.marks, { hand: set.hand, slow: state.slow, fps: state.fps });
  if (!t) { state.cast = { none: true }; return showCast(); }
  state.cast = { list: Object.keys(t), steps: Object.fromEntries(Object.entries(t).map(([n, x]) => [n, { t: x, base: x, taps: [] }])), now: Object.keys(t)[0], before: state.cast?.done ? state.cast : null };
  showCast(); await castFrame();
};
async function castFrame() {
  endTour();
  const k = state.cast, s = k.steps[k.now]; v.pause(); state.busy = true; let t = null; try { t = await reach(s.t); } catch {} state.busy = false;
  if (state.cast !== k) return;
  if (t == null) { $('castq').textContent = 'That frame did not load. Try the next or previous one.'; return; }
  s.t = t; const p = T.poseAt(state.frames, t), W = v.videoWidth, H = v.videoHeight, h = p && T.hands(p) || [0.5, 0.5], side = Math.min(W, H) * 0.9;
  k.box = [Math.min(W - side, Math.max(0, h[0] * W - side / 2)), Math.min(H - side, Math.max(0, h[1] * H - side / 2)), side];
  pic.width = pic.height = $('castc').width = $('castc').height = Math.min(1080, Math.round(side));
  pic.getContext('2d').drawImage(v, ...k.box, side, 0, 0, pic.width, pic.height); castDraw();
}
function castDraw() {
  const k = state.cast, s = k.steps[k.now], el = $('castc'), x = el.getContext('2d'), z = el.width, [bx, by, side] = k.box, u = z / 130;
  const at = q => [(q[0] * v.videoWidth - bx) / side * z, (q[1] * v.videoHeight - by) / side * z], p = T.poseAt(state.frames, s.t);
  x.drawImage(pic, 0, 0);
  const seg = (a, b, col) => { for (const [w, c2] of [[u * 1.7, 'rgba(0,0,0,.55)'], [u * 0.9, col]]) { x.lineWidth = w; x.strokeStyle = c2; x.lineCap = 'round'; x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); } };
  if (p) seg(...(set.hand === 'right' ? [13, 15] : [14, 16]).map(i => at(p[i])), RED);
  if (s.taps.length === 2) seg(...s.taps.map(at), LIME);
  for (const q of s.taps) { x.beginPath(); x.arc(...at(q), u * 1.6, 0, 7); x.fillStyle = LIME; x.fill(); x.lineWidth = u * 0.5; x.strokeStyle = '#000'; x.stroke(); }
  const n = k.list.indexOf(k.now), a = s.taps.length === 2 && p ? S.hinge(p, set.hand, aspect(), ...s.taps) : null; s.angle = a;
  $('casth').textContent = `${STEP[k.now][0]} (${n + 1} of ${k.list.length})`;
  $('castq').textContent = ['Tap the shaft just past your hands.', 'Now tap the shaft again, as far toward the clubhead as you can see it.', a == null ? '' : `Wrist angle: about ${Math.round(a / 5) * 5}°. If the line sits on the shaft, tap ${n + 1 < k.list.length ? 'Next' : 'Finish'}.`][s.taps.length];
  $('cnext').textContent = n + 1 < k.list.length ? 'Next' : 'Finish'; $('cnext').disabled = a == null; $('cundo').disabled = !s.taps.length;
  const far = Math.max(1, Math.round(0.017 * state.fps * state.slow)) + 0.5;
  $('cprev').disabled = s.t - 1 / state.fps < s.base - far / state.fps; $('cnextf').disabled = s.t + 1 / state.fps > s.base + far / state.fps;
}
$('castc').onclick = e => {
  const k = state.cast; if (!k?.now || state.busy || !k.box) return;
  const s = k.steps[k.now], r = $('castc').getBoundingClientRect(), q = [(k.box[0] + (e.clientX - r.left) / r.width * k.box[2]) / v.videoWidth, (k.box[1] + (e.clientY - r.top) / r.height * k.box[2]) / v.videoHeight];
  if (s.taps.length === 2) s.taps = [];
  if (s.taps.length && Math.hypot((q[0] - s.taps[0][0]) * v.videoWidth, (q[1] - s.taps[0][1]) * v.videoHeight) < k.box[2] * 0.08) { $('castq').textContent = 'Those two points are too close together. Tap farther along the shaft.'; return; }
  s.taps.push(q); castDraw();
};
const nudge = n => { const k = state.cast; if (!k?.now || state.busy) return; const s = k.steps[k.now]; s.t += n / state.fps; s.taps = []; castFrame(); };
$('cprev').onclick = () => nudge(-1); $('cnextf').onclick = () => nudge(1);
$('cundo').onclick = () => { state.cast.steps[state.cast.now].taps.pop(); castDraw(); };
$('cbri').onclick = () => { const on = $('cbri').getAttribute('aria-pressed') !== 'true'; $('cbri').setAttribute('aria-pressed', on); $('castc').style.filter = on ? 'brightness(1.9) contrast(1.1)' : ''; };
$('cstop').onclick = () => { state.cast = state.cast.before; showCast(); goTo(state.pick); };
function castOn(skip) {
  const k = state.cast; if (!k?.now || state.busy) return; if (skip) { k.steps[k.now].taps = []; k.steps[k.now].angle = null; }
  const n = k.list[k.list.indexOf(k.now) + 1];
  if (n) { k.now = n; return castFrame(); }
  k.now = null; k.done = Object.fromEntries(k.list.map(x => [x, k.steps[x].angle ?? null])); showNumbers(); $('cast').scrollIntoView({ block: 'start' });
}
$('cnext').onclick = () => castOn(false); $('cskip').onclick = () => castOn(true);

// ---- Saved swings, kept in this browser only
function dayOf(ms) { const d = new Date(ms > 1e12 && ms <= Date.now() ? ms : Date.now()), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; }
const nice = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };
const label = s => nice(s.day) + (s.note ? `, ${s.note}` : '');
const store = { // 'swings' holds pictures and numbers; 'videos' holds the videos people chose to keep, with their tracking
  db: null,
  open() {
    return this.db ||= new Promise((ok, no) => {
      const r = indexedDB.open('golf-swings', 2);
      r.onupgradeneeded = () => { for (const n of ['swings', 'videos']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, { keyPath: 'id' }); };
      r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); this.db = null; }; ok(r.result); };
      r.onerror = () => no(r.error); r.onblocked = () => no(Object.assign(new Error('blocked'), { name: 'OtherTab' }));
    });
  },
  async run(names, mode, fn) { const db = await this.open(); return new Promise((ok, no) => { const t = db.transaction(names, mode), q = fn(...names.map(n => t.objectStore(n))); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); },
  all() { return this.run(['swings'], 'readonly', s => s.getAll()); },
  put(list) { return this.run(['swings'], 'readwrite', s => { list.forEach(x => s.put(x)); }); },
  del(id) { return this.run(['swings', 'videos'], 'readwrite', (s, w) => { s.delete(id); w.delete(id); }); },
  videoIds() { return this.run(['videos'], 'readonly', w => w.getAllKeys()); },
  video(id) { return this.run(['videos'], 'readonly', w => w.get(id)); },
  putVideo(x) { return this.run(['videos'], 'readwrite', w => { w.put(x); }); },
  delVideo(id) { return this.run(['videos'], 'readwrite', w => { w.delete(id); }); }
};
const mb = n => n < 1e6 ? 'under 1 MB' : `${Math.round(n / 1e6)} MB`;
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
let swings = [], videos = new Set(), openId = null, hv = 'face', hp = 'top', canStore = true;
function showKeep() {
  const r = state.result; $('keep').hidden = !canStore || !r || r.wrongView || r.flipped; if ($('keep').hidden) return;
  $('kgo').textContent = state.savedId ? 'Update saved swing' : 'Save swing'; if (!state.savedId) $('kmsg').textContent = ''; $('kvs').textContent = state.file ? `(${mb(state.file.size)})` : '';
}
$('kgo').onclick = async () => {
  if (state.busy || !state.result) return; endTour();
  const view = set.view, noSetup = state.unsure.includes('setup') && !state.touched.has('setup'), pics = {}, load = state.load, marks = { ...state.marks }, r = state.result, p = state.advice?.picks?.[0];
  v.pause(); state.busy = true; $('kgo').disabled = true; $('kmsg').textContent = 'Saving';
  try {
    for (const n of H.PICS) {
      const t = await reach(marks[n]); if (t == null) continue;
      const k = 480 / Math.max(v.videoWidth, v.videoHeight) * 1.35, x = el('canvas'); x.width = Math.round(v.videoWidth * k); x.height = Math.round(v.videoHeight * k);
      const q = x.getContext('2d'); q.drawImage(v, 0, 0, x.width, x.height); paint(q, x.width, x.height, t, { body: true }); pics[n] = x.toDataURL('image/jpeg', 0.72);
    }
    if (load !== state.load) return;
    const id = state.savedId || `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const s = H.clean({ id, day: $('kday').value || dayOf(), saved: swings.find(q => q.id === id)?.saved || Date.now(), view, hand: set.hand, note: $('knote').value.trim(), focus: p?.title || '', nums: H.numbers(r, view, noSetup), pics });
    await store.put([s]); navigator.storage?.persist?.().catch(() => {});
    state.savedId = id; hv = view; $('kmsg').textContent = await keepVideo(id); await loadSwings();
  } catch (e) { console.error(e); $('kmsg').textContent = e?.name === 'QuotaExceededError' ? 'There is no room left. Delete some saved swings and try again.' : 'That did not save. Please try again.'; }
  finally { state.busy = false; $('kgo').disabled = false; if (load === state.load) { showKeep(); v.currentTime = Math.min(v.duration, state.marks[state.pick] + 0.4 / state.fps); } }
};
// The pictures and numbers are already safe by now, so a video that does not fit only costs the video.
async function keepVideo(id) {
  const had = videos.has(id), file = state.file;
  try {
    if (!$('kvid').checked) { if (had) await store.delVideo(id); return had ? 'Saved, and the video was removed.' : 'Saved. It is in My swings.'; }
    if (!had) { const e = await navigator.storage?.estimate?.().catch(() => null); if (e?.quota && e.quota - e.usage < file.size * 1.1) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); }
    await store.putVideo({ id, file, size: file.size, track: trackData() }); return 'Saved with its video. It is in My swings.';
  } catch (e) { console.error(e); return `Your pictures and numbers are saved, but the video is not. ${e?.name === 'QuotaExceededError' ? 'There is not enough room for it.' : 'This browser would not keep it.'}`; }
}
async function loadSwings() {
  sClose();
  try { swings = H.order((await store.all()).map(H.clean).filter(Boolean)); videos = new Set(await store.videoIds()); } catch (e) { console.error(e); canStore = false; state.otherTab = e?.name === 'OtherTab'; showKeep(); }
  if (swings.length && !swings.some(s => s.view === hv)) hv = swings.at(-1).view;
  showHistory();
}
function options(sel, list, want) { sel.replaceChildren(...list.map(s => { const o = el('option', label(s)); o.value = s.id; return o; })); sel.value = want; }
function showHistory() {
  $('hbody').hidden = !swings.length; $('bout').disabled = !swings.length;
  $('hempty').textContent = state.otherTab ? 'This app is open in another tab. Close that one, then reload this page to see your swings.' : !canStore ? 'This browser is not letting the page keep anything, so swings cannot be saved here. Private browsing often causes this.' : swings.length ? '' : 'Nothing saved yet. Track a swing, then save it to compare it with the next one.'; $('hempty').hidden = !$('hempty').textContent;
  if (!swings.length) return;
  $('hview').innerHTML = seg('hv', [['face', 'Face-on'], ['dtl', 'Down the line']], hv); $('cpos').innerHTML = seg('hp', H.PICS.map(p => [p, LABEL[p]]), hp);
  const mine = swings.filter(s => s.view === hv), a = $('ca').value, b = $('cb').value, has = id => mine.some(s => s.id === id);
  $('cmp').hidden = mine.length < 2; $('tr').hidden = !mine.length;
  if (mine.length > 1) { const nb = has(b) && b !== state.oldLast ? b : mine.at(-1).id; options($('cb'), mine, nb); options($('ca'), mine, has(a) && a !== nb ? a : mine.filter(s => s.id !== nb).at(-1).id); showCompare(); }
  state.oldLast = mine.at(-1)?.id;
  const ms = H.forView(hv), tm = $('tm').value; $('tm').replaceChildren(...ms.map(m => { const o = el('option', m.name); o.value = m.id; return o; })); $('tm').value = ms.some(m => m.id === tm) ? tm : ms[0].id; showTrend();
  $('list').replaceChildren(...[...swings].reverse().map(s => {
    const li = el('li'), op = el('button', null, 'open'), im = s.pics.top ? el('img') : el('span'), tx = el('span'); if (s.pics.top) { im.src = s.pics.top; im.alt = ''; }
    tx.append(el('strong', label(s)), el('small', (s.view === 'face' ? 'Face-on' : 'Down the line') + (videos.has(s.id) ? '. Video kept' : '') + (s.focus ? `. ${s.focus}` : '')));
    op.id = `open-${s.id}`; op.setAttribute('aria-expanded', s.id === openId); op.append(im, tx);
    op.onclick = () => { openId = openId === s.id ? null : s.id; showHistory(); $(op.id).focus({ preventScroll: true }); if (openId) $(op.id).scrollIntoView({ block: 'nearest' }); };
    const del = sure('Delete', async () => { await store.del(s.id); if (state.savedId === s.id) { state.savedId = null; showKeep(); } await loadSwings(); }); del.setAttribute('aria-label', `Delete swing from ${label(s)}`);
    li.append(op, del); if (s.id === openId) li.append(details(s)); return li;
  }));
}
// A button that needs a second tap before it does anything.
function sure(text, act) {
  const b = el('button', text);
  b.onclick = async () => {
    if (b.dataset.sure) { try { await act(); } catch (e) { console.error(e); b.textContent = 'That did not work'; } return; }
    b.dataset.sure = 1; b.textContent = 'Tap to confirm'; setTimeout(() => { delete b.dataset.sure; b.textContent = text; }, 4000);
  };
  return b;
}
function details(s) {
  const box = el('div', null, 'det stack'), msg = el('p'); msg.setAttribute('role', 'status');
  if (videos.has(s.id)) {
    const row = el('div', null, 'row'), play = el('button', 'Play video', 'main');
    play.onclick = async () => {
      if (state.busy) return; msg.textContent = 'Opening';
      try { const k = await store.video(s.id); if (!k) throw 0; msg.textContent = ''; await tab('video'); scrollTo({ top: 0 }); await openVideo(k.file, { swing: s, track: k.track }); } catch (e) { console.error(e); msg.textContent = 'That video could not be opened.'; }
    };
    row.append(play, sure('Remove video', async () => { await store.delVideo(s.id); if (state.savedId === s.id) $('kvid').checked = false; await loadSwings(); })); box.append(row, msg);
  }
  const four = el('div', null, 'four');
  for (const n of H.PICS) if (s.pics[n]) { const f = el('figure'), i = el('img'); i.src = s.pics[n]; i.alt = `${LABEL[n]}, ${label(s)}`; f.append(i, el('figcaption', LABEL[n])); four.append(f); }
  const t = el('table'), h = el('tr'), th = x => { const e = el('th', x); e.scope = 'col'; return e; }, head = el('thead'), body = el('tbody'); h.append(th('Measure'), th('This swing'), th('Aim for')); head.append(h);
  for (const m of H.forView(s.view)) { const x = s.nums[m.id]; if (x == null) continue; const tr = el('tr'), n = el('th', m.name); n.scope = 'row'; tr.append(n, el('td', m.show(x) + (H.off(m, x) ? '' : ' \u2713'), H.off(m, x) ? '' : 'better'), el('td', m.aim)); body.append(tr); }
  t.append(head, body); box.append(four);
  if (body.rows.length) box.append(t, el('p', '\u2713 means it is on target.', 'note'));
  const r = s.focus && C.RULES.find(q => q.title === s.focus);
  if (r) { const ol = el('ol'); ol.append(...r.steps.map(x => el('li', x))); box.append(el('h4', `To work on: ${r.title}`), el('p', r.why), el('strong', `Drill: ${r.drill}`), ol); }
  else if (s.focus) box.append(el('h4', `To work on: ${s.focus}`));
  if (!videos.has(s.id)) box.append(el('p', 'The video was not kept, so this swing cannot be played. To see it move, choose the original from your gallery.', 'note'));
  return box;
}
const SAY = { better: 'Better', worse: 'Worse', same: 'About the same', fine: 'Fine in both', none: 'No comparison' };
function showCompare() {
  const two = ['ca', 'cb'].map(i => swings.find(s => s.id === $(i).value)); if (two.some(s => !s)) return;
  $('cpics').replaceChildren(...two.map(s => { const f = el('figure'); if (s.pics[hp]) { const i = el('img'); i.src = s.pics[hp]; i.alt = `${LABEL[hp]}, ${label(s)}`; f.append(i); } f.append(el('figcaption', s.pics[hp] ? label(s) : `${label(s)}. No picture.`)); return f; }));
  $('cmpt').tBodies[0].replaceChildren(...H.forView(hv).map(m => {
    const [a, b] = two.map(s => s.nums[m.id]), c = H.change(m, a, b), tr = el('tr'), th = el('th', m.name); th.scope = 'row';
    tr.append(th, el('td', a == null ? 'Not measured' : m.show(a)), el('td', b == null ? 'Not measured' : m.show(b)), el('td', SAY[c], c)); return a == null && b == null ? null : tr;
  }).filter(Boolean));
  const none = two.filter(s => !videos.has(s.id)); $('splay').hidden = none.length > 0;
  $('swhy').textContent = none.length ? `To play these side by side, both need their video. Not kept for: ${[...new Set(none.map(label))].join('; ')}. Track that swing again from your gallery and save it with "Keep the video too" ticked.` : '';
  if (both.key && both.key !== two.map(s => s.id).join()) none.length ? sClose() : sOpen();
}
function showTrend() {
  const m = H.METRICS.find(q => q.id === $('tm').value), pts = swings.filter(s => s.view === hv && s.nums[m.id] != null).map(s => ({ s, x: s.nums[m.id] }));
  $('trh').textContent = m.name; $('trt').tBodies[0].replaceChildren(...pts.map(({ s, x }) => { const tr = el('tr'); tr.append(el('td', nice(s.day)), el('td', s.note), el('td', m.show(x))); return tr; }));
  const first = pts[0], last = pts.at(-1), c = pts.length > 1 && H.change(m, first.x, last.x);
  $('trs').textContent = !pts.length ? (m.id === 'cast' ? 'No values yet. Run the casting check on a swing before you save it.' : 'No values yet for this one.') : pts.length === 1 ? `One value so far: ${m.show(first.x)}. Aim for ${m.aim}. Save another swing to see a trend.`
    : `${m.show(first.x)} on the first swing, ${m.show(last.x)} on the latest. ${{ better: 'That is closer to your target.', worse: 'That is further from your target.', same: 'No clear change yet.', fine: 'Both are on target.' }[c]} Aim for ${m.aim}.`;
  $('chart').hidden = pts.length < 2; $('tip').hidden = true; if (pts.length > 1) plot(m, pts);
}
function plot(m, pts) {
  const svg = $('ts'), W = svg.clientWidth || 340, h = 220, L = 46, R = 14, Tp = 14, B = 30, xs = pts.map(p => p.x), lim = m.goal.filter(g => g != null);
  let lo = Math.min(...xs, ...lim), hi = Math.max(...xs, ...lim); const pad = (hi - lo || 1) * 0.12; lo -= pad; hi += pad; if (Math.min(...xs, ...lim) >= 0) lo = Math.max(0, lo);
  const raw = (hi - lo) / 3, p10 = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 5, 10].map(q => q * p10).find(q => q >= raw * 0.8), X = i => L + 8 + (W - L - R - 16) * i / (pts.length - 1), Y = x => Tp + (h - Tp - B) * (hi - x) / (hi - lo);
  const ticks = []; for (let q = Math.ceil(lo / st) * st; q <= hi + 1e-9; q += st) ticks.push(Math.abs(q) < 1e-9 ? 0 : q);
  const y1 = Y(Math.min(hi, m.goal[1] ?? hi)), y2 = Y(Math.max(lo, m.goal[0] ?? lo)), unit = /\u00b0/.test(m.show(1)) ? '\u00b0' : '';
  svg.setAttribute('viewBox', `0 0 ${W} ${h}`); svg.setAttribute('aria-label', `${m.name} over ${pts.length} swings. ${$('trs').textContent}`);
  const low = y1 - Tp > h - B - y2; // put the band's name where it has room inside the band
  svg.innerHTML = `<rect x="${L}" y="${y1}" width="${W - L - R}" height="${Math.max(0, y2 - y1)}" fill="var(--key)" opacity=".13"/>`
    + ticks.map(q => `<path d="M${L} ${Y(q)}H${W - R}" stroke="var(--line)"/><text x="${L - 8}" y="${Y(q) + 5}" text-anchor="end" font-size="14" fill="var(--soft)">${+q.toFixed(2)}${unit}</text>`).join('')
    + `<text x="${W - R - 6}" y="${low ? y2 - 7 : y1 + 17}" text-anchor="end" font-size="14" fill="var(--soft)">Target</text>`
    + `<path d="M${pts.map((p, i) => `${X(i)} ${Y(p.x)}`).join('L')}" fill="none" stroke="var(--key)" stroke-width="2" stroke-linejoin="round"/>`
    + pts.map((p, i) => `<circle cx="${X(i)}" cy="${Y(p.x)}" r="5" fill="var(--key)" stroke="var(--bg)" stroke-width="2"/>`).join('')
    + `<text x="${L}" y="${h - 6}" font-size="14" fill="var(--soft)">${nice(pts[0].s.day)}</text><text x="${W - R}" y="${h - 6}" text-anchor="end" font-size="14" fill="var(--soft)">${nice(pts.at(-1).s.day)}</text>`;
  svg.onpointermove = svg.onpointerdown = e => {
    const r = svg.getBoundingClientRect(), i = Math.max(0, Math.min(pts.length - 1, Math.round((e.clientX - r.left - L - 8) / (W - L - R - 16) * (pts.length - 1)))), t = $('tip');
    t.replaceChildren(el('strong', m.show(pts[i].x)), el('div', label(pts[i].s))); t.hidden = false; const w = t.offsetWidth, hh = t.offsetHeight; t.style.left = Math.max(0, Math.min(W - w, X(i) - w / 2)) + 'px'; t.style.top = (Y(pts[i].x) - hh - 12 < 0 ? Y(pts[i].x) + 12 : Y(pts[i].x) - hh - 12) + 'px';
  };
  svg.onpointerleave = () => $('tip').hidden = true;
}
$('hview').onchange = e => { hv = e.target.value; showHistory(); $('hv-' + hv).focus({ preventScroll: true }); };
$('cpos').onchange = e => { hp = e.target.value; showCompare(); if (both.line) sJump(hp); };
$('ca').onchange = $('cb').onchange = showCompare; $('tm').onchange = showTrend;
// ---- Two saved swings playing together
const both = { key: null, load: 0, sides: [], line: null, u: 0, on: false, mode: 'steps', speed: 0.25, skel: true, over: false, yaw: 0, pitch: 0 };
const sEl = [...document.querySelectorAll('#sboxes figure')].map(f => ({ box: f.querySelector('.sbox'), in: f.querySelector('.sbox>div'), v: f.querySelector('video'), c: f.querySelector('canvas'), cap: f.querySelector('figcaption') }));
$('sspeed').innerHTML = seg('ssp', [['0.5', '\u00bd'], ['0.25', '\u00bc'], ['0.125', '\u215b']], '0.25'); $('smode').innerHTML = seg('smd', [['steps', 'Every position'], ['impact', 'Impact only']], 'steps');
function sPause() { if (!both.on) return; both.on = false; playing('spp', false); sEl.forEach(e => e.v.pause()); sSeek(); }
function sClose() {
  both.load++; both.on = false; both.key = both.line = null; playing('spp', false); $('sbs').hidden = true; $('sgo').hidden = $('cpics').hidden = false; $('splay').disabled = false; $('splay').textContent = 'Play side by side';
  for (const s of both.sides) URL.revokeObjectURL(s.url); both.sides = []; for (const e of sEl) if (e.v.src) { e.v.pause(); e.v.removeAttribute('src'); e.v.load(); }
}
async function sOpen() {
  if (state.busy) return; const two = ['ca', 'cb'].map(i => swings.find(s => s.id === $(i).value)); sClose(); const load = both.load;
  both.key = two.map(s => s.id).join(); $('splay').disabled = true; $('splay').textContent = 'Opening'; v.pause();
  try {
    const kept = await Promise.all(two.map(s => store.video(s.id))); if (load !== both.load) return; if (kept.some(k => !k?.track?.marks)) throw new Error('missing');
    both.sides = kept.map((k, i) => ({ ...k.track, url: URL.createObjectURL(k.file), swing: two[i], shown: k.track.marks.setup }));
    // Playing for a moment makes phones load the picture.
    await Promise.all(sEl.map((e, i) => new Promise((ok, no) => { e.v.onloadeddata = ok; e.v.onerror = no; e.v.src = both.sides[i].url; e.v.load(); setTimeout(no, 20000); }).then(() => e.v.play()).catch(x => { if (!e.v.videoWidth) throw x; }).then(() => e.v.pause())));
    if (load !== both.load) return;
  } catch (e) { if (load !== both.load) return; console.error(e); sClose(); $('swhy').textContent = 'Those videos could not be opened together. Try again, or play them one at a time from the list below.'; return; }
  both.sides.forEach((s, i) => {
    s.ratio = sEl[i].v.videoWidth / sEl[i].v.videoHeight; s.pose = T.poseAt(s.frames, s.marks.setup, 1) || s.frames.find(f => f.p).p; sEl[i].cap.textContent = label(s.swing);
    s.model = F.build(s.frames, { aspect: s.ratio, slow: s.slow || 1, setup: s.marks.setup, view: s.view });
  });
  const [a, b] = both.sides, can = a.model && b.model && a.hand === b.hand && a.view === b.view; if (can) a.model = F.onto(a.model, b.model);
  $('s3d').hidden = !can; if (!can) both.over = false; both.yaw = both.pitch = 0;
  $('sgo').hidden = $('cpics').hidden = true; $('sbs').hidden = false; $('sover').hidden = !both.over; $('s3d').setAttribute('aria-pressed', both.over); sLine(); sFit(); sJump(hp);
}
function sLine() {
  const [a, b] = both.sides, l = both.line = P.line({ ...a, slow: a.slow || 1 }, { ...b, slow: b.slow || 1 }, both.mode);
  $('smarks').innerHTML = both.mode === 'impact' ? mk('impact') : H.PICS.map(mk).join(''); function mk(n) { return `<i style="left:${100 * (l.when(n) - l.start) / (l.end - l.start)}%"></i>`; }
  $('snote2').textContent = both.mode === 'impact' ? 'Both play at their true speed and meet at impact, so you can see who is quicker.' : l.late ? 'One clip starts mid-swing, so these line up from the top onwards.' : 'One is stretched to match the other, so setup, top, impact and finish happen together.';
}
function sFit() {
  if (!both.line) return; const W = sEl[0].box.clientWidth, Hh = sEl[0].box.clientHeight, d = Math.min(devicePixelRatio || 1, 2); if (!W) return;
  P.frame(both.sides.map(s => ({ p: s.pose, ratio: s.ratio })), W, Hh).forEach((r, i) => { for (const k in r) sEl[i].in.style[k] = r[k] + 'px'; sEl[i].c.width = Math.round(r.width * d); sEl[i].c.height = Math.round(r.height * d); });
  $('sfig').width = Math.round($('sfig').clientWidth * d); $('sfig').height = Math.round($('sfig').clientHeight * d); sDraw();
}
function sDraw(i) {
  if (!both.line) return;
  both.sides.forEach((s, j) => { if (i != null && i !== j) return; const c2 = sEl[j].c, x = c2.getContext('2d'); x.clearRect(0, 0, c2.width, c2.height); if (both.skel) paint(x, c2.width, c2.height, s.shown, { body: true, path: true, frames: s.frames, hand: s.hand, marks: s.marks }); });
  if (both.over) sFigures();
}
function sFigures() {
  const f = $('sfig'), W = f.width, Hh = f.height, x = f.getContext('2d'), [a, b] = both.sides, ORANGE = '#ffa62b', one = { yaw: both.yaw, pitch: both.pitch, hand: a.hand, filmed: a.view, dpr: Math.min(devicePixelRatio || 1, 2) };
  if (!W) return; if (pic2.width !== W || pic2.height !== Hh) { pic2.width = W; pic2.height = Hh; }
  F.paint(x, W, Hh, b.model, F.at(b.model, b.shown, 0.15 * (b.slow || 1)), { ...one, now: b.shown, marks: b.marks, colors: { lead: RED, trail: BLUE, path: '#fff' } });
  F.paint(pic2.getContext('2d'), W, Hh, a.model, F.at(a.model, a.shown, 0.15 * (a.slow || 1)), { ...one, now: a.shown, marks: a.marks, bare: true, tint: ORANGE, colors: { lead: ORANGE, trail: ORANGE, path: ORANGE } });
  x.globalAlpha = 0.62; x.drawImage(pic2, 0, 0); x.globalAlpha = 1;
  const up = both.pitch > 1.5; for (const q of $('sviews').children) q.setAttribute('aria-pressed', up ? q.dataset.v === 'up' : both.pitch === 0 && q.dataset.v !== 'up' && Math.abs(both.yaw - F.turnFor(a.view, q.dataset.v, a.hand)) < 0.01);
}
const pic2 = document.createElement('canvas');
// Paused: put both videos on the exact frame. A seek that arrives while one is running waits its turn.
function sSeek() {
  if (!both.line) return; const l = both.line; $('sscrub').value = Math.round(1000 * (both.u - l.start) / (l.end - l.start));
  sEl.forEach((e, i) => { const t = Math.min(e.v.duration, l.video(i, both.u) + 0.4 / (both.sides[i].fps || 30)); if (e.v.seeking) e.want = t; else { e.want = null; if (Math.abs(e.v.currentTime - t) > 1e-4) e.v.currentTime = t; } });
}
sEl.forEach((e, i) => {
  const seen = t => { if (!both.line) return; both.sides[i].shown = t; sDraw(i); };
  e.v.addEventListener('seeked', () => { if (e.want != null && !both.on) { const t = e.want; e.want = null; e.v.currentTime = t; } else if (!RVFC) seen(e.v.currentTime); });
  if (RVFC) { const tick = (_, m) => { seen(m.mediaTime); e.v.requestVideoFrameCallback(tick); }; e.v.requestVideoFrameCallback(tick); }
  e.box.onclick = () => sToggle();
});
function sJump(n) { sPause(); both.u = both.line.when(n); sSeek(); }
function sToggle() {
  if (!both.line) return; if (both.on) return sPause(); const l = both.line; if (both.u >= l.end - 0.02) { both.u = l.start; sSeek(); }
  v.pause(); both.on = true; playing('spp', true); let last = performance.now(); const load = both.load;
  const tick = now => {
    if (!both.on || load !== both.load) return; const dt = Math.min(0.1, (now - last) / 1000); last = now; let hold = false; const l = both.line;
    sEl.forEach((e, i) => {
      const r = l.rate(i, both.u), t = l.video(i, both.u); if (!r) { if (!e.v.paused) e.v.pause(); if (Math.abs(e.v.currentTime - t) > 0.05 && !e.v.seeking) e.v.currentTime = t; return; }
      const gap = (t - e.v.currentTime) / r; // real seconds this clip is behind
      if (e.v.paused && !e.busy) { e.busy = true; e.v.play().catch(() => {}).finally(() => e.busy = false); }
      if (e.v.seeking || gap > 0.03) hold = true; else if (gap < -0.25) e.v.currentTime = t;
      const want = Math.min(16, Math.max(0.0625, r * both.speed * (1 + Math.max(-0.6, Math.min(0.6, gap * 12))))); if (Math.abs(e.v.playbackRate / want - 1) > 0.04) e.v.playbackRate = want;
      if (!RVFC && both.sides[i].shown !== e.v.currentTime) { both.sides[i].shown = e.v.currentTime; sDraw(i); }
    });
    if (!hold) both.u += dt * both.speed; // wait for a clip that has fallen behind, so the two never drift apart
    $('sscrub').value = Math.round(1000 * (both.u - l.start) / (l.end - l.start));
    if (both.u >= l.end) { both.u = l.end; return sPause(); } requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
const sStep = n => { sPause(); const l = both.line; both.u = Math.min(l.end, Math.max(l.start, both.u + n / (both.sides.some(s => s.slow > 1) ? 60 : 30))); sSeek(); };
$('splay').onclick = sOpen; $('sclose').onclick = () => { sClose(); $('splay').focus({ preventScroll: true }); }; $('spp').onclick = sToggle; $('sback').onclick = () => sStep(-1); $('sfwd').onclick = () => sStep(1);
$('sscrub').oninput = e => { const l = both.line, x = e.target.value / 1000; sPause(); both.u = l.start + x * (l.end - l.start); sSeek(); };
$('sspeed').onchange = e => both.speed = +e.target.value; $('smode').onchange = e => { sPause(); both.mode = e.target.value; sLine(); both.u = Math.min(both.line.end, Math.max(both.line.start, both.u)); sSeek(); };
$('sskel').onclick = () => { both.skel = !both.skel; $('sskel').setAttribute('aria-pressed', both.skel); sDraw(); };
$('s3d').onclick = () => { both.over = !both.over; $('s3d').setAttribute('aria-pressed', both.over); $('sover').hidden = !both.over; sFit(); };
$('sviews').onclick = e => { const n = e.target.dataset.v; if (!n) return; both.pitch = n === 'up' ? Math.PI / 2 : 0; both.yaw = F.turnFor(both.sides[0].view, n === 'up' ? 'face' : n, both.sides[0].hand); sFigures(); };
$('sfig').onpointerdown = e => { $('sfig').setPointerCapture(e.pointerId); both.drag = e.clientX; }; $('sfig').onpointerup = $('sfig').onpointercancel = () => both.drag = null;
$('sfig').onpointermove = e => { if (both.drag == null) return; both.yaw -= (e.clientX - both.drag) * 0.012; both.drag = e.clientX; sFigures(); };
$('sfig').onkeydown = e => { const s = { ArrowLeft: 1, ArrowRight: -1 }[e.key]; if (s) { e.preventDefault(); both.yaw += s * 0.15; sFigures(); } };
new ResizeObserver(sFit).observe($('sbs')); document.addEventListener('visibilitychange', () => { if (document.hidden) sPause(); });
let chartW = 0; const chartRO = new ResizeObserver(() => { const w = $('chart').clientWidth; if (w && w !== chartW) { chartW = w; if (swings.length) showTrend(); } }); chartRO.observe($('chart'));
const inFrame = () => { try { return self !== top; } catch { return true; } };
const saver = globalThis.claude?.use ? globalThis.claude.use('downloads').catch(() => null) : Promise.resolve(null);
$('bout').onclick = async () => {
  const data = H.pack(swings), filename = `golf-swings-${dayOf()}.json`, say = t => $('bmsg2').textContent = t;
  try {
    const d = await Promise.race([saver, wait(4000).then(() => null)]);
    if (d) { await d.save({ filename, data }); return say('Backup file saved. Keep it somewhere other than this phone.'); }
    if (globalThis.claude || inFrame()) return say('Files cannot be saved from here. Open this page in your phone\'s browser, signed in to Claude, and try again.');
    const a = el('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' })); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); say('Backup file saved. Keep it somewhere other than this phone.');
  } catch (e) { say(e?.code === 'declined' ? 'Backup not saved.' : e?.code === 'rate_limited' ? 'Please wait a moment, then try again.' : 'This app cannot save files. Open the page in your phone\'s browser, or on a computer, and try again.'); }
};
$('bin').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; const say = t => $('bmsg2').textContent = t;
  try {
    const list = H.unpack(await f.text()); if (!list) return say('That is not a backup from this app.'); if (!list.length) return say('That backup has no swings in it.');
    const fresh = list.filter(s => !swings.some(q => q.id === s.id)); await store.put(fresh); await loadSwings();
    say(`${fresh.length} ${fresh.length === 1 ? 'swing' : 'swings'} added${list.length > fresh.length ? `, ${list.length - fresh.length} already here` : ''}.`);
  } catch { say('That backup could not be restored.'); }
};
loadSwings();
// On its own site the app can be installed and opened offline. Inside claude.ai it cannot.
if ('serviceWorker' in navigator && !inFrame() && !globalThis.claude) navigator.serviceWorker.register('./sw.js').catch(e => console.warn(e));
guide();
globalThis.swing = state; globalThis.pair = both;
mode();
