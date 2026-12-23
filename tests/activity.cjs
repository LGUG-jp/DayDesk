'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const D=require('../js/data.js'), R=require('../js/routine-model.js'), C=require('../js/routine-calendar.js');
const A=require('../js/activity-model.js'), H=require('../js/history-model.js');
const noon=d=>new Date(d+'T12:00:00');
test('empty, new and visit-only days; midnight, leap day and deduplicated launches',()=>{
  const doc=D.empty(), empty=A.summarize(doc);
  assert.deepEqual([empty.total,empty.visits,empty.best,empty.bestDay],[0,0,0,null]);
  for(const day of ['2027-12-31','2028-01-01','2028-02-29']){
    D.visit(doc,noon(day));D.visit(doc,noon(day));
  }
  const v=A.summarize(doc);
  assert.equal(v.visits,3);
  assert.deepEqual(v.counts('2028-02-29'),{visited:true,tasks:0,routines:0});
  assert.deepEqual(v.counts('2028-02-28'),{visited:false,tasks:0,routines:0});
});
test('effective completion snapshots and equal timestamps match #10 before/after undo and JSON restore',()=>{
  const d=D.empty(),day='2028-02-29',now=noon(day);
  const t=D.create(d,'task','登録時の名称',now),r=R.add(d,'定例',C.defaults(),now);
  D.action(d,t.id,'complete',now);R.take(d,r,'complete',now);
  t.name='変更後の名称';
  function same(doc,n) {
    const a=A.summarize(doc),rows=a.entries(day);
    assert.equal(a.total,n);assert.equal(a.total,a.tasks+a.routines);
    assert.equal(a.visits,0,'an old completion is not evidence of a recorded launch');
    assert.deepEqual(rows.map(e=>[e.id,e.name,e.kind,e.localTime]),H.project(doc,day,now).map(e=>[e.id,e.name,e.kind,e.localTime]));
  }
  same(d,2);assert.equal(A.summarize(d).bestDay,day);
  assert.equal(A.summarize(d).entries(day)[1].name,'登録時の名称');
  same(D.parse(JSON.stringify(d)),2);
  for(const row of H.project(d,day,now))assert.ok(H.undo(d,row.id,now));
  same(d,0);assert.equal(A.summarize(d).bestDay,null);
  D.action(d,t.id,'complete',now);same(D.parse(JSON.stringify(d)),1);
});
test('calendar alignment and levels; no dates from adjacent years',()=>{
  for(const year of [1,2000,2027,2028,2100,9999]) {
    const {dates,offset}=A.calendar(year), prefix=String(year).padStart(4,'0');
    assert.equal(dates[0],prefix+'-01-01');assert.equal(dates.at(-1),prefix+'-12-31');
    assert.equal(dates.length,[2000,2028].includes(year)?366:365);
    assert.equal(offset,A.weekday(dates[0]));
    dates.forEach((date,i)=>assert.equal((i+offset)%7,A.weekday(date)));
  }
  assert.deepEqual([0,1,2,3,4,5,9,10,42].map(n=>A.level(n,true,false)),['visit','start','start','steady','steady','busy','busy','many','many']);
  assert.equal(A.level(0,false,false),'empty');assert.equal(A.level(0,true,true),'future');
});
test('long history: 10 years / 5,000 valid completions; totals, tie date and day detail',()=>{
  const d=D.empty(),fixture=D.empty(),item=D.create(fixture,'task','架空の完了',noon('2016-01-01'));
  D.action(fixture,item.id,'complete',noon('2016-01-01'));
  for(let i=0;i<5000;i++){
    const day=C.plus('2016-01-01',i%3650),at=noon(day).toISOString(),id='t'+i;
    d.items.push({...item,id,order:i,created:at,updated:at});
    fixture.events.forEach((e,j)=>d.events.push({...e,id:'e'+i+'_'+j,target:id,day,at}));
  }
  const a=A.summarize(d);assert.equal(a.total,5000);assert.equal(a.best,2);
  assert.equal(a.bestDay,'2016-01-01');assert.equal(a.ties,1350);assert.equal(a.entries(a.bestDay).length,2);
  assert.equal(a.visits,0);
});
