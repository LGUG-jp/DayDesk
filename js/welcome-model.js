// #39: 初回チュートリアル・ウェルカム画面の純粋ロジックと素材台帳。
// 表示済み状態は業務データ（IndexedDB / JSONバックアップ）と分離して管理する。
const PaletteWelcomeModel = (() => {
  'use strict';

  const STORAGE_PREFIX = 'TaskPalette-welcome-seen:';
  const SEEN_VALUE = '1';

  // 単一HTML生成（#18）および配布検証（#36）に備え、動的素材は安定IDと相対パスを一か所で対応付ける。
  const ASSETS = Object.freeze({
    wave: Object.freeze({
      id: 'welcome-wave',
      motion: 'assets/welcome/piyochiku-wave.webp',
      still: 'assets/welcome/piyochiku-wave-still.webp',
      alt: '手を振るぴよちく',
    }),
  });

  const FEATURES = Object.freeze([
    Object.freeze({
      id: 'tasks',
      title: '今日のタスク',
      description: '今日やる仕事を並べよう。',
    }),
    Object.freeze({
      id: 'routines',
      title: 'ルーチン',
      description: '繰り返す仕事を自動で復活させよう。',
    }),
    Object.freeze({
      id: 'note',
      title: '付箋メモ',
      description: '思いついたことをすぐにメモしよう。',
    }),
    Object.freeze({
      id: 'countdown',
      title: 'カウントダウン',
      description: '大切な予定までの日数を確認しよう。',
    }),
    Object.freeze({
      id: 'done',
      title: '今日の完了',
      description: '終わった仕事をぴよちくと振り返ろう。',
    }),
  ]);

  // #13 で成長表示が実装され有効なときだけ添える補足。未実装時は表示しない。
  const GROWTH_FEATURE_NOTE = '仕事を完了すると経験値が貯まり、ぴよちくが成長するよ！';

  function scopeFor(pathname = '/') {
    const raw = typeof pathname === 'string' && pathname ? pathname : '/';
    return raw.replace(/\/index\.html$/i, '/').toLowerCase();
  }

  function storageKey(pathname = '/') {
    return STORAGE_PREFIX + scopeFor(pathname);
  }

  function resolveStorage(provider) {
    if (typeof provider === 'function') {
      try {
        return provider() || null;
      } catch {
        return null;
      }
    }
    return provider || null;
  }

  function createState({ storage = null, pathname = '/' } = {}) {
    const key = storageKey(pathname);
    let dismissedInSession = false;

    function isSeen() {
      if (dismissedInSession) return true;
      const store = resolveStorage(storage);
      if (!store) return false;
      try {
        return store.getItem(key) === SEEN_VALUE;
      } catch {
        return false;
      }
    }

    function markSeen() {
      // 保存不可環境でも、閉じたあと同じ画面内で繰り返し自動表示しない。
      dismissedInSession = true;
      const store = resolveStorage(storage);
      if (!store) return false;
      try {
        store.setItem(key, SEEN_VALUE);
        return true;
      } catch {
        return false;
      }
    }

    function shouldAutoShow({
      hasOpenDialog = false,
      hasStorageWarning = false,
      hasBlockingNotice = false,
      busy = false,
    } = {}) {
      if (busy || hasOpenDialog || hasStorageWarning || hasBlockingNotice) return false;
      return !isSeen();
    }

    return {
      key,
      isSeen,
      markSeen,
      shouldAutoShow,
    };
  }

  function buildContent({ growthEnabled = false, extraNotes = [] } = {}) {
    const features = FEATURES.map((feature) => ({
      ...feature,
      subNote: feature.id === 'done' && growthEnabled ? GROWTH_FEATURE_NOTE : '',
    }));
    const notes = Array.isArray(extraNotes)
      ? extraNotes.filter((note) => typeof note === 'string' && note.trim())
      : [];
    return {
      heading: 'TaskPaletteへようこそ！',
      firstStepPrefix: 'まずは「今日のタスク」に仕事をひとつ入力して、',
      firstStepKey: 'Enter',
      firstStepSuffix: 'で登録してみよう。',
      featuresTitle: 'この手帳でできること',
      features,
      extraNotes: notes,
      storageTitle: 'データはこのブラウザに保存されます。',
      storageBody:
        '端末の変更やサイトデータの削除に備え、「セーブ・ロード」から定期的にセーブデータ(JSON)を保存してください。',
      reopenHint: '右上の「？」から、いつでもこの案内を開けます。',
      startLabel: 'さっそく始める！',
      closeLabel: '閉じる',
    };
  }

  function selectWaveMedia(reducedMotion = false) {
    const asset = ASSETS.wave;
    return reducedMotion
      ? { mode: 'still', src: asset.still, alt: asset.alt }
      : { mode: 'motion', src: asset.motion, alt: asset.alt };
  }

  return {
    STORAGE_PREFIX,
    SEEN_VALUE,
    ASSETS,
    FEATURES,
    GROWTH_FEATURE_NOTE,
    scopeFor,
    storageKey,
    createState,
    buildContent,
    selectWaveMedia,
  };
})();

if (typeof module !== 'undefined') module.exports = PaletteWelcomeModel;
