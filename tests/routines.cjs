const test = require('node:test'),
  assert = require('node:assert/strict');
const H = require('../js/holidays.js'),
  C = require('../js/routine-calendar.js'),
  R = require('../js/routine-model.js'),
  D = require('../js/data.js');
if (!globalThis.crypto) globalThis.crypto = require('node:crypto').webcrypto;
const date = (s) => new Date(s),
  base = () => ({ ...C.defaults(), frequency: 'monthly', monthDay: 31 });
test('month clamping and month anchor stay intact', () => {
  const r = base();
  assert.equal(C.nominal(r, '2027-02-01'), '2027-02-28');
  assert.equal(C.nominal(r, '2027-03-01'), '2027-03-31');
  for (const [f, next] of [
    ['quarterly', '2027-01-31'],
    ['semiannual', '2027-04-30'],
  ])
    assert.equal(C.nominal({ ...r, frequency: f, month: 4 }, '2026-11-01'), next);
  assert.equal(
    C.nominal({ ...r, frequency: 'annual', month: 2, monthDay: 29 }, '2028-01-01'),
    '2028-02-29',
  );
  assert.equal(
    C.nominal({ ...r, frequency: 'weekly', weekdays: [1, 3, 5] }, '2026-12-22'),
    '2026-12-23',
  );
});
test('official holidays, preceding/following business day, unknown fallback', () => {
  const r = { ...base(), holidayMode: 'before' };
  assert.equal(C.adjust(r, '2026-09-23', H.calendar).day, '2026-09-18');
  assert.equal(C.adjust({ ...r, holidayMode: 'after' }, '2026-09-21', H.calendar).day, '2026-09-24');
  assert.equal(C.adjust(r, '2028-01-01', H.calendar).uncertain, true);
  assert.equal(C.adjust(r, '2027-01-01', null).day, '2027-01-01');
  assert.equal(H.calendar.days.has('2026-05-06'), true);
  assert.equal(H.calendar.days.has('2026-09-22'), true);
});
test('advance new year; one occurrence, skip, manual revival, undo, JSON roundtrip', () => {
  const d = D.empty(),
    init = date('2026-12-30T08:00'),
    now = date('2026-12-31T12:00');
  const t = R.add(
    d,
    '架空年次',
    { ...base(), frequency: 'annual', month: 1, monthDay: 1, holidayMode: 'before' },
    init,
  );
  assert.equal(R.describe(t, now, H.calendar).origin, '2027-01-01');
  assert.equal(R.describe(t, now, H.calendar).active, true);
  R.take(d, t, 'complete', now, H.calendar);
  assert.equal(D.completed(d).length, 1);
  assert.equal(R.describe(t, now, H.calendar).active, false);
  R.undo(d, t, now);
  assert.equal(D.completed(d).length, 0);
  assert.ok(R.describe(t, now, H.calendar).active);
  R.take(d, t, 'skip', now, H.calendar);
  R.revive(d, t, now, H.calendar);
  assert.ok(R.describe(t, now, H.calendar).active);
  assert.equal(D.completed(d).length, 0);
  assert.deepEqual(D.parse(JSON.stringify(d)), d);
});
test('daily local cutoff, weekly local midnight, after a long closure only one backlog', () => {
  const d = D.empty(),
    t = R.add(d, '定例', { ...C.defaults(), time: '13:10' }, date('2026-12-22T08:00'));
  assert.ok(!R.describe(t, date('2026-12-22T13:09:59')).active);
  assert.ok(R.describe(t, date('2026-12-22T13:10')).active);
  const future = date('2027-02-02T12:00');
  assert.equal(R.list(d, future).active.length, 1);
  R.take(d, t, 'complete', future);
  assert.equal(R.describe(t, future).origin, '2027-02-02');
  assert.equal(R.describe(t, future).active, false);
  assert.equal(D.completed(d).length, 1);
  const w = R.add(
    d,
    '架空週次',
    { ...C.defaults(), frequency: 'weekly', weekdays: [1, 3], time: '13:00' },
    date('2026-12-22T08:00'),
  );
  assert.equal(R.describe(w, date('2026-12-22T23:59')).active, false);
  assert.equal(R.describe(w, date('2026-12-23T00:00')).active, true);
  assert.equal(C.valid({ ...C.defaults(), frequency: 'weekly' }), false);
});
test('shifts after month clamp, before next month, cross-year and nonaccumulating collisions', () => {
  const r = { ...base(), holidayMode: 'after' };
  assert.equal(C.adjust(r, '2027-02-28', H.calendar).day, '2027-03-01');
  const yearly = { ...r, frequency: 'annual', month: 1, monthDay: 1 };
  assert.equal(C.adjust(yearly, '2027-01-01', H.calendar).day, '2027-01-04');
  for (const [mode, start, when, next] of [
    ['after', '2026-09-19', '2026-09-24', '2026-09-25'],
    ['before', '2026-09-18', '2026-09-18', '2026-09-24'],
    ['skip', '2026-09-19', '2026-09-24', '2026-09-25'],
  ]) {
    const d = D.empty(),
      t = R.add(d, mode, { ...C.defaults(), holidayMode: mode }, date(start + 'T00:00'));
    R.sync(d, date(when + 'T12:00'));
    assert.ok(R.take(d, t, 'complete', date(when + 'T12:00')));
    assert.equal(R.list(d, date(when + 'T12:00')).active.length, 0);
    assert.equal(R.describe(t, date(when + 'T12:00')).day, next);
    assert.equal(D.completed(d).length, 1);
  }
  const d = D.empty(),
    t = R.add(d, '翌月', { ...base(), monthDay: 1, holidayMode: 'before' }, date('2027-04-28T08:00'));
  assert.deepEqual(
    [R.describe(t, date('2027-04-30T00:00')).day, R.describe(t).origin],
    ['2027-04-30', '2027-05-01'],
  );
});
test('weekday vs national-day switches, yearly and monthly anchors, whole-year labels', () => {
  const r = { ...base(), holidayMode: 'before' };
  assert.equal(C.adjust({ ...r, holidays: false }, '2026-09-21', null).day, '2026-09-21');
  assert.equal(C.adjust({ ...r, weekend: false }, '2026-09-19', H.calendar).day, '2026-09-19');
  assert.equal(C.adjust({ ...r, holidays: false }, '2028-01-01', null).day, '2027-12-31');
  for (const n of [29, 30, 31, 'last'])
    for (const [now, expected] of [
      ['2027-02-01', '2027-02-28'],
      ['2028-02-01', '2028-02-29'],
    ])
      assert.equal(C.nominal({ ...r, monthDay: n }, now), expected);
  assert.equal(
    C.nominal({ ...r, frequency: 'semiannual', month: 9, monthDay: 'last' }, '2026-12-31'),
    '2027-03-31',
  );
  assert.equal(
    C.nominal({ ...r, frequency: 'quarterly', month: 11, monthDay: 31 }, '2026-12-31'),
    '2027-02-28',
  );
  assert.equal(
    C.next(
      { ...r, frequency: 'weekly', weekdays: [0], holidayMode: 'skip', holidays: false },
      '2027-01-01',
      null,
    ),
    null,
  );
});
test('calendar corruption/missing years/unknowns use original; replacement does not mutate completed history', () => {
  const raw = globalThis.TaskPaletteHolidayData;
  for (const x of [
    null,
    { ...raw, count: 0 },
    { ...raw, entries: raw.entries.slice(1) },
    { ...raw, checksum: 0 },
    { ...raw, first: 1954 },
    { ...raw, entries: [['2026-02-30', '架空'], ...raw.entries.slice(1)] },
  ])
    assert.equal(H.validate(x), null);
  const d = D.empty(),
    at = date('2026-09-18T08:00'),
    t = R.add(
      d,
      '架空',
      { ...C.defaults(), frequency: 'weekly', weekdays: [1], holidayMode: 'before' },
      at,
      null,
    );
  R.sync(d, at, null);
  assert.ok(R.describe(t, at, null).uncertain);
  assert.ok(!R.describe(t, at, null).active);
  R.sync(d, at, H.calendar);
  assert.equal(R.describe(t, at, H.calendar).day, '2026-09-18');
  assert.ok(R.take(d, t, 'complete', at, H.calendar));
  const recorded = JSON.stringify(d.events);
  R.sync(d, at, null);
  assert.equal(JSON.stringify(d.events), recorded);
  assert.equal(D.completed(d)[0].occurrence, '2026-09-21T00:00:00.000Z');
});
test('manual order survives restore, next day rarity reset, new arrivals do not reorder old peers', () => {
  const d = D.empty(),
    t0 = date('2026-12-22T10:00'),
    day2 = date('2026-12-23T10:00');
  const day = R.add(d, '日次', C.defaults(), t0),
    month = R.add(d, '月次', { ...base(), monthDay: 22 }, t0),
    later = R.add(d, '遅番', { ...C.defaults(), time: '16:00' }, t0);
  assert.deepEqual(
    R.list(d, t0).active.map((x) => x.t.id),
    [month.id, day.id],
  );
  assert.ok(R.move(d, day.id, 0, t0));
  assert.deepEqual(
    R.list(D.parse(JSON.stringify(d)), t0).active.map((x) => x.t.id),
    [day.id, month.id],
  );
  assert.deepEqual(
    R.list(d, date('2026-12-22T16:00')).active.map((x) => x.t.id),
    [day.id, month.id, later.id],
  );
  R.sync(d, day2);
  assert.equal(d.settings.routineOrder, undefined);
  assert.equal(R.list(d, day2).active[0].t.id, month.id);
});
test('legacy, tombstone, skip, manual restore and undo use distinct history; unexpected restore is rejected', () => {
  const d = D.empty(),
    first = date('2026-12-22T10:00'),
    x = D.create(d, 'routine', '旧版', first);
  D.action(d, x.id, 'complete', first, first.toISOString());
  const old = structuredClone(d.events);
  R.sync(d, first);
  assert.equal(R.describe(x, first).active, false);
  assert.deepEqual(d.events, old);
  assert.ok(R.revive(d, x, first));
  assert.equal(D.completed(d).length, 1);
  assert.ok(R.take(d, x, 'skip', first));
  assert.equal(D.completed(d).length, 1);
  x.deletedAt = first.toISOString();
  assert.equal(R.list(d, first).waiting.length, 0);
  assert.deepEqual(D.parse(JSON.stringify(d)), d);
  for (const bad of [
    { ...x, through: '2026-02-30' },
    { ...x, holidayMode: 'other' },
    { ...x, holidayMode: 'before', weekend: false, holidays: false },
  ])
    assert.throws(() => D.parse(JSON.stringify({ ...d, items: [bad] })));
});
test('catch-up cursor matches independent enumeration around long holidays and time cutoffs', () => {
  for (const mode of C.modes)
    for (const freq of ['daily', 'weekly', 'monthly'])
      for (const time of ['06:00', '18:00']) {
        const opts = {
          ...C.defaults(),
          frequency: freq,
          weekdays: [1, 3, 5, 6],
          monthDay: 22,
          time,
          holidayMode: mode,
        };
        const first = date('2026-08-29T00:00');
        for (const at of [
          '2026-09-18T12:00',
          '2026-09-20T12:00',
          '2026-09-23T23:59',
          '2026-09-24T01:00',
          '2027-01-01T10:00',
        ]) {
          const d = D.empty(),
            t = R.add(d, '日程比較', opts, first),
            n = date(at);
          const future = [];
          for (
            let day = t.through ? C.plus(t.through, 1) : t.starts;
            day <= '2027-03-01';
            day = C.plus(day, 1)
          ) {
            if (C.nominal(t, day) !== day) continue;
            const o = C.occurrence(t, day, H.calendar);
            if (o.day && o.at > +n) future.push(o);
          }
          if (R.take(d, t, 'complete', n)) {
            const actual = R.describe(t, n);
            assert.equal(actual.origin, future[0]?.origin, [mode, freq, time, at]);
          }
        }
      }
});
test('all weekly slots skipped: waiting remains manually actionable without incrementing completion', () => {
  const d = D.empty(),
    n = date('2026-12-22T10:00'),
    t = R.add(
      d,
      '日曜日',
      { ...C.defaults(), frequency: 'weekly', weekdays: [0], holidayMode: 'skip', holidays: false },
      n,
    );
  assert.equal(R.describe(t, n).origin, null);
  assert.ok(R.revive(d, t, n));
  assert.equal(R.describe(t, n).origin, '2026-12-27');
  assert.equal(D.completed(d).length, 0);
  assert.ok(R.take(d, t, 'skip', n));
  assert.equal(R.list(d, n).waiting.length, 1);
  assert.equal(D.completed(d).length, 0);
});
