// A dated projection from committed events. Once earned, the original local date is immutable.
const PaletteBadges = (() => {
  'use strict';
  const D=typeof module==='undefined'?PaletteData:require('./data.js');
  const G=typeof module==='undefined'?PaletteGrowth:require('./growth-model.js');
  const C=typeof module==='undefined'?PaletteBadgeCatalog:require('./badge-catalog.js');
  const groups=new Map();
  for(const def of C.all){if(!groups.has(def.metric))groups.set(def.metric,[]);groups.get(def.metric).push(def);}
  const factsLimit={memoSaved:1,memo:50,backup:30,icons:30,move:1,hold:1,defer:1,quoteShown:1};
  // No note, phrase, event name, or exported JSON is logged. Only distinct evidence
  // needed by still-supported thresholds is kept (date, and stable icon ID if applicable).
  function fact(doc,kind,now=new Date(),icon=null) {
    if(!Object.hasOwn(factsLimit,kind))return false;
    const day=D.day(now), list=doc.badgeFacts||[], rows=list.filter(f=>f.kind===kind);
    const key=kind==='icons'?icon:kind==='memo'||kind==='backup'?day:kind;
    if(kind==='icons'&&!(typeof key==='string'&&/^event-[a-z0-9-]+$/.test(key)))return false;
    if(rows.length>=factsLimit[kind] || rows.some(f=>f.key===key))return false;
    doc.badgeFacts=[...list,{kind,key,day}];return true;
  }
  // Old v1 data can prove a nonempty saved memo, a current held task, and
  // a retained known illustration, but cannot prove the first date.
  // The adoption date is recorded; no historical edit day is manufactured.
  function seedFacts(doc,now=new Date(),knownIconIds=[]) {
    if(doc.badgeFacts!==undefined)return false;
    doc.badgeFacts=[];
    if(doc.note.trim())fact(doc,'memoSaved',now);
    const known=new Set(knownIconIds);
    for(const item of doc.items){
      if(item.kind==='task'&&item.progress===2)fact(doc,'hold',now);
      if(item.kind==='countdown'&&known.has(item.iconId))fact(doc,'icons',now,item.iconId);
    }
    return true;
  }
  const validDate=D.date;
  function project(doc,previous=doc.badgeAwards||{}) {
    const earned={...previous}, metrics=Object.create(null);
    const kinds=new Map(doc.items.map(i=>[i.id,i])), active=new Map(), visits=new Set(), months=new Set();
    const byRoutine=new Map(),byDay=new Map(),weightDays=new Map(),rareByDay=new Map();
    // A delete also emits a hide event. Only the final hide of a tombstone
    // can represent deletion; an earlier hide at an identical UTC timestamp
    // is still a provable defer (for example after importing a clock rollback).
    const deleteEvents=new Map();
    for(const e of doc.events){
      const item=kinds.get(e.target);
      if(e.op==='hide'&&item?.kind==='task'&&item.deletedAt===e.at)deleteEvents.set(e.target,e.id);
    }
    let firstVisit=null;
    const set=(metric,num,day)=>{
      metrics[metric]=num;
      for(const rule of groups.get(metric)||[])if(num>=rule.goal&&!earned[rule.id])earned[rule.id]=day;
    };
    const add=(metric,delta,day)=>set(metric,(metrics[metric]||0)+delta,day);
    const count=(map,key,delta)=>{const n=(map.get(key)||0)+delta;map.set(key,n);return n;};
    const special=(day,metric)=>set(metric,1,day);
    const frequencyKey=f=>f==='quarterly'||f==='semiannual'?'season':f;
    function complete(e,t,delta,day){
      const routine=t.kind==='routine';add('total',delta,day);add(t.kind,delta,day);
      if(routine){
        const n=count(byRoutine,t.id,delta);if(delta>0)set('same',Math.max(metrics.same||0,n),day);
        if(e.frequencyAtCompletion)add(frequencyKey(e.frequencyAtCompletion),delta,day);
      }
      const n=count(byDay,e.day,delta);
      if(delta>0)set('day',Math.max(metrics.day||0,n),day);
      if(!routine&&Number.isInteger(e.weight)){
        add('weight'+e.weight,delta,day);
        if(!weightDays.has(e.day))weightDays.set(e.day,[0,0,0,0]);
        const w=weightDays.get(e.day);w[e.weight]+=delta;
        if(delta>0)set('rainbow',Math.max(metrics.rainbow||0,w.filter(v=>v>0).length),day);
      }
      if(!routine&&delta>0){
        const dt=new Date(e.day+'T00:00:00Z');dt.setUTCDate(dt.getUTCDate()+1);
        if(dt.getUTCDate()===1)special(day,'monthEnd');
      }
    }
    for(const e of doc.events){
      const t=kinds.get(e.target),d=e.day;
      if(e.op==='visit'){
        if(visits.has(d))continue;visits.add(d);months.add(d.slice(0,7));
        set('visits',visits.size,d);set('months',months.size,d);
        if(!firstVisit)firstVisit=d;
        let years=Number(d.slice(0,4))-Number(firstVisit.slice(0,4));
        const anniversary=firstVisit.slice(5)==='02-29'&&!validDate(d.slice(0,4)+'-02-29')?'02-28':firstVisit.slice(5);
        if(d.slice(5)<anniversary)years--;
        set('years',Math.max(metrics.years||0,years),d);
        const mark={'12-24':'eve','12-25':'xmas','12-26':'boxing'}[d.slice(5)];
        if(mark)special(d,mark);
      }else if(e.op==='register'&&t){
        const k={task:'taskAdd',routine:'routineAdd',countdown:'plans'}[t.kind];add(k,1,d);
      }else if(e.op==='quote-add'&&e.target){add('quotes',1,d);}
      else if(e.op==='complete'&&t){
        active.set(e.id,e);complete(e,t,1,d);
        const old=rareByDay.get(d)||null,next=D.rewardPose(old,null,e.celebration?.draw).rare;
        if(next!==old){
          rareByDay.set(d,next);add(next,1,d);
          if(next==='gold'&&new Date(d+'T00:00:00Z').getUTCDay()===1)special(d,'monday');
          set('both',Number(!!metrics.gold)+Number(!!metrics.legend),d);
        }
      }else if(e.op==='undo'&&active.has(e.undoOf)){
        complete(active.get(e.undoOf),t,-1,d);active.delete(e.undoOf);
      }else if(e.op==='hide'&&t?.kind==='task'&&deleteEvents.get(t.id)!==e.id){
        // Deletion is recorded as a hide plus a tombstone at the same instant.
        special(d,'defer');
      }
    }
    const max=xs=>Array.from(xs).reduce((n,x)=>Math.max(n,x),0);
    metrics.same=max(byRoutine.values());metrics.day=max(byDay.values());
    metrics.rainbow=max([...weightDays.values()].map(w=>w.filter(n=>n>0).length));
    // Reuse growth's actual historical balance, including cancellations, daily caps and rare rewards.
    metrics.level=1;
    G.project(doc,(level,day)=>set('level',level,day));
    // Facts are appended in real operation order, not inferred from today's settings.
    for(const f of doc.badgeFacts||[]){
      if(f.kind==='memo'||f.kind==='memoSaved')special(f.day,'memoSaved');
      if(f.kind!=='memoSaved')add(f.kind,1,f.day);
    }
    const dependency=(key,ids)=>{
      const days=ids.map(id=>earned[id]).filter(Boolean).sort();
      set(key,days.length,days.at(-1));
    };
    const numbers=(from,to)=>C.all.slice(from-1,to).map(row=>row.id);
    dependency('firsts',numbers(1,9));dependency('tools',numbers(61,69));dependency('all',numbers(1,99));
    return {earned,metrics};
  }
  function validate(d) {
    if(d.badgeAwards!==undefined){
      const x=d.badgeAwards;
      if(!x||typeof x!=='object'||Array.isArray(x)||Object.entries(x).some(([k,v])=>!/^0(?:0[1-9]|[1-9]\d)$|^100$/.test(k)||!validDate(v)))return false;
    }
    if(d.badgeFacts!==undefined){
      if(!Array.isArray(d.badgeFacts)||d.badgeFacts.length>Object.values(factsLimit).reduce((a,b)=>a+b,0))return false;
      const ids=new Set(), limits=new Map();
      for(const f of d.badgeFacts){
        if(!f||typeof f!=='object'||Array.isArray(f)||Object.keys(f).length!==3||typeof f.kind!=='string'||!Object.hasOwn(factsLimit,f.kind)||typeof f.key!=='string'||!validDate(f.day))return false;
        const k=f.kind,key=f.key;
        if(k==='icons'?!/^event-[a-z0-9-]{1,90}$/.test(key):key!==(k==='memo'||k==='backup'?f.day:k))return false;
        if(ids.has(k+':'+key))return false;ids.add(k+':'+key);
        const n=(limits.get(k)||0)+1;if(n>factsLimit[k])return false;limits.set(k,n);
      }
    }
    return true;
  }
  return {project,fact,seedFacts,validate};
})();
if(typeof module!=='undefined')module.exports=PaletteBadges;
