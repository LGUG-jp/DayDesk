'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/data.js');
const R = require('../js/routine-model.js');
const C = require('../js/routine-calendar.js');
const H = require('../js/history-model.js');
if (!globalThis.crypto) globalThis.crypto = require('node:crypto').webcrypto;

const time = (date, hour) => new Date(date+'T'+hour);
const today = '2027-03-01', tomorrow = '2027-03-02';
const now = time(today,'09:00:00');
const rows = (d, day=today, at=now) => H.project(d,day,at);

test('two same-name tasks and one routine count; skips, hides, deletes and registrations do not', () => {
  const d=D.empty();
  const first=D.create(d,'task','同名',now);
  const second=D.create(d,'task','同名',now);
  const hidden=D.create(d,'task','非表示',now);
  const deleted=D.create(d,'task','削除済み',now);
  const routine=R.add(d,'定例',C.defaults(),now);
  const skip=R.add(d,'除外',C.defaults(),now);
  first.progress=2; first.weight=3; first.due='2027-03-08';
  const order=first.order;
  D.action(d,first.id,'complete',now);
  D.action(d,second.id,'complete',now);
  D.action(d,hidden.id,'hide',now);
  D.action(d,deleted.id,'hide',now);
  deleted.deletedAt=now.toISOString();
  assert.ok(R.take(d,routine,'complete',now));
  assert.ok(R.take(d,skip,'skip',now));
  D.create(d,'countdown','行事',now);
  const result=rows(d);
  assert.deepEqual(result.map(x=>[x.kind,x.target,x.name]),[
    ['routine',routine.id,'定例'],['task',second.id,'同名'],['task',first.id,'同名']
  ]);
  assert.ok(result.every(x=>x.canUndo && x.at===now.toISOString() && x.day===today));
  const id=result[2].id;
  assert.ok(H.undo(d,id,now));
  assert.equal(rows(d).length,2);
  assert.equal(D.replay(d).states.get(first.id),'active');
  assert.equal(D.replay(d).states.get(second.id),'done');
  assert.deepEqual([first.progress,first.weight,first.due,first.order],[2,3,'2027-03-08',order]);
  const before=JSON.stringify(d);
  assert.equal(H.undo(d,id,now),false);
  assert.equal(JSON.stringify(d),before);
  D.action(d,first.id,'complete',now);
  assert.equal(rows(d).length,3);
  assert.equal(H.undo(d,id,now),false);
  assert.deepEqual(rows(D.parse(JSON.stringify(d))),rows(d));
});

test('immutable historical names and cross-midnight read-only rows survive JSON', () => {
  const d=D.empty();
  const r=R.add(d,'当初名称',C.defaults(),now);
  assert.ok(R.take(d,r,'complete',now));
  const id=rows(d)[0].id;
  R.edit(r,'変更後',C.defaults(),now);
  r.deletedAt=now.toISOString();
  const next=time(tomorrow,'00:00:00');
  assert.equal(rows(d,tomorrow,next).length,0);
  assert.deepEqual(rows(D.parse(JSON.stringify(d)),today,next).map(x=>[x.id,x.name,x.canUndo]),[[id,'当初名称',false]]);
  assert.equal(H.undo(d,id,now),false);
  const t=D.create(d,'task','古い完了',now);
  D.action(d,t.id,'complete',now);
  const task=rows(d).find(x=>x.target===t.id);
  assert.equal(H.undo(d,task.id,next),false);
  assert.equal(rows(d,today,next).length,2);
});

test('routine undo rejects an automatic next occurrence (even when replay state is done)', () => {
  const d=D.empty();
  const opts={...C.defaults(),time:'12:00'};
  const prior=time('2027-02-28','08:00:00');
  const r=R.add(d,'前日持越',opts,prior);
  assert.ok(R.take(d,r,'complete',now));
  const record=rows(d)[0];
  assert.equal(record.canUndo,true);
  const release=time(today,'12:00:00');
  assert.ok(R.describe(r,release).active);
  assert.equal(D.replay(d).states.get(r.id),'done');
  assert.equal(rows(d,today,release)[0].canUndo,false);
  assert.equal(H.undo(d,record.id,release),false);
  assert.equal(rows(d,today,release).length,1);
});

