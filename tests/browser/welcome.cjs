// #39: 初回チュートリアル・ウェルカム画面のブラウザQA。
// すべて架空データ・一時プロファイルのみ使用。外部通信ゼロを確認する。
// CHROMIUM_PATH=... [SCREENSHOT_DIR=...] node tests/browser/welcome.cjs
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '../..');
const fileUrl = pathToFileURL(path.join(root, 'index.html')).href;
const prefix = '/qa/welcome-sub/';
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

let failWaveMotionOnce = false;
const httpRequests = [];

async function serve(req, res) {
  const u = new URL(req.url, 'http://127.0.0.1');
  httpRequests.push(u.pathname);
  try {
    const pathname = decodeURIComponent(u.pathname);
    if (!pathname.startsWith(prefix)) throw Error('outside prefix');
    const relative = pathname.slice(prefix.length) || 'index.html';
    if (
      !/^(?:index\.html|(?:assets|css|js)\/[a-zA-Z0-9_./-]+)$/.test(relative) ||
      relative.split('/').some((part) => !part || part === '.' || part === '..')
    ) {
      throw Error('invalid');
    }
    if (failWaveMotionOnce && relative === 'assets/welcome/piyochiku-wave.webp') {
      failWaveMotionOnce = false;
      res.writeHead(404).end();
      return;
    }
    const body = await fs.readFile(path.join(root, relative));
    res
      .writeHead(200, {
        'Content-Type': mime[path.extname(relative)] || 'application/octet-stream',
        'Content-Length': body.length,
      })
      .end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404).end();
  }
}

async function waitBoot(page) {
  await page.waitForFunction(() => !document.querySelector('main').inert);
}

async function waitSaved(page) {
  await page.waitForFunction(
    () =>
      !document.querySelector('main').inert &&
      document.querySelector('#storage').textContent === '保存・復元',
  );
}

async function assertWaveLoaded(page, expectedMode, expectedFile) {
  const frame = page.locator('#welcome-dialog .welcome-mascot');
  await page.waitForFunction(
    (mode) =>
      document.querySelector('#welcome-dialog .welcome-mascot')?.dataset.welcomeMedia === mode,
    expectedMode,
  );
  const img = frame.locator('img');
  const info = await img.evaluate(async (el) => {
    await el.decode();
    return {
      src: el.getAttribute('src'),
      complete: el.complete,
      naturalWidth: el.naturalWidth,
      naturalHeight: el.naturalHeight,
    };
  });
  assert.equal(info.complete, true);
  assert.equal(info.naturalWidth, 320);
  assert.equal(info.naturalHeight, 320);
  assert.equal(info.src, 'assets/welcome/' + expectedFile);
}

