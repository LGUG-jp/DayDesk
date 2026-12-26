// Offline sticky note QA (#8).
// Optional: SCREENSHOT=docs/qa/note.png CHROMIUM_PATH=... node tests/browser/note.cjs
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const root = pathToFileURL(path.resolve(__dirname, '../../index.html')).href;
const launchOptions = {
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
};
const contextOptions = {
  viewport: { width: 1920, height: 1080 },
  timezoneId: 'Asia/Tokyo',
  locale: 'ja-JP',
  offline: true,
};

const stable = (p) => p.waitForFunction(
  () => !document.querySelector('main').inert &&
    document.querySelector('#storage').textContent === 'セーブ・ロード',
  undefined,
  { polling: 50 },
);
const geometry = (p) => p.locator('main .panel').evaluateAll(
  (es) => es.map((e) => [e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight]),
);
const clickBtn = (p, name) => p.getByRole('button', { name, exact: true }).click();
const closeDialog = (p) => p.locator('dialog form[method=dialog] button').click();

async function main() {
  const errors = [];
  const net = [];
  function observe(p) {
    p.setDefaultTimeout(5000);
    p.on('pageerror', (e) => errors.push(String(e)));
    p.on('request', (r) => {
      if (/^https?:/.test(r.url())) net.push(r.url());
    });
  }

  const b = await chromium.launch(launchOptions);
  try {
    const ctx = await b.newContext(contextOptions);
    try {
      const p = await ctx.newPage();
      observe(p);
      // Observe assignments to the mode selector, not unrelated handlers.
      await p.addInitScript(() => {
        let proto=HTMLSelectElement.prototype, descriptor;
        while(proto && !(descriptor=Object.getOwnPropertyDescriptor(proto,'onchange')))proto=Object.getPrototypeOf(proto);
        window.qaModeAssignments=0;
        Object.defineProperty(proto,'onchange',{...descriptor,set(value){
          if(this.id==='mode')window.qaModeAssignments++;
          descriptor.set.call(this,value);
        }});
      });
      await p.clock.install({ time: new Date('2026-12-22T08:28:00+09:00') });
      await p.clock.pauseAt(new Date('2026-12-22T08:29:00+09:00'));
      await p.goto(root);
      await stable(p);
      if (await p.locator('#welcome-dialog').count()) await p.locator('#welcome-start').click();
      assert.equal(await p.evaluate(()=>window.qaModeAssignments),1,'mode selector has one change owner');
      const originalGeom = await geometry(p);
      const note = p.locator('.note textarea');

      // 1. Ruled background scrolls locally with content; long text wraps inside memo.
      const styles = await note.evaluate((el) => ({
        attach: getComputedStyle(el).backgroundAttachment,
        wrap: getComputedStyle(el).overflowWrap,
      }));
      assert.equal(styles.attach, 'local', JSON.stringify(styles));
      assert.ok(['anywhere', 'break-word'].includes(styles.wrap), JSON.stringify(styles));

      // 2. Direct edit preserving newlines and blank lines, persisted after blur and reload.
      const multiline = '会議メモ\n\n・資料の差し替え\n・配布順の確認\n\n次の確認は木曜';
      await note.fill(multiline);
      await note.blur();
      await stable(p);
      await p.reload();
      await stable(p);
      assert.equal(await note.inputValue(), multiline);

      // 3. Simulated Japanese IME composition: no premature save during composition.
      await note.focus();
      await note.evaluate((el) => {
        el.setSelectionRange(el.value.length, el.value.length);
        el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
        el.value += '\nにほん';
        el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, data: 'にほん' }));
      });
      await p.clock.fastForward(300);
      assert.equal(await p.locator('#storage').textContent(), '保存中…');
      await note.evaluate((el) => {
        el.value = el.value.slice(0, -3) + '日本語変換テスト';
        el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '日本語変換テスト' }));
      });
      await stable(p);
      await p.reload();
      await stable(p);
      assert.ok((await note.inputValue()).endsWith('\n日本語変換テスト'));

      // 4. Rich-text paste strips HTML formatting and preserves newlines and blank lines.
      await note.focus();
      await note.evaluate((el) => {
        el.value = '';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await p.evaluate(() => {
        const el = document.querySelector('.note textarea');
        const dt = new DataTransfer();
        dt.setData('text/html', '<b>太字</b><br><br><span style="color:red">2行目</span>');
        dt.setData('text/plain', '太字\n\n2行目');
        const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
        el.dispatchEvent(ev);
        // Synthetic paste does not perform the browser's default action.
        if (!ev.defaultPrevented) {
          const text = dt.getData('text/plain');
          el.setRangeText(text, el.selectionStart, el.selectionEnd, 'end');
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
      });
      await note.blur();
      await stable(p);
      await p.reload();
      await stable(p);
      assert.equal(await note.inputValue(), '太字\n\n2行目');

      // 5. Full clear, reload, re-entry, reload.
      await note.fill('');
      await note.blur();
      await stable(p);
      await p.reload();
      await stable(p);
      assert.equal(await note.inputValue(), '');
      const reentered = '再入力の1行目\n\n再入力の3行目';
      await note.fill(reentered);
      await note.blur();
      await stable(p);
      await p.reload();
      await stable(p);
      assert.equal(await note.inputValue(), reentered);

      // 6. Keep cursor and focus through routine revival, clock tick and midnight.
      await p.locator('#new-routine').click();
      await p.getByLabel('ルーチン名', { exact: true }).fill('朝の点検');
      await p.getByLabel('周期', { exact: true }).selectOption('daily');
      await p.getByLabel('出現時刻', { exact: true }).fill('08:30');
      await clickBtn(p, 'このルーチンを追加');
      await stable(p);
      assert.ok(!(await p.locator('#routines .name').allTextContents()).includes('朝の点検'));

      await note.focus();
      await note.evaluate((el) => el.setSelectionRange(4, 4));
      // 08:29 -> 08:30, and the routine wakes up.
      await p.clock.fastForward(60_000);
      assert.ok((await p.locator('#routines .name').allTextContents()).includes('朝の点検'));
      const cursor = (el) => [document.activeElement === el, el.selectionStart, el.selectionEnd, el.value];
      assert.deepEqual(await note.evaluate(cursor), [true, 4, 4, reentered]);

      // 2026-12-22 08:30 -> 2026-12-23 00:05.
      await p.clock.fastForward(15 * 3600 * 1000 + 35 * 60 * 1000);
      assert.deepEqual(await note.evaluate(cursor), [true, 4, 4, reentered]);
      await stable(p);
      await p.reload();
      await stable(p);
      assert.equal(await note.inputValue(), reentered);

      // 7. CRLF JSON restore does not jump cursor on subsequent render.
      await p.locator('#storage').click();
      const [dl] = await Promise.all([p.waitForEvent('download'), clickBtn(p, 'セーブデータ(JSON)を保存')]);
      const exported = JSON.parse(await fs.readFile(await dl.path(), 'utf8'));
      exported.note = 'CRLF行1\r\n\r\nCRLF行3';
      await p.getByLabel('ロードするデータ(JSON)を選択').setInputFiles({
        name: 'crlf.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(exported)),
      });
      await clickBtn(p, '全件を置き換える');
      await p.getByText('復元しました。', { exact: true }).waitFor();
      await closeDialog(p);
      await stable(p);
      await note.focus();
      await note.evaluate((el) => el.setSelectionRange(3, 3));
      await p.clock.fastForward(60_000);
      assert.deepEqual(await note.evaluate((el) =>
        [document.activeElement === el, el.selectionStart, el.selectionEnd]), [true, 3, 3]);

      // Merely leaving an unedited CRLF note must not invalidate another tab's revision.
      await stable(p);
      const other = await ctx.newPage();
      observe(other);
      try {
        await other.clock.install({ time: new Date('2026-12-23T00:06:00+09:00') });
        await other.goto(root);
        await stable(other);
        const otherNote = other.getByRole('textbox', { name: 'メモ', exact: true });
        assert.equal(await otherNote.inputValue(), 'CRLF行1\n\nCRLF行3');
        await note.focus();
        await note.blur();
        await stable(p);

        // Cancelled IME conversion (Escape) must also preserve the storage generation.
        await note.focus();
        await note.evaluate((el) => {
          const original = el.value;
          el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
          el.value += 'にほん';
          el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, data: 'にほん' }));
          el.value = original;
          el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, data: '' }));
          el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '' }));
        });
        await stable(p);
        await note.blur();
        await stable(p);
        assert.equal(await note.inputValue(), 'CRLF行1\n\nCRLF行3');
        await otherNote.fill('他タブで追記したメモ');
        await otherNote.blur();
        await other.waitForFunction(
          () => document.querySelector('#storage').textContent !== '保存中…',
          undefined, { polling: 50 },
        );
        assert.equal(await other.locator('#storage').textContent(), 'セーブ・ロード',
          await other.locator('#storage').getAttribute('title'));
      } finally {
        await other.close();
      }
      await p.reload();
      await stable(p);
      assert.equal(await note.inputValue(), '他タブで追記したメモ');

      // 8. 100 lines + long unbroken URL: wrap and scroll internally, fixed five-card geometry.
      const longLines = [
        ...Array.from({ length: 99 }, (_, i) =>
          `${String(i + 1).padStart(3, '0')}行目：定例連絡と確認事項のメモ`),
        'https://example.invalid/' + 'segment-'.repeat(20),
      ].join('\n');
      await note.fill(longLines);
      await note.blur();
      await stable(p);
      assert.deepEqual(await geometry(p), originalGeom);
      const metrics = await note.evaluate((el) => ({
        sh: el.scrollHeight, ch: el.clientHeight, sw: el.scrollWidth, cw: el.clientWidth,
      }));
      assert.ok(metrics.sh > metrics.ch, JSON.stringify(metrics));
      assert.ok(metrics.sw <= metrics.cw, JSON.stringify(metrics));

      await p.setViewportSize({ width: 1536, height: 720 });
      const geom720Full = await geometry(p);
      await note.fill('');
      assert.deepEqual(await geometry(p), geom720Full);
      await note.fill(longLines);
      await note.blur();
      await stable(p);
      assert.deepEqual(await geometry(p), geom720Full);
      await p.setViewportSize({ width: 1920, height: 1080 });

      // 9. The settings switch and header shortcut separate both the memo and unsent task drafts.
      const quick = p.locator('#add input');
      await quick.fill('個人用の架空下書き');
      await p.locator('#guide').click();
      assert.equal(await p.locator('#contents .settings-section').count(), 2, 'personal settings has two grouped sections');
      assert.equal(await p.locator('#contents .settings-toggle').count(), 3, 'personal settings renders toggle switches');
      assert.equal(await p.locator('#contents .settings-link').count(), 2, 'personal settings renders tool link rows');
      assert.equal(await p.locator('#contents .settings-footer').count(), 1, 'personal settings renders holiday footer');
      // Every visible label must also work as the accessible name for voice/keyboard users.
      const themeName = async () => {
        const row = p.locator('#contents .settings-row').filter({ has: p.getByLabel('重さのテーマ', { exact: true }) });
        const title = await row.locator('.settings-row-title').innerText();
        assert.equal(await row.getByRole('combobox', { name: title, exact: true }).count(), 1);
      };
      await themeName();
      // Moving upwards through a short viewport must never hide a focused control behind the title.
      for (const viewport of [{ width: 320, height: 480 }, { width: 390, height: 640 }]) {
        await p.setViewportSize(viewport);
        await p.locator('#mode').focus();
        for (let i = 0; i < 7; i += 1) {
          const visible = await p.evaluate(() => {
            const e = document.activeElement, r = e.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return e.closest('.settings-panel') !== null && e.contains(hit);
          });
          assert.ok(visible, 'focused settings control must be visible at ' + viewport.width + 'px, step ' + i);
          if (i < 6) await p.keyboard.press('Shift+Tab');
        }
      }
      await p.setViewportSize({ width: 1920, height: 1080 });
      await p.locator('#mode').focus();
      await p.keyboard.press('ArrowUp');
      assert.equal(await p.evaluate(() => document.querySelector('dialog').open), true, 'mode keyboard change keeps settings open');
      assert.equal(await p.evaluate(() => document.activeElement?.id), 'mode', 'mode keyboard change keeps focus on #mode');
      const sampleLayout = await p.evaluate(() => {
        const notice = document.querySelector('#contents .settings-notice');
        const row = document.querySelector('#contents .settings-row');
        if (!notice || !row) return null;
        return {
          display: getComputedStyle(row).display,
          noticeBottom: notice.getBoundingClientRect().bottom,
          rowTop: row.getBoundingClientRect().top,
        };
      });
      await themeName();
      assert.ok(sampleLayout, 'sample settings renders notice and row');
      assert.equal(sampleLayout.display, 'flex', 'sample weight theme row uses flex layout');
      assert.ok(sampleLayout.rowTop >= sampleLayout.noticeBottom - 1, 'sample weight theme row sits below notice');
      await p.locator('#mode').selectOption({ index: 0 });
      assert.equal(await p.evaluate(() => document.querySelector('dialog').open), true);
      assert.equal(await p.evaluate(() => document.activeElement?.id), 'mode');
      await closeDialog(p);
      assert.ok((await note.inputValue()).includes('水曜の会議は第2会議室'));
      assert.equal(await quick.inputValue(), '', 'personal draft must not appear in a sample');
      await quick.fill('見本にだけ入力した架空下書き');
      await p.locator('#guide').click();
      await p.locator('#mode').selectOption('empty');
      assert.equal(await p.locator('#tasks .name').count(),0);
      assert.equal(await quick.inputValue(),'');
      assert.equal(await p.evaluate(()=>document.activeElement.id),'mode');
      await p.locator('#mode').selectOption('many');
      assert.equal(await p.locator('#tasks .name').count(),100);
      assert.equal(await p.evaluate(()=>document.activeElement.id),'mode');
      await p.locator('#mode').selectOption('long');
      assert.ok((await p.locator('#tasks .name').first().textContent()).length>30);
      assert.equal(await p.evaluate(()=>document.activeElement.id),'mode');
      await p.locator('#mode').selectOption('many');
      await closeDialog(p);
      assert.equal(await quick.inputValue(), '', 'changing sample resets its draft');
      await quick.fill('架空の見本用タスク');
      await quick.press('Enter');
      assert.equal(await p.locator('#tasks .name').last().textContent(), '架空の見本用タスク');
      await quick.fill('個人用に持ち込まない見本の下書き');
      await p.locator('#mode-exit').focus();
      await p.keyboard.press('Enter');
      assert.equal(await quick.inputValue(), '個人用の架空下書き', 'return restores only personal draft');
      assert.equal(await p.locator('#tasks .name').count(), 0, 'sample task was not persisted');
      assert.equal(await p.evaluate(() => document.activeElement.id), 'guide', 'return shortcut restores keyboard focus');
      assert.equal(await note.inputValue(), longLines);
      await p.reload();await stable(p);
      assert.equal(await note.inputValue(),longLines);
      assert.equal(await p.locator('#tasks .name').count(),0);
      assert.equal(await p.locator('#mode-exit').isHidden(),true);
      assert.equal(await p.evaluate(()=>window.qaModeAssignments),1);

      // 10. Optional screenshot with clean synthetic memo content.
      if (process.env.SCREENSHOT) {
        const sampleMemo = '今週の連絡メモ\n\n'
          + '・火曜 14:00 定例会の配布資料を確認\n'
          + '・備品発注リストの予備数をチェック\n\n'
          + '来週の予定メモ\n'
          + '・掲示板の案内文を見直す\n'
          + '・新年度スケジュールの下書きを作る';
        await note.fill(sampleMemo);
        await note.blur();
        await stable(p);
        await note.evaluate((el) => { el.scrollTop = 0; });
        await p.screenshot({ path: process.env.SCREENSHOT });
      }
    } finally {
      await ctx.close();
    }
  } finally {
    await b.close();
  }

  // 11. Storage denied -> copyable memo -> recovery -> retry and reload.
  const td = await fs.mkdtemp(path.join(os.tmpdir(), 'taskpalette-note-'));
  try {
    const ctx2 = await chromium.launchPersistentContext(td, { ...launchOptions, ...contextOptions });
    try {
      const p2 = await ctx2.newPage();
      observe(p2);
      await p2.addInitScript(() => {
        const idbGet = Object.getOwnPropertyDescriptor(window, 'indexedDB').get;
        // The recovery flag survives this test tab's reload. Use one init script,
        // so the order of multiple addInitScript calls cannot affect the result.
        window.__allowIdb = window.name === 'taskpalette-note-storage-restored';
        Object.defineProperty(window, 'indexedDB', {
          configurable: true,
          get() {
            if (!window.__allowIdb) throw new DOMException('Denied', 'SecurityError');
            return idbGet.call(window);
          },
        });
      });
      await p2.goto(root);
      await p2.waitForFunction(() =>
        !document.querySelector('main').inert &&
        document.querySelector('#storage').textContent === '未保存・対処');
      if (await p2.locator('#welcome-dialog').count()) await p2.locator('#welcome-start').click();
      const n2 = p2.locator('.note textarea');
      const deniedText = '保存拒否中のメモ\n\nコピーして退避可能';
      await n2.fill(deniedText);
      const selected = await n2.evaluate((el) => {
        el.focus();
        el.select();
        return el.value.slice(el.selectionStart, el.selectionEnd);
      });
      assert.equal(selected, deniedText);

      // Storage recovers; retry saves cleanly.
      await p2.evaluate(() => {
        window.name = 'taskpalette-note-storage-restored';
        window.__allowIdb = true;
      });
      await p2.locator('#storage').click();
      await clickBtn(p2, '保存を再試行');
      await p2.getByText('端末内に保存済み', { exact: true }).waitFor();
      await closeDialog(p2);
      await stable(p2);

      await p2.reload();
      await stable(p2);
      assert.equal(await n2.inputValue(), deniedText);
    } finally {
      await ctx2.close();
    }
  } finally {
    await fs.rm(td, { recursive: true, force: true });
  }

  assert.deepEqual(errors, []);
  assert.deepEqual(net, []);
  console.log('PASS note.cjs (#8 sticky note: IME, paste, clear/re-entry, cursor stability, midnight, 100 lines, denied->retry)');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
