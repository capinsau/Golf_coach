// Turns measurements into one or two priorities, by fixed rules: the same numbers always give the same advice.
// The limits are general coaching guides, set wide of the tracker's own error. They have not been reviewed by an instructor.
(function (root) {
  const one = x => Math.abs(x).toFixed(1), five = x => Math.round(x / 5) * 5;
  // over: how far past the limit, where 1 is a lot. ok: comfortably good. setup: compares with the setup position.
  const RULES = [
    { id: 'arm-top', group: 'arm', view: 'face', at: 'top', show: 'arm', sure: r => r.arm.sure, over: r => (r.arm.top - 35) / 25, ok: r => r.arm.top <= 25,
      title: 'Your lead arm folds at the top', good: 'Your lead arm stays long at the top.',
      see: r => `Your lead elbow is bent about ${five(r.arm.top)}\u00b0 at the top of the backswing. Up to about 35\u00b0 is fine here.`,
      why: 'When the arm folds, the swing gets narrower and the arm has to straighten again on the way down. That makes it harder to strike the ball the same way each time. It often comes from swinging the arms on after the body has stopped turning.',
      drill: 'Wide and short', steps: ['Swing back slowly, pushing your hands away from your chest.', 'Stop as soon as you feel the lead elbow start to fold. It will feel short, and that is fine.', 'Hold for a second, then swing through at half speed. Hit 10 like this.'],
      next: 'lead arm bend at the top under 35\u00b0' },
    { id: 'arm-impact', group: 'arm', view: 'face', at: 'impact', show: 'arm', sure: r => r.arm.sure && r.arm.sureImpact !== false, over: r => (r.arm.impact - 35) / 20,
      title: 'Your lead arm is bent at impact',
      see: r => `Your lead elbow is bent about ${five(r.arm.impact)}\u00b0 as the club meets the ball. Up to about 35\u00b0 is fine here.`,
      why: 'A bent lead arm lifts the club, which leads to thin strikes and lost distance.',
      drill: 'Glove under the arm', steps: ['Tuck a glove or headcover under your lead armpit.', 'Make waist-high to waist-high swings without letting it drop before the ball is gone.', 'Hit 10 soft shots this way.'],
      next: 'lead arm bend at impact under 35\u00b0' },
    // Needs the shaft marked by hand: r.cast = {top, level, late}, the wrist angle held at each moment.
    { id: 'cast', group: 'release', view: 'face', at: 'level', show: 'shaft', needs: r => r.cast && r.cast.level != null && (r.cast.level >= 80 || r.cast.top == null || r.cast.top - r.cast.level >= 15), over: r => (70 - r.cast.level) / 20, ok: r => r.cast.level >= 80,
      title: 'You seem to be casting the club', good: 'You keep your wrist angle well into the downswing.',
      see: r => `With your lead forearm level on the way down, about ${five(r.cast.level)}\u00b0 of wrist angle is left${r.cast.top != null ? `, from about ${five(r.cast.top)}\u00b0 at the top` : ''}. Aim for 80\u00b0 or more here.`,
      why: 'Casting means the wrist angle opens too early. The club spends its speed before it reaches the ball, and the bottom of the swing moves back, which leads to weak, heavy or thin shots.',
      drill: 'Pump and go', steps: ['Swing to the top, then bring your hands slowly down to hip height and stop.', 'Check that the club still points up, not out to the side.', 'Go back to the top and repeat three times, then swing through at half speed. Do 10 of these.'],
      next: 'wrist angle of 80\u00b0 or more with your forearm level' },
    { id: 'head-back', group: 'head', view: 'face', at: 'top', show: 'head', setup: true, sure: r => r.head.sure, over: r => (-r.head.top - 3) / 2, ok: r => Math.abs(r.head.top) <= 2,
      title: 'Your head drifts back in the backswing', good: 'Your head stays steady in the backswing.',
      see: r => `Your head moves about ${one(r.head.top)} in away from the target by the top. Up to about 3 in is fine here.`,
      why: 'If your head slides back, it has to slide forward again in time for the ball. When it does not, you hit the ground first or catch the ball thin.',
      drill: 'Head on the wall', steps: ['Without a club, take your setup with your forehead resting lightly on a cushion against a wall.', 'Cross your arms on your chest and turn back, then through, keeping the same light touch.', 'Do 10 slow turns, then hit 10 easy shots with the same feeling.'],
      next: 'head movement at the top under 3 in' },
    { id: 'head-forward', group: 'head', view: 'face', at: 'top', show: 'head', setup: true, sure: r => r.head.sure, over: r => (r.head.top - 1.5) / 1.5,
      title: 'You lean toward the target at the top',
      see: r => `Your head moves about ${one(r.head.top)} in toward the target by the top. It should stay level with where it began, or drift back slightly.`,
      why: 'Leaning toward the target going back usually means falling away from it coming down, which costs distance and clean contact.',
      drill: 'Trail foot load', steps: ['Swing to the top and stop.', 'Check that you feel more pressure under the inside of your trail foot than your lead foot.', 'Do 10 slow backswings with that check, then hit 10 easy shots.'],
      next: 'head no more than 1.5 in toward the target at the top' },
    { id: 'head-behind', group: 'head', view: 'face', at: 'impact', show: 'head', setup: true, sure: r => r.head.sure, over: r => (-r.head.impact - 4) / 2,
      title: 'Your head hangs back at impact',
      see: r => `Your head is about ${one(r.head.impact)} in behind where it started as you hit the ball. Up to about 4 in is fine here, and a driver can be a little more.`,
      why: 'Hanging back moves the bottom of the swing behind the ball, so you can hit the ground first or catch it thin.',
      drill: 'Step through', steps: ['Hit a soft shot with a short iron.', 'Let your trail foot come off the ground and step past the ball toward the target as you finish.', 'Do 10, then hit 10 normal shots that finish with your weight on your lead foot.'],
      next: 'head less than 4 in behind at impact' },
    { id: 'sway', group: 'hips', view: 'face', at: 'top', show: 'hips', setup: true, sure: r => r.hips.sure, over: r => (-r.hips.top - 2.5) / 1.5, ok: r => Math.abs(r.hips.top) <= 1.5,
      title: 'Your hips slide back instead of turning', good: 'Your hips stay centred going back.',
      see: r => `Your hips move about ${one(r.hips.top)} in away from the target by the top. Up to about 2.5 in is fine here.`,
      why: 'Sliding uses up the movement you need for turning, and it makes the bottom of your swing harder to repeat.',
      drill: 'Chair by the hip', steps: ['Put a chair just outside your trail hip at setup, almost touching.', 'Swing back slowly, turning your hip pocket behind you without pushing the chair.', 'Do 10 slow backswings, then hit 10 easy shots with the chair moved away.'],
      next: 'hip sway at the top under 2.5 in' },
    { id: 'no-shift', group: 'hips', view: 'face', at: 'impact', show: 'hips', setup: true, sure: r => r.hips.sure, over: r => (0.3 - r.hips.impact) / 1.2, ok: r => r.hips.impact >= 1,
      title: 'Your weight stays back at impact', good: 'Your hips move toward the target by impact.',
      see: r => r.hips.impact > -0.3 ? 'Your hips have not moved toward the target by the time you hit the ball.' : `Your hips are about ${one(r.hips.impact)} in behind where they started as you hit the ball.`,
      why: 'Moving onto your lead side lets the club reach the ball before the ground. Staying back leads to heavy and thin shots.',
      drill: 'Hold the finish', steps: ['Hit a soft shot and finish with nearly all your weight on your lead foot.', 'Tap your trail toe on the ground twice. If you cannot, your weight is still back.', 'Do 10, holding each finish for three seconds.'],
      next: 'hips at least 1 in toward the target at impact' },
    { id: 'hips-in', group: 'posture', view: 'dtl', at: 'impact', show: 'hips', setup: true, sure: r => r.toBall.sure, over: r => (r.toBall.impact - 1.5) / 1, ok: r => Math.abs(r.toBall.impact) <= 1,
      title: 'Your hips move toward the ball', good: 'Your hips keep their distance from the ball.',
      see: r => `Your hips are about ${one(r.toBall.impact)} in closer to the ball at impact than at setup. Up to about 1.5 in is fine here.`,
      why: 'When the hips push in, your arms lose the room they need. The usual results are blocks, hooks and shots off the heel.',
      drill: 'Chair behind you', steps: ['Set up with your backside just touching the back of a chair.', 'Swing slowly, keeping touch with it back and through. The contact moves from your trail side to your lead side.', 'Do 10 slow swings, then hit 10 easy shots with the same feeling.'],
      next: 'hips less than 1.5 in toward the ball' },
    { id: 'stand-up', group: 'posture', view: 'dtl', at: 'impact', show: 'spine', setup: true, sure: r => r.spine.sure, over: r => (r.spine.setup - r.spine.impact - 8) / 6, ok: r => Math.abs(r.spine.impact - r.spine.setup) <= 5,
      title: 'You stand up through the ball', good: 'You keep your posture into impact.',
      see: r => `Your upper body is about ${Math.round(r.spine.setup - r.spine.impact)}\u00b0 more upright at impact than at setup. Up to about 8\u00b0 is fine here.`,
      why: 'Standing up lifts the club away from the ball, so your hands have to make up the difference. That brings thin shots and shots off the toe or heel.',
      drill: 'Chair behind you', steps: ['Set up with your backside just touching the back of a chair.', 'Swing slowly, keeping touch with it and keeping your chest pointing down through the ball.', 'Do 10 slow swings, then hit 10 easy shots with the same feeling.'],
      next: 'posture change under 8\u00b0' },
    { id: 'dip', group: 'posture', view: 'dtl', at: 'impact', show: 'spine', setup: true, sure: r => r.spine.sure, over: r => (r.spine.impact - r.spine.setup - 10) / 8,
      title: 'You dip toward the ball',
      see: r => `Your upper body tilts about ${Math.round(r.spine.impact - r.spine.setup)}\u00b0 further over at impact than at setup. Up to about 10\u00b0 is fine here.`,
      why: 'Dipping lowers the club, so you can hit the ground before the ball unless you pull up at the last moment.',
      drill: 'Level head', steps: ['Stand side-on to a mirror or dark window and mark your head height with tape.', 'Make slow swings without a ball, keeping your head level with the tape until after impact.', 'Do 10, then hit 10 easy shots with the same feeling.'],
      next: 'posture change under 10\u00b0' },
    // Shares a family with posture: hips or knee pushing in is usually the same fault, so only one of them is shown.
    { id: 'no-room', group: 'room', family: 'posture', view: 'dtl', at: 'impact', show: 'room', setup: true, sure: r => r.room.sure, over: r => (r.room.setup - r.room.impact - 1.5) / 1.5, ok: r => r.room.impact - r.room.setup >= -0.5,
      title: 'Your hands run out of room', good: 'Your hands have as much room at impact as at setup.',
      see: r => `Your hands are about ${one(r.room.setup - r.room.impact)} in closer to your back knee at impact than at setup. Up to about 1.5 in is fine here.${r.room.knee > 1 ? ` Your back knee moves about ${one(r.room.knee)} in toward the ball.` : ''}`,
      why: 'With less room, your arms have to bend or lift to get past your legs. That often leads to shots off the heel, blocks and hooks.',
      drill: 'Knee to knee', steps: ['Set up without a ball and swing slowly to the top.', 'Start down by moving your back knee toward your front knee, not toward the ball.', 'Stop at impact and check that your hands have as much room as they had at setup. Do 10, then hit 10 easy shots.'],
      next: 'hands no more than 1.5 in closer to your back knee' },
    { id: 'quick', group: 'tempo', at: 'top', setup: true, over: r => (2.2 - r.ratio) / 0.6, ok: r => r.ratio >= 2.5 && r.ratio <= 3.5,
      title: 'Your backswing is rushed', good: 'Your tempo is close to 3 to 1, a common guide for good rhythm.',
      see: r => `Your backswing takes only ${r.ratio.toFixed(1)} times as long as your downswing. About 3 times is a common guide.`,
      why: 'A rushed backswing leaves no time to finish turning, so the arms tend to take over on the way down.',
      drill: 'Three and one', steps: ['Count "one, two, three" at an even pace on the way back.', 'Reach the top on "three" and hit the ball on the next beat.', 'Hit 10 soft shots, saying the count out loud.'],
      next: 'tempo between 2.5 and 3.5 to 1' },
    { id: 'slow', group: 'tempo', at: 'top', setup: true, over: r => (r.ratio - 4.2) / 1,
      title: 'Your backswing is slow for your downswing',
      see: r => `Your backswing takes ${r.ratio.toFixed(1)} times as long as your downswing. About 3 times is a common guide.`,
      why: 'A very slow backswing often leads to a sudden snatch at the top, which throws the club off its path.',
      drill: 'Three and one', steps: ['Count "one, two, three" at a brisk, even pace on the way back.', 'Reach the top on "three" and hit the ball on the next beat.', 'Hit 10 soft shots, saying the count out loud.'],
      next: 'tempo between 2.5 and 3.5 to 1' },
    { id: 'short-turn', group: 'turn', at: 'top', show: 'shoulders', setup: true, over: r => (35 - r.shoulderTurn) / 15, ok: r => r.shoulderTurn >= 70,
      title: 'Your shoulders turn very little', good: 'You make a full shoulder turn.',
      see: r => `Your shoulders turn only about ${five(r.shoulderTurn)}\u00b0 going back. This one is a rough estimate, so check it on the video.`,
      why: 'With little turn, the arms have to do the work, which costs speed and makes the path less consistent.',
      drill: 'Club across the chest', steps: ['Hold a club across your chest with crossed arms and take your setup.', 'Turn back until the lead end of the club points past the ball, as far as is comfortable.', 'Do 10 slow turns, then hit 10 easy shots with the same turn.'],
      next: 'a shoulder turn of 50\u00b0 or more' }
  ];

  // r: result of Swing.measure. o: {view, trust: 'good'|'fair'|'poor', noSetup: setup was not filmed or not found}
  function advise(r, o) {
    if (!r) return { stop: 'positions' };
    if (r.wrongView || r.flipped) return { stop: 'settings' };
    if (o.trust === 'poor') return { stop: 'tracking' };
    const mine = RULES.filter(q => !q.view || q.view === o.view), skip = { setup: false, impact: false, hidden: [] }, use = [];
    for (const q of mine) {
      if (q.needs && !q.needs(r)) continue;
      const x = q.over(r);
      if (Number.isNaN(x) || (q.group === 'turn' && r.shoulderTurn == null)) continue;
      if (q.at === 'impact' && r.noImpact) { skip.impact = true; continue; } // impact was found from hands that were lost, so wait for the person to confirm it
      if (q.setup && o.noSetup) { skip.setup = true; continue; }
      if (q.sure && !q.sure(r)) { if (!skip.hidden.includes(q.group)) skip.hidden.push(q.group); continue; }
      use.push({ q, x });
    }
    const picks = [], bad = use.filter(u => u.x > 0).sort((a, b) => b.x - a.x);
    for (const u of bad) if (picks.length < 2 && !picks.some(p => (p.family || p.group) === (u.q.family || u.q.group))) picks.push({ ...u.q, see: u.q.see(r), size: u.x });
    const off = new Set(bad.map(u => u.q.group));
    return { picks, good: use.filter(u => u.q.ok && !off.has(u.q.group) && u.q.ok(r)).map(u => u.q.good), skip };
  }
  // What each number means and how to improve it. fix: metric id -> [rule when too low, rule when too high], most useful first.
  const GUIDE = {
    tempo: { means: 'How long your backswing takes compared with your downswing. At 3 to 1, going back takes three times as long as coming down.', fix: { tempo: ['quick', 'slow'] },
      check: 'Tempo depends on the Setup, Top and Impact positions, so check those under the video first. A setup marked late makes you look quicker than you are.' },
    head: { means: 'How far your head moves sideways from where it started. A little drift away from the target is normal.', fix: { headTop: ['head-back', 'head-forward'], headImpact: ['head-behind', null] } },
    hips: { means: 'How far your hips slide sideways. Going back they should mostly turn, and by impact they should have moved a little toward the target.', fix: { hipsTop: ['sway', null], hipsImpact: ['no-shift', null] } },
    arm: { means: 'How much your lead elbow bends: your left one if you play right-handed. It does not have to be locked straight.', fix: { armTop: [null, 'arm-top'], armImpact: [null, 'arm-impact'] } },
    room: { means: 'How much space your hands have to swing past your legs at impact, compared with setup. Keeping the same room, or gaining some, is good.', fix: { room: ['no-room', null] } },
    spine: { means: 'How far you lean forward over the ball at setup. There is no single right number, because it changes with your build and the club. What matters is keeping it the same from swing to swing.', fix: {},
      tip: { name: 'Club down the back', steps: ['Hold a club along your spine so it touches the back of your head, your upper back and your tailbone.', 'Bend forward from your hips, keeping all three touching, and let your knees soften.', 'Let your arms hang, then take your grip. Do 5 before you play.'] } },
    posture: { means: 'How much your upper body lifts or dips between setup and impact.', fix: { posture: ['stand-up', 'dip'] } },
    toBall: { means: 'How far your hips push toward the ball by impact. The less, the more room your arms have.', fix: { toBall: [null, 'hips-in'] } },
    shoulders: { means: 'How far your shoulders turn from setup to the top.', fix: { shoulders: ['short-turn', null] }, check: 'This is a rough estimate from one camera, so do not chase small changes.' },
    hipTurn: { means: 'How far your hips turn from setup to the top. Good players vary a lot, so there is no target here. Your hips should turn less than your shoulders.', fix: {}, check: 'This is a rough estimate from one camera, so do not chase small changes.',
      tip: { name: 'Pocket turn', steps: ['Take your setup without a ball and put your trail hand on your trail hip pocket.', 'Turn that pocket straight behind you, letting your trail knee straighten a little without sliding sideways.', 'Do 10 slow turns, then hit 10 easy shots with the same feeling.'] } }
  };
  // nums: this swing's flat numbers. off(id, x): below 0 when under the goal, above 0 when over it, 0 inside. r: the full result.
  function explain(key, nums, off, r) {
    const g = GUIDE[key]; if (!g) return null;
    const ids = Object.keys(g.fix), rule = id => RULES.find(q => q.id === id), out = { means: g.means, check: g.check || '', faults: [], state: 'info' };
    if (!ids.length) return { ...out, drill: g.tip.name, steps: g.tip.steps };
    for (const id of ids) { const x = nums[id], o = x == null ? 0 : off(id, x), q = o && rule(g.fix[id][o < 0 ? 0 : 1]); if (q) out.faults.push({ rule: q.id, family: q.family || q.group, at: q.at, title: q.title, why: q.why, drill: q.drill, steps: q.steps, next: q.next }); }
    if (key === 'tempo' && out.faults.length && r) { const low = out.faults[0].rule === 'quick'; out.faults[0].goal = `Your downswing took ${r.down.toFixed(2)} s, so aim for a backswing of about ${(r.down * (low ? 2.5 : 3.5)).toFixed(1)} s or ${low ? 'longer' : 'shorter'}. Yours took ${r.back.toFixed(2)} s.`; }
    const known = ids.filter(id => nums[id] != null).length;
    if (out.faults.length) return { ...out, state: 'off', part: known < ids.length };
    const q = rule(g.fix[ids[0]].find(Boolean)); // nothing to fix, or nothing measured: offer the usual drill
    return { ...out, state: known === ids.length ? 'ok' : known ? 'part' : 'none', drill: q.drill, steps: q.steps };
  }
  const api = { RULES, GUIDE, advise, explain };
  if (typeof module !== 'undefined') module.exports = api; else root.Coach = api;
})(globalThis);
