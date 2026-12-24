'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const Welcome = require('../js/welcome-model.js');
const root = path.resolve(__dirname, '..');

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
    size: () => map.size,
  };
}

test('パスごとの保存先スコープはディレクトリURLと index.html・大文字小文字揺れを同一視し、別フォルダは分離する', () => {
  assert.equal(Welcome.scopeFor('/TaskPalette/index.html'), '/taskpalette/');
  assert.equal(Welcome.scopeFor('/TaskPalette/INDEX.HTML'), '/taskpalette/');
  assert.equal(Welcome.scopeFor('/TaskPalette/'), '/taskpalette/');
  assert.equal(Welcome.scopeFor('/taskpalette/'), '/taskpalette/');
  assert.equal(
    Welcome.storageKey('/TaskPalette/index.html'),
    Welcome.storageKey('/taskpalette/'),
  );
  assert.notEqual(
    Welcome.storageKey('/TaskPalette/index.html'),
    Welcome.storageKey('/OtherApp/index.html'),
  );
  assert.notEqual(
    Welcome.storageKey('/Users/demo/dirA/index.html'),
    Welcome.storageKey('/Users/demo/dirB/index.html'),
  );
});

test('初回のみ自動表示し、閉じた後は同じ保存先の再起動でも再表示しない', () => {
  const store = memoryStorage();
  const first = Welcome.createState({ storage: store, pathname: '/TaskPalette/index.html' });
  assert.equal(first.isSeen(), false);
  assert.equal(first.shouldAutoShow(), true);
  assert.equal(first.markSeen(), true);
  assert.equal(first.isSeen(), true);
  assert.equal(first.shouldAutoShow(), false);

  // 同じ保存先の再起動（別インスタンス・大文字小文字揺れ含む）でも表示済みを維持する。
  const reloaded = Welcome.createState({ storage: store, pathname: '/taskpalette/' });
  assert.equal(reloaded.isSeen(), true);
  assert.equal(reloaded.shouldAutoShow(), false);

  // 別ディレクトリは独立した初回扱い。
  const other = Welcome.createState({ storage: store, pathname: '/Other/index.html' });
  assert.equal(other.isSeen(), false);
  assert.equal(other.shouldAutoShow(), true);
});

test('保存不可環境でも例外を出さず閉じられ、同じ画面内では繰り返し開かない', () => {
  const throwingStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
  const blockedProvider = () => {
    throw new Error('SecurityError');
  };

  for (const storage of [null, throwingStorage, blockedProvider]) {
    const state = Welcome.createState({ storage, pathname: '/TaskPalette/index.html' });
    assert.equal(state.isSeen(), false);
    assert.equal(state.shouldAutoShow(), true);
    assert.equal(state.markSeen(), false);
    assert.equal(state.isSeen(), true);
    assert.equal(state.shouldAutoShow(), false);
  }
});

test('他ダイアログ・保存警告・#13 ヒント等のブロッカーや処理中は自動表示を重ねない', () => {
  const state = Welcome.createState({
    storage: memoryStorage(),
    pathname: '/TaskPalette/index.html',
  });
  assert.equal(state.shouldAutoShow({ hasOpenDialog: true }), false);
  assert.equal(state.shouldAutoShow({ hasStorageWarning: true }), false);
  assert.equal(state.shouldAutoShow({ hasBlockingNotice: true }), false);
  assert.equal(state.shouldAutoShow({ busy: true }), false);
  assert.equal(state.shouldAutoShow({}), true);
});

test('案内文言は主要5機能と保存注意を含み、未実装の成長機能は既定で案内しない', () => {
  const content = Welcome.buildContent();
  assert.equal(content.heading, 'TaskPaletteへようこそ！');
  assert.equal(content.startLabel, 'さっそく始める！');
  assert.equal(content.features.length, 5);
  assert.deepEqual(
    content.features.map((f) => f.title),
    ['今日のタスク', 'ルーチン', '付箋メモ', 'カウントダウン', '今日の完了'],
  );
  assert.ok(content.storageTitle.includes('ブラウザに保存'));
  assert.ok(content.storageBody.includes('セーブ・ロード') && content.storageBody.includes('JSON'));

  const serialized = JSON.stringify(content);
  assert.doesNotMatch(serialized, /経験値|成長するよ|レベル/);

  // 将来 #13 で成長表示が有効化されたときだけ案内を追加できる構造を検証する。
  const withGrowth = Welcome.buildContent({
    growthEnabled: true,
    extraNotes: ['架空の追加ヒント'],
  });
  const done = withGrowth.features.find((f) => f.id === 'done');
  assert.equal(done.subNote, Welcome.GROWTH_FEATURE_NOTE);
  assert.deepEqual(withGrowth.extraNotes, ['架空の追加ヒント']);
});

test('素材台帳は動きを減らす設定に応じて動画・静止画を切り替え、実ファイルが存在する', () => {
  const motion = Welcome.selectWaveMedia(false);
  const still = Welcome.selectWaveMedia(true);
  assert.equal(motion.mode, 'motion');
  assert.equal(still.mode, 'still');
  assert.notEqual(motion.src, still.src);
  assert.equal(fs.existsSync(path.join(root, motion.src)), true);
  assert.equal(fs.existsSync(path.join(root, still.src)), true);
});
