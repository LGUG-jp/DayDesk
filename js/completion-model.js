// Rewards are attached to immutable completion events, not to the animation or storage clock.
const PaletteCompletion = (() => {
  'use strict';
  const D = typeof module === 'undefined' ? PaletteData : require('./data.js');
  function state(d, day = D.day(new Date()), replay = D.replay(d)) {
    const reward = replay.celebrationDays.get(day);
    return {pose:reward?.pose || 'normal', rare:reward?.rare || null};
  }
  // An immediately preceding D.action may provide its fully validated result.
  // The caller must use it synchronously, without intervening changes. Update
  // the completed day's derived pose so the same result can drive rendering.
  function record(d, eventId, rng = Math.random, replay = D.replay(d)) {
    const last = replay.lastCelebration;
    const e = d.events.at(-1);
    // Only the successful, newly completed operation may acquire an outcome.
    // Re-render, restore, retry and duplicate callbacks never draw another result.
    if (!e || e.id !== eventId || e.op !== 'complete' || last?.id !== eventId || e.celebration !== undefined || !replay.active.has(eventId))
      return {animation:null,...state(d,d.events.find(x=>x.id===eventId && x.op==='complete')?.day,replay)};
    let draw=null;
    if (last.first) {
      const n=rng();
      draw = n < 0.001 ? 'legend' : n < 0.011 ? 'gold' : 'normal';
    }
    e.celebration={draw,milestone:last.milestone};
    const next=D.rewardPose(last.previousRare,last.milestone,draw);
    Object.assign(replay.celebrationDays.get(e.day),next);
    const animation = next.rare
      ? (next.rare !== last.previousRare ? next.rare : null)
      : next.pose;
    return {animation,...next};
  }
  return {record,state};
})();
if (typeof module !== 'undefined') module.exports = PaletteCompletion;
