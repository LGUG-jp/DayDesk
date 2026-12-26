'use strict';
// #66 / #67: real, offline application entry point and isolated synthetic data.
const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const { chromium } = require('playwright');
const url = pathToFileURL(resolve(__dirname, '../../index.html')).href;
let browser;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage'] });
});
after(async () => { await browser?.close(); });

async function withPage(run) {
  const context = await browser.newContext({ offline: true, locale: 'ja-JP', timezoneId: 'Asia/Tokyo',
    viewport: { width: 1920, height: 900 }, reducedMotion: 'reduce' });
  try {
    const p = await context.newPage();
    p.setDefaultTimeout(6000);
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.clock.install({ time: new Date('2026-12-22T08:28:00+09:00') });
    await p.clock.pauseAt(new Date('2026-12-22T08:29:00+09:00'));
    const stable = () => p.waitForFunction("!document.querySelector('main').inert && document.querySelector('#storage').textContent==='セーブ・ロード'", undefined, { polling: 50 });
    await p.goto(url);
    await stable();
    if (await p.locator('#welcome-start').isVisible()) await p.locator('#welcome-start').click();
    const modal = p.locator('dialog[open]');
    const field = name => modal.getByLabel(name, { exact: true });
    const click = name => modal.getByRole('button', { name, exact: true }).click();
    const close = () => modal.locator('form[method=dialog] button').click();
    const saved = async () => {
      await stable();
      return p.evaluate(async () => {
        const db = await PaletteStore.open();
        try { return await PaletteStore.read(db); } finally { db.close(); }
      });
    };
    async function addTask(name) {
      const input = p.locator('#add input');
      await input.fill(name); await input.press('Enter'); await stable();
    }
    async function addRoutine(name, time = '00:00') {
      await p.locator('#new-routine').click(); await field('ルーチン名').fill(name);
      await field('出現時刻').fill(time); await click('このルーチンを追加'); await stable();
    }
    await run({ p, modal, field, click, close, saved, stable, addTask, addRoutine });
    assert.deepEqual(errors, [], 'no uncaught browser errors');
  } finally { await context.close(); }
}

// A cancel must keep form-only values but not write the document. A deliberate
// save and later confirmed deletion must still work normally.
test('#66 task deletion cancel retains every edited field until Save', () => withPage(async ({ p, field, click, saved, stable, addTask }) => {
  await addTask('架空のタスク');
  const row = p.locator('#tasks .entry').first();
  const id = await row.getAttribute('data-item-id');
  const before = await saved();
  await row.locator('.name').click();
  await field('タスク名').fill('架空のタスク（変更）');
  await field('締め切り（任意）').fill('2027-03-02');
  await click('回答待ち'); await click('ヘビー');
  const draft = async () => [await field('タスク名').inputValue(), await field('締め切り（任意）').inputValue(),
    await p.locator('.task-choice[aria-pressed=true]').allTextContents()];
  const expected = ['架空のタスク（変更）', '2027-03-02', ['回答待ち', 'ヘビー']];
  for (let i = 0; i < 2; i++) {
    await click('削除…'); await click('キャンセル');
    assert.deepEqual(await draft(), expected, 'cancel must only cancel deletion');
    assert.deepEqual(await saved(), before, 'cancel must not persist draft or record an action');
  }
  await click('保存'); await stable(); await p.reload(); await stable();
  const entry = JSON.parse((await saved()).json).items.find(t => t.id === id);
  assert.deepEqual([entry.name, entry.due, entry.progress, entry.weight], [expected[0], expected[1], 3, 2]);
  await row.locator('.name').click(); await field('タスク名').fill('保存しない別名');
  await click('削除…'); await click('削除する'); await stable();
  assert.equal(await row.count(), 0);
  const removed = JSON.parse((await saved()).json).items.find(t => t.id === id);
  assert.ok(removed.deletedAt); assert.equal(removed.name, expected[0]);
}));

