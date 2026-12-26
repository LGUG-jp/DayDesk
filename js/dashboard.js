// #3 レビュー用。日時以外は架空データで、端末への保存は行わない。
const $ = selector => document.querySelector(selector);
const dialog = $('dialog');
const taskNames = ['説明資料を作る','会議の出欠を回答','旅行のしおりを作る','定期券を更新する','図書館に本を返す','研修資料を見直す','会場の予約を確認','週末の買い物','写真を整理する','ホテルを予約'];
const routineNames = ['月次レポートの作成','週間予定の確認','定例会議の準備','メール確認','データの保存','日誌を記入','デスクの整理','明日の準備'];
const trips = ['温泉旅行','冬の旅行','ライブ','誕生日','お花見','春の旅行'];
const tripIcons = ['onsen','new-year','microphone','cake','sakura','train'].map(id => 'event-'+id);
const statuses = ['未着手','着手中','保留中','回答待ち'];
const weights = ['ライト','ミドル','ヘビー','超ヘビー'];
let weightTheme = 0;
const dates = [5,11,26,32,98,112];
const deadlines = [['today','本日まで'],['near','明日まで'],['soon','あと3日'],['later','あと14日']];
let plans, historyItems, hiddenItems, waitingItems;
let privateMode = false;

function tick() {
  const now = new Date();
  $('#date').textContent = now.toLocaleDateString('ja-JP',{month:'long',day:'numeric',weekday:'short'});
  $('#clock').textContent = now.toTimeString().slice(0,5);
  tick.quoteSync?.(now);
  clearTimeout(tick.timer);
  tick.timer = setTimeout(tick,60000 - now.getSeconds()*1000 - now.getMilliseconds());
}
document.addEventListener('visibilitychange',tick);
window.addEventListener('pageshow',tick);
tick();

