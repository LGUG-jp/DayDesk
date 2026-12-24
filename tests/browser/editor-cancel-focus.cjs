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
