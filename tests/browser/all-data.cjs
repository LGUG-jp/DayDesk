// Integration QA: only artificial data, real file/loopback app entry, no production service.
'use strict';
const {launchClockedProfile,closeForRestart}=require('./helpers/clocked-profile.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const http=require('node:http');
const {pathToFileURL}=require('node:url');

const root=path.resolve(__dirname,'../..');
const file=pathToFileURL(path.join(root,'index.html')).href;
const day='2026-12-22', nextDay='2026-12-23';
const synthetic='架空QA_統合';
const activeName=synthetic+' <b>資料</b>';
const inertSample='<script type="text/plain">架空の引用</script>';
const memo=synthetic+' のメモ\n<b>文字列</b>\n'+inertSample+'\n\n'+'長い架空の一行'.repeat(120)+'\n日本語🙂 末尾\n';
const countdownName=synthetic+' <b>旅行</b>';
const errors=[], networkProblems=[], consoleMessages=[];
const requests=[];
let server, context, page, working;
let url;
const now=(d=day)=>new Date(d+'T10:00:00+09:00');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.webp':'image/webp','.ico':'image/x-icon'};
async function serve(req,res){
  requests.push([req.method,req.url]);
  try{
    assert.equal(req.method,'GET');
    const u=new URL(req.url,'http://127.0.0.1');
    assert.equal(u.search,'');
    const relative=decodeURIComponent(u.pathname).replace(/^\/qa-app\//,'')||'index.html';
    assert.match(relative,/^(?:index\.html|(?:js|css|assets)\/[A-Za-z0-9_.\/-]+)$/);
    assert(!relative.split('/').includes('..'));
    const bytes=await fs.readFile(path.join(root,relative));
    res.writeHead(200,{'Content-Type':mime[path.extname(relative)]||'application/octet-stream'}).end(bytes);
  }catch(e){
    // A normal browser may request a default favicon outside the subpath.
    if(req.url!=='/favicon.ico') networkProblems.push('unexpected request '+req.method+' '+req.url);
    res.writeHead(404).end();
  }
}
const ready=()=>page.waitForFunction(()=>!document.querySelector('main').inert && document.querySelector('#storage').textContent==='セーブ・ロード');
const button=name=>page.getByRole('button',{name,exact:true});
const label=name=>page.getByLabel(name,{exact:true});
const closeDialog=()=>page.locator('dialog form[method=dialog] button').click();
const task=name=>page.locator('#tasks .entry').filter({has:page.getByRole('button',{name,exact:true})});
const routine=name=>page.locator('#routines .entry').filter({has:page.getByRole('button',{name,exact:true})});

async function launch(profile,entry,d=day,maskedBoot=false){
  if(context) await closeForRestart(context);
  context=await launchClockedProfile(path.join(working,profile),{
    executablePath:process.env.CHROMIUM_PATH||undefined,
    args:['--no-sandbox','--disable-dev-shm-usage'],acceptDownloads:true,
    viewport:{width:1920,height:1080},locale:'ja-JP',timezoneId:'Asia/Tokyo',
    offline:entry.startsWith('file:'),
  });
  await context.route('**/*',route=>{
    const request=route.request();
    if(/^https?:/.test(request.url()) && !request.url().startsWith(url)){
      networkProblems.push(request.method()+' external '+request.url());
      return route.abort();
    }
    return route.continue();
  });
  page=await context.newPage();page.setDefaultTimeout(8000);
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',msg=>consoleMessages.push(msg.text()));
  page.on('request',r=>{
    if(r.url().includes(synthetic)||r.postData()?.includes(synthetic)) networkProblems.push('fixture in request');
  });
  if(maskedBoot) await page.addInitScript((token)=>{
    window.qaExposures=[];
    new MutationObserver(records=>{
      for(const r of records){
        const nodes=r.type==='childList'?[...r.addedNodes]:[r.target];
        for(const n of nodes){
          if(n.nodeType===1 && n.matches('script,style')) continue;
          if(n.textContent?.includes(token) || (n.nodeType===1 && [...n.attributes].some(a=>a.value.includes(token)))) window.qaExposures.push(token);
        }
      }
    }).observe(document,{subtree:true,childList:true,attributes:true,characterData:true});
  },countdownName);
  await page.clock.install({time:new Date(now(d).getTime()-1000)});
  await page.clock.pauseAt(now(d));
  await page.goto(entry);await ready();
  if(await page.locator('#welcome-dialog').count()) await page.locator('#welcome-start').click();
}
async function exportData(){
  await ready();await page.locator('#storage').click();
  const [dl]=await Promise.all([page.waitForEvent('download'),button('セーブデータ(JSON)を保存').click()]);
  const data=JSON.parse(await fs.readFile(await dl.path(),'utf8'));await closeDialog();return data;
}
async function restore(data){
  await page.locator('#storage').click();
  await label('ロードするデータ(JSON)を選択').setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data),'utf8')});
  await button('全件を置き換える').click();
  await page.getByText('復元しました。',{exact:true}).waitFor();await closeDialog();await ready();
}
async function addTask(name){
  await page.locator('#add input').fill(name);await page.locator('#add input').press('Enter');await ready();
}
async function addRoutine(name,cycle='daily',opts={}){
  await page.locator('#new-routine').click();await label('ルーチン名').fill(name);
  await label('周期').selectOption(cycle);
  if(cycle==='daily') await label('出現時刻').fill(opts.time||'00:00');
  if(cycle==='weekly'){await label('火').check();await label('金').check();}
  if(cycle==='annual') await label('指定月').selectOption(opts.month||'12');
  if(cycle==='annual'||cycle==='monthly') await page.getByRole('radiogroup',{name:'指定日',exact:true}).getByRole('radio',{name:(opts.dom||'22')==='last'?'月末':(opts.dom||'22')+'日',exact:true}).click();
  if(opts.holiday){
    await label('休日の場合').selectOption(opts.holiday);
    if(opts.weekend===false) await label('土日').uncheck();
    if(opts.holidays===false) await label('祝日').uncheck();
  }
  await button('このルーチンを追加').click();await ready();
}
async function addPlan(name,date,art){
  await page.locator('#new-countdown').click();await label('予定名').fill(name);await label('日付').fill(date);
  await page.locator('.plan-form summary').click();await button(art).click();await page.locator('dialog').getByRole('button',{name:'予定を追加',exact:true}).click();await ready();
}
async function assertMasked(){
  assert.equal(await page.locator('#plans .plan-title, #plans img, #plans time').count(),0);
  assert(!((await page.locator('.events').ariaSnapshot()).includes(countdownName)));
  await page.locator('#all').click();
  assert(!((await page.locator('dialog').ariaSnapshot()).includes(countdownName)));
  await closeDialog();
  assert.deepEqual(await page.evaluate(()=>window.qaExposures||[]),[]);
}
async function exercise(){
  await launch('source',file);
  for(const name of [activeName,synthetic+' 後続',synthetic+' 完了A',synthetic+' 完了B',synthetic+' 保留',synthetic+' 削除']) await addTask(name);
  await task(activeName).locator('.name').click();
  await label('締め切り（任意）').fill('2027-02-28');await button('保存').click();
  await task(activeName).locator('.task-progress').click();await button('回答待ち').click();
  await task(activeName).locator('.task-weight').click();await page.getByRole('button',{name:'ヘビー',exact:false}).first().click();
  await task(activeName).locator('.task-grip').press('ArrowDown');
  assert.equal(await page.locator('#tasks .name').nth(1).innerText(),activeName);
  assert.equal(await task(activeName).locator('.name b').count(),0);
  await task(synthetic+' 保留').locator('.name').click();await button('今日はしない').click();
  await task(synthetic+' 削除').locator('.name').click();await button('削除…').click();await button('削除する').click();
  await task(synthetic+' 完了A').locator('input').click();
  await task(synthetic+' 完了B').locator('input').click();
  await ready();await page.locator('#history').click();
  await page.locator('.history-row').filter({hasText:synthetic+' 完了B'}).getByRole('button',{name:'取消',exact:true}).click();
  await closeDialog();await ready();
  await task(synthetic+' 完了B').locator('input').click();await ready();
  await addRoutine(synthetic+' 週次','weekly',{holiday:'before',weekend:false});
  await addRoutine(synthetic+' 月末','monthly',{dom:'last',holiday:'after',holidays:false});
  await addRoutine(synthetic+' 日次','daily',{time:'08:15'});
  await addRoutine(synthetic+' 日次スキップ','daily',{time:'09:10'});
  await addRoutine(synthetic+' 年間','annual',{month:'12',dom:'22',holiday:'skip'});
  await routine(synthetic+' 年間').locator('.task-grip').press('ArrowDown');
  await routine(synthetic+' 日次').locator('input').click();
  await routine(synthetic+' 日次スキップ').locator('.name').click();await button('今回はしない').click();await ready();
  assert.equal(await page.locator('output').innerText(),'3');
  const scriptCount=await page.locator('script').count();
  await page.locator('.note textarea').fill(memo);
  assert.equal(await page.locator('.note textarea').inputValue(),memo);
  assert.equal(await page.locator('script').count(),scriptCount);
  assert.equal(await page.locator('textarea script, main script, dialog script').count(),0);
  await page.locator('#guide').click();await label('重さのテーマ').selectOption({index:1});await closeDialog();await ready();
  await addPlan(countdownName,'2027-02-01','旅行');
  await addPlan(synthetic+' 資格試験','2027-02-01','試験');
  await addPlan(synthetic+' 過去イベント','2026-12-21','星');
  assert.deepEqual(await page.locator('#plans .plan-title').allInnerTexts(),[countdownName,synthetic+' 資格試験']);
  assert.equal(await page.locator('#plans .plan-title b').count(),0);
  await page.locator('#privacy').click();await ready();await assertMasked();
  const data=await exportData();
  assert.equal(data.note,memo);
  assert.deepEqual([data.settings.theme,data.settings.privateMode],['piyochiku',true]);
  assert(data.settings.routineOrder.ids.length>=2);
  const week=data.items.find(x=>x.name===synthetic+' 週次'), month=data.items.find(x=>x.name===synthetic+' 月末');
  assert.deepEqual([week.frequency,week.weekdays,week.holidayMode,week.weekend,week.holidays],
    ['weekly',[2,5],'before',false,true]);
  assert.deepEqual([month.frequency,month.monthDay,month.holidayMode,month.weekend,month.holidays],
    ['monthly','last','after',true,false]);
  assert.equal(data.items.find(x=>x.name===synthetic+' 日次').time,'08:15');
  assert.equal(data.items.find(x=>x.name===synthetic+' 日次スキップ').lastReason,'今回はしない');
  assert.deepEqual(data.items.filter(x=>x.kind==='countdown').map(x=>[x.name,x.date,x.iconId]),[
    [countdownName,'2027-02-01','event-suitcase'],[synthetic+' 資格試験','2027-02-01','event-exam'],[synthetic+' 過去イベント','2026-12-21','event-star']]);
  const record=data.items.find(x=>x.name===activeName);
  assert.deepEqual([record.progress,record.weight,record.due],[3,2,'2027-02-28']);
  assert.equal(data.events.filter(e=>e.op==='undo').length,1);
  assert.equal(data.events.filter(e=>e.op==='skip').length,1);
  assert.equal(data.items.filter(x=>x.deletedAt).length,1);
  assert(data.events.filter(e=>e.op==='complete').every(e=>e.localTime==='10:00'));
  const visible=await page.locator('#tasks .name').allInnerTexts(),routineOrder=await page.locator('#routines .name').allInnerTexts();
  assert(visible.includes(activeName));
  await launch('source',file,day,true);await assertMasked();assert.deepEqual(await exportData(),data);
  await launch('http',url+'qa-app/index.html',day,true);assert.equal(await page.locator('.note textarea').inputValue(),'');await restore(data);
  assert.equal(await page.locator('.note textarea').inputValue(),memo);
  assert.equal(await page.locator('script').count(),scriptCount);
  assert.equal(await page.locator('textarea script, main script, dialog script').count(),0);
  await assertMasked();assert.deepEqual(await exportData(),data);
  await launch('http',url+'qa-app/',day,true);await assertMasked();const exported=await exportData();assert.deepEqual(exported,data);
  await launch('destination',file,day,true);await restore(exported);await assertMasked();
  await launch('destination',file,day,true);await assertMasked();assert.deepEqual(await exportData(),data);
  assert.equal(await page.locator('.note textarea').inputValue(),memo);
  assert.equal(await page.locator('script').count(),scriptCount);
  assert.equal(await page.locator('textarea script, main script, dialog script').count(),0);
  assert.deepEqual(await page.locator('#tasks .name').allInnerTexts(),visible);
  assert.deepEqual(await page.locator('#routines .name').allInnerTexts(),routineOrder);
  assert.equal(await page.locator('output').innerText(),'3');
  await page.locator('#history').click();assert.equal(await page.locator('.history-row').count(),3);assert((await page.locator('dialog').innerText()).includes('10:00'));await closeDialog();
  // Restart after a day change: legitimate recomputation differs only where scheduled.
  await launch('destination',file,nextDay,true);
  const rolled=await exportData();
  assert.equal(rolled.note,memo);assert.equal(rolled.settings.theme,'piyochiku');assert.equal(rolled.settings.privateMode,true);
  assert.equal(rolled.settings.routineOrder,undefined);
  assert.equal(await page.locator('output').innerText(),'0');
  assert((await page.locator('#tasks .name').allInnerTexts()).includes(synthetic+' 保留'));
  assert.deepEqual(rolled.events.slice(0,data.events.length),data.events);
  assert(rolled.events.slice(data.events.length).every(e=>['visit','return'].includes(e.op)));
  // Day-change logic may recompute routine next/through; preserve everything else,
  // including historic event names/IDs, order, deadlines, icon IDs and rule settings.
  const stableItem=i=>Object.fromEntries(Object.entries(i).filter(([k])=>!['next','through','updated'].includes(k)));
  assert.deepEqual(rolled.items.map(stableItem),data.items.map(stableItem));
  await page.locator('#history').click();await page.getByLabel('履歴の日付').fill(day);
  assert.equal(await page.locator('.history-row').count(),3);assert.equal(await page.getByRole('button',{name:'取消',exact:true}).count(),0);await closeDialog();
  await assertMasked();await page.locator('#privacy').click();await ready();
  assert.deepEqual(await page.locator('#plans .plan-title').allInnerTexts(),[countdownName,synthetic+' 資格試験']);
  await page.locator('#all').click();assert((await page.locator('dialog').innerText()).includes(synthetic+' 過去イベント'));await closeDialog();
  await launch('destination',file,nextDay,false);assert.equal(await page.locator('#plans .plan-title').count(),2);
  console.log('PASS full mixed UI data, exact file→HTTP→file JSON and cold profiles, path alias, rollover and restored display');
  // A v1 document written before routine/countdown/history enhancements is restored through UI.
  const legacy = await page.evaluate(({synthetic,day})=>{
    const t=new Date(day+'T10:00:00+09:00'),d=PaletteData.empty();
    const task=PaletteData.create(d,'task',synthetic+' 旧タスク',t);
    task.weight=3;PaletteData.action(d,task.id,'complete',t);
    delete d.events.at(-1).localTime;delete d.events.at(-1).weight;
    const r=PaletteData.create(d,'routine',synthetic+' 旧ルーチン',t);
    r.frequency='weekly';r.weekdays=[2,5];
    const plan=PaletteData.create(d,'countdown',synthetic+' 旧予定',t);
    delete plan.iconId;plan.date='2027-01-01';
    d.note='旧形式\r\nメモ';d.settings.privateMode=true;d.settings.theme='piyochiku';return d;
  },{synthetic,day});
  await launch('legacy',file,day,true);await restore(legacy);await assertMasked();
  const migrated=await exportData();
  const legacyXP=await page.evaluate(()=>readCommittedGrowth());
  assert.equal(legacyXP.totalXP,25); // recorded registrations 2+5+3, legacy completion 10 (not 30), local visit 5
  await restore(migrated);assert.deepEqual(await page.evaluate(()=>readCommittedGrowth()),legacyXP);
  assert.equal(migrated.note,legacy.note);assert.equal(await page.locator('.note textarea').inputValue(),'旧形式\nメモ');
  assert.equal(migrated.items.find(i=>i.kind==='routine').starts,day);
  assert.equal(migrated.items.find(i=>i.kind==='countdown').iconId,null);
  assert.deepEqual(migrated.events.slice(0,legacy.events.length),legacy.events);
  assert.equal(await page.locator('output').innerText(),'1');
  await page.locator('#history').click();assert.equal(await page.locator('.history-row time').innerText(),'10:00');await closeDialog();
  await launch('legacy',file,day,true);await assertMasked();assert.deepEqual(await exportData(),migrated);
  console.log('PASS legacy v1 routine/date conversion, legacy completion wall clock, default icon, CRLF note, theme and privacy');
}
async function main(){
  working=await fs.mkdtemp(path.join(os.tmpdir(),'taskpalette-all-data-'));
  try{
    server=http.createServer(serve);
    const port=await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>resolve(server.address().port));});
    url='http://127.0.0.1:'+port+'/';
    await exercise();
    assert(requests.length>0);
    assert(!JSON.stringify(requests).includes(synthetic));
    assert(!JSON.stringify(consoleMessages).includes(synthetic));
    assert.deepEqual(networkProblems,[]);
    assert.deepEqual(errors,[]);
    console.log('PASS static local requests only; no artificial fixture names in requests or app console; no page errors');
  }finally{
    await context?.close();
    if(server?.listening) await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
    await fs.rm(working,{recursive:true,force:true});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
