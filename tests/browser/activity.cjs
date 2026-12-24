// Fictional data only. Optional ACTIVITY_SHOTS directory; ACTIVITY_ROOT can be an extracted ZIP.
'use strict';
process.env.TZ='Asia/Tokyo';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const D=require('../../js/data.js'),C=require('../../js/routine-calendar.js'),R=require('../../js/routine-model.js');
const root=path.resolve(process.env.ACTIVITY_ROOT||path.join(__dirname,'../..'));
const local=process.env.ACTIVITY_URL||pathToFileURL(path.join(root,'index.html')).href;
const today='2028-09-20',now=new Date(today+'T13:00:00+09:00'),chosen='2028-09-18';
const fixture=D.empty(),at=(d,h=9)=>new Date(d+'T'+String(h).padStart(2,'0')+':24:00+09:00');
function seed(day,n){
  D.visit(fixture,at(day));
  for(let i=0;i<n;i++){
    const t=D.create(fixture,'task',['下書きを整える','資料の見出しを確認','明日の準備','メモをまとめる'][i%4],at(day));
    D.action(fixture,t.id,'complete',at(day,8+i));
  }
}
for(let i=0;i<128;i++) {
  const day=C.plus('2028-01-03',2*i);
  if(i%11!==0) seed(day,i%11===3?10:i%6);
}
seed('2027-12-31',1);seed(chosen,2);
const r=R.add(fixture,'週のふりかえり',C.defaults(),at(chosen,13));R.take(fixture,r,'complete',at(chosen,14));
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    const ctx=await browser.newContext({offline:!process.env.ACTIVITY_URL,locale:'ja-JP',timezoneId:'Asia/Tokyo',viewport:{width:1920,height:1080},deviceScaleFactor:1});
    if(process.env.ACTIVITY_URL){const origin=new URL(local).origin;await ctx.route(/^https?:\/\//,route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());}
    const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(String(e)));
    const btn=n=>p.getByRole('button',{name:n,exact:true}),close=()=>p.keyboard.press('Escape');
    const open=async()=>{await p.locator('#guide').click();await btn('活動記録').click();};
    const restore=async data=>{
      await p.locator('#storage').click();
      await p.getByLabel('ロードするデータ(JSON)を選択').setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
      await btn('全件を置き換える').click();await p.getByText('復元しました。',{exact:true}).waitFor();await close();
    };
    const ready=()=>p.waitForFunction(()=>!document.querySelector('main').inert&&document.querySelector('#storage').textContent==='セーブ・ロード');
    const metrics=()=>p.locator('main .panel').evaluateAll(es=>es.map(e=>[e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight]));
    const summary=p.locator('.activity-summary'),cell=d=>p.locator('.activity-cell[data-date="'+d+'"]');
    const shot=async name=>{if(process.env.ACTIVITY_SHOTS){await fs.mkdir(process.env.ACTIVITY_SHOTS,{recursive:true});await p.screenshot({path:path.join(process.env.ACTIVITY_SHOTS,name+'.png')});}};
    await p.clock.setFixedTime(now);await p.goto(local);await ready();
    if(await p.locator('#welcome-start').isVisible())await p.locator('#welcome-start').click();
    const geom=await metrics();
    // The summary is not computed by ordinary task/dashboard interactions.
    await p.evaluate(()=>{const original=PaletteActivity.summarize; window.activityScans=0; PaletteActivity.summarize=(...args)=>{window.activityScans++;return original(...args);};});
    await p.locator('#add input').fill('架空の初回テスト');await p.locator('#add input').press('Enter');await ready();
    assert.equal(await p.evaluate(()=>activityScans),0);
    await open();assert.equal(await summary.locator('dd').first().innerText(),'0件');
    await close();await restore(fixture);await open();await p.locator('.activity-record').waitFor();
    assert.equal(await p.getByLabel('活動記録の年').inputValue(),'2028');
    assert.equal(await p.locator('.activity-cell').count(),366);
    assert.equal(await cell('2028-09-21').isDisabled(),true);
    assert.equal(await cell('2028-02-29').count(),1);
    assert.equal(await cell(chosen).getAttribute('data-level'),'steady');
    assert.match(await cell(chosen).getAttribute('title'),/2028年9月18日.*完了 3件/);
    assert.equal(await p.locator('.activity-scroll').evaluate(e=>e.scrollWidth<=e.clientWidth),true);
    assert.deepEqual(await metrics(),geom);
    await shot('annual');await cell(chosen).focus();await p.keyboard.press('ArrowUp');await p.keyboard.press('ArrowDown');
    assert.equal(await p.evaluate(()=>document.activeElement.dataset.date),chosen);
    await p.keyboard.press('Enter');const details=p.locator('.activity-detail');
    assert.equal(await details.locator('.history-row').count(),3);
    assert.match(await details.innerText(),/通常 2件・ルーチン 1件/);
    assert.equal(await details.locator('.history-name').first().innerText(),'週のふりかえり');
    assert.equal(await details.getByRole('button',{name:'取消'}).count(),0);
    await shot('day');await btn('カレンダーに戻る').click();assert.equal(await p.evaluate(()=>document.activeElement.dataset.date),chosen);
    await btn('前年').click();assert.equal(await p.locator('.activity-cell').count(),365);
    assert.equal(await cell('2027-12-31').getAttribute('data-level'),'start');
    await btn('翌年').click();const before=await summary.innerText();await btn('設定に戻る').click();assert.equal(await p.locator('#activity-open').evaluate(e=>e===document.activeElement),true);
    await close();await p.locator('#storage').click();const [dl]=await Promise.all([p.waitForEvent('download'),btn('セーブデータ(JSON)を保存').click()]);
    const exported=JSON.parse(await fs.readFile(await dl.path(),'utf8'));await close();await restore(exported);
    await p.reload();await ready();await open();assert.equal(await summary.innerText(),before);
    await close();await p.locator('#history').click();const input=p.getByLabel('履歴の日付',{exact:true});
    await input.fill(chosen);await input.dispatchEvent('change');assert.equal(await p.locator('dialog .history-row').count(),3);
    assert.deepEqual(errors,[]);console.log('Activity: synthetic restore, leap/year navigation, counts and #10, keyboard, accessible labels and dashboard geometry: PASS');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
