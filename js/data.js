// JSON v1: UIや保存APIに依存しないモデル。IDは全コレクションで一意。
const PaletteData = (() => {
  'use strict';
  const iso = (d) => d.toISOString();
  const day = (d) =>
    [
      String(d.getFullYear()).padStart(4, '0'),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0'),
    ].join('-');
  const check = (ok) => {
    if (!ok) throw Error('データの形式・参照・履歴が正しくありません。');
  };
  const obj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const keys = (o, allowed) => Object.keys(o).every((k) => allowed.includes(k));
  const encoder = new TextEncoder();
  const byteLength = (text) => encoder.encode(text).byteLength;
  const maxBytes = 32 * 1024 * 1024;
  const maxImportBytes = 50 * 1024 * 1024;
  const maxRestoreHeadroom = 64 * 1024;
  const maxSaveBytes = maxBytes - maxRestoreHeadroom;
  const capacityWarningBytes = Math.ceil(maxSaveBytes * 0.8);
  // Passive updates (visits, automatic returns, derived metadata) may use
  // reserved space. User edits above the normal limit must not grow the
  // last successfully saved document. Neither path may exceed maxBytes.
  function canSaveBytes(bytes, previousBytes, passive = false) {
    return bytes <= maxBytes && (passive || bytes <= Math.max(maxSaveBytes, previousBytes));
  }
  function backupCapacity(bytes) {
    return bytes > maxBytes ? 'recovery' : bytes > maxSaveBytes ? 'near' : bytes >= capacityWarningBytes ? 'approaching' : 'normal';
  }
  const maxHeldDates = 2000;
  function exportJSON(d, limit = maxImportBytes) {
    const pretty = JSON.stringify(d, null, 2);
    return !Number.isFinite(limit) || byteLength(pretty) <= limit ? pretty : JSON.stringify(d);
  }
  const docKeys = ['format', 'version', 'items', 'events', 'note', 'settings', 'quotes', 'badgeAwards', 'badgeFacts'];
  const settingsKeys = ['theme', 'privateMode', 'animations', 'showGrowth', 'showGrowthHints', 'introducedGrowthHints', 'usedGrowthHints', 'routineOrder'];
  const routineOrderKeys = ['day', 'ids'];
  const baseItemKeys = ['id', 'kind', 'name', 'created', 'updated', 'order', 'deletedAt', 'note'];
  const taskKeys = [...baseItemKeys, 'priority', 'progress', 'weight', 'due'];
  const countdownKeys = [...baseItemKeys, 'date', 'iconId'];
  const routineKeys = [...baseItemKeys, 'frequency', 'time', 'weekdays', 'monthDay', 'month', 'next', 'starts', 'through', 'armed', 'heldDates', 'holidayMode', 'holidays', 'weekend', 'lastReason'];
  const baseEventKeys = ['id', 'target', 'op', 'at', 'day', 'name', 'occurrence', 'undoOf'];
  const completeEventKeys = [...baseEventKeys, 'localTime', 'celebration', 'weight', 'frequencyAtCompletion'];
  const celebrationKeys = ['draw', 'milestone'];
  const quoteKeys = ['id', 'text'];
  const id = (x) => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(x);
  const date = (x) =>
    typeof x === 'string' &&
    /^(?!0000)\d{4}-\d\d-\d\d$/.test(x) &&
    Number.isFinite(Date.parse(x)) &&
    new Date(x).toISOString().slice(0, 10) === x;
  const stamp = (x) =>
    typeof x === 'string' &&
    /^(?!0000)\d{4}-/.test(x) &&
    Number.isFinite(Date.parse(x)) &&
    new Date(x).toISOString() === x;
  const index = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
  const empty = () => ({
    format: 'TaskPalette',
    version: 1,
    items: [],
    events: [],
    note: '',
    settings: { theme: 'standard', privateMode: false },
  });
  // Existing #3 seed phrases. Their IDs remain stable independently of text.
  const itemNoteLimit = 5000;
  const itemNoteLength = (text) => Array.from(text).length;
  const validItemNote = (text) => typeof text === 'string' && itemNoteLength(text) <= itemNoteLimit;
  const quoteLimit = 120;
  const quoteSeeds = Object.freeze([
    'ひとつ終えたら、ひと息つこう。',
    '小さな一歩も、今日の一歩。',
    '迷ったら、気になるものから。',
    '背伸びをひとつ、肩の力を抜いてみよう。',
    '明日の自分に、ひとことメモを。',
    '今日は何を楽しみにしよう？',
    'ゆっくり進む日もあっていい。',
    '一日の中に、少しだけ余白を。',
    '思いついたら、まず書いておこう。',
    '今日できたことを数えてみよう。',
  ]);
  const quoteText = text => typeof text === 'string' ? text.trim().normalize('NFC') : '';
  const validQuote = text => !!text && Array.from(text).length <= quoteLimit;
  function defaultQuotes(d) {
    // Importing pre-#21 data must still work even if an arbitrary existing ID
    // happens to use the new namespace. Derive a deterministic unused seed ID.
    const occupied = new Set([...d.items.map(t=>t.id), ...d.events.map(e=>e.id)]);
    return quoteSeeds.map((text,i)=>{
      const base='quote-default-'+String(i+1).padStart(2,'0');
      let key=base, suffix=1;
      while(occupied.has(key)) key=base+'-'+suffix++;
      occupied.add(key);
      return {id:key,text};
    });
  }
  function quotes(d) { return d.quotes === undefined ? defaultQuotes(d) : d.quotes; }
  function quoteFor(d, now = new Date()) {
    const candidates=quotes(d);
    if(!candidates.length) return null;
    // Use the civil date, not elapsed local milliseconds; DST and time-zone
    // offset changes must not change the quote during the same local day.
    const civil=Date.parse(day(now))/86400000;
    if(!Number.isFinite(civil)) return null;
    return candidates[((civil%candidates.length)+candidates.length)%candidates.length];
  }
  function quoteAdd(d, text, now = new Date()) {
    const clean=quoteText(text), list=quotes(d);
    if(!validQuote(clean) || list.some(q=>quoteText(q.text)===clean)) return null;
    const entry={id:uid(),text:clean};
    // Materialize the seed list only on a real change. A missing list always
    // denotes legacy defaults; a persisted [] intentionally hides the quote.
    event(d,'quote-add',{id:entry.id},now);
    d.quotes=[...list,entry];
    return entry;
  }
  function quoteDelete(d, key, now = new Date()) {
    const list=quotes(d);
    if(!list.some(q=>q.id===key)) return false;
    event(d,'quote-delete',{id:key},now);
    d.quotes=list.filter(q=>q.id!==key); // no tombstone text; event retains only ID
    return true;
  }
  const uid = () =>
    Array.from(crypto.getRandomValues(new Uint32Array(4)), (v) =>
      v.toString(16).padStart(8, '0'),
    ).join('');
  function event(d, op, t, now, occurrence = null, undoOf = null) {
    d.events.push({
      id: uid(),
      target: t?.id ?? null,
      op,
      at: iso(now),
      ...(op === 'complete' ? {localTime: now.toTimeString().slice(0,5)} : {}),
      ...(op === 'complete' && t?.kind === 'task' ? {weight: t.weight} : {}),
      ...(op === 'complete' && t?.kind === 'routine' ? {frequencyAtCompletion: t.frequency} : {}),
      day: day(now),
      name: t?.name ?? null,
      occurrence,
      undoOf,
    });
  }
  function visit(d, now = new Date()) {
    if (d.events.some((e) => e.op === 'visit' && e.day === day(now)))
      return false;
    event(d, 'visit', null, now);
    return true;
  }
  const occurrenceDay = e => typeof e.occurrence === 'string' && e.occurrence.endsWith('T00:00:00.000Z')
    ? e.occurrence.slice(0, 10) : e.day;
  function nextOrder(d) {
    const next = d.items.reduce((m, i) => Math.max(m, i.order), -1) + 1;
    if (Number.isSafeInteger(next)) return next;
    // A valid imported order can be at MAX_SAFE_INTEGER. Compact only in
    // that case, preserving the existing order (including ties and tombstones).
    const ordered = [...d.items].sort((a,b) => a.order-b.order || a.id.localeCompare(b.id));
    ordered.forEach((t,i) => { t.order=i; });
    return ordered.length;
  }
  function create(d, kind, name, now = new Date()) {
    check(
      ['task', 'routine', 'countdown'].includes(kind) &&
        typeof name === 'string' &&
        name.trim(),
    );
    const t = {
      id: uid(),
      kind,
      name,
      created: iso(now),
      updated: iso(now),
      order: nextOrder(d),
    };
    if (kind === 'task')
      Object.assign(t, { priority: 1, progress: 0, weight: null, due: null });
    if (kind === 'routine')
      Object.assign(t, {
        frequency: 'daily',
        time: '00:00',
        weekdays: [],
        monthDay: 1,
        month: 1,
        next: null,
      });
    if (kind === 'countdown')
      Object.assign(t, { date: day(now), iconId: null });
    d.items.push(t);
    event(d, 'register', t, now);
    return t;
  }
  // The same pure transition serves a new reward and recovery of its saved event.
  function rewardPose(rare, milestone, draw) {
    if (draw === 'legend' || (!rare && draw === 'gold')) rare=draw;
    return {rare, pose:rare || (milestone !== null ? 'milestone'+milestone : 'normal')};
  }
  // 履歴は削除・編集しない。取消は元の完了を参照。名前は操作時の値。
  // Repeat dates and timestamps are common in imported histories. Keep
  // successful exact-string validations local to this one replay, bounded
  // even for documents with entirely distinct stamps. Never cache objects,
  // trust a prior document, or bypass the canonical checks for novel values.
  function replayDateCheck(validate) {
    const valid = new Set();
    return value => {
      if (typeof value !== 'string') return false;
      if (valid.has(value)) return true;
      if (!validate(value)) return false;
      if (valid.size >= 4096) valid.clear();
      valid.add(value);
      return true;
    };
  }
  function replay(d) {
    const validDay = replayDateCheck(date), validStamp = replayDateCheck(stamp);
    const items = new Map(d.items.map((t) => [t.id, t])),
      states = new Map(),
      active = new Map(),
      latest = new Map(),
      completedOccurrences = new Set(),
      seen = new Set(),
      days = new Set(),
      drawn = new Set(),
      celebrationDays = new Map();
    // Quote history is independent of task state. New targeted events must
    // correspond to a seed or prior add, and cannot revive a deleted ID.
    const defaults = new Map(defaultQuotes(d).map(q=>[q.id,q.text]));
    const quoteActive = new Set(defaults.keys());
    const quoteSeen = new Set(quoteActive);
    let lastCelebration = null;
    function rewards(day) {
      if (!celebrationDays.has(day))
        celebrationDays.set(day, {count:0, reached:new Set(), pose:'normal', rare:null});
      return celebrationDays.get(day);
    }
    for (const e of d.events) {
      check(
        obj(e) &&
          keys(e, e.op === 'complete' ? completeEventKeys : baseEventKeys) &&
          id(e.id) &&
          !seen.has(e.id) &&
          !items.has(e.id) &&
          validStamp(e.at) &&
          validDay(e.day),
      );
      if (e.localTime !== undefined)
        check(e.op === 'complete' && typeof e.localTime === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(e.localTime));
      if (e.celebration !== undefined)
        check(e.op === 'complete' && obj(e.celebration) && keys(e.celebration, celebrationKeys));
      if (e.frequencyAtCompletion !== undefined)
        check(e.op === 'complete' && items.get(e.target)?.kind === 'routine' &&
          ['daily','weekly','monthly','quarterly','semiannual','annual'].includes(e.frequencyAtCompletion));
      if (e.weight !== undefined)
        check(e.op === 'complete' && items.get(e.target)?.kind === 'task' &&
          (e.weight === null || index(e.weight, 3)));
      seen.add(e.id);
      if (e.op === 'quote-add' || e.op === 'quote-delete') {
        check(e.name===null && e.occurrence===null && e.undoOf===null);
        // Stage1 exposed a legacy target-less seam. Preserve its historical
        // XP, but do not infer a customization or invent a phrase from it.
        if(e.target===null) continue;
        check(d.quotes!==undefined && id(e.target) && !items.has(e.target) && !seen.has(e.target));
        if(e.op==='quote-add') {
          check(!quoteSeen.has(e.target));
          quoteSeen.add(e.target);quoteActive.add(e.target);
        } else {
          check(quoteActive.delete(e.target));
        }
        continue;
      }
      if (e.op === 'visit') {
        check(
          e.target === null &&
            e.name === null &&
            e.undoOf === null &&
            e.occurrence === null,
        );
        if (e.op === 'visit') { check(!days.has(e.day)); days.add(e.day); }
        continue;
      }
      const t = items.get(e.target);
      check(t && typeof e.name === 'string');
      const prev = states.get(t.id);
      if (e.op === 'register') {
        check(!prev);
        states.set(t.id, 'active');
      } else {
        check(prev && t.kind !== 'countdown');
        if (e.op === 'complete') {
          check(prev === 'active');
          if (t.kind === 'routine') {
            const occurrenceKey = t.id + ':' + e.occurrence;
            check(!completedOccurrences.has(occurrenceKey));
            completedOccurrences.add(occurrenceKey);
          }
          // Legacy routines used some non-midnight occurrence keys. Match the
          // migration/undo rule in routine-model.js: their local day identifies the occurrence.
          const origin = t.kind === 'routine' ? occurrenceDay(e) : '';
          const drawKey = t.id + ':' + origin;
          const first = !drawn.has(drawKey);
          drawn.add(drawKey); // legacy and subsequently undone completions also consume the draw
          const reward = rewards(e.day);
          reward.count++;
          const milestone = [3,5,10].includes(reward.count) && !reward.reached.has(reward.count)
            ? reward.count : null;
          if (milestone !== null) reward.reached.add(milestone);
          lastCelebration = {id:e.id, first, milestone, previousRare:reward.rare};
          if (e.celebration !== undefined) {
            const {draw, milestone:storedMilestone}=e.celebration;
            check((first ? ['normal','gold','legend'].includes(draw) : draw === null) && storedMilestone === milestone);
            Object.assign(reward,rewardPose(reward.rare,milestone,draw));
          } else reward.pose=reward.rare || 'normal';
          latest.set(t.id, e.id);
          active.set(e.id, e);
          states.set(t.id, 'done');
        } else if (e.op === 'undo') {
          const orig = active.get(e.undoOf);
          check(
            orig &&
              orig.target === t.id &&
              latest.get(t.id) === orig.id &&
              orig.occurrence === e.occurrence &&
              prev === 'done',
          );
          const reward=rewards(orig.day);
          reward.count--;
          reward.pose=reward.rare || 'normal'; // cancellation clears a milestone, never a rare appearance
          active.delete(orig.id);
          latest.delete(t.id);
          completedOccurrences.delete(t.id + ':' + orig.occurrence);
          states.set(t.id, 'active');
        } else if (e.op === 'hide' || e.op === 'skip') {
          check(prev === 'active' && (e.op !== 'skip' || t.kind === 'routine'));
          states.set(t.id, e.op === 'hide' ? 'hidden' : 'waiting');
        } else if (e.op === 'return') {
          check(
            prev === 'hidden' ||
              prev === 'waiting' ||
              (t.kind === 'routine' && prev === 'done'),
          );
          states.set(t.id, 'active');
        } else check(false);
      }
      check(e.op === 'undo' || e.undoOf === null);
      check(
        t.kind === 'routine' && ['complete', 'undo', 'skip'].includes(e.op)
          ? validStamp(e.occurrence)
          : e.occurrence === null,
      );
    }
    check(states.size === items.size);
    // Later event IDs cannot collide with quote IDs used only in the history.
    check([...quoteSeen].every(key=>!seen.has(key) && !items.has(key)));
    if(d.quotes!==undefined) {
      check(Array.isArray(d.quotes) && d.quotes.length===quoteActive.size);
      const expected=[...quoteActive], texts=new Set();
      for(let i=0;i<d.quotes.length;i++) {
        const q=d.quotes[i];
        check(obj(q) && keys(q, quoteKeys) && q.id===expected[i] && typeof q.text==='string' &&
          validQuote(q.text) && q.text===quoteText(q.text) && !texts.has(q.text));
        texts.add(q.text);
        // A seed must keep its canonical text; customization is add/delete,
        // never an in-place change that would bypass XP events.
        if(defaults.has(q.id)) check(q.text===defaults.get(q.id));
      }
    }
    return { states, active, latest, visitDays: days, celebrationDays, lastCelebration };
  }
  function completed(d) {
    return Array.from(replay(d).active.values());
  }
  // Callers may supply the completion selected from the current replay. The
  // appended event is still fully validated against the current history.
  function action(d, key, op, now = new Date(), occurrence = null, undoEvent = null) {
    const t = d.items.find((x) => x.id === key);
    check(
      t &&
        !t.deletedAt &&
        ['complete', 'undo', 'hide', 'return', 'skip'].includes(op),
    );
    let prev = null;
    if (op === 'undo') {
      if (undoEvent) prev = undoEvent;
      else {
        const current = replay(d);
        prev = current.active.get(current.latest.get(key));
      }
    }
    event(d, op, t, now, prev?.occurrence ?? occurrence, prev?.id ?? null);
    let validated;
    try {
      validated = replay(d);
    } catch (err) {
      d.events.pop();
      throw err;
    }
    t.updated = iso(now);
    return validated;
  }
  function parse(raw, { maxBytes: byteLimit = maxBytes, maxImportBytes: importLimit = maxImportBytes } = {}) {
    check(typeof raw === 'string');
    if (Number.isFinite(importLimit) && byteLength(raw) > importLimit)
      throw Error('ファイルサイズが大きすぎます。');
    const d = JSON.parse(raw);
    check(obj(d) && d.format === 'TaskPalette');
    if (d.version !== 1) throw Error('未対応のデータ版です。');
    check(
      keys(d, docKeys) &&
        Array.isArray(d.items) &&
        Array.isArray(d.events) &&
        typeof d.note === 'string' &&
        obj(d.settings) &&
        keys(d.settings, settingsKeys),
    );
    check(
      ['standard', 'piyochiku'].includes(d.settings.theme) &&
        typeof d.settings.privateMode === 'boolean' &&
        (d.settings.animations === undefined || typeof d.settings.animations === 'boolean') &&
        (d.settings.showGrowth === undefined || typeof d.settings.showGrowth === 'boolean') &&
        (d.settings.showGrowthHints === undefined || typeof d.settings.showGrowthHints === 'boolean'),
    );
    for (const key of ['introducedGrowthHints', 'usedGrowthHints']) {
      const ids = d.settings[key];
      if (ids !== undefined) check(Array.isArray(ids) && ids.every(id) && new Set(ids).size === ids.length);
    }
    if (d.settings.routineOrder !== undefined) {
      const o=d.settings.routineOrder;
      check(obj(o)&&keys(o,routineOrderKeys)&&date(o.day)&&Array.isArray(o.ids)&&o.ids.every(id)&&new Set(o.ids).size===o.ids.length);
    }
    const seen = new Set();
    for (const t of d.items) {
      check(
        obj(t) &&
          id(t.id) &&
          !seen.has(t.id) &&
          typeof t.name === 'string' &&
          t.name.trim() &&
          stamp(t.created) &&
          stamp(t.updated) &&
          Number.isSafeInteger(t.order) &&
          t.order >= 0 &&
          (t.note === undefined || validItemNote(t.note)),
      );
      seen.add(t.id);
      switch (t.kind) {
        case 'task':
          check(
            keys(t, taskKeys) &&
              (t.deletedAt === undefined || stamp(t.deletedAt)) &&
              index(t.priority, 2) &&
              index(t.progress, 3) &&
              (t.weight === null || index(t.weight, 3)) &&
              (t.due === null || date(t.due)),
          );
          break;
        case 'countdown':
          if (t.iconId === undefined) t.iconId = null;
          check(keys(t, countdownKeys) && date(t.date) && (t.iconId === null || id(t.iconId)));
          break;
        case 'routine':
          check(keys(t, routineKeys));
          if(t.heldDates!==undefined) {
            check(Array.isArray(t.heldDates) && t.heldDates.length <= maxHeldDates && t.heldDates.every((pair,i,all)=>
              Array.isArray(pair) && pair.length===2 && pair.every(date) && pair[0]<=pair[1]
              && (!i || all[i-1][1]<pair[0])));
          }
          check([t.starts,t.through,t.armed].every(v=>v===undefined||date(v)) &&
            (t.holidayMode===undefined || ['none','before','after','skip'].includes(t.holidayMode)) &&
            (t.holidays===undefined || typeof t.holidays==='boolean') &&
            (t.weekend===undefined || typeof t.weekend==='boolean') &&
            (t.holidayMode===undefined || t.holidayMode==='none' || t.weekend!==false || t.holidays!==false) &&
            (t.lastReason===undefined || ['完了済み','今回はしない'].includes(t.lastReason)));
          check(
            [
              'daily',
              'weekly',
              'monthly',
              'quarterly',
              'semiannual',
              'annual',
            ].includes(t.frequency) &&
              typeof t.time === 'string' &&
              /^([01]\d|2[0-3]):[0-5]\d$/.test(t.time) &&
              Array.isArray(t.weekdays) &&
              t.weekdays.every((v) => index(v, 6)) &&
              new Set(t.weekdays).size === t.weekdays.length &&
              (t.frequency !== 'weekly' || t.weekdays.length) &&
              (t.monthDay === 'last' ||
                (index(t.monthDay, 31) && t.monthDay > 0)) &&
              index(t.month, 12) &&
              t.month > 0 &&
              (t.next === null || stamp(t.next)),
          );
          break;
        default:
          check(false);
      }
    }
    if (d.settings.routineOrder !== undefined) {
      // Deletion retains the item as a tombstone; an old daily rank can still
      // reference it, but must not reference absent IDs or a different kind.
      const routineIds = new Set(d.items.filter(t => t.kind === 'routine').map(t => t.id));
      check(d.settings.routineOrder.ids.every(key => routineIds.has(key)));
    }
    const {states} = replay(d);
    for (const t of d.items) {
      if (t.deletedAt !== undefined) check(stamp(t.deletedAt) && (['routine', 'countdown'].includes(t.kind) || (t.kind === 'task' && states.get(t.id) === 'hidden')));
    }
    if(d.badgeAwards !== undefined || d.badgeFacts !== undefined) {
      const badges=typeof module==='undefined' ? PaletteBadges : require('./badge-model.js');
      check(badges.validate(d));
    }
    if (Number.isFinite(byteLimit) && byteLength(JSON.stringify(d)) > byteLimit)
      throw Error('保存データの上限を超えています。');
    return d;
  }
  return { empty, day, date, stamp, create, action, visit, parse, replay, completed, uid, rewardPose, itemNoteLimit, itemNoteLength, validItemNote, quotes, quoteFor, quoteText, quoteLimit, quoteAdd, quoteDelete, occurrenceDay, byteLength, exportJSON, canSaveBytes, backupCapacity, maxBytes, maxSaveBytes, maxImportBytes, maxRestoreHeadroom, capacityWarningBytes, maxHeldDates };
})();
if (typeof module !== 'undefined') module.exports = PaletteData;
