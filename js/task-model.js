// Task commands operate on the #5 document; storage and DOM are deliberately absent.
const PaletteTasks = (() => {
  const D = typeof module === 'undefined' ? PaletteData : require('./data.js');
  const DUE_MIN = '0001-01-01', DUE_MAX = '9999-12-31';
  const validDue = due => due === null || (D.date(due) && due >= DUE_MIN && due <= DUE_MAX);
  const byOrder = (a,b) => a.order-b.order || a.id.localeCompare(b.id);
  const ordered = d => d.items.filter(t=>t.kind==='task' && !t.deletedAt).sort(byOrder);
  function active(d) {
    const {states} = D.replay(d);
    return ordered(d).filter(t=>states.get(t.id)==='active');
  }
  function reindex(rows,now) {
    const updated=now.toISOString();
    rows.forEach((t,i)=>{if(t.order!==i){t.order=i;t.updated=updated;}});
  }
  function normalizeDuplicates(d,now) {
    const rows=ordered(d);
    if(rows.some((t,i)=>i>0 && t.order===rows[i-1].order)) reindex(rows,now);
  }
  function deadline(due, today) {
    if (!due) return null;
    const n = (Date.parse(due)-Date.parse(today))/86400000;
    if (n<=0) return ['deadline today', n===0?'本日まで':(-n)+'日超過'];
    return ['deadline '+(n<=2?'near':n<=7?'soon':'later'), n===1?'明日まで':'あと'+n+'日'];
  }
  function move(d,id,index,now=new Date()) {
    const {states}=D.replay(d), rows=ordered(d);
    const visible=rows.filter(t=>states.get(t.id)==='active');
    const old=visible.findIndex(t=>t.id===id);
    if (old<0 || old===index || !Number.isInteger(index) || index<0 || index>=visible.length) return false;
    const moved=visible[old], anchor=visible[index];
    rows.splice(rows.indexOf(moved),1);
    // Keep all other tasks in relative order, even while hidden or done.
    rows.splice(rows.indexOf(anchor)+Number(index>old),0,moved);
    reindex(rows,now);
    return true;
  }
  // Tombstones keep register/complete/undo references valid and never count as completions.
  function remove(d,t,now=new Date()) {
    D.action(d,t.id,'hide',now);
    t.deletedAt=now.toISOString();
    delete t.note;
  }
  function returnTask(d,id,now=new Date()) {
    const t=d.items.find(t=>t.id===id && t.kind==='task' && !t.deletedAt);
    if(!t || D.replay(d).states.get(id)!=='hidden') return false;
    D.action(d,id,'return',now);
    normalizeDuplicates(d,now);
    return true;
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
    if(changed) normalizeDuplicates(d,now);
    return changed;
  }
  return {DUE_MIN,DUE_MAX,validDue,active,deadline,move,remove,returnTask,resume};
})();
if(typeof module!=='undefined') module.exports=PaletteTasks;
