const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.crypto ??= require('node:crypto').webcrypto;
const D = require('../js/data.js');
test('visit, complete, undo, complete: counts and idempotent visits', () => {
  const d = D.empty(),
    now = new Date(2026, 11, 20, 23, 59);
  D.visit(d, now);
  D.visit(d, now);
  const t = D.create(d, 'task', '合成', now);
  D.action(d, t.id, 'complete', now);
  const history = d.events.at(-1);
  assert.equal(D.completed(d).length, 1);
  D.action(d, t.id, 'undo', now);
  assert.equal(D.completed(d).length, 0);
  assert.equal(d.events.at(-1).undoOf, history.id);
  assert.throws(() => D.action(d, t.id, 'undo', now));
  D.action(d, t.id, 'complete', now);
  assert.equal(D.completed(d).length, 1);
  assert.equal(d.events.filter((e) => e.op === 'visit').length, 1);
  assert.deepEqual(D.parse(JSON.stringify(d)), d);
});
test('restore rejects invalid references, versions, duplicate IDs, wrong type; icon absent supported', () => {
  const d = D.empty(),
    plan = D.create(d, 'countdown', '<花見>', new Date());
  delete plan.iconId;
  assert.equal(D.parse(JSON.stringify(d)).items[0].iconId, null);
  for (const change of [
    (x) => x.version++,
    (x) => x.items.push(x.items[0]),
    (x) => (x.events[0].target = 'missing'),
    (x) => (x.items[0].order = '0'),
  ]) {
    const x = structuredClone(d);
    change(x);
    assert.throws(() => D.parse(JSON.stringify(x)));
  }
  assert.throws(() => D.parse('{'));
});
test('routine occurrence and cancellation never count a skip, and retain completion label', () => {
  const d = D.empty(),
    now = new Date('2026-12-20T12:00:00.000Z');
  const t = D.create(d, 'routine', '初回', now),
    key = now.toISOString();
  D.action(d, t.id, 'skip', now, key);
  D.action(d, t.id, 'return', now);
  D.action(d, t.id, 'complete', now, key);
  t.name = '変更';
  assert.equal(D.completed(d)[0].name, '初回');
  assert.equal(D.parse(JSON.stringify(d)).events.at(-1).occurrence, key);
  D.action(d, t.id, 'undo', now);
  assert.equal(D.completed(d).length, 0);
});
test('import checks real dates, referenced completions and schema; unknown asset IDs are opaque', () => {
  const d = D.empty(),
    t = D.create(d, 'task', '甲'),
    p = D.create(d, 'countdown', '乙');
  p.iconId = 'future-art';
  t.weight = 3;
  t.priority = 2;
  t.progress = 3;
  t.due = '2028-02-29';
  D.action(d, t.id, 'complete');
  D.action(d, t.id, 'undo');
  assert.deepEqual(D.parse(JSON.stringify(d)), d);
  for (const change of [
    (x) => (x.events.at(-1).undoOf = 'missing'),
    (x) => (x.items[0].due = '2027-02-29'),
    (x) => (x.items[0].weight = 4),
    (x) => (x.items[1].iconId = '../file.png'),
    (x) => x.items.reverse().pop(),
  ]) {
    const bad = structuredClone(d);
    change(bad);
    assert.throws(() => D.parse(JSON.stringify(bad)));
  }
});
test('midnight produces two usage days; memo body is not in history', () => {
  const d = D.empty();
  D.visit(d, new Date(2026, 11, 20, 23, 59));
  D.visit(d, new Date(2026, 11, 21));
  d.note = '合成メモ';
  assert.deepEqual(
    d.events.map((e) => e.day),
    ['2026-12-20', '2026-12-21'],
  );
  assert(!JSON.stringify(d.events).includes(d.note));
});

test('completion remembers the original wall-clock minute; legacy v1 events need no migration', () => {
  const d=D.empty(), now=new Date(2028,1,29,9,5), t=D.create(d,'task','架空の予定',now);
  D.action(d,t.id,'complete',now);
  assert.equal(d.events.at(-1).localTime,'09:05');
  assert.equal(D.parse(JSON.stringify(d)).events.at(-1).localTime,'09:05');
  d.events.at(-1).localTime='29:99';
  assert.throws(()=>D.parse(JSON.stringify(d)));
  delete d.events.at(-1).localTime;
  assert.equal(D.parse(JSON.stringify(d)).events.at(-1).localTime,undefined);
});

