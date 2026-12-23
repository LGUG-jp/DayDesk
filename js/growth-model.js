// XP is a projection, never a second mutable balance. Input: a valid v1
// document (saved event order, not timestamps, which can move backwards).
const PaletteGrowth = (() => {
  'use strict';
  const D = typeof module === 'undefined' ? PaletteData : require('./data.js');
  const rules = Object.freeze({
    version: 1, maxLevel: 100, visit: 5,
    register: Object.freeze({task: 2, routine: 5, countdown: 3}), registrationLimit: 20,
    taskByWeight: Object.freeze([5, 10, 20, 30]), taskWithoutWeight: 10, routine: 5,
    quote: 2, quoteLimit: 4, rare: Object.freeze({gold: 100, legend: 500}),
  });
  const stages = [
    [1,'生まれたて'],[5,'よちよちひよこ'],[10,'かけだしひよこ'],[20,'見習いひよこ'],
    [30,'努力家ひよこ'],[40,'一人前ひよこ'],[50,'ベテランひよこ'],[60,'博士ひよこ'],
    [70,'達人ひよこ'],[80,'マスターひよこ'],[90,'伝説のひよこ'],[100,'神ひよこ'],
  ];
  const threshold = level => 5 * (level - 1) * (level + 2);
  function progress(xp) {
    xp = Math.max(0, xp);
    let low = 1, high = rules.maxLevel;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (xp >= threshold(mid)) low = mid;
      else high = mid - 1;
    }
    const max = low === rules.maxLevel, start = threshold(low);
    // At MAX the last completed interval stays full; the total itself is not capped.
    const span = max ? start - threshold(low - 1) : threshold(low + 1) - start;
    return {level: low, stage: stages.findLast(([level]) => level <= low)[1],
      earned: max ? span : xp - start, span, remaining: max ? 0 : threshold(low + 1) - xp, max};
  }
  function project(doc, onPeak) {
    const kinds = new Map(doc.items.map(t => [t.id, t.kind]));
    const days = new Map(), occupied = new Set(), active = new Map(), awards = [];
    let totalXP = 0, peakXP = 0, reportedLevel = 1;
    function dayState(day) {
      if (!days.has(day)) days.set(day, {xp: 0, registration: 0, quotes: 0, rare: null, visit: false});
      return days.get(day);
    }
    function add(e, reason, xp) {
      if (!xp) return;
      const row = {eventId: e.id, target: e.target, day: e.day, at: e.at, reason, xp};
      awards.push(row);
      dayState(e.day).xp += xp;
      totalXP += xp;
      peakXP = Math.max(peakXP, totalXP);
      if (onPeak && reportedLevel < rules.maxLevel && peakXP >= threshold(reportedLevel + 1)) {
        reportedLevel = progress(peakXP).level;
        onPeak(reportedLevel, e.day);
      }
      return row;
    }
    for (const e of doc.events) {
      const day = dayState(e.day), kind = kinds.get(e.target);
      if (e.op === 'visit' && !day.visit) {
        day.visit = true;
        add(e, 'visit', rules.visit);
      } else if (e.op === 'register') {
        const xp = Math.min(rules.register[kind], rules.registrationLimit - day.registration);
        day.registration += xp;
        add(e, kind + '-register', xp);
      } else if (e.op === 'quote-add' || e.op === 'quote-delete') {
        const xp = Math.min(rules.quote, rules.quoteLimit - day.quotes);
        day.quotes += xp;
        add(e, e.op, xp);
      } else if (e.op === 'complete') {
        const key = kind === 'routine' ? e.target + ':' + D.occurrenceDay(e) : e.target;
        if (!occupied.has(key)) {
          // No current item weight lookup: legacy and explicitly unweighted both earn 10.
          const xp = kind === 'routine' ? rules.routine : rules.taskByWeight[e.weight] ?? rules.taskWithoutWeight;
          occupied.add(key);
          active.set(e.id, {key, row: add(e, kind + '-complete', xp)});
        }
        // Compare *appearances*, not draws: a gold draw after legend shows no gold.
        const next = D.rewardPose(day.rare, null, e.celebration?.draw).rare;
        if (next !== day.rare) {
          day.rare = next;
          add(e, next, rules.rare[next]);
        }
      } else if (e.op === 'undo') {
        const credited = active.get(e.undoOf);
        if (!credited) continue;
        const {row, key} = credited;
        dayState(row.day).xp -= row.xp;
        totalXP -= row.xp;
        row.xp = 0; // remove only this completion; a rare on the very same event survives
        active.delete(e.undoOf);
        occupied.delete(key);
      }
    }
    return Object.freeze({
      rulesVersion: rules.version, totalXP, highestLevel: progress(peakXP).level,
      ...progress(totalXP),
      dailyXP: Object.freeze(Object.fromEntries(Array.from(days).filter(([, state]) => state.xp > 0).map(([day, state]) => [day, state.xp]))),
      awards: Object.freeze(awards.filter(row => row.xp).map(Object.freeze)),
    });
  }
  // Keep only the acknowledged snapshot. Ordinary note/settings edits do not
  // change the immutable event tail. Defer replay until a consumer requests it.
  function committed() {
    let last, raw, cached = project(D.empty());
    return {
      accept(json, tail, replace = false, computed = null) {
        if (!replace && last === tail) return;
        last = tail;
        raw = computed ? null : json;
        cached = computed;
      },
      read() {
        if (!cached) { cached = project(JSON.parse(raw)); raw = null; }
        return cached;
      },
    };
  }
  return {rules, threshold, progress, project, committed};
})();
if (typeof module !== 'undefined') module.exports = PaletteGrowth;
