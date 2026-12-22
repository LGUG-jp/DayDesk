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