test('routine manual order references retained routine IDs only, including tombstones', () => {
  const d = D.empty(), now = new Date(2027, 0, 1, 12);
  const active = D.create(d, 'routine', '架空の定例', now);
  const deleted = D.create(d, 'routine', '架空の削除済み定例', now);
  deleted.deletedAt = now.toISOString();
  const task = D.create(d, 'task', '架空のタスク', now);
  const countdown = D.create(d, 'countdown', '架空の予定', now);
  d.settings.routineOrder = {day:D.day(now),ids:[deleted.id,active.id]};
  assert.deepEqual(D.parse(JSON.stringify(d)),d);
  for (const badId of ['absent-id', task.id, countdown.id, d.events[0].id]) {
    const bad = structuredClone(d);
    bad.settings.routineOrder.ids.push(badId);
    assert.throws(() => D.parse(JSON.stringify(bad)));
  }
  const duplicate = structuredClone(d);
  duplicate.settings.routineOrder.ids.push(active.id);
  assert.throws(() => D.parse(JSON.stringify(duplicate)));
});

test('creating after a maximum-safe legacy order does not produce an unreadable backup', () => {
  const d=D.empty(), now=new Date(2027,0,1,12);
  const byOrder=(a,b)=>a.order-b.order||a.id.localeCompare(b.id);
  const first=D.create(d,'task','先頭',now);
  const last=D.create(d,'task','末尾',now);
  const tied=D.create(d,'routine','定例',now);
  const deleted=D.create(d,'countdown','削除済み',now);
  deleted.deletedAt=now.toISOString();
  first.order=3;
  last.order=tied.order=deleted.order=Number.MAX_SAFE_INTEGER;
  const old=D.parse(JSON.stringify(d));
  const order=old.items.slice().sort(byOrder).map(t=>t.id);
  const extra=D.create(old,'countdown','新規登録',now);
  assert.ok(Number.isSafeInteger(extra.order));
  assert.deepEqual(old.items.slice().sort(byOrder).map(t=>t.id),[...order,extra.id]);
  assert.deepEqual(D.parse(JSON.stringify(old)),old);
});

test('backup rejects year zero and signed extended years in civil dates and timestamps', () => {
  const d = D.empty(), now = new Date('2026-12-20T12:00:00.000Z');
  D.create(d, 'task', 'タスク', now);
  D.create(d, 'countdown', '予定', now);
  const r = D.create(d, 'routine', 'ルーチン', now);
  D.action(d, r.id, 'complete', now, now.toISOString());
  for (const value of ['0000-01-01T00:00:00.000Z', '+010000-01-01T00:00:00.000Z', '-000001-01-01T00:00:00.000Z']) {
    for (const change of [
      x => x.items[0].created = value,
      x => x.items[0].updated = value,
      x => x.items[1].deletedAt = value,
      x => x.items[2].next = value,
      x => x.events[0].at = value,
      x => x.events.at(-1).occurrence = value,
    ]) {
      const bad = structuredClone(d);
      change(bad);
      assert.throws(() => D.parse(JSON.stringify(bad)), value);
    }
  }
  for (const value of ['0000-01-01', '10000-01-01']) {
    for (const change of [
      x => x.items[0].due = value,
      x => x.items[1].date = value,
      x => x.items[2].starts = value,
      x => x.events[0].day = value,
    ]) {
      const bad = structuredClone(d);
      change(bad);
      assert.throws(() => D.parse(JSON.stringify(bad)), value);
    }
  }
});