test('#66 routine deletion cancel retains schedule and holiday draft without writes', () => withPage(async ({ p, field, click, saved, stable, addRoutine }) => {
  await addRoutine('架空の日次ルーチン');
  const row = p.locator('#routines .entry').first();
  const id = await row.getAttribute('data-item-id');
  const before = await saved(); await row.locator('.name').click();
  await field('ルーチン名').fill('架空の月末ルーチン');
  await field('周期').selectOption('monthly'); await p.getByRole('radiogroup', { name: '指定日', exact: true }).getByRole('radio', { name: '月末', exact: true }).click();
  await field('休日の場合').selectOption('after'); await field('土日').uncheck();
  const draft = async () => [await field('ルーチン名').inputValue(), await field('周期').inputValue(),
    await p.locator('.routine-day-grid button[aria-checked=true]').getAttribute('data-value'), await field('休日の場合').inputValue(), await field('土日').isChecked(),
    await field('祝日').isChecked(), await p.locator('.routine-editor .preview').innerText()];
  const expected = await draft();
  assert.deepEqual(expected.slice(0, 6), ['架空の月末ルーチン', 'monthly', 'last', 'after', false, true]);
  await click('削除…'); await click('キャンセル');
  assert.deepEqual(await draft(), expected); assert.deepEqual(await saved(), before);
  await click('保存'); await stable(); await p.reload(); await stable();
  const entry = JSON.parse((await saved()).json).items.find(t => t.id === id);
  assert.deepEqual([entry.name, entry.frequency, entry.monthDay, entry.holidayMode, entry.weekend, entry.holidays], expected.slice(0, 6));
  await p.locator('#waiting').click();
  await p.locator('#routine-waiting .name').filter({ hasText: expected[0] }).click();
  await field('ルーチン名').fill('保存しない別名'); await click('削除…'); await click('削除する'); await stable();
  assert.equal(await p.locator('#routine-waiting .name').count(), 0);
  const removed = JSON.parse((await saved()).json).items.find(t => t.id === id);
  assert.ok(removed.deletedAt); assert.equal(removed.name, expected[0]);
}));

test('#95 Escape cancels only deletion and restores the editor and its focused control', () => withPage(async ({ p, modal, field, click, saved, stable, addTask, addRoutine }) => {
  await addTask('架空のタスク'); await addRoutine('架空のルーチン');
  for (const [row, name, original] of [
    ['#tasks .name', 'タスク名', '架空のタスク'],
    ['#routines .name', 'ルーチン名', '架空のルーチン']
  ]) {
    const before = await saved();
    await p.locator(row).first().click();
    await field(name).fill('未保存の変更');
    await field('メモ（任意）').fill('架空の編集中メモ');
    if (name === 'ルーチン名') await field('周期').selectOption('monthly');
    else await field('締め切り（任意）').fill('2027-03-02');
    const deleteButton = modal.getByRole('button', { name: '削除…', exact: true });
    for (let i = 0; i < 2; i++) {
      await deleteButton.click();
      assert.ok(await modal.getByRole('button', {name:'キャンセル',exact:true}).evaluate(e=>e===document.activeElement));
      await p.keyboard.press('Escape');
      assert.equal(await modal.count(), 1, 'Esc must leave the editor open');
      assert.equal(await field(name).inputValue(), '未保存の変更');
      assert.equal(await field('メモ（任意）').inputValue(), '架空の編集中メモ');
      assert.equal(await (name === 'ルーチン名' ? field('周期') : field('締め切り（任意）')).inputValue(), name==='ルーチン名'?'monthly':'2027-03-02');
      assert.ok(await deleteButton.evaluate(e=>e===document.activeElement));
      assert.deepEqual(await saved(), before);
    }
    // A further Esc in the ordinary editor closes it without saving.
    await p.keyboard.press('Escape');
    assert.equal(await modal.count(),0);
    assert.deepEqual(await saved(), before);
    await p.locator(row).first().click();
    assert.equal(await field(name).inputValue(),original);
    await p.keyboard.press('Escape');
  }
}));

