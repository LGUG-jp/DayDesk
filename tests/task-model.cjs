const test=require('node:test'), assert=require('node:assert/strict');
globalThis.crypto ??= require('node:crypto').webcrypto;
const D=require('../js/data.js'), T=require('../js/task-model.js');
const time=(day)=>new Date(day+'T12:00:00');
test('deadlines compare civil dates across leap day and year boundary',()=>{
  assert.equal(T.deadline(null,'2028-02-29'),null);
  for(const [due,today,label,tone] of [
    ['2028-02-29','2028-02-28','明日まで','near'],['2028-03-01','2028-02-28','あと2日','near'],
    ['2026-12-31','2027-01-02','2日超過！','today'],['2027-01-01','2027-01-01','本日まで！','today'],
    ['2027-01-08','2027-01-01','あと7日','soon'],['2027-01-09','2027-01-01','あと8日','later']])
    assert.deepEqual(T.deadline(due,today),['deadline '+tone,label]);
});
test('reorder by ID across hidden peers and JSON round trip',()=>{
  const d=D.empty(), rows=Array.from({length:105},()=>D.create(d,'task','同名 <メモ>'));
  D.action(d,rows[4].id,'hide');
  assert.equal(T.move(d,rows[0].id,103),true);
  assert.equal(T.active(D.parse(JSON.stringify(d))).at(-1).id,rows[0].id);
  assert.equal(T.move(d,rows[0].id,103),false);
  assert.equal(T.move(d,rows[4].id,0),false);
});
test('hidden tasks return once on next local day; deleted tasks never return',()=>{
  const d=D.empty(), a=D.create(d,'task','架空の予定'), b=D.create(d,'task','架空の予定');
  Object.assign(a,{priority:2,weight:3,progress:2,due:'2028-02-29'});
  D.action(d,a.id,'hide',time('2028-02-28')); T.remove(d,b,time('2028-02-28'));
  const inconsistent=structuredClone(d); inconsistent.items[0].deletedAt='bad';
  assert.throws(()=>D.parse(JSON.stringify(inconsistent)));
  assert.equal(T.resume(d,time('2028-02-28')),false);
  assert.equal(T.resume(d,time('2028-02-29')),true);
  assert.equal(T.resume(d,time('2028-03-01')),false);
  D.action(d,a.id,'complete');assert.equal(D.completed(d).length,1);D.action(d,a.id,'undo');
  assert.deepEqual(T.active(D.parse(JSON.stringify(d))),[a]);assert.equal(D.completed(d).length,0);
});