test('routine manual revive and recompletion are separate events; old row cannot undo new row', () => {
  const d=D.empty();
  const r=R.add(d,'定例',C.defaults(),now);
  assert.ok(R.take(d,r,'complete',now));
  const first=rows(d)[0];
  assert.ok(R.revive(d,r,now));
  assert.equal(rows(d)[0].canUndo,false);
  assert.equal(H.undo(d,first.id,now),false);
  assert.ok(R.take(d,r,'complete',now));
  assert.equal(rows(d).length,2);
  assert.deepEqual(rows(d).map(x=>x.canUndo),[true,false]);
  assert.equal(H.undo(d,first.id,now),false);
  const second=rows(d)[0];
  assert.ok(H.undo(d,second.id,now));
  assert.equal(rows(d).length,1);
  assert.ok(R.describe(r,now).active);
  assert.equal(H.undo(d,second.id,now),false);
  assert.ok(R.take(d,r,'complete',now));
  assert.equal(rows(d).length,2);
  assert.deepEqual(rows(D.parse(JSON.stringify(d))),rows(d));
});

test('projection uses timestamp descending rather than insertion order; ties retain reverse record order', () => {
  const d=D.empty();
  for (const [name,stamp] of [['新','11:00:00'],['古','08:00:00'],['同時刻','11:00:00']]){
    const t=D.create(d,'task',name,now);
    D.action(d,t.id,'complete',time(today,stamp));
  }
  assert.deepEqual(rows(d).map(x=>x.name),['同時刻','新','古']);
  assert.equal(rows(d,tomorrow).length,0);
  // Reuse supplied replay state when the caller has already replayed the document.
  assert.deepEqual(H.project(d,today,now,D.replay(d)),rows(d));
});

test('empty and large projections share replay without touching event log or mutating source', () => {
  const d=D.empty();
  assert.deepEqual(rows(d),[]);
  // Datamodel fixture with one immutable registration + completion per item.
  for(let i=0;i<5000;i++){
    const t=D.create(d,'task','架空の作業 '+i,now);
    d.events.push({id:D.uid(),target:t.id,op:'complete',at:now.toISOString(),day:today,
      name:t.name,occurrence:null,undoOf:null});
  }
  const replay=D.replay(d);
  const protectedDoc=new Proxy(d,{get(target,key){
    if(key==='events') throw Error('既に再生済みの履歴を再読込しない');
    return Reflect.get(target,key);
  }});
  const result=H.project(protectedDoc,today,now,replay);
  assert.equal(result.length,5000);
  assert.equal(result[0].name,'架空の作業 4999');
  assert.equal(result.at(-1).name,'架空の作業 0');
  assert.equal(result.every(x=>x.canUndo),true);
  result[0].name='投影結果のみ変更';
  assert.equal(d.items.at(-1).name,'架空の作業 4999');
  assert.equal(d.events.at(-1).name,'架空の作業 4999');
});

