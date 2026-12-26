// 既存の表示見本は揮発のまま隔離。保存対象は domain の値のみで、DOM を保存しない。
const readCommittedGrowth = (() => {
  'use strict';
  const D = PaletteData,
    S = PaletteStore,
    growth = PaletteGrowth.committed();
  const personal = () => modeSelect.value === 'personal';
  // Keep unacknowledged quote changes outside the document (including exports).
  // A normal store write publishes its candidate list and XP event together.
  let pendingQuote = null;
  // Only the acknowledged projection can be displayed or notify. Non-event facts
  // use immutable arrays so an unrelated settings write need not replay history.
  let badgeState={earned:{},metrics:{}}, badgeTail, badgeFacts, quietThrough=0;
  let savedNote='', pendingQuoteObservation=false, initialBadgeRender=true;
  const seedEvidence=(target,now=new Date())=>PaletteBadges.seedFacts(target,now,ICONS.events.map(icon=>icon.id));
  function adoptBadges(target) {
    const projected=PaletteBadges.project(target);
    badgeState={...projected,earned:target.badgeAwards||{}};
    badgeTail=target.events.at(-1);badgeFacts=target.badgeFacts;savedNote=target.note;
    badges.clear();
  }
  let doc = D.empty(),
    db,
    rev = null,
    ready = false,
    readable = false;
  let corrupt = false,
    revision = 0,
    saved = 0,
    savedBytes = 0,
    lastUserRevision = 0,
    writing = null,
    failure = '',
    candidate = null,
    storageOp = '',
    composingNote = false,
    noteTimer;
  // A hide request takes effect synchronously, even before IndexedDB commits. This
  // location-scoped marker contains no plan data; clear only our own generation.
  const maskKey='TaskPalette-pending-mask:'+S.scope();
  let maskToken, peerMaskEpoch=0;
  // Propagate only hiding. A tab that may be shared must never be revealed by
  // another tab. Do not save stale documents or adopt the other tab's token.
  window.addEventListener('storage', e=>{
    if(e.storageArea!==localStorage || e.key!==maskKey || !e.newValue) return;
    peerMaskEpoch++;
    doc.settings.privateMode=true;
    if(ready && personal()) countdowns.render();
  });
  function readMask() { try { return localStorage.getItem(maskKey); } catch { return null; } }
  function rememberMask() {
    maskToken=D.uid();
    try { localStorage.setItem(maskKey,maskToken); } catch { /* IndexedDB is the primary store. */ }
  }
  function finishMask() {
    try { if(maskToken && readMask()===maskToken) localStorage.removeItem(maskKey); }
    catch { /* A remaining marker safely keeps plans hidden. */ }
    maskToken=null;
  }
  const feedback = completionFeedback(PaletteCompletionUI.create($('.portrait'),$('output')),
    () => doc.settings.animations !== false, personal);
  // This is only a same-path *invalidation*. Re-read the actual generation
  // from IndexedDB, never accept document content from another tab's message.
  let channel, peerChange = false, peerReplacement = false, peerRead = false, draggingRow = false, published;
  // Rebuilding a list during a native drag detaches the drag source. Let the
  // gesture finish first; a local drop still uses the normal generation check.
  document.addEventListener('dragstart', e => {
    if (e.target.closest?.('#tasks .task-grip, #routines .task-grip')) draggingRow=true;
  });
  function endDrag() {
    if (draggingRow) { draggingRow=false; queueMicrotask(refreshPeer); }
  }
  document.addEventListener('drop',endDrag,true);
  document.addEventListener('dragend',endDrag,true);
  // Capture identity, not text or a global row index. Never refocus a
  // different item's checkbox if the originally focused item was completed.
  function restoreListFocus() {
    const active=document.activeElement, list=active?.closest('#tasks,#routines,#routine-waiting,#plans');
    if(!list) return null;
    const row=active.closest('.entry,.routine-wait-row');
    const key=r=>r?.dataset.itemId || r?.querySelector('[data-plan-id]')?.dataset.planId;
    const id=key(row);
    if(!id) return null;
    const selector='button,input';
    const index=[...row.querySelectorAll(selector)].indexOf(active);
    const fallback={tasks:'#add input',routines:'#new-routine','routine-waiting':'#waiting',plans:'#all'}[list.id];
    return () => {
      if(active.isConnected || document.activeElement!==document.body) return;
      const same=[...list.children].find(r=>key(r)===id);
      (same?.querySelectorAll(selector)[index] || $(fallback)).focus({preventScroll:true});
    };
  }
  try {
    channel = new BroadcastChannel('TaskPalette-completion:' + S.scope());
    channel.onmessage = e => { peerChange = true; peerReplacement ||= e.data==='restored'; refreshPeer(); };
  } catch { /* Reload still reads committed data if browser policy blocks the channel. */ }
  function canRefresh() {
    return ready && readable && !corrupt && !storageOp && !failure && !writing && !unsaved() &&
      !composingNote && !dialog.open && !PaletteWelcome.isOpen() && !draggingRow;
  }
  async function refreshPeer() {
    if (!peerChange || peerRead || !canRefresh()) return;
    const previous=rev, version=revision;
    let retryOnNextWake=false;
    const incomingReplacement=peerReplacement;
    peerRead=true; peerChange=false; peerReplacement=false;
    try {
      if (S.closed(db)) db = await S.open();
      const record = await S.read(db);
      if (!record || record.revision===rev) return;
      if (!canRefresh() || previous!==rev || version!==revision) { peerChange=true; peerReplacement ||= incomingReplacement; return; }
      const next=D.parse(record.json, { maxBytes: Infinity, maxImportBytes: Infinity });
      next.settings.privateMode ||= doc.settings.privateMode || !!readMask();
      // A restored/replaced history must not inherit an in-flight celebration
      // earned by the old dataset. Ordinary append-only peer edits may keep
      // our pending local notice; they never enqueue another one.
      const replacesHistory = incomingReplacement || next.events.length < doc.events.length ||
        doc.events.some((event,i)=>event.id !== next.events[i]?.id);
      if(replacesHistory) { levelNotices.clear(); shownHints.clear(); viewedHints.clear(); retryShownHints=false; quoteView.reset(); }
      doc=next; rev=record.revision;savedBytes=D.byteLength(record.json);adoptBadges(doc);
      if(seedEvidence(doc) || !doc.badgeAwards){quietThrough=revision+1;mark(false,true);}
      if(doc.settings.showGrowth === false) levelNotices.clear();
      else if(doc.settings.showGrowthHints === false) levelNotices.clearHints();
      growth.accept(record.json, publishedTail = next.events.at(-1), true);
      publishedVisible = next.settings.showGrowth !== false;
      publishedGrowthPrefs = growthPrefs(next.settings);
      rememberEvidence();
      feedback.load(doc); published=feedback.checkpoint(); updateDay();
      // A tip-only CAS conflict can be safely merged into the newly read
      // document. Retry once; actual business edits still use the normal error.
      if(!replacesHistory && retryShownHints) {
        retryShownHints=false;
        if(mergeShownHints()) markHintMetadata();
      }
      if(personal()) renderPreservingListFocus();
      syncLevels();
    } catch {
      // Retain the notification, not the unverified document. Retry on the
      // next focus/timer/change; an unavailable store must not spin microtasks.
      peerChange=true;
      peerReplacement ||= incomingReplacement;
      retryOnNextWake=true;
    } finally {
      peerRead=false;
      if(!retryOnNextWake && peerChange && canRefresh()) queueMicrotask(refreshPeer);
    }
  }
  function publish(state, growthChanged = false, replaced = false) {
    if(state===published && !growthChanged) return;
    published=state;
    try { channel?.postMessage(replaced?'restored':'changed'); } catch { /* Notifications are optional; IndexedDB has committed. */ }
  }
  dialog.addEventListener('close', refreshPeer);
  const journal = growthControls(growth.read, () => doc.settings.animations !== false);
  const badges=badgeControls({read:()=>badgeState,enabled:()=>personal() && ready && readable && !corrupt,
    motion:()=>doc.settings.animations!==false,blocked:()=>!!storageOp||!!failure||PaletteWelcome.isOpen()});
  const quoteView = quoteControls({
    read: () => doc, personal, ready: () => ready,
    onDisplay: observed => {
      if(observed!==doc || failure || !readable || pendingQuoteObservation || (doc.badgeFacts||[]).some(f=>f.kind==='quoteShown'))return;
      const passive=initialBadgeRender || !!storageOp || peerRead;
      pendingQuoteObservation=true;
      queueMicrotask(()=>{
        pendingQuoteObservation=false;
        if(doc===observed && personal() && PaletteBadges.fact(doc,'quoteShown')){
          if(passive || !doc.badgeAwards) quietThrough=revision+1;
          mark(false,true);
        }
      });
    },
    add: text => editQuote(draft => D.quoteAdd(draft,text)),
    remove: id => editQuote(draft => D.quoteDelete(draft,id)),
    back: () => { $('#guide').click(); $('#quote-settings')?.focus(); },
  });
  tick.quoteSync=quoteView.sync;
  async function editQuote(apply) {
    if(!ready || !personal() || !readable || failure || pendingQuote || storageOp || composingNote) return false;
    const draft={...doc,events:doc.events.slice()};
    if(!apply(draft)) return false;
    const edit={quotes:draft.quotes,event:draft.events.at(-1),index:doc.events.length,committed:false};
    pendingQuote=edit;
    try { mark(); await flush(); return edit.committed; }
    finally { if(pendingQuote===edit) pendingQuote=null; }
  }
  let publishedTail, publishedVisible = true, publishedGrowthPrefs = '';
  const growthPrefs = settings => JSON.stringify([
    settings.showGrowthHints, settings.animations,
    settings.introducedGrowthHints,
  ]);
  const levelNotices = levelNoticeControls({
    enabled: () => personal() && ready && doc.settings.showGrowth !== false,
    motion: () => doc.settings.animations !== false,
    blocking: () => !!storageOp || !!failure || dialog.open || PaletteWelcome.isOpen(),
    resolveHint: effect => effect.to<=15 ? PaletteLevel.nextHint({...doc,settings:{...doc.settings,
      usedGrowthHints:[...new Set([...(doc.settings.usedGrowthHints||[]), ...viewedHints])],
      introducedGrowthHints:[...new Set([...(doc.settings.introducedGrowthHints||[]), ...shownHints])]}}) : null,
    onShown: id => {
      shownHints.add(id);retriedShownHints=false;
      if(mergeShownHints()) markHintMetadata();
    },
  });
  // Opening a panel/exporting is read-only. Record the fact in this session,
  // then include the IDs in the next normal save without advancing the store
  // generation simply because someone inspected the data.
  const viewedHints = new Set(), shownHints = new Set();
  let metadataOnlyRevision = -1, retryShownHints=false, retriedShownHints=false;
  function mergeShownHints() {
    const before=doc.settings.introducedGrowthHints || [];
    const next=[...new Set([...before,...shownHints])];
    if(next.length===before.length) return false;
    doc.settings.introducedGrowthHints=next;
    return true;
  }
  function markHintMetadata() {
    if(revision===saved) metadataOnlyRevision=revision+1;
    mark(false,true);
  }
  function usedHint(id) { return PaletteLevel.rememberUsed(doc, id); }
  function rememberEvidence() { for(const id of PaletteLevel.used(doc)) viewedHints.add(id); }
  const syncLevels = () => levelNotices.sync();
  dialog.addEventListener('close', syncLevels);
  const syncJournal = (local = false) => journal.sync(personal() && ready && doc.settings.showGrowth !== false, local);
  const notice = $('#storage');
  const note = $('.note textarea');
  // textarea exposes LF even when a restored JSON note contains CRLF or bare CR.
  const textareaValue = (text) => text.replace(/\r\n?/g, '\n');
  const unsaved = () => revision !== saved ||
    (composingNote && textareaValue(doc.note) !== note.value);
  // Native Escape handling varies by browser. Even if the dialog is closed,
  // background controls must remain inert until the single storage operation ends.
  const closeButton = dialog.querySelector('form[method="dialog"] button');
  function lockStorage(op) {
    storageOp = op;
    $('main').inert = $('header').inert = closeButton.disabled = !!op;
    if (op) dialog.setAttribute('closedby', 'none');
    else dialog.removeAttribute('closedby');
    if (!dialog.open) dialog.showModal();
    status();
    syncLevels();
  }
  function dismissDialog(e) {
    if (storageOp) { e.preventDefault(); return; }
    // Use the same draft-preserving command as the visible Cancel button.
    const cancel = $('#contents').querySelector('[data-editor-delete-cancel]');
    if (cancel) { e.preventDefault(); cancel.click(); }
  }
  dialog.addEventListener('cancel', dismissDialog);
  dialog.addEventListener('keydown', e => {
    // Handle Escape before the native cancel event, which can be
    // non-cancelable on some Chromium close-watcher paths.
    if (e.key === 'Escape') dismissDialog(e);
  });
  dialog.addEventListener('submit', e => { if (storageOp) e.preventDefault(); });
  dialog.addEventListener('close', () => {
    if (storageOp && !dialog.open) dialog.showModal();
  });
  function status() {
    const busyText = storageOp === 'restore' ? '復元中…' : '保存を再試行中…';
    notice.textContent = !ready
      ? '読込中'
      : storageOp
        ? busyText
        : failure
          ? '未保存・対処'
          : unsaved()
            ? '保存中…'
            : 'セーブ・ロード';
    const capacityWarning = savedBytes >= D.capacityWarningBytes;
    const guidance = '保存容量上限が近づいています。セーブ・ロードで使用量と対処を確認してください。';
    notice.toggleAttribute('data-capacity-warning', capacityWarning);
    if (capacityWarning) notice.setAttribute('aria-description', guidance);
    else notice.removeAttribute('aria-description');
    notice.title = failure || (capacityWarning ? guidance : '端末内保存・JSONバックアップ');
    if ($('#store-status'))
      $('#store-status').textContent =
        storageOp ? busyText : failure || (unsaved() ? '保存中…' : '端末内に保存済み');
    const retry = $('#store-retry');
    if (retry) {
      retry.hidden = (!failure && storageOp !== 'retry') || corrupt;
      retry.disabled = !!storageOp;
    }
  }
  const mark = (debounce = false, passive = false) => {
    // Only a passive-only batch can consume the reserve. A pending user edit
    // must not acquire that allowance merely because the date also changes.
    revision++;
    if (!passive) lastUserRevision = revision;
    clearTimeout(noteTimer);
    if (debounce) {
      status();
      if (!composingNote) noteTimer = setTimeout(flush, 250);
    } else flush();
  };
  function flush() {
    clearTimeout(noteTimer);
    noteTimer = undefined;
    if (writing) return writing;
    if (!readable || !db || failure || composingNote || saved === revision) {
      status();
      return Promise.resolve();
    }
    status();
    writing = (async () => {
      while (saved !== revision && !failure && !composingNote) {
        const n = revision, nextFeedback = feedback.checkpoint();
        try {
          // A panel visit is read-only; the next normal save commits its IDs.
          mergeShownHints();
          if(viewedHints.size) doc.settings.usedGrowthHints=[...new Set([...(doc.settings.usedGrowthHints||[]),...viewedHints])];
          const edit=pendingQuote;
          // Another save can already be in flight when the user clicks. Insert
          // the event at its original position even if later actions were queued.
          const snapshot={...doc,...(edit?{quotes:edit.quotes,events:doc.events.slice()}:{})};
          if(edit) snapshot.events.splice(edit.index,0,edit.event);
          const tail=snapshot.events.at(-1), visible=snapshot.settings.showGrowth !== false;
          const newEvents = tail !== publishedTail ? snapshot.events.slice(publishedTail ? snapshot.events.indexOf(publishedTail) + 1 : 0) : [];
          const eligible = ready && personal() && !storageOp && visible && PaletteLevel.isLocalAward(newEvents);
          const projected = eligible ? PaletteGrowth.project(snapshot) : null;
          const effect = eligible ? PaletteLevel.plan(growth.read(), projected, snapshot) : null;
          const previousFacts=doc.badgeFacts;
          const noteChanged=snapshot.note!==savedNote;
          if(noteChanged && snapshot.note.trim()) PaletteBadges.fact(snapshot,'memo');
          const changed=tail!==badgeTail || snapshot.badgeFacts!==badgeFacts || !snapshot.badgeAwards;
          const nextBadges=changed ? PaletteBadges.project(snapshot) : badgeState;
          const fresh=changed ? Object.keys(nextBadges.earned).filter(id=>!badgeState.earned[id]) : [];
          const announce=personal() && ready && !storageOp && n>quietThrough;
          snapshot.badgeAwards=nextBadges.earned;
          const json = JSON.stringify(snapshot), bytes = D.byteLength(json), prefs = growthPrefs(doc.settings);
          if (!D.canSaveBytes(bytes, savedBytes, lastUserRevision <= saved))
            throw Error('保存データの上限を超えました。今回の変更は未保存です。まずJSONを退避し、不要なメモなどを整理できる場合は整理して再試行してください。履歴だけで上限に達した場合、現在の版では履歴を削除せず継続保存することはできません。');
          const acknowledgedTips=doc.settings.introducedGrowthHints || [];
          rev = await S.write(db, rev, json);
          savedBytes = bytes;
          if(noteChanged && snapshot.badgeFacts!==previousFacts) {
            if(doc.badgeFacts===previousFacts) doc.badgeFacts=snapshot.badgeFacts;
            else {
              const f=snapshot.badgeFacts.findLast(f=>f.kind==='memo');
              if(f)PaletteBadges.fact(doc,'memo',new Date(f.day+'T12:00:00'));
            }
          }
          savedNote=snapshot.note;badgeTail=tail;badgeFacts=snapshot.badgeFacts;
          badgeState=nextBadges;doc.badgeAwards=nextBadges.earned;
          if(edit) {
            doc.events.splice(edit.index,0,edit.event);
            doc.quotes=edit.quotes;edit.committed=true;pendingQuote=null;
          }
          growth.accept(json, tail, false, projected);
          saved = n;
          // Only forget acknowledged IDs represented in this exact snapshot.
          if(shownHints.size) for(const id of acknowledgedTips) shownHints.delete(id);
          feedback.settled(nextFeedback);
          publish(nextFeedback, changed || tail !== publishedTail || visible !== publishedVisible || prefs !== publishedGrowthPrefs);
          publishedTail = tail;
          publishedVisible = visible;
          publishedGrowthPrefs = prefs;
          syncJournal(true);
          if(effect && doc.settings.showGrowth !== false && personal()) {
            if(doc.settings.showGrowthHints === false) effect.hint = null;
            try { levelNotices.enqueue(effect); } catch { levelNotices.clear(); }
          }
          if(changed) badges.refresh();
          if(announce) badges.notify(fresh);
          if(n===revision) finishMask();
        } catch (e) {
          if(n===metadataOnlyRevision && n===revision && !composingNote && !storageOp) {
            // No business data changed in this write. Preserve the shown ID
            // in memory and quietly reconcile a newer peer generation instead
            // of telling the user to abandon an unrelated unsaved document.
            saved=n;
            const conflict=e.message?.includes('別タブで更新されました');
            if(conflict) {
              retryShownHints=!retriedShownHints;
              retriedShownHints=true;peerChange=true;
            }
            continue;
          }
          feedback.clear();
          levelNotices.clear();
          failure =
            '保存できません。入力はこの画面に残っています。JSONで退避できます。 ' +
            (e.name === 'QuotaExceededError'
              ? '容量が不足しています。'
              : e.message);
        }
      }
    })().finally(() => {
      writing = null;
      status();
      syncLevels();
      if (!failure && !composingNote && saved !== revision && !noteTimer) flush();
      else refreshPeer();
    });
    return writing;
  }
  function button(text, fn) {
    const b = element('button', text);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }
  // Keep the actual editor nodes/closures while the delete confirmation is
  // displayed. Cancelling deletion must not discard a draft or commit it.
  function confirmEditorDelete(question, savedName, isLive, remove, onResume) {
    const box = $('#contents'), editorTitle = $('#title').textContent;
    const editorNodes = [...box.childNodes];
    const previousFocus = box.contains(document.activeElement) ? document.activeElement : null;
    const scrollTop = dialog.scrollTop;
    show(question, []);
    const actions = element('div', '', 'task-actions');
    const cancel = button('キャンセル', () => {
      if (!dialog.open || !actions.isConnected) return;
      if (!isLive()) { dialog.close(); return; }
      show(editorTitle, []);
      box.replaceChildren(...editorNodes);
      onResume?.();
      dialog.scrollTop = scrollTop;
      (previousFocus?.isConnected ? previousFocus : box.querySelector('input'))?.focus({preventScroll:true});
    });
    const del = button('削除する', () => {
      if (dialog.open && actions.isConnected) remove();
    });
    del.className = 'task-danger';
    cancel.dataset.editorDeleteCancel = '';
    actions.append(cancel, del);
    box.replaceChildren(element('p', savedName), actions);
    cancel.focus();
  }
  function download(json, suffix = '') {
    const a = document.createElement('a'),
      url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.href = url;
    a.download = 'TaskPalette-' + D.day(new Date()) + suffix + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function manage(result = '') {
    if (storageOp) return;
    candidate = null;
    show('セーブ・ロード', []);
    const box = $('#contents');
    box.replaceChildren();
    const msg = element('p', '');
    msg.id = 'store-status';
    msg.setAttribute('role', 'status');
    box.append(msg);
    status();
    box.append(
      element(
        'p',
        '自分のデータが対象です。見本は保存しません。フォルダやブラウザを変える前に「セーブデータ(JSON)」を保存してください。',
      ),
    );
    const backupWarning = element('p', '');
    backupWarning.setAttribute('role', 'status');
    let shownCapacity;
    function refreshBackupWarning() {
      const bytes = D.byteLength(JSON.stringify(doc)), capacity = D.backupCapacity(bytes);
      const mib = value => (value / (1024 * 1024)).toFixed(2) + ' MiB';
      const usage = '画面内データ：' + mib(bytes) + ' / ' + mib(D.maxBytes) +
        '（通常編集で増やせる残量：' + mib(Math.max(0, D.maxSaveBytes - bytes)) + '）';
      const guidance = 'JSONを安全な場所に退避し、整理できる不要なメモなどがあれば減らしてください。履歴は自動削除しません。履歴だけで上限に達した場合は、この版では履歴を保持したまま新規保存を続けられません。';
      backupWarning.textContent = capacity === 'recovery'
        ? 'このJSONは通常のロードの容量上限を超えます。退避専用です。\n' + usage + '\n' + guidance
        : capacity === 'near'
          ? '容量上限が近づいています。内容の追加や、別の日・環境での復元時の自動更新が上限を超える場合があります。\n' + usage + '\n' + guidance
          : capacity === 'approaching'
            ? '容量上限の80%以上を使用しています。早めに容量とバックアップを確認してください。\n' + usage + '\n' + guidance
            : '';
      backupWarning.hidden = capacity === 'normal';
      backupButton.textContent = capacity === 'recovery'
        ? '退避専用JSONを保存（通常ロード不可）' : 'セーブデータ(JSON)を保存';
      shownCapacity = capacity;
      return capacity;
    }
    const backupButton = button('セーブデータ(JSON)を保存', () => {
      const previousCapacity = shownCapacity;
      const capacity = refreshBackupWarning();
      // If passive updates changed the capacity since the dialog opened,
      // show the newly applicable warning before the download is initiated.
      if (capacity !== 'normal' && capacity !== previousCapacity) return;
      viewedHints.add('backup');
      // Preserve emergency export when IndexedDB is unavailable. A successful
      // export and its permanent achievement travel in the same backup.
      const copy={...doc};
      if(ready && readable && !failure && !corrupt && PaletteBadges.fact(copy,'backup')){
        copy.settings={...doc.settings,usedGrowthHints:[...new Set([...(doc.settings.usedGrowthHints||[]),...viewedHints])]};
        copy.badgeAwards=PaletteBadges.project(copy).earned;
        if(D.byteLength(JSON.stringify(copy))<=D.maxSaveBytes){
          download(D.exportJSON(copy));
          doc.badgeFacts=copy.badgeFacts;mark();
          return;
        }
      }
      download(D.exportJSON(doc));
    });
    box.append(backupWarning, backupButton);
    refreshBackupWarning();
    if (corrupt)
      box.append(
        button('元の保存内容をそのまま退避', async () => {
          try {
            const row = await S.read(db);
            if (row?.revision !== rev) throw Error();
            download(row.json, '-original');
          } catch {
            msg.textContent = '元データを読み取れませんでした。';
          }
        }),
        element(
          'p',
          '端末内データを読み込めませんでした。元の保存内容は維持しています。書き出されるのは画面内のデータです。正常なバックアップを選び、確認して置き換えられます。',
        ),
      );
    const retry = button('保存を再試行', async () => {
      if (storageOp || !failure || corrupt) return;
      lockStorage('retry');
      commit.disabled = input.disabled = true;
      candidate = null;
      ++seq;
      input.value = preview.textContent = '';
      try {
        if (!readable || S.closed(db)) db = await S.open();
        if (!readable) {
          if (await S.read(db))
            throw Error('既存データがあります。JSON退避後に再読込してください。');
          readable = true;
        }
        failure = '';
        // A recovered first open needs the same daily initialization as init(),
        // even if the user made no changes while the store was unavailable.
        const refresh = updateDay();
        await flush();
        if (refresh && personal()) render();
      } catch (e) {
        failure = e.message;
      } finally {
        input.disabled = false;
        lockStorage('');
        if (dialog.open && (!dialog.contains(document.activeElement) || document.activeElement === dialog))
          (retry.hidden ? closeButton : retry).focus();
        rollover();
      }
    });
    retry.id = 'store-retry';
    box.append(retry);
    status(); // a background write may fail after this dialog has already opened
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.setAttribute('aria-label', 'ロードするデータ(JSON)を選択');
    const preview = element('p', typeof result === 'string' ? result : '');
    preview.setAttribute('role', 'status');
    const commit = button('全件を置き換える', async () => {
      if (!candidate || storageOp || input.disabled) return;
      lockStorage('restore');
      let completed = false;
      const target = candidate;
      candidate = null;
      commit.disabled = input.disabled = true;
      try {
        if ((readable || corrupt) && S.closed(db)) db = await S.open();
        await flush();
        if ((!readable || failure) && !corrupt)
          throw Error(
            '既存データを安全に確認できません。JSON退避後に再読込してください。',
          );
        // Restoring data is not the user's explicit "show plans" action.
        const wasMasked=doc.settings.privateMode, beforeWrite=peerMaskEpoch;
        target.settings.privateMode ||= wasMasked;
        const now = new Date();
        D.visit(target, now);
        PaletteTasks.resume(target, now);
        PaletteRoutines.sync(target, now);
        seedEvidence(target,now);target.badgeAwards=PaletteBadges.project(target).earned;
        // Reserve is inside maxBytes. A normalized replacement must itself fit
        // the hard limit; a later restore can also incur additional passive growth.
        const json = JSON.stringify(target), bytes = D.byteLength(json);
        if (bytes > D.maxBytes)
          throw Error('保存データの上限を超えています。');
        rev = await S.write(db, rev, json);
        savedBytes = bytes;
        growth.accept(json, publishedTail = target.events.at(-1), true);
        publishedVisible = target.settings.showGrowth !== false;
        publishedGrowthPrefs = growthPrefs(target.settings);
        doc = target;adoptBadges(doc);
        viewedHints.clear();
        shownHints.clear();retryShownHints=false;
        rememberEvidence();
        levelNotices.clear();
        quoteView.reset();
        feedback.load(doc); publish(feedback.checkpoint(), true, true);
        const hiddenDuringWrite=!doc.settings.privateMode && beforeWrite!==peerMaskEpoch;
        if(hiddenDuringWrite) doc.settings.privateMode=true;
        if(doc.settings.privateMode && !wasMasked && !hiddenDuringWrite) rememberMask();
        finishMask();
        readable = true;
        corrupt = false;
        failure = '';
        saved = ++revision;
        if(hiddenDuringWrite) mark(false,true); // persist a concurrent hide without exposing a frame
        if (personal()) render();
        completed = true;
      } catch (e) {
        preview.textContent = '復元しませんでした。 ' + e.message;
      } finally {
        input.disabled = false;
        input.value = '';
        lockStorage('');
        if (completed) manage('復元しました。');
        rollover();
      }
    });
    let seq = 0;
    input.onchange = async () => {
      const token = ++seq;
      candidate = null;
      commit.disabled = true;
      try {
        const file = input.files[0];
        if (!file) {
          preview.textContent = '';
          return;
        }
        if (file.size > D.maxImportBytes) {
          preview.textContent = '復元しませんでした。ファイルサイズが大きすぎます。';
          return;
        }
        const result = D.parse(await file.text());
        if (token !== seq || !input.isConnected || input.disabled) return;
        candidate = result;
        const n = (k) => result.items.filter((x) => x.kind === k).length;
        preview.textContent =
          '現在の全データ（メモ・履歴・設定を含む）を置換します。タスク ' +
          n('task') +
          '、ルーチン ' +
          n('routine') +
          '、予定 ' +
          n('countdown') +
          '、メモ ' +
          result.note.length +
          '文字、履歴 ' +
          result.events.length +
          '件。閉じると取り消します。' +
          (doc.settings.privateMode && !result.settings.privateMode
            ? '現在の目隠しを維持します。再表示はカードの目のボタンで行えます。' : '');
        commit.disabled = false;
      } catch (e) {
        if (token === seq && input.isConnected && !input.disabled)
          preview.textContent =
            e?.message && (e.message.includes('サイズ') || e.message.includes('上限'))
              ? '復元しませんでした。' + e.message
              : '復元しませんでした。JSONの形式・版・参照を確認してください。';
      }
    };
    commit.disabled = true;
    box.append(element('p', 'ロードするデータ(JSON)を選択'), input, preview, commit);
  }
  // モード切替はデータの置換とは別操作。表示見本での編集は既存どおり揮発。
  function route(el, prop, fn) {
    const mock = el[prop];
    el[prop] = (e) => (personal() ? fn(e) : mock?.call(el, e));
  }
  const order = (a, b) => a.order - b.order || a.id.localeCompare(b.id);
  const tasks = taskControls({getDoc: () => doc, commit: () => { feedback.clearListAccents();rememberEvidence();mark();render(); }, button, confirmEditorDelete});
  const countdowns=countdownControls({getDoc:()=>doc,commit:()=>{rememberEvidence();mark();render();},button});
  const history=historyControls({getDoc:()=>doc,commit:()=>{rememberEvidence();feedback.undo(doc);PaletteRoutines.sync(doc);mark();render();},button});
  const activity=activityControls({getDoc:()=>doc,button,back:()=>{ $('#guide').click();$('#activity-open')?.focus(); }});
  let routineWakeAt=Infinity, wakeTimer;
  const routines=routineControls({getDoc:()=>doc,commit:(row)=>{
    if(row) feedback.complete(doc,doc.events.at(-1),row);
    else feedback.clearListAccents();
    if(failure) feedback.clear();
    rememberEvidence();PaletteRoutines.sync(doc);mark();render();
  },button,confirmEditorDelete});
  function scheduleWake() {
    clearTimeout(wakeTimer);
    if (!personal() || !Number.isFinite(routineWakeAt)) return;
    const delay = Math.min(2147483647, Math.max(1, routineWakeAt - Date.now()));
    wakeTimer = setTimeout(() => {
      if (Date.now() < routineWakeAt) {
        scheduleWake();
        return;
      }
      rollover();
    }, delay);
  }
  function render(validatedReplay) {
    if (!personal()) return;
    quoteView.sync();badges.refresh();
    const now=new Date(), replay=validatedReplay || D.replay(doc), {states}=replay,
      items=[...doc.items].sort(order), todayRows=PaletteHistory.project(doc,D.day(now),now,replay);
    hiddenItems = items
      .filter((t) => t.kind === 'task' && !t.deletedAt && states.get(t.id) === 'hidden')
      .map((t) => t.name);
    weightTheme = Number(doc.settings.theme === 'piyochiku');
    privateMode = doc.settings.privateMode;
    $('#tasks').replaceChildren();
    const midnight=new Date(); midnight.setHours(24,0,0,0);
    routineWakeAt=Math.min(midnight.getTime(),routines.render());
    scheduleWake();
    for (const t of items.filter(
      (t) => t.kind === 'task' && !t.deletedAt && states.get(t.id) === 'active',
    )) {
      const list = $('#tasks');
      appendRow(
        list,
        t.name,
        PaletteTasks.deadline(t.due, D.day(new Date())),
      );
      const row = list.lastElementChild;
      row.dataset.itemId = t.id;
      tasks.decorate(row,t);
      row.querySelector('input').onchange = () => {
        const nextId = (row.nextElementSibling || row.previousElementSibling)?.dataset.itemId;
        const now = new Date();
        const validatedReplay = D.action(
          doc,
          t.id,
          'complete',
          now,
          null,
        );
        feedback.complete(doc,doc.events.at(-1),row,validatedReplay);
        if(failure) feedback.clear();
        mark();
        // No event mutation occurs between these synchronous operations.
        render(validatedReplay);
        const next = [...list.children].find((entry) => entry.dataset.itemId === nextId);
        (next?.querySelector('input') || $('#add input')).focus();
      };
    }
    feedback.syncLayout();
    $('#hidden-list').textContent =
      '▸ 非表示リスト ' + hiddenItems.length + '件';
    tasks.refreshHidden(items,states);
    const noteText = textareaValue(doc.note);
    if (!composingNote && note.value !== noteText) note.value = noteText;
    syncJournal();
    counts(todayRows.length);
    history.refresh(replay,todayRows,now);
    activity.refresh(replay,now);
    countdowns.render();
  }
  modeSelect.onchange = () => {
    const keepSettings = dialog.open && dialog.contains(modeSelect);
    syncModeControls();
    feedback.clear();
    levelNotices.clear();badges.clear();badges.refresh();
    if (personal()) render();
    else {
      if (composingNote) {
        composingNote = false;
        commitNote();
      }
      flush();
      privateMode = false;
      weightTheme = 0;
      syncJournal();
      routines.reset();clearTimeout(wakeTimer);
      countdowns.leave();
      reset();
      quoteView.sync();
    }
    if (keepSettings) {
      $('#guide').onclick();
      modeSelect.focus();
    }
  };
  route($('#hidden-list'), 'onclick', tasks.hidden);
  // Do not interpret the Enter accepting an IME candidate as an implicit submit.
  const quickInput = $('#add input');
  let composing = false, imeEnter = false, imeTimer;
  function guardEnter() {
    imeEnter = true; clearTimeout(imeTimer); imeTimer = setTimeout(()=>{imeEnter=false;},0);
  }
  quickInput.addEventListener('compositionstart',()=>{composing=true;});
  quickInput.addEventListener('compositionend',()=>{composing=false;guardEnter();});
  quickInput.addEventListener('keydown',e=>{
    if(e.key==='Enter' && (composing || e.isComposing || e.keyCode===229)) guardEnter();
  });
  route($('#add'), 'onsubmit', (e) => {
    e.preventDefault();
    const input = $('#add input');
    if (composing || imeEnter || !input.value.trim()) return;
    const added = D.create(doc, 'task', input.value.trim());
    input.value = '';
    mark();
    render();
    const list = $('#tasks');
    if (doc.settings.animations !== false)
      [...list.children].find((entry) => entry.dataset.itemId === added.id)?.classList.add('task-added');
    // Appending at the end should expose the new row even in a full card.
    // Scroll the task list only and keep focus ready for the next entry.
    list.scrollTop = list.scrollHeight;
    input.focus({preventScroll:true});
  });
  route($('#new-routine'),'onclick',()=>routines.edit());
  route($('#waiting'),'onclick',()=>{
    // Toggling waiting routines rebuilds the active list and changes its viewport.
    feedback.clearListAccents($('#routines'));
    routines.toggle();
  });
  function commitNote() {
    if (textareaValue(doc.note) !== note.value) {
      doc.note = note.value;
      if(doc.note.trim()) viewedHints.add('memo');
      mark(true);
    }
  }
  function noteChanged() {
    if (!personal()) return;
    // Keep provisional IME text in the textarea only. Cancelling a conversion
    // must not rewrite an unchanged note or invalidate another tab's revision.
    if (composingNote) status();
    else commitNote();
  }
  note.oninput = noteChanged;
  note.addEventListener('compositionstart', () => { if (personal()) composingNote = true; });
  note.addEventListener('compositionend', () => {
    if (!composingNote) return;
    composingNote = false;
    noteChanged();
    flush();
  });
  note.onblur = () => {
    if (!personal()) return;
    composingNote = false;
    noteChanged();
    flush();
  };
  $('#new-countdown').onclick=()=>{if(personal()) countdowns.edit();};
  route($('#all'),'onclick',countdowns.list);
  route($('#privacy'), 'onclick', () => {
    usedHint('privacy');
    doc.settings.privateMode = !doc.settings.privateMode;
    if(doc.settings.privateMode) rememberMask();
    else finishMask();
    mark();
    render();
  });
  route($('#guide'), 'onclick', () => {
    show('表示設定', []);
    viewedHints.add('settings');
    const s = document.createElement('select');
    s.setAttribute('aria-label', '重さのテーマ');
    for (const n of ['スタンダード', 'ぴよちく'])
      s.append(element('option', n));
    s.selectedIndex = weightTheme;
    s.onchange = () => {
      doc.settings.theme = s.selectedIndex ? 'piyochiku' : 'standard';
      mark();
      render();
    };
    const makeToggle = (labelText, checked, onchange) => {
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'settings-toggle';
      input.checked = checked;
      input.setAttribute('aria-label', labelText);
      input.onchange = onchange;
      return input;
    };
    const motion = makeToggle('達成演出を表示する', doc.settings.animations !== false, () => {
      doc.settings.animations = motion.checked;
      feedback.clear();
      syncLevels();
      mark();
    });
    let hintRow, hintDesc;
    const syncHintRow = () => {
      const dim = !toggle.checked;
      hintRow?.classList.toggle('is-dim', dim);
      if (hintDesc)
        hintDesc.textContent = dim
          ? '成長記録・レベルがオンのときに表示'
          : '使い方のヒントをレベルアップ時に表示';
    };
    const toggle = makeToggle('成長記録・レベルを表示する', doc.settings.showGrowth !== false, () => {
      doc.settings.showGrowth = toggle.checked;
      syncHintRow();
      syncJournal();
      syncLevels();
      mark();
    });
    const hintToggle = makeToggle(
      'レベルアップ時のワンポイント案内を表示する',
      doc.settings.showGrowthHints !== false,
      () => {
        doc.settings.showGrowthHints = hintToggle.checked;
        if (!hintToggle.checked) levelNotices.clearHints();
        mark();
      },
    );
    hintRow = settingsRow(
      'レベルアップ時のワンポイント案内を表示する',
      '使い方のヒントをレベルアップ時に表示',
      hintToggle,
      { sub: true, descId: 'settings-hints-desc' },
    );
    hintDesc = hintRow.querySelector('.settings-row-desc');
    syncHintRow();
    const quoteButton = settingsLinkRow(
      'quote-settings',
      '今日の一言を編集',
      'ヘッダーに日替わり表示する一言を追加・削除',
      quoteView.open,
    );
    const activityButton = settingsLinkRow(
      'activity-open',
      '活動記録',
      '年間カレンダーで完了数と利用日を振り返る',
      activity.open,
    );
    const h = PaletteHolidays.calendar;
    const info = element(
      'p',
      h
        ? '祝日：内閣府「国民の祝日について」公式CSV（公共データ利用規約第1.0版）を日付・名称に変換。' +
            h.first + '～' + h.last + '年、' + h.count + '件。取得 ' + h.retrieved + '、変換 ' + h.converted + '。'
        : '祝日データが未確認です。祝日調整時は元の指定日で暫定表示します。',
      'settings-footer',
    );
    const panel = element('div', '', 'settings-panel');
    panel.append(
      settingsSection('見た目と演出', [
        settingsRow('重さのテーマ', '重さの値は変えず、アイコンの絵柄だけ切り替え', s, { descId: 'settings-theme-desc' }),
        settingsRow('達成演出を表示する', 'タスク完了時のぴよちくアニメーション', motion, { descId: 'settings-motion-desc' }),
        settingsRow('成長記録・レベルを表示する', '経験値バーと成長記録ボタンを表示', toggle, { descId: 'settings-growth-desc' }),
        hintRow,
      ]),
      settingsSection('記録・ツール・表示データ', [quoteButton, activityButton, modeRow()]),
      info,
    );
    $('#contents').replaceChildren(panel);
  });
  route($('#history'), 'onclick', () => {viewedHints.add('history');history.open();});
  notice.onclick = manage;
  PaletteWelcome.init({
    helpButton: $('#help'),
    isBusy: () => !!storageOp,
    hasBlockingOverlay: () => dialog.open,
    getAfterAutoCloseFocus: () => (personal() ? $('#add input') : null),
    onClose: refreshPeer,
  });
  PaletteWelcome.onStateChange(syncLevels);
  window.addEventListener('beforeunload', (e) => {
    if (unsaved() || storageOp) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  let displayedDay, checkedDay, checkedDoc;
  async function init() {
    document.querySelector('main').inert = true;
    document.querySelector('header').inert = true;
    try {
      db = await S.open();
      const record = await S.read(db);
      if (record) {
        rev = record.revision;
        try {
          doc = D.parse(record.json, { maxBytes: Infinity, maxImportBytes: Infinity });savedBytes=D.byteLength(record.json);adoptBadges(doc);
          growth.accept(record.json, publishedTail = doc.events.at(-1), true);
          publishedVisible = doc.settings.showGrowth !== false;
          publishedGrowthPrefs = growthPrefs(doc.settings);
          rememberEvidence();
        } catch (e) {
          corrupt = true;
          throw e;
        }
      }
      readable = true;
    } catch (e) {
      failure =
        '端末内保存を利用できません。既存データは上書きしません。 ' + e.message;
    }
    feedback.load(doc); published=feedback.checkpoint();
    maskToken=readMask();
    if(maskToken) {
      if(!doc.settings.privateMode) {
        doc.settings.privateMode=true;
        if(readable) mark(false,true);
      } else if(readable) finishMask();
    }
    if(peerMaskEpoch) doc.settings.privateMode=true; // hide received while loading IndexedDB
    ready = true;
    if(readable && !failure) {
      const needsBadgeMigration=seedEvidence(doc)||!doc.badgeAwards;
      quietThrough=revision+1;
      updateDay();
      if(needsBadgeMigration && revision===saved) mark(false,true);
      quietThrough=revision;
    }
    render();
    status();
    document.querySelector('main').inert = false;
    document.querySelector('header').inert = false;
    initialBadgeRender=false;
    PaletteWelcome.maybeAutoOpen();
  }
  function updateDay() {
    const now = new Date(), day = D.day(now);
    if (day === checkedDay && doc === checkedDoc) return false;
    const restored = PaletteTasks.resume(doc, now);
    const synced=PaletteRoutines.sync(doc,now);
    if (D.visit(doc, now) || restored || synced) mark(false,true);
    checkedDay = day;
    checkedDoc = doc;
    const refresh = displayedDay !== day || restored || synced;
    displayedDay = day;
    return refresh;
  }
  // Peer refresh and clock-driven updates are both passive redraws. Retain
  // focus by item identity without overriding a user-directed focus change.
  function renderPreservingListFocus() {
    const refocus=restoreListFocus();
    render();
    refocus?.();
  }
  function rollover() {
    if (!ready || storageOp) return;
    feedback.sync();
    syncLevels();
    refreshPeer();
    if (readable && !failure) {
      const changed=updateDay();
      if (personal() && (changed || Date.now()>=routineWakeAt)) renderPreservingListFocus();
    } else if (displayedDay !== D.day(new Date()) || Date.now()>=routineWakeAt) {
      displayedDay = D.day(new Date());
      if (personal()) renderPreservingListFocus();
    }
    if (personal()) routines.refreshPreview();
  }
  window.addEventListener('pagehide', () => {
    if (personal() && !composingNote) flush();
  });
  window.addEventListener('pageshow',rollover);
  window.addEventListener('focus',rollover);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (personal() && !composingNote) flush();
    } else rollover();
  });
  setInterval(rollover, 60000);
  init();
  return growth.read; // Stage 2/3: read-only; never exposes an uncommitted draw or completion.
})();