async function main() {
  const shots = process.env.SCREENSHOT_DIR || '';
  const work = await fs.mkdtemp(path.join(os.tmpdir(), 'taskpalette-welcome-'));
  const errors = [];
  const external = [];
  let server;
  let browser;
  let ctx;

  const launchArgs = ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'];
  const executablePath = process.env.CHROMIUM_PATH || undefined;

  async function launchPersistent(name, extra = {}) {
    const dir = path.join(work, name);
    await fs.mkdir(dir, { recursive: true });
    const context = await chromium.launchPersistentContext(dir, {
      executablePath,
      args: launchArgs,
      viewport: { width: 1920, height: 1080 },
      locale: 'ja-JP',
      timezoneId: 'Asia/Tokyo',
      acceptDownloads: true,
      reducedMotion: 'no-preference',
      ...extra,
    });
    await context.route(/^https?:\/\//, (route) => {
      const u = route.request().url();
      if (server && u.startsWith(`http://127.0.0.1:${server.address().port}${prefix}`)) {
        return route.continue();
      }
      external.push(u);
      return route.abort();
    });
    return context;
  }

  function attachListeners(page) {
    page.setDefaultTimeout(8000);
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !/Failed to load resource: the server responded with a status of 404/.test(msg.text())) {
        errors.push(msg.text());
      }
    });
  }

  try {
    server = http.createServer(serve);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const httpUrl = `http://127.0.0.1:${server.address().port}${prefix}index.html`;
    const httpDirUrl = `http://127.0.0.1:${server.address().port}${prefix}`;

    // 1. file: 直接起動（オフライン）— 初回自動表示・フルHDスクロールなし・動画/静止画切替・「さっそく始める！」閉じ・再起動後非表示
    ctx = await launchPersistent('file-main', { offline: true });
    let p = await ctx.newPage();
    attachListeners(p);
    await p.goto(fileUrl);
    await waitSaved(p);

    const dialog = p.locator('#welcome-dialog');
    await dialog.waitFor({ state: 'visible' });
    assert.equal(await dialog.getAttribute('aria-labelledby'), 'welcome-title');
    assert.equal(await p.locator('#welcome-title').textContent(), 'TaskPaletteへようこそ！');
    assert.equal(await p.locator('#welcome-dialog .welcome-feature-item').count(), 5);
    const bodyText = await dialog.innerText();
    assert.match(bodyText, /今日のタスク/);
    assert.match(bodyText, /ルーチン/);
    assert.match(bodyText, /付箋メモ/);
    assert.match(bodyText, /カウントダウン/);
    assert.match(bodyText, /今日の完了/);
    assert.match(bodyText, /データはこのブラウザに保存されます。/);
    assert.match(bodyText, /保存・復元/);
    assert.match(bodyText, /JSON/);
    assert.doesNotMatch(bodyText, /経験値|成長するよ|レベルアップ/);

    await assertWaveLoaded(p, 'motion', 'piyochiku-wave.webp');

    // フルHD (1920x1080・100%) でスクロールなし・ボタンがビューポート内に収まること
    const fit1080 = await p.evaluate(() => {
      const d = document.querySelector('#welcome-dialog');
      const rect = d.getBoundingClientRect();
      const startRect = document.querySelector('#welcome-start').getBoundingClientRect();
      const closeRect = document.querySelector('#welcome-close').getBoundingClientRect();
      return {
        scrollHeight: d.scrollHeight,
        clientHeight: d.clientHeight,
        scrollWidth: d.scrollWidth,
        clientWidth: d.clientWidth,
        width: rect.width,
        height: rect.height,
        startBottom: startRect.bottom,
        closeTop: closeRect.top,
        vh: window.innerHeight,
        vw: window.innerWidth,
      };
    });
    assert(
      fit1080.scrollHeight <= fit1080.clientHeight + 1,
      `1920x1080 must fit without vertical scroll: ${JSON.stringify(fit1080)}`,
    );
    assert(
      fit1080.scrollWidth <= fit1080.clientWidth + 1,
      `1920x1080 must fit without horizontal scroll: ${JSON.stringify(fit1080)}`,
    );
    assert(fit1080.startBottom <= fit1080.vh && fit1080.closeTop >= 0);

    if (shots) {
      await fs.mkdir(shots, { recursive: true });
      await p.waitForTimeout(250);
      await p.screenshot({ path: path.join(shots, 'welcome-1080.png') });
    }

    // 実行中の OS 動きを減らす設定への切り替えで静止画へ切り替わること
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await assertWaveLoaded(p, 'still', 'piyochiku-wave-still.webp');
    if (shots) {
      await p.screenshot({ path: path.join(shots, 'welcome-reduced.png') });
    }
    await p.emulateMedia({ reducedMotion: 'no-preference' });
    await assertWaveLoaded(p, 'motion', 'piyochiku-wave.webp');

    // キーボードフォーカストラップ（Tab / Shift+Tab 循環）
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'welcome-start');
    await p.keyboard.press('Tab');
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'welcome-close');
    await p.keyboard.press('Tab');
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'welcome-start');
    await p.keyboard.press('Shift+Tab');
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'welcome-close');
    await p.keyboard.press('Shift+Tab');
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'welcome-start');

    // 「さっそく始める！」で閉じる → DOM除去・#add input へフォーカス移動
    await p.locator('#welcome-start').click();
    assert.equal(await p.locator('#welcome-dialog').count(), 0);
    assert.equal(await p.evaluate(() => document.documentElement.hasAttribute('data-welcome-open')), false);
    assert.equal(
      await p.evaluate(() => document.activeElement === document.querySelector('#add input')),
      true,
      'auto-welcome close moves focus to quick task input',
    );

    // そのままタスク入力して Enter で登録できる
    await p.keyboard.type('架空の最初のタスク');
    await p.keyboard.press('Enter');
    await waitSaved(p);
    assert.equal(await p.locator('#tasks .entry').count(), 1);

    // 再読込およびブラウザプロセス再起動後は自動表示しない
    await p.reload();
    await waitSaved(p);
    assert.equal(await p.locator('#welcome-dialog').count(), 0);
    await ctx.close();

    ctx = await launchPersistent('file-main', { offline: true });
    p = await ctx.newPage();
    attachListeners(p);
    await p.goto(fileUrl);
    await waitSaved(p);
    assert.equal(await p.locator('#welcome-dialog').count(), 0);

    // 「？」ボタン（読み上げ名「使い方を見る」）からキーボードで再表示・Escで閉じる・元ボタンへフォーカス復帰
    const helpBtn = p.getByRole('button', { name: '使い方を見る', exact: true });
    assert.equal(await helpBtn.textContent(), '？');
    const headerAlign = await p.evaluate(() => {
      const h = document.querySelector('#help').getBoundingClientRect();
      const g = document.querySelector('#guide').getBoundingClientRect();
      return { helpHeight: h.height, guideHeight: g.height, diff: Math.abs(h.height - g.height) };
    });
    assert(headerAlign.diff <= 2, `header #help and #guide heights must align: ${JSON.stringify(headerAlign)}`);
    if (shots) {
      await p.screenshot({ path: path.join(shots, 'welcome-closed.png') });
    }
    await helpBtn.focus();
    await p.keyboard.press('Enter');
    await p.locator('#welcome-dialog').waitFor({ state: 'visible' });
    assert.equal(await p.evaluate(() => document.documentElement.dataset.welcomeOpen), 'true');
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('#welcome-dialog').count(), 0);
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'help');

    // 見本モードでも「？」から再表示して×ボタンで閉じられる
    await p.locator('#guide').click();
    await p.locator('#mode').selectOption({ label: '見本：標準（保存なし）' });
    await p.locator('dialog form[method=dialog] button').click();
    await helpBtn.click();
    await p.locator('#welcome-dialog').waitFor({ state: 'visible' });
    await p.locator('#welcome-close').click();
    assert.equal(await p.locator('#welcome-dialog').count(), 0);
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'help');
    await p.locator('#mode-exit').click();
    await waitSaved(p);

    // JSONバックアップにウェルカム状態が混入しないこと＆復元しても表示済みが巻き戻らないこと
    await p.locator('#storage').click();
    const [dl] = await Promise.all([
      p.waitForEvent('download'),
      p.getByRole('button', { name: 'JSONを書き出す', exact: true }).click(),
    ]);
    const exported = JSON.parse(await fs.readFile(await dl.path(), 'utf8'));
    assert.doesNotMatch(JSON.stringify(exported), /welcome/i);
    // 空データで復元して再読込してもウェルカムは自動再表示されない
    const emptyDoc = await p.evaluate(() => PaletteData.empty());
    await p.getByLabel('復元するJSON').setInputFiles({
      name: 'empty.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(emptyDoc)),
    });
    await p.getByRole('button', { name: '全件を置き換える', exact: true }).click();
    await p.getByText('復元しました。', { exact: true }).waitFor();
    await p.locator('dialog form[method=dialog] button').click();
    await waitSaved(p);
    await p.reload();
    await waitSaved(p);
    assert.equal(await p.locator('#welcome-dialog').count(), 0);

    // 拡大表示（200%相当の 960x540 および極小 640x480）での操作性・スクロール到達確認
    await p.setViewportSize({ width: 960, height: 540 });
    await helpBtn.click();
    await p.locator('#welcome-dialog').waitFor({ state: 'visible' });
    const zoom960 = await p.evaluate(() => {
      const d = document.querySelector('#welcome-dialog');
      return { scrollTop: d.scrollTop, scrollHeight: d.scrollHeight, clientHeight: d.clientHeight, scrollWidth: d.scrollWidth, clientWidth: d.clientWidth };
    });
    assert.equal(zoom960.scrollTop, 0, 'zoomed modal opens scrolled to top');
    assert(zoom960.scrollWidth <= zoom960.clientWidth + 1, 'no horizontal overflow at 960x540');
    if (shots) {
      await p.waitForTimeout(260);
      await p.screenshot({ path: path.join(shots, 'welcome-zoom200.png') });
    }
    await p.locator('#welcome-start').scrollIntoViewIfNeeded();
    await p.locator('#welcome-start').click();
    assert.equal(await p.locator('#welcome-dialog').count(), 0);

    await p.setViewportSize({ width: 640, height: 480 });
    await helpBtn.click();
    await p.locator('#welcome-dialog').waitFor({ state: 'visible' });
    const zoom640 = await p.evaluate(() => {
      const d = document.querySelector('#welcome-dialog');
      return { scrollTop: d.scrollTop, scrollHeight: d.scrollHeight, clientHeight: d.clientHeight, scrollWidth: d.scrollWidth, clientWidth: d.clientWidth };
    });
    assert.equal(zoom640.scrollTop, 0);
    assert(zoom640.scrollWidth <= zoom640.clientWidth + 1, 'no horizontal overflow at 640x480');
    await p.locator('#welcome-start').scrollIntoViewIfNeeded();
    await p.locator('#welcome-start').click();
    assert.equal(await p.locator('#welcome-dialog').count(), 0);
    await ctx.close();

    // 2. 既存利用者（IndexedDB に既存業務データあり・localStorage に既読なし）にも導入後一度だけ自動表示、×ボタンで閉じて次回非表示
    ctx = await launchPersistent('existing-user', { offline: true });
    p = await ctx.newPage();
    attachListeners(p);
    await p.goto(fileUrl);
    await waitSaved(p);
    await p.locator('#welcome-start').click();
    await p.locator('#add input').fill('既存利用者の架空タスク');
    await p.locator('#add input').press('Enter');
    await waitSaved(p);
    await p.evaluate(() => {
      localStorage.removeItem('TaskPalette-welcome-seen:' + location.pathname.replace(/\/index\.html$/i, '/'));
    });
    await p.reload();
    await waitSaved(p);
    await p.locator('#welcome-dialog').waitFor({ state: 'visible' });
    await p.locator('#welcome-close').click();
    assert.equal(await p.locator('#welcome-dialog').count(), 0);
    assert.equal(await p.locator('#tasks .entry').count(), 1);
    await p.reload();
    await waitSaved(p);
    assert.equal(await p.locator('#welcome-dialog').count(), 0);
    await ctx.close();

    // 3. HTTP サブディレクトリ配信 — Esc 閉じ、ディレクトリURL同一保存先、2回目以降の不要画像未読込、動画404時静止画フォールバック、#13連携フック
    ctx = await launchPersistent('http-sub');
    p = await ctx.newPage();
    attachListeners(p);
    httpRequests.length = 0;
    await p.goto(httpUrl);
    await waitSaved(p);
    await p.locator('#welcome-dialog').waitFor({ state: 'visible' });
    await assertWaveLoaded(p, 'motion', 'piyochiku-wave.webp');
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('#welcome-dialog').count(), 0);

    // index.html なしのディレクトリURLでも同一保存先として2回目は自動表示せず、wave画像もリクエストしない
    httpRequests.length = 0;
    await p.goto(httpDirUrl);
    await waitSaved(p);
    assert.equal(await p.locator('#welcome-dialog').count(), 0);
    assert.equal(
      httpRequests.some((r) => r.includes('assets/welcome/')),
      false,
      'must not fetch welcome assets when modal is not opened',
    );

    // 動画WebPの読込失敗時は静止画へフォールバックすること
    failWaveMotionOnce = true;
    await p.getByRole('button', { name: '使い方を見る', exact: true }).click();
    await p.locator('#welcome-dialog').waitFor({ state: 'visible' });
    await assertWaveLoaded(p, 'still', 'piyochiku-wave-still.webp');
    await p.locator('#welcome-close').click();

    // #13 連携・重複防止フック確認（既存保存ダイアログ展開中・data-palette-overlay・registerBlocker・Space起動→Enter閉じ）
    await p.locator('#storage').click();
    const blockedByStorageDialog = await p.evaluate(() => {
      localStorage.removeItem('TaskPalette-welcome-seen:' + location.pathname.replace(/\/index\.html$/i, '/'));
      return PaletteWelcome.maybeAutoOpen();
    });
    assert.equal(blockedByStorageDialog, false, 'must not overlap open storage dialog');
    await p.locator('dialog form[method=dialog] button').click();

    const hookResult = await p.evaluate(() => {
      const events = [];
      const offState = PaletteWelcome.onStateChange((d) => events.push(d));
      localStorage.removeItem('TaskPalette-welcome-seen:' + location.pathname.replace(/\/index\.html$/i, '/'));
      // ブロッカー登録中は自動表示を抑制する
      const freshStateBlocked = (() => {
        const offBlock = PaletteWelcome.registerBlocker('growth-hint', () => true);
        const opened = PaletteWelcome.maybeAutoOpen();
        offBlock();
        return opened;
      })();
      // DOM 属性規約による重複防止
      const overlayNode = document.createElement('div');
      overlayNode.dataset.paletteOverlay = 'active';
      document.body.append(overlayNode);
      const blockedByAttr = PaletteWelcome.maybeAutoOpen();
      overlayNode.remove();
      // 将来 #13 有効化時の表示拡張
      PaletteWelcome.configure({ isGrowthGuideEnabled: () => true });
      const openedManual = PaletteWelcome.open({ manual: true });
      const subText = document.querySelector('.welcome-feature-subnote')?.textContent || '';
      const isOpenNow = PaletteWelcome.isOpen();
      PaletteWelcome.close('api');
      PaletteWelcome.configure({ isGrowthGuideEnabled: () => false });
      offState();
      return { freshStateBlocked, blockedByAttr, openedManual, subText, isOpenNow, events };
    });
    assert.equal(hookResult.freshStateBlocked, false);
    assert.equal(hookResult.blockedByAttr, false);
    assert.equal(hookResult.openedManual, true);
    assert.equal(
      hookResult.subText,
      '仕事を完了すると経験値が貯まり、ぴよちくが成長するよ！',
    );
    assert.equal(hookResult.isOpenNow, true);
    assert.equal(hookResult.events.length, 2);
    assert.equal(hookResult.events[0].open, true);
    assert.equal(hookResult.events[1].open, false);

    // Space キーで「？」を開き、Enter で「さっそく始める！」を閉じて元のボタンにフォーカスが戻ること
    const httpHelpBtn = p.getByRole('button', { name: '使い方を見る', exact: true });
    await httpHelpBtn.focus();
    await p.keyboard.press('Space');
    await p.locator('#welcome-dialog').waitFor({ state: 'visible' });
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'welcome-start');
    await p.keyboard.press('Enter');
    assert.equal(await p.locator('#welcome-dialog').count(), 0);
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'help');
    await ctx.close();

    // 4. 保存不可環境（localStorage・indexedDB ともに SecurityError）での挙動（file: と HTTP の両方）
    browser = await chromium.launch({ executablePath, args: launchArgs });
    for (const [label, targetUrl, offline] of [
      ['file:', fileUrl, true],
      ['HTTP subdirectory', httpUrl, false],
    ]) {
      const blockedCtx = await browser.newContext({
        viewport: { width: 1920, height: 1080 },
        locale: 'ja-JP',
        timezoneId: 'Asia/Tokyo',
        offline,
      });
      const bp = await blockedCtx.newPage();
      attachListeners(bp);
      await bp.addInitScript(() => {
        Object.defineProperty(window, 'localStorage', {
          get() {
            throw new DOMException('denied', 'SecurityError');
          },
        });
        Object.defineProperty(window, 'indexedDB', {
          get() {
            throw new DOMException('denied', 'SecurityError');
          },
        });
      });
      await bp.goto(targetUrl);
      await waitBoot(bp);
      await bp.locator('#welcome-dialog').waitFor({ state: 'visible' });
      await bp.locator('#welcome-start').click();
      assert.equal(await bp.locator('#welcome-dialog').count(), 0, `${label}: modal must close even when storage is unavailable`);

      // 同じ画面内で操作やイベントが起きても繰り返し開かない
      await bp.locator('#add input').fill('保存不可環境の架空タスク');
      await bp.locator('#add input').press('Enter');
      assert.equal(await bp.locator('#tasks .entry').count(), 1);
      await bp.locator('#guide').click();
      await bp.locator('#mode').selectOption({ label: '見本：標準（保存なし）' });
      await bp.locator('dialog form[method=dialog] button').click();
      await bp.locator('#mode-exit').click();
      await bp.evaluate(() => {
        window.dispatchEvent(new Event('focus'));
        window.dispatchEvent(new Event('pageshow'));
        document.dispatchEvent(new Event('visibilitychange'));
        PaletteWelcome.maybeAutoOpen();
      });
      assert.equal(await bp.locator('#welcome-dialog').count(), 0, `${label}: must not reopen automatically in same session`);

      // 手動再表示は可能
      await bp.getByRole('button', { name: '使い方を見る', exact: true }).click();
      await bp.locator('#welcome-dialog').waitFor({ state: 'visible' });
      await bp.keyboard.press('Escape');
      assert.equal(await bp.locator('#welcome-dialog').count(), 0);
      await blockedCtx.close();
    }

    assert.deepEqual(errors, [], 'no console or page errors');
    assert.deepEqual(external, [], 'no external network requests');
    console.log(
      'PASS #39 welcome QA: auto-open, restart suppression, existing-user first show, 3 close methods, focus trap & return, reduced-motion & 404 fallback, 1080p fit & zoom scroll, JSON isolation, storage-denied (file/HTTP), #13 hooks, offline zero external traffic',
    );
  } finally {
    await ctx?.close();
    await browser?.close();
    if (server?.listening) {
      await new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      });
    }
    await fs.rm(work, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
