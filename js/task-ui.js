// Personal task controls. Persist changes exclusively through the #5 controller.
function taskControls({getDoc, commit, button, confirmEditorDelete}) {
  const list = $('#tasks');
  const focusRow = (id, selector='.name') => {
    const row = [...list.children].find(r => r.dataset.itemId === id);
    (row?.querySelector(selector) || $('#add input')).focus();
  };
  const finish = (id, selector) => { dialog.close(); commit(); focusRow(id, selector); };
  function activeTask(id) {
    const doc=getDoc(), t=doc.items.find(t=>t.id===id && t.kind==='task' && !t.deletedAt);
    return t && PaletteData.replay(doc).states.get(id)==='active' ? {doc,t} : null;
  }
  function contents(title) {
    show(title, []);
    const box = $('#contents');
    box.replaceChildren();
    return box;
  }
  function choiceButtons(key, current, onSelect) {
    const group = element('div', '', 'task-choice-group');
    const items = key==='progress'
      ? statuses.map((label, value) => ({ label, value }))
      : [{ label: '未設定', value: null }, ...weights.map((label, value) => ({ label, value }))];
    items.forEach(({ label, value }) => {
      const b = button(label, () => onSelect(value, b, group));
      b.className = 'task-choice';
      b.setAttribute('aria-pressed', String(current===value));
      if (key==='progress') {
        const dot = element('span', '', 'status-dot status-'+value);
        dot.setAttribute('aria-hidden', 'true');
        b.prepend(dot);
      } else if (value!==null) {
        const icon=weightIcon(value);
        icon.setAttribute('aria-hidden','true'); // The adjacent text already names this choice.
        b.prepend(icon);
      }
      group.append(b);
    });
    return group;
  }
  function choose(t, key) {
    const id=t.id, selector=key==='progress'?'.task-progress':'.task-weight';
    const box = contents(key==='progress'?'進捗状況':'タスクの重さ');
    const taskName = element('p', t.name, 'task-dialog-name');
    const group = choiceButtons(key, t[key], value => {
      const live=activeTask(id)?.t;
      if(!live || live[key]===value) { dialog.close(); focusRow(id,selector); return; }
      if(key==='progress' && value===2) PaletteBadges.fact(getDoc(),'hold');
      live[key]=value; live.updated=new Date().toISOString();
      finish(id,selector);
    });
    box.append(taskName, group);
    group.querySelector('[aria-pressed=true]')?.focus();
  }
  function edit(t) {
    const box=contents('タスクの編集'), form=document.createElement('form');
    form.className='task-editor'; form.noValidate=true;
    const field=(caption,type,value)=>{
      const label=element('label',caption), input=document.createElement('input');
      input.type=type; input.value=value; label.append(input); form.append(label); return input;
    };
    const id=t.id, oldName=t.name.trim(), oldDue=t.due, oldNote=(t.note||'').replace(/\r\n?/g,'\n'), oldProgress=t.progress, oldWeight=t.weight;
    let selectedProgress=oldProgress, selectedWeight=oldWeight;
    const name=field('タスク名','text',t.name), due=field('締め切り（任意）','date',oldDue||'');
    name.required=true; due.min=PaletteTasks.DUE_MIN; due.max=PaletteTasks.DUE_MAX;
    const noteLabel=element('label','メモ（任意）'), note=document.createElement('textarea');
    note.rows=3; note.className='item-note'; note.value=oldNote; noteLabel.append(note); form.append(noteLabel);
    const choiceField=(caption,key,current,onChange)=>{
      const fs=element('fieldset','','task-choice-field');
      fs.append(element('legend',caption));
      const group=choiceButtons(key,current,(value,clicked,container)=>{
        onChange(value);
        container.querySelectorAll('button').forEach(btn=>btn.setAttribute('aria-pressed',String(btn===clicked)));
      });
      fs.append(group);
      form.append(fs);
    };
    choiceField('進捗状況','progress',selectedProgress,v=>{selectedProgress=v;});
    choiceField('タスクの重さ','weight',selectedWeight,v=>{selectedWeight=v;});
    const err=element('p','','task-error'); err.setAttribute('role','alert');
    const setError=(input,text)=>{
      name.removeAttribute('aria-invalid'); due.removeAttribute('aria-invalid'); note.removeAttribute('aria-invalid');
      err.textContent=text;
      if(input){input.setAttribute('aria-invalid','true');input.focus();}
    };
    name.oninput=due.oninput=note.oninput=()=>{if(err.textContent)setError(null,'');};
    let composing=false, imeEnter=false, imeTimer;
    const guardEnter=()=>{imeEnter=true;clearTimeout(imeTimer);imeTimer=setTimeout(()=>{imeEnter=false;},0);};
    name.addEventListener('compositionstart',()=>{composing=true;});
    name.addEventListener('compositionend',()=>{composing=false;guardEnter();});
    name.addEventListener('keydown',e=>{
      if(e.key==='Enter' && (composing || e.isComposing || e.keyCode===229)) guardEnter();
    });
    const save=element('button','保存','plan-submit task-save'); save.type='submit';
    form.onsubmit=e=>{
      e.preventDefault();
      // Implicit Enter submissions can also identify the Save button as submitter.
      if(composing || imeEnter) return;
      setError(null,'');
      const newName=name.value.trim(), newDue=due.value||null, newNote=note.value;
      if(!newName){setError(name,'タスク名を入力してください。');return;}
      if(due.validity?.badInput || !PaletteTasks.validDue(newDue)){
        setError(due,`締め切りは ${PaletteTasks.DUE_MIN}〜${PaletteTasks.DUE_MAX} の有効な日付で入力してください。`);
        return;
      }
      if(!PaletteData.validItemNote(newNote)){
        setError(note,'メモは5,000文字以内で入力してください。');
        return;
      }
      const live=activeTask(id)?.t;
      const liveNote=(live?.note||'').replace(/\r\n?/g,'\n');
      const changeName=live && newName!==oldName && newName!==live.name;
      const changeDue=live && newDue!==oldDue && newDue!==live.due;
      const changeNote=live && newNote!==oldNote && newNote!==liveNote;
      const changeProgress=live && selectedProgress!==oldProgress && selectedProgress!==live.progress;
      const changeWeight=live && selectedWeight!==oldWeight && selectedWeight!==live.weight;
      if(!changeName && !changeDue && !changeNote && !changeProgress && !changeWeight){dialog.close();focusRow(id);return;}
      // A replaced document can contain different values in fields we did not edit.
      if(changeName) live.name=newName;
      if(changeDue) live.due=newDue;
      if(changeNote){if(newNote) live.note=newNote; else delete live.note;}
      if(changeProgress){
        if(selectedProgress===2) PaletteBadges.fact(getDoc(),'hold');
        live.progress=selectedProgress;
      }
      if(changeWeight) live.weight=selectedWeight;
      live.updated=new Date().toISOString();
      finish(id);
    };
    const actions=element('div','','task-actions');
    const del=button('削除…',()=>{
      const live=activeTask(id);
      if(!live){dialog.close();return;}
      confirmEditorDelete('タスクを削除しますか？',live.t.name,()=>activeTask(id),()=>{
        const current=activeTask(id);
        if(!current){dialog.close();return;}
        PaletteTasks.remove(current.doc,current.t);finish(id);
      });
    });
    del.className='task-danger';
    actions.append(button('今日はしない',()=>{
      const live=activeTask(id);
      if(!live){dialog.close();return;}
      PaletteData.action(live.doc,id,'hide');PaletteBadges.fact(live.doc,'defer');finish(id);
    }), del, save);
    form.append(err,actions);
    box.append(form);name.focus();
  }
  const bindGrip=listReorder(list,()=>PaletteTasks.active(getDoc()),(id,pos)=>{
    if(PaletteTasks.move(getDoc(),id,pos)){PaletteBadges.fact(getDoc(),'move');commit();focusRow(id,'.task-grip');}
  });
  function shift(t,step) {
    const rows=PaletteTasks.active(getDoc()), i=rows.findIndex(x=>x.id===t.id);
    if(i>=0 && PaletteTasks.move(getDoc(),t.id,i+step)){PaletteBadges.fact(getDoc(),'move');commit();focusRow(t.id,'.task-grip');}
  }
  function decorate(row,t) {
    const control=(name,fn,cls)=>{
      const b=button('',fn);
      b.className='task-control '+cls;
      b.title=name;b.setAttribute('aria-label',t.name+'：'+name);return b;
    };
    const progress=control('進捗：'+statuses[t.progress],()=>choose(t,'progress'),'task-progress');
    progress.append(element('span','','status-dot status-'+t.progress));
    const weight=control('重さ：'+(weights[t.weight]||'未設定'),()=>choose(t,'weight'),'task-weight');
    weight.append(t.weight===null?'◇':weightIcon(t.weight));
    const grip=control('並び替え（上下キーでも移動）',()=>{
      const box=contents('並び替え'), rows=PaletteTasks.active(getDoc()), pos=rows.findIndex(x=>x.id===t.id), actions=element('div','','task-actions');
      for(const [label,delta] of [['上へ',-1],['下へ',1]]){
        const b=button(label,()=>{dialog.close();shift(t,delta);});
        b.disabled=pos<0 || !rows[pos+delta];actions.append(b);
      }
      box.append(element('p',t.name,'task-dialog-name'),actions);
    },'task-grip');
    grip.textContent='⠿';grip.draggable=true;
    grip.onkeydown=e=>{
      if(!['ArrowUp','ArrowDown'].includes(e.key)) return;
      e.preventDefault();shift(t,e.key==='ArrowUp'?-1:1);
    };
    bindGrip(grip,row,t.id);
    const label=row.querySelector('.name');label.title=t.name+'（編集）';label.onclick=()=>edit(t);
    row.prepend(grip);label.after(progress,weight);
  }
  function refreshHidden(items, states) {
    // Only touch the hidden-list view. An unrelated render must not rebuild
    // an in-progress editor (or disturb an unchanged list).
    const panel=$('#contents').querySelector('[data-task-hidden-list]');
    if(!dialog.open || !panel) return;
    const hidden=items.filter(t=>t.kind==='task'&&!t.deletedAt&&states.get(t.id)==='hidden');
    const rows=[...panel.children];
    if(panel.hasChildNodes() && rows.length===hidden.length && hidden.every((t,i)=>
      rows[i].dataset.itemId===t.id && rows[i].firstChild.textContent===t.name)) return;
    const focusedId=panel.contains(document.activeElement)
      ? document.activeElement.closest('.hidden-task')?.dataset.itemId : null;
    panel.replaceChildren();
    for(const t of hidden) {
      const row=element('p','','hidden-task');row.dataset.itemId=t.id;
      row.append(element('span',t.name),button('今日に戻す',()=>{
        if(PaletteTasks.returnTask(getDoc(),t.id)) commit();
      }));panel.append(row);
    }
    if(!hidden.length)panel.textContent='非表示のタスクはありません。';
    if(focusedId){
      const same=[...panel.children].find(row=>row.dataset.itemId===focusedId);
      (same?.querySelector('button')||panel.querySelector('button')||dialog.querySelector('button'))?.focus();
    }
  }
  function hidden(){
    const box=contents('今日はしない'), doc=getDoc(), {states}=PaletteData.replay(doc);
    const panel=element('div');panel.dataset.taskHiddenList='';box.append(panel);
    refreshHidden([...doc.items].sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id)),states);
  }
  return {decorate,hidden,refreshHidden};
}
