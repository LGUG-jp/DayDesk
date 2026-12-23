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
    let held = 'normal', enabled = true, serial = 0, timeout, pending, ghost, ghostTimer;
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
    function clearMotion() {
      ++serial;
      clearTimeout(timeout);
      if (pending) pending.onload = pending.onerror = null;
      pending = null;
      still();
    }
    function clearAccents() {
      clearTimeout(ghostTimer);
      ghost?.remove();
      ghost = null;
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

    // Capture only noninteractive visual information before the model-driven rerender.
    // No cloned controls, duplicate IDs, text in live regions, or persistent history.
    function capture(row) {
      if (!row || !moving()) return null;
      const list = row.closest('.list');
      if (!list) return null;
      const r = row.getBoundingClientRect(), l = list.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom <= l.top || r.top >= l.bottom) return null;
      const cs = getComputedStyle(row);
      const name = row.querySelector('.name');
      return {
        list, time:performance.now(), name:name?.textContent || '',
        x:r.left-l.left, y:r.top-l.top, width:r.width, height:r.height,
        background:cs.backgroundColor, padding:getComputedStyle(row).paddingLeft,
      };
    }
    function accentRow(snapshot) {
      clearTimeout(ghostTimer);
      ghost?.remove();
      if (!snapshot || !snapshot.list.isConnected || performance.now()-snapshot.time > 700) return;
      const r=snapshot.list.getBoundingClientRect();
      const frame = document.createElement('div');
      frame.className = 'completion-ghost-frame';
      frame.inert = true;
      frame.setAttribute('aria-hidden','true');
      Object.assign(frame.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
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
      frame.append(row);
      document.body.append(frame);
      ghost = frame;
      ghostTimer=setTimeout(()=>{if(ghost===frame){frame.remove();ghost=null;}},720);
    }

    function play(scene, pose, allowed = enabled, {rowSnapshot} = {}) {
      sync(pose,allowed);
      if (!moving()) return;
      pulse(output,'completion-pulse');
      accentRow(rowSnapshot);
      if (!valid(scene)) {
        if (!portrait.dataset.scene && !pending) pulse(portrait,'completion-react');
        return;
      }
      // Consecutive normal completions share one short portrait animation instead
      // of extending it indefinitely. Row and count feedback still fire each time.
      if (scene === 'normal' && (portrait.dataset.scene === scene || pending?.dataset.requestedScene === scene)) return;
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

    // Scrolling or resizing must not leave an obsolete floating row at a former position.
    window.addEventListener('scroll', () => {ghost?.remove();ghost=null;},true);
    window.addEventListener('resize', () => {ghost?.remove();ghost=null;});
    still();
    return {capture,play,sync,stop};
  }
  return {scenes,create, asset(key) {
    const scene = scenes[key];
    return scene && {motion:source(scene.motion),still:scene.still ? source(scene.still) : ICONS.mascot.src,cycle:scene.cycle};
  }};
})();
