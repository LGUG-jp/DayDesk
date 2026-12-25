// Local calendar days enter as YYYY-MM-DD. UTC midnight gives an ordinal, not a duration through DST.
const PaletteCountdowns = (() => {
  'use strict';
  const D = typeof module === 'undefined' ? PaletteData : require('./data.js');
  const live = (doc,id) => doc.items.find(i => i.kind === 'countdown' && !i.deletedAt && i.id === id);
  const cmp = (a,b) => a.date.localeCompare(b.date) || a.order-b.order || a.id.localeCompare(b.id);
  function groups(doc,today) {
    const rows = doc.items.filter(i => i.kind === 'countdown' && !i.deletedAt);
    return {
      upcoming: rows.filter(i => i.date >= today).sort(cmp),
      past: rows.filter(i => i.date < today).sort((a,b) => b.date.localeCompare(a.date) || cmp(a,b)),
    };
  }
  function label(date,today) {
    const n = (Date.parse(date)-Date.parse(today))/86400000;
    return n === 0 ? '本日！' : n > 0 ? 'あと'+n+'日' : -n+'日前';
  }
  function save(doc,id,{name,date,iconId,note},now=new Date()) {
    name = name.trim();
    if (!name || !D.date(date) || date < '0001-01-01' ||
        !(iconId === null || (typeof iconId === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(iconId))))
      throw Error('予定名と正しい日付を入力してください。');
    if (note !== undefined && !D.validItemNote(note))
      throw Error('メモは5,000文字以内で入力してください。');
    const item = id === null ? D.create(doc,'countdown',name,now) : live(doc,id);
    if (!item) throw Error('この予定は変更できません。');
    Object.assign(item,{name,date,iconId,updated:now.toISOString()});
    if (note !== undefined) {
      if (note) item.note = note;
      else delete item.note;
    }
    return item;
  }
  function remove(doc,id,now=new Date()) {
    const item = live(doc,id);
    if (!item) return false;
    item.deletedAt = item.updated = now.toISOString();
    delete item.note;
    return true;
  }
  return {groups,label,live,save,remove};
})();
if (typeof module !== 'undefined') module.exports = PaletteCountdowns;
