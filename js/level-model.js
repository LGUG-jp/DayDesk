// Level celebrations are a consequence of a committed local operation, never an XP source.
const PaletteLevel = (() => {
  'use strict';
  const Growth = typeof module === 'undefined' ? PaletteGrowth : require('./growth-model.js');
  const {rules} = Growth;
  const hints = Object.freeze([
    {id:'weight', text:'タスクの重さは行のアイコンから設定できるよ。'},
    {id:'deadline', text:'タスク名を押すと締め切りを設定できるよ。'},
    {id:'reorder', text:'行の左端をドラッグしたり、上下キーを使ったりして並び替えられるよ。'},
    {id:'routine', text:'繰り返す仕事はルーチンに登録しよう。次の出番に自動で復活するよ！', registration:'routine'},
    {id:'hide', text:'今日は取りかからないタスクは「今日はしない」でいったん隠せるよ。'},
    {id:'memo', text:'ちょっとした覚え書きは付箋メモに直接入力できるよ。'},
    {id:'countdown', text:'大切な予定をカウントダウンに登録してみよう！', registration:'countdown'},
    {id:'plan-icon', text:'予定のイラストを選んで、ひと目で分かるようにできるよ。'},
    {id:'privacy', text:'画面を見せるときは目のボタンで予定を隠せるよ。'},
    {id:'holiday', text:'ルーチンは土日や祝日に合わせて出番を調整できるよ。'},
    {id:'history', text:'「今日の完了」の詳細ボタンから過去の完了履歴を確認できるよ。'},
    {id:'undo', text:'間違えて完了したら、今日の完了の詳細から取り消せるよ。'},
    {id:'settings', text:'表示設定から重さの絵柄や演出を切り替えられるよ。'},
    {id:'backup', text:'セーブ・ロードからセーブデータ(JSON)を保存すると、大切なデータを別の場所に保管できるよ。'},
  ]);
  // Only evidence visible in this document or explicitly recorded feature IDs;
  // do not invent use history from an old backup or duplicate the user's text.
  function used(doc) {
    const result = new Set(doc.settings.usedGrowthHints || []);
    const items = doc.items, events = doc.events;
    const has = (kind, predicate = () => true) => items.some(x => x.kind === kind && predicate(x));
    if (has('task', x => x.weight != null) || events.some(e => e.weight != null)) result.add('weight');
    if (has('task', x => x.due != null)) result.add('deadline');
    const orderById = new Map(items.filter(x => x.kind === 'task').map(x => [x.id, x.order]));
    const registered = events.filter(e => e.op === 'register' && orderById.has(e.target));
    if (registered.some((e,i) => i && orderById.get(e.target) < orderById.get(registered[i-1].target)) || doc.settings.routineOrder) result.add('reorder');
    if (has('routine')) result.add('routine');
    const deletedAt=new Map(items.filter(x=>x.deletedAt).map(x=>[x.id,x.deletedAt]));
    if (events.some(e => e.op === 'hide' && deletedAt.get(e.target)!==e.at)) result.add('hide');
    if (doc.note.trim()) result.add('memo');
    if (has('countdown')) result.add('countdown');
    if (has('countdown', x => x.iconId != null)) result.add('plan-icon');
    if (doc.settings.privateMode) result.add('privacy');
    if (has('routine', x => x.holidayMode && x.holidayMode !== 'none')) result.add('holiday');
    if (events.some(e => e.op === 'undo')) { result.add('undo'); result.add('history'); }
    if (doc.settings.theme !== 'standard' || doc.settings.animations !== undefined || doc.settings.showGrowth !== undefined || doc.settings.showGrowthHints !== undefined) result.add('settings');
    return result;
  }
  function rememberUsed(doc, id) {
    if (!hints.some(h => h.id === id)) return false;
    const saved = doc.settings.usedGrowthHints || [];
    if (saved.includes(id)) return false;
    doc.settings.usedGrowthHints = [...saved, id];
    return true;
  }
  function nextHint(doc) {
    if (doc.settings.showGrowthHints === false) return null;
    const seen = new Set([...used(doc), ...(doc.settings.introducedGrowthHints || [])]);
    const hint = hints.find(h => !seen.has(h.id));
    if (!hint) return null;
    return {id:hint.id,text:hint.text,
      ...(hint.registration ? {xp:`新規登録で最大${rules.register[hint.registration]} XP（登録合計は1日${rules.registrationLimit} XPまで）`} : {})};
  }
  function plan(previous, next, doc) {
    if (doc.settings.showGrowth === false || next.highestLevel <= previous.highestLevel || next.level <= previous.highestLevel) return null;
    const from = previous.level, to = next.level, peak = previous.highestLevel;
    const crossed = n => peak < n && n <= to;
    const multiple = n => Math.floor(to/n)*n;
    let kind='normal', milestone=to;
    if (crossed(100)) { kind='hundred'; milestone=100; }
    else if (crossed(50)) { kind='fifty'; milestone=50; }
    else if (crossed(multiple(10))) { kind='ten'; milestone=multiple(10); }
    else if (crossed(multiple(5))) { kind='five'; milestone=multiple(5); }
    return {from,to,kind,milestone,hint:to<=15 ? nextHint(doc) : null};
  }
  // Both an XP-bearing local action and a new highest are necessary. Startup
  // visits, routine auto-return, settings changes, restoration and peer reads
  // must not generate a celebration.
  function isLocalAward(events) {
    return events.some(e => ['register','complete','quote-add','quote-delete'].includes(e.op));
  }
  return {hints, used, rememberUsed, nextHint, plan, isLocalAward};
})();
if (typeof module !== 'undefined') module.exports = PaletteLevel;
