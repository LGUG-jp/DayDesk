// Offline UI acceptance. Optional: SCREENSHOT=docs/qa/routines.png CHROMIUM_PATH=... node tests/browser/routines.cjs
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const ROOT = pathToFileURL(path.resolve(__dirname, '../../index.html')).href;

async function previewRollover(browser) {
  const ctx=await browser.newContext({viewport:{width:1920,height:1080},timezoneId:'Asia/Tokyo',locale:'ja-JP',offline:true});
  try {
    const p=await ctx.newPage();
    p.setDefaultTimeout(6000);
    await p.clock.install({time:new Date('2026-12-31T23:58:00+09:00')});
    await p.clock.pauseAt(new Date('2026-12-31T23:59:00+09:00'));
    await p.goto(ROOT);
    const stable=()=>p.waitForFunction("!document.querySelector('main').inert && document.querySelector('#storage').textContent==='セーブ・ロード'",undefined,{polling:50});
    await stable();
    if(await p.locator('#welcome-start').isVisible())await p.locator('#welcome-start').click();
    const modal=p.locator('dialog[open]'), field=name=>modal.getByLabel(name,{exact:true});
    const button=name=>modal.getByRole('button',{name,exact:true});
    const preview=()=>modal.locator('.preview').innerText();
    await p.locator('#new-routine').click();
    await field('ルーチン名').fill('架空の木曜ルーチン');
    await field('周期').selectOption('weekly');
    await field('木').check();
    assert.match(await preview(),/やること.*2026-12-31/s);
    // A clock-driven refresh must not clear an existing validation message.
    const longMemo='あ'.repeat(5001);
    await field('メモ（任意）').fill(longMemo);
    await button('このルーチンを追加').click();
    assert.match(await modal.locator('.task-error').innerText(),/5,000/);
    await p.clock.fastForward(60100);
    await stable();
    assert.match(await preview(),/次回.*2027-01-07/s);
    assert.equal(await field('ルーチン名').inputValue(),'架空の木曜ルーチン');
    assert.equal(await field('メモ（任意）').inputValue(),longMemo);
    assert.equal(await field('メモ（任意）').getAttribute('aria-invalid'),'true');
    assert.ok(await field('メモ（任意）').evaluate(e=>e===document.activeElement));
    assert.match(await modal.locator('.task-error').innerText(),/5,000/);
    await field('メモ（任意）').fill('架空の正しいメモ');
    await button('このルーチンを追加').click();await stable();
    await p.locator('#waiting').click();
    assert.match(await p.locator('#routine-waiting').innerText(),/2027-01-07 00:00/);
    await p.locator('#new-routine').click();
    await field('ルーチン名').fill('架空の日次ルーチン');
    await field('出現時刻').fill('00:01');
    assert.match(await preview(),/次回.*2027-01-01 00:01/s);
    // No persisted routine is due at this time; a draft needs its own wake.
    await p.clock.fastForward(60000);
    assert.match(await preview(),/やること.*2027-01-01 00:01/s);
    await button('閉じる').click();
    await p.locator('#new-routine').click();await field('ルーチン名').fill('架空の休止復帰テスト');
    await field('周期').selectOption('weekly');await field('金').check();
    assert.match(await preview(),/やること.*2027-01-01/s);
    await p.clock.setSystemTime(new Date('2027-01-02T09:00:00+09:00'));
    await p.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
    assert.match(await preview(),/次回.*2027-01-08/s);
    await button('閉じる').click();
    console.log('PASS #88: weekly year boundary, daily draft time, pageshow, validation and focus');
  } finally { await ctx.close(); }
}

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    await previewRollover(browser);
    const ctx = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      timezoneId: 'Asia/Tokyo',
      locale: 'ja-JP',
      offline: true,
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(5000);
    const errors = [];
    const net = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    p.on('request', (r) => {
      if (/^https?:\/\//.test(r.url())) net.push(r.url());
    });

    // 2026-12-22 is a Tuesday.
    await p.clock.install({ time: new Date('2026-12-22T08:28:00+09:00') });
    await p.clock.pauseAt(new Date('2026-12-22T08:29:00+09:00'));
    await p.goto(ROOT);

    const stable = () => p.waitForFunction(
      "!document.querySelector('main').inert && document.querySelector('#storage').textContent==='セーブ・ロード'",
      undefined,
      { polling: 50 },
    );
    const click = (label) => p.getByRole('button', { name: label, exact: true }).click();
    const close = () => p.locator('dialog form[method=dialog] button').click();
    const get = (title) => p.getByLabel(title, { exact: true });
    await stable();
    if (await p.locator('#welcome-dialog').count()) await p.locator('#welcome-start').click();

    async function make(label, cycle, when) {
      await p.locator('#new-routine').click();
      if (cycle === 'daily') {
        assert.deepEqual(
          await p.locator('.routine-editor .routine-heading').allTextContents(),
          ['基本情報', '繰り返し設定'],
          'routine editor groups basic info and schedule sections',
        );
        assert.equal(await p.locator('.routine-editor .routine-preview-tag').count(), 1);
        assert.equal(await p.locator('.routine-editor .routine-actions.is-add .plan-submit').count(), 1);
        const dailyUi = await p.evaluate(() => {
          const name = document.querySelector('.routine-editor input[aria-label="ルーチン名"]');
          const time = document.querySelector('.routine-editor input[aria-label="出現時刻"]');
          const group = time?.closest('.routine-group');
          return {
            nameType: name?.type,
            sameRadius: getComputedStyle(name).borderTopLeftRadius === getComputedStyle(time).borderTopLeftRadius,
            timeCompact: time.getBoundingClientRect().width < group.getBoundingClientRect().width * 0.65,
          };
        });
        // #82: three ordinary lines of instructions should be visible before resizing.
        const memo = get('メモ（任意）');
        await memo.fill('架空の手順1\n架空の手順2\n架空の手順3');
        assert(await memo.evaluate(el => el.scrollHeight <= el.clientHeight + 1), 'initial memo shows all three lines');
        await memo.fill('');
        assert.equal(dailyUi.nameType, 'text');
        assert.equal(dailyUi.sameRadius, true, 'name and time inputs share rounded borders');
        assert.equal(dailyUi.timeCompact, true, 'time input stays compact inside its row');
      }
      await get('ルーチン名').fill(label);
      await get('周期').selectOption(cycle);
      assert.equal(await get('出現時刻').isVisible(), cycle === 'daily');
      if (cycle === 'daily' && when) await get('出現時刻').fill(when);
      if (cycle === 'weekly') {
        await click('このルーチンを追加');
        assert(await p.locator('dialog').isVisible());
        await get('火').check();
        await get('金').check();
      }
      if (['annual', 'semiannual', 'quarterly'].includes(cycle)) {
        const selects = p.locator('.routine-editor .routine-select-row:not([hidden]) select');
        async function assertAligned() {
          const rects = await selects.evaluateAll(els => els.map(el => {
            const {left, right} = el.getBoundingClientRect();
            return [left, right];
          }));
          assert.equal(rects.length, 3);
          assert(rects.every(([l, r]) => Math.abs(l - rects[0][0]) <= 1 && Math.abs(r - rects[0][1]) <= 1),
            'routine selects should align on both edges');
        }
        await assertAligned();
        if (cycle === 'annual') {
          const originalViewport = p.viewportSize();
          try {
            await p.setViewportSize({width: 320, height: 568});
            await assertAligned();
            const [available, needed] = await get('休日の場合').evaluate(el => {
              const available = el.getBoundingClientRect().width;
              // The native max-content width includes the longest option, padding and arrow.
              const probe = el.cloneNode(true);
              probe.style.cssText = 'position:absolute;visibility:hidden;width:max-content';
              el.after(probe);
              const needed = probe.getBoundingClientRect().width;
              probe.remove();
              return [available, needed];
            });
            assert(available + 1 >= needed, `holiday select must show the whole label: ${available} < ${needed}px`);
          } finally {
            await p.setViewportSize(originalViewport);
          }
        }
        await get('指定月').selectOption('12');
      }
      if (['annual', 'semiannual', 'quarterly', 'monthly'].includes(cycle)) {
        const dateGroup = p.locator('.routine-day-picker');
        const dateButtons = dateGroup.locator('button');
        const dayButton = value => dateGroup.locator('button[data-value="' + value + '"]');
        assert.equal(await dateButtons.count(), 32);
        if (cycle === 'annual') {
          const viewport = p.viewportSize();
          try {
            await p.setViewportSize({width:320, height:450});
            await p.emulateMedia({forcedColors:'active'});
            await dayButton('last').click();
            assert.equal(await dateButtons.evaluateAll(es => es.filter(el=>el.tabIndex===0).length), 1, 'only the chosen day is in the Tab sequence');
            const radio = p.getByRole('radiogroup', {name:'指定日', exact:true});
            assert.equal(await radio.getByRole('radio', {checked:true}).count(), 1);
            await get('指定月').focus();
            const focused = () => p.evaluate(() => document.activeElement.dataset.value);
            await p.keyboard.press('Tab');
            assert.equal(await focused(), 'last', 'Tab enters on selected day, not the first unselected day');
            await p.keyboard.press('ArrowUp');
            assert.equal(await focused(), '25');
            await p.keyboard.press('ArrowDown');
            assert.equal(await focused(), 'last', 'the last four columns share the 月末 choice');
            await p.keyboard.press('Home');
            assert.equal(await focused(), '1');
            assert.equal(await dayButton('1').evaluate(el => {
              const r = el.getBoundingClientRect(), h = document.querySelector('dialog > .line').getBoundingClientRect();
              return r.top >= h.bottom;
            }), true, 'Home must reveal the first row below the sticky heading');
            await p.keyboard.press('ArrowRight');
            assert.equal(await focused(), '2');
            await p.keyboard.press('Space');
            await p.keyboard.press('End');
            await p.keyboard.press('Enter');
            assert.equal(await radio.getByRole('radio', {name:'月末', checked:true}).count(), 1);
            assert.equal(await p.locator('dialog').isVisible(), true, 'Enter selects a date without submitting');
            assert.equal(await dayButton('last').evaluate(el => {
              const r = el.getBoundingClientRect(), h = document.querySelector('dialog > .line').getBoundingClientRect();
              return r.top >= h.bottom;
            }), true, 'keyboard selection must not be under sticky heading');
            const [chosen, unchosen] = await dateButtons.evaluateAll(es => {
              const visual = e => { const s = getComputedStyle(e); return [s.color, s.backgroundColor, s.borderColor, s.fontWeight]; };
              return [visual(es.find(e=>e.dataset.value==='last')), visual(es[0])];
            });
            assert.notDeepEqual(chosen, unchosen, 'selected day stays distinguishable in forced colors');
            await p.keyboard.press('Tab');
            assert.equal(await get('休日の場合').evaluate(el=>document.activeElement===el), true, 'Tab must leave the date picker in one keystroke');
          } finally {
            await p.emulateMedia({forcedColors:'none'});
            await p.setViewportSize(viewport);
          }
        }
        await p.getByRole('radiogroup', { name: '指定日', exact: true }).getByRole('radio', { name: '22日', exact: true }).click();
      }
      await click('このルーチンを追加');
      await stable();
      assert.equal(await p.locator('dialog').isVisible(), false);
    }

    const names = () => p.locator('#routines .name').allTextContents();
    const geometry = () => p.locator('main .panel').evaluateAll(
      (es) => es.map((e) => [e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight]),
    );

    async function backup() {
      await p.locator('#storage').click();
      const [download] = await Promise.all([p.waitForEvent('download'), click('セーブデータ(JSON)を保存')]);
      const data = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
      await close();
      return data;
    }

    async function restore(data) {
      await p.locator('#storage').click();
      await p.getByLabel('ロードするデータ(JSON)を選択').setInputFiles({
        name: 'synthetic.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(data), 'utf8'),
      });
      await click('全件を置き換える');
      await p.getByText('復元しました。', { exact: true }).waitFor();
      await close();
      await stable();
    }

    await stable();
    const original = await geometry();
    for (const [label, cycle] of [
      ['机を整える', 'daily'],
      ['図書リストを確認', 'weekly'],
      ['月末資料の準備', 'monthly'],
      ['季節の展示を考える', 'quarterly'],
      ['備品を点検', 'semiannual'],
      ['年間カレンダーを作る', 'annual'],
    ]) {
      await make(label, cycle);
    }
    assert.deepEqual(await names(), [
      '年間カレンダーを作る', '備品を点検', '季節の展示を考える',
      '月末資料の準備', '図書リストを確認', '机を整える',
    ]);
    const colors = await p.locator('#routines .entry').evaluateAll(
      (es) => es.map((e) => getComputedStyle(e).backgroundColor),
    );
    assert.equal(new Set(colors).size, 5);
    await make('朝のチェック', 'daily', '08:30');
    // Before 08:30 the new row is waiting; a collapsed list has no focusable row.
    assert.deepEqual(errors, [], 'adding a future routine with waiting collapsed must not throw');
    assert.equal(await p.evaluate(() => document.activeElement.id), 'new-routine');
    await p.locator('#waiting').click();
    const waitingName = p.locator('#routine-waiting .name').filter({ hasText: '朝のチェック' });
    await waitingName.click();
    await click('保存'); // unchanged, still in the expanded waiting list
    assert.equal(await waitingName.evaluate(el => el === document.activeElement), true);
    assert((await p.locator('#routine-waiting').innerText()).includes('08:30'));
    assert.deepEqual(await geometry(), original);
    await p.clock.fastForward(60000);
    assert((await names()).includes('朝のチェック'));

    const grip = p.locator('#routines .task-grip').first();
    await grip.press('ArrowDown');
    const order = await names();
    assert.equal(order[0], '備品を点検');
    await stable();
    await p.reload();
    await stable();
    assert.deepEqual(await names(), order);

    // Actual native pointer drag between different frequencies.
    const source = p.locator('#routines .task-grip').nth(1);
    const target = p.locator('#routines .entry').nth(3);
    await source.dragTo(target, { targetPosition: { x: 50, y: 3 } });
    assert.notDeepEqual(await names(), order);
    await p.locator('#routines .entry').filter({ hasText: '朝のチェック' }).locator('input').click();
    await stable();
    await p.reload();
    await stable();
    assert(!(await names()).includes('朝のチェック'));
    assert.equal(await p.locator('output').innerText(), '1');
    await p.locator('#waiting').click();
    assert((await p.locator('#routine-waiting').innerText()).includes('完了済み'));
    await p.locator('#history').click();
    await click('取消');
    await close();
    assert((await names()).includes('朝のチェック'));
    assert.equal(await p.locator('output').innerText(), '0');
    await p.locator('#routines .name').filter({ hasText: '朝のチェック' }).click();
    await click('今回はしない');
    assert((await p.locator('#routine-waiting').innerText()).includes('今回はしない'));
    await p.locator('#routine-waiting .routine-wait-row').filter({ hasText: '朝のチェック' }).getByText('今すぐ復活').click();
    assert((await names()).includes('朝のチェック'));
    assert.equal(await p.locator('output').innerText(), '0');
    await p.locator('#routines .name').filter({ hasText: '朝のチェック' }).click();
    assert.deepEqual(
      await p.locator('.routine-editor .routine-actions button').allTextContents(),
      ['今回はしない', '削除…', '保存'],
      'routine edit dialog puts action and primary save buttons in one footer row',
    );
    assert.ok(
      await p.locator('.routine-editor .routine-actions button').evaluateAll(
        ([skip, del, save]) =>
          del.classList.contains('task-danger') &&
          save.classList.contains('plan-submit') &&
          save.getBoundingClientRect().left > del.getBoundingClientRect().right &&
          del.getBoundingClientRect().left > skip.getBoundingClientRect().right,
      ),
      'edit footer keeps skip, danger delete, and right-aligned primary save in order',
    );
    // Follow the real keyboard order in the redesigned, scrollable editor.
    // The sticky title must not cover a focused checkbox/select on the way back.
    const beforeNarrow = p.viewportSize();
    const oldCycle = await get('周期').inputValue();
    const oldMode = await get('休日の場合').inputValue();
    try {
      await get('周期').selectOption('weekly');
      await get('休日の場合').selectOption({ index: 1 });
      for (const width of [320, 420]) {
        await p.setViewportSize({ width, height: 450 });
        const tops = await p.locator('.routine-actions button').evaluateAll(
          buttons => buttons.map(b => b.getBoundingClientRect().top),
        );
        assert(Math.max(...tops) - Math.min(...tops) <= 1, 'edit actions stay on one line at ' + width + 'px');
        await p.getByRole('button', { name: '保存', exact: true }).focus();
        let reachedName = false;
        for (let i = 0; i < 24; i++) {
          await p.keyboard.press('Shift+Tab');
          const [label, top, bottom, header, floor] = await p.evaluate(() => {
            const e = document.activeElement, r = e.getBoundingClientRect(), d = e.closest('dialog');
            return [e.getAttribute('aria-label') || e.textContent || e.value, r.top, r.bottom,
              d.querySelector('.line').getBoundingClientRect().bottom, d.getBoundingClientRect().bottom];
          });
          assert(top >= header - 1 && bottom <= floor + 1, 'focused control visible: ' + label + ' at ' + width + 'px');
          if (label === 'ルーチン名') { reachedName = true; break; }
        }
        assert(reachedName, 'reverse tab order returns to the name field');
      }
    } finally {
      await p.setViewportSize(beforeNarrow);
      await get('周期').selectOption(oldCycle);
      await get('休日の場合').selectOption(oldMode);
    }
    await get('ルーチン名').fill('朝のチェック（変更）');
    await click('保存');
    assert.equal(await p.evaluate(() => document.activeElement?.textContent), '朝のチェック（変更）');
    await p.locator('#routines .entry').filter({ hasText: '朝のチェック（変更）' }).locator('.task-grip').click();
    assert.equal(await p.locator('#contents .task-dialog-name').textContent(), '朝のチェック（変更）');
    assert.ok(await p.locator('#contents .task-actions button').evaluateAll(([a, b]) => b.getBoundingClientRect().left - a.getBoundingClientRect().right > 0));
    await close();
    await p.locator('#routines .name').filter({ hasText: '朝のチェック（変更）' }).click();
    await click('削除…');
    assert.ok(await p.locator('#contents .task-actions button').evaluateAll(([a, b]) => b.getBoundingClientRect().left - a.getBoundingClientRect().right > 0));
    await click('キャンセル');
    assert.equal(await get('ルーチン名').inputValue(), '朝のチェック（変更）');
    await close();
    await p.locator('#routines .entry').filter({ hasText: '朝のチェック（変更）' }).locator('input').click();
    await stable();
    const data = await backup();
    await restore(data);
    assert(!(await names()).includes('朝のチェック（変更）'));
    assert.equal(await p.locator('output').innerText(), '1');

    // Store 100 extra waiting items through the same validated JSON restore pathway.
    const bulk = await p.evaluate((data) => {
      for (let i = 0; i < 100; i++) {
        PaletteRoutines.add(data, '架空の待機 ' + i, { ...PaletteCalendar.defaults(), time: '23:59' });
      }
      return data;
    }, data);
    await restore(bulk);
    assert.equal(await p.locator('#routine-waiting .routine-wait-row').count(), 101);
    assert.deepEqual(await geometry(), original);
    assert(await p.locator('#routine-waiting').evaluate((e) => e.scrollHeight > e.clientHeight));
    await restore(data);
    const dest = process.env.SCREENSHOT;
    if (dest) {
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await p.screenshot({ path: dest });
    }
    await p.clock.fastForward(24 * 60 * 60 * 1000);
    await p.evaluate(() => window.dispatchEvent(new Event('pageshow')));
    assert.equal((await names())[0], '年間カレンダーを作る');

    // Capacity failure leaves memory editable and safe JSON export, previous on-disk doc untouched.
    await stable();
    const before = await backup();
    await p.evaluate(() => {
      PaletteStore.write = async () => { throw new DOMException('full', 'QuotaExceededError'); };
    });
    await p.locator('#new-routine').click();
    await get('ルーチン名').fill('未保存の架空ルーチン');
    await click('このルーチンを追加');
    await p.getByText('未保存・対処', { exact: true }).waitFor();
    assert((await names()).includes('未保存の架空ルーチン'));
    assert.equal((await backup()).items.length, before.items.length + 1);
    await p.reload();
    await stable();
    assert(!(await names()).includes('未保存の架空ルーチン'));

    // Out-of-range flag in the real editor; undo/skip are not treated as predictions.
    await p.clock.setSystemTime(new Date('2029-01-01T10:00:00+09:00'));
    await p.locator('#new-routine').click();
    await get('休日の場合').selectOption('before');
    assert((await p.locator('.routine-editor .preview').innerText()).includes('祝日調整未確定'));
    await close();
    await p.locator('#guide').click();
    assert((await p.locator('#contents').innerText()).includes('1067件'));
    await close();

    // A user can do a future annual early, then change to daily without hiding months of work.
    const item = '架空：周期を変更';
    await p.locator('#new-routine').click();
    await get('ルーチン名').fill(item);
    await get('周期').selectOption('annual');
    await get('指定月').selectOption('4');
    await p.getByRole('radiogroup', { name: '指定日', exact: true }).getByRole('radio', { name: '1日', exact: true }).click();
    await click('このルーチンを追加');
    await stable();
    if (await p.locator('#waiting').getAttribute('aria-expanded') !== 'true') {
      await p.locator('#waiting').click();
    }
    const waiting = p.locator('#routine-waiting .routine-wait-row').filter({ hasText: item });
    await waiting.getByText('今すぐ復活').click();
    await p.getByLabel(item + 'を完了').click();
    await stable();
    await waiting.getByRole('button', { name: item, exact: true }).click();
    await get('周期').selectOption('daily');
    assert((await p.locator('.routine-editor .preview').innerText()).includes('2029-01-01'));
    await click('保存');
    await stable();
    await p.reload();
    await stable();
    assert((await names()).includes(item));
    assert.deepEqual({ net, errors }, { net: [], errors: [] });
    console.log('PASS', browser.version(), 'offline UI: six cycles/five colors, exact release, DnD/keyboard, restore/skip/undo, waiting 101, quota failure, range warning, zero network requests');
    await ctx.close();
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