function element(tag, text, className = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}
function iconImage(item, className = '', alt = '') {
  const wrapper = element('span','','asset-icon '+className);
  const img = document.createElement('img');
  img.alt = alt;
  img.src = item.src;
  img.draggable = false;
  img.onerror = () => {
    img.remove();
    wrapper.textContent = alt ? '◇' : '';
    if (alt) wrapper.setAttribute('aria-label',alt);
  };
  wrapper.append(img);
  if (alt) {
    wrapper.title = alt;
    wrapper.setAttribute('role','img');
    wrapper.setAttribute('aria-label',alt);
    img.alt = '';
  } else wrapper.setAttribute('aria-hidden','true');
  return wrapper;
}
function weightIcon(level) {
  const item = ICONS.weight[weightTheme*4+level];
  return iconImage(item,'weight-icon',weights[level]);
}
function refreshWeights() {
  document.querySelectorAll('#tasks [data-weight]').forEach(row => {
    row.querySelector('.weight-icon')?.remove();
    (row.querySelector('.status-dot') || row.querySelector('.name')).after(weightIcon(Number(row.dataset.weight)));
  });
}
$('.portrait').append(iconImage(ICONS.mascot,'mascot-icon'));
// The sticky title can cover natively scrolled focus targets, particularly
// when Shift+Tab moves backwards. Adjust only the open dialog's own scroll.
function revealInDialog(node) {
  if (!dialog.open || !$('#contents').contains(node)) return;
  const rect=node.getBoundingClientRect();
  const top=dialog.querySelector('.line').getBoundingClientRect().bottom+6;
  const bottom=dialog.getBoundingClientRect().bottom-6;
  if (bottom<=top) return;
  if (rect.height > bottom-top) {
    // An unusually tall control cannot all fit: keep its beginning visible.
    if (rect.top < top || rect.top > bottom) dialog.scrollTop += rect.top-top;
  } else if (rect.top < top) dialog.scrollTop -= top-rect.top;
  else if (rect.bottom > bottom) dialog.scrollTop += rect.bottom-bottom;
}
dialog.addEventListener('focusin',e=>revealInDialog(e.target));
function show(title, lines) {
  dialog.querySelectorAll('.line .dialog-action').forEach(node => node.remove());
  $('#title').textContent = title;
  $('#contents').textContent = lines.join('\n') || '該当する項目はありません。';
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
function counts(doneCount=historyItems.length) {
  $('#task-count').textContent = $('#tasks').childElementCount + '件';
  $('#routine-count').textContent = $('#routines').childElementCount + '件';
  $('output').textContent = doneCount;
}
function appendRow(list, name, badge, traits) {
  const row = element('div','','entry');
  const check = document.createElement('input');
  check.type = 'checkbox';
  check.setAttribute('aria-label',name + 'を完了');
  check.onchange = () => {
    historyItems.unshift(name);
    const next = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    counts();
    (next?.querySelector('input') || list.parentElement.querySelector('button')).focus();
  };
  const label = element('button',name,'name');
  label.title = name;
  label.onclick = () => show('全文',[name,badge?.[1] || '']);
  row.append(check,label);
  if (traits) {
    const status = element('span','','status-dot status-'+traits.status);
    status.title = statuses[traits.status];
    status.setAttribute('role','img');
    status.setAttribute('aria-label',statuses[traits.status]);
    row.dataset.weight = traits.weight;
    row.append(status, weightIcon(traits.weight));
    label.onclick = () => show('全文',[name,badge?.[1] || '',statuses[traits.status],weights[traits.weight]]);
  }
  if (badge) row.append(element('span',badge[1],'badge '+badge[0]));
  list.append(row);
}
function drawPlans() {
  const box = $('#plans');
  box.replaceChildren();
  document.querySelector("#privacy").classList.toggle('visible-plans', !privateMode);
  $('#privacy span').textContent = privateMode ? '表示する' : '隠す';
  $('#all').disabled = privateMode;
  $('#all').textContent = privateMode ? '非表示中' : 'すべて表示（'+plans.length+'件）';
  if (privateMode) return;
  plans.slice(0,5).forEach(([name,days,iconId], index) => {
    const row = element('div','','entry');
    const label = element('button',name,'name');
    label.onclick = () => editPlanIcon(index);
    const badge = element('span','あと ','badge');
    badge.append(element('b',days),' 日');
    row.append(iconImage(ICONS.events.find(i=>i.id===iconId) || ICONS.events.find(i=>i.id==='event-star'),'event-icon'),label,badge);
    box.append(row);
  });
}
function editPlanIcon(index) {
  if (privateMode) return;
  const [name,days,iconId] = plans[index];
  show('予定のアイコンを選ぶ',[name,'あと'+days+'日']);
  const gallery = element('div','','icon-gallery');
  gallery.setAttribute('aria-label','予定のアイコン80種類');
  ICONS.events.forEach(item => {
    const button = element('button','','icon-choice');
    button.type = 'button';
    button.setAttribute('aria-pressed',String(iconId===item.id));
    button.append(iconImage(item,'gallery-icon'),element('span',item.label));
    button.onclick = () => {
      plans[index][2] = item.id;
      drawPlans();
      dialog.close();
      const target = $('#plans').children[index]?.querySelector('button') || $('#all');
      target.focus();
    };
    gallery.append(button);
  });
  $('#contents').append(gallery);
  gallery.querySelector('[aria-pressed=true]')?.focus();
}
function showAllPlans() {
  if (privateMode) return;
  show('すべての予定',[]);
  const list=element('div','','all-plans-list');
  plans.forEach(([name,days,iconId],index)=>{
    const button=element('button',name+'　あと'+days+'日','all-plan');
    button.prepend(iconImage(ICONS.events.find(i=>i.id===iconId)||ICONS.events.find(i=>i.id==='event-star'),'event-icon'));
    button.onclick=()=>editPlanIcon(index);
    list.append(button);
  });
  $('#contents').replaceChildren(plans.length?list:element('p','該当する項目はありません。'));
}
const modeSelect = document.createElement('select');
modeSelect.id = 'mode';
modeSelect.setAttribute('aria-label', '表示データ');
for (const [value, text] of [
  ['sample', '見本：標準（保存なし）'],
  ['empty', '見本：0件'],
  ['many', '見本：100件'],
  ['long', '見本：長文'],
  ['personal', '自分のデータ'],
]) {
  const opt = element('option', text);
  opt.value = value;
  if (value === 'personal') opt.selected = true;
  modeSelect.append(opt);
}
// A quick-add draft is not saved, but must not cross the personal/sample boundary.
let displayedMode = modeSelect.value;
let personalTaskDraft = '';
function syncModeControls() {
  const next = modeSelect.value;
  if (displayedMode !== next) {
    const input = $('#add input');
    if (displayedMode === 'personal') personalTaskDraft = input.value;
    input.value = next === 'personal' ? personalTaskDraft : '';
    if (next === 'personal') personalTaskDraft = '';
    displayedMode = next;
  }
  $('#mode-exit').hidden = next === 'personal';
  if (dialog.open && !dialog.contains(modeSelect)) dialog.close();
}
function settingsSection(heading, rows) {
  const section = element('section', '', 'settings-section');
  const group = element('div', '', 'settings-group');
  group.append(...rows);
  section.append(element('h3', heading, 'settings-heading'), group);
  return section;
}
function settingsRow(title, desc, control, { sub = false, descId = '' } = {}) {
  const row = element('label', '', sub ? 'settings-row settings-subrow' : 'settings-row');
  const body = element('span', '', 'settings-row-body');
  body.append(element('span', title, 'settings-row-title'));
  if (desc) {
    const note = element('span', desc, 'settings-row-desc');
    if (descId) {
      note.id = descId;
      control.setAttribute('aria-describedby', descId);
    }
    body.append(note);
  }
  row.append(body, control);
  return row;
}
function settingsLinkRow(id, title, desc, fn) {
  const btn = element('button', '', 'settings-row settings-link');
  btn.type = 'button';
  if (id) btn.id = id;
  btn.setAttribute('aria-label', title);
  btn.onclick = fn;
  const body = element('span', '', 'settings-row-body');
  body.append(element('span', title, 'settings-row-title'));
  if (desc) {
    const note = element('span', desc, 'settings-row-desc');
    if (id) {
      note.id = id + '-desc';
      btn.setAttribute('aria-describedby', note.id);
    }
    body.append(note);
  }
  const chevron = element('span', '›', 'settings-chevron');
  chevron.setAttribute('aria-hidden', 'true');
  btn.append(body, chevron);
  return btn;
}
function modeRow() {
  return settingsRow('表示データ', '見本切替（見本は保存されません）', modeSelect, {
    descId: 'settings-mode-desc',
  });
}
$('#mode-exit').onclick = () => {
  modeSelect.value = 'personal';
  modeSelect.dispatchEvent(new Event('change'));
  $('#guide').focus(); // The shortcut itself is no longer visible.
};
function reset() {
  const mode = modeSelect.selectedIndex;
  if (modeSelect.value === 'personal') return;
  const sample = (names,n=names.length) => Array.from({length:[n,0,100,n][mode]},(_,i) =>
    [names[i%names.length], '', names[i%names.length]+' '+(i+1), names[i%names.length]+'（日程と参加者の確認・資料の準備）'.repeat(6)][mode]);
  historyItems = sample(['資料を送付','電話を折り返す','会議室を予約','アンケート集計','通知文を作成','日程調整','メール返信','書類を整理']);
  hiddenItems = sample(['机の配置を考える','カタログを取り寄せる']);
  waitingItems = sample(['書類の整理　毎週金曜','実績集計　月末']);
  $('#hidden-list').textContent = '▸　非表示リスト　'+hiddenItems.length+'件';
  $('#waiting').textContent = '▸　待機中　'+waitingItems.length+'件';
  $('#tasks').replaceChildren();
  $('#routines').replaceChildren();
  sample(taskNames).forEach((name,i) => appendRow($('#tasks'),name,deadlines[i] && ['deadline '+deadlines[i][0],deadlines[i][1]],{status:i%4,weight:[3,0,2,1][i%4]}));
  sample(routineNames).forEach((name,i) => appendRow($('#routines'),name,['',['毎月21日','毎週月曜','毎週水曜'][i] || '毎日']));
  plans = sample(trips).map((name,i) => [name,dates[i] ?? i+110,tripIcons[i%tripIcons.length]]);
  $('.note textarea').value = sample(['水曜の会議は第2会議室','帰りにコーヒー豆']).join('\n');
  document.querySelectorAll('.list,.note textarea,#plans').forEach(node => node.scrollTop = 0);
  counts();
  drawPlans();
}
modeSelect.onchange = () => {
  const keepSettings = dialog.open && dialog.contains(modeSelect);
  syncModeControls();
  reset();
  if (keepSettings) {
    $('#guide').onclick();
    modeSelect.focus();
  }
};
$('#add').onsubmit = event => {
  event.preventDefault();
  const input = $('#add input');
  if (!input.value.trim()) return;
  appendRow($('#tasks'),input.value.trim());
  input.value = '';
  $('#tasks').scrollTop = $('#tasks').scrollHeight;
  input.focus();
  counts();
};
$('#new-routine').onclick = () => {
  show('ルーチン追加',['見本では毎日として追加します。']);
  const form = document.createElement('form');
  const input = document.createElement('input');
  input.type = 'text';
  input.setAttribute('aria-label','ルーチン名');
  form.append(input,element('button','追加'));
  $('#contents').append(form);
  form.onsubmit = event => {
    event.preventDefault();
    if (!input.value.trim()) return;
    appendRow($('#routines'),input.value.trim(),['','毎日']);
    $('#routines').scrollTop = $('#routines').scrollHeight;
    counts();
    dialog.close();
  };
  input.focus();
};
$('#privacy').onclick = () => { privateMode = !privateMode; if (privateMode) $('#contents').replaceChildren(); drawPlans(); };
$('#all').onclick = showAllPlans;
$('#history').onclick = () => show('今日の完了',historyItems);
$('#hidden-list').onclick = () => show('非表示リスト',hiddenItems);
$('#waiting').onclick = () => show('待機中',waitingItems);
$('#guide').onclick = () => {
  show('表示設定',[]);
  const panel = element('div','','settings-panel');
  const notice = element(
    'p',
    '見本モードでは入力内容は保存されません。自分のデータに戻るには「表示データ」で「自分のデータ」を選ぶか、右上の「見本表示中（戻る）」を押してください。',
    'settings-notice',
  );
  const select = document.createElement('select');
  select.setAttribute('aria-label','重さのテーマ');
  ['スタンダード','ぴよちく'].forEach(name => select.append(element('option',name)));
  select.selectedIndex = weightTheme;
  select.onchange = () => { weightTheme = select.selectedIndex; refreshWeights(); };
  panel.append(
    notice,
    settingsSection('見た目',[
      settingsRow('重さのテーマ','重さの値は変えず、アイコンの絵柄だけ切り替え',select,{descId:'settings-theme-desc'}),
    ]),
    settingsSection('表示データ',[modeRow()]),
  );
  $('#contents').replaceChildren(panel);
};
syncModeControls();
if (modeSelect.value !== 'personal') reset();
