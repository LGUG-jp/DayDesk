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
test('undo rolls back through so subsequent edits keep the undone occurrence; legacy undo keeps local day', () => {
  const d = D.empty(),
    at = date('2026-12-22T09:00'),
    t = R.add(d, '朝', { ...C.defaults(), time: '08:30' }, at);
  assert.ok(R.take(d, t, 'complete', at));
  assert.ok(R.undo(d, t, at));
  assert.equal(t.through, undefined);
  assert.ok(R.edit(t, '朝', { ...C.defaults(), time: '10:00' }, at));
  assert.equal(R.describe(t, at).origin, '2026-12-22');
  assert.equal(R.describe(t, at).active, false);
  assert.equal(R.describe(t, date('2026-12-22T10:00')).active, true);
  // Second occurrence completed via revival then undone preserves first completion cursor.
  assert.ok(R.take(d, t, 'complete', date('2026-12-22T10:00')));
  assert.ok(R.revive(d, t, date('2026-12-22T10:05')));
  assert.ok(R.take(d, t, 'complete', date('2026-12-22T10:06')));
  assert.ok(R.undo(d, t, date('2026-12-22T10:07')));
  assert.equal(t.through, '2026-12-22');
  assert.ok(R.edit(t, '朝', { ...C.defaults(), time: '11:00' }, date('2026-12-22T10:08')));
  assert.equal(R.describe(t, date('2026-12-22T10:08')).origin, '2026-12-23');
  assert.deepEqual(D.parse(JSON.stringify(d)), d);
  // Legacy completion timestamp whose UTC date precedes local day still restores local day on undo.
  const d2 = D.empty(),
    leg = D.create(d2, 'routine', '旧完了', date('2026-12-22T00:30'));
  D.action(d2, leg.id, 'complete', date('2026-12-22T00:30'), '2026-12-21T15:30:00.000Z');
  R.sync(d2, date('2026-12-22T00:30'));
  assert.ok(R.undo(d2, leg, date('2026-12-22T00:35')));
  assert.equal(leg.armed, '2026-12-22');
});
test('early revival completion absorbs same-timestamp holiday collisions for before/after modes', () => {
  // before: 2026-09-18..23 all map to 2026-09-18 08:30.
  const d1 = D.empty(),
    t1 = R.add(
      d1,
      '前倒し',
      { ...C.defaults(), time: '08:30', holidayMode: 'before' },
      date('2026-09-17T09:00'),
    );
  assert.ok(R.take(d1, t1, 'complete', date('2026-09-17T09:00')));
  assert.ok(R.revive(d1, t1, date('2026-09-18T07:00')));
  assert.ok(R.take(d1, t1, 'complete', date('2026-09-18T07:00')));
  assert.equal(R.describe(t1, date('2026-09-18T08:30')).active, false);
  assert.equal(R.describe(t1, date('2026-09-18T08:30')).day, '2026-09-24');
  // after: 2026-09-19..24 all map to 2026-09-24 08:30.
  const d2 = D.empty(),
    t2 = R.add(
      d2,
      '繰越',
      { ...C.defaults(), time: '08:30', holidayMode: 'after' },
      date('2026-09-18T09:00'),
    );
  assert.ok(R.take(d2, t2, 'complete', date('2026-09-18T09:00')));
  assert.ok(R.revive(d2, t2, date('2026-09-24T07:00')));
  assert.ok(R.take(d2, t2, 'complete', date('2026-09-24T07:00')));
  assert.equal(R.describe(t2, date('2026-09-24T08:30')).active, false);
  assert.equal(R.describe(t2, date('2026-09-24T08:30')).day, '2026-09-25');
});
test('edit ignores weekday order / irrelevant fields and skips no-op writes; same-day skip sync allows edit/calendar update', () => {
  const d = D.empty(),
    at = date('2026-12-22T09:00'),
    w = R.add(
      d,
      '週次',
      { ...C.defaults(), frequency: 'weekly', weekdays: [5, 1], time: '13:00' },
      at,
    );
  assert.deepEqual(w.weekdays, [1, 5]);
  assert.equal(w.time, '00:00');
  w.armed = '2026-12-25';
  const beforeUpdated = w.updated;
  assert.equal(
    R.edit(w, '週次', { ...C.defaults(), frequency: 'weekly', weekdays: [1, 5], time: '00:00' }, date('2026-12-22T09:05')),
    false,
  );
  assert.equal(w.updated, beforeUpdated);
  assert.equal(w.armed, '2026-12-25');
  assert.equal(
    R.edit(w, '週次改', { ...C.defaults(), frequency: 'weekly', weekdays: [5, 1], time: '00:00' }, date('2026-12-22T09:06')),
    true,
  );
  assert.equal(w.armed, '2026-12-25');
  // Holiday skip synced on the holiday itself still lets same-day switch to holidayMode=none appear today.
  const d2 = D.empty(),
    s = R.add(
      d2,
      '休日スキップ',
      { ...C.defaults(), holidayMode: 'skip' },
      date('2026-09-19T08:00'),
    );
  R.sync(d2, date('2026-09-21T10:00'));
  assert.equal(s.through, '2026-09-20');
  assert.equal(R.describe(s, date('2026-09-21T10:00')).active, false);
  assert.ok(R.edit(s, '休日スキップ', { ...C.defaults(), holidayMode: 'none' }, date('2026-09-21T10:05')));
  assert.equal(R.describe(s, date('2026-09-21T10:05')).active, true);
  assert.equal(R.describe(s, date('2026-09-21T10:05')).day, '2026-09-21');
});
test('after a future annual completion, editing to daily releases intervening days but not the handled April 1', () => {
  const d=D.empty(), at=date('2026-12-22T10:00'), t=R.add(d,'予定',
    {...C.defaults(),frequency:'annual',month:4,monthDay:1},at);
  assert.ok(R.revive(d,t,at));assert.ok(R.take(d,t,'complete',at));
  assert.ok(R.edit(t,'予定',C.defaults(),at));
  assert.equal(R.describe(t,at).origin,'2026-12-22');
  assert.ok(R.take(d,t,'complete',at));assert.ok(R.undo(d,t,at));
  assert.ok(R.take(d,t,'complete',at));assert.equal(R.describe(t,at).origin,'2026-12-23');
  const copy=D.parse(JSON.stringify(d)), u=copy.items[0];
  assert.ok(R.take(copy,u,'complete',date('2027-03-31T12:00')));
  assert.equal(R.describe(u,date('2027-04-01T12:00')).origin,'2027-04-02');
  assert.equal(D.completed(copy).filter(e=>e.occurrence==='2027-04-01T00:00:00.000Z').length,1);
});
test('editing an early completed weekly rule preserves its scattered original slots, not intervening dates',()=>{
 const d=D.empty(),at=date('2026-12-22T10:00'),t=R.add(d,'週', {...C.defaults(),frequency:'weekly',weekdays:[3,5]},at);
 for(let i=0;i<2;i++){assert.ok(R.revive(d,t,at));assert.ok(R.take(d,t,'skip',at));}
 R.edit(t,'日',C.defaults(),at);assert.ok(R.take(d,t,'skip',at));
 assert.equal(R.describe(t,at).origin,'2026-12-24');R.take(d,t,'skip',date('2026-12-24T10:00'));
 assert.equal(R.describe(t,at).origin,'2026-12-26');
});
test('undo on a previously advanced date removes just its reservation after a rule edit',()=>{
 const d=D.empty(),at=date('2026-12-22T10:00'),t=R.add(d,'年',{...C.defaults(),frequency:'annual',month:4,monthDay:1},at);
 R.revive(d,t,at);R.take(d,t,'complete',at);R.edit(t,'日',C.defaults(),at);R.undo(d,t,at);
 assert.equal(t.heldDates,undefined);assert.equal(t.armed,'2027-04-01');
 assert.ok(R.take(d,t,'complete',at));assert.equal(R.describe(t,at).origin,'2026-12-22');
 assert.deepEqual(D.parse(JSON.stringify(d)),d);
 for(const invalid of [[['2027-02-30','2027-03-01']],[['2027-04-02','2027-04-01']],['2027-04-01']]){
   const x=structuredClone(d);x.items[0].heldDates=invalid;assert.throws(()=>D.parse(JSON.stringify(x)));
 }
});
test('editing a routine with a far-future through keeps exact schedules and rejects unrepresentable sparse ranges without mutating',()=>{
 const at=date('2026-12-22T10:00');
 // All-7-day weekly is equivalent to daily and compresses exactly in O(1).
 const d7=D.empty(), t7=R.add(d7,'毎日相当',{...C.defaults(),frequency:'weekly',weekdays:[0,1,2,3,4,5,6]},at);
 t7.through='9999-12-31';
 const s7=Date.now();
 assert.ok(R.edit(t7,'毎日相当',{...C.defaults(),frequency:'monthly',monthDay:1},at));
 assert.ok(Date.now()-s7<500);
 assert.deepEqual(t7.heldDates,[['2026-12-22','9999-12-31']]);
 assert.deepEqual(D.parse(JSON.stringify(d7)),d7);

 // Scaled model test (limit=3): Monday-only -> daily with 4 future Mondays must fail cleanly
 // without mutating the routine or marking unhandled Tuesdays as reserved.
 const dm=D.empty(), tm=R.add(dm,'月曜定例',{...C.defaults(),frequency:'weekly',weekdays:[1]},at);
 tm.through='2027-01-20'; // 4 Mondays after 2026-12-22: 12-28, 01-04, 01-11, 01-18
 const beforeSmall=structuredClone(tm);
 assert.throws(()=>R.edit(tm,'毎日変更',C.defaults(),at,3),/予約が多すぎる/);
 assert.deepEqual(tm,beforeSmall,'overflow must not mutate name, rule, through, or heldDates');

 // Within limit=4 it succeeds, keeps only the 4 Mondays reserved, and leaves intervening Tuesdays unconsumed.
 assert.ok(R.edit(tm,'毎日変更',C.defaults(),at,4));
 assert.deepEqual(tm.heldDates,[['2026-12-28','2026-12-28'],['2027-01-04','2027-01-04'],['2027-01-11','2027-01-11'],['2027-01-18','2027-01-18']]);
 assert.equal(R.describe(tm,at).origin,'2026-12-22');
 tm.through='2026-12-27';
 assert.equal(R.describe(tm,date('2026-12-28T10:00')).origin,'2026-12-29');

 // Far-future sparse weekly (9999-12-31) fails quickly without freezing or mutating.
 const df=D.empty(), tf=R.add(df,'遠未来',{...C.defaults(),frequency:'weekly',weekdays:[1,3,5]},at);
 tf.through='9999-12-31';
 const beforeFar=structuredClone(tf), sf=Date.now();
 assert.throws(()=>R.editDocument(df,tf,'遠未来改',{...C.defaults(),frequency:'monthly',monthDay:1},at),/予約が多すぎる/);
 assert.ok(Date.now()-sf<500,'overflow detection must stay bounded');
 assert.deepEqual(tf,beforeFar);
 assert.deepEqual(D.parse(JSON.stringify(df)),df);
});

