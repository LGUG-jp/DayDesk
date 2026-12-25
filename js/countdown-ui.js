'use strict';
// Personal mode only. A private card never creates plan rows or passes them to a dialog.
function countdownControls({getDoc,commit,button}) {
  const C=PaletteCountdowns, box=$('#plans'), add=$('#new-countdown'), all=$('#all'), eye=$('#privacy');
  const today=()=>PaletteData.day(new Date());
  const hidden=()=>getDoc().settings.privateMode;
  const assets=new Map(ICONS.events.map(asset=>[asset.id,asset]));
  const art=id=>assets.get(id) || assets.get('event-star');
  const body=()=>$('#contents');
  const owns=()=>body().firstElementChild?.hasAttribute('data-countdown-view');
  function clearDialog() {
    if(!owns()) return;
    dialog.querySelectorAll('.line .dialog-action').forEach(node=>node.remove());
    body().replaceChildren();
    $('#title').textContent='';
  }
  dialog.addEventListener('close',()=>{if(!dialog.open) clearDialog();});
  dialog.addEventListener('cancel',e=>{
    const cancel=body().querySelector('[data-countdown-view="delete"] [data-cancel-delete]');
    if(cancel){e.preventDefault();cancel.click();}
  });
  function view(title,kind) {
    dialog.querySelectorAll('.line .dialog-action').forEach(node=>node.remove());
    show(title,[]);
    const panel=element('div','','countdown-view');
    panel.dataset.countdownView=kind;
    body().replaceChildren(panel);
    return panel;
  }
  function row(item,day,fromList) {
    const line=element('div','','entry countdown-row');
    const open=button('',()=>edit(item.id,fromList));
    open.className='name'; open.dataset.planId=item.id;
    const caption=element('span',item.name,'plan-title');
    // Date is a calendar label, not a UTC timestamp displayed in local time.
    const date=element('time',item.date,'plan-date'); date.dateTime=item.date;
    open.append(caption,date);
    const badge=element('span',C.label(item.date,day),'badge');
    if(item.date===day) badge.classList.add('plan-today');
    line.append(iconImage(art(item.iconId),'event-icon'),open,badge);
    return line;
  }
  function refreshList() {
    const panel=view('すべての予定','list');
    if(hidden()) { panel.append(element('p','予定は非表示です。表示するにはカードの目のボタンを押してください。')); return; }
    const day=today(), {upcoming,past}=C.groups(getDoc(),day);
    panel.append(button('＋ 予定を追加',()=>edit(null,true)));
    for(const [heading,items] of [['これからの予定',upcoming],['過去の予定',past]]) {
      const section=element('section','','plan-group');
      section.append(element('h3',heading+'（'+items.length+'件）'));
      if(!items.length) section.append(element('p','予定はありません。'));
      for(const item of items) section.append(row(item,day,true));
      panel.append(section);
    }
  }
  function render() {
    const masked=hidden();
    add.hidden=false; add.disabled=masked;
    eye.classList.toggle('visible-plans',!masked);
    eye.setAttribute('aria-pressed',String(masked));
    eye.setAttribute('aria-label',masked?'予定を表示する':'予定を隠す');
    eye.querySelector('span').textContent=masked?'表示する':'隠す';
    all.disabled=false;
    box.replaceChildren();
    if(masked) {
      box.append(element('p','予定は非表示です。','plan-empty'));
      all.textContent='すべて表示';
      if(owns()) {
        const mode=body().firstElementChild?.dataset.countdownView;
        if(dialog.open && mode==='list') refreshList();
        else { clearDialog(); if(dialog.open) dialog.close(); }
      }
      return;
    }
    const day=today(), {upcoming,past}=C.groups(getDoc(),day);
    all.textContent='すべて表示（'+(upcoming.length+past.length)+'件）';
    if(!upcoming.length) box.append(element('p','これからの予定はありません。','plan-empty'));
    for(const item of upcoming.slice(0,5)) box.append(row(item,day,false));
    if(dialog.open && body().firstElementChild?.dataset.countdownView==='list') refreshList();
  }
  function edit(id=null,fromList=false) {
    if(hidden()) return;
    const initial=id===null?null:C.live(getDoc(),id);
    if(id!==null&&!initial) return;
    const panel=view(id?'予定の編集':'予定を追加','edit');
    const form=element('form','','plan-form'); form.id='plan-form'; form.noValidate=true; panel.append(form);
    const field=(label,type,value)=>{
      const wrap=element('label',label), input=document.createElement('input');
      input.type=type; input.value=value; input.required=true;
      wrap.append(input); form.append(wrap); return input;
    };
    const name=field('予定名','text',initial?.name || ''), date=field('日付','date',initial?.date || today());
    date.min='0001-01-01'; date.max='9999-12-31';
    const noteWrap=element('label','メモ（任意）'), note=document.createElement('textarea');
    note.rows=3; note.className='item-note'; note.value=(initial?.note || '').replace(/\r\n?/g,'\n');
    noteWrap.append(note); form.append(noteWrap);
    let iconId=initial?.iconId ?? null;
    const chooser=document.createElement('details'), summary=document.createElement('summary');
    const selection=()=>summary.replaceChildren(iconImage(art(iconId),'plan-small-icon'),
      element('span','イラスト：'+art(iconId).label+'　変更'));
    selection(); chooser.append(summary); form.append(chooser);
    chooser.ontoggle=()=>{
      if(!chooser.open || chooser.childElementCount>1) return;
      const filter=document.createElement('input');
      filter.type='search'; filter.placeholder='絵柄を名前で探す';
      filter.setAttribute('aria-label','イラストを検索');
      filter.onkeydown=e=>{if(e.key==='Enter' && !e.isComposing) e.preventDefault();};
      chooser.append(filter);
      const sections=[];
      for(const [title,items] of [
        ['旅行・行事',ICONS.events.slice(0,30)],
        ['気持ち・趣味',ICONS.events.slice(30,60)],
        ['試験・暮らし',ICONS.events.slice(60)],
      ]) {
        const group=element('section',''), grid=element('div','','icon-gallery');
        group.append(element('h3',title),grid);
        sections.push(group);
        for(const item of items) {
          const b=button('',()=>{
            iconId=item.id;
            chooser.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
            b.setAttribute('aria-pressed','true');
            selection(); chooser.open=false; summary.focus();
          });
          b.className='icon-choice'; b.setAttribute('aria-pressed',String(item.id===art(iconId).id));
          b.append(iconImage(item,'gallery-icon'),element('span',item.label));
          grid.append(b);
        }
        chooser.append(group);
      }
      const empty=element('p','該当するイラストはありません。'); empty.hidden=true; chooser.append(empty);
      filter.oninput=()=>{
        const term=filter.value.normalize('NFKC').trim();
        for(const group of sections) {
          let count=0;
          for(const choice of group.querySelectorAll('.icon-choice')) {
            choice.hidden=!choice.textContent.normalize('NFKC').includes(term);
            if(!choice.hidden) count++;
          }
          group.hidden=!count;
        }
        empty.hidden=sections.some(group=>!group.hidden);
      };
    };
    const err=element('p','','task-error'); err.setAttribute('role','alert');
    const save=element('button',id?'保存':'予定を追加','dialog-action plan-submit');
    save.type='submit'; save.setAttribute('form','plan-form');
    dialog.querySelector('.line form[method="dialog"]').before(save);
    const current=()=> !hidden() && form.isConnected && (!id || C.live(getDoc(),id));
    function finish(changed,focusId=id) {
      if(!fromList) dialog.close();
      if(changed) commit();
      if(fromList) refreshList();
      // Rendering replaces rows. Return keyboard users to the same event, or
      // the nearest useful control if it was deleted / moved out of the five.
      const scope=fromList?body():box;
      const target=[...scope.querySelectorAll('[data-plan-id]')].find(b=>b.dataset.planId===focusId);
      (target || (fromList?body().querySelector('button'):all))?.focus();
    }
    let ime=false, accepting=false, imeTimer;
    const guardEnter=()=>{accepting=true;clearTimeout(imeTimer);imeTimer=setTimeout(()=>{accepting=false;},0);};
    name.oninput=date.oninput=note.oninput=()=>{err.textContent='';note.removeAttribute('aria-invalid');};
    name.addEventListener('compositionstart',()=>{ime=true;});
    name.addEventListener('compositionend',()=>{ime=false;guardEnter();});
    name.addEventListener('keydown',e=>{
      if(e.key==='Enter' && (ime || e.isComposing || e.keyCode===229)) guardEnter();
    });
    form.onsubmit=e=>{
      e.preventDefault();
      if(ime || accepting || !current()) return;
      const spec={name:name.value.trim(),date:date.value,iconId,note:note.value};
      const existing=id?C.live(getDoc(),id):null;
      if(existing && existing.name===spec.name && existing.date===spec.date &&
          existing.iconId===spec.iconId && (existing.note||'').replace(/\r\n?/g,'\n')===spec.note) {
        finish(false); return;
      }
      // A note-only edit does not prove that an existing icon was selected today.
      const iconChanged=!existing || existing.iconId!==spec.iconId;
      let saved;
      try { saved=C.save(getDoc(),id,spec); }
      catch(error) {
        err.textContent=error.message;
        if(!spec.name) name.focus();
        else if(!PaletteData.validItemNote(spec.note)) { note.setAttribute('aria-invalid','true'); note.focus(); }
        else date.focus();
        return;
      }
      if(iconChanged && saved.iconId) PaletteBadges.fact(getDoc(),'icons',new Date(),saved.iconId);
      finish(true,saved.id);
    };
    name.parentElement.after(err);
    if(id) {
      const actions=element('div','','task-actions');
      const remove=button('削除',()=>{
        if(!current()) return;
        const originalTitle=$('#title').textContent;
        const scrollTop=body().scrollTop;
        // Use an in-page confirmation rather than the blocking native dialog:
        // a peer's privacy mask must be able to clear this view and its draft.
        const confirmation=view('この予定を削除しますか？','delete');
        const choices=element('div','','task-actions');
        const cancel=button('キャンセル',()=>{
          if(!dialog.open || !confirmation.isConnected || hidden()) return;
          if(!C.live(getDoc(),id)){clearDialog();dialog.close();return;}
          show(originalTitle,[]);
          body().replaceChildren(panel);
          dialog.querySelector('.line form[method="dialog"]').before(save);
          body().scrollTop=scrollTop;
          remove.focus({preventScroll:true});
        });
        cancel.dataset.cancelDelete='';
        const confirm=button('削除する',()=>{
          if(dialog.open && confirmation.isConnected && !hidden()) finish(C.remove(getDoc(),id));
        });
        confirm.className='task-danger';
        choices.append(cancel,confirm);
        confirmation.append(element('p',C.live(getDoc(),id).name),choices);
        cancel.focus();
      });
      actions.append(remove);
      form.append(actions);
    }
    name.focus();
  }
  function leave() {
    clearDialog(); add.hidden=true;
    eye.removeAttribute('aria-label'); eye.removeAttribute('aria-pressed');
  }
  return {render,list:refreshList,edit,leave};
}