test('#66 a waiting routine released during delete confirmation resumes with current status', () => withPage(async ({ p, modal, field, click, addRoutine }) => {
  await addRoutine('08:30の架空ルーチン', '08:30');
  await p.locator('#waiting').click();
  await p.locator('#routine-waiting .name').click();
  await field('ルーチン名').fill('未保存の編集');
  assert.ok(await modal.getByRole('button', { name: '今すぐ復活', exact: true }).isVisible());
  await click('削除…'); await p.clock.fastForward(60010);
  await click('キャンセル');
  assert.equal(await field('ルーチン名').inputValue(), '未保存の編集');
  assert.match(await p.locator('.routine-editor .preview').innerText(), /^やること/);
  assert.ok(await modal.getByRole('button', { name: '今回はしない', exact: true }).isVisible());
}));

test('#67 an unrelated routine release preserves the focused task identity', () => withPage(async ({ p, field, click, close, addTask, addRoutine }) => {
  await addTask('同じ名前'); await addTask('同じ名前'); await addRoutine('08:30の架空ルーチン', '08:30');
  const id = await p.locator('#tasks .entry').nth(1).getAttribute('data-item-id');
  const target = p.locator('#tasks [data-item-id="' + id + '"] .name');
  await target.click(); await field('締め切り（任意）').fill('2027-03-02'); await click('保存');
  await target.focus();
  const focused = () => target.evaluate(e => e === document.activeElement);
  assert.equal(await p.locator('#routines .entry').count(), 0);
  assert.ok(await focused());
  await p.clock.fastForward(59000); assert.ok(await focused());
  await p.clock.fastForward(1010);
  assert.equal(await p.locator('#routines .entry').count(), 1);
  assert.ok(await focused(), 'same task/control remains focused after scheduled redraw');
  await p.keyboard.press('Enter'); assert.equal(await field('タスク名').inputValue(), '同じ名前');
  // Opening via Enter must address the same row, even for duplicate names.
  assert.equal(await field('締め切り（任意）').inputValue(), '2027-03-02');
  await close();
}));

test('#67 routine release does not steal focus from static input or modal editor', () => withPage(async ({ p, field, close, addTask, addRoutine }) => {
  await addTask('架空のタスク'); await addRoutine('08:30', '08:30'); await addRoutine('08:31', '08:31');
  const input = p.locator('#add input');
  await input.fill('未登録の入力'); await input.focus();
  await p.clock.fastForward(60010);
  assert.equal(await p.locator('#routines .entry').count(), 1);
  assert.ok(await input.evaluate(e => e === document.activeElement));
  assert.equal(await input.inputValue(), '未登録の入力');
  await p.locator('#tasks .name').first().click();
  const name = field('タスク名'); await name.fill('未保存の編集'); await name.focus();
  await p.clock.fastForward(60000);
  assert.equal(await p.locator('#routines .entry').count(), 2);
  assert.ok(await name.evaluate(e => e === document.activeElement));
  assert.equal(await name.inputValue(), '未保存の編集'); await close();
}));

test('#70 insertion guide stays visible at both list edges in forced colors', () => withPage(async ({ p, addTask, addRoutine }) => {
  for (const name of ['架空A', '架空B', '架空C']) { await addTask(name); await addRoutine(name); }
  await p.emulateMedia({ forcedColors: 'active' });
  for (const list of ['#tasks', '#routines']) {
    const rows = p.locator(list + ' .entry');
    const bounds = () => rows.evaluateAll(es => es.map(e => [e.offsetTop, e.offsetHeight]));
    for (const atStart of [true, false]) {
      const before = await bounds(), edge = atStart ? rows.first() : rows.last();
      const transfer = await p.evaluateHandle(() => new DataTransfer());
      try {
        await rows.nth(1).locator('.task-grip').dispatchEvent('dragstart', { dataTransfer: transfer });
        const dst = await edge.boundingBox();
        await edge.dispatchEvent('dragover', { dataTransfer: transfer, clientX: dst.x + 80,
          clientY: dst.y + (atStart ? 4 : dst.height - 4) });
        const marker = p.locator(list + (atStart ? ' .entry:first-child.drop-before' : ' .entry:last-child.drop-after'));
        await marker.waitFor();
        const visible = await marker.evaluate((row, pseudo) => {
          const s = getComputedStyle(row, pseudo), bg = getComputedStyle(row).backgroundColor;
          const distinct = c => c !== bg && c !== 'transparent' && !(c.startsWith('rgba(') && c.endsWith(', 0)'));
          return distinct(s.backgroundColor) || (parseFloat(s.borderTopWidth) > 0 && distinct(s.borderTopColor));
        }, atStart ? '::before' : '::after');
        assert.ok(visible, list + ': the insertion mark must contrast with the forced row background');
        assert.deepEqual(await bounds(), before, 'guide must not shift list rows');
      } finally { await rows.nth(1).dispatchEvent('dragend', { dataTransfer: transfer }); await transfer.dispose(); }
    }
  }
}));


