const test=require('node:test');
const assert=require('node:assert/strict');
const D=require('../js/data.js');
const G=require('../js/growth-model.js');
const L=require('../js/level-model.js');
const stage=(level,highestLevel=level)=>({level,highestLevel});
test('level milestones and final reached level, prioritizing crossed boundary',()=>{
  for(const [from,to,kind,milestone] of [[1,2,'normal',2],[4,5,'five',5],[9,10,'ten',10],[14,15,'five',15],[15,16,'normal',16],[19,20,'ten',20],[49,50,'fifty',50],[99,100,'hundred',100],[7,16,'ten',10],[45,76,'fifty',50],[3,100,'hundred',100]]){
    const result=L.plan(stage(from),stage(to),D.empty());
    assert.deepEqual([result.from,result.to,result.kind,result.milestone],[from,to,kind,milestone]);
    assert.equal(Boolean(result.hint),to<=15);
  }
});
test('no duplicate highest after cancellation, no notification when growth disabled',()=>{
  const d=D.empty();
  assert.equal(L.plan(stage(5,7),stage(7,7),d),null);
  assert.equal(L.plan(stage(4,6),stage(5,6),d),null);
  assert.equal(L.plan(stage(7),stage(6),d),null);
  assert.equal(L.plan(stage(100),stage(100),d),null);
  assert.equal(L.plan(stage(5),stage(5,6),d),null);
  d.settings.showGrowth=false;assert.equal(L.plan(stage(1),stage(2),d),null);
  d.settings.showGrowth=true;d.settings.showGrowthHints=false;
  assert.equal(L.plan(stage(1),stage(2),d).hint,null);
});
test('skip introduced and used, registration awards share the source rules, all candidates exhausted',()=>{
  const d=D.empty();
  assert.equal(L.nextHint(d).id,'weight');
  const t=D.create(d,'task','架空');t.weight=2;t.due=D.day(new Date());
  assert.deepEqual([...L.used(d)],['weight','deadline']);
  d.settings.introducedGrowthHints=['reorder'];
  let next=L.nextHint(d);assert.equal(next.id,'routine');
  assert.match(next.xp,new RegExp(`最大${G.rules.register.routine} XP`));
  assert.match(next.xp,new RegExp(`${G.rules.registrationLimit} XPまで`));
  D.create(d,'routine','架空ルーチン');assert.equal(L.nextHint(d).id,'hide');
  assert.equal(L.rememberUsed(d,'hide'),true);assert.equal(L.rememberUsed(d,'hide'),false);
  assert.equal(L.nextHint(d).id,'memo');assert.equal(L.nextHint(d).xp,undefined);
  d.settings.introducedGrowthHints=L.hints.map(h=>h.id);
  assert.equal(L.plan(stage(1),stage(2),d).hint,null);
  assert.equal(L.isLocalAward([{op:'visit'},{op:'return'}]),false);
  assert.equal(L.isLocalAward([{op:'complete'}]),true);
});
test('optional hint preferences remain JSON v1 compatible; reject malformed IDs and booleans',()=>{
  const d=D.empty();assert.equal(D.parse(JSON.stringify(d)).settings.showGrowthHints,undefined);
  d.settings.showGrowthHints=false;d.settings.usedGrowthHints=['history'];d.settings.introducedGrowthHints=['weight'];
  assert.deepEqual(D.parse(JSON.stringify(d)),d);
  for(const [key,value] of [['usedGrowthHints',['history','history']],['introducedGrowthHints',['invalid id']],['showGrowthHints','false']]){
    const malformed={...d,settings:{...d.settings,[key]:value}};
    assert.throws(()=>D.parse(JSON.stringify(malformed)));
  }
});
