import { FilesetResolver, PoseLandmarker } from './lib/vision_bundle.js';

// The pose library reports usage statistics to Google; keep everything on this device instead.
const send = globalThis.fetch.bind(globalThis);
globalThis.fetch = (u, o) => /odml\.pa\.googleapis\.com/.test(u?.url ?? u) ? Promise.resolve(new Response('')) : send(u, o);

const T = globalThis.Tracking, S = globalThis.Swing, C = globalThis.Coach, $ = id => document.getElementById(id);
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
const save = () => { try { localStorage.setItem('swing-settings', JSON.stringify(set)); } catch {} };
const seg = (name, list, cur) => list.map(([val, label]) => `<label><input type="radio" id="${name}-${val}" name="${name}" value="${val}"${val === cur ? ' checked' : ''}><span>${label}</span></label>`).join('');
$('sets').innerHTML = Object.entries(OPTS).map(([k, [title, list]]) => `<fieldset><legend>${title}</legend><div class="seg">${seg(k, list, set[k])}</div></fieldset>`).join('');
$('speeds').innerHTML = seg('speed', [['1', 'Full'], ['0.5', '½'], ['0.25', '¼'], ['0.125', '⅛']], '0.25');
$('sets').addEventListener('change', e => {
  set[e.target.name] = e.target.value;
  if (e.target.name === 'hand') state.cast = null;
  save(); guide(); draw(); if (state.frames.length) { showReport(); showNumbers(); }
});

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
    <ellipse cx="${X(92)}" cy="116" rx="17" ry="7" fill="#0b2e19"/><ellipse cx="${X(92)}" cy="164" rx="17" ry="7" fill="#0b2e19"/>
    <ellipse cx="${X(84)}" cy="140" rx="17" ry="33" fill="#d9f25c"/>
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
const LINES = [[11, 12], [23, 24], [11, 23], [12, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];
function fit() {
  if (!v.videoWidth) return;
  const r = v.videoWidth / v.videoHeight, w = Math.min(document.documentElement.clientWidth, 1000, Math.max(260, innerHeight * 0.62) * r);
  $('box').style.width = w + 'px'; $('box').style.height = w / r + 'px';
  const d = Math.min(devicePixelRatio || 1, 3); c.width = Math.round(w * d); c.height = Math.round(w / r * d);
  draw();
}
function draw() { g.clearRect(0, 0, c.width, c.height); paint(g, c.width, c.height, state.shown, state); }
// opt: {body, path}
function paint(g, W, H, now, opt) {
  const u = Math.max(2, Math.min(W, H) / 130), f = state.frames;
  if (opt.path && f.length) {
    g.lineWidth = u * 0.9; g.strokeStyle = LIME; g.lineJoin = g.lineCap = 'round'; g.setLineDash([]); g.beginPath();
    let pen = false;
    for (const { t, p } of f) {
      if (t > now + 0.001) break;
      if (!p) { pen = false; continue; }
      const h = T.hands(p); if (!h) { pen = false; continue; }
      pen ? g.lineTo(h[0] * W, h[1] * H) : g.moveTo(h[0] * W, h[1] * H); pen = true;
    }
    g.stroke();
  }
  const p = opt.body && T.poseAt(f, now);
  if (!p) return;
  const line = (a, b, col) => {
    const sure = p[a][2] >= T.SEEN && p[b][2] >= T.SEEN;
    g.beginPath(); g.moveTo(p[a][0] * W, p[a][1] * H); g.lineTo(p[b][0] * W, p[b][1] * H);
    g.lineCap = sure ? 'round' : 'butt'; g.setLineDash(sure ? [] : [u * 2, u * 1.6]);
    g.lineWidth = u * 2.1; g.strokeStyle = 'rgba(0,0,0,.45)'; g.stroke();
    g.lineWidth = u * 1.3; g.strokeStyle = col; g.stroke();
  };
  LINES.forEach(([a, b]) => line(a, b, '#fff'));
  const right = set.hand === 'right', L = right ? RED : BLUE, R = right ? BLUE : RED; // lead arm is the left one for right-handers
  line(12, 14, R); line(14, 16, R); line(11, 13, L); line(13, 15, L);
  g.setLineDash([]);
  g.beginPath(); g.arc((p[7][0] + p[8][0]) / 2 * W, (p[7][1] + p[8][1]) / 2 * H, u * 5, 0, 7);
  g.lineWidth = u * 1.1; g.strokeStyle = '#fff'; g.stroke();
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
  if (state.busy) return;
  if (!v.paused) return v.pause();
  if (v.currentTime >= state.to - 0.03 || v.currentTime < state.from - 0.05) v.currentTime = state.from;
  v.playbackRate = speed(); try { await v.play(); } catch { fail('This browser would not play the video. Tap Play again.'); }
}
function step(n) { if (state.busy) return; v.pause(); v.currentTime = Math.min(v.duration, Math.max(0, state.shown + (n + 0.4) / state.fps)); }
v.addEventListener('play', () => $('pp').textContent = 'Pause'); v.addEventListener('pause', () => $('pp').textContent = 'Play');
v.addEventListener('timeupdate', () => { if (!state.busy && !v.paused && v.currentTime >= state.to) v.pause(); });
$('pp').onclick = $('box').onclick = toggle; $('back').onclick = () => step(-1); $('fwd').onclick = () => step(1);
$('speeds').onchange = () => v.playbackRate = speed();
$('scrub').oninput = e => { if (state.busy) return; v.pause(); v.currentTime = e.target.value / 1000 * v.duration; };
for (const [id, k] of [['tBody', 'body'], ['tPath', 'path']]) $(id).onclick = () => { state[k] = !state[k]; $(id).setAttribute('aria-pressed', state[k]); draw(); };
addEventListener('keydown', e => {
  if ($('play').hidden || /INPUT|BUTTON/.test(e.target.tagName)) return;
  const f = { ' ': toggle, ArrowLeft: () => step(-1), ArrowRight: () => step(1) }[e.key]; if (f) { e.preventDefault(); f(); }
});
new ResizeObserver(fit).observe(document.documentElement);

// ---- Choosing a video and the part to track
const fail = m => { $('err').textContent = m || ''; $('err').hidden = !m; };
const range = () => $('range').textContent = `Tracking ${secs(state.from)} to ${secs(state.to)}`;
$('file').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file || state.busy) return;
  const load = ++state.load; fail(); v.pause();
  if (state.url) URL.revokeObjectURL(state.url);
  $('marks').textContent = '';
  Object.assign(state, { frames: [], marks: null, url: URL.createObjectURL(file), shown: 0 });
  for (const id of ['play', 'rep', 'meas', 'coach', 'cast', 'trim', 'box']) $(id).hidden = true;
  $('guide').hidden = false; draw();
  try {
    await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = no; v.src = state.url; v.load(); setTimeout(no, 20000); });
    if (load !== state.load) return;
    if (!isFinite(v.duration) || !v.videoWidth) throw 0;
  } catch { if (load === state.load) fail('This video could not be opened here. Try one from your phone\'s camera, or save it as an MP4 (H.264).'); return; }
  $('guide').hidden = true; $('box').hidden = $('play').hidden = false; $('fl').textContent = 'Choose another video'; fit();
  setBusy(true); $('busy').hidden = true;
  const fps = await findRate(); if (load !== state.load) return;
  setBusy(false); Object.assign(state, { fps, from: 0, to: v.duration }); range(); v.currentTime = 0; $('trim').hidden = false;
};
const edge = (k, t) => { state[k] = t; if (state.to - state.from < 0.3) { k === 'from' ? state.to = v.duration : state.from = 0; } range(); };
$('sIn').onclick = () => edge('from', Math.min(state.shown, v.duration - 0.3)); $('sOut').onclick = () => edge('to', Math.max(state.shown, 0.3));
$('sAll').onclick = () => { state.from = 0; state.to = v.duration; range(); };

