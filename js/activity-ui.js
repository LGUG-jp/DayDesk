'use strict';
function activityControls({getDoc,button,back}) {
  const A=PaletteActivity, D=PaletteData, C=PaletteCalendar;
  const week='日月火水木金土';
  const labels={empty:'未利用',visit:'利用のみ・0件',start:'1～2件',steady:'3～4件',busy:'5～9件',many:'10件以上',future:'未来'};
  const dateLabel=d=>Number(d.slice(0,4))+'年'+Number(d.slice(5,7))+'月'+Number(d.slice(8,10))+'日（'+week[A.weekday(d)]+'）';
  let view=null;
  function open() {
    const now=new Date(), today=D.day(now);
    show('活動記録',[]);
    const panel=element('section','','activity-record');
    const intro=element('header','','activity-intro');
    const heading=element('div');
    heading.append(element('small','これまでの積み重ね'),element('h3','日々のあしあと'));
    intro.append(heading,button('設定に戻る',()=>{view=null;back();}));
    const summary=element('dl','','activity-summary');
    const prev=button('前年',()=>changeYear(view.year-1)),next=button('翌年',()=>changeYear(view.year+1));
    const year=element('input');year.type='number';year.min='1';year.setAttribute('aria-label','活動記録の年');
    year.onchange=()=>changeYear(year.valueAsNumber);
    const nav=element('div','','activity-nav');nav.append(element('h4','年間カレンダー'),prev,year,element('span','年'),next);
    const scroller=element('div','','activity-scroll'), grid=element('div','','activity-grid');
    grid.setAttribute('role','group');grid.setAttribute('aria-label','日ごとの完了件数。上下で前日と翌日、左右で前週と翌週、Enterで詳細。');
    scroller.append(grid);
    const legend=element('div','','activity-legend');
    for(const [key,label] of Object.entries(labels)) {
      const sample=element('i','','activity-chip');sample.dataset.level=key;sample.setAttribute('aria-hidden','true');
      const keyItem=element('span');keyItem.append(sample,label);legend.append(keyItem);
    }
    const hint=element('p','日を選ぶと、その日に完了した仕事を確認できます。','activity-hint');
    const detail=element('section','','activity-detail');detail.hidden=true;
    panel.append(intro,summary,nav,scroller,legend,hint,detail);
    $('#contents').replaceChildren(panel);
    view={panel,summary,prev,next,yearInput:year,grid,detail,hint,year:now.getFullYear(),chosen:null,tab:today,page:0};
    refresh(undefined,now);
    prev.focus();
  }
  // No history scan on the dashboard, even when the shared dialog is used for something else.
  function refresh(replay,now=new Date()) {
    const v=view;
    if(!v || !dialog.open || !v.panel.isConnected) {view=null;return;}
    const doc=getDoc(), tail=doc.events.at(-1), today=D.day(now);
    if(v.model && v.doc===doc && v.tail===tail && v.today===today) return;
    if(!v.model || v.doc!==doc || v.tail!==tail) v.model=A.summarize(doc,replay);
    if(v.today && v.year===Number(v.today.slice(0,4)) && !v.chosen) v.year=now.getFullYear();
    v.doc=doc;v.tail=tail;v.today=today;
    const s=v.model;
    v.summary.replaceChildren();
    const nf=n=>n.toLocaleString('ja-JP');
    for(const [label,n,unit,sub] of [
      ['累計完了',s.total,'件','通常とルーチン'],
      ['通常タスク',s.tasks,'件'],['ルーチン',s.routines,'件'],['累計利用日数',s.visits,'日'],
      ['1日の最高完了数',s.best,'件',s.bestDay?dateLabel(s.bestDay)+(s.ties>1?' ほか'+(s.ties-1)+'日':''):'記録なし']
    ]) {
      const card=element('div'), val=element('dd',nf(n));
      val.append(element('small',unit));card.append(element('dt',label),val);
      if(sub) card.append(element('dd',sub,'activity-sub'));v.summary.append(card);
    }
    const focusDay=document.activeElement?.dataset.date;
    drawGrid();drawDetail();
    if(focusDay) cell(v.tab)?.focus({preventScroll:true});
  }
  function changeYear(year) {
    const v=view;
    if(!Number.isInteger(year)||year<1||year>Number(v.today.slice(0,4))) {v.yearInput.value=v.year;return;}
    v.year=year;v.chosen=null;v.page=0;v.tab=year===Number(v.today.slice(0,4))?v.today:String(year).padStart(4,'0')+'-01-01';
    drawGrid();drawDetail();
    if(document.activeElement===document.body) v.yearInput.focus();
  }
  const cell=day=>view.grid.querySelector('[data-date="'+day+'"]');
  function drawGrid() {
    const v=view,{offset,dates}=A.calendar(v.year), today=v.today;
    const maxYear=Number(today.slice(0,4));
    v.yearInput.value=v.year;v.yearInput.max=maxYear;v.prev.disabled=v.year<=1;v.next.disabled=v.year>=maxYear;
    if(!dates.includes(v.tab)||v.tab>today) v.tab=v.year===maxYear?today:dates[0];
    const f=document.createDocumentFragment();
    v.hint.textContent='日を選ぶと、その日に完了した仕事を確認できます。';
    [...week].forEach((name,i)=>{const el=element('span',name,'activity-week');el.style.gridArea=(i+2)+' / 1';f.append(el);});
    dates.forEach((day,i)=>{
      const col=Math.floor((offset+i)/7)+2,row=(offset+i)%7+2;
      if(day.endsWith('-01')) {
        const month=element('span',Number(day.slice(5,7))+'月','activity-month');
        month.style.gridArea='1 / '+col+' / auto / span 2';f.append(month);
      }
      const data=v.model.counts(day), n=data.tasks+data.routines, future=day>today;
      const level=A.level(n,data.visited,future), label=dateLabel(day)+'　'+(future?'未来':n?'完了 '+n+'件':labels[level]+(!data.visited?'・0件':''));
      const b=button('',()=>select(day));
      b.className='activity-cell';b.dataset.level=level;b.dataset.date=day;b.style.gridArea=row+' / '+col;
      b.title=label;b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(day===v.chosen));
      b.tabIndex=day===v.tab?0:-1;b.disabled=future;if(day===today)b.setAttribute('aria-current','date');
      b.onpointerenter=()=>{v.hint.textContent=label;};
      b.onfocus=()=>{v.hint.textContent=label;const old=cell(v.tab);if(old)old.tabIndex=-1;v.tab=day;b.tabIndex=0;};
      b.onkeydown=e=>{
        const delta={ArrowLeft:-7,ArrowRight:7,ArrowUp:-1,ArrowDown:1}[e.key];
        if(delta===undefined)return;
        e.preventDefault();cell(C.plus(day,delta))?.focus();
      };
      f.append(b);
    });
    v.grid.replaceChildren(f);
  }
  function select(day) {
    const v=view;
    if(v.chosen)cell(v.chosen)?.setAttribute('aria-pressed','false');
    v.chosen=day;v.page=0;cell(day)?.setAttribute('aria-pressed','true');drawDetail(true);
  }
  function drawDetail(focus=false) {
    const v=view, d=v.detail,day=v.chosen;
    d.hidden=!day;
    if(!day) {d.replaceChildren();return;}
    // Sorting/paging is limited to the selected day, not the whole history.
    if(v.listModel!==v.model || day!==v.listDay) {
      v.entries=v.model.entries(day);v.listModel=v.model;v.listDay=day;
    }
    const rows=v.entries,counts=v.model.counts(day),size=30;
    v.page=Math.min(v.page,Math.max(0,Math.ceil(rows.length/size)-1));
    const title=element('h4',dateLabel(day));title.tabIndex=-1;
    const top=element('div','','activity-nav');
    const goBack=button('カレンダーに戻る',()=>cell(day)?.focus());top.append(title,goBack);
    const line=element('p','完了 '+rows.length+'件　｜　通常 '+counts.tasks+'件・ルーチン '+counts.routines+'件','activity-breakdown');
    const list=element('ul','','history-list');
    for(const row of rows.slice(v.page*size,(v.page+1)*size)) {
      const li=element('li','','history-row');
      const time=element('time',row.localTime??new Date(row.at).toTimeString().slice(0,5));time.dateTime=row.at;
      if(!row.localTime)time.title='旧形式の記録：この端末の時刻で表示';
      li.append(time,element('span',row.kind==='routine'?'ルーチン':'通常','history-kind'),element('span',row.name,'history-name'));list.append(li);
    }
    if(!rows.length)list.append(element('li','この日の完了はありません。','history-empty'));
    d.replaceChildren(top,line,list);
    if(rows.length>size) {
      const p=element('div','','activity-nav');
      const move=n=>{v.page+=n;drawDetail(true);};
      const prev=button('前の記録',()=>move(-1)), next=button('次の記録',()=>move(1));
      prev.disabled=v.page===0;next.disabled=(v.page+1)*size>=rows.length;
      p.append(prev,element('span',(v.page*size+1)+'～'+Math.min((v.page+1)*size,rows.length)+'件 / '+rows.length+'件'),next);d.append(p);
    }
    if(focus)title.focus();
  }
  dialog.addEventListener('close',()=>{if(!dialog.open)view=null;});
  return {open,refresh};
}
