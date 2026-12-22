// Civil dates are compared as calendar labels, not elapsed local 24-hour intervals.
const PaletteCalendar = (() => {
  'use strict';
  const frequencies = ['annual', 'semiannual', 'quarterly', 'monthly', 'weekly', 'daily'];
  const modes = ['none', 'before', 'after', 'skip'];
  const defaults = () => ({
    frequency: 'daily',
    time: '00:00',
    weekdays: [],
    monthDay: 1,
    month: 1,
    holidayMode: 'none',
    weekend: true,
    holidays: true,
  });
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => {
    const v = d.toISOString();
    return v[0] === '+' || v[0] === '-' || v.startsWith('0000-') ? null : v.slice(0, 10);
  };
  const plus = (d, n) => iso(new Date(Date.parse(d) + n * 86400000));
  const weekday = (d) => new Date(d).getUTCDay();
  const localDay = (n) =>
    [String(n.getFullYear()).padStart(4, '0'), pad(n.getMonth() + 1), pad(n.getDate())].join('-');
  function valid(r) {
    return (
      frequencies.includes(r.frequency) &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time) &&
      Array.isArray(r.weekdays) &&
      r.weekdays.every((n) => Number.isInteger(n) && n >= 0 && n < 7) &&
      new Set(r.weekdays).size === r.weekdays.length &&
      (r.frequency !== 'weekly' || r.weekdays.length > 0) &&
      (r.monthDay === 'last' || (Number.isInteger(r.monthDay) && r.monthDay >= 1 && r.monthDay <= 31)) &&
      Number.isInteger(r.month) &&
      r.month >= 1 &&
      r.month <= 12 &&
      modes.includes(r.holidayMode ?? 'none') &&
      (r.weekend === undefined || typeof r.weekend === 'boolean') &&
      (r.holidays === undefined || typeof r.holidays === 'boolean') &&
      (!r.holidayMode || r.holidayMode === 'none' || r.weekend !== false || r.holidays !== false)
    );
  }
  // First nominal occurrence on/after from. Keep the configured anchor intact.
  function nominal(r, from) {
    if (!from || from.length !== 10) return null;
    if (r.frequency === 'daily') return from;
    if (r.frequency === 'weekly') {
      const wd = weekday(from);
      const delta = Math.min(...r.weekdays.map((w) => (w - wd + 7) % 7));
      return delta < 7 ? plus(from, delta) : null;
    }
    let year = +from.slice(0, 4),
      month = +from.slice(5, 7);
    const step = { monthly: 1, quarterly: 3, semiannual: 6, annual: 12 }[r.frequency];
    for (let i = 0; i <= 12 && year <= 9999; i++) {
      if ((month - r.month) % step === 0) {
        const first = String(year).padStart(4, '0') + '-' + pad(month) + '-01';
        const d = new Date(first);
        d.setUTCMonth(d.getUTCMonth() + 1, 0);
        const last = d.getUTCDate(),
          day = first.slice(0, 8) + pad(r.monthDay === 'last' ? last : Math.min(last, r.monthDay));
        if (day >= from) return day;
      }
      if (++month === 13) {
        month = 1;
        year++;
      }
    }
    return null;
  }
  function adjust(r, origin, cal) {
    const mode = r.holidayMode || 'none';
    if (mode === 'none') return { day: origin, uncertain: false };
    let day = origin;
    for (;;) {
      const yr = Number(day.slice(0, 4));
      if (r.holidays !== false && (!cal || yr < cal.first || yr > cal.last))
        return { day: origin, uncertain: true };
      const wd = weekday(day);
      if (
        !(r.weekend !== false && (wd === 0 || wd === 6)) &&
        !(r.holidays !== false && cal.days.has(day))
      )
        return { day, uncertain: false };
      if (mode === 'skip') return { day: null, uncertain: false };
      day = plus(day, mode === 'before' ? -1 : 1);
      if (!day) return { day: origin, uncertain: true };
    }
  }
  function occurrence(r, origin, cal) {
    const a = adjust(r, origin, cal),
      time = r.frequency === 'daily' ? r.time : '00:00';
    return { origin, ...a, time, at: a.day ? new Date(a.day + 'T' + time + ':00').getTime() : Infinity };
  }
  function next(r, from, cal) {
    if (!from) return null;
    if (
      r.frequency === 'weekly' &&
      r.holidayMode === 'skip' &&
      r.weekend !== false &&
      r.weekdays.every((w) => w === 0 || w === 6)
    ) {
      // With an unknown holiday range, show a provisional occurrence rather than silently dropping it.
      if (r.holidays === false) return null;
      if (cal && +from.slice(0, 4) >= cal.first && +from.slice(0, 4) <= cal.last)
        from = cal.last + 1 + '-01-01';
    }
    for (let d = nominal(r, from); d && d.length === 10; d = nominal(r, plus(d, 1))) {
      const o = occurrence(r, d, cal);
      if (o.day) return o;
    }
    return null;
  }
  return { defaults, valid, frequencies, modes, plus, localDay, nominal, adjust, occurrence, next };
})();
if (typeof module !== 'undefined') module.exports = PaletteCalendar;
