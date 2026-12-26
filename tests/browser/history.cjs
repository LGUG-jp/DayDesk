// Offline browser acceptance for #10. All fixtures are synthetic.
// SCREENSHOT=docs/qa/history.png CHROMIUM_PATH=... node tests/browser/history.cjs
'use strict';
const {launchClockedProfile,closeForRestart}=require('./helpers/clocked-profile.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = pathToFileURL(path.resolve(__dirname, '../../index.html')).href;
const day1 = '2026-12-22', day2 = '2026-12-23', day3 = '2026-12-24';
const moment = (day, time) => new Date(day + 'T' + time + ':00+09:00');
const sameName = '架空の同名タスク', routineName = '架空の日次確認';

async function main() {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'taskpalette-history-'));
  const start = () => launchClockedProfile(profile, {
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    viewport: { width: 1920, height: 1080 }, timezoneId: 'Asia/Tokyo', locale: 'ja-JP', offline: true,
  });
  let ctx, p;
  const errors = [], requests = [];
  const ready = () => p.waitForFunction(
    () => !document.querySelector('main').inert && document.querySelector('#storage').textContent === 'セーブ・ロード',
    undefined, { polling: 50 },
  );
  async function openPage(now) {
    p = await ctx.newPage();
    p.setDefaultTimeout(6000);
    p.on('pageerror', e => errors.push(String(e)));
    p.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
    await p.clock.install({ time: new Date(now.getTime() - 1000) });
    await p.clock.pauseAt(now);
    await p.goto(root);
    await ready();
    if (await p.locator('#welcome-dialog').count()) await p.locator('#welcome-start').click();
  }
  const count = async n => assert.equal(await p.locator('output').innerText(), String(n));
  const button = name => p.getByRole('button', { name, exact: true });
  const close = () => p.locator('dialog form[method=dialog] button').click();
  const show = () => p.locator('#history').click();
  const rows = () => p.locator('dialog .history-row');
  const historyDate = () => p.getByLabel('履歴の日付', { exact: true });
  const undo = (row = rows()) => row.getByRole('button', { name: '取消', exact: true });
  const geometry = () => p.locator('main .panel').evaluateAll(es => es.map(e => [e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight]));
  const assertRows = async n => {
    assert.equal(await rows().count(), n);
    assert.match(await p.locator('dialog .history-summary').innerText(),new RegExp('(?:今日|過去)の完了\\s*'+n+'件'));
  };
  async function setDate(date) {
    await historyDate().fill(date);
    // Match the browser's committed date input, not a synthetic navigation API.
    await historyDate().evaluate(e => e.dispatchEvent(new Event('change', { bubbles: true })));
  }
  async function setTime(now) {
    await p.clock.setSystemTime(now);
    await p.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  }
  async function addTask(name) {
    await p.locator('#add input').fill(name);
    await p.locator('#add input').press('Enter');
    await ready();
  }
  async function makeRoutine(name, time) {
    await p.locator('#new-routine').click();
    await p.getByLabel('ルーチン名', { exact: true }).fill(name);
    await p.getByLabel('周期', { exact: true }).selectOption('daily');
    await p.getByLabel('出現時刻', { exact: true }).fill(time);
    await button('このルーチンを追加').click();
    await ready();
  }
  async function backup() {
    await p.locator('#storage').click();
    const [download] = await Promise.all([p.waitForEvent('download'),button('セーブデータ(JSON)を保存').click()]);
    const data = JSON.parse(await fs.readFile(await download.path(),'utf8'));
    await close();
    return data;
  }
  async function restore(data) {
    await p.locator('#storage').click();
    await p.getByLabel('ロードするデータ(JSON)を選択').setInputFiles({
      name: 'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data),'utf8'),
    });
    await button('全件を置き換える').click();
    await p.getByText('復元しました。',{exact:true}).waitFor();
    await close();
    await ready();
  }
  try {
    ctx = await start();
    // An unfinished daily routine from the preceding day is still active at 08:00;
    // its next slot (09:00) arrives on the same civil day as the completion.
    await openPage(moment(day1,'10:00'));
    const dims = await geometry();
    await count(0);
    await show();
    assert.equal(await historyDate().inputValue(),day1);
    await assertRows(0);
    await close();
    await makeRoutine(routineName,'09:00');
    await makeRoutine('架空のスキップ','00:00');
    await setTime(moment(day2,'08:00'));
    await p.locator('#routines .name').filter({hasText:'架空のスキップ'}).click();
    await button('今回はしない').click();
    await ready(); await count(0);
    await addTask(sameName);
    await addTask(sameName);
    await addTask('未完了の架空タスク');
    const taskRows = p.locator('#tasks .entry');
    const ids = await taskRows.evaluateAll(es=>es.map(e=>e.dataset.itemId));
    await taskRows.first().locator('.task-progress').click();
    await button('回答待ち').click();
    await taskRows.first().locator('.task-weight').click();
    await p.getByRole('button',{name:'ヘビー',exact:false}).first().click();
    await ready();
    await taskRows.first().locator('input').click();
    await ready(); await count(1);
    await setTime(moment(day2,'08:01'));
    await taskRows.first().locator('input').click();
    await ready(); await count(2);
    await setTime(moment(day2,'08:02'));
    await p.getByLabel(routineName + 'を完了',{exact:true}).click();
    await ready(); await count(3);
    assert.deepEqual(await geometry(),dims);
    await show();
    await assertRows(3);
    assert.equal(await historyDate().inputValue(),day2);
    const lines = await rows().allInnerTexts();
    assert.match(lines[0],/ルーチン/); assert.ok(lines[0].includes(routineName));
    for (const line of lines.slice(1)) { assert.match(line,/通常/); assert.ok(line.includes(sameName)); }
    const times = await rows().locator('time').allInnerTexts();
    assert.match(times[0],/08:02/); assert.match(times[1],/08:01/); assert.match(times[2],/08:00/);
    // Invoke the same original button twice even if a redraw replaces the DOM.
    // The captured completion ID must not accidentally target the other same-name task.
    await undo(rows().last()).evaluate(el=>{ window.previousUndoButton=el; el.click(); el.click(); });
    await assertRows(2); await count(2);
    assert.deepEqual(await taskRows.evaluateAll(es=>es.map(e=>e.dataset.itemId)),[ids[0],ids[2]]);
    assert.match(await taskRows.first().locator('.task-progress').getAttribute('title'),/回答待ち/);
    await close();
    await setTime(moment(day2,'08:03'));
    await taskRows.first().locator('input').click();
    await ready(); await count(3); await show(); await assertRows(3);
    await p.evaluate(()=>window.previousUndoButton.click());
    await assertRows(3); await count(3);
    assert.equal(await undo().count(),3);
    // A physical double-click also must not cancel whichever button moves
    // under the pointer when the first row is removed.
    const firstUndoRect = await undo(rows().first()).boundingBox();
    await p.mouse.dblclick(firstUndoRect.x+firstUndoRect.width/2,firstUndoRect.y+firstUndoRect.height/2);
    await assertRows(2); await count(2);
    assert.ok((await rows().allInnerTexts()).some(t=>t.includes(routineName)));
    assert.deepEqual(await taskRows.evaluateAll(es=>es.map(e=>e.dataset.itemId)),[ids[0],ids[2]]);
    await close();
    await setTime(moment(day2,'08:04'));
    await taskRows.first().locator('input').click(); await ready(); await show();
    await assertRows(3); await count(3);
    // At 09:00 the next routine exists, although the previous one was completed today.
    // Even a stale button callback must not cancel the earlier completion.
    await undo(rows().filter({hasText:routineName})).evaluate(el=>{window.oldRoutineUndo=el;});
    await setTime(moment(day2,'09:00'));
    assert.equal(await p.getByLabel(routineName+'を完了',{exact:true}).count(),1);
    await assertRows(3);
    const routineHistory = rows().filter({hasText:routineName});
    assert.equal(await undo(routineHistory).count(),0);
    await p.evaluate(()=>window.oldRoutineUndo.click());
    await assertRows(3); await count(3);
    await close();
    // The next occurrence has already appeared. Delaying its configured time
    // cannot retroactively make the previous completion eligible for cancellation.
    await p.locator('#routines .name').filter({hasText:routineName}).click();
    await p.getByLabel('出現時刻',{exact:true}).fill('12:00');
    await button('保存').click(); await ready();
    await count(3); await show(); await assertRows(3);
    assert.equal(await undo(rows().filter({hasText:routineName})).count(),0,
      'delaying an already-released next occurrence must not re-enable the old completion cancellation');
    await close();
    await setTime(moment(day2,'12:00'));
    // Editing and deleting the now-active routine must not rewrite immutable history.
    await p.locator('#routines .name').filter({hasText:routineName}).click();
    await p.getByLabel('ルーチン名',{exact:true}).fill('架空の改名後ルーチン');
    await button('保存').click(); await ready();
    await p.locator('#routines .name').filter({hasText:'架空の改名後ルーチン'}).click();
    await button('削除…').click(); await button('削除する').click(); await ready();
    await count(3); await show(); await assertRows(3);
    assert.ok((await rows().allInnerTexts()).some(t=>t.includes(routineName)));
    assert.ok(!(await rows().allInnerTexts()).some(t=>t.includes('改名後')));
    if(process.env.SCREENSHOT) await p.screenshot({path:process.env.SCREENSHOT});
    await close();
    const data = await backup();
    await closeForRestart(ctx); ctx = await start();
    await openPage(moment(day2,'23:59'));
    await count(3); await show(); await assertRows(3);
    // Local midnight, with timers paused to simulate tab sleep and then resume.
    await setTime(moment(day3,'00:00'));
    await count(0); await assertRows(0);
    assert.equal(await historyDate().inputValue(),day3);
    // An empty/uncommitted date input must not crash 前日 navigation.
    await historyDate().evaluate(e => { e.value = ''; });
    await button('前日').click();
    assert.equal(await historyDate().inputValue(),day2);
    await assertRows(3); assert.equal(await undo().count(),0);
    assert.equal(await rows().first().evaluate(r =>
      getComputedStyle(r.querySelector('time')).fontSize === getComputedStyle(r.querySelector('.history-name')).fontSize
    ), true);
    await setTime(moment('2026-12-25','00:00'));
    assert.equal(await historyDate().inputValue(),day2);
    await assertRows(3); await count(0);
    await close();
    await restore(data);
    await count(0);
    await show(); await setDate(day2); await assertRows(3); assert.equal(await undo().count(),0);
    await close();

    // Import 120 synthetic completed tasks via normal validated JSON restore.
    const bulk = await p.evaluate(data=>{
      for(let i=0;i<120;i++){
        const t=PaletteData.create(data,'task',i===0?'長い架空の履歴'.repeat(80):'架空の履歴 '+i,new Date('2026-12-22T23:00:00+09:00'));
        PaletteData.action(data,t.id,'complete',new Date('2026-12-25T00:00:00+09:00'));
      }
      return data;
    },data);
    await restore(bulk); await count(120);
    await show(); await assertRows(120);
    for(const [width,height] of [[1920,1080],[1536,720]]){
      await p.setViewportSize({width,height});
      const box=await p.locator('dialog').boundingBox();
      assert.ok(box.x>=-1 && box.y>=-1 && box.x+box.width<=width+1 && box.y+box.height<=height+1);
      assert.ok(await p.locator('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    }
    await close(); await p.setViewportSize({width:1920,height:1080});
    assert.deepEqual(await geometry(),dims);
    await p.reload(); await ready(); await count(120);
    await show(); await assertRows(120);
    assert.deepEqual(errors,[]); assert.deepEqual(requests,[]);
    console.log('PASS history: file: mixed count, same-name ID, double/stale cancellation, due-again routine, original names, process restart, local midnight/resume, JSON, 120 rows, fixed geometry; no external requests');
  } finally {
    await ctx?.close();
    await fs.rm(profile,{recursive:true,force:true});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
