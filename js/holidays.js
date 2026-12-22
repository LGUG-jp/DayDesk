// Load separately from the data: an absent or invalid dictionary is unknown, never an empty calendar.
const PaletteHolidays = (() => {
  'use strict';
  function validate(raw) {
    if (
      !raw ||
      !Number.isInteger(raw.first) ||
      !Number.isInteger(raw.last) ||
      raw.first < 1 ||
      raw.last > 9999 ||
      raw.last < raw.first ||
      raw.last - raw.first > 200 ||
      !Array.isArray(raw.entries) ||
      raw.entries.length !== raw.count ||
      !raw.count ||
      raw.count > 5000
    )
      return null;
    const stamp = (v) =>
      typeof v === 'string' &&
      /^\d{4}-\d\d-\d\d$/.test(v) &&
      Number.isFinite(Date.parse(v)) &&
      new Date(v).toISOString().slice(0, 10) === v;
    if (!stamp(raw.retrieved) || !stamp(raw.converted) || raw.converted < raw.retrieved) return null;
    const days = new Set(),
      years = new Set(),
      enc = new TextEncoder();
    let hash = 2166136261,
      prev = '';
    for (const row of raw.entries) {
      if (!Array.isArray(row) || row.length !== 2) return null;
      const [day, name] = row,
        yr = Number(String(day).slice(0, 4));
      if (
        !/^\d{4}-\d\d-\d\d$/.test(day) ||
        !Number.isFinite(Date.parse(day)) ||
        new Date(day).toISOString().slice(0, 10) !== day ||
        yr < raw.first ||
        yr > raw.last ||
        day <= prev ||
        typeof name !== 'string' ||
        !name.trim() ||
        name.length > 100
      )
        return null;
      days.add(day);
      years.add(yr);
      prev = day;
      for (const byte of enc.encode(day + '=' + name + '\n'))
        hash = Math.imul(hash ^ byte, 16777619) >>> 0;
    }
    if (years.size !== raw.last - raw.first + 1 || hash !== raw.checksum) return null;
    return {
      first: raw.first,
      last: raw.last,
      days,
      count: days.size,
      retrieved: raw.retrieved,
      converted: raw.converted,
    };
  }
  if (typeof module !== 'undefined' && module.exports) require('../assets/holidays/japan.js');
  return { validate, calendar: validate(globalThis.TaskPaletteHolidayData) };
})();
if (typeof module !== 'undefined') module.exports = PaletteHolidays;
