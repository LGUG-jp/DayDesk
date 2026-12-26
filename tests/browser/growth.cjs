// Stage 2: exercise the actual dashboard, settings, storage, and journal using only fictional data.
'use strict';
const {launchClockedProfile,closeForRestart}=require('./helpers/clocked-profile.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url'),D=require('../../js/data.js');
const today=new Date(2028,1,29,12),now='2028-02-29T12:00:00+09:00';
function dashboard(){
  const d=D.empty();D.visit(d,today);
  for(let i=0;i<105;i++){
    const t=D.create(d,'task','資料の点検 '+(i+1),today);t.weight=i===0?2:3;D.action(d,t.id,'complete',today);
  }
  for(const [i,name] of ['会場の予約を確認','春の便りを作成','読書会の準備'].entries())D.create(d,'task',name,today).weight=i;
  D.create(d,'routine','机の上を整える',today);D.create(d,'routine','日誌を記入する',today);
  const c=D.create(d,'countdown','春の読書会',today);c.date='2028-03-05';c.iconId='event-books';
  d.note='次の読書会で読みたい本を選ぶ。';return d;
}
function visits(n){
  const d=D.empty();
  // Append distinct local dates directly: fixture preparation itself must not replay O(n²) visits.
  for(let i=0;i<n;i++){
    const day=new Date(2028,1,29+i+1-n,12);d.events.push({id:'v'+i,at:day.toISOString(),day:D.day(day),op:'visit',target:null,name:null,undoOf:null,occurrence:null});
  }
  return d;
}
(async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'tp-growth-'));
  let ctx,p;
  const launch=async(when=now,restoreSession=false)=>{ctx=await launchClockedProfile(dir,{executablePath:process.env.CHROMIUM_PATH||undefined,
    args:[...(restoreSession?['--restore-last-session']:[]),'--no-sandbox','--disable-dev-shm-usage','--disable-gpu'],locale:'ja-JP',timezoneId:'Asia/Tokyo',viewport:{width:1920,height:1080},deviceScaleFactor:1,reducedMotion:'reduce'});
    p=await ctx.newPage();p.setDefaultTimeout(10000);p.on('pageerror',e=>errors.push(String(e)));
    await p.addInitScript(()=>{Math.random=()=>0.5;});
    await p.clock.setFixedTime(new Date(when));await p.goto(pathToFileURL(path.resolve('index.html')).href);await ready();
    const start=p.locator('#welcome-start');if(await start.isVisible())await start.click();};
  const ready=()=>p.waitForFunction(()=>!document.querySelector('main').inert&&document.querySelector('#storage').textContent==='セーブ・ロード');
  async function assertVisits(days){
    const visits=await p.evaluate(async()=>{
      const db=await PaletteStore.open();
      try{return JSON.parse((await PaletteStore.read(db)).json).events.filter(e=>e.op==='visit').map(e=>e.day);}
      finally{db.close();}
    });
    assert.deepEqual(visits,days,'only the fixture days have one committed visit each');
  }
  const close=()=>p.keyboard.press('Escape'), button=n=>p.getByRole('button',{name:n,exact:true});
  const geometry=()=>p.locator('main .panel').evaluateAll(es=>es.map(e=>[e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight]));
  const open=async()=>{await p.locator('#growth-open').focus();await p.keyboard.press('Enter');await p.locator('.growth-journal').waitFor();};
  const level=async n=>assert.equal(await p.locator('#growth-mini b').innerText(),'Lv.'+n);
  const total=async n=>assert.equal(await p.locator('.growth-stats dd').first().innerText(),n.toLocaleString('ja-JP')+' XP');
  async function restore(d){
    await p.locator('#storage').click();await p.getByLabel('ロードするデータ(JSON)を選択').setInputFiles({name:'fiction.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(d))});
    await button('全件を置き換える').click();await p.getByText('復元しました。',{exact:true}).waitFor();await close();await ready();
  }
  async function shot(name,loc=p){if(process.env.GROWTH_SHOTS){await fs.mkdir(process.env.GROWTH_SHOTS,{recursive:true});await loc.screenshot({path:path.join(process.env.GROWTH_SHOTS,name+'.png')});}}
  async function toggle(){await p.locator('#guide').click();await p.getByLabel('成長記録・レベルを表示する').click();await ready();await close();}
  const errors=[];
  try{
    await launch();await level(1);const bounds=await geometry();assert.equal(bounds.length,5);
    // Settings CSS must not turn the weekly or holiday choices into vertical columns.
    await p.locator('#new-routine').click();
    await p.getByLabel('周期',{exact:true}).selectOption('weekly');
    await p.getByLabel('休日の場合',{exact:true}).selectOption('before');
    for(const group of ['曜日','調整対象']){
      const labels=p.getByRole('group',{name:group,exact:true}).locator('label');
      const rects=await labels.evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return [r.x,r.y];}));
      assert.equal(rects.length,group==='曜日'?7:2);
      assert(rects.every(([x,y],i)=>y===rects[0][1] && (!i || x>rects[i-1][0])),group+' should be a row');
    }
    await close();
    // Peer updates while the read-only journal is open: registration (not a
    // completion) must refresh XP; a committed hide closes it and restores focus.
    const peer=await ctx.newPage();peer.setDefaultTimeout(10000);peer.on('pageerror',e=>errors.push(String(e)));
    await peer.clock.setFixedTime(new Date(now));await peer.goto(p.url());
    await peer.waitForFunction(()=>!document.querySelector('main').inert && document.querySelector('#storage').textContent==='セーブ・ロード');
    if(await peer.locator('#welcome-start').isVisible())await peer.locator('#welcome-start').click();
    await peer.locator('#growth-open').click();
    await p.getByLabel('タスク名',{exact:true}).fill('架空の登録同期');await p.getByLabel('タスク名',{exact:true}).press('Enter');
    await peer.waitForFunction(()=>document.querySelector('.growth-stats dd')?.textContent==='7 XP');
    await toggle();await peer.waitForFunction(()=>document.querySelector('#growth-open').hidden && !document.querySelector('.growth-journal') && document.activeElement===document.querySelector('#guide'));
    await toggle();await peer.locator('#growth-open').waitFor();await peer.close();
    await restore(dashboard());await level(24);assert.equal(await p.locator('output').innerText(),'105');
    assert.equal(await p.locator('#growth-mini span').innerText(),'175 / 250 XP');
    assert.deepEqual(await geometry(),bounds);
    const boxes=await p.locator('.done>div').evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect();return [r.left,r.right];}));
    assert(boxes[0][1]<=boxes[1][0]&&boxes[1][1]<=boxes[2][0]);await shot('dashboard');
    await open();await total(3165);assert.equal(await p.locator('.growth-stats dd').last().innerText(),'75 XP');
    await p.locator('.growth-hero img').evaluate(i=>i.decode());await shot('journal',p.locator('dialog:has(.growth-journal)'));
    const history=p.getByText('経験値の獲得履歴',{exact:true}),guide=p.getByText('経験値の貯め方・配点',{exact:true});
    await history.focus();await p.keyboard.press('Enter');assert.equal(await p.locator('.growth-history li').count(),20);
    await shot('awards',p.locator('dialog:has(.growth-journal)'));await button('次へ').click();assert.match(await p.locator('.growth-pages').innerText(),/21〜40/);
    await history.click();await guide.click();await shot('rules',p.locator('dialog:has(.growth-journal)'));await close();
    assert(await p.locator('#growth-open').evaluate(e=>e===document.activeElement));
    await toggle();assert(await p.locator('#growth-open').isHidden());assert.deepEqual(await geometry(),bounds);
    // A fresh process shares only the persistent profile, not an app page
    // running the real clock. Exercise default startup AND explicit session restore.
    for(const restoreSession of [false,true]){
      await closeForRestart(ctx);await launch(now,restoreSession);
      assert(await p.locator('#growth-mini').isHidden());
      await assertVisits(['2028-02-29']);
      assert.equal(await p.evaluate(()=>readCommittedGrowth().totalXP),3165);
    }
    await p.locator('#tasks input[type=checkbox]').first().click();await ready();await toggle();await open();await total(3170);await close();
    await p.locator('#history').click();
    await p.locator('.history-row').filter({hasText:'会場の予約を確認'}).getByRole('button',{name:'取消'}).click();
    await close();await ready();await open();await total(3165);await close();
    await p.getByRole('checkbox',{name:'会場の予約を確認を完了',exact:true}).click();await ready();await open();await total(3170);await close();
    for(const [n,l] of [[2548,50],[9898,99],[10101,100]]){
      await restore(visits(n));await level(l);await open();await total(n*5);
      if(l===100){
        assert.equal(await p.locator('.growth-caption').innerText(),'MAX');assert.equal(await p.locator('.growth-hero progress').evaluate(e=>e.position),1);
        await p.getByText('経験値の獲得履歴',{exact:true}).click();
        // Move via the actual pager's click handler; no direct mutation of page state.
        await button('次へ').evaluate(el=>{for(let i=0;i<50;i++)el.click();});
        assert.equal(await p.locator('.growth-pages span').innerText(),'1,001〜1,020 / 10,101件');
      }
      await close();
    }
    await restore(dashboard());await p.locator('#guide').click();await p.locator('#mode').selectOption({index:0});await close();assert(await p.locator('#growth-open').isHidden());assert(await p.locator('#mode-exit').isVisible());
    await p.locator('#mode-exit').click();assert(await p.locator('#mode-exit').isHidden());await level(24);
    await p.clock.setFixedTime(new Date('2028-03-01T12:00:00+09:00'));await p.evaluate(()=>window.dispatchEvent(new Event('pageshow')));await ready();
    await open();await total(3170);assert.equal(await p.locator('.growth-stats dd').nth(1).innerText(),'5 XP');await close();
    await closeForRestart(ctx);await launch('2028-03-01T12:00:00+09:00',true);
    await assertVisits(['2028-02-29','2028-03-01']);
    await open();await total(3170);await close();
    await p.evaluate(()=>{PaletteStore.write=async()=>{throw Error('架空の保存失敗');};});
    await p.locator('#tasks input[type=checkbox]').first().click();await p.getByText('未保存・対処',{exact:true}).waitFor();
    await open();await total(3170);await close();
    // Preference changes apply to this tab even if the store is failing;
    // neither the pending completion nor its XP should appear in the journal.
    for(const visible of [false,true]){
      await p.locator('#guide').click();
      const setting=p.getByLabel('成長記録・レベルを表示する');assert.equal(await setting.isChecked(),!visible);
      await setting.click();
      assert.equal(await p.locator('#growth-open').evaluate(el=>!el.hidden),visible);
      assert.equal(await p.locator('#growth-mini').evaluate(el=>!el.hidden),visible);await close();
    }
    await open();await total(3170);await close();
    // A fresh store with its first visit not yet committed must have an empty journal.
    const blank=await ctx.newPage();
    await blank.addInitScript(()=>{indexedDB.open=()=>{throw Error('test storage unavailable');};});
    await blank.goto(pathToFileURL(path.resolve('index.html')).href);await blank.getByText('未保存・対処',{exact:true}).waitFor();
    await blank.locator('#growth-open').click();await blank.getByText('経験値の獲得履歴',{exact:true}).click();
    assert(await blank.getByText('経験値の獲得履歴はまだありません。',{exact:true}).isVisible());
    await blank.close();assert.deepEqual(errors,[]);console.log('PASS Stage2: Lv1/24/50/99/100, 105 completions, 10k+ awards, settings/restart, restore, keyboard, midnight, failed save, fixed 5 cards');
  }finally{if(ctx)await ctx.close();await fs.rm(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
