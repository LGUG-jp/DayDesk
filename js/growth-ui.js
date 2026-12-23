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
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const moving=()=>motion() && !reduced.matches;
  function stopIntro(view=sheet){view?.querySelector('.growth-hero')?.classList.remove('growth-arriving');view?.querySelector('.growth-intro-fill')?.remove();}
  reduced.addEventListener('change',()=>{if(!moving()){stop();stopIntro();}});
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
    if(!visible || !moving()){stop();stopIntro();}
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
          moving())gain(s);
    }
    if(isOpen() && (s!==last || lastDay!==today || shownPage!==page)){
      fields.level.textContent='Lv.'+s.level;fields.stage.textContent=s.stage;
      fields.caption.textContent=meter(fields.bar,s);fields.total.textContent=xp(s.totalXP);
      const introFill=fields.bar.parentElement.querySelector('.growth-intro-fill');
      if(introFill)introFill.style.width=(100*fields.bar.value/fields.bar.max)+'%';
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
    book.src=PaletteGrowthAssets.book;book.alt='手帳を開くぴよちく';book.width=112;book.height=112;
    const intro=element('div',''), level=element('b',''), stage=element('span',''), bar=document.createElement('progress');
    bar.setAttribute('aria-label','次のレベルへの進捗');
    const caption=element('span','','growth-caption'), journalTrack=element('div','','growth-journal-track');
    journalTrack.append(bar);intro.append(level,stage,journalTrack,caption);hero.append(book,intro);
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
      if(!history.open || !moving())return;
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
    // A fresh sheet owns one CSS animation. Values and accessibility remain
    // committed and visible immediately; updates never recreate its hero.
    if(moving()){
      const fill=element('i','','growth-intro-fill');fill.setAttribute('aria-hidden','true');
      fill.style.width=(100*bar.value/bar.max)+'%';journalTrack.append(fill);
      hero.classList.add('growth-arriving');
      fill.addEventListener('animationend',()=>stopIntro(view),{once:true});
    }
  };
  return {sync};
}