test('#82 item notes: Unicode boundary, error visible beside input, no-op, cancel and persisted text', () => withPage(async ({ p, modal, field, click, close, saved, stable, addTask, addRoutine }) => {
  await addTask('架空タスクメモ');
  await p.locator('#new-routine').click(); await field('ルーチン名').fill('架空ルーチンメモ');
  await field('周期').selectOption('monthly');
  await p.getByRole('radiogroup',{name:'指定日'}).getByRole('radio',{name:'22日',exact:true}).click();
  await click('このルーチンを追加'); await stable();
  await p.locator('#new-countdown').click(); await field('予定名').fill('架空予定メモ');
  const note=()=>field('メモ（任意）');
  await note().fill('登録メモ'); await click('予定を追加'); await stable();
  const geometry=()=>p.locator('main .panel').evaluateAll(es=>es.map(e=>[e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight]));
  const fixed=await geometry();
  const body='先頭  \n<script>alert(1)</script>\nhttps://example.invalid/\n'+ '🐣'.repeat(40);
  const value5000='🐣'.repeat(5000);
  const cases=[
    ['#tasks .name','タスク名','削除…'],
    ['#routines .name','ルーチン名','削除…'],
    ['#plans .name','予定名','削除'],
  ];
  for(const [row,name,del] of cases){
    const before=await saved(); await p.locator(row).first().click();
    const start=await note().inputValue();
    await note().fill('第一行'); await note().press('Enter'); await note().press('A');
    assert.equal(await note().inputValue(),'第一行\nA');
    assert.ok(await note().isVisible(),'textarea Enter does not submit');
    await note().fill(body);
    await click(del); await click('キャンセル');
    assert.equal(await note().inputValue(),body);
    assert.deepEqual(await saved(),before);
    await close(); await p.locator(row).first().click(); assert.equal(await note().inputValue(),start);
    await click('保存'); assert.deepEqual(await saved(),before,'unchanged memo does not write');
    await p.locator(row).first().click(); await note().fill(value5000+'🐣');
    await p.setViewportSize({width:375,height:650});
    if(row.startsWith('#plans')){
      await modal.locator('.plan-form summary').click();
      await modal.locator('.icon-choice').last().scrollIntoViewIfNeeded();
    }
    await click('保存');
    assert.equal(await note().inputValue(),value5000+'🐣');
    assert.equal(await note().getAttribute('aria-invalid'),'true');
    const error=modal.getByText('メモは5,000文字以内で入力してください。',{exact:true});
    assert.ok(await error.isVisible());
    assert.ok(await error.evaluate(el=>{
      const rect=el.getBoundingClientRect(),d=el.closest('dialog').getBoundingClientRect();
      return rect.top>=el.closest('dialog').querySelector('.line').getBoundingClientRect().bottom-1 && rect.bottom<=d.bottom+1;
    }),'error must be visible without searching in a scrolled dialog');
    assert.deepEqual(await saved(),before);
    await note().fill(value5000); await click('保存'); await stable();
    await p.locator(row).first().click(); assert.equal(await note().inputValue(),value5000);
    await note().fill(body); await click('保存'); await stable();
    await p.setViewportSize({width:1920,height:900}); assert.deepEqual(await geometry(),fixed);
    assert.doesNotMatch(await p.locator(row).first().ariaSnapshot(),/example\.invalid|alert\(1\)/);
    await p.reload(); await stable(); await p.locator(row).first().click();
    assert.equal(await note().inputValue(),body);
    await note().fill(''); await click('保存'); await stable();
    const current=JSON.parse((await saved()).json);
    assert.equal('note' in current.items.find(i=>i.name===awaitedName(name)),false);
  }
  function awaitedName(fieldName){
    return {'タスク名':'架空タスクメモ','ルーチン名':'架空ルーチンメモ','予定名':'架空予定メモ'}[fieldName];
  }
}));