// ---- Tracking
let kit = null, vision = null;
async function bytes(url, onPart) {
  const r = await fetch(url); if (!r.ok) throw new Error('download');
  const size = { full: 9398198, heavy: 30664242 }[set.model], rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onPart(n, size); }
  const all = new Uint8Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; } return all;
}
async function getKit(model, delegate) {
  if (kit && kit.model === model && kit.delegate === delegate) return kit;
  vision ||= await FilesetResolver.forVisionTasks(new URL('./lib', import.meta.url).href.replace(/\/$/, ''));
  const data = kit?.model === model ? kit.data : await bytes(`./lib/pose_${model}.bin`, (n, s) => busy(`Loading the tracker, ${(n / 1e6).toFixed(0)} of ${(s / 1e6).toFixed(0)} MB`, n / s));
  kit?.pose?.close(); kit = null;
  const pose = await PoseLandmarker.createFromOptions(vision, { baseOptions: { modelAssetBuffer: data.slice(), delegate }, runningMode: 'VIDEO', numPoses: 1 });
  return kit = { model, delegate, data, pose, clock: 0 };
}
const busy = (m, x) => { $('bmsg').textContent = m; $('bar').value = x; };
function setBusy(b) {
  state.busy = b; $('busy').hidden = !b; for (const el of document.querySelectorAll('main button:not(#stop),main input')) el.disabled = b;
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
  if (state.busy) return;
  fail(); v.pause(); state.stop = false; $('rep').hidden = $('meas').hidden = $('coach').hidden = $('cast').hidden = true; state.cast = null; $('marks').textContent = ''; setBusy(true); busy('Loading the tracker', 0);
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
  if (state.frames.length) { locate(); $('go').textContent = 'Track again'; $('box').scrollIntoView({ block: 'nearest' }); }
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
$('height').onchange = e => { set.height = +e.target.value; save(); showNumbers(); };
$('slow').onchange = e => { state.slow = +e.target.value; state.slowSet = true; showNumbers(); showReport(); };
const aspect = () => v.videoWidth / v.videoHeight;
function locate() {
  const m = S.find(state.frames, aspect()), span = state.to - state.from;
  if (!state.steadied) { T.steady(state.frames, m ? m.finish - m.setup : span / 3, aspect(), m ? m.finish + (m.finish - m.setup) / 4 : undefined); state.steadied = true; }
  state.marks = m || Object.fromEntries(S.NAMES.map((n, i) => [n, state.from + span * (i + 0.5) / 4]));
  state.found = !!m; state.unsure = m?.unsure || []; state.pick = 'setup'; state.slow = m ? S.slowBy(m) : 1; state.slowSet = false; state.touched = new Set();
  state.cut = !!m?.cut;
  $('meas').hidden = false; goTo('setup'); showNumbers(); showReport();
}

// ---- Coaching
const AT = { level: 'With your lead forearm level', setup: 'At setup', top: 'At the top', impact: 'At impact' };
const PART = { arm: 'your lead arm', head: 'your head', hips: 'your hips', posture: 'your posture' };
function showCoach(r, ready) {
  const box = $('coach'), noSetup = state.unsure.includes('setup') && !state.touched.has('setup');
  const a = ready ? C.advise(r, { view: set.view, trust: T.verdict(T.report(state.frames)), noSetup }) : { stop: 'positions' };
  box.hidden = false; state.advice = a;
  const stop = { positions: 'Set the swing positions below first, then your coaching will appear here.', settings: 'The camera angle or right- and left-handed setting does not match this video. Fix that first, then your coaching will appear here.',
    tracking: 'The tracking was not reliable enough to coach from. See the filming tips below and try another video.' }[a.stop];
  const n = a.picks?.length || 0, thin = !n && !a.good?.length;
  $('ch').textContent = stop ? 'No coaching for this one yet' : n ? (n === 1 ? 'One thing to work on' : 'Two things to work on') : thin ? 'Not enough to coach from' : 'Nothing stands out to fix';
  $('cp').textContent = stop || (n ? `${n > 1 ? 'Start with the first and leave the second until it feels easier. ' : ''}One swing can mislead, so check that it shows up in two or three before you change anything.`
    : thin ? 'What could be measured looks fine, but too much was missing to say more. Film another swing.' : 'Everything measured is inside the general guide ranges. Film from the other angle to check the rest.');
  $('tipsets').innerHTML = (a.picks || []).map((p, i) => `<article><figure><canvas id="shot${i}" hidden></canvas><figcaption>${AT[p.at]}${p.setup && ['head', 'hips', 'spine'].includes(p.show) ? '. The dashed line shows where you started.' : ''}</figcaption></figure>
    <div><h3>${p.title}</h3><p>${p.see}${p.size < 0.25 ? ' This one is only just outside the range.' : ''}</p><p>${p.why}</p><strong>Drill: ${p.drill}</strong><ol>${p.steps.map(s => `<li>${s}</li>`).join('')}</ol><p><strong>In your next video, look for:</strong> ${p.next}.</p></div></article>`).join('');
  $('good').innerHTML = (a.good || []).map(s => `<li>${s}</li>`).join(''); $('goodbox').hidden = !a.good?.length;
  const miss = [a.skip?.setup && 'Your setup was not filmed, so head, hips, posture, tempo and turn were left out.', a.skip?.hidden.length && `Part of the body was hidden, so ${a.skip.hidden.map(k => PART[k]).join(' and ')} ${a.skip.hidden.length > 1 ? 'were' : 'was'} left out.`].filter(Boolean).join(' ');
  $('cnote').textContent = stop ? '' : `${miss} Based on the swing positions below, so check those first. The ranges are general guides and have not been reviewed by an instructor. Stop any drill that hurts.`.trim();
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
  if (what === 'shoulders') line([11, 12].map(pt));
  if (what === 'spine') { line([m(s, 23, 24), m(s, 11, 12)], true); line([m(p, 23, 24), m(p, 11, 12)]); }
  if (what === 'head' || what === 'hips') {
    const [a, b] = what === 'head' ? [7, 8] : [23, 24], now = m(p, a, b), was = m(s, a, b), h = H * 0.11;
    line([[was[0], was[1] - h], [was[0], was[1] + h]], true); x.beginPath(); x.arc(now[0], now[1], u * (what === 'head' ? 5 : 2.5), 0, 7); x.lineWidth = u * 2; x.strokeStyle = LIME; x.stroke();
  }
}
function goTo(n) { state.pick = n; v.pause(); v.currentTime = Math.min(v.duration, state.marks[n] + 0.4 / state.fps); showMarks(); }
const at = n => Math.abs(state.shown - state.marks[n]) < 0.6 / state.fps;
function showPick() {
  if (!state.marks || $('meas').hidden) return;
  $('move').textContent = `Move ${LABEL[state.pick].toLowerCase()} to this frame`; $('move').disabled = state.busy || at(state.pick);
}
function showMarks() {
  const m = state.marks;
  $('pos').innerHTML = S.NAMES.map(n => `<button data-n="${n}" id="pos-${n}" aria-pressed="${n === state.pick}">${LABEL[n]}<small>${secs(m[n])}</small></button>`).join('');
  $('marks').innerHTML = S.NAMES.map(n => `<i style="left:${Math.min(100, Math.max(0, 100 * m[n] / v.duration))}%"></i>`).join('');
  $('mhelp').textContent = !state.found ? 'I could not find a full swing here, so these are placeholders. Choose each position, move the video to it, then set it.'
    : 'Tap each one to check it. If it is off, step to the right frame and move it. Impact is the hardest to find, so check that the club is at the ball.' + (state.unsure.length ? ` Check ${state.unsure.join(' and ')} closely: the clip may start or end too near the swing.` : '');
  showPick();
}
$('pos').onclick = e => { const b = e.target.closest('button'); if (b && !state.busy) { goTo(b.dataset.n); $('pos-' + state.pick).focus({ preventScroll: true }); } };
$('move').onclick = () => { state.marks[state.pick] = state.shown; state.touched.add(state.pick); if (/top|impact/.test(state.pick)) state.cast = null; showNumbers(); };
$('auto').onclick = () => locate();
const inches = x => `${Math.abs(x).toFixed(1)} in`, cm = x => `${Math.abs(x * 2.54).toFixed(0)} cm`;
const shift = (x, plus, minus) => Math.abs(x) < 0.5 ? 'almost none' : `${inches(x)} (${cm(x)}) ${x > 0 ? plus : minus}`;
const five = x => Math.round(x / 5) * 5;
function rows(r) {
  const d = x => Math.round(x) + '\u00b0', out = [['Tempo', `${r.ratio.toFixed(1)} to 1`, `Backswing ${r.back.toFixed(2)} s, downswing ${r.down.toFixed(2)} s`, true]];
  if (set.view === 'face') {
    const tgt = ['toward the target', 'away from the target'];
    const arm = x => x < 8 ? 'close to straight' : `bent about ${five(x)}\u00b0`;
    out.push(['Head movement', inches(r.head.top), `At the top: ${shift(r.head.top, ...tgt)}. At impact: ${shift(r.head.impact, ...tgt)}.`, true],
      ['Hip sway', inches(r.hips.top), `At the top: ${shift(r.hips.top, ...tgt)}. At impact: ${shift(r.hips.impact, ...tgt)}.`, r.hips.sure],
      ['Lead arm bend', `${five(r.arm.top)}\u00b0`, `At the top: ${arm(r.arm.top)}. At impact: ${arm(r.arm.impact)}.`, r.arm.sure]);
  } else {
    const c = r.spine.impact - r.spine.setup;
    out.push(['Spine angle at setup', d(r.spine.setup), 'Forward tilt from upright', r.spine.sure],
      ['Posture change', d(Math.abs(c)), `From setup to impact: ${Math.abs(c) < 2 ? 'almost none' : c < 0 ? 'you stood up' : 'you bent over more'}. Tilt was ${d(r.spine.top)} at the top and ${d(r.spine.impact)} at impact.`, r.spine.sure],
      [`Hips ${r.toBall.impact < -0.5 ? 'away from' : 'toward'} the ball`, Math.abs(r.toBall.impact) < 0.5 ? 'Steady' : inches(r.toBall.impact), `At the top: ${shift(r.toBall.top, 'toward the ball', 'away from it')}. At impact: ${shift(r.toBall.impact, 'toward the ball', 'away from it')}.`, r.toBall.sure]);
  }
  if (r.shoulderTurn != null) for (const [n, x] of [['Shoulder turn', r.shoulderTurn], ['Hip turn', r.hipTurn]]) out.push([n, `about ${five(x)}\u00b0`, 'From setup to the top. Rough: could be 15\u00b0 out either way.', true]);
  return out;
}
function showNumbers() {
  if (!state.marks || $('meas').hidden) return;
  showMarks();
  const ready = state.found || S.NAMES.slice(0, 3).every(n => state.touched?.has(n));
  if (ready && !state.found && !state.slowSet) state.slow = S.slowBy(state.marks);
  $('slow').value = state.slow;
  const r = ready ? S.measure(state.frames, state.marks, { view: set.view, hand: set.hand, aspect: aspect(), height: set.height, slow: state.slow }) : null;
  if (r && state.cast?.done) r.cast = state.cast.done;
  state.result = r; showCoach(r, ready); showCast();
  $('nums').innerHTML = r ? rows(r).map(([n, big, sub, sure]) => `<div><dt>${n}</dt><dd class="big">${big}</dd><dd class="sub">${sub}${sure ? '' : ' Partly hidden, so this is a guess.'}</dd></div>`).join('') : '';
  const w = !ready ? 'Set setup, top and impact to see your numbers.' : !r ? 'These positions need to run in order, setup, then top, then impact, on frames with a skeleton.'
    : r.wrongView ? `This looks like a ${set.view === 'face' ? 'down-the-line' : 'face-on'} video. Change the camera angle below, or these numbers will be wrong.`
    : r.flipped ? 'This does not match your settings. Check right- or left-handed, or whether the video is mirrored.'
    : state.cut && !state.touched.has('setup') ? 'This clip seems to start after your swing began, so tempo and anything measured from setup may be off. Next time, start filming a second or two earlier.' : '';
  $('warn').textContent = w; $('warn').hidden = !w;
  $('snote').textContent = 'Distances are estimates scaled from your height. ' + (state.slowSet ? '' : state.slow > 1 ? `The downswing looks slowed, so I guessed ${state.slow} times. Change it if that is wrong. It affects the seconds, not the tempo ratio.` : 'I guessed that this video plays in real time. Change it if it was slowed down.');
}

// ---- Casting check: the person marks the shaft on two or three frames, because the club is too blurred to find reliably
const STEP = { top: ['At the top', 'Top'], level: ['Lead forearm level', 'Forearm level'], late: ['Just before impact', 'Just before impact'] };
const pic = document.createElement('canvas');
function showCast() {
  const ok = set.view === 'face' && state.found && state.result && !state.result.wrongView && !state.result.flipped; $('cast').hidden = !ok; if (!ok) return;
  const k = state.cast, open = !!k?.now, fast = state.fps * state.slow >= 100;
  $('caststep').hidden = !open; $('castgo').hidden = open; $('castb').textContent = k?.done ? 'Check again' : 'Check for casting';
  const d = k?.done, five = x => Math.round(x / 5) * 5;
  let say = 'Casting is letting the wrist angle go too early on the way down. The app follows your body, not the club, so you mark the shaft on ' + (fast ? 'three' : 'two') + ' frames and it measures the angle.' + (fast ? '' : ' This clip is at normal speed, so the club may be blurred. Slow motion works much better.');
  if (k?.none) say = 'The app could not find the moment your lead forearm is level in this clip, so it cannot check for casting. Check the top and impact positions below, then try again.';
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
guide();
globalThis.swing = state;
