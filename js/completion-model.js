// Rewards are attached to immutable completion events, not to the animation or storage clock.
const PaletteCompletion = (() => {
  'use strict';
  const D = typeof module === 'undefined' ? PaletteData : require('./data.js');
  function state(d, day = D.day(new Date()), replay = D.replay(d)) {
    const reward = replay.celebrationDays.get(day);
    return {pose:reward?.pose || 'normal', rare:reward?.rare || null};
  }
  function record(d, eventId, rng = Math.random) {
    const replay = D.replay(d), last = replay.lastCelebration;
    const e = d.events.find(e => e.id === eventId && e.op === 'complete');
    // Only the successful, newly completed operation may acquire an outcome.
    // Re-render, restore, retry and duplicate callbacks never draw another result.
    if (!e || e !== d.events.at(-1) || last?.id !== eventId || e.celebration !== undefined || !replay.active.has(eventId))
      return {animation:null,...state(d,e?.day,replay)};
    let draw=null;
    if (last.first) {
      const n=rng();
      draw = n < 0.001 ? 'legend' : n < 0.011 ? 'gold' : 'normal';
    }
    e.celebration={draw,milestone:last.milestone};
    const next=D.rewardPose(last.previousRare,last.milestone,draw);
    const animation = next.rare
      ? (next.rare !== last.previousRare ? next.rare : null)
      : next.pose;
    return {animation,...next};
  }
  return {record,state};
})();
if (typeof module !== 'undefined') module.exports = PaletteCompletion;