test('old routines and derived next timestamps remain readable at both calendar limits', () => {
  const child = require('node:child_process');
  for (const timezone of ['Asia/Tokyo', 'America/New_York']) {
    child.execFileSync(process.execPath, ['-e', `
      const assert = require('node:assert/strict');
      const D = require('./js/data.js'), R = require('./js/routine-model.js'), C = require('./js/routine-calendar.js');
      const now = new Date('2026-12-20T12:00:00.000Z');
      const d = D.empty();
      const early = D.create(d, 'routine', '初期', now);
      const late = D.create(d, 'routine', '末期', now);
      early.created = '0001-01-01T00:00:00.000Z';
      late.created = '9999-12-31T23:59:59.999Z';
      late.time = '23:59';
      const imported = D.parse(JSON.stringify(d));
      R.sync(imported, now);
      assert.deepEqual(imported.items.map(t => t.starts), ['0001-01-01', '9999-12-31']);
      assert.deepEqual(D.parse(JSON.stringify(imported)), imported);
      assert.equal(R.describe(imported.items[0], now).day, '0001-01-01');
      assert.equal(R.describe(imported.items[1], now).day, '9999-12-31');
      assert.equal(C.plus('0001-01-01', -1), null);
      assert.equal(C.plus('9999-12-31', 1), null);
      const civilDate = new Date('0001-06-15T12:00:00');
      assert.equal(D.day(civilDate), '0001-06-15');
    `], {cwd: require('node:path').join(__dirname, '..'), env: {...process.env,TZ:timezone}, stdio:'pipe'});
  }
});

test('parse rejects unknown properties, __proto__ own properties, excessive heldDates, and oversized JSON', () => {
  const d = D.empty(), now = new Date('2026-12-20T12:00:00.000Z');
  const t = D.create(d, 'task', 'タスク', now);
  D.action(d, t.id, 'complete', now);
  d.events.at(-1).celebration = { draw: 'normal', milestone: null };
  const r = D.create(d, 'routine', 'ルーチン', now);
  D.create(d, 'countdown', '予定', now);
  D.quoteAdd(d, '架空の一言', now);
  d.settings.routineOrder = { day: D.day(now), ids: [r.id] };
  assert.deepEqual(D.parse(JSON.stringify(d)), d);

  for (const mutate of [
    (x) => (x.extra = 1),
    (x) => (x.settings.extra = true),
    (x) => (x.settings.routineOrder.extra = 1),
    (x) => (x.items[0].extra = 'x'),
    (x) => (x.items[1].extra = 'x'),
    (x) => (x.items[2].extra = 'x'),
    (x) => (x.events[0].extra = 'x'),
    (x) => (x.events[1].celebration.extra = 'x'),
    (x) => (x.quotes[0].extra = 'x'),
  ]) {
    const bad = structuredClone(d);
    mutate(bad);
    assert.throws(() => D.parse(JSON.stringify(bad)));
  }

  // Raw JSON containing "__proto__" own properties is rejected without polluting Object.prototype.
  const protoRaw = '{"format":"TaskPalette","version":1,"items":[],"events":[],"note":"","settings":{"theme":"standard","privateMode":false,"__proto__":{"polluted":true}}}';
  assert.throws(() => D.parse(protoRaw));
  assert.equal(({}).polluted, undefined);

  // Unknown future versions still report unsupported version even with new top-level keys.
  assert.throws(
    () => D.parse(JSON.stringify({ ...D.empty(), version: 2, futureField: true })),
    /未対応のデータ版/,
  );

  // Excessive heldDates array is rejected.
  const tooManyHeld = structuredClone(d);
  const baseMs = Date.UTC(2030, 0, 1);
  tooManyHeld.items[1].heldDates = Array.from({ length: D.maxHeldDates + 1 }, (_, i) => {
    const day = new Date(baseMs + i * 2 * 86400000).toISOString().slice(0, 10);
    return [day, day];
  });
  assert.throws(() => D.parse(JSON.stringify(tooManyHeld)));

  // Scaled UTF-8 byte-limit test: Japanese memo expands in UTF-8 and pretty-print.
  // Any document within compact maxBytes must export and parse back under the same UTF-8 rules.
  const jp = D.empty();
  jp.note = '日本語の架空メモ。'.repeat(60); // UTF-16 length < UTF-8 bytes
  const compact = JSON.stringify(jp);
  const compactBytes = D.byteLength(compact);
  assert.ok(compactBytes > compact.length, 'UTF-8 bytes must exceed UTF-16 code units for Japanese text');
  const pretty = JSON.stringify(jp, null, 2);
  const prettyBytes = D.byteLength(pretty);
  assert.ok(prettyBytes > compactBytes);

  // Exact boundary: compact fits maxBytes, pretty fits maxImportBytes -> pretty export roundtrips.
  const exportedPretty = D.exportJSON(jp, prettyBytes);
  assert.equal(exportedPretty, pretty);
  assert.deepEqual(D.parse(exportedPretty, { maxBytes: compactBytes, maxImportBytes: prettyBytes }), jp);

  // Tight import limit where pretty exceeds maxImportBytes but compact fits -> exportJSON falls back to compact and still roundtrips.
  const exportedCompact = D.exportJSON(jp, compactBytes);
  assert.equal(exportedCompact, compact);
  assert.deepEqual(D.parse(exportedCompact, { maxBytes: compactBytes, maxImportBytes: compactBytes }), jp);

  // Exceeding compact maxBytes or raw maxImportBytes by 1 UTF-8 byte is rejected with clear messages.
  assert.throws(
    () => D.parse(compact, { maxBytes: compactBytes - 1, maxImportBytes: prettyBytes }),
    /保存データの上限/,
  );
  assert.throws(
    () => D.parse(pretty, { maxBytes: compactBytes, maxImportBytes: prettyBytes - 1 }),
    /ファイルサイズが大きすぎます/,
  );

  // Existing stored documents can still be read with infinite limits for backup/migration.
  assert.deepEqual(D.parse(compact, { maxBytes: Infinity, maxImportBytes: Infinity }), jp);
});

