// #39: 手帳風の初回ウェルカムモーダルとヘッダー「？」からの再表示。
// 表示中だけ専用 <dialog> を生成し、閉じた後はDOMと画像デコード負荷を残さない。
const PaletteWelcome = (() => {
  'use strict';

  const M = PaletteWelcomeModel;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const FEATURE_ICONS = Object.freeze({
    tasks: [
      ['circle', { cx: '12', cy: '12', r: '8.5' }],
      ['path', { d: 'M8.4 12.2l2.4 2.4 4.8-5.1' }],
    ],
    routines: [
      ['path', { d: 'M18.5 9.5A7 7 0 0 0 6.8 6.8' }],
      ['path', { d: 'M6.5 4.2v3.3h3.3' }],
      ['path', { d: 'M5.5 14.5a7 7 0 0 0 11.7 2.7' }],
      ['path', { d: 'M17.5 19.8v-3.3h-3.3' }],
    ],
    note: [
      ['path', { d: 'M5.5 4.5h13v10.5l-4.5 4.5h-8.5z' }],
      ['path', { d: 'M14 19.5V15h4.5' }],
      ['path', { d: 'M8.5 9h7M8.5 12.5h4.5' }],
    ],
    countdown: [
      ['rect', { x: '4', y: '5.5', width: '16', height: '14.5', rx: '2.5' }],
      ['path', { d: 'M8 3.5v3.5M16 3.5v3.5M4 10h16' }],
      ['circle', { cx: '12', cy: '14.5', r: '1.6', fill: 'currentColor', stroke: 'none' }],
    ],
    done: [
      ['path', { d: 'M12 3.8l2.3 4.8 5.2.7-3.8 3.6.9 5.2L12 15.6l-4.6 2.5.9-5.2-3.8-3.6 5.2-.7z' }],
    ],
    storage: [
      ['path', { d: 'M5.5 4.5h10.5l2.5 2.5v12.5h-13z' }],
      ['path', { d: 'M8.5 4.5v5h6.5v-5' }],
      ['path', { d: 'M8.5 14.5h7M8.5 17h4.5' }],
    ],
  });

  function makeSvg(kind) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '20');
    svg.setAttribute('height', '20');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.9');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const [tag, attrs] of FEATURE_ICONS[kind] || []) {
      const node = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
      svg.append(node);
    }
    return svg;
  }

  function safeLocalStorage() {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }

  function safeMatchReducedMotion() {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)');
    } catch {
      return { matches: false, addEventListener() {}, removeEventListener() {} };
    }
  }

  const state = M.createState({
    storage: safeLocalStorage,
    pathname: location.pathname,
  });

  const blockers = new Map();
  const listeners = new Set();

  let config = {
    helpButton: null,
    isBusy: () => false,
    hasStorageWarning: () => false,
    hasBlockingOverlay: () => false,
    getAfterAutoCloseFocus: () => null,
    isGrowthGuideEnabled: () => false,
    getExtraNotes: () => [],
    onClose: null,
  };

  let activeDialog = null;
  let activeManual = false;
  let activeTrigger = null;
  let activeMediaQuery = null;
  let activeMediaHandler = null;
  let activeHeroFrame = null;
  let boundHelpButton = null;

  function isOpen() {
    return !!(activeDialog && activeDialog.isConnected && activeDialog.open);
  }

  function hasOtherOpenDialog() {
    return [...document.querySelectorAll('dialog')].some(
      (el) => el !== activeDialog && el.open,
    );
  }

  function hasRegisteredBlocker() {
    if (document.querySelector('[data-palette-overlay="active"]')) return true;
    for (const fn of blockers.values()) {
      try {
        if (fn()) return true;
      } catch {
        // 外部ブロッカー判定の失敗でウェルカム表示全体が壊れないようにする。
      }
    }
    return false;
  }

  function notify(detail) {
    for (const fn of listeners) {
      try {
        fn(detail);
      } catch {
        // 購読者側の例外でモーダル開閉を止めない。
      }
    }
    try {
      window.dispatchEvent(new CustomEvent('taskpalette:welcomechange', { detail }));
    } catch {
      // CustomEvent 未対応環境への保護。
    }
  }

  function fallbackMascotSrc() {
    return typeof ICONS !== 'undefined' && ICONS?.mascot?.src ? ICONS.mascot.src : '';
  }

  function renderHeroMedia(frame, reduced) {
    const spec = M.selectWaveMedia(reduced);
    const img = document.createElement('img');
    img.className = 'welcome-mascot-img';
    img.alt = spec.alt;
    img.width = 136;
    img.height = 136;
    img.draggable = false;
    img.decoding = 'async';

    let stage = spec.mode;
    frame.dataset.welcomeMedia = stage;

    img.onerror = () => {
      if (frame.firstChild !== img) return;
      if (stage === 'motion') {
        stage = 'still';
        frame.dataset.welcomeMedia = 'still';
        img.src = M.ASSETS.wave.still;
        return;
      }
      const mascot = fallbackMascotSrc();
      if (stage === 'still' && mascot) {
        stage = 'fallback';
        frame.dataset.welcomeMedia = 'fallback';
        img.src = mascot;
        return;
      }
      img.remove();
      frame.dataset.welcomeMedia = 'text';
      const altText = document.createElement('span');
      altText.className = 'welcome-mascot-fallback';
      altText.textContent = 'ぴよちく';
      frame.replaceChildren(altText);
    };

    img.src = spec.src;
    frame.replaceChildren(img);
  }

  function focusableInside(container) {
    return [
      ...container.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((el) => !el.hidden && el.getClientRects().length > 0);
  }

  function buildDialog(content) {
    const dialogEl = document.createElement('dialog');
    dialogEl.id = 'welcome-dialog';
    dialogEl.className = 'welcome-dialog';
    dialogEl.setAttribute('aria-labelledby', 'welcome-title');
    dialogEl.setAttribute('aria-describedby', 'welcome-lead welcome-storage-note');

    const sheet = document.createElement('div');
    sheet.className = 'welcome-sheet';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.id = 'welcome-close';
    closeBtn.className = 'welcome-close';
    closeBtn.setAttribute('aria-label', content.closeLabel);
    closeBtn.title = content.closeLabel;
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => close('close'));

    const hero = document.createElement('div');
    hero.className = 'welcome-hero';

    const mediaFrame = document.createElement('div');
    mediaFrame.className = 'welcome-mascot';
    activeHeroFrame = mediaFrame;

    const intro = document.createElement('div');
    intro.className = 'welcome-intro';

    const heading = document.createElement('h2');
    heading.id = 'welcome-title';
    heading.className = 'welcome-title';
    heading.textContent = content.heading;

    const lead = document.createElement('p');
    lead.id = 'welcome-lead';
    lead.className = 'welcome-lead';
    const leadBr = document.createElement('br');
    leadBr.className = 'welcome-lead-br';
    const kbd = document.createElement('kbd');
    kbd.className = 'welcome-kbd';
    kbd.textContent = content.firstStepKey;
    lead.append(content.firstStepPrefix, leadBr, kbd, content.firstStepSuffix);

    intro.append(heading, lead);
    hero.append(mediaFrame, intro);

    const featuresSection = document.createElement('section');
    featuresSection.className = 'welcome-features';
    featuresSection.setAttribute('aria-labelledby', 'welcome-features-heading');

    const featuresHeading = document.createElement('h3');
    featuresHeading.id = 'welcome-features-heading';
    featuresHeading.className = 'welcome-section-label';
    featuresHeading.textContent = content.featuresTitle;

    const list = document.createElement('ul');
    list.className = 'welcome-feature-grid';

    for (const item of content.features) {
      const li = document.createElement('li');
      li.className = 'welcome-feature-item welcome-feature-' + item.id;

      const iconWrap = document.createElement('span');
      iconWrap.className = 'welcome-feature-icon';
      iconWrap.setAttribute('aria-hidden', 'true');
      iconWrap.append(makeSvg(item.id));

      const body = document.createElement('div');
      body.className = 'welcome-feature-body';

      const name = document.createElement('strong');
      name.className = 'welcome-feature-name';
      name.textContent = item.title;

      const desc = document.createElement('p');
      desc.className = 'welcome-feature-desc';
      desc.textContent = item.description;

      body.append(name, desc);

      if (item.subNote) {
        const sub = document.createElement('p');
        sub.className = 'welcome-feature-subnote';
        sub.textContent = item.subNote;
        body.append(sub);
      }

      li.append(iconWrap, body);
      list.append(li);
    }

    featuresSection.append(featuresHeading, list);

    if (content.extraNotes.length) {
      const notesBox = document.createElement('div');
      notesBox.className = 'welcome-extra-notes';
      for (const text of content.extraNotes) {
        const p = document.createElement('p');
        p.textContent = text;
        notesBox.append(p);
      }
      featuresSection.append(notesBox);
    }

    const storageNote = document.createElement('section');
    storageNote.id = 'welcome-storage-note';
    storageNote.className = 'welcome-storage-note';
    storageNote.setAttribute('aria-label', 'データの保存とバックアップについて');

    const storageIcon = document.createElement('span');
    storageIcon.className = 'welcome-storage-icon';
    storageIcon.setAttribute('aria-hidden', 'true');
    storageIcon.append(makeSvg('storage'));

    const storageCopy = document.createElement('div');
    storageCopy.className = 'welcome-storage-copy';

    const storageTitle = document.createElement('strong');
    storageTitle.textContent = content.storageTitle;

    const storageBody = document.createElement('span');
    storageBody.textContent = ' ' + content.storageBody;

    storageCopy.append(storageTitle, storageBody);
    storageNote.append(storageIcon, storageCopy);

    const footer = document.createElement('div');
    footer.className = 'welcome-footer';

    const hint = document.createElement('p');
    hint.className = 'welcome-reopen-hint';
    hint.textContent = content.reopenHint;

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.id = 'welcome-start';
    startBtn.className = 'welcome-start';
    startBtn.textContent = content.startLabel;
    startBtn.addEventListener('click', () => close('start'));

    footer.append(hint, startBtn);
    sheet.append(closeBtn, hero, featuresSection, storageNote, footer);
    dialogEl.append(sheet);

    // Esc キーの挙動をブラウザ差なく一本化し、既読保存とフォーカス復帰を確実に実行する。
    dialogEl.addEventListener('cancel', (event) => {
      event.preventDefault();
      close('escape');
    });

    // モーダル内で Tab / Shift+Tab を循環させ、背後やブラウザUIへフォーカスを逃がさない。
    dialogEl.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') return;
      const items = focusableInside(dialogEl);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey) {
        if (document.activeElement === first || !dialogEl.contains(document.activeElement)) {
          event.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !dialogEl.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    });

    // 外部コードから native close() が呼ばれた場合も後始末を漏らさない。
    dialogEl.addEventListener('close', () => {
      if (activeDialog === dialogEl) finalizeClose('native');
    });

    return { dialogEl, mediaFrame, startBtn };
  }

  function finalizeClose(reason) {
    const dialogEl = activeDialog;
    const wasManual = activeManual;
    const triggerEl = activeTrigger;

    activeDialog = null;
    activeManual = false;
    activeTrigger = null;
    activeHeroFrame = null;

    if (activeMediaQuery && activeMediaHandler) {
      try {
        activeMediaQuery.removeEventListener('change', activeMediaHandler);
      } catch {
        // 互換環境への保護。
      }
    }
    activeMediaQuery = null;
    activeMediaHandler = null;

    state.markSeen();
    document.documentElement.removeAttribute('data-welcome-open');

    if (dialogEl?.isConnected) dialogEl.remove();

    const focusTarget = wasManual
      ? triggerEl
      : (() => {
          try {
            return config.getAfterAutoCloseFocus?.() || null;
          } catch {
            return null;
          }
        })();

    if (
      focusTarget &&
      focusTarget.isConnected &&
      !focusTarget.disabled &&
      typeof focusTarget.focus === 'function'
    ) {
      focusTarget.focus({ preventScroll: true });
    }

    notify({ open: false, manual: wasManual, reason });
    try {
      config.onClose?.(reason);
    } catch {
      // onClose 側の例外で終了状態を乱さない。
    }
  }

  function open({ manual = true, trigger = null } = {}) {
    if (isOpen()) return false;
    if (config.isBusy?.()) return false;
    if (hasOtherOpenDialog()) return false;

    if (!manual) {
      const canShow = state.shouldAutoShow({
        hasOpenDialog: hasOtherOpenDialog(),
        hasStorageWarning: !!config.hasStorageWarning?.(),
        hasBlockingNotice: !!config.hasBlockingOverlay?.() || hasRegisteredBlocker(),
        busy: !!config.isBusy?.(),
      });
      if (!canShow) return false;
    }

    const growthEnabled = (() => {
      try {
        return !!config.isGrowthGuideEnabled?.();
      } catch {
        return false;
      }
    })();
    const extraNotes = (() => {
      try {
        return config.getExtraNotes?.() || [];
      } catch {
        return [];
      }
    })();

    const content = M.buildContent({ growthEnabled, extraNotes });
    const { dialogEl, mediaFrame, startBtn } = buildDialog(content);

    activeDialog = dialogEl;
    activeManual = !!manual;
    activeTrigger =
      trigger ||
      (manual && document.activeElement instanceof HTMLElement ? document.activeElement : null);

    const mediaQuery = safeMatchReducedMotion();
    activeMediaQuery = mediaQuery;
    activeMediaHandler = () => {
      if (activeHeroFrame && activeHeroFrame.isConnected) {
        renderHeroMedia(activeHeroFrame, mediaQuery.matches);
      }
    };
    try {
      mediaQuery.addEventListener('change', activeMediaHandler);
    } catch {
      // 互換環境への保護。
    }
    renderHeroMedia(mediaFrame, mediaQuery.matches);

    document.body.append(dialogEl);
    document.documentElement.dataset.welcomeOpen = 'true';
    dialogEl.showModal();
    dialogEl.scrollTop = 0;
    startBtn.focus({ preventScroll: true });

    notify({ open: true, manual: activeManual, reason: manual ? 'manual' : 'auto' });
    return true;
  }

  function close(reason = 'api') {
    if (!activeDialog) return false;
    const dialogEl = activeDialog;
    if (dialogEl.open) dialogEl.close(reason);
    if (activeDialog === dialogEl) finalizeClose(reason);
    return true;
  }

  function maybeAutoOpen() {
    return open({ manual: false });
  }

  function configure(options = {}) {
    config = { ...config, ...options };
    if (config.helpButton && config.helpButton !== boundHelpButton) {
      if (boundHelpButton) boundHelpButton.removeEventListener('click', handleHelpClick);
      boundHelpButton = config.helpButton;
      boundHelpButton.addEventListener('click', handleHelpClick);
    }
  }

  function handleHelpClick() {
    open({ manual: true, trigger: boundHelpButton });
  }

  function init(options = {}) {
    configure({
      helpButton: document.querySelector('#help'),
      ...options,
    });
    return api;
  }

  function registerBlocker(name, predicate) {
    if (typeof name !== 'string' || !name || typeof predicate !== 'function') return () => {};
    blockers.set(name, predicate);
    return () => {
      if (blockers.get(name) === predicate) blockers.delete(name);
    };
  }

  function onStateChange(listener) {
    if (typeof listener !== 'function') return () => {};
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  const api = {
    init,
    configure,
    open,
    close,
    maybeAutoOpen,
    isOpen,
    isSeen: () => state.isSeen(),
    registerBlocker,
    onStateChange,
  };

  return api;
})();
