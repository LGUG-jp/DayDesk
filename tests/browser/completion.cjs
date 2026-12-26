// #12: real file: and HTTP subdirectory acceptance with disposable, fictional data.
// CHROMIUM_PATH=/path/to/chromium [SCREENSHOT_DIR=...] node tests/browser/completion.cjs
'use strict';
const {launchClockedProfile,closeForRestart}=require('./helpers/clocked-profile.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const {pathToFileURL} = require('node:url');

const root = path.resolve(__dirname,'../..');
const url = pathToFileURL(path.join(root,'index.html')).href;
const normalRoll = 0.5, goldRoll = 0.005, legendRoll = 0;
const day1 = '2026-12-22T12:00:00+09:00', day2 = '2026-12-23T12:00:00+09:00';
const duration = {normal:2000,milestone3:4500,milestone5:6000,milestone10:8000,gold:12000,legend:15000};
const media = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webp':'image/webp','.ico':'image/x-icon'};
async function serve(req,res) {
  try {
    const relative = decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/qa\/TaskPalette\//,'');
    if (!/^(?:index\.html|(?:assets|css|js)\/[a-zA-Z0-9_./-]+)$/.test(relative) || relative.split('/').some(x=>!x || x==='..' || x==='.')) throw Error('not found');
    const b=await fs.readFile(path.join(root,relative));
    res.writeHead(200,{'Content-Type':media[path.extname(relative)]||'application/octet-stream'}).end(b);
  } catch {res.writeHead(404).end();}
}
async function main() {
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),'taskpalette-completion-'));
  const errors=[], external=[], requests=[];
  const shots=process.env.SCREENSHOT_DIR;
  let ctx, p, server;
  const launch=()=>launchClockedProfile(profile,{
    executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'],
    viewport:{width:1920,height:900},locale:'ja-JP',timezoneId:'Asia/Tokyo',acceptDownloads:true,reducedMotion:'no-preference',
  });
  const portrait=()=>p.locator('.portrait');
  const row=(name,list='tasks')=>p.locator('#'+list+' .entry').filter({has:p.getByRole('button',{name,exact:true})});
  const count=async n=>{await p.waitForFunction(n=>document.querySelector('output').textContent===String(n),n);};
  const ready=()=>p.waitForFunction(()=>!document.querySelector('main').inert && document.querySelector('#storage').textContent==='セーブ・ロード');
  const button=name=>p.getByRole('button',{name,exact:true});
  async function openPage(address=url,now=day1) {
    const page=await ctx.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror',e=>errors.push(String(e)));
    page.on('request',r=>{
      const u=r.url();requests.push(u);
      if (/^https?:/.test(u) && !/^http:\/\/127\.0\.0\.1:\d+\/qa\/TaskPalette\//.test(u)) external.push(u);
    });
    await page.clock.setFixedTime(new Date(now));
    await page.addInitScript(()=>{
      window.qaRoll=0.5;
      window.qaRollCount=0;
      Math.random=()=>{window.qaRollCount++;return window.qaRoll;};
    });
    await page.goto(address);
    await page.waitForFunction(()=>!document.querySelector('main').inert && document.querySelector('#storage').textContent==='セーブ・ロード');
    if(await page.locator('#welcome-dialog').count()) await page.locator('#welcome-start').click();
    return page;
  }
  async function setRoll(n=normalRoll){await p.evaluate(n=>{window.qaRoll=n;},n);}
  const draws=()=>p.evaluate(()=>window.qaRollCount);
  const growth=()=>p.evaluate(()=>readCommittedGrowth());
  async function at(now){await p.clock.setFixedTime(new Date(now));await p.evaluate(()=>window.dispatchEvent(new Event('pageshow')));}
  async function add(name,keyboard=true) {
    const input=p.getByLabel('タスク名',{exact:true});
    await input.fill(name);
    if(keyboard) await input.press('Enter');else await p.locator('#add button').click();
    await ready();
  }
  async function complete(name,roll=normalRoll,keyboard=false){
    await setRoll(roll);
    const check=p.getByRole('checkbox',{name:name+'を完了',exact:true});
    if(keyboard){await check.focus();await check.press('Space');}else await check.click();
  }
  const close=()=>p.locator('dialog form[method=dialog] button').press('Enter');
  async function undo(name,keyboard=false){
    await p.locator('#history').press('Enter');
    const b=p.locator('.history-row').filter({hasText:name}).getByRole('button',{name:'取消',exact:true});
    if(keyboard) await b.press('Enter');else await b.click();
    await close();await ready();
  }
  async function pose(id){
    await p.waitForFunction(id=>document.querySelector('.portrait').dataset.pose===id,id);
    assert.equal(await portrait().locator('img').count(),1);
  }
  async function staticPose(id){
    await pose(id);
    await p.waitForFunction(()=>!document.querySelector('.portrait').hasAttribute('data-scene'),null,{timeout:19000});
    const img=portrait().locator('img');
    await img.evaluate(e=>e.decode());
    assert((await img.getAttribute('src')).startsWith('assets/'),'static image is a local asset');
  }
  async function observeScenes(){
    await p.evaluate(()=>{
      window.qaScenes=[];
      const el=document.querySelector('.portrait');
      new MutationObserver(()=>{
        const id=el.dataset.scene||null;
        if(window.qaScenes.at(-1)?.id!==id) window.qaScenes.push({id,t:performance.now()});
      }).observe(el,{attributes:true,attributeFilter:['data-scene']});
    });
  }
  const sceneEvents=()=>p.evaluate(()=>window.qaScenes);
  async function playing(id){
    await p.waitForFunction(id=>document.querySelector('.portrait').dataset.scene===id,id);
    const img=portrait().locator('img');
    await img.evaluate(e=>e.decode());
    const b=await img.boundingBox(), r=await portrait().boundingBox();
    assert(b && r && b.width>0 && b.height>0 && b.width<=r.width+1 && b.height<=r.height+1);
    assert.equal(await img.evaluate(el=>el.complete&&el.naturalWidth>0),true);
    assert.deepEqual(await geometry(),dims,'playing must not resize the cards');
    if(shots){
      await fs.mkdir(shots,{recursive:true});
      await p.waitForTimeout(400);
      await p.locator('.panel.done').screenshot({path:path.join(shots,id+'.png')});
      if(id==='legend') await p.screenshot({path:path.join(shots,'completion-12.png')});
    }
  }
  async function finish(id,held=id){
    await playing(id);
    await staticPose(held);
    const items=await sceneEvents();
    const start=items.findLastIndex(x=>x.id===id);
    assert(start>=0&&items[start+1]?.id===null,'one scene ends without overlap: '+id);
    const elapsed=items[start+1].t-items[start].t;
    assert(elapsed>=duration[id]-220 && elapsed<=duration[id]+2000,id+' duration measured '+elapsed);
    console.log('Scene',id,Math.round(elapsed)+'ms, static',held);
  }
  const geometry=()=>p.locator('main .panel').evaluateAll(es=>es.map(e=>[e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight]));
  async function animations(enabled){
    await p.locator('#guide').click();
    const control=p.getByRole('checkbox',{name:/演出/});
    if(enabled) await control.check();else await control.uncheck();
    await close();await ready();
  }
  async function backup(){
    await p.locator('#storage').click();
    const [dl]=await Promise.all([p.waitForEvent('download'),button('セーブデータ(JSON)を保存').click()]);
    const d=JSON.parse(await fs.readFile(await dl.path(),'utf8'));
    await close();return d;
  }
  let dims;
  try{
    ctx=await launch();
    await ctx.route(/^https?:\/\//,route=>/^http:\/\/127\.0\.0\.1:\d+\/qa\/TaskPalette\//.test(route.request().url())?route.continue():route.abort());
    p=await openPage();dims=await geometry();
    await observeScenes();await staticPose('normal');await count(0);
    for(let i=1;i<=18;i++) await add('架空タスク '+i);
    // Move a row with keys; drag it back and cancel a further drag.
    // The list remains interactive and geometry stable.
    const first=await row('架空タスク 1').getAttribute('data-item-id');
    await row('架空タスク 1').locator('.task-grip').press('ArrowDown');
    assert.equal(await p.locator('#tasks .entry').nth(1).getAttribute('data-item-id'),first);
    await row('架空タスク 1').locator('.task-grip').press('ArrowUp');await ready();
    assert.equal(await p.locator('#tasks .entry').first().getAttribute('data-item-id'),first);
    const grip=await row('架空タスク 1').locator('.task-grip').boundingBox();
    const target=await row('架空タスク 3').boundingBox();
    await p.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2);await p.mouse.down();
    await p.mouse.move(target.x+20,target.y+4,{steps:12});
    await p.waitForFunction(()=>document.querySelector('#tasks .drop-before,#tasks .drop-after'));
    await p.keyboard.press('Escape');await p.mouse.up();
    await p.waitForFunction(()=>!document.querySelector('#tasks .drop-before,#tasks .drop-after'));
    assert.equal(await p.locator('#tasks .entry').first().getAttribute('data-item-id'),first);
    await add('架空の非表示');
    await row('架空の非表示').locator('.name').click();
    await button('今日はしない').click();await ready();await count(0);assert.equal(await draws(),0);
    await p.locator('#new-routine').click();
    await p.getByLabel('ルーチン名',{exact:true}).fill('架空の朝当番');
    await p.getByLabel('周期',{exact:true}).selectOption('daily');
    await p.getByLabel('出現時刻',{exact:true}).fill('00:00');
    await button('このルーチンを追加').click();await ready();
    await p.locator('#new-routine').click();
    await p.getByLabel('ルーチン名',{exact:true}).fill('架空のスキップ');
    await p.getByLabel('周期',{exact:true}).selectOption('daily');
    await p.getByLabel('出現時刻',{exact:true}).fill('00:00');
    await button('このルーチンを追加').click();await ready();
    await row('架空のスキップ','routines').locator('.name').click();
    await button('今回はしない').click();await ready();await count(0);assert.equal(await draws(),0);
    const y1=(await row('架空タスク 1').boundingBox()).y, y2=(await row('架空タスク 2').boundingBox()).y;
    await complete('架空タスク 1',normalRoll,true);await count(1);
    await p.waitForSelector('.completion-ghost');
    const g1=await p.locator('.completion-ghost').boundingBox(), y2During=(await row('架空タスク 2').boundingBox()).y;
    assert(Math.abs(y2During-y2)<1,'following task must stay in place during completion fade');
    assert(g1.y+g1.height<=y2During+1,'completion ghost must not overlap following task');
    await finish('normal');
    assert(Math.abs((await row('架空タスク 2').boundingBox()).y-y1)<1,'following task moves up after fade ends');
    await complete('架空タスク 2');await count(2);
    await complete('架空の朝当番');await count(3);await finish('milestone3');
    // All milestone thresholds, not just five, are single-use for the day.
    // A routine re-completion of the same occurrence also reuses its draw.
    const before3=await draws(), starts3=(await sceneEvents()).filter(x=>x.id==='milestone3').length;
    await undo('架空の朝当番',true);await count(2);
    await complete('架空の朝当番',legendRoll);await ready();await count(3);
    assert.equal(await draws(),before3);
    assert.equal((await sceneEvents()).filter(x=>x.id==='milestone3').length,starts3);
    const y3=(await row('架空タスク 3').boundingBox()).y, y5=(await row('架空タスク 5').boundingBox()).y;
    await complete('架空タスク 3');await count(4);await p.waitForSelector('.completion-ghost');
    await complete('架空タスク 4');await count(5);
    await p.waitForFunction(()=>document.querySelectorAll('.completion-ghost').length===2);
    assert(Math.abs((await row('架空タスク 5').boundingBox()).y-y5)<1,'consecutive fades including milestone pose change keep following task in place');
    await finish('milestone5');
    assert(Math.abs((await row('架空タスク 5').boundingBox()).y-y3)<1,'following task moves up after consecutive fades end');
    await undo('架空タスク 4',true);await count(4);assert.equal(await portrait().getAttribute('data-scene'),null);
    const before=await draws(), before5=(await sceneEvents()).filter(x=>x.id==='milestone5').length;
    await complete('架空タスク 4',legendRoll);await ready();await count(5);
    assert.equal(await draws(),before,'same item completion must reuse draw');
    assert.equal((await sceneEvents()).filter(x=>x.id==='milestone5').length,before5);
    for(let i=5;i<=9;i++) await complete('架空タスク '+i);
    await count(10);await finish('milestone10');
    const before10=await draws(), starts10=(await sceneEvents()).filter(x=>x.id==='milestone10').length;
    await undo('架空タスク 9',true);await count(9);
    await complete('架空タスク 9',legendRoll);await ready();await count(10);
    assert.equal(await draws(),before10);
    assert.equal((await sceneEvents()).filter(x=>x.id==='milestone10').length,starts10);
    await complete('架空タスク 10',goldRoll);await count(11);await finish('gold');
    await complete('架空タスク 11');await count(12);await pose('gold');
    const goldStarts=(await sceneEvents()).filter(x=>x.id==='gold').length;
    await complete('架空タスク 12',goldRoll);await count(13);await ready();await pose('gold');
    assert.equal((await sceneEvents()).filter(x=>x.id==='gold').length,goldStarts);
    await complete('架空タスク 13',legendRoll);await count(14);await finish('legend');
    await complete('架空タスク 14',goldRoll);await count(15);await ready();await pose('legend');
    const original=await backup(), originalGrowth=await growth();
    assert.equal(originalGrowth.totalXP,770); // visit 5 + capped registrations 20 + 14 tasks 140 + routine 5 + rares 600
    await p.reload();await ready();await count(15);await staticPose('legend');assert.equal(await draws(),0);
    assert.deepEqual(await growth(),originalGrowth);
    await observeScenes();
    // New day: reset held rare; precedence at the 3rd completion; reload during a
    // freshly committed long scene must restore the static pose, not start it.
    await at(day2);await ready();await count(0);await staticPose('normal');
    await complete('架空タスク 15');await count(1);
    await complete('架空タスク 16');await count(2);
    await complete('架空タスク 17',goldRoll);await count(3);await playing('gold');await ready();
    await p.reload();await ready();await count(3);await staticPose('gold');assert.equal(await draws(),0);
    await observeScenes();
    // Suppression via app setting and OS setting; counts remain truthful.
    await animations(false);
    await complete('架空タスク 18',legendRoll);await count(4);await ready();await staticPose('legend');
    assert.equal((await sceneEvents()).filter(x=>x.id!==null).length,0);
    await p.reload();await ready();await staticPose('legend');
    await p.locator('#guide').click();
    assert.equal(await p.getByRole('checkbox',{name:/演出/}).isChecked(),false);await close();
    await animations(true);
    await p.emulateMedia({reducedMotion:'reduce'});
    await at('2026-12-24T12:00:00+09:00');await ready();await count(0);await staticPose('normal');
    await observeScenes();await add('架空の動き抑制');await complete('架空の動き抑制',goldRoll);await count(1);await ready();await staticPose('gold');
    assert.equal((await sceneEvents()).filter(x=>x.id!==null).length,0);
    await p.emulateMedia({reducedMotion:'no-preference'});
    // A rejected save retains the existing in-memory input policy, but not a
    // new unconfirmed rare pose. Retry must persist the original draw only once.
    await at('2026-12-25T12:00:00+09:00');await ready();await count(0);await staticPose('normal');
    await add('架空の保存失敗');await observeScenes();
    await p.evaluate(()=>{window.qaWrite=PaletteStore.write;PaletteStore.write=async()=>{throw new DOMException('full','QuotaExceededError');};});
    const beforeFail=await draws(), beforeFailedXP=await growth();
    await complete('架空の保存失敗',legendRoll);
    await p.getByText('未保存・対処',{exact:true}).waitFor();
    await staticPose('normal');assert.equal(await draws(),beforeFail+1);
    assert.deepEqual(await growth(),beforeFailedXP,'failed save may not publish XP or peak level');
    assert.equal((await sceneEvents()).filter(x=>x.id!==null).length,0);
    await p.evaluate(()=>{PaletteStore.write=window.qaWrite;});
    await p.locator('#storage').click();await button('保存を再試行').click();await ready();await close();await count(1);
    assert.equal(await draws(),beforeFail+1);
    assert.equal((await growth()).totalXP,beforeFailedXP.totalXP+510,'retry commits one completion and the original legendary draw');
    await p.reload();await ready();await count(1);await staticPose('legend');assert.equal(await draws(),0);
    // Isolate display sample changes, then verify model and render restored.
    await p.locator('#guide').click();
    await p.locator('#mode').selectOption({label:'見本：標準（保存なし）'});
    await close();
    await p.locator('#mode-exit').click();await ready();await count(1);await staticPose('legend');
    assert.deepEqual(await geometry(),dims);
    // A stale tab cannot commit its rare selection over a peer's generation.
    await at('2026-12-26T12:00:00+09:00');await ready();await count(0);
    await add('架空の競合完了');
    const stale=await openPage(url,'2026-12-26T12:00:00+09:00');
    const active=p;p=stale;
    // Keep this tab dirty while another commits. Clean tabs may synchronize;
    // a dirty tab must retain unsaved data and its old generation.
    await p.evaluate(()=>{window.qaConflictWrite=PaletteStore.write;PaletteStore.write=async()=>{throw new Error('mock denial');};});
    await p.locator('.note textarea').fill('架空の未保存変更');
    await p.locator('#storage').click();await close();
    await p.getByText('未保存・対処',{exact:true}).waitFor();
    p=active;
    await p.locator('.note textarea').fill('架空の先行変更');await p.locator('#storage').click();await close();await ready();
    p=stale;await complete('架空の競合完了',goldRoll);
    await staticPose('normal');assert.equal(await p.locator('.note textarea').inputValue(),'架空の未保存変更');
    await p.evaluate(()=>{PaletteStore.write=window.qaConflictWrite;});
    await p.locator('#storage').click();await button('保存を再試行').click();
    await p.getByText(/別タブで更新されました/).waitFor();await close();await staticPose('normal');
    await p.reload();await ready();await count(0);await staticPose('normal');assert.equal(await draws(),0);
    assert.equal(await p.locator('.note textarea').inputValue(),'架空の先行変更');
    // Once clean, this tab should pick up the committed rare pose, but must
    // never replay an animation performed by the other tab.
    await observeScenes();p=active;await complete('架空の競合完了',goldRoll);await ready();await count(1);
    p=stale;await count(1);await staticPose('gold');assert.equal(await draws(),0);
    assert.equal((await sceneEvents()).filter(x=>x.id!==null).length,0);await p.close();p=active;
    // Local HTTP subdirectory starts independent, restores the prior JSON and
    // uses relative assets with no CDN, API or external font traffic.
    server=http.createServer(serve);await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    const h=await openPage('http://127.0.0.1:'+server.address().port+'/qa/TaskPalette/index.html');
    p=h;await count(0);await staticPose('normal');await p.locator('#storage').click();
    await p.getByLabel('ロードするデータ(JSON)を選択').setInputFiles({name:'qa.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(original))});
    await button('全件を置き換える').click();await p.getByText('復元しました。',{exact:true}).waitFor();await close();await ready();await count(15);await staticPose('legend');
    await p.reload();await ready();await count(15);await staticPose('legend');assert.equal(await draws(),0);
    assert.deepEqual(await growth(),originalGrowth);
    await closeForRestart(ctx);ctx=await launch();
    await ctx.route(/^https?:\/\//,route=>route.abort());
    p=await openPage(url,'2026-12-26T12:00:00+09:00');
    await count(1);await staticPose('gold');assert.equal(await draws(),0);
    // Independent rapid five-check sequence, undo while the milestone scene is
    // still moving and reload the result without waiting for animation expiry.
    await at('2026-12-27T12:00:00+09:00');await ready();await count(0);
    for(let i=1;i<=5;i++) await add('架空の連続操作 '+i);
    await observeScenes();
    const rapidStart=await p.evaluate(()=>performance.now());
    for(let i=1;i<=5;i++) await complete('架空の連続操作 '+i);
    await count(5);await ready();
    const rapidElapsed=await p.evaluate(t=>performance.now()-t,rapidStart);
    assert(rapidElapsed<5000,'five completions must not wait for prior scene, measured '+rapidElapsed);
    await playing('milestone5');
    await undo('架空の連続操作 5',true);await count(4);
    assert.equal(await portrait().getAttribute('data-scene'),null);
    await p.reload();await ready();await count(4);
    assert.equal(await portrait().getAttribute('data-scene'),null);
    assert.equal(await p.getByRole('checkbox',{name:'架空の連続操作 5を完了',exact:true}).count(),1);
    console.log('Rapid five completions',Math.round(rapidElapsed)+'ms, undo/reload 4');
    // A peer commit refreshes a clean tab while the keyboard user is on
    // another (still active) row. Preserve that row and its exact control,
    // so immediate keyboard reorder can continue without re-targeting.
    await at('2026-12-28T12:00:00+09:00');await ready();await count(0);
    for(const name of ['架空の別タブ完了','架空の順序先','架空のフォーカス維持']) await add(name);
    const peerSource=p;
    p=await openPage(url,'2026-12-28T12:00:00+09:00');
    const gripFocus=row('架空のフォーカス維持').locator('.task-grip');
    await gripFocus.focus();
    assert.equal(await gripFocus.evaluate(e=>document.activeElement===e),true);
    await peerSource.getByRole('checkbox',{name:'架空の別タブ完了を完了',exact:true}).evaluate(e=>e.click());
    await count(1);
    assert.equal(await gripFocus.evaluate(e=>document.activeElement===e),true,'peer refresh must retain the still-active row keyboard focus');
    await p.keyboard.press('ArrowUp');await ready();
    const orderAfter=await p.locator('#tasks .name').allTextContents();
    assert(orderAfter.indexOf('架空のフォーカス維持')<orderAfter.indexOf('架空の順序先'));
    // If the focused row itself is remotely completed, choose a safe next
    // target (the new-task input) before the user presses Space or Enter.
    await peerSource.reload();
    await peerSource.waitForFunction(()=>!document.querySelector('main').inert && document.querySelector('#storage').textContent==='セーブ・ロード');
    await gripFocus.focus();
    await peerSource.getByRole('checkbox',{name:'架空のフォーカス維持を完了',exact:true}).evaluate(e=>e.click());
    await count(2);
    assert.equal(await p.getByLabel('タスク名',{exact:true}).evaluate(e=>document.activeElement===e),true,
      'peer refresh of the focused and removed row must fall back to the input');
    // A native drag owns its insertion marker/source until drop or Escape.
    // Updating from the peer in the middle would detach the source node
    // and silently cancel the gesture, so queue the refresh until dragend.
    const peerView=p;p=peerSource;
    for(const name of ['架空ドラッグ元','架空ドラッグ先','架空遠隔完了']) await add(name);
    p=peerView;
    await p.reload();await ready();await count(2);
    const dragFrom=row('架空ドラッグ元'), dragTo=row('架空ドラッグ先');
    await dragFrom.scrollIntoViewIfNeeded();await dragTo.scrollIntoViewIfNeeded();
    const originalOrder=await p.locator('#tasks .name').allTextContents();
    const dragGrip=await dragFrom.locator('.task-grip').boundingBox();
    const dragTarget=await dragTo.boundingBox();
    await p.mouse.move(dragGrip.x+dragGrip.width/2,dragGrip.y+dragGrip.height/2);await p.mouse.down();
    await p.mouse.move(dragTarget.x+24,dragTarget.y+3,{steps:12});
    await p.waitForFunction(()=>document.querySelector('#tasks .drop-before,#tasks .drop-after'));
    const heldNode=await dragFrom.elementHandle();
    try {
      await peerSource.getByRole('checkbox',{name:'架空遠隔完了を完了',exact:true}).evaluate(e=>e.click());
      await peerSource.waitForFunction(()=>document.querySelector('#storage').textContent==='セーブ・ロード' && document.querySelector('output').textContent==='3');
      await p.waitForTimeout(200);
      assert.equal(await p.locator('output').innerText(),'2','peer refresh is deferred while dragging');
      assert.equal(await heldNode.evaluate(e=>e.isConnected),true);
      assert.equal(await p.locator('#tasks .drop-before,#tasks .drop-after').count(),1);
    } finally {await p.keyboard.press('Escape');await p.mouse.up();}
    await count(3);
    await p.waitForFunction(()=>!document.querySelector('#tasks .drop-before,#tasks .drop-after'));
    assert.deepEqual(await p.locator('#tasks .name').allTextContents(),originalOrder.filter(n=>n!=='架空遠隔完了'));
    await p.close();p=peerSource;
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert(requests.some(r=>r.endsWith('.webp')));
    console.log('PASS six scenes, task/routine, timing and static hold, repeated/rapid/undo, priority, retry and conflict, keyboard/drag escape, motion and restore, file/HTTP assets, fixed panels, no external requests');
  } finally {
    await ctx?.close();
    if(server?.listening) await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
    await fs.rm(profile,{recursive:true,force:true});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