// Non-modal, independent from the completion portrait and from storage / welcome.
// The caller supplies only notices earned by successful local commits.
function levelNoticeControls({enabled,motion,blocking=()=>false,onShown=()=>{},resolveHint=effect=>effect.hint}) {
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const moving=()=>motion()&&!reduced.matches;
  const slots=Object.create(null);
  const sceneFor={normal:'star',five:'milestone5',ten:'trophy',fifty:'crown',hundred:'divine'};
  const labels={normal:'LEVEL UP！',five:'お祝いの節目',ten:'10レベルの節目',fifty:'Lv.50 記念',hundred:'Lv.100 達成！'};
  const priorities={normal:0,five:1,ten:2,fifty:3,hundred:4};
  const announce=element('div','','level-announce');announce.setAttribute('role','status');announce.setAttribute('aria-live','polite');announce.setAttribute('aria-atomic','true');document.body.append(announce);
  let pending, active, timer, expiry, idleUntil=0, composing=false, dragging=false, previousFocus, editing;
  let pointerPosition=null, pointerFrame=null, pointerOver=false;
  const typing=e=>Boolean(e?.target?.matches?.('textarea,input:not([type=button]):not([type=checkbox]):not([type=radio]):not([type=submit]),[contenteditable=true]'));
  const activelyEditing=()=> {
    const focus=document.activeElement;
    return focus?.matches('#add input')&&Boolean(focus.value)||focus===editing&&typing({target:focus})&&(!focus.matches('#add input')||Boolean(focus.value));
  };
  const busy=()=>blocking()||document.hidden||document.querySelector('dialog[open]')||composing||dragging||activelyEditing()||performance.now()<idleUntil;
  const schedule=()=>{clearTimeout(timer);if(!document.hidden)timer=setTimeout(sync,200);};
  function remove(){
    clearTimeout(expiry);
    if(pointerFrame!==null){cancelAnimationFrame(pointerFrame);pointerFrame=null;}
    pointerOver=false;
    if(active){
      active.dispose?.();active.pointerOwner?.dispose?.();
      if(document.activeElement===active.node.querySelector('.level-dismiss')&&previousFocus?.isConnected)previousFocus.focus({preventScroll:true});
      active.node.remove();active=null;announce.textContent='';
    }
  }
  function clear(){pending=null;clearTimeout(timer);remove();announce.textContent='';}
  function clearHints(){
    if(pending)pending.hint=null;
    if(active?.effect.hint){
      active.pointerOwner?.dispose?.();active.pointerOwner=null;
      active.node.querySelector('.level-hint')?.remove();delete active.node.dataset.hint;active.effect.hint=null;announce.textContent='';
      arm();
    }
  }
  // The notification body must remain pointer-transparent to dashboard controls.
  // Track physical coordinates instead of relying on :hover hit testing. One
  // frame at most is measured after pointer movement or a viewport change; a
  // stationary pointer is also checked when the notice opens or expires.
  function overPointer(){
    if(!active||active.node.hidden||!pointerPosition)return false;
    const r=active.node.getBoundingClientRect(),{x,y}=pointerPosition;
    return x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom;
  }
  function arm(over=overPointer()){
    clearTimeout(expiry);pointerOver=over;
    if(!active||active.node.hidden||pointerOver||active.node.matches(':focus-within'))return;
    expiry=setTimeout(()=>{
      if(overPointer()||active?.node.matches(':focus-within'))arm();else remove();
    },active.effect.hint?26000:active.popup?12000:6500);
  }
  function schedulePointerCheck(){
    if(pointerFrame!==null||!active||active.node.hidden||document.hidden)return;
    pointerFrame=requestAnimationFrame(()=>{
      pointerFrame=null;
      const over=overPointer();
      if(over!==pointerOver)arm(over);
    });
  }
  function trackPointer(event){
    if(event.pointerType==='touch')return;
    pointerPosition={x:event.clientX,y:event.clientY};schedulePointerCheck();
  }
  function leavePointer(){pointerPosition=null;if(pointerOver)arm(false);}
  function illustration(area,key,animate,owner,repeats=1,onCycleEnd){
    const asset=PaletteGrowthAssets.scenes[key];
    if(!asset){area.textContent='✦';return;}
    const image=new Image();image.alt='';image.draggable=false;
    let still=false,fallback=false;
    function staticImage(){
      if(still)return;
      still=true;clearTimeout(owner.sceneTimer);
      image.onload=null;image.src=asset.still;
    }
    image.onerror=()=>{
      if(!still){staticImage();return;}
      if(!fallback){fallback=true;image.src=ICONS.mascot.src;return;}
      image.remove();area.textContent='✦';
    };
    if(animate){
      owner.sceneTimer=setTimeout(staticImage,3000);
      image.onload=()=>{clearTimeout(owner.sceneTimer);image.onload=null;owner.sceneTimer=setTimeout(onCycleEnd||staticImage,asset.cycle*repeats);};
      slots[key]=1-(slots[key]??1);
      image.src=asset.motion.startsWith('data:')?asset.motion:asset.motion+'?play='+slots[key];
    }else staticImage();
    area.append(image);
    owner.stopMotion=staticImage;
    owner.dispose=()=>{clearTimeout(owner.sceneTimer);image.onload=image.onerror=null;image.removeAttribute('src');};
  }
  function display(effect){
    effect={...effect,hint:effect.to<=15?resolveHint(effect):null};
    const popup=effect.to<=15||effect.kind!=='normal';
    const node=element('aside','','level-notice');node.dataset.kind=effect.kind;node.dataset.presentation=popup?'popup':'compact';node.dataset.level=String(effect.to);
    if(effect.hint)node.dataset.hint=effect.hint.id;
    const content=element('div','','level-copy');
    content.append(element('strong',labels[effect.kind]||labels.normal,'level-kicker'),element('b','Lv.'+effect.from+' → Lv.'+effect.to,'level-range'));
    if(popup)content.append(element('p',effect.milestone&&effect.milestone!==effect.to?'Lv.'+effect.milestone+' の節目を越えました！':'レベルが上がりました！','level-message'));
    let pointer;
    if(popup&&effect.hint){
      const hint=element('div','','level-hint');
      pointer=element('span','','level-pointer');pointer.setAttribute('aria-hidden','true');
      const copy=element('div','');copy.append(element('b','ワンポイント案内'),element('p',effect.hint.text));
      if(effect.hint.xp)copy.append(element('small',effect.hint.xp));
      hint.append(pointer,copy);content.append(hint);
    }
    const art=element('span','','level-art');art.setAttribute('aria-hidden','true');
    const close=element('button','×','level-dismiss');close.type='button';close.setAttribute('aria-label','レベルアップのお知らせを閉じる');close.onclick=remove;
    node.append(art,content,close);
    const owner={node,effect,popup,sceneTimer:null,stopMotion:()=>{}};
    active=owner;
    previousFocus=document.activeElement;
    node.classList.toggle('level-moving',moving());
    node.addEventListener('animationend',schedulePointerCheck);
    node.addEventListener('focusin',()=>clearTimeout(expiry));node.addEventListener('focusout',()=>queueMicrotask(arm));
    document.body.append(node);
    announce.textContent=content.innerText;
    if(effect.kind==='five'&&moving()){
      // A single sequence reuses both #12 celebrations in this independent slot.
      illustration(art,'milestone5',true,owner,1,()=>{
        if(active!==owner||!moving()||owner.node.hidden){owner.stopMotion();return;}
        owner.dispose();art.replaceChildren();illustration(art,'confetti',true,owner,1);
      });
    }else illustration(art,sceneFor[effect.kind],moving(),owner,effect.kind==='normal'?2:1);
    if(pointer){owner.pointerOwner={sceneTimer:null,stopMotion:()=>{}};illustration(pointer,'pointer',moving(),owner.pointerOwner,1);}
    if(effect.hint)onShown(effect.hint.id);
    arm();
  }
  function sync(){
    clearTimeout(timer);
    if(!enabled()){clear();return;}
    const blocked=busy();
    if(active){
      if(!moving()){active.node.classList.remove('level-moving');active.stopMotion();active.pointerOwner?.stopMotion();}
      // A shown notice never covers an edit, storage warning or welcome dialog.
      const hide=Boolean(blocked);
      if(active.node.hidden!==hide){
        active.node.hidden=hide;
        if(hide){clearTimeout(expiry);active.node.classList.remove('level-moving');active.stopMotion();active.pointerOwner?.stopMotion();}
        else arm();
      }
    }
    if(pending&&!blocked){const effect=pending;pending=null;remove();display(effect);}
    if(!document.hidden&&(pending||active?.node.hidden))schedule();
  }
  function enqueue(effect){
    if(!effect||!enabled())return;
    if(pending){
      const chosen=priorities[pending.kind]>priorities[effect.kind]?pending:effect;
      pending={...effect,from:pending.from,kind:chosen.kind,milestone:chosen.milestone,hint:effect.to<=15?(effect.hint||pending.hint):undefined};
    }else pending=effect;
    sync();
  }
  document.addEventListener('compositionstart',()=>{composing=true;if(active)sync();},true);
  document.addEventListener('compositionend',()=>{composing=false;idleUntil=performance.now()+500;sync();},true);
  document.addEventListener('input',e=>{if(typing(e)){editing=e.target;idleUntil=performance.now()+900;if(pending||active)sync();}},true);
  document.addEventListener('focusout',e=>{if(editing===e.target)editing=null;if(typing(e))composing=false;if(active||pending)queueMicrotask(sync);},true);
  window.addEventListener('blur',()=>{composing=false;dragging=false;leavePointer();if(active||pending)sync();});
  document.addEventListener('dragstart',()=>{dragging=true;if(active)sync();},true);
  for(const event of ['dragend','drop'])document.addEventListener(event,()=>{dragging=false;queueMicrotask(sync);},true);
  document.addEventListener('click',()=>{if(active||pending)queueMicrotask(sync);},true);
  document.addEventListener('close',()=>queueMicrotask(sync),true);
  new MutationObserver(records=>{
    if(!(active||pending))return;
    if(records.some(r=>r.target.matches?.('dialog')||[...r.addedNodes,...r.removedNodes].some(n=>n.matches?.('dialog'))))sync();
  }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});
  for(const event of ['pointerover','pointermove','pointerdown','pointerup'])
    document.addEventListener(event,trackPointer,{capture:true,passive:true});
  document.addEventListener('pointerout',event=>{if(event.pointerType!=='touch'&&!event.relatedTarget)leavePointer();},{capture:true,passive:true});
  window.addEventListener('resize',schedulePointerCheck,{passive:true});
  document.addEventListener('scroll',schedulePointerCheck,{capture:true,passive:true});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
      pointerPosition=null;pointerOver=false;
      if(pointerFrame!==null){cancelAnimationFrame(pointerFrame);pointerFrame=null;}
    }
    sync();
  });
  reduced.addEventListener('change',sync);
  return {enqueue,clear,clearHints,sync};
}
