// #35 peer invalidation: a transient read failure must not permanently lose
// the committed completion pose, and a persistent failure must not spin retries.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const url = pathToFileURL(path.resolve(__dirname,'../../index.html')).href;
const day='2026-12-26T12:00:00+09:00';
async function scenario(hints){
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),'taskpalette-peer-'));
  let context;
  const errors=[];
  const ready=p=>p.waitForFunction(()=>!document.querySelector('main').inert && document.querySelector('#storage').textContent==='セーブ・ロード');
  async function open(){
    const p=await context.newPage();
    p.setDefaultTimeout(8000);
    p.on('pageerror',e=>errors.push(String(e)));
    await p.clock.setFixedTime(new Date(day));
    await p.addInitScript(()=>{
      window.qaDraws=0; Math.random=()=>{window.qaDraws++;return 0.005;};
    });
    await p.goto(url); await ready(p);
    if(await p.locator('#welcome-dialog').count()) await p.locator('#welcome-start').click();
    return p;
  }
  try {
    context=await chromium.launchPersistentContext(profile,{
      executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'],
      viewport:{width:1536,height:720},locale:'ja-JP',timezoneId:'Asia/Tokyo',reducedMotion:'reduce',
    });
    await context.route(/^https?:\/\//,route=>route.abort());
    const sender=await open();
    if(!hints){
      await sender.locator('#guide').click();
      await sender.getByRole('checkbox',{name:'レベルアップ時のワンポイント案内を表示する',exact:true}).uncheck();
      await sender.keyboard.press('Escape'); await ready(sender);
    }
    await sender.getByLabel('タスク名',{exact:true}).fill('架空の一時障害');
    await sender.getByLabel('タスク名',{exact:true}).press('Enter');
    await ready(sender);
    const receiver=await open();
    await receiver.evaluate(()=>{
      const original=PaletteStore.read;
      // Observe actual change messages independently of the store read wrapper.
      // An extra automatic retry must not pass just because two writes are legitimate.
      window.qaChanges=0;
      window.qaObserver=new BroadcastChannel('TaskPalette-completion:'+PaletteStore.scope());
      qaObserver.onmessage=e=>{if(e.data==='changed')window.qaChanges++;};
      window.qaReads=0;
      window.qaFailReads=true;
      PaletteStore.read=async db=>{
        window.qaReads++;
        if(window.qaFailReads) throw Error('架空の一時的な読込失敗');
        return original(db);
      };
    });
    await sender.bringToFront();
    await sender.getByRole('checkbox',{name:'架空の一時障害を完了',exact:true}).click();
    await ready(sender);
    await sender.waitForFunction(()=>document.querySelector('output').textContent==='1' && document.querySelector('.portrait').dataset.pose==='gold');
    const expectedChanges=hints?2:1;
    // Wait for the input-idle delay and actual level notice, not a guessed time
    // from the checkbox click. With hints on, showing one creates a second save.
    await sender.locator('.level-notice[data-level="4"]').waitFor();
    assert.equal(await sender.locator('.level-notice .level-hint').isVisible(),hints);
    await ready(sender);
    await receiver.waitForFunction(n=>window.qaChanges>=n && window.qaReads>=n,expectedChanges);
    // Persistent failure should not hammer IndexedDB/microtasks while awaiting
    // the next focus or timed refresh; no notification or user action occurs here.
    await receiver.waitForTimeout(200);
    const before=await receiver.evaluate(()=>({changes:window.qaChanges,reads:window.qaReads, count:document.querySelector('output').textContent, pose:document.querySelector('.portrait').dataset.pose}));
    assert.equal(before.changes,expectedChanges,'completion and, only when enabled, first hint save');
    assert.equal(before.reads,before.changes,'do not self-schedule an immediate peer retry after a read error');
    assert.equal(before.count,'0');
    assert.equal(before.pose,'normal');
    // Recover the underlying store; there is no new completion or channel event.
    // A normal focus event alone should retry the existing pending invalidation.
    await receiver.evaluate(()=>{
      window.qaFailReads=false;
      window.dispatchEvent(new Event('focus'));
    });
    await receiver.waitForFunction(()=>document.querySelector('output').textContent==='1' && document.querySelector('.portrait').dataset.pose==='gold',null,{timeout:3000});
    assert.equal(await receiver.evaluate(()=>window.qaChanges),expectedChanges);
    assert.equal(await receiver.evaluate(()=>window.qaReads),before.reads+1);
    // Initial visit 5 + registration 2 + completion 10 + golden appearance 100.
    assert.equal(await receiver.evaluate(()=>readCommittedGrowth().totalXP),117);
    assert.equal(await receiver.evaluate(()=>window.qaDraws),0);
    assert.equal(await receiver.locator('.portrait').getAttribute('data-scene'),null);
    assert.equal(await receiver.getByRole('checkbox',{name:'架空の一時障害を完了',exact:true}).count(),0);
    assert.equal(await receiver.locator('#storage').textContent(),'セーブ・ロード');
    assert.deepEqual(errors,[]);
    console.log('PASS peer refresh, hints '+(hints?'on':'off')+': '+expectedChanges+' notifications, bounded retry, one completion and 117 XP');
  } finally {
    if(context) await context.close();
    await fs.rm(profile,{recursive:true,force:true});
  }
}
(async()=>{await scenario(false);await scenario(true);})().catch(e=>{console.error(e);process.exitCode=1;});
