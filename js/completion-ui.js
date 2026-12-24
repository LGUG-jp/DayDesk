// Completion feedback is a presentation only: no storage, history or action waits for it.
// All assets are relative to the same index.html and have stable reward keys.
const PaletteCompletionUI = (() => {
  'use strict';
  const root = 'assets/completion/';
  const source = value => value.startsWith('data:') ? value : root+value;
  const scenes = Object.freeze({
    normal:      {label:'通常のぴよちく', motion:'piyochiku-normal.webp', still:null, cycle:1000, repeats:2},
    milestone3:  {label:'ばんざいをしたぴよちく（3件達成）', motion:'piyochiku-3ken-banzai.webp', still:'piyochiku-3ken-banzai-pose.webp', cycle:1500, repeats:3},
    milestone5:  {label:'紙吹雪のぴよちく（5件達成）', motion:'piyochiku-5ken-yatta.webp', still:'piyochiku-5ken-yatta-pose.webp', cycle:2000, repeats:3},
    milestone10: {label:'サングラスのぴよちく（10件達成）', motion:'piyochiku-dance-4s.webp', still:'piyochiku-dance-pose.webp', cycle:4000, repeats:2},
    gold:        {label:'黄金のぴよちく', motion:'piyochiku-golden.webp', still:'piyochiku-golden-pose.webp', cycle:4000, repeats:3},
    legend:      {label:'伝説のぴよちく', motion:'piyochiku-legendary.webp', still:'piyochiku-legendary-pose.webp', cycle:3000, repeats:5},
  });
  const valid = key => Object.hasOwn(scenes,key);
  function create(portrait, output) {
    const wrapper = portrait.querySelector('.mascot-icon');
    const prefersReduced = matchMedia('(prefers-reduced-motion: reduce)');
    let held = 'normal', enabled = true, serial = 0, timeout, pending;
    const listStates = new Map();
    const closingTimers = new WeakMap();
    const slots = Object.create(null);
    const makeImage = src => {
      const img = new Image();
      img.alt = '';
      img.draggable = false;
      img.src = src;
      return img;
    };
    function still() {
      portrait.dataset.pose = held;
      portrait.setAttribute('aria-label',scenes[held].label);
      delete portrait.dataset.scene;
      const src = scenes[held].still ? source(scenes[held].still) : ICONS.mascot.src;
      portrait.classList.toggle('completion-base',held === 'normal');
      const img = wrapper.querySelector('img');
      if (img?.getAttribute('src') !== src) {
        const next = makeImage(src);
        // If a still asset is missing, retain the normal portrait instead of a broken image.
        next.onerror = () => {
          if (wrapper.firstChild === next && next.getAttribute('src') !== ICONS.mascot.src) {
            portrait.classList.add('completion-base');
            next.src = ICONS.mascot.src;
          }
        };
        wrapper.replaceChildren(next);
      }
    }
    const moving = () => enabled && !prefersReduced.matches;
    function clearClosing(list) {
      if (!list?.isConnected) return;
      for (const el of list.querySelectorAll('.completion-gap-closing')) {
        clearTimeout(closingTimers.get(el));
        closingTimers.delete(el);
        el.classList.remove('completion-gap-closing');
        if (!el.dataset.completionGap) el.style.marginTop = '';
      }
    }
    function clearListAccent(list, animateCollapse = false) {
      const state = listStates.get(list);
      if (state) {
        clearTimeout(state.pendingTimer);
        state.frame?.remove();
        for (const entry of state.ghosts) clearTimeout(entry.timer);
        listStates.delete(list);
      }
      if (!list?.isConnected) return;
      const heldRows = [...list.querySelectorAll('[data-completion-gap]')];
      if (!heldRows.length) {
        if (!animateCollapse) clearClosing(list);
        return;
      }
      if (animateCollapse && moving()) {
        for (const el of heldRows) {
          delete el.dataset.completionGap;
          el.classList.add('completion-gap-closing');
        }
        void list.offsetHeight;
        for (const el of heldRows) {
          el.style.marginTop = '';
          const finish = () => {
            clearTimeout(closingTimers.get(el));
            closingTimers.delete(el);
            el.classList.remove('completion-gap-closing');
          };
          el.addEventListener('transitionend', e => {
            if (e.target === el && e.propertyName === 'margin-top') finish();
          }, {once:true});
          closingTimers.set(el, setTimeout(finish, 260));
        }
      } else {
        clearClosing(list);
        for (const el of heldRows) {
          delete el.dataset.completionGap;
          el.classList.remove('completion-gap-closing');
          el.style.marginTop = '';
        }
      }
    }
    function clearMotion() {
      ++serial;
      clearTimeout(timeout);
      if (pending) pending.onload = pending.onerror = null;
      pending = null;
      still();
    }
    function clearAccents() {
      for (const list of [...listStates.keys()]) clearListAccent(list, false);
      for (const el of document.querySelectorAll('[data-completion-gap], .completion-gap-closing')) {
        clearTimeout(closingTimers.get(el));
        closingTimers.delete(el);
        delete el.dataset.completionGap;
        el.classList.remove('completion-gap-closing');
        el.style.marginTop = '';
      }
      output.classList.remove('completion-pulse');
      portrait.classList.remove('completion-react');
    }
    function stop(pose = held, allowed = enabled) {
      held = valid(pose) ? pose : 'normal';
      enabled = allowed !== false;
      clearMotion();
      clearAccents();
    }
    function sync(pose, allowed = enabled) {
      const key = valid(pose) ? pose : 'normal';
      if (held !== key || enabled !== (allowed !== false)) stop(key,allowed);
      else if (!moving()) {
        clearMotion();
        clearAccents();
      }
    }
    prefersReduced.addEventListener('change', () => { if (!moving()) stop(); });
    function pulse(el, className) {
      el.classList.remove(className);
      // Restart a small, independent effect on consecutive actions.
      void el.offsetWidth;
      el.classList.add(className);
    }

    // Hold the completed row's slot on the following row until the ghost fade finishes,
    // keeping list child counts and DOM semantics unchanged while preventing overlap.
    function syncLayout() {
      for (const [list, state] of [...listStates.entries()]) {
        if (!list.isConnected || !moving()) {
          clearListAccent(list, false);
          continue;
        }
        if (!state.gaps.size) continue;
        for (const [itemId, gap] of [...state.gaps.entries()]) {
          const el = [...list.children].find(r => r.dataset.itemId === itemId);
          if (!el) {
            state.gaps.delete(itemId);
            continue;
          }
          clearTimeout(closingTimers.get(el));
          closingTimers.delete(el);
          el.classList.remove('completion-gap-closing');
          const applied = Number(el.dataset.completionGap) || 0;
          const baseMarginTop = (parseFloat(getComputedStyle(el).marginTop) || 0) - applied;
          el.style.marginTop = (baseMarginTop + gap) + 'px';
          el.dataset.completionGap = String(gap);
        }
      }
    }

    // Capture only noninteractive visual information before the model-driven rerender.
    // No cloned controls, duplicate IDs, text in live regions, or persistent history.
    function capture(row) {
      if (!row || !moving()) return null;
      const list = row.closest('.list');
      if (!list) return null;
      clearClosing(list);
      const r = row.getBoundingClientRect(), l = list.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom <= l.top || r.top >= l.bottom) return null;
      let state = listStates.get(list);
      if (!state) {
        state = {frame:null, ghosts:new Set(), waiting:new Set(), gaps:new Map(), pendingTimer:null};
        listStates.set(list, state);
      }
      const rowId = row.dataset.itemId;
      const nextRow = row.nextElementSibling;
      const nextItemId = nextRow?.dataset?.itemId || null;
      const rowGap = (rowId && state.gaps.get(rowId)) || 0;
      if (rowId) state.gaps.delete(rowId);
      if (nextItemId) {
        const nextExistingGap = state.gaps.get(nextItemId) || 0;
        const rowPitch = Math.max(0, (nextRow.getBoundingClientRect().top - nextExistingGap) - r.top);
        if (rowPitch > 0) {
          state.gaps.set(nextItemId, rowGap + nextExistingGap + rowPitch);
        }
      }
      const cs = getComputedStyle(row);
      const name = row.querySelector('.name');
      const shot = {
        list, time:performance.now(), name:name?.textContent || '',
        x:r.left-l.left, y:r.top-l.top, width:r.width, height:r.height,
        background:cs.backgroundColor, padding:cs.paddingLeft,
      };
      // Capture reserves a slot before the asynchronous save. Invalidating the layout
      // discards both visible ghosts and shots which have not been painted yet.
      state.waiting.add(shot);
      clearTimeout(state.pendingTimer);
      state.pendingTimer = setTimeout(() => {
        state.waiting.clear();
        if (!state.ghosts.size) clearListAccent(list, false);
      }, 900);
      return shot;
    }
    function accentRow(snapshot) {
      if (!snapshot?.list.isConnected) return;
      const list = snapshot.list;
      const state = listStates.get(list);
      if (!state?.waiting.delete(snapshot)) return;
      if (!state.waiting.size) clearTimeout(state.pendingTimer);
      if (performance.now()-snapshot.time > 700) {
        if (!state.waiting.size && !state.ghosts.size) clearListAccent(list, false);
        return;
      }
      if (!state.frame || !state.frame.isConnected) {
        const r = list.getBoundingClientRect();
        const frame = document.createElement('div');
        frame.className = 'completion-ghost-frame';
        frame.inert = true;
        frame.setAttribute('aria-hidden','true');
        Object.assign(frame.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
        document.body.append(frame);
        state.frame = frame;
      }
      const row = document.createElement('div');
      row.className = 'completion-ghost';
      Object.assign(row.style,{
        left:snapshot.x+'px',top:snapshot.y+'px',width:snapshot.width+'px',height:snapshot.height+'px',
        backgroundColor:snapshot.background,paddingInline:snapshot.padding,
      });
      const check = document.createElement('span');
      check.className = 'completion-check';
      const stars = document.createElement('span'); stars.className = 'completion-stars';
      stars.textContent = '✧';
      const label = document.createElement('span'); label.className = 'completion-name';
      label.textContent = snapshot.name;
      check.append(stars);
      row.append(check,label);
      state.frame.append(row);
      const entry = {row, timer:null};
      state.ghosts.add(entry);
      entry.timer = setTimeout(() => {
        row.remove();
        state.ghosts.delete(entry);
        if (!state.ghosts.size && !state.waiting.size) clearListAccent(list, true);
      }, 720);
    }

    function play(scene, pose, allowed = enabled, {rowSnapshot, rowSnapshots} = {}) {
      const key = valid(pose) ? pose : 'normal';
      const poseChanged = held !== key;
      held = key;
      enabled = allowed !== false;
      if (!moving()) {
        clearMotion();
        clearAccents();
        return;
      }
      pulse(output,'completion-pulse');
      const shots = rowSnapshots?.length ? rowSnapshots : (rowSnapshot ? [rowSnapshot] : []);
      for (const shot of shots) accentRow(shot);
      if (!valid(scene)) {
        if (poseChanged) clearMotion();
        if (!portrait.dataset.scene && !pending) pulse(portrait,'completion-react');
        return;
      }
      // Consecutive normal completions share one short portrait animation instead
      // of extending it indefinitely. Row and count feedback still fire each time.
      if (scene === 'normal' && (portrait.dataset.scene === scene || pending?.dataset.requestedScene === scene)) {
        if (poseChanged) still();
        return;
      }
      clearMotion();
      portrait.classList.remove('completion-react');
      const run = serial;
      const asset = scenes[scene];
      // Alternate two resource aliases per scene to separate consecutive decodes
      // without generating a new cache entry/download for every completion.
      const img = new Image();
      img.alt = '';
      img.draggable = false;
      pending = img;
      img.dataset.requestedScene = scene;
      img.onload = () => {
        if (serial !== run || pending !== img || !moving()) return;
        pending = null;
        portrait.dataset.scene = scene;
        portrait.classList.remove('completion-base');
        wrapper.replaceChildren(img);
        timeout = setTimeout(() => { if(serial === run) clearMotion(); },asset.cycle*asset.repeats);
      };
      img.onerror = () => { if(serial === run) clearMotion(); };
      slots[scene] = 1 - (slots[scene] ?? 1);
      const motionSrc = source(asset.motion);
      img.src = motionSrc.startsWith('data:') ? motionSrc : motionSrc+'?play='+slots[scene];
    }

    // Scrolling, resizing or starting a row drag must not leave an obsolete floating row or held gap.
    window.addEventListener('scroll', e => {
      if (!listStates.size) return;
      const target = e.target;
      if (target === document || target === window) {
        for (const list of [...listStates.keys()]) clearListAccent(list, false);
        return;
      }
      for (const list of [...listStates.keys()]) {
        if (list === target || target.contains?.(list)) clearListAccent(list, false);
      }
    }, true);
    window.addEventListener('resize', () => {
      for (const list of [...listStates.keys()]) clearListAccent(list, false);
    });
    document.addEventListener('dragstart', e => {
      const list = e.target.closest?.('.list');
      if (list && listStates.has(list)) clearListAccent(list, false);
    });
    still();
    function clearListAccents(onlyList) {
      if (onlyList) {clearListAccent(onlyList, false);return;}
      for (const list of [...listStates.keys()]) clearListAccent(list, false);
    }
    return {capture,play,sync,stop,syncLayout,clearListAccents};
  }
  return {scenes,create, asset(key) {
    const scene = scenes[key];
    return scene && {motion:source(scene.motion),still:scene.still ? source(scene.still) : ICONS.mascot.src,cycle:scene.cycle};
  }};
})();