test('editing an already released routine cannot reopen undo of its preceding completion', () => {
  const d=D.empty();
  const opts={...C.defaults(),time:'12:00'};
  const nextOpts={...opts,time:'15:00'};
  const r=R.add(d,'前日持越',opts,time('2027-02-28','08:00:00'));
  assert.ok(R.take(d,r,'complete',now));
  const first=rows(d)[0];
  assert.equal(first.canUndo,true);
  const release=time(today,'12:01:00');
  assert.equal(R.describe(r,release).active,true);
  assert.equal(rows(d,today,release)[0].canUndo,false);
  // Preview can model a future schedule but must not mutate the live row/history.
  const before=JSON.stringify(d), preview={...r};
  assert.ok(R.edit(preview,r.name,nextOpts,release));
  assert.equal(R.describe(preview,release).active,false);
  assert.equal(JSON.stringify(d),before);
  // A no-op save does not invent an event or update a timestamp.
  assert.equal(R.editDocument(d,r,r.name,opts,release),false);
  assert.equal(JSON.stringify(d),before);
  assert.ok(R.editDocument(d,r,r.name,nextOpts,release));
  assert.equal(R.describe(r,release).active,false);
  assert.equal(d.events.at(-1).op,'return');
  const record=rows(d,today,release)[0];
  assert.equal(record.id,first.id);
  assert.equal(record.canUndo,false);
  assert.equal(H.undo(d,first.id,release),false);
  const restored=D.parse(JSON.stringify(d)), item=restored.items[0];
  assert.equal(H.undo(restored,first.id,release),false);
  assert.equal(rows(restored,today,release).length,1);
  // No duplicated release event during later edits while waiting.
  const events=restored.events.length;
  assert.ok(R.editDocument(restored,item,'設定変更後',{...opts,time:'16:00'},release));
  assert.equal(restored.events.length,events);
  assert.ok(R.take(restored,item,'complete',time(today,'16:01:00')));
  assert.equal(rows(restored,today,time(today,'16:01:00')).length,2);
  assert.equal(rows(restored,today,time(today,'16:01:00'))[0].name,'設定変更後');
  assert.equal(H.undo(restored,first.id,time(today,'16:01:00')),false);
  assert.equal(restored.events.filter(e=>e.op==='return').length,1);
});

test('editing a routine before next release does not block the preceding completion undo', () => {
  const d=D.empty(), opts={...C.defaults(),time:'12:00'};
  const r=R.add(d,'前日持越',opts,time('2027-02-28','08:00:00'));
  assert.ok(R.take(d,r,'complete',now));
  const first=rows(d)[0];
  assert.ok(R.editDocument(d,r,'名称変更',{...opts,time:'15:00'},now));
  assert.equal(d.events.filter(e=>e.op==='return').length,0);
  assert.equal(rows(d)[0].canUndo,true);
  assert.ok(H.undo(d,first.id,now));
  assert.equal(rows(d).length,0);
});

test('#90 undo reuses pre-action and validated post-action replay within one operation', () => {
  // Each replay iterates events once; routine undo scans once more to restore
  // its schedule. Detect redundant full scans while preserving its cursor scan.
  for (const n of [0,350]) {
    for (const kind of ['task','routine']) {
      const d=D.empty();
      for(let i=0;i<n;i++){
        const item=D.create(d,'task','架空の履歴 '+i,now);
        d.events.push({id:D.uid(),target:item.id,op:'complete',at:now.toISOString(),day:today,
          name:item.name,occurrence:null,undoOf:null});
      }
      const item=kind==='routine'?R.add(d,'対象',C.defaults(),now):D.create(d,kind,'対象',now);
      if(kind==='routine') assert.ok(R.take(d,item,'complete',now));
      else D.action(d,item.id,'complete',now);
      const completion=d.events.at(-1);
      let scans=0;
      d.events=new Proxy(d.events,{get(target,key,receiver){
        if(key===Symbol.iterator) scans++;
        return Reflect.get(target,key,receiver);
      }});
      assert.ok(H.undo(d,completion.id,now));
      assert.equal(scans,kind==='routine'?3:2);
      assert.equal(D.completed(d).length,n);
      assert.equal(d.events.at(-1).undoOf,completion.id);
      assert.equal(D.replay(d).states.get(item.id),'active');
      if(kind==='routine') assert.ok(R.describe(item,now).active);
      assert.equal(H.undo(d,completion.id,now),false);
      const raw=JSON.stringify(d);
      assert.deepEqual(D.parse(raw),JSON.parse(raw));
    }
  }
});
