'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../js/data.js'),G=require('../js/growth-model.js');
const first=new Date(2028,1,29,12),second=new Date(2028,2,1,12);
const round=d=>D.parse(JSON.stringify(d));
test('legacy defaults are virtual, stable and uncredited; daily selection uses civil dates',()=>{
  const d=D.empty(); const original=D.quotes(d);
  assert.equal(original.length,10);
  assert.equal(original[0].id,'quote-default-01');
  assert.equal(d.quotes,undefined);assert.equal(d.events.length,0);
  assert.deepEqual(D.quotes(round(d)),original);
  assert.equal(G.project(d).totalXP,0);
  assert.equal(D.quoteFor(d,first).id,D.quoteFor(d,new Date(2028,1,29,23,59)).id);
  assert.equal(D.quoteFor(d,second).id,original[(original.findIndex(q=>q.id===D.quoteFor(d,first).id)+1)%10].id);
  assert(D.quoteFor(d,new Date(1900,0,1))); // negative day number
  const old=D.empty();const t=D.create(old,'task','架空',first);
  old.events[0].target=t.id='quote-default-01';
  assert.notEqual(D.quotes(round(old))[0].id,t.id);
  assert(D.quoteAdd(old,'架空の一言',first));assert.deepEqual(round(old),old);
});
test('normalize, reject duplicate/blank, codepoint bound including supplementary characters and NFC',()=>{
  const d=D.empty();
  assert.equal(D.quoteLimit,120);
  const seed=D.quotes(d)[0];
  for(const value of ['', '  \n　', seed.text, ' '+seed.text+' ', '🐤'.repeat(121), undefined, 123]) {
    assert.equal(D.quoteAdd(d,value,first),null);
  }
  assert.equal(d.quotes,undefined);assert.equal(d.events.length,0);
  const quote=D.quoteAdd(d,' Cafe\u0301  ',first);assert.equal(quote.text,'Café');
  assert.equal(D.quoteAdd(d,'Café',first),null);
  assert.equal(D.quoteAdd(d,'  '+quote.text,first),null);
  assert(D.quoteAdd(d,'🐤'.repeat(120),first));
  assert(D.quoteAdd(d,'e\u0301'.repeat(120),first));
  assert.equal(d.events.length,3);
  assert.deepEqual(round(d),d);
});
test('add/delete, all deleted remains empty, restored custom candidate and no body in events',()=>{
  const d=D.empty(),firstDefault=D.quoteFor(d,first);
  assert(D.quoteDelete(d,firstDefault.id,first));
  assert.notEqual(D.quoteFor(d,first).id,firstDefault.id);
  assert(!D.quoteDelete(d,firstDefault.id,first));
  for(const q of D.quotes(d)) assert(D.quoteDelete(d,q.id,first));
  assert.deepEqual(round(d).quotes,[]);assert.equal(D.quoteFor(d,second),null);
  const text='<script>架空・秘密</script>', added=D.quoteAdd(d,text,second);
  assert.equal(D.quoteFor(d,first).id,added.id);
  assert.equal(D.quoteFor(round(d),second).text,text);
  assert(D.quoteDelete(d,added.id,second));
  assert.equal(JSON.stringify(d).includes(text),false);
  assert.deepEqual(round(d),d);
  for(const e of d.events) {
    assert(e.target);assert.equal(e.name,null);
    assert.deepEqual(Object.keys(e).sort(),['id','target','op','at','day','name','occurrence','undoOf'].sort());
  }
});
test('quote XP cap applies to committed events, per day and no recalculation duplicates',()=>{
  const d=D.empty(),committed=G.committed();
  const firstQuote=D.quoteAdd(d,'追加1',first);
  D.quoteAdd(d,'追加2',first);D.quoteAdd(d,'追加3',first);
  const next=D.quoteAdd(d,'翌日分',second);D.quoteDelete(d,next.id,second);
  assert.equal(committed.read().totalXP,0); // before successful storage handoff
  assert.equal(G.project(round(d)).totalXP,8);
  assert.deepEqual(G.project(d).dailyXP,{[D.day(first)]:4,[D.day(second)]:4});
  committed.accept(JSON.stringify(d),d.events.at(-1));
  assert.equal(committed.read().totalXP,8);
  assert(D.quoteDelete(d,firstQuote.id,second));
  const saved=round(d);committed.accept(JSON.stringify(saved),saved.events.at(-1),true);
  assert.equal(committed.read().totalXP,8);
  assert.equal(G.project(round(round(saved))).totalXP,8);
});
test('legacy target-less #13 quote XP event preserved; does not modify default choices',()=>{
  const d=D.empty();
  d.events.push({id:D.uid(),target:null,op:'quote-add',at:first.toISOString(),day:D.day(first),name:null,occurrence:null,undoOf:null});
  const saved=round(d);
  assert.equal(G.project(saved).totalXP,2);assert.equal(D.quotes(saved).length,10);assert.equal(saved.quotes,undefined);
});
test('malformed quote content/IDs, impossible references and duplicate deletions reject before restore',()=>{
  const d=D.empty();const q=D.quoteAdd(d,'架空の一言',first);
  for(const corrupt of [
    x=>x.quotes[0].text='changed seed',
    x=>x.quotes.at(-1).text=' ',
    x=>x.quotes.at(-1).text='🐤'.repeat(121),
    x=>x.quotes.at(-1).text=x.quotes[0].text,
    x=>x.quotes.push(x.quotes[0]),
    x=>x.events[0].target='unknown-id',
    x=>x.events[0].name='hidden content',
    x=>x.events[0].text='hidden content',
    x=>delete x.quotes,
    x=>x.events[0].op='quote-delete',
    x=>x.events[0].id=q.id,
  ]) {
    const copy=structuredClone(d);corrupt(copy);assert.throws(()=>round(copy));
  }
  D.quoteDelete(d,q.id,second);
  d.events.push({...d.events.at(-1),id:D.uid()});assert.throws(()=>round(d));
});
