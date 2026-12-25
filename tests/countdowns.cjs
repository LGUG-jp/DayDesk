'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/data.js');
const C = require('../js/countdown-model.js');
const day = '2028-02-29';
const spec = (name, date = day, iconId = 'event-exam') => ({name, date, iconId});

test('0, 1, 5, 6; same-day order and date edit; past events kept off the card', () => {
  const d = D.empty();
  const view = () => C.groups(d, day);
  assert.equal(view().upcoming.length, 0);
  const add = (name, date) => C.save(d, null, spec(name, date));
  add('first', '2028-03-01');
  assert.equal(view().upcoming.length, 1);
  for(const n of ['two','three','four','five']) add(n,'2028-03-01');
  assert.equal(view().upcoming.length, 5);
  const six = add('six', '2028-03-03'); add('past', '2028-02-28');
  C.save(d, six.id, spec('six'));
  assert.deepEqual(view().upcoming.slice(0,5).map(i=>i.name), ['six','first','two','three','four']);
  assert.deepEqual(view().past.map(i=>i.name), ['past']);
  assert.equal(C.label(day,day), '本日！');
  assert.equal(C.label('2028-03-01',day), 'あと1日');
  assert.equal(C.label('2027-03-15','2027-03-13'), 'あと2日');
});

test('validate before mutation; unknown stable IDs round-trip, deletion retains registration history', () => {
  const d=D.empty(), t=C.save(d,null,spec(' 資格試験 ',day,'future-art'));
  assert.equal(t.name,'資格試験');
  assert.equal(D.parse(JSON.stringify(d)).items[0].iconId,'future-art');
  const json=JSON.stringify(d);
  for(const v of [spec('x','2027-02-29'),spec('x','10000-01-01'),spec(' '),spec('x',day,'../a.png')]){
    assert.throws(()=>C.save(d,t.id,v));assert.equal(JSON.stringify(d),json);
  }
  C.remove(d,t.id);
  assert.equal(C.groups(d,day).upcoming.length,0);
  assert.deepEqual(D.parse(JSON.stringify(d)),d);
  assert.equal(d.events.length,1);
  assert.throws(()=>C.save(d,t.id,spec('stale')));
});

test('countdown note validates 5,000 code points, omits empty note, and clears note on remove (#82)', () => {
  const d = D.empty();
  const emoji5000 = '🐣'.repeat(5000), emoji5001 = '🐣'.repeat(5001);
  assert.throws(() => C.save(d, null, { ...spec('超過予定'), note: emoji5001 }), /5,000文字以内/);
  assert.equal(d.items.length, 0);

  const item = C.save(d, null, { ...spec('架空イベント'), note: emoji5000 });
  assert.equal(item.note, emoji5000);
  assert.deepEqual(D.parse(JSON.stringify(d)), d);

  const json = JSON.stringify(d);
  assert.throws(() => C.save(d, item.id, { ...spec('架空イベント'), note: emoji5001 }), /5,000文字以内/);
  assert.equal(JSON.stringify(d), json);

  C.save(d, item.id, { ...spec('架空イベント'), note: '' });
  assert.equal('note' in item, false);

  C.save(d, item.id, { ...spec('架空イベント'), note: '持ち物リスト' });
  assert.equal(item.note, '持ち物リスト');
  assert.equal(C.remove(d, item.id), true);
  assert.equal('note' in item, false);
  assert.deepEqual(D.parse(JSON.stringify(d)), d);
});
