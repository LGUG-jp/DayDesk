const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), vm=require('node:vm'), D=require('../js/data.js');
function setup() {
  const ui={plays:[],pose:'normal', capture:()=>null, stop(p){this.pose=p;}, sync(p){this.pose=p;},
    play(animation,pose){this.plays.push(animation);this.pose=pose;}};
  const project={state:doc=>doc.result,record:doc=>doc.result};
  const create=vm.runInNewContext(fs.readFileSync(require.resolve('../js/completion-feedback.js'),'utf8')+
    '\ncompletionFeedback',{PaletteData:D,PaletteCompletion:project});
  const f=create(ui,()=>true,()=>true), today=D.day(new Date());
  const record=(animation,pose,rare)=>{
    f.complete({result:{animation,pose,rare}}, {id:'synthetic',day:today}, null);return f.checkpoint();
  };
  return {ui,f,record};
}
test('pending rapid commits retain highest rare; intermediate acknowledgment cannot restart stale scene',()=>{
  const {ui,f,record}=setup();
  const first=record('gold','gold','gold'), next=record(null,'gold','gold');
  f.settled(first);assert.deepEqual(ui.plays,[]);
  f.settled(next);assert.deepEqual(ui.plays,['gold']);assert.equal(ui.pose,'gold');
  const pending=record(null,'gold','gold'), upgrade=record('legend','legend','legend');
  f.settled(pending);f.settled(upgrade);assert.deepEqual(ui.plays,['gold','legend']);
});
test('failed write, cancellation and retry never replay an uncommitted draw',()=>{
  const {ui,f,record}=setup();
  const won=record('gold','gold','gold');
  f.clear();assert.equal(ui.pose,'normal');f.settled(won);
  assert.equal(ui.pose,'gold');assert.deepEqual(ui.plays,[]);
  const pending=record('legend','legend','legend');
  f.undo({result:{pose:'legend',rare:'legend'}});const undo=f.checkpoint();
  f.settled(pending);f.settled(undo);assert.deepEqual(ui.plays,[]);
  assert.equal(ui.pose,'legend');
});
