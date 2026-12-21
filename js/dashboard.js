// #3 レビュー用。日時以外は架空データで、端末への保存は行わない。
const $ = selector => document.querySelector(selector);
const dialog = $('dialog');
const taskNames = ['説明資料を作る','会議の出欠を回答','旅行のしおりを作る','定期券を更新する','図書館に本を返す','研修資料を見直す','会場の予約を確認','週末の買い物','写真を整理する','ホテルを予約'];
const routineNames = ['月次レポートの作成','週間予定の確認','定例会議の準備','メール確認','データの保存','日誌を記入','デスクの整理','明日の準備'];
const trips = ['♨️　温泉旅行','🎍　冬の旅行','🎸　ライブ','🎂　誕生日','🌸　お花見','🚄　春の旅行'];
const dates = [5,11,26,32,98,112];
const deadlines = [['today','本日まで！'],['near','明日まで'],['soon','あと3日'],['later','あと14日']];
let plans, historyItems, hiddenItems, waitingItems;
let privateMode = false;

const dailyMessages = [
  'ひとつ終えたら、ひと息つこう。',
  '小さな一歩も、今日の一歩。',
  '迷ったら、気になる一つから。',
  '背伸びをひとつ、肩の力をふっと。',
  '明日の自分に、ひとことメモを。',
  '今日は何を楽しみにしよう？',
  'ゆっくり進む日もあっていい。',
  '机の上に、ひとつ分の余白を。',
  '思いついたら、まず書いておこう。',
  '今日できたことを数えてみよう。'
];

function messageFor(date) {
  // 現地の年月日を通し番号にして、日付の途中で変わらないようにする。
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
  return dailyMessages[day % dailyMessages.length];
}

function tick() {
  const now = new Date();
  $('#date').textContent = now.toLocaleDateString('ja-JP',{month:'long',day:'numeric',weekday:'short'});
  $('#clock').textContent = now.toTimeString().slice(0,5);
  const message = messageFor(now);
  if ($('#message').textContent !== message) $('#message').textContent = message;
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
function show(title, lines) {
  $('#title').textContent = title;
  $('#contents').textContent = lines.join('\n') || '該当する項目はありません。';
  dialog.showModal();
  dialog.scrollTop = 0;
}
function counts() {
  $('#task-count').textContent = $('#tasks').childElementCount + '件';
  $('#routine-count').textContent = $('#routines').childElementCount + '件';
  $('output').textContent = historyItems.length;
}
function appendRow(list, name, badge) {
  const row = element('div','','entry');
  const check = document.createElement('input');
  check.type = 'checkbox';
  check.setAttribute('aria-label',name + 'を完了');
  check.onchange = () => {
    historyItems.unshift(name);
    const next = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    counts();
    (next?.firstChild || list.parentElement.querySelector('button')).focus();
  };
  const label = element('button',name,'name');
  label.title = name;
  label.onclick = () => show('全文',[name,badge?.[1] || '']);
  row.append(check,label);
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
  plans.slice(0,5).forEach(([name,days]) => {
    const row = element('div','','entry');
    const label = element('button',name,'name');
    label.onclick = () => show('カウントダウン',[name,'あと'+days+'日']);
    const badge = element('span','あと ','badge');
    badge.append(element('b',days),' 日');
    row.append(label,badge);
    box.append(row);
  });
}
function reset() {
  const mode = $('#mode').selectedIndex;
  const sample = (names,n=names.length) => Array.from({length:[n,0,100,n][mode]},(_,i) =>
    [names[i%names.length], '', names[i%names.length]+' '+(i+1), names[i%names.length]+'（日程と参加者の確認・資料の準備）'.repeat(6)][mode]);
  historyItems = sample(['資料を送付','電話を折り返す','会議室を予約','アンケート集計','通知文を作成','日程調整','メール返信','書類を整理']);
  hiddenItems = sample(['机の配置を考える','カタログを取り寄せる']);
  waitingItems = sample(['書類の整理　毎週金曜','実績集計　月末']);
  $('#hidden-list').textContent = '▸　非表示リスト　'+hiddenItems.length+'件';
  $('#waiting').textContent = '▸　待機中　'+waitingItems.length+'件';
  $('#tasks').replaceChildren();
  $('#routines').replaceChildren();
  sample(taskNames).forEach((name,i) => appendRow($('#tasks'),name,deadlines[i] && ['deadline '+deadlines[i][0],deadlines[i][1]]));
  sample(routineNames).forEach((name,i) => appendRow($('#routines'),name,['',['毎月21日','毎週月曜','毎週水曜'][i] || '毎日']));
  plans = sample(trips).map((name,i) => [name,dates[i] ?? i+110]);
  $('textarea').value = sample(['水曜の会議は第2会議室','帰りにコーヒー豆']).join('\n');
  document.querySelectorAll('.list,textarea,#plans').forEach(node => node.scrollTop = 0);
  counts();
  drawPlans();
}
$('#mode').onchange = reset;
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
$('#privacy').onclick = () => { privateMode = !privateMode; drawPlans(); };
$('#all').onclick = () => show('すべての予定',plans.map(([name,d]) => name+'　あと'+d+'日'));
$('#history').onclick = () => show('今日の完了',historyItems);
$('#hidden-list').onclick = () => show('非表示リスト',hiddenItems);
$('#waiting').onclick = () => show('待機中',waitingItems);
$('#guide').onclick = () => show('表示見本',['右上の選択欄で件数を切り替えられます。','項目名を押すと全文が開きます。','見本の切り替えや再読み込みで入力内容は消えます。']);
reset();