test('routine note-only edit keeps schedule, waiting state, XP, and badges unchanged, and remove clears note (#82)',()=>{
 const G=require('../js/growth-model.js'), B=require('../js/badge-model.js');
 const d=D.empty(), at=date('2026-12-22T10:00');
 const emoji5000='🐣'.repeat(5000), emoji5001='🐣'.repeat(5001);
 assert.throws(()=>R.add(d,'超過',{...C.defaults(),note:emoji5001},at),/5,000文字以内/);
 assert.equal(d.items.length,0);

 const t=R.add(d,'定例確認',{...C.defaults(),note:'手順A\n手順B'},at);
 assert.equal(t.note,'手順A\n手順B');
 // Complete -> moves to waiting; note persists across complete, undo, skip, revive.
 assert.ok(R.take(d,t,'complete',at));
 assert.equal(t.note,'手順A\n手順B');
 const beforeState=R.describe(t,at);
 const beforeEvents=d.events.length;
 const beforeXp=G.project(d).totalXp;
 const beforeBadges=B.project(d);

 // Note-only edit while waiting must not change next occurrence, waiting state, XP, or badges.
 assert.equal(R.editDocument(d,t,'定例確認',{...C.defaults(),note:emoji5000},at),true);
 assert.equal(t.note,emoji5000);
 assert.deepEqual(R.describe(t,at),beforeState);
 assert.equal(d.events.length,beforeEvents);
 assert.equal(G.project(d).totalXp,beforeXp);
 assert.deepEqual(B.project(d),beforeBadges);

 // No-op note edit returns false.
 assert.equal(R.editDocument(d,t,'定例確認',{...C.defaults(),note:emoji5000},at),false);

 // Over-limit note edit rejects without mutating.
 const snap=structuredClone(t);
 assert.throws(()=>R.editDocument(d,t,'定例確認',{...C.defaults(),note:emoji5001},at),/5,000文字以内/);
 assert.deepEqual(t,snap);

 // Undo and skip preserve note; clearing note removes the property; remove clears note body.
 assert.ok(R.undo(d,t,at));
 assert.equal(t.note,emoji5000);
 assert.ok(R.take(d,t,'skip',at));
 assert.equal(t.note,emoji5000);
 assert.equal(R.editDocument(d,t,'定例確認',{...C.defaults(),note:''},at),true);
 assert.equal('note' in t,false);
 assert.equal(R.editDocument(d,t,'定例確認',{...C.defaults(),note:'削除前メモ'},at),true);
 assert.equal(R.remove(d,t,at),true);
 assert.equal('note' in t,false);
 assert.ok(t.deletedAt);
 assert.deepEqual(D.parse(JSON.stringify(d)),d);
});
