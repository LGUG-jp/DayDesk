const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.crypto ??= require('node:crypto').webcrypto;
const D = require('../js/data.js');
const C = require('../js/completion-model.js');
const now = new Date('2028-04-01T12:00:00');
const tomorrow = new Date('2028-04-02T12:00:00');
const current = d => C.state(d, D.day(now));
const copy = d => D.parse(JSON.stringify(d));
function complete(d, rng, t = D.create(d, 'task', '架空', now), date = now, occurrence = null) {
  D.action(d, t.id, 'complete', date, occurrence);
  return { t, e:d.events.at(-1), result:C.record(d, d.events.at(-1).id, rng) };
}
test('exclusive lottery boundary (legend 0.1%, gold 1%, normal 98.9%)', () => {
  for (const [n, expected] of [[0,'legend'],[0.000999,'legend'],[0.001,'gold'],[0.010999,'gold'],[0.011,'normal'],[0.999999,'normal']]) {
    const d = D.empty();
    const {e,result}=complete(d,()=>n);
    assert.equal(e.celebration.draw,expected);
    assert.equal(result.animation,expected);
    assert.deepEqual(current(copy(d)),current(d));
  }
});
test('milestones reached once per day; next ordinary complete and undo clear milestone pose', () => {
  const d=D.empty(), r=()=>0.5;
  const done=[];
  for(let n=1;n<=10;n++) {
    done.push(complete(d,r));
    const expected=[3,5,10].includes(n)?'milestone'+n:'normal';
    assert.equal(done.at(-1).result.animation,expected);
    assert.equal(current(d).pose,expected);
  }
  const t=done.at(-1).t;
  D.action(d,t.id,'undo',now);
  assert.equal(current(d).pose,'normal');
  const again=complete(d,()=>assert.fail('redraw'),t);
  assert.equal(again.e.celebration.draw,null);
  assert.equal(again.e.celebration.milestone,null);
  assert.equal(again.result.animation,'normal');
  assert.equal(C.state(d,D.day(tomorrow)).pose,'normal');
  assert.deepEqual(copy(d),d);
});
test('rare wins simultaneous milestone, never downgrades, stays after undo, upgrades only once', () => {
  const d=D.empty();
  complete(d,()=>0.5);complete(d,()=>0.5);
  const gold=complete(d,()=>0.005);
  assert.equal(gold.e.celebration.milestone,3);
  assert.equal(gold.result.animation,'gold');
  D.action(d,gold.t.id,'undo',now);
  assert.equal(current(d).pose,'gold');
  assert.equal(complete(d,()=>assert.fail('redraw'),gold.t).result.animation,null);
  assert.equal(complete(d,()=>0.005).result.animation,null);
  const legend=complete(d,()=>0);
  assert.equal(legend.result.animation,'legend');
  assert.equal(complete(d,()=>0.005).result.animation,null);
  assert.equal(complete(d,()=>0).result.animation,null);
  assert.equal(current(copy(d)).pose,'legend');
  assert.equal(C.state(d,D.day(tomorrow)).rare,null);
});
test('legacy completions count milestones and dedupe; routine occurrences remain distinct', () => {
  const d=D.empty(), t=D.create(d,'task','既存',now);
  D.action(d,t.id,'complete',now);
  D.action(d,t.id,'undo',now);
  assert.equal(complete(d,()=>assert.fail('legacy redraw'),t).e.celebration.draw,null);
  const r=D.create(d,'routine','定例',now), first='2028-04-01T00:00:00.000Z', second='2028-04-02T00:00:00.000Z';
  const e=complete(d,()=>0.5,r,now,first).e;
  D.action(d,r.id,'undo',now);
  assert.equal(complete(d,()=>assert.fail('same occurrence redraw'),r,now,first).e.celebration.draw,null);
  D.action(d,r.id,'return',tomorrow);
  assert.equal(complete(d,()=>0,r,tomorrow,second).result.animation,'legend');
  assert.equal(C.state(copy(d),D.day(tomorrow)).pose,'legend');
  assert.equal(C.record(d,e.id,()=>assert.fail('repeat event')).animation,null);
});
test('metadata and setting validation; old JSON remains readable with no replay', () => {
  const d=D.empty(), t=D.create(d,'task','旧データ',now);
  D.action(d,t.id,'complete',now);
  assert.equal(current(copy(d)).pose,'normal');
  for (const change of [
    x=>x.settings.animations='off',
    x=>x.events.at(-1).celebration={draw:'bogus',milestone:null},
    x=>x.events.at(-1).celebration={draw:'gold',milestone:3},
    x=>x.events[0].celebration={draw:'normal',milestone:null},
  ]) {
    const bad=structuredClone(d);change(bad);
    assert.throws(()=>copy(bad));
  }
  d.settings.animations=false;
  const done=complete(d,()=>0.005);
  assert.equal(current(copy(d)).pose,'gold');
  assert.equal(copy(d).settings.animations,false);
  D.action(d,done.t.id,'undo',now);
  D.action(d,done.t.id,'complete',now);
  d.events.at(-1).celebration={draw:'gold',milestone:null};
  assert.throws(()=>copy(d));
});

test('record reuses its replay result and returns exactly the persisted state', () => {
  const d=D.empty(), t=D.create(d,'task','新規',now);
  complete(d,()=>0.5);
  complete(d,()=>0.5);
  D.action(d,t.id,'complete',now);
  const original=D.replay;
  let passes=0, result;
  try {
    D.replay=doc=>{passes++;return original(doc);};
    result=C.record(d,d.events.at(-1).id,()=>0.005);
  } finally {
    D.replay=original;
  }
  assert.equal(passes,1);
  assert.deepEqual({pose:result.pose,rare:result.rare},current(copy(d)));
});

test('validated completion replay remains equivalent to a full replay after draw, rare upgrades, undo and recompletion',()=>{
  const d=D.empty();
  for (const [i,n] of [.5,.5,.5,.005,.0005,.5].entries()) {
    const t=D.create(d,'task','架空'+i,now);
    const replay=D.action(d,t.id,'complete',now);
    C.record(d,d.events.at(-1).id,()=>n,replay);
    assert.deepEqual(replay,D.replay(d));
    if (i===4) {
      D.action(d,t.id,'undo',now);
      const again=D.action(d,t.id,'complete',now);
      C.record(d,d.events.at(-1).id,()=>assert.fail('must not redraw'),again);
      assert.deepEqual(again,D.replay(d));
    }
  }
});

test('replay-local date cache cannot accept a malformed subsequent event',()=>{
  const d=D.empty(); D.create(d,'task','架空',now);
  const t=D.create(d,'task','架空2',now);D.action(d,t.id,'complete',now);
  assert.doesNotThrow(()=>D.replay(d));
  const original=d.events.at(-1).at;
  for(const bad of ['2028-02-30T12:00:00.000Z','2028-04-01T12:00:00Z',{}]){
    d.events.at(-1).at=bad;
    assert.throws(()=>D.replay(d));
  }
  d.events.at(-1).at=original;
  d.events.at(-1).day='2028-02-30';
  assert.throws(()=>D.replay(d));
});