test('invalid deeply nested records are rejected before compact reserialization (#92)', () => {
  const raw = JSON.stringify(D.empty());
  // A JSON parser may accept deeply nested arrays even when JSON.stringify
  // cannot traverse them. Preserve the early schema rejection, rather than
  // expanding an unvalidated external document to determine its compact size.
  const nested = '['.repeat(20000) + '0' + ']'.repeat(20000);
  for (const field of ['items','events']) {
    const malformed = raw.replace('"'+field+'":[]','"'+field+'":['+nested+']');
    assert.notEqual(malformed, raw);
    assert.throws(() => D.parse(malformed), /データの形式・参照・履歴/);
  }
});

test('restore headroom inside maxBytes keeps restored backups re-importable across days (#80)', () => {
  assert.equal(D.maxSaveBytes, D.maxBytes - D.maxRestoreHeadroom);
  const day1 = new Date('2026-12-20T12:00:00.000Z');
  const day2 = new Date('2026-12-21T12:00:00.000Z');
  const day3 = new Date('2026-12-22T12:00:00.000Z');
  const doc = D.empty();
  doc.note = '日本語の架空メモ。'.repeat(60);
  doc.settings.theme = 'piyochiku';
  D.visit(doc, day1);
  const exported1 = D.exportJSON(doc);
  const scaledSaveLimit = D.byteLength(JSON.stringify(doc));
  const scaledMaxBytes = scaledSaveLimit + D.maxRestoreHeadroom;

  // Day 2: restore backup saved at the normal save limit -> visit grows into headroom, still <= maxBytes.
  const restored = D.parse(exported1, { maxBytes: scaledMaxBytes, maxImportBytes: D.byteLength(exported1) });
  D.visit(restored, day2);
  const restoredBytes = D.byteLength(JSON.stringify(restored));
  assert.ok(restoredBytes > scaledSaveLimit, 'next-day visit should grow past the normal save limit');
  assert.ok(restoredBytes <= scaledMaxBytes, 'restored state must stay within maxBytes');

  // Day 2 -> Day 3: re-exporting the restored document must still parse and restore in another environment.
  const exported2 = D.exportJSON(restored);
  const reloaded = D.parse(exported2, { maxBytes: scaledMaxBytes, maxImportBytes: D.byteLength(exported2) });
  D.visit(reloaded, day3);
  assert.ok(D.byteLength(JSON.stringify(reloaded)) <= scaledMaxBytes);
  assert.equal(reloaded.note, doc.note);
  assert.equal(reloaded.settings.theme, 'piyochiku');
  assert.equal(reloaded.events.length, 3);

  // External input exceeding maxBytes after restore-time growth is rejected before persisting.
  const overflow = D.byteLength(JSON.stringify({ ...reloaded, note: reloaded.note + 'x'.repeat(D.maxRestoreHeadroom) }));
  assert.ok(overflow > scaledMaxBytes);
  assert.throws(
    () => D.parse(JSON.stringify({ ...reloaded, note: reloaded.note + 'x'.repeat(D.maxRestoreHeadroom) }), { maxBytes: scaledMaxBytes }),
    /保存データの上限/,
  );
});