test('#96 task fields and badge buttons remain visible during forward and reverse keyboard navigation', () => withPage(async ({p,modal,field,close,addTask})=>{
  await addTask('架空のフォーカス確認');
  const assertFocusVisible=async()=>{
    const b=await p.evaluate(()=>{
      const active=document.activeElement, box=document.querySelector('#contents');
      if(!box.contains(active))return null;
      const rect=active.getBoundingClientRect(),dialog=document.querySelector('dialog[open]');
      return {label:active.getAttribute('aria-label')||active.textContent||active.tagName,
        top:rect.top,bottom:rect.bottom,header:dialog.querySelector('.line').getBoundingClientRect().bottom,
        limit:dialog.getBoundingClientRect().bottom};
    });
    if(b)assert.ok(b.top>=b.header-1&&b.bottom<=b.limit+1,JSON.stringify(b));
  };
  for(const [width,height] of [[1920,1080],[1280,720],[960,540]]){
    await p.setViewportSize({width,height});
    await p.locator('#tasks .name').first().click();
    const name=field('タスク名');
    await name.focus();
    for(let i=0;i<14;i++){
      await p.keyboard.press('Tab');await assertFocusVisible();
    }
    for(let i=0;i<14;i++){
      await p.keyboard.press('Shift+Tab');await assertFocusVisible();
    }
    assert.ok(await name.evaluate(e=>e===document.activeElement));
    await close();
    await p.locator('#badges-open').click();
    await modal.getByRole('button',{name:'閉じる',exact:true}).focus();
    for(let i=0;i<28;i++){
      await p.keyboard.press('Tab');await assertFocusVisible();
    }
    for(let i=0;i<16;i++){
      await p.keyboard.press('Shift+Tab');await assertFocusVisible();
    }
    await close();
  }
}));

