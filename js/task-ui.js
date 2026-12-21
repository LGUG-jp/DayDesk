// Personal task controls. Persist changes exclusively through the #5 controller.
function taskControls({getDoc, commit, button}) {
  const list = $('#tasks');
  const focusRow = (id, selector='.name') => {
    const row = [...list.children].find(r => r.dataset.itemId === id);
    (row?.querySelector(selector) || $('#add input')).focus();
  };
  const finish = (id, selector) => { dialog.close(); commit(); focusRow(id, selector); };
  function contents(title) {
    show(title, []);
    const box = $('#contents');
    box.replaceChildren();
    return box;
  }
  function choose(t, key) {
    const box = contents(key==='progress'?'進捗状況':'タスクの重さ');
    const labels=key==='progress'?statuses:[...weights,'未設定'];
    labels.forEach((label,i)=>{
      const value=i===4?null:i;
      const b=button(label,()=>{
        if(t[key]===value) { dialog.close(); return; }
        t[key]=value; t.updated=new Date().toISOString();
        finish(t.id,key==='progress'?'.task-progress':'.task-weight');
      });
      b.setAttribute('aria-pressed',String(t[key]===value));
      if(key==='weight' && value!==null) b.prepend(weightIcon(value));
      box.append(b);
    });
    box.querySelector('[aria-pressed=true]')?.focus();
  }
  function edit(t) {
    const box=contents('タスクの編集'), form=document.createElement('form');
    form.className='task-editor';
    const field=(caption,type,value)=>{
      const label=element('label',caption), input=document.createElement('input');
      input.type=type; input.value=value; label.append(input); form.append(label); return input;
    };
    const name=field('タスク名','text',t.name), due=field('締め切り（任意）','date',t.due||'');
    name.required=true;
    const save=element('button','保存'); form.append(save);
    form.onsubmit=e=>{
      e.preventDefault();
      if(!name.value.trim()){name.focus();return;}
      t.name=name.value.trim();t.due=due.value||null;t.updated=new Date().toISOString();finish(t.id);
    };
    const actions=element('div','','task-actions');
    actions.append(button('今日はしない',()=>{
      PaletteData.action(getDoc(),t.id,'hide');finish(t.id);
    }), button('削除…',()=>{
      const confirm=contents('タスクを削除しますか？');
      confirm.append(element('p',t.name),button('キャンセル',()=>edit(t)),button('削除する',()=>{
        PaletteTasks.remove(getDoc(),t);finish(t.id);
      }));
      confirm.querySelector('button').focus();
    }));
    box.append(form,actions);name.focus();
  }
  function shift(t,step) {
    const rows=PaletteTasks.active(getDoc()), i=rows.findIndex(x=>x.id===t.id);
    if(PaletteTasks.move(getDoc(),t.id,i+step)){commit();focusRow(t.id,'.task-grip');}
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
      const box=contents('並び替え'), rows=PaletteTasks.active(getDoc());
      for(const [label,delta] of [['上へ',-1],['下へ',1]]){
        const b=button(label,()=>{dialog.close();shift(t,delta);});
        b.disabled=!rows[rows.findIndex(x=>x.id===t.id)+delta];box.append(b);
      }
    },'task-grip');
    grip.textContent='⠿';grip.draggable=true;
    grip.onkeydown=e=>{
      if(!['ArrowUp','ArrowDown'].includes(e.key)) return;
      e.preventDefault();shift(t,e.key==='ArrowUp'?-1:1);
    };
    grip.ondragstart=e=>{
      dragged=t.id;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',t.id);
      e.dataTransfer.setDragImage(row,12,row.clientHeight/2);
    };
    const label=row.querySelector('.name');label.title=t.name+'（編集）';label.onclick=()=>edit(t);
    row.prepend(grip,progress);label.after(weight);
  }
  let dragged=null, frame=0, pointerY=null, before=null, marker=null;
  function clearGuide(){
    marker?.classList.remove('drop-before','drop-after');marker=null;before=null;
  }
  function stop(){
    cancelAnimationFrame(frame);frame=0;dragged=null;pointerY=null;clearGuide();
  }
  function guide(){
    clearGuide();
    const peers=[...list.children].filter(r=>r.dataset.itemId!==dragged);
    const target=peers.find(r=>{const b=r.getBoundingClientRect();return pointerY<b.top+b.height/2;});
    marker=target||peers.at(-1);before=target?.dataset.itemId||null;
    marker?.classList.add(target?'drop-before':'drop-after');
  }
  function scroll(){
    frame=0;
    if(!dragged || pointerY===null) return;
    const rect=list.getBoundingClientRect();
    if(pointerY<rect.top+35) list.scrollTop-=10;
    else if(pointerY>rect.bottom-35) list.scrollTop+=10;
    guide();frame=requestAnimationFrame(scroll);
  }
  list.addEventListener('dragover',e=>{
    if(!dragged)return;
    e.preventDefault();e.dataTransfer.dropEffect='move';pointerY=e.clientY;guide();
    if(!frame) frame=requestAnimationFrame(scroll);
  });
  list.addEventListener('dragleave',e=>{
    if(!list.contains(e.relatedTarget)){pointerY=null;clearGuide();}
  });
  list.addEventListener('drop',e=>{
    if(!dragged)return;
    e.preventDefault();pointerY=e.clientY;guide();
    const id=dragged, others=PaletteTasks.active(getDoc()).filter(t=>t.id!==id);
    const pos=before?others.findIndex(t=>t.id===before):others.length;
    stop();
    if(PaletteTasks.move(getDoc(),id,pos)){commit();focusRow(id,'.task-grip');}
  });
  document.addEventListener('dragend',stop);
  function hidden(){
    const box=contents('今日はしない'), doc=getDoc(), {states}=PaletteData.replay(doc);
    for(const t of [...doc.items].sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id))) {
      if(t.kind!=='task'||t.deletedAt||states.get(t.id)!=='hidden')continue;
      const p=element('p','','hidden-task');
      p.append(element('span',t.name),button('今日に戻す',()=>{
        PaletteData.action(doc,t.id,'return');commit();hidden();box.querySelector('button')?.focus();
      }));box.append(p);
    }
    if(!box.childElementCount)box.textContent='非表示のタスクはありません。';
  }
  return {decorate,hidden};
}
