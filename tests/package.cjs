'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { zipSync, unzipSync } = require('fflate');
const { collectInputs } = require('../scripts/package-inputs.cjs');
const { build, validateArchive } = require('../scripts/package.cjs');
const root = path.resolve(__dirname, '..');
const digest = data => createHash('sha256').update(data).digest('hex');

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'TaskPalette-pack-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  // Only shipped source, never the developer's dist, browser profile, or JSON backups.
  for (const name of [...collectInputs(root), '.gitignore']) {
    await fs.mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await fs.copyFile(path.join(root, name), path.join(dir, name));
  }
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], { stdio: 'pipe', encoding: 'utf8' }).trim();
  git('init', '--quiet');
  git('add', '.');
  git('-c', 'user.name=Packaging QA', '-c', 'user.email=qa@example.invalid', '-c', 'commit.gpgSign=false', 'commit', '--quiet', '-m', 'synthetic fixture');
  return {dir, commit: git('rev-parse', 'HEAD')};
}

test('配布ZIPの公開、読み戻し、正常品を残さない失敗、クリーンな再生成', async t => {
  const {dir, commit} = await fixture(t);
  const dest = path.join(dir, 'dist'), zip = path.join(dest, 'TaskPalette.zip');
  const manifest = path.join(dest, 'TaskPalette.manifest.json');
  const names = collectInputs(dir);
  const result = await build(dir);
  assert.deepEqual(result.source, {commit, dirty: false});
  const initial = await fs.readFile(zip);
  assert.equal(result.zipBytes, initial.length);
  assert.equal(result.sha256, digest(initial));
  assert.deepEqual(JSON.parse(await fs.readFile(manifest, 'utf8')), result);
  const expanded = unzipSync(initial);
  assert.deepEqual(Object.keys(expanded).sort(), names);
  assert.equal(result.fileCount, names.length);
  assert.equal(result.uncompressedBytes, Object.values(expanded).reduce((s, b) => s + b.length, 0));
  for (const file of result.files) {
    assert.equal(file.sha256, digest(await fs.readFile(path.join(dir, file.path))));
    assert.equal(file.sha256, digest(expanded[file.path]));
  }
  assert.ok(names.includes('index.html') && names.includes('docs/holidays.md'));
  assert.match(Buffer.from(expanded['LICENSE']).toString(), /MIT License[\s\S]*LGUG - Local Government Underground contributors/);
  const notice = Buffer.from(expanded['NOTICE.txt']).toString();
  assert.match(notice, /ぴよちく/);
  assert.match(notice, /公共データ利用規約第1.0版/);
  assert.ok(notice.includes('docs/holidays.md'));
  assert.equal(names.filter(x => x.startsWith('assets/icons/event-')).length, 80);
  assert.equal(names.filter(x => x.startsWith('assets/completion/')).length, 11);
  assert.equal(names.filter(x => x.startsWith('assets/welcome/')).length, 2);
  assert.equal(names.filter(x => x.startsWith('assets/growth/')).length, 11);

  await t.test('旧生成物、未登録の資料・架空の利用者バックアップを取り込まない', async () => {
    await fs.writeFile(path.join(dest, 'obsolete.txt'), 'old staging residue');
    await fs.writeFile(path.join(dir, 'docs', 'qa.txt'), 'not distributed');
    await fs.writeFile(path.join(dir, 'synthetic-backup.json'), '{"fake":true}');
    await fs.writeFile(zip, 'old archive contents');
    const next = await build(dir);
    assert.equal(next.source.dirty, true);
    assert.equal(next.sha256, result.sha256);
    assert.deepEqual(initial, await fs.readFile(zip));
  });

  await t.test('許可リスト外のファイルを実行領域で検出したら旧正常ZIPも公開しない', async () => {
    const extra = path.join(dir, 'assets/icons/unlisted.png');
    await fs.writeFile(extra, 'synthetic');
    await assert.rejects(build(dir), /未承認/);
    await assert.rejects(fs.stat(zip), {code:'ENOENT'});
    await assert.rejects(fs.stat(manifest), {code:'ENOENT'});
    await fs.unlink(extra);
  });

  await t.test('静止画欠損、HTML/CSSの未解決参照、壊れた動的台帳は失敗', async () => {
    const pose = path.join(dir, 'assets/completion/piyochiku-golden-pose.webp');
    const bytes = await fs.readFile(pose);
    await fs.unlink(pose);
    await assert.rejects(build(dir), /欠損/);
    await fs.writeFile(pose, bytes);
    const divine=path.join(dir,'assets/growth/piyochiku-divine-still.webp');
    const divineBytes=await fs.readFile(divine);
    await fs.unlink(divine);
    await assert.rejects(build(dir), /欠損/);
    await fs.writeFile(divine,divineBytes);
    for (const [name, edit] of [
      ['index.html', s => s+'<link rel="icon" href="./missing.ico">'],
      [names.find(x=>x.endsWith('.css')), s => s+'\na{background:url(../assets/missing.png)}'],
      ['js/icons.js', s => s.replace('assets/icons/event-onsen.png', 'assets/icons/event-onsenX.png')],
      ['js/completion-ui.js', s => s.replace('piyochiku-normal.webp', 'piyochiku-missing.webp')],
      ['js/welcome-model.js', s => s.replace('piyochiku-wave.webp', 'piyochiku-missing.webp')],
      ['js/growth-assets.js', s => s.replace('piyochiku-divine.webp', 'piyochiku-missing.webp')]
    ]) {
      const f = path.join(dir, name), original = await fs.readFile(f, 'utf8');
      const changed = edit(original);
      assert.notEqual(original, changed);
      await fs.writeFile(f, changed);
      await assert.rejects(build(dir), /未解決|許可リスト|素材/);
      await assert.rejects(fs.stat(zip), {code:'ENOENT'});
      await fs.writeFile(f, original);
    }
    assert.equal((await build(dir)).sha256, result.sha256);
  });

  await t.test('二重実行は進行中の公開物・ロックを上書きしない', async () => {
    const lock = path.join(dest, '.package.lock');
    await fs.writeFile(lock, 'test');
    await assert.rejects(build(dir), /ロック/);
    assert.equal(await fs.readFile(lock, 'utf8'), 'test');
    assert.deepEqual(await fs.readFile(zip), initial);
    await fs.unlink(lock);
  });
});

test('ZIPの読み戻しは余計なファイル、欠落、同サイズの内容差を識別する', () => {
  const bytes = Buffer.from('expected');
  const entries = [{path:'index.html', bytes:bytes.length, sha256:digest(bytes)}];
  assert.doesNotThrow(() => validateArchive(zipSync({'index.html': bytes}), entries));
  assert.throws(() => validateArchive(zipSync({'index.html': bytes, '.git/config': bytes}), entries), /未許可/);
  assert.throws(() => validateArchive(zipSync({}), entries), /不足/);
  assert.throws(() => validateArchive(zipSync({'index.html': Buffer.from('changed!')}), entries), /内容不一致/);
});