test('automatic daily writes can use reserved capacity without raising the hard limit (#80)', () => {
  const before = D.maxSaveBytes + 200;
  assert.equal(D.canSaveBytes?.(before + 200, before, true), true, 'passive growth after restore must be savable');
  assert.equal(D.canSaveBytes(before + 200, before, false), false, 'ordinary edits cannot consume reserved capacity');
  assert.equal(D.canSaveBytes(before, before, false), true);
  assert.equal(D.canSaveBytes(before - 100, before, false), true);
  assert.equal(D.canSaveBytes(D.maxSaveBytes, D.maxSaveBytes - 1, false), true);
  assert.equal(D.canSaveBytes(D.maxSaveBytes + 1, D.maxSaveBytes - 1, false), false);
  assert.equal(D.canSaveBytes(D.maxBytes, before, true), true);
  assert.equal(D.canSaveBytes(D.maxBytes + 1, before, true), false);
});

test('backup capacity distinguishes ordinary, near-limit and recovery-only exports (#80)', () => {
  assert.equal(D.maxBytes, 32 * 1024 * 1024);
  assert.equal(D.maxImportBytes, 50 * 1024 * 1024);
  assert.equal(D.backupCapacity(D.capacityWarningBytes - 1), 'normal');
  assert.equal(D.backupCapacity(D.capacityWarningBytes), 'approaching');
  assert.equal(D.backupCapacity(D.maxSaveBytes), 'approaching');
  assert.equal(D.backupCapacity(D.maxSaveBytes + 1), 'near');
  assert.equal(D.backupCapacity(D.maxBytes), 'near');
  assert.equal(D.backupCapacity(D.maxBytes + 1), 'recovery');
});

test('optional item note validates 5,000 Unicode code points across task, routine, and countdown (#82)', () => {
  assert.equal(D.itemNoteLimit, 5000);
  const emoji5000 = '🐣'.repeat(5000);
  const emoji5001 = '🐣'.repeat(5001);
  assert.equal(emoji5000.length, 10000);
  assert.equal(D.itemNoteLength(emoji5000), 5000);
  assert.equal(D.validItemNote(emoji5000), true);
  assert.equal(D.validItemNote(emoji5001), false);
  assert.equal(D.validItemNote(123), false);
  assert.equal(D.validItemNote(null), false);

  const d = D.empty();
  const task = D.create(d, 'task', '架空タスク');
  const routine = D.create(d, 'routine', '架空ルーチン');
  const plan = D.create(d, 'countdown', '架空の予定');
  task.note = '1行目\n2行目\nhttps://example.invalid';
  routine.note = emoji5000;
  plan.note = '';
  const parsed = D.parse(JSON.stringify(d));
  assert.equal(parsed.items[0].note, task.note);
  assert.equal(parsed.items[1].note, emoji5000);
  assert.equal(parsed.items[2].note, '');

  // History events never duplicate item notes.
  D.action(d, task.id, 'complete');
  assert.equal('note' in d.events.at(-1), false);

  // Over-limit or non-string notes are rejected without silently truncating.
  for (const bad of [emoji5001, 'a'.repeat(5001), null, 42, ['x']]) {
    const broken = structuredClone(d);
    broken.items[0].note = bad;
    assert.throws(() => D.parse(JSON.stringify(broken)));
  }
});

test('#90 stale or mismatched completion hint cannot bypass appended-event validation', () => {
  const d=D.empty(), now=new Date(2027,2,1,12), t=D.create(d,'task','架空の作業',now);
  const first=D.action(d,t.id,'complete',now);
  const original=first.active.get(first.latest.get(t.id));
  D.action(d,t.id,'undo',now,null,original);
  const current=D.action(d,t.id,'complete',now);
  assert.notEqual(current.latest.get(t.id),original.id);
  const unchanged=JSON.stringify(d);
  for(const bad of [original,{...original,id:'missing'}]){
    assert.throws(()=>D.action(d,t.id,'undo',now,null,bad));
    assert.equal(JSON.stringify(d),unchanged,'invalid undo rolls back without changing item or history');
  }
  const fresh=current.active.get(current.latest.get(t.id));
  const validated=D.action(d,t.id,'undo',now,null,fresh);
  assert.deepEqual(validated,D.replay(d));
});
