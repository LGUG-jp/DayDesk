// Task commands operate on the #5 document; storage and DOM are deliberately absent.
const PaletteTasks = (() => {
  const D = typeof module === 'undefined' ? PaletteData : require('./data.js');
  const byOrder = (a,b) => a.order-b.order || a.id.localeCompare(b.id);
  function active(d) {
    const {states} = D.replay(d);
    return d.items.filter(t=>t.kind==='task' && states.get(t.id)==='active').sort(byOrder);
  }
  function deadline(due, today) {
    if (!due) return null;
    const n = (Date.parse(due)-Date.parse(today))/86400000;
    if (n<=0) return ['deadline today', n===0?'本日まで！':(-n)+'日超過！'];
    return ['deadline '+(n<=2?'near':n<=7?'soon':'later'), n===1?'明日まで':'あと'+n+'日'];
  }
  function move(d,id,index) {
    const rows=active(d), old=rows.findIndex(t=>t.id===id);
    if (old<0 || old===index || !Number.isInteger(index) || index<0 || index>=rows.length) return false;
    rows.splice(index,0,rows.splice(old,1)[0]);
    rows.forEach((t,i)=>{if(t.order!==i){t.order=i;t.updated=new Date().toISOString();}});
    return true;
  }
  // Tombstones keep register/complete/undo references valid and never count as completions.
  function remove(d,t,now=new Date()) {
    D.action(d,t.id,'hide',now);
    t.deletedAt=now.toISOString();
  }
  function resume(d,now=new Date()) {
    const today=D.day(now), hidden=new Map();
    for(const e of d.events) {
      if(e.op==='hide') hidden.set(e.target,e.day);
      if(e.op==='return') hidden.delete(e.target);
    }
    let changed=false;
    for(const t of d.items) if(t.kind==='task' && !t.deletedAt && hidden.has(t.id) && hidden.get(t.id)<today){
      D.action(d,t.id,'return',now);changed=true;
    }
    return changed;
  }
  return {active,deadline,move,remove,resume};
})();
if(typeof module!=='undefined') module.exports=PaletteTasks;
