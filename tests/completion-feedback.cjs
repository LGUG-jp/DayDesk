const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
globalThis.crypto ??= require('node:crypto').webcrypto;
const D = require('../js/data.js');
const C = require('../js/completion-model.js');
const source = fs.readFileSync(path.join(__dirname,'../js/completion-feedback.js'),'utf8');
const day1 = new Date('2028-04-01T12:00:00'), day2 = new Date('2028-04-02T12:00:00');
function fixture() {
  let now=day1, draw=.5;
  const context=vm.createContext({
    Date:class extends Date {
      constructor(...args) { super(...(args.length ? args : [now])); }
    },
    PaletteData:D,
    PaletteCompletion:{...C, record:(d,id)=>C.record(d,id,()=>draw)},
  });
  const build=vm.runInContext(source+'\ncompletionFeedback',context);
  const calls=[];
  const ui={
    stop:p=>calls.push(['stop',p]),
    sync:p=>calls.push(['sync',p]),
    play:(s,p)=>calls.push(['play',p,s]),
    capture:()=>null,
  };
  const feedback=build(ui,()=>true,()=>true);
  const doc=D.empty();
  feedback.load(doc);
  return {
    feedback, doc, calls,
    clock:date=>{now=date;feedback.sync();},
    complete:outcome=>{
      draw=outcome;
      const t=D.create(doc,'task','架空',now);
      D.action(doc,t.id,'complete',now);
      feedback.complete(doc,doc.events.at(-1),null);
      return feedback.checkpoint();
    },
    settle:checkpoint=>feedback.settled(checkpoint),
  };
}
test('clock reversal returns to the exact previously committed daily pose without replay',()=>{
  const q=fixture();
  q.settle(q.complete(.005));
  assert.deepEqual(q.calls.at(-1),['play','gold','gold']);
  q.clock(day2);
  q.settle(q.complete(.5));
  assert.deepEqual(q.calls.at(-1),['play','normal','normal']);
  q.clock(day1);
  assert.deepEqual(q.calls.at(-1),['stop','gold']);
  q.feedback.load(D.parse(JSON.stringify(q.doc)));
  assert.deepEqual(q.calls.at(-1),['stop','gold']);
});
test('midnight stops even a same-pose normal animation exactly once',()=>{
  const q=fixture();
  q.settle(q.complete(.5));
  q.clock(day2);
  assert.deepEqual(q.calls.at(-1),['stop','normal']);
  q.feedback.sync();
  assert.deepEqual(q.calls.at(-1),['sync','normal']);
});
test('clock reversal never reconstructs a pending or failed reward; a later successful write may show its still',()=>{
  const q=fixture();
  const uncommitted=q.complete(.005);
  q.clock(day2);
  q.clock(day1);
  assert.deepEqual(q.calls.at(-1),['stop','normal']);
  q.feedback.clear(); // write refused
  assert.deepEqual(q.calls.at(-1),['stop','normal']);
  q.clock(day2);
  q.clock(day1);
  assert.deepEqual(q.calls.at(-1),['stop','normal']);
  q.settle(uncommitted); // explicit retry acknowledges the same unchanged snapshot
  assert.deepEqual(q.calls.at(-1),['sync','gold']);
  assert(!q.calls.some(x=>x[0]==='play'));
});

test('pending rapid commits retain the highest rare without a stale restart',()=>{
  const q=fixture(), first=q.complete(.005), next=q.complete(.5);
  q.settle(first);
  assert(!q.calls.some(x=>x[0]==='play'));
  q.settle(next);
  const ordinary=q.complete(.5), upgrade=q.complete(.0005);
  q.settle(ordinary);q.settle(upgrade);
  assert.deepEqual(q.calls.filter(x=>x[0]==='play'),[['play','gold','gold'],['play','legend','legend']]);
});
test('retry and cancellation acknowledge rewards without replaying their animations',()=>{
  const q=fixture(), won=q.complete(.005);
  q.feedback.clear();q.settle(won);
  assert.deepEqual(q.calls.at(-1),['sync','gold']);
  const pending=q.complete(.0005);
  D.action(q.doc,q.doc.items.at(-1).id,'undo',day1);
  q.feedback.undo(q.doc);
  const undo=q.feedback.checkpoint();
  q.settle(pending);q.settle(undo);
  assert(!q.calls.some(x=>x[0]==='play'));
  assert.deepEqual(q.calls.at(-1),['sync','legend']);
});