test('#82 JSON round-trip, failed save retry, history and sample separation', () => withPage(async ({ p, modal, field, click, close, saved, stable, addTask, addRoutine }) => {
  await addTask('架空タスク'); await addRoutine('架空手順');
  await p.locator('#new-countdown').click(); await field('予定名').fill('架空予定');
  await click('予定を追加'); await stable();
  const inputs=[
    ['#tasks .name','架空タスク用メモ\n  インデント'],
    ['#routines .name','架空ルーチン用メモ\n行2'],
    ['#plans .name','架空予定用メモ🐣'],
  ];
  const previous=JSON.parse((await saved()).json);
  for(const [row,value] of inputs){
    await p.locator(row).first().click();
    const note=field('メモ（任意）');
    await note.fill(value);
    // Simulate the conversion-confirmation event sequence without claiming
    // native Windows IME coverage.
    await note.evaluate(el=>{
      el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:'か'}));
      el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true}));
      el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'仮'}));
    });
    assert.ok(await note.isVisible()); assert.equal(await note.inputValue(),value);
    await p.evaluate(()=>{
      const write=PaletteStore.write;
      PaletteStore.write=async (...args)=>{PaletteStore.write=write;throw Error('架空保存拒否');};
    });
    await click('保存');
    await p.locator('#storage').filter({hasText:'未保存・対処'}).waitFor();
    const rejected=await p.evaluate(async ()=>{
      const db=await PaletteStore.open();try{return JSON.parse((await PaletteStore.read(db)).json);}finally{db.close();}
    });
    assert.ok(!rejected.items.some(i=>i.note===value),'failed write kept the old document');
    await p.locator(row).first().click(); assert.equal(await note.inputValue(),value,'draft survives in memory');
    await close(); await p.locator('#storage').click(); await click('保存を再試行');
    await modal.getByText('端末内に保存済み',{exact:true}).waitFor(); await close(); await stable();
  }
  const committed=JSON.parse((await saved()).json);
  assert.deepEqual(committed.events,previous.events,'memo-only edits do not add actions or XP');
  assert.deepEqual(committed.badgeFacts,previous.badgeFacts,'memo-only edits do not add sticky memo or icon facts');
  assert.deepEqual(committed.items.map(i=>i.note),inputs.map(([,value])=>value));

  // 完了履歴 does not expose the note; cancellation reopens the same item.
  await p.locator('#tasks .entry input[type=checkbox]').first().click(); await stable();
  await p.locator('#history').click();
  assert.doesNotMatch(await modal.ariaSnapshot(),/架空タスク用メモ/);
  await click('取消'); await stable(); await close();
  await p.locator('#tasks .name').first().click();
  assert.equal(await field('メモ（任意）').inputValue(),inputs[0][1]); await close();

  await p.locator('#guide').click(); await p.locator('#mode').selectOption('many'); await close();
  assert.doesNotMatch(await p.locator('main').ariaSnapshot(),/架空タスク用メモ|架空ルーチン用メモ|架空予定用メモ/);
  // The edited memo lives in the value property, not a textarea text node.
  // Inspect even closed dialogs so sample mode cannot leave a personal draft behind.
  const memoValues=await p.locator('dialog textarea').evaluateAll(elements=>elements.map(element=>element.value));
  for (const value of memoValues)
    assert.doesNotMatch(value,/架空タスク用メモ|架空ルーチン用メモ|架空予定用メモ/);
  await p.locator('#mode-exit').click();
  await p.locator('#plans .name').first().click();
  assert.equal(await field('メモ（任意）').inputValue(),inputs[2][1]); await close();

  await p.locator('#storage').click();
  const [dl]=await Promise.all([p.waitForEvent('download'),click('セーブデータ(JSON)を保存')]);
  const file=await require('node:fs/promises').readFile(await dl.path());
  const backup=JSON.parse(file);
  assert.deepEqual(backup.items.map(i=>i.note),inputs.map(([,value])=>value));
  assert.ok(backup.events.every(e=>!Object.hasOwn(e,'note')));
  const restore=async doc=>{
    await field('ロードするデータ(JSON)を選択').setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});
    await click('全件を置き換える'); await modal.getByText('復元しました。',{exact:true}).waitFor();
  };
  const legacy=structuredClone(backup);
  legacy.items.forEach(i=>delete i.note);
  await restore(legacy); await close(); await stable();
  await p.locator('#tasks .name').first().click(); assert.equal(await field('メモ（任意）').inputValue(),'');await close();
  await p.locator('#storage').click(); await restore(backup); await close(); await stable();
  await p.reload(); await stable();
  for(const [row,value] of inputs){
    await p.locator(row).first().click();assert.equal(await field('メモ（任意）').inputValue(),value);await close();
  }
  // A valid restored item need not have an icon-selection fact. Editing
  // only a note is not evidence of selecting that illustration today.
  const imported=structuredClone(backup);
  imported.items.find(i=>i.kind==='countdown').iconId='event-star';
  imported.badgeFacts=(imported.badgeFacts||[]).filter(f=>f.kind!=='icons');
  await p.locator('#storage').click();await restore(imported);await close();await stable();
  await p.locator('#plans .name').first().click();
  await field('メモ（任意）').fill('更新した架空予定メモ');await click('保存');await stable();
  assert.deepEqual(JSON.parse((await saved()).json).badgeFacts.filter(f=>f.kind==='icons'),[],
    'a memo-only save must not credit an unrelated icon selection');
  await p.locator('#plans .name').first().click();
  await modal.locator('.plan-form summary').click(); await click('音符');await click('保存');await stable();
  assert.equal(JSON.parse((await saved()).json).badgeFacts.filter(f=>f.kind==='icons').length,1);
}));
