// Derive history solely from immutable completion/undo events; do not maintain a second count.
const PaletteHistory = (() => {
  'use strict';
  const D = typeof module === 'undefined' ? PaletteData : require('./data.js');
  const R = typeof module === 'undefined' ? PaletteRoutines : require('./routine-model.js');

  function index(doc, replay) {
    const items = new Map(doc.items.map(t => [t.id, t]));
    const latest = new Map();
    // The last still-effective completion by event insertion order, not by wall-clock time.
    for (const e of replay.active.values()) latest.set(e.target, e.id);
    return {items, latest};
  }

  function eligible(e, t, today, now, replay, latest) {
    return !!t && !t.deletedAt && e.day === today &&
      latest.get(e.target) === e.id && replay.states.get(e.target) === 'done' &&
      // A routine can already have become due again without a corresponding "return" event.
      (t.kind === 'task' || (t.kind === 'routine' && !R.describe(t, now).active));
  }

  // Immutable snapshots; later-inserted records win equal timestamps in both history views.
  function newestFirst(events) {
    return [...events].reverse().sort((a,b) => b.at<a.at?-1:b.at>a.at?1:0);
  }

  function project(doc, day, now = new Date(), replay = D.replay(doc)) {
    const {items, latest} = index(doc, replay);
    const today = D.day(now);
    return newestFirst([...replay.active.values()].filter(e => e.day === day))
      .map(e => {
        const t = items.get(e.target);
        return {
          id: e.id, name: e.name, kind: t.kind, at: e.at, day: e.day,
          localTime: e.localTime, target: e.target,
          canUndo: eligible(e,t,today,now,replay,latest),
        };
      });
  }

  function undo(doc, eventId, now = new Date()) {
    const replay = D.replay(doc);
    const e = replay.active.get(eventId);
    if (!e || e.day !== D.day(now)) return false;
    const {items, latest} = index(doc, replay);
    const t = items.get(e.target);
    if (!eligible(e,t,D.day(now),now,replay,latest)) return false;
    if (t.kind === 'routine') return R.undo(doc,t,now);
    D.action(doc,t.id,'undo',now);
    return true;
  }

  return {project, undo, newestFirst};
})();
if (typeof module !== 'undefined') module.exports = PaletteHistory;
