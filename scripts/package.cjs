'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');

const zipName = 'TaskPalette.zip';
const manifestName = 'TaskPalette.manifest.json';
const digest = data => createHash('sha256').update(data).digest('hex');
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

function git(root, ...args) {
  // Never treat the parent of an exported source directory as its source repo.
  return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

async function provenance(root) {
  const top = await fs.realpath(git(root, 'rev-parse', '--show-toplevel'));
  if (path.relative(top, await fs.realpath(root)) !== '') throw new Error('生成にはTaskPaletteのGit作業ツリーが必要です');
  return {
    commit: git(root, 'rev-parse', '--verify', 'HEAD'),
    dirty: git(root, 'status', '--porcelain=v1', '--untracked-files=normal') !== ''
  };
}

function validateArchive(bytes, entries) {
  const { unzipSync } = require('fflate');
  const expected = new Map(entries.map(f => [f.path, f]));
  const decoded = unzipSync(bytes, { filter(file) {
    const record = expected.get(file.name);
    if (!record || file.originalSize !== record.bytes) throw new Error('ZIPに未許可、重複またはサイズ不一致の項目: ' + file.name);
    expected.delete(file.name);
    return true;
  } });
  if (expected.size) throw new Error('ZIP内の配布ファイルが不足: ' + [...expected.keys()].join(', '));
  for (const record of entries) {
    if (digest(decoded[record.path]) !== record.sha256) throw new Error('ZIP展開後の内容不一致: ' + record.path);
  }
}

async function build(root = path.resolve(__dirname, '..')) {
  const dist = path.join(root, 'dist');
  await fs.mkdir(dist, { recursive: true });
  if (!(await fs.lstat(dist)).isDirectory()) throw new Error('distは実ディレクトリである必要があります');
  const lockPath = path.join(dist, '.package.lock');
  const lock = await fs.open(lockPath, 'wx').catch(error => {
    if (error.code === 'EEXIST') throw new Error('生成中、または前回中断時のロックが残っています: ' + lockPath);
    throw error;
  });
  const finalZip = path.join(dist, zipName);
  const finalManifest = path.join(dist, manifestName);
  let stage;
  try {
    // Retire only our two managed outputs. Do not wipe arbitrary files in dist.
    await fs.rm(finalZip, { force: true });
    await fs.rm(finalManifest, { force: true });
    const source = await provenance(root);
    const { collectInputs } = require('./package-inputs.cjs');
    const { zipSync } = require('fflate');
    const names = (await collectInputs(root)).slice().sort(compare);
    if (!names.includes('index.html') || new Set(names).size !== names.length) throw new Error('配布台帳の欠落・重複');
    const contents = Object.create(null);
    const files = [];
    for (const name of names) {
      const data = await fs.readFile(path.join(root, name));
      // Fixed local calendar components yield the same ZIP DOS timestamp in any timezone.
      contents[name] = [data, { level: /\.(webp|png|ico)$/i.test(name) ? 0 : 6, mtime: new Date(2000, 0, 1) }];
      files.push({ path: name, bytes: data.length, sha256: digest(data) });
    }
    stage = await fs.mkdtemp(path.join(dist, '.package-'));
    const stagedZip = path.join(stage, zipName);
    await fs.writeFile(stagedZip, zipSync(contents), { flag: 'wx' });
    const archived = await fs.readFile(stagedZip);
    validateArchive(archived, files);
    const manifest = {
      source, archive: zipName, fileCount: files.length,
      uncompressedBytes: files.reduce((s, f) => s + f.bytes, 0),
      zipBytes: archived.length, sha256: digest(archived), files
    };
    const stagedManifest = path.join(stage, manifestName);
    await fs.writeFile(stagedManifest, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
    await fs.rename(stagedManifest, finalManifest);
    // The deployable ZIP appears last, only after reading back and validating the complete archive.
    await fs.rename(stagedZip, finalZip);
    return manifest;
  } catch (error) {
    await fs.rm(finalManifest, { force: true });
    throw error;
  } finally {
    try {
      if (stage) await fs.rm(stage, { recursive: true, force: true });
    } finally {
      await lock.close();
      await fs.unlink(lockPath);
    }
  }
}

module.exports = { build, validateArchive };
if (require.main === module) build().then(m => {
  console.log('OK: dist/' + zipName + ' (' + m.fileCount + ' files, ' + m.uncompressedBytes + ' → ' + m.zipBytes + ' bytes)');
  console.log('source: ' + m.source.commit + (m.source.dirty ? ' (dirty: 未コミットの変更を含む作業ツリー)' : ' (clean)'));
  console.log('SHA-256: ' + m.sha256 + '\n一覧: dist/' + manifestName);
}).catch(error => {
  console.error('配布ZIPの生成失敗: ' + error.message);
  process.exitCode = 1;
});
