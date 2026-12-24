// The header and editor consume the committed candidate list. The form draft
// lives only in this view controller, never in a saved quote or activity log.
function quoteControls({read,add,remove,personal,ready,back,onDisplay}) {
  const D=PaletteData, daily=$('.daily'), message=$('#message'), sample=D.empty();
  let view=null,draft='',pending=false,confirmId=null;
  const current=()=>personal()&&ready()?read():null;
  const owns=()=>Boolean(view?.panel.isConnected&&dialog.open);
  const text=()=>D.quoteText(draft);
  const count=()=>[...text()].length;
  function button(label,fn,id){
    const b=element('button',label);b.type='button';if(id)b.id=id;b.onclick=fn;return b;
  }
  let inspectedDoc, inspectedId;
  function header(now){
    const doc=personal()?current():sample;
    const record=doc?D.quoteFor(doc,now):null;
    daily.hidden=!record;
    const value=record?.text||'';
    if(message.textContent!==value)message.textContent=value;
    if(record){if(message.title!==value)message.title=value;}else message.removeAttribute('title');
    if(record && doc!==sample && (doc!==inspectedDoc || record.id!==inspectedId)) {
      inspectedDoc=doc;inspectedId=record.id;
      if(doc.events.some(e=>e.op==='quote-add' && e.target===record.id)) onDisplay?.(doc);
    }
    return record;
  }
  function valid(entries){
    if(count()>D.quoteLimit)return D.quoteLimit+'文字以内で入力してください。';
    if(text()&&entries.some(q=>q.text===text()))return '同じ言葉が登録されています。';
    return '';
  }
  function formState(entries){
    if(!owns())return;
    view.field.disabled=pending;
    view.count.textContent=count()+' / '+D.quoteLimit+'文字';
    const error=valid(entries);if(view.validation.textContent!==error)view.validation.textContent=error;
    view.field.setAttribute('aria-invalid',String(Boolean(error)));
    view.submit.disabled=pending||!text()||Boolean(error);
    view.back.disabled=pending;
  }
  function focusRow(id,role='delete'){
    if(!owns())return;
    const row=[...view.list.children].find(el=>el.dataset.quoteId===id);
    (row?.querySelector('[data-quote-action="'+role+'"]')||view.field).focus();
  }
  function drawList(entries,selected){
    if(!owns())return;
    if(confirmId&&!entries.some(q=>q.id===confirmId))confirmId=null;
    const key=JSON.stringify([entries,selected?.id,confirmId,pending]);
    if(view.key===key)return;
    view.key=key;
    const focused=document.activeElement, focusId=focused?.closest?.('[data-quote-id]')?.dataset.quoteId;
    const focusAction=focused?.dataset?.quoteAction, scroll=view.list.scrollTop;
    view.total.textContent=entries.length+'件';view.empty.hidden=entries.length!==0;
    view.list.replaceChildren();
    for(const q of entries){
      const row=element('li','','quote-row');row.dataset.quoteId=q.id;
      const label=element('span',q.text,'quote-text');
      if(selected?.id===q.id){const badge=element('span','表示中','quote-current');row.append(badge);}
      const del=button('削除',()=>{
        if(pending||!current())return;
        confirmId=q.id;sync();focusRow(q.id,'cancel');
      });
      del.dataset.quoteAction='delete';del.setAttribute('aria-label','削除する：'+q.text);del.disabled=pending;
      row.append(label,del);
      if(confirmId===q.id){
        const confirm=element('div','','quote-confirm');
        confirm.append(element('p','「'+q.text+'」を削除しますか？'));
        const cancel=button('キャンセル',()=>{confirmId=null;sync();focusRow(q.id);},'quote-cancel');
        cancel.dataset.quoteAction='cancel';cancel.disabled=pending;
        const yes=button('削除する',()=>perform('delete',q.id),'quote-confirm');
        yes.dataset.quoteAction='confirm';yes.disabled=pending;
        confirm.append(cancel,yes);row.append(confirm);
      }
      view.list.append(row);
    }
    view.list.scrollTop=scroll;
    if(focusId&&!pending)focusRow(focusId,focusAction||'delete');
  }
  function sync(now=new Date()){
    const selected=header(now);
    if(!owns())return;
    const doc=current();
    if(!doc){dialog.close();return;}
    const entries=D.quotes(doc);formState(entries);drawList(entries,selected);
  }
  async function perform(kind,id){
    const doc=current();if(pending||!owns()||!doc)return;
    const entries=D.quotes(doc),value=text();
    if(kind==='add'&&(!value||valid(entries)))return;
    if(kind==='delete'&&(confirmId!==id||!entries.some(q=>q.id===id))){sync();return;}
    const nextId=kind==='delete'?(entries[entries.findIndex(q=>q.id===id)+1]?.id||entries[entries.findIndex(q=>q.id===id)-1]?.id):null;
    pending=true;view.status.textContent='保存中…';sync();
    let success=false;
    try{success=await (kind==='add'?add(value):remove(id));}catch{/* The draft or confirmation remains available. */}
    pending=false;
    if(success){
      if(kind==='add'){draft='';if(owns())view.field.value='';}
      else confirmId=null;
    }
    if(owns()){
      if(success)view.status.textContent=kind==='add'?'追加しました。':'削除しました。';
      else{
        const recovery='この画面を閉じ、画面上部の「未保存・対処」（通常は「セーブ・ロード」）で保存状態を確認してから、';
        view.status.textContent=kind==='add'
          ? '保存できませんでした。まだ登録されていません。再読み込み前に必要な言葉をコピーしてください。'+recovery+'もう一度追加してください。'
          : '保存できませんでした。言葉は削除されていません。'+recovery+'もう一度削除してください。';
      }
    }
    sync();
    if(owns()){
      if(kind==='add')view.field.focus({preventScroll:true});
      else if(success)focusRow(nextId);
      else focusRow(id,'cancel');
    }
  }
  function open(){
    if(!current())return;
    show('今日の一言',[]);
    const panel=element('div','','quote-view');panel.dataset.quoteView='settings';
    const backButton=button('‹ 表示設定へ戻る',()=>{if(!pending){confirmId=null;if(back)back();else dialog.close();}},'quote-back');
    panel.append(backButton,element('p','毎日、登録した言葉から一つを表示します。最初の言葉も削除できます。'));
    const form=element('form','','quote-form'), label=element('label','今日の一言'), field=document.createElement('textarea');
    field.id='quote-text';label.htmlFor=field.id;field.rows=3;field.value=draft;field.placeholder='好きな言葉を入力';
    const countLabel=element('span','','quote-count'), validation=element('p','','task-error');
    countLabel.id='quote-count';validation.id='quote-validation';validation.setAttribute('aria-live','polite');
    field.setAttribute('aria-describedby',countLabel.id+' '+validation.id);
    const submit=element('button','追加');submit.id='quote-add';submit.type='submit';
    const fieldActions=element('div','','quote-actions');fieldActions.append(countLabel,submit);
    form.append(label,field,fieldActions,validation);panel.append(form);
    const status=element('p','','quote-status');status.setAttribute('role','status');panel.append(status);
    const heading=element('div','','quote-heading'),total=element('span','');heading.append(element('h3','登録済みの言葉'),total);
    const empty=element('p','登録済みの言葉はありません。追加すると、ヘッダーに一言が表示されます。');
    const list=element('ul','','quote-list');panel.append(heading,empty,list);
    $('#contents').replaceChildren(panel);view={panel,field,count:countLabel,validation,submit,back:backButton,status,total,empty,list,key:null};
    field.addEventListener('input',()=>{draft=field.value;status.textContent='';const doc=current();if(doc)formState(D.quotes(doc));});
    form.onsubmit=e=>{e.preventDefault();void perform('add');};
    dialog.scrollTop=0;sync();if(!pending)field.focus({preventScroll:true});
  }
  function reset(){
    draft='';confirmId=null;
    if(owns()){view.field.value='';view.status.textContent='';sync();}
  }
  dialog.addEventListener('close',()=>{
    if(dialog.open)return;
    if(view?.panel.isConnected)view.panel.remove();view=null;confirmId=null;
  });
  return {sync,open,reset};
}
