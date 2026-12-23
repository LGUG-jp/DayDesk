// Read-only projection of the same effective completion events as #10.
const PaletteActivity = (() => {
  'use strict';
  const D = typeof module === 'undefined' ? PaletteData : require('./data.js');
  const C = typeof module === 'undefined' ? PaletteCalendar : require('./routine-calendar.js');
  const H = typeof module === 'undefined' ? PaletteHistory : require('./history-model.js');
  function summarize(doc, replay = D.replay(doc)) {
    const kinds = new Map(doc.items.map(item => [item.id,item.kind]));
    const byDay = new Map();
    let tasks=0, routines=0, best=0, bestDay=null, ties=0;
    for (const event of replay.active.values()) {
      let group=byDay.get(event.day);
      if (!group) { group={tasks:0,routines:0,events:[]}; byDay.set(event.day,group); }
      group.events.push(event);
      if (kinds.get(event.target)==='routine') { routines++; group.routines++; }
      else { tasks++; group.tasks++; }
    }
    for (const [day,{events}] of byDay) {
      if(events.length>best) { best=events.length;bestDay=day;ties=1; }
      else if(events.length===best) { ties++; if(day<bestDay) bestDay=day; }
    }
    const counts=day=>({visited:replay.visitDays.has(day),tasks:byDay.get(day)?.tasks??0,routines:byDay.get(day)?.routines??0});
    const entries=day=>H.newestFirst(byDay.get(day)?.events??[]).map(e=>({
      id:e.id,kind:kinds.get(e.target),name:e.name,at:e.at,localTime:e.localTime
    }));
    return {total:tasks+routines,tasks,routines,visits:replay.visitDays.size,best,bestDay,ties,counts,entries};
  }
  const level=(n,visited,future)=>future?'future':n>=10?'many':n>=5?'busy':n>=3?'steady':n>0?'start':visited?'visit':'empty';
  const weekday=day=>new Date(day).getUTCDay();
  function calendar(year) {
    const prefix=String(year).padStart(4,'0')+'-', first=prefix+'01-01', dates=[];
    for(let day=first;day && day.startsWith(prefix);day=C.plus(day,1)) dates.push(day);
    return {offset:weekday(first), dates};
  }
  return {summarize,calendar,level,weekday};
})();
if(typeof module!=='undefined') module.exports=PaletteActivity;
