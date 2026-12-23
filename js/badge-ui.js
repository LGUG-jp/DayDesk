// Render only publicly discoverable definitions. Hidden names, descriptions and URLs
// are not used for tooltips, accessible labels or image requests before discovery.
function badgeControls({read,enabled,motion,blocked}){
  const all=PaletteBadgeCatalog.all,opener=$('#badges-open');
  let filter='',state='',history=false,detail=null,panel=null,lastDrawn=null,pending=[],toast=null,timer;
  const el=(tag,txt,cls)=>element(tag,txt,cls);
  const btn=(txt,fn)=>{const b=el('button',txt);b.type='button';b.onclick=fn;return b;};
  function image(rule){const img=el('img','');img.alt='';img.width=48;img.height=48;img.loading='lazy';img.src=rule.src;return img;}
  function select(label,options,value,change){
    const wrap=el('label',label),s=el('select','');s.setAttribute('aria-label',label);
    for(const [v,txt] of options){const opt=el('option',txt);opt.value=v;s.append(opt);}
    s.value=value;s.onchange=()=>{change(s.value);draw();panel.querySelector('[aria-label="'+label+'"]')?.focus();};
    wrap.append(s);return wrap;
  }
  function draw(){
    if(!panel?.isConnected||!dialog.open)return;
    lastDrawn=read();
    const {earned,metrics}=lastDrawn, have=Object.keys(earned).length;
    const visible=all.filter(r=>!r.hidden||earned[r.id]);
    panel.replaceChildren();const banner=el('div','','badge-banner');
    banner.append(el('span','ぴよちくのコレクション'),el('strong',have+' / 100 種類'));
    const progress=el('progress','');progress.value=have;progress.max=100;progress.setAttribute('aria-label','称号の収集状況');banner.append(progress);panel.append(banner);
    if(detail){
      const r=visible.find(r=>r.id===detail);if(!r){detail=null;draw();return;}
      const back=btn('‹ 一覧に戻る',()=>{detail=null;draw();panel.querySelector('[data-badge="'+r.id+'"]')?.focus();});
      back.id='badge-back';const wrap=el('section','','badge-detail');wrap.append(image(r),el('small',r.category+' ・ No.'+r.id),el('h3',r.name),el('p',r.condition),el('strong',earned[r.id]?'獲得日：'+earned[r.id]:'未獲得'));
      if(!earned[r.id])wrap.append(el('p','現在の進捗：'+Math.min(metrics[r.metric]||0,r.goal)+' / '+r.goal));
      panel.append(back,wrap);return;
    }
    const tabs=el('div','','badge-filters');
    const toggle=btn(history?'図鑑に戻る':'獲得履歴',()=>{history=!history;draw();panel.querySelector('#badge-history').focus();});toggle.id='badge-history';tabs.append(toggle);
    if(!history){tabs.append(select('分類',[['','すべて'],...PaletteBadgeCatalog.categories.map(c=>[c,c])],filter,v=>filter=v),
      select('獲得状態',[['','すべて'],['yes','獲得済み'],['no','未獲得']],state,v=>state=v));}
    panel.append(tabs);
    const rows=visible.filter(r=>history?earned[r.id]:(!filter||r.category===filter)&&(!state||(state==='yes')===!!earned[r.id]));
    const list=el('div','',history?'badge-history':'badge-index');
    if(history)rows.sort((a,b)=>earned[b.id].localeCompare(earned[a.id])||a.id.localeCompare(b.id));
    if(!rows.length)list.append(el('p',history?'まだ獲得した称号はありません。':'該当する称号はありません。'));
    let section,category;
    for(const r of rows){
      if(!history&&category!==r.category){category=r.category;list.append(el('h3',category));section=el('div','','badge-grid');list.append(section);}
      const b=btn('',()=>{detail=r.id;draw();panel.querySelector('#badge-back').focus();});b.dataset.badge=r.id;b.className=earned[r.id]?'badge-entry earned':'badge-entry locked';
      b.append(image(r),el('span',r.name),el('small',history?earned[r.id]:earned[r.id]?'獲得済み':'未獲得'));
      (history?list:section).append(b);
    }
    panel.append(list);
  }
  opener.onclick=()=>{if(!enabled())return;show('称号図鑑',[]);filter=state='';history=false;detail=null;panel=el('section','','badge-book');$('#contents').replaceChildren(panel);draw();};
  dialog.addEventListener('close',()=>{if(!dialog.open&&panel?.isConnected){panel.remove();panel=null;}});
  function clear(){clearTimeout(timer);pending=[];toast?.remove();toast=null;}
  function pump(){
    if(!pending.length||toast||!enabled())return;
    clearTimeout(timer);
    if(blocked()||document.hidden||document.querySelector('dialog[open],.level-notice:not([hidden])')){
      if(!document.hidden)timer=setTimeout(pump,400);return;
    }
    const ids=pending.splice(0),r=all.find(r=>r.id===ids[0]);if(!r)return;
    const n=el('aside','','badge-toast');if(!motion())n.classList.add('no-motion');
    n.setAttribute('role','status');n.append(image(r),el('span','称号を獲得：'+r.name+(ids.length>1?'　ほか'+(ids.length-1)+'件':'')));
    document.body.append(n);toast=n;timer=setTimeout(()=>{n.remove();toast=null;pump();},4200);
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)pump();});
  return {refresh(){opener.hidden=!enabled();if(lastDrawn!==read())draw();},clear,notify(ids){if(ids.length){pending.push(...ids);if(!toast)pump();}}};
}
