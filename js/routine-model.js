// Rules are stored on items; immutable history keys use the ORIGINAL civil date (UTC midnight as identifier).
const PaletteRoutines = (() => {
  'use strict';
  const D = typeof module !== 'undefined' ? require('./data.js') : PaletteData;
  const C = typeof module !== 'undefined' ? require('./routine-calendar.js') : PaletteCalendar;
  const defaultCal =
    typeof module !== 'undefined' ? require('./holidays.js').calendar : PaletteHolidays.calendar;
  const later = (a, b) => (!a || a < b ? b : a);
  const key = (origin) => origin + 'T00:00:00.000Z';
  function legacyStart(t) {
    const local = C.localDay(new Date(t.created));
    // A supported UTC timestamp can cross the civil calendar boundary in
    // another time zone. Fall back to its UTC day instead of persisting year 0/10000.
    return D.date(local) ? local : t.created.slice(0, 10);
  }
  function start(t) {
    const base = t.starts || legacyStart(t);
    if (!t.through) return base;
    const nextDay = C.plus(t.through, 1);
    return nextDay && later(base, nextDay);
  }
  // Dates already handled under an older cadence. A scalar cursor is valid only
  // for its own rule: finishing an April annual in December must not hide a new January daily.
  const held = (t, day) => t.heldDates?.find(([lo, hi]) => lo <= day && day <= hi);
  function nextAvailable(t, from, cal) {
    while (from) {
      const o = C.next(t, from, cal),
        range = o && held(t, o.origin);
      if (!range) return o;
      from = C.plus(range[1], 1);
    }
    return null;
  }
  const maxHeldDates = D.maxHeldDates || 2000;
  const reservationLimitError = '先の日付までの予約が多すぎるため、この周期変更は保存できません。';
  function mergeSpans(existing, spans, today, limit = maxHeldDates) {
    const all = [...(existing || []).filter(([, hi]) => hi >= today), ...spans];
    all.sort((a, b) => a[0].localeCompare(b[0]));
    const merged = [];
    for (const [lo, hi] of all) {
      const tail = merged.at(-1);
      if (tail && (lo <= tail[1] || C.plus(tail[1], 1) === lo)) tail[1] = later(tail[1], hi);
      else merged.push([lo, hi]);
    }
    return merged.length <= limit ? merged : null;
  }
  function applyHeld(t, merged) {
    if (merged.length) t.heldDates = merged;
    else delete t.heldDates;
  }
  function slots(t, from, end, limit = maxHeldDates) {
    if (from > end) return [];
    if (t.frequency === 'daily' || (t.frequency === 'weekly' && t.weekdays.length === 7))
      return [[from, end]];
    const spans = [];
    for (let n = C.nominal(t, from); n && n <= end; n = C.nominal(t, C.plus(n, 1))) {
      if (spans.length >= limit) return null;
      spans.push([n, n]);
    }
    return spans;
  }
  function preserveFuture(t, today, limit = maxHeldDates) {
    if (!t.through || t.through < today) return true;
    // Reserve dates matching the OLD rule, not intervening days of the new cadence.
    const future = slots(t, later(today, t.starts || today), t.through, limit);
    if (!future) return false;
    const merged = mergeSpans(t.heldDates, future, today, limit);
    if (!merged) return false;
    applyHeld(t, merged);
    delete t.through;
    return true;
  }
  function describe(t, now = new Date(), cal = defaultCal) {
    let o = t.armed ? C.occurrence(t, t.armed, cal) : nextAvailable(t, start(t), cal);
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
  const eventOrigin = D.occurrenceDay;
  function normalizeOpts(r) {
    const d = C.defaults();
    const freq = r.frequency ?? d.frequency;
    const mode = r.holidayMode ?? d.holidayMode;
    return {
      frequency: freq,
      time: freq === 'daily' ? (r.time ?? d.time) : '00:00',
      weekdays: freq === 'weekly' ? [...(r.weekdays ?? d.weekdays)].sort((a, b) => a - b) : [],
      monthDay: ['daily', 'weekly'].includes(freq) ? d.monthDay : (r.monthDay ?? d.monthDay),
      month: ['quarterly', 'semiannual', 'annual'].includes(freq) ? (r.month ?? d.month) : d.month,
      holidayMode: mode,
      weekend: mode === 'none' ? true : (r.weekend ?? d.weekend),
      holidays: mode === 'none' ? true : (r.holidays ?? d.holidays),
    };
  }
  function config(t, opts) {
    if (!C.valid(opts)) throw Error('周期の設定を確認してください。');
    const normalized = normalizeOpts(opts);
    for (const k of Object.keys(C.defaults()))
      t[k] = Array.isArray(normalized[k]) ? [...normalized[k]] : normalized[k];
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
    if (opts?.note !== undefined && !D.validItemNote(opts.note)) throw Error('メモは5,000文字以内で入力してください。');
    const t = D.create(d, 'routine', name.trim(), now);
    config(t, opts);
    if (opts?.note) t.note = opts.note;
    // No retrospective allocation before registration; today's slot is due even if its time passed.
    return initialize(t, now, cal);
  }
  // After an action, compress all already-due nominal slots into a single cursor.
  // Even a future nominal date can have moved back to today (or collided with the acted occurrence),
  // so continue until the first strictly later occurrence.
  function consumed(t, now, o, cal) {
    const today = C.localDay(now);
    const cutoff = Number.isFinite(o.at) ? Math.max(now.getTime(), o.at) : now.getTime();
    const cutoffDay = o.day && o.day > today ? o.day : today;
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
      if (!s.day ? n > cutoffDay : s.at > cutoff) break;
      high = n;
    }
    return high;
  }
  function take(d, t, op, now = new Date(), cal = defaultCal) {
    const s = describe(t, now, cal);
    if (t.deletedAt || !s.active || !['complete', 'skip'].includes(op)) return false;
    const first = t.armed && nextAvailable(t, start(t), cal);
    let nextHeld = null;
    if (first && first.origin < s.origin && first.at < s.at && s.at > now.getTime()) {
      // Re-completing an undone, formerly reserved future date must not advance
      // the new rule's cursor across earlier, still unhandled occurrences.
      let lo = s.day,
        hi = s.day;
      for (
        let prev = C.plus(lo, -1);
        prev && C.adjust(t, prev, cal).day === s.day;
        prev = C.plus(lo, -1)
      )
        lo = prev;
      for (let next = C.plus(hi, 1); next && C.adjust(t, next, cal).day === s.day; next = C.plus(hi, 1))
        hi = next;
      const rangeSlots = slots(t, lo, hi);
      if (!rangeSlots) return false;
      nextHeld = mergeSpans(t.heldDates, [[s.origin, s.origin], ...rangeSlots], C.localDay(now));
      if (!nextHeld) return false;
    }
    const state = D.replay(d).states.get(t.id);
    if (state !== 'active') D.action(d, t.id, 'return', now);
    D.action(d, t.id, op, now, key(s.origin));
    if (nextHeld) applyHeld(t, nextHeld);
    else t.through = consumed(t, now, s, cal);
    delete t.armed;
    t.lastReason = op === 'complete' ? '完了済み' : '今回はしない';
    return true;
  }
  function revive(d, t, now = new Date(), cal = defaultCal) {
    const s = describe(t, now, cal);
    let candidate = s.origin;
    if (!candidate) {
      // Even a rule whose every automatic date is skipped may be revived manually.
      // Do not resurrect an occurrence already consumed under an earlier cadence.
      candidate = C.nominal(t, later(start(t), C.localDay(now)));
      for (let span; candidate && (span = held(t, candidate)); )
        candidate = C.nominal(t, C.plus(span[1], 1));
    }
    if (s.active || !candidate || t.deletedAt) return false;
    if (D.replay(d).states.get(t.id) !== 'active') D.action(d, t.id, 'return', now);
    t.armed = candidate;
    t.updated = now.toISOString();
    return true;
  }
  // Reuse the caller's current replay only within this synchronous undo.
  function undo(d, t, now = new Date(), replay = D.replay(d)) {
    const prev = replay.active.get(replay.latest.get(t.id));
    if (!prev || t.deletedAt || replay.states.get(t.id) !== 'done') return false;
    const { active } = D.action(d, t.id, 'undo', now, null, prev);
    let maxThrough = null;
    for (const e of d.events) {
      if (e.target !== t.id) continue;
      if ((e.op === 'complete' && active.has(e.id)) || e.op === 'skip') {
        const day = eventOrigin(e);
        if (!held(t, day)) maxThrough = later(maxThrough, day);
      }
    }
    if (maxThrough) t.through = maxThrough;
    else delete t.through;
    t.armed = eventOrigin(prev);
    if (held(t, t.armed)) {
      // Releasing a previously held day must leave its neighbouring completed days reserved.
      t.heldDates = t.heldDates.flatMap(([lo, hi]) =>
        t.armed < lo || t.armed > hi
          ? [[lo, hi]]
          : [
              ...(lo < t.armed ? [[lo, C.plus(t.armed, -1)]] : []),
              ...(t.armed < hi ? [[C.plus(t.armed, 1), hi]] : []),
            ],
      );
      if (!t.heldDates.length) delete t.heldDates;
    }
    delete t.lastReason;
    return true;
  }
  function edit(t, name, opts, now = new Date(), limit = maxHeldDates) {
    const trimmed = name.trim();
    if (!trimmed || !C.valid(opts) || t.deletedAt) return false;
    const hasNote = opts && Object.prototype.hasOwnProperty.call(opts, 'note');
    if (hasNote && opts.note !== undefined && !D.validItemNote(opts.note))
      throw Error('メモは5,000文字以内で入力してください。');
    const prevOpts = normalizeOpts(t),
      nextOpts = normalizeOpts(opts);
    const changed = Object.keys(C.defaults()).some(
      (k) => JSON.stringify(prevOpts[k]) !== JSON.stringify(nextOpts[k]),
    );
    const prevNote = (t.note || '').replace(/\r\n?/g, '\n');
    const nextNote = hasNote ? (opts.note || '') : prevNote;
    const noteChanged = hasNote && nextNote !== prevNote;
    if (trimmed === t.name && !changed && !noteChanged) return false;
    if (changed) {
      if (
        ['frequency', 'month', 'monthDay', 'weekdays'].some(
          (k) => JSON.stringify(prevOpts[k]) !== JSON.stringify(nextOpts[k]),
        ) &&
        !preserveFuture(t, C.localDay(now), limit)
      )
        throw Error(reservationLimitError);
      config(t, nextOpts);
      t.starts = C.localDay(now);
      delete t.armed;
    }
    t.name = trimmed;
    if (noteChanged) {
      if (nextNote) t.note = nextNote;
      else delete t.note;
    }
    t.updated = now.toISOString();
    return true;
  }
  function remove(d, t, now = new Date()) {
    if (!d.items.includes(t) || t.kind !== 'routine' || t.deletedAt) return false;
    t.deletedAt = t.updated = now.toISOString();
    delete t.note;
    return true;
  }
  // A real edit after automatic release must retain that transition even when
  // the new schedule pushes the active occurrence back into the waiting list.
  // Preview uses the pure item edit on a copy and never records a transition.
  function editDocument(d, t, name, opts, now = new Date(), cal = defaultCal, limit = maxHeldDates) {
    if (!d.items.includes(t) || t.kind !== 'routine' || t.deletedAt) return false;
    const released = describe(t, now, cal).active;
    if (!edit(t, name, opts, now, limit)) return false;
    if (released && D.replay(d).states.get(t.id) === 'done') D.action(d, t.id, 'return', now);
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
        t.starts = legacyStart(t);
        const e = last.get(t.id);
        if (e?.op === 'complete' || e?.op === 'skip') {
          t.through = e.day;
          t.lastReason = e.op === 'complete' ? '完了済み' : '今回はしない';
        }
        if (e?.op === 'undo' || e?.op === 'return') t.armed = e.day;
        changed = true;
      }
    }
    const yesterday = C.plus(today, -1);
    for (const t of d.items) {
      if (t.kind !== 'routine' || t.deletedAt) continue;
      const s = describe(t, now, cal);
      // Remember elapsed skipped slots before today without inventing completions or locking out same-day edits/calendar updates.
      if (!t.armed && t.holidayMode === 'skip' && yesterday) {
        const begin = start(t),
          first = C.nominal(t, begin);
        if (first && first <= yesterday && first !== s.origin && !C.adjust(t, first, cal).day) {
          const until = s.origin && s.origin <= yesterday ? C.plus(s.origin, -1) : yesterday;
          if (until && until >= begin) {
            t.through = until;
            changed = true;
          }
        }
      }
      const stamp = Number.isFinite(s.at) ? new Date(s.at).toISOString() : null;
      // The next timestamp is only a cache; describe() derives the actual
      // schedule from civil dates, including UTC crossings at either calendar limit.
      const next = D.stamp(stamp) ? stamp : null;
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
  return { initialize, add, edit, editDocument, remove, describe, list, move, take, revive, undo, sync };
})();
if (typeof module !== 'undefined') module.exports = PaletteRoutines;
