// Read-only notebook. No balance, activity names or award history are persisted here.
function growthControls(read, motion) {
  'use strict';
  const opener=$('#growth-open'), mini=$('#growth-mini'), pageSize=20;
  const fmt=new Intl.NumberFormat('ja-JP');
  const xp=n=>fmt.format(n)+' XP';
  const reasons={visit:'その日の初回利用','task-register':'タスクの登録','task-complete':'タスクの完了',
    'routine-register':'ルーチンの登録','routine-complete':'ルーチンの完了','countdown-register':'予定の登録',
    'quote-add':'今日の一言の追加','quote-delete':'今日の一言の削除',gold:'黄金ぴよちくの初出現',legend:'伝説ぴよちくの初出現'};
  let page=0, sheet, fields, last, lastDay, shownPage;
  const isOpen=()=>!!sheet?.open;
  function meter(bar,s){
    bar.classList.toggle('growth-max',s.max);
    bar.max=s.span; bar.value=s.earned;
    const label=s.max?'MAX':fmt.format(s.earned)+' / '+xp(s.span);
    bar.setAttribute('aria-valuetext',label);
    return label;
  }
  function rulesList(){
    const r=PaletteGrowth.rules, section=element('details','','growth-details');
    section.append(element('summary','経験値の貯め方・配点'));
    const dl=element('dl','','growth-rules');
    function entry(name,points){dl.append(element('dt',name),element('dd',points));}
    entry('初回利用（1日1回）',xp(r.visit));
    entry('タスク ／ ルーチン ／ 予定の登録',[r.register.task,r.register.routine,r.register.countdown].join(' ／ ')+' XP');
    entry('登録3種の合計上限','1日 '+xp(r.registrationLimit)+' まで');
    entry('タスク完了（ライト → 超ヘビー）',r.taskByWeight.join(' ／ ')+' XP');
    entry('重さ未設定・旧形式のタスク完了',xp(r.taskWithoutWeight));
    entry('ルーチン完了（対象回ごと）',xp(r.routine));
    entry('黄金 ／ 伝説の初出現（各1回／日）',[r.rare.gold,r.rare.legend].join(' ／ ')+' XP');
    entry('今日の一言の追加・削除（今後対応）',xp(r.quote)+'（合計 '+xp(r.quoteLimit)+'／日）');
    section.append(dl,element('p','登録は上限までの差額を獲得します。完了には日次上限がありません。完了を取り消すとその完了分だけが外れ、再完了で再び計上されます。編集・並び替えでは増えません。'));
    return section;
  }
  function historyRows(s){
    page=Math.max(0,Math.min(page,Math.ceil(s.awards.length/pageSize)-1));
    const end=s.awards.length-page*pageSize, rows=s.awards.slice(Math.max(0,end-pageSize),end).reverse();
    fields.list.replaceChildren();
    for(const row of rows){
      const li=element('li',''), date=element('time',row.day); date.dateTime=row.day;
      li.dataset.reward=['gold','legend'].includes(row.reason) ? row.reason :
        row.xp>=30?'large':row.xp>=20?'medium':row.xp>=10?'small':'base';
      li.append(date,element('span',reasons[row.reason] || '活動'),element('strong','+'+xp(row.xp)));fields.list.append(li);
    }
    fields.empty.hidden=rows.length!==0;
    fields.count.textContent=rows.length?fmt.format(page*pageSize+1)+'〜'+fmt.format(page*pageSize+rows.length)+' / '+fmt.format(s.awards.length)+'件':'0件';
    fields.prev.disabled=page===0; fields.next.disabled=end<=pageSize;
    shownPage=page;
  }
  const bar=mini.querySelector('progress');
  const track=element('div','','growth-track');
  bar.before(track);track.append(bar);
  const stop=()=>track.querySelector('.growth-gain')?.remove();
  function gain(s){
    stop();
    if(!s.earned)return;
    const fill=element('i','','growth-gain');
    fill.setAttribute('aria-hidden','true');
    fill.style.width=(100*s.earned/s.span)+'%';
    const start=last.level===s.level?last.earned/s.earned:0;
    fill.style.setProperty('--start',String(start));
    fill.style.setProperty('--offset',(100*start)+'%');
    fill.onanimationend=fill.onanimationcancel=event=>{if(event.animationName==='growth-fill')fill.remove();};
    track.append(fill);
  }
  function sync(visible,local=false){
    const wasVisible=!mini.hidden;
    if(!visible || !motion())stop();
    opener.hidden=mini.hidden=!visible;
    if(!visible){
      if(isOpen()){sheet.close();$('#guide').focus();}
      return;
    }
    const s=read(),today=PaletteData.day(new Date());
    if(s!==last || !last){mini.querySelector('b').textContent='Lv.'+s.level;
      mini.querySelector('span').textContent=meter(bar,s);
      stop();
      if(local && wasVisible && last && !last.max && s.totalXP>last.totalXP &&
          motion() && !matchMedia('(prefers-reduced-motion: reduce)').matches)gain(s);
    }
    if(isOpen() && (s!==last || lastDay!==today || shownPage!==page)){
      fields.level.textContent='Lv.'+s.level;fields.stage.textContent=s.stage;
      fields.caption.textContent=meter(fields.bar,s);fields.total.textContent=xp(s.totalXP);
      fields.today.textContent=xp(s.dailyXP[today]??0);fields.remaining.textContent=s.max?'MAX':xp(s.remaining);
      historyRows(s);
    }
    last=s;lastDay=today;
  }
  opener.onclick=()=>{
    if(opener.hidden)return;
    if(isOpen())return;
    page=0;shownPage=-1;
    // Keep this read-only sheet separate from edit/storage dialogs. Its
    // presence does not block a safe generation refresh from another tab.
    const view=document.createElement('dialog'), heading=element('div','','line'),
      title=element('h2','ぴよちくの成長記録'), dismiss=element('button','閉じる');
    title.id='growth-title';view.setAttribute('aria-labelledby',title.id);
    dismiss.type='button';dismiss.autofocus=true;dismiss.onclick=()=>view.close();
    view.addEventListener('close',()=>{view.remove();if(sheet===view){sheet=null;fields=null;}},{once:true});
    heading.append(title,dismiss);
    const panel=element('article','','growth-journal');
    const hero=element('div','','growth-hero'), book=document.createElement('img');
    book.src='assets/growth/piyochiku-book.webp';book.alt='手帳を開くぴよちく';book.width=112;book.height=112;
    const intro=element('div',''), level=element('b',''), stage=element('span',''), bar=document.createElement('progress');
    bar.setAttribute('aria-label','次のレベルへの進捗');
    const caption=element('span','','growth-caption');intro.append(level,stage,bar,caption);hero.append(book,intro);
    const stats=element('dl','','growth-stats');
    function stat(label){const group=element('div',''),v=element('dd','');group.append(element('dt',label),v);stats.append(group);return v;}
    const total=stat('累計経験値'),today=stat('今日の獲得'),remaining=stat('次のレベルまで');
    const history=element('details','','growth-details'),list=element('ol','','growth-history'),
      empty=element('p','経験値の獲得履歴はまだありません。'),count=element('span',''),nav=element('div','','growth-pages');
    function step(label,delta){const b=element('button',label);b.type='button';b.onclick=()=>{
      page+=delta;sync(true);if(b.disabled)(delta>0?fields.prev:fields.next).focus();
    };return b;}
    const prev=step('前へ',-1),next=step('次へ',1); count.setAttribute('aria-live','polite');nav.append(prev,count,next);
    history.addEventListener('toggle',()=>{
      if(!history.open || !motion() || matchMedia('(prefers-reduced-motion: reduce)').matches)return;
      // Only the rows present on opening shine, not later pages or refreshes.
      for(const row of list.querySelectorAll('[data-reward="gold"],[data-reward="legend"]')){
        row.classList.add('growth-shine');
        row.onanimationend=row.onanimationcancel=()=>row.classList.remove('growth-shine');
      }
    });
    history.append(element('summary','経験値の獲得履歴'),empty,list,nav);
    panel.append(hero,stats,element('p','毎日の利用や仕事の完了が、ぴよちくの経験値になります。'),history,rulesList());
    sheet=view;view.append(heading,panel);document.body.append(view);view.showModal();
    fields={level,stage,bar,caption,total,today,remaining,list,empty,count,prev,next};
    sync(true);
  };
  return {sync};
}
