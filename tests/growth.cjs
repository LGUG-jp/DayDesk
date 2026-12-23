'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/data.js');
const C = require('../js/completion-model.js');
const G = require('../js/growth-model.js');
const first = new Date(2028,1,29,12), second = new Date(2028,2,1,12), later = new Date(2029,0,1,12);
const a = D.day(first), b = D.day(second);
const snapshot = d => G.project(D.parse(JSON.stringify(d)));
const entry = (d, kind, at=first) => D.create(d, kind, '架空', at);
function finish(d, t, at=first, occurrence=null, rng=null) {
  D.action(d,t.id,'complete',at,occurrence);
  const e = d.events.at(-1);
  if (rng) C.record(d,e.id,rng);
  return e;
}
test('all 100 level thresholds, full last interval, growth names and accumulated XP above MAX', () => {
  for (let l=1;l<=100;l++) {
    const t=5*(l-1)*(l+2);
    assert.equal(G.threshold(l),t);
    if (l>1) assert.equal(G.progress(t-1).level,l-1);
    assert.equal(G.progress(t).level,l);
    assert.equal(G.progress(t+1).level,l);
    if (l<100) assert.equal(G.progress(t).remaining,10*(l+1));
  }
  assert.deepEqual(G.progress(-10),G.progress(0));
  assert.deepEqual(G.progress(3165),{level:24,stage:'見習いひよこ',earned:175,span:250,remaining:75,max:false});
  assert.deepEqual(G.progress(50490),G.progress(99999));
  assert.deepEqual(G.progress(50490),{level:100,stage:'神ひよこ',earned:1000,span:1000,remaining:0,max:true});
  const d=D.empty();
  // Valid consecutive daily visits, including after Lv100.
  for(let i=0;i<10101;i++) {
    const dt=new Date(1990,0,1+i,12);
    d.events.push({id:'v'+i,op:'visit',target:null,name:null,day:D.day(dt),at:dt.toISOString(),undoOf:null,occurrence:null});
  }
  assert.equal(snapshot(d).totalXP,50505);
  assert.equal(snapshot(d).level,100);
});
test('saved order, partial shared registration cap, quote cap and independent local dates', () => {
  const d=D.empty();
  assert(D.visit(d,first));assert(!D.visit(d,first));
  entry(d,'task');entry(d,'countdown');entry(d,'task');entry(d,'routine');entry(d,'countdown');entry(d,'countdown'); // 18
  entry(d,'routine',new Date(first.getTime()-1000)); entry(d,'task'); // +2 then 0 even if clock moved backwards
  const quote=D.quoteAdd(d,'架空の一言',first);
  assert(quote);assert(D.quoteDelete(d,quote.id,first));
  assert(D.quoteDelete(d,D.quotes(d)[0].id,first)); // cap exhausted; still a real operation
  const s=snapshot(d);
  assert.deepEqual(s.awards.map(x=>x.xp),[5,2,3,2,5,3,3,2,2,2]);
  assert.equal(s.dailyXP[a],29);
  D.visit(d,second);entry(d,'routine',second);assert(D.quoteDelete(d,D.quotes(d)[0].id,second));
  D.visit(d,later); // no inactivity debt
  const after=snapshot(d);
  assert.deepEqual(after.dailyXP,{[a]:29,[b]:12,[D.day(later)]:5});
  assert.equal(after.totalXP,46);
  const zeroDay = new Date(2029, 0, 2, 12);
  D.action(d, d.items[0].id, 'hide', zeroDay);
  assert.equal(Object.hasOwn(snapshot(d).dailyXP, D.day(zeroDay)), false);
  assert.equal(D.quoteAdd(d,'  ',second),null);
  d.events.at(-1).op='quote-add'; d.events.at(-1).target=d.items[0].id;assert.throws(()=>snapshot(d));
});
test('task weight frozen at completion; old/missing and unweighted are 10, even after item edits', () => {
  const d=D.empty();
  for (const [weight,expected] of [[null,10],[0,5],[1,10],[2,20],[3,30]]) {
    const t=entry(d,'task'); t.weight=weight; const e=finish(d,t);
    assert.equal(e.weight,weight);t.weight=0;
    assert.equal(snapshot(d).awards.at(-1).xp,expected);
  }
  const old=entry(d,'task');old.weight=3;const e=finish(d,old);delete e.weight;
  const prev=JSON.stringify(d);
  assert.equal(snapshot(d).awards.at(-1).xp,10);
  assert.equal(JSON.stringify(d),prev);
  for(const bad of ['1',4,-1,1.5]) {e.weight=bad;assert.throws(()=>snapshot(d));}
  delete e.weight;d.events[0].weight=null;assert.throws(()=>snapshot(d));
});
test('undo, later recompletion, same names, day attribution, highest level and round trips', () => {
  const d=D.empty(), t=entry(d,'task'), other=entry(d,'task');
  t.weight=3;const old=finish(d,t);finish(d,other);
  assert.equal(snapshot(d).totalXP,44);
  D.action(d,t.id,'undo',first);
  let s=snapshot(d);
  assert.deepEqual([s.totalXP,s.level,s.highestLevel],[14,1,2]);
  assert(!s.awards.some(x=>x.eventId===old.id));
  t.weight=0;const latest=finish(d,t,second);
  s=snapshot(d);assert.equal(s.dailyXP[a],14);assert.equal(s.dailyXP[b],5);
  assert.deepEqual([s.totalXP,s.level,s.highestLevel],[19,1,2]);
  assert.equal(s.awards.at(-1).eventId,latest.id);
  let json=JSON.stringify(d);
  for(let i=0;i<4;i++) {const restored=D.parse(json);assert.deepEqual(G.project(restored),s);json=JSON.stringify(restored);}
  // Identical target must not prevent two distinct current routine occurrences.
  const r=entry(d,'routine',second), one=a+'T00:00:00.000Z', two=b+'T00:00:00.000Z';
  finish(d,r,second,one);D.action(d,r.id,'undo',second);finish(d,r,second,one);
  D.action(d,r.id,'return',second);finish(d,r,second,two);
  assert.equal(snapshot(d).awards.filter(x=>x.reason==='routine-complete').length,2);
});
test('historical non-midnight routine key and canonical key for the same origin only earn once', () => {
  const d=D.empty(), r=entry(d,'routine');
  finish(d,r,first,a+'T09:00:00.000Z');
  D.action(d,r.id,'return',first);finish(d,r,first,a+'T00:00:00.000Z');
  assert.equal(snapshot(d).totalXP,10);
  D.action(d,r.id,'undo',first);assert.equal(snapshot(d).totalXP,10);
});
test('only visible saved rare transitions count, independently of cancellation, appearance setting and rerolls', () => {
  const d=D.empty();d.settings.animations=false;
  const gold=entry(d,'task');const firstGold=finish(d,gold,first,null,()=>0.005);
  D.action(d,gold.id,'undo',first);
  let s=snapshot(d);
  assert.deepEqual(s.awards.filter(x=>x.eventId===firstGold.id).map(x=>[x.reason,x.xp]),[['gold',100]]);
  finish(d,gold,first,null,()=>assert.fail('reroll'));
  finish(d,entry(d,'task'),first,null,()=>0.005);
  finish(d,entry(d,'task'),first,null,()=>0);
  finish(d,entry(d,'task'),first,null,()=>0.005);
  const direct=entry(d,'task',second);finish(d,direct,second,null,()=>0);
  finish(d,entry(d,'task',second),second,null,()=>0.005);
  s=snapshot(d);
  assert.deepEqual(s.awards.filter(x=>['gold','legend'].includes(x.reason)).map(x=>[x.day,x.xp]),[[a,100],[a,500],[b,500]]);
  assert.deepEqual([s.totalXP,s.level,s.highestLevel],[1172,14,14]);
  assert.deepEqual(G.project(D.parse(JSON.stringify(d))),s);
});
test('committed snapshot survives optimistic mutation, same-tail edits and same-ID replacement; no guessed legacy activity', () => {
  const tracker=G.committed(), d=D.empty(), t=entry(d,'task');t.weight=3;
  const ack=(force=false)=>tracker.accept(JSON.stringify(d),d.events.at(-1),force);
  ack();const first=tracker.read();assert.equal(first.totalXP,2);
  const e=finish(d,t);assert.strictEqual(tracker.read(),first);
  ack();D.action(d,t.id,'undo'); // pending edit cannot mutate the acknowledged JSON
  const saved=tracker.read();assert.equal(saved.totalXP,32);
  ack();assert.deepEqual([tracker.read().totalXP,tracker.read().highestLevel],[2,2]);
  d.note='架空のメモ';const unchanged=tracker.read();ack();assert.strictEqual(tracker.read(),unchanged);
  delete e.weight;ack(true);assert.deepEqual([tracker.read().totalXP,tracker.read().highestLevel],[2,1]);
  assert.throws(()=>{tracker.read().awards.push({});});
  assert(!JSON.stringify(tracker.read()).includes(d.note));
});
test('growth visibility is a v1-compatible optional boolean and never changes XP',()=>{
  const doc=D.empty();D.visit(doc,first);
  for(const value of [undefined,false,true]){
    doc.settings.showGrowth=value;const parsed=D.parse(JSON.stringify(doc));
    assert.equal(parsed.settings.showGrowth,value);assert.equal(G.project(parsed).totalXP,5);
  }
  doc.settings.showGrowth='false';assert.throws(()=>D.parse(JSON.stringify(doc)));
});
