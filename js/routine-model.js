// Rules are stored on items; immutable history keys use the ORIGINAL civil date (UTC midnight as identifier).
const PaletteRoutines = (() => {
  'use strict';
  const D = typeof module !== 'undefined' ? require('./data.js') : PaletteData;
  const C = typeof module !== 'undefined' ? require('./routine-calendar.js') : PaletteCalendar;
  const defaultCal =
    typeof module !== 'undefined' ? require('./holidays.js').calendar : PaletteHolidays.calendar;
  const later = (a, b) => (!a || a < b ? b : a);
  const key = (origin) => origin + 'T00:00:00.000Z';
  function start(t) {
    const base = t.starts || C.localDay(new Date(t.created));
    if (!t.through) return base;
    const nextDay = C.plus(t.through, 1);
    return nextDay && later(base, nextDay);
  }
  function describe(t, now = new Date(), cal = defaultCal) {
    let o = t.armed ? C.occurrence(t, t.armed, cal) : C.next(t, start(t), cal);
    if (t.armed && o && !o.day) o = C.occurrence({ ...t, holidayMode: 'none' }, t.armed, cal);
    if (!o)
      return {
        active: false,
        origin: null,
        day: null,
        time: null,
        at: Infinity,
        reason: '対象曜日はすべてスキップ',
      };
    return { ...o, active: !!t.armed || o.at <= now.getTime(), reason: t.lastReason || '未到来' };
  }
  function config(t, opts) {
    if (!C.valid(opts)) throw Error('周期の設定を確認してください。');
    for (const k of Object.keys(C.defaults())) t[k] = Array.isArray(opts[k]) ? [...opts[k]] : opts[k];
  }
  function initialize(t, now, cal = defaultCal) {
    t.starts = C.localDay(now);
    for (
      let o = C.next(t, t.starts, cal);
      o && o.day < t.starts;
      o = C.next(t, C.plus(o.origin, 1), cal)
    )
      t.through = o.origin;
    return t;
  }
  function add(d, name, opts, now = new Date(), cal = defaultCal) {
    if (!C.valid(opts) || !name.trim()) throw Error('名前と周期を確認してください。');
    const t = D.create(d, 'routine', name.trim(), now);
    config(t, opts);
    // No retrospective allocation before registration; today's slot is due even if its time passed.
    return initialize(t, now, cal);
  }
  // After an action, compress all already-due nominal slots into a single cursor.
  // Even a future nominal date can have moved back to today, so continue until the first future occurrence.
  function consumed(t, now, o, cal) {
    const today = C.localDay(now);
    // For roll-forward, earlier candidates may still be waiting through a long holiday; start
    // just before the current closed run. For all other modes no date before yesterday can be future.
    let anchor = today;
    if (t.holidayMode === 'after') {
      const reverse = { ...t, holidayMode: 'before' };
      anchor = C.adjust(reverse, C.plus(today, -1), cal).day;
    }
    let high = later(t.through, o.origin);
    if (!C.plus(high, 1)) return high;
    const from = later(C.plus(high, 1), anchor);
    // All dates before anchor are consumed; never jump past the first still-future slot.
    high = later(high, C.plus(from, -1));
    for (let n = C.nominal(t, from); n && n.length === 10; n = C.nominal(t, C.plus(n, 1))) {
      const s = C.occurrence(t, n, cal);
      if (!s.day ? n > today : s.at > now.getTime()) break;
      high = n;
    }
    return high;
  }
  function take(d, t, op, now = new Date(), cal = defaultCal) {
    const s = describe(t, now, cal);
    if (t.deletedAt || !s.active || !['complete', 'skip'].includes(op)) return false;
    const state = D.replay(d).states.get(t.id);
    if (state !== 'active') D.action(d, t.id, 'return', now);
    D.action(d, t.id, op, now, key(s.origin));
    t.through = consumed(t, now, s, cal);
    delete t.armed;
    t.lastReason = op === 'complete' ? '完了済み' : '今回はしない';
    return true;
  }
  function revive(d, t, now = new Date(), cal = defaultCal) {
    const s = describe(t, now, cal);
    const candidate = s.origin || C.nominal(t, later(start(t), C.localDay(now)));
    if (s.active || !candidate || t.deletedAt) return false;
    if (D.replay(d).states.get(t.id) !== 'active') D.action(d, t.id, 'return', now);
    t.armed = candidate;
    t.updated = now.toISOString();
    return true;
  }
  function undo(d, t, now = new Date()) {
    const prev = D.completed(d)
      .reverse()
      .find((e) => e.target === t.id);
    if (!prev || t.deletedAt || D.replay(d).states.get(t.id) !== 'done') return false;
    D.action(d, t.id, 'undo', now);
    t.armed = prev.occurrence.slice(0, 10);
    delete t.lastReason;
    return true;
  }
  function edit(t, name, opts, now = new Date()) {
    if (!name.trim() || !C.valid(opts) || t.deletedAt) return false;
    const changed = Object.keys(C.defaults()).some(
      (k) => JSON.stringify(t[k] ?? C.defaults()[k]) !== JSON.stringify(opts[k]),
    );
    t.name = name.trim();
    if (changed) {
      config(t, opts);
      t.starts = C.localDay(now);
      delete t.armed;
    }
    t.updated = now.toISOString();
    return true;
  }
  function list(d, now = new Date(), cal = defaultCal) {
    const all = d.items
      .filter((t) => t.kind === 'routine' && !t.deletedAt)
      .map((t) => ({ t, s: describe(t, now, cal) }));
    const byFreq = (a, b) =>
      C.frequencies.indexOf(a.t.frequency) - C.frequencies.indexOf(b.t.frequency) ||
      a.t.order - b.t.order ||
      a.t.id.localeCompare(b.t.id);
    const manual = d.settings.routineOrder;
    const ranks = new Map((manual?.day === C.localDay(now) ? manual.ids : []).map((id, i) => [id, i]));
    const active = all
      .filter((x) => x.s.active)
      .sort((a, b) => (ranks.get(a.t.id) ?? Infinity) - (ranks.get(b.t.id) ?? Infinity) || byFreq(a, b));
    const waiting = all.filter((x) => !x.s.active).sort((a, b) => a.s.at - b.s.at || byFreq(a, b));
    return { active, waiting };
  }
  function move(d, id, pos, now = new Date(), cal = defaultCal) {
    const ids = list(d, now, cal).active.map((x) => x.t.id),
      i = ids.indexOf(id);
    if (i < 0 || pos < 0 || pos >= ids.length || i === pos) return false;
    ids.splice(i, 1);
    ids.splice(pos, 0, id);
    d.settings.routineOrder = { day: C.localDay(now), ids };
    return true;
  }
  function sync(d, now = new Date(), cal = defaultCal) {
    const today = C.localDay(now);
    let changed = false;
    const legacy = d.items.filter((t) => t.kind === 'routine' && !t.deletedAt && !t.starts);
    if (legacy.length) {
      const last = new Map();
      for (const e of d.events) if (e.target) last.set(e.target, e);
      for (const t of legacy) {
        t.starts = C.localDay(new Date(t.created));
        const e = last.get(t.id);
        if (e?.op === 'complete' || e?.op === 'skip') {
          t.through = e.day;
          t.lastReason = e.op === 'complete' ? '完了済み' : '今回はしない';
        }
        if (e?.op === 'undo' || e?.op === 'return') t.armed = e.day;
        changed = true;
      }
    }
    for (const t of d.items) {
      if (t.kind !== 'routine' || t.deletedAt) continue;
      const s = describe(t, now, cal);
      // Remember elapsed skipped slots without inventing completions or a history row per missed day.
      if (!t.armed && t.holidayMode === 'skip') {
        const begin = start(t),
          first = C.nominal(t, begin);
        if (first && first <= today && first !== s.origin && !C.adjust(t, first, cal).day) {
          const until = s.origin && s.origin <= today ? C.plus(s.origin, -1) : today;
          if (until >= begin) {
            t.through = until;
            changed = true;
          }
        }
      }
      const next = Number.isFinite(s.at) ? new Date(s.at).toISOString() : null;
      if (t.next !== next) {
        t.next = next;
        changed = true;
      }
    }
    if (d.settings.routineOrder && d.settings.routineOrder.day !== today) {
      delete d.settings.routineOrder;
      changed = true;
    }
    return changed;
  }
  return { initialize, add, edit, describe, list, move, take, revive, undo, sync };
})();
if (typeof module !== 'undefined') module.exports = PaletteRoutines;
