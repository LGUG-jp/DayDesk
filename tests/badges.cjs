'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const D=require('../js/data.js'),B=require('../js/badge-model.js'),C=require('../js/badge-catalog.js'),G=require('../js/growth-model.js');
const day=(i)=>new Date(Date.UTC(2024,0,1+i)).toISOString().slice(0,10);
const noon=d=>new Date(d+'T12:00:00');
function builder(){
  const d=D.empty();let k=0;
  const ev=(op,target,date='2024-01-01',more={})=>{const e={id:'e'+(++k),op,target,day:date,at:date+'T12:00:00.000Z',name:null,...more};d.events.push(e);return e;};
  const item=(kind)=>{const id='t'+(++k);d.items.push({id,kind});ev('register',id);return id;};
  const complete=(kind,date='2024-01-01',more={})=>ev('complete',item(kind),date,more);
  return {d,ev,item,complete};
}
const owns=(d,id)=>Object.hasOwn(B.project(d).earned,id);
test('100 unique IDs, 8 category sizes; every approved WebP equals original and mapping',()=>{
  assert.deepEqual(C.all.map(x=>x.id),Array.from({length:100},(_,i)=>('00'+(i+1)).slice(-3)));
  assert.deepEqual(C.categories.map(c=>C.all.filter(r=>r.category===c).length),[10,20,15,15,10,10,5,15]);
  assert.equal(C.all.filter(x=>x.hidden).length,15);
  assert.equal(new Set(C.all.map(x=>x.asset)).size,100);
  const root=path.join(__dirname,'..'),original=path.join(root,'docs/design/piyochiku/badges'),map=fs.readFileSync(path.join(original,'README.md'),'utf8');
  for(const rule of C.all){
    const line=map.split('\n').find(l=>l.startsWith('| '+rule.id+' | '+rule.name+' |'));
    assert.ok(line,rule.id);
    assert.ok(line.includes('src="webp/'+rule.asset+'.webp"'),rule.id);
    assert.deepEqual(fs.readFileSync(path.join(root,rule.src)),fs.readFileSync(path.join(original,'webp',rule.asset+'.webp')));
  }
  assert.equal(fs.readdirSync(path.join(root,'assets/badges')).length,100);
});
const make={
  total:(n,b)=>{for(let i=0;i<n;i++)b.complete('task');},
  task:(n,b)=>make.total(n,b),taskAdd:(n,b)=>{for(let i=0;i<n;i++)b.item('task');},
  routineAdd:(n,b)=>{for(let i=0;i<n;i++)b.item('routine');},
  routine:(n,b)=>{for(let i=0;i<n;i++)b.complete('routine');},
  same:(n,b)=>{let id=b.item('routine');for(let i=0;i<n;i++)b.ev('complete',id,day(i),{name:'名前'+i});},
  visits:(n,b)=>{for(let i=0;i<n;i++)b.ev('visit',null,day(i));},
  months:(n,b)=>{for(let i=0;i<n;i++)b.ev('visit',null,new Date(Date.UTC(2024,i,1)).toISOString().slice(0,10));},
  years:(n,b)=>{b.ev('visit',null,'2024-02-29');b.ev('visit',null,(2024+n)+'-03-01');},
  quotes:(n,b)=>{for(let i=0;i<n;i++)b.ev('quote-add','q'+i);},
  plans:(n,b)=>{for(let i=0;i<n;i++)b.item('countdown');},
  day:(n,b)=>make.total(n,b),rainbow:(n,b)=>{for(let i=0;i<n;i++)b.complete('task','2024-01-01',{weight:i});},
  gold:(n,b)=>{for(let i=0;i<n;i++)b.complete('task',day(i),{celebration:{draw:'gold'}});},
  legend:(n,b)=>{for(let i=0;i<n;i++)b.complete('task',day(i),{celebration:{draw:'legend'}});},
  both:(n,b)=>{if(n>0)make.gold(1,b);if(n>1)b.complete('task','2024-01-02',{celebration:{draw:'legend'}});},
  monday:(n,b)=>{if(n)b.complete('task','2024-01-01',{celebration:{draw:'gold'}});},
  monthEnd:(n,b)=>{if(n)b.complete('task','2024-02-29');},
  xmas:(n,b)=>{if(n)b.ev('visit',null,'2024-12-25');},
  boxing:(n,b)=>{if(n)b.ev('visit',null,'2024-12-26');},
  eve:(n,b)=>{if(n)b.ev('visit',null,'2024-12-24');},
  level:(n,b)=>{if(n<2)return;const xp=G.threshold?G.threshold(n):5*(n-1)*(n+2);for(let i=0;i<Math.ceil(xp/30);i++)b.complete('task',day(i),{weight:3});},
};
for(let w=0;w<4;w++)make['weight'+w]=(n,b)=>{for(let i=0;i<n;i++)b.complete('task','2024-01-01',{weight:w});};
for(const metric of ['weekly','monthly','season','annual'])make[metric]=(n,b)=>{for(let i=0;i<n;i++)b.complete('routine',day(i),{frequencyAtCompletion:metric==='season'?(i%2?'quarterly':'semiannual'):metric});};
for(const metric of ['memo','backup','icons','hold','defer','move','quoteShown'])make[metric]=(n,b)=>{for(let i=0;i<n;i++)assert.ok(B.fact(b.d,metric,noon(day(i)),'event-icon-'+i));};
make.memoSaved=(n,b)=>make.memo(n,b);
for(const metric of ['firsts','tools','all'])make[metric]=(n,b)=>{
  const range=metric==='firsts'?[1,9]:metric==='tools'?[61,69]:[1,99];
  b.d.badgeAwards=Object.fromEntries(C.all.slice(range[0]-1,range[0]-1+n).map(r=>[r.id,'2024-01-01']));
};
test('every official badge: before and after the required threshold; repeat deterministic',()=>{
  for(const def of C.all){
    for(const expected of [false,true]){
      const b=builder();make[def.metric](def.goal-(expected?0:1),b);
      const result=B.project(b.d);
      assert.equal(Object.hasOwn(result.earned,def.id),expected,def.id+' '+def.metric+' '+(expected?'at':'before')+' '+def.goal);
      assert.deepEqual(B.project(b.d),result);
    }
  }
});
test('completion cancellation keeps earned date and never grows counts on recompletion; legacy records do not infer weight or cadence',()=>{
  const b=builder();const first=b.complete('task','2024-01-01',{weight:3});
  b.ev('undo',first.target,'2024-01-01',{undoOf:first.id});
  const projection=B.project(b.d);
  assert.equal(projection.earned['029'],'2024-01-01');assert.equal(projection.metrics.total,0);
  b.ev('complete',first.target,'2024-01-02',{weight:3});
  b.complete('task','2024-01-02');
  b.complete('routine','2024-01-02');
  const p=B.project(b.d);
  assert.equal(p.earned['029'],'2024-01-01');assert.equal(p.metrics.total,3);assert.equal(p.metrics.weight3,1);
  assert.equal(p.metrics.annual||0,0);assert.equal(p.metrics.weight0||0,0);
  assert.equal(B.project({...b.d,badgeAwards:p.earned}).earned['029'],'2024-01-01');
});
test('rare appearances, not draws; month end is a task, not a routine',()=>{
  const b=builder();
  b.complete('task','2024-01-01',{celebration:{draw:'legend'}});
  b.complete('task','2024-01-01',{celebration:{draw:'gold'}});
  assert.equal(owns(b.d,'092'),false);assert.equal(owns(b.d,'099'),false);
  b.complete('routine','2024-02-29',{celebration:{draw:'gold'}});
  assert.equal(owns(b.d,'097'),false);assert.equal(owns(b.d,'099'),true);
  b.complete('task','2024-02-29');assert.equal(owns(b.d,'097'),true);
});
test('JSON validation, bounded date and icon evidence, unchanged XP',()=>{
  const d=D.empty();D.visit(d,noon('2024-01-01'));
  const xp=G.project(d).totalXP;
  assert.ok(B.fact(d,'memo',noon('2024-01-01')));
  assert.equal(B.fact(d,'memo',noon('2024-01-01')),false);
  assert.ok(B.fact(d,'backup',noon('2024-01-01')));
  assert.equal(B.fact(d,'icons',noon('2024-01-01'),'invalid'),false);
  d.badgeAwards=B.project(d).earned;
  assert.equal(B.validate(d),true);
  const restored=D.parse(JSON.stringify(d));
  assert.deepEqual(B.project(restored).earned,d.badgeAwards);
  assert.equal(G.project(restored).totalXP,xp);
  const broken={...d,badgeAwards:{'099':'bad'}};
  assert.equal(B.validate(broken),false);
  assert.throws(()=>D.parse(JSON.stringify(broken)));
});
test('legacy seed facts grant present-day proof only, not imagined historical edit days',()=>{
  const d=D.empty();d.note='保存済みの付箋';
  const held=D.create(d,'task','保留中',noon('2024-01-01'));held.progress=2;
  const plan=D.create(d,'countdown','架空予定',noon('2024-01-01'));plan.iconId='event-onsen';
  const today=noon('2024-02-01');assert.equal(B.seedFacts(d,today,['event-onsen']),true);
  const result=B.project(d);
  assert.equal(result.earned['006'],'2024-02-01');assert.equal(result.earned['063'],'2024-02-01');
  assert.equal(result.metrics.memo||0,0);assert.equal(result.metrics.icons,1);
  assert.equal(B.seedFacts(d,noon('2024-02-02'),['event-onsen']),false);
  assert.ok(d.badgeFacts.every(f=>f.day==='2024-02-01'));
  assert.ok(!JSON.stringify(d.badgeFacts).includes(d.note));
});
test('daily facts do not count repeated edits/exports or repeated icon IDs; visit days deduplicate',()=>{
  const d=D.empty();
  for(let n=0;n<12;n++){
    const date=noon(day(n));D.visit(d,date);D.visit(d,date);
    B.fact(d,'memo',date);B.fact(d,'memo',date);
    B.fact(d,'backup',date);B.fact(d,'backup',date);
    B.fact(d,'icons',date,'event-onsen');
  }
  const r=B.project(d);assert.deepEqual([r.metrics.visits,r.metrics.memo,r.metrics.backup,r.metrics.icons],[12,12,12,1]);
  assert.equal(r.earned['064'],day(9));assert.equal(r.earned['068'],day(4));assert.equal(r.earned['084'],undefined);
});
test('legacy known icon proof counts distinct allowed IDs only',()=>{
  const d=D.empty(),known=Array.from({length:10},(_,i)=>'event-'+i);
  for(const id of [...known,'event-unknown',known[0]])D.create(d,'countdown','架空の予定',noon('2024-01-01')).iconId=id;
  B.seedFacts(d,noon('2024-02-01'),known);
  assert.equal(B.project(d).metrics.icons,10);assert.equal(B.project(d).earned['084'],'2024-02-01');
  assert.equal(d.badgeFacts.some(f=>f.key==='event-unknown'),false);
  for(const fact of [{kind:'not-a-kind',key:'not-a-kind',day:'2024-02-01'},
      {kind:'icons',key:10,day:'2024-02-01'},{kind:'hold',key:'hold',day:'2024-02-31'}]){
    assert.equal(B.validate({...d,badgeFacts:[fact]}),false);
  }
});
test('initial Lv.1 document reports level metric 1 without earning level badges',()=>{
  const empty=B.project(D.empty());
  assert.equal(empty.metrics.level,1);
  assert.equal(empty.earned['076'],undefined);
  const visited=D.empty();D.visit(visited,noon('2024-01-01'));
  const afterVisit=B.project(visited);
  assert.equal(afterVisit.metrics.level,1);
  assert.equal(afterVisit.earned['076'],undefined);
});
