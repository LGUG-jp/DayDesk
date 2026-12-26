// #13 Stage3: exercise the public, packaged entry point with fictional histories.
// CHROMIUM_PATH=/usr/bin/chromium [LEVEL_SHOTS=docs/qa/growth-stage3]
// [LEVEL_ROOT=/path/to/unpacked/zip] node tests/browser/level-up.cjs
'use strict';
const {launchClockedProfile,closeForRestart}=require('./helpers/clocked-profile.cjs');
process.env.TZ='Asia/Tokyo';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {pathToFileURL}=require('node:url'),D=require('../../js/data.js'),G=require('../../js/growth-model.js');
const root=path.resolve(process.env.LEVEL_ROOT||path.join(__dirname,'../..'));
const now='2028-02-29T12:00:00+09:00',today=new Date(now),name='架空資料の確認';
const prefix='/qa/municipal/taskpalette/';
const file=pathToFileURL(path.join(root,'index.html')).href;
function fixture(level,{weight=null,settings={},amount=10,tasks=1}={}){
  const doc=D.empty(),n=(G.threshold(level)-amount)/5;
  assert(Number.isInteger(n)&&n>0);
  for(let i=0;i<n;i++){
    const day=new Date(2028,1,29+i+1-n,12);
    doc.events.push({id:'v'+i,at:day.toISOString(),day:D.day(day),op:'visit',target:null,name:null,undoOf:null,occurrence:null});
  }
  for(let i=0;i<tasks;i++)D.create(doc,'task',i===0?name:'架空の後続仕事 '+i,today).weight=weight;
  Object.assign(doc.settings,settings);return doc;
}
const media={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.webp':'image/webp','.ico':'image/x-icon'};
async function serve(req,res){
  try{
    const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    assert(pathname.startsWith(prefix));const rel=pathname.slice(prefix.length);
    assert(/^(?:index\.html|(?:assets|css|js)\/[\w./-]+)$/.test(rel));
    assert(!rel.split('/').some(x=>!x||x==='.'||x==='..'));
    const bytes=await fs.readFile(path.join(root,rel));res.writeHead(200,{'Content-Type':media[path.extname(rel)]||'application/octet-stream'}).end(bytes);
  }catch{res.writeHead(404).end();}
}
(async()=>{
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),'tp-level-up-'));
  let ctx,p,server;
  const errors=[],external=[],requests=[];
  const button=(label,page=p)=>page.getByRole('button',{name:label,exact:true});
  const ready=(page=p)=>page.waitForFunction(()=>!document.querySelector('main').inert&&document.querySelector('#storage').textContent==='セーブ・ロード');
  const close=(page=p)=>page.keyboard.press('Escape');
  const level=async(n,page=p)=>{await page.waitForFunction(n=>document.querySelector('#growth-mini b').textContent==='Lv.'+n,n);};
  const dialog=()=>p.locator('dialog:has(.growth-journal)');
  const notice=(page=p)=>page.locator('.level-notice');
  const geometry=()=>p.locator('main .panel').evaluateAll(es=>es.map(e=>[e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight]));
  const userInput=()=>p.getByLabel('タスク名',{exact:true});
  async function launch(){
    ctx=await launchClockedProfile(profile,{executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'],locale:'ja-JP',timezoneId:'Asia/Tokyo',viewport:{width:1920,height:1080},deviceScaleFactor:1,reducedMotion:'no-preference'});
    await ctx.route(/^https?:\/\//,r=>r.request().url().startsWith('http://127.0.0.1:')?r.continue():r.abort());
  }
  async function page(url=file,skipWelcome=true){
    const pg=await ctx.newPage();pg.setDefaultTimeout(10000);
    pg.on('pageerror',e=>errors.push(String(e)));
    pg.on('request',r=>{const u=r.url();requests.push(u);if(/^https?:/.test(u)&&!u.startsWith('http://127.0.0.1:'))external.push(u);});
    await pg.addInitScript(()=>{window.qaRoll=.5;Math.random=()=>window.qaRoll;});
    await pg.clock.setFixedTime(today);await pg.goto(url);await ready(pg);
    await pg.evaluate(()=>{
      const schedule=window.setTimeout;
      window.qaDelays=[];
      window.setTimeout=(fn,ms,...args)=>{
        window.qaDelays.push(ms);
        // Shorten only the hint-removal wait for the hover regression. Other
        // application callbacks retain real timing, and requested delays are logged.
        return schedule(fn,window.qaShortExpiry&&ms===26000?1000:ms,...args);
      };
    });
    if(skipWelcome&&await pg.locator('#welcome-start').isVisible())await pg.locator('#welcome-start').click();
    return pg;
  }
  async function restore(doc){
    await p.locator('#storage').click();await p.getByLabel('ロードするデータ(JSON)を選択').setInputFiles({name:'fiction.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});
    await button('全件を置き換える').click();await p.getByText('復元しました。',{exact:true}).waitFor();await close();await ready();
    await quiet();
  }
  async function quiet(page=p){await page.waitForTimeout(160);assert.equal(await notice(page).isVisible(),false,'no level-up notice expected');}
  async function complete(roll=.5,task=name){await p.evaluate(r=>{window.qaRoll=r;},roll);await p.getByRole('checkbox',{name:task+'を完了',exact:true}).click();await ready();}
  async function shot(label){
    if(!process.env.LEVEL_SHOTS)return;
    const folder=path.resolve(process.env.LEVEL_SHOTS);await fs.mkdir(folder,{recursive:true});
    await p.screenshot({path:path.join(folder,label+'.png')});
  }
  async function dismiss(){
    if(await notice().isVisible())await notice().locator('.level-dismiss').click();
    await quiet();
  }
  async function show(n,label,kind,presentation){
    await level(n);await notice().waitFor({state:'visible'});
    assert.match(await notice().innerText(),new RegExp('Lv\\.\\s*'+n+'(?:\\D|$)'));
    assert.equal(await notice().getAttribute('data-level'),String(n));
    if(kind)assert.equal(await notice().getAttribute('data-kind'),kind);
    if(presentation)assert.equal(await notice().getAttribute('data-presentation'),presentation);
    assert.equal(await p.evaluate(()=>document.activeElement.closest('.level-notice')===null),true,'no focus theft');
    await notice().locator('.level-art img').evaluate(e=>e.decode());
    await p.waitForTimeout(180);
    if(label)await shot(label);
  }
  async function setting(label,enabled){
    await p.locator('#guide').click();const cb=p.getByRole('checkbox',{name:label,exact:true});
    await cb.setChecked(enabled);await close();await ready();
  }
  async function delayNextWrite(){
    await p.evaluate(()=>{
      window.qaRelease=undefined;
      const original=PaletteStore.write;
      PaletteStore.write=async(...args)=>{
        PaletteStore.write=original;
        await new Promise(resolve=>{window.qaRelease=resolve;});
        return original(...args);
      };
    });
  }
  try{
    await launch();p=await page();const bounds=await geometry();assert.equal(bounds.length,5);await quiet();
    for(const [n,shotName,kind,presentation] of [
      [2,'02-hint','normal','popup'],[5,'05-milestone','five','popup'],[10,'10-trophy','ten','popup'],
      [15,null,'five','popup'],[16,'16-normal','normal','compact'],[20,null,'ten','popup'],
      [50,'50-crown','fifty','popup'],[100,'100-divine','hundred','popup']]){
      if(n<100)assert(!requests.some(u=>/growth.*divine\.webp(?:$|[?#])/.test(u)),'rare divine requested only on demand');
      await restore(fixture(n));await level(n-1);
      await p.evaluate(()=>{window.qaDelays.length=0;});
      await complete();await show(n,shotName,kind,presentation);
      // The WebP motion-to-still switch uses whole cycles, not the old 6000ms
      // truncation. Read the real animation load callback's requested delay.
      if([10,50,100].includes(n)){
        const scene={10:'trophy',50:'crown',100:'divine'}[n];
        const duration=await p.evaluate(scene=>PaletteGrowthAssets.scenes[scene].cycle,scene);
        const observed=await p.evaluate(()=>[...window.qaDelays]);
        assert(observed.includes(duration),scene+' motion must run one complete '+duration+'ms cycle: '+observed.join(','));
        assert(!await p.evaluate(()=>window.qaDelays.includes(6000)),'no mid-cycle cap');
        await notice().locator('.level-art img').evaluate(e=>{if(e.src.includes('-still.'))throw Error('animation ended prematurely');});
        // Only one whole cycle for the long assets; verify the actual state
        // switches to a decoded still frame after that cycle.
        await p.waitForFunction(()=>document.querySelector('.level-notice .level-art img')?.getAttribute('src')?.endsWith('-still.webp'),null,{timeout:duration+2500});
        await notice().locator('.level-art img').evaluate(img=>img.decode());
      }
      assert.equal(await notice().getAttribute('data-hint'),n<=15?'weight':null);
      if(n>=50)await notice().locator('img').evaluate(e=>e.decode());
      assert.deepEqual(await geometry(),bounds);await dismiss();
    }
    // Multiple boundaries: a legendary draw and a completed task must preserve the
    // dashboard's independent legendary mascot and coalesce into one level notice.
    await restore(fixture(5));const expected=G.progress(G.project(fixture(5)).totalXP+510).level;
    await complete(0);await show(expected,null,'ten','popup');
    await p.waitForFunction(()=>document.querySelector('.portrait').dataset.pose==='legend');
    await dismiss();
    // The gold->legend escalation on one local day independently keeps the rare
    // mascot and grants 100 + 500 XP. Each crossing is a single separate notice.
    const rareFixture=fixture(5,{tasks:2}),rareXP=G.project(rareFixture).totalXP;
    await restore(rareFixture);await complete(.005);await show(G.progress(rareXP+110).level,null,'five','popup');
    await p.waitForFunction(()=>document.querySelector('.portrait').dataset.pose==='gold');await dismiss();
    await complete(0,'架空の後続仕事 1');await show(G.progress(rareXP+620).level,null,'ten','popup');
    await p.waitForFunction(()=>document.querySelector('.portrait').dataset.pose==='legend');
    assert.equal(await p.evaluate(()=>readCommittedGrowth().totalXP),rareXP+620);
    await dismiss();
    // Skip data-verifiable prior use, and imported already-introduced IDs.
    const known=['weight','deadline','reorder','routine','hide','memo','countdown','plan-icon','privacy','holiday','history','undo','settings','backup'];
    await restore(fixture(2,{settings:{introducedGrowthHints:['weight'],usedGrowthHints:['deadline']}}));await complete();await show(2);
    assert.equal(await notice().getAttribute('data-hint'),'reorder');await dismiss();
    await restore(fixture(2,{settings:{introducedGrowthHints:known}}));await complete();await show(2);
    assert.equal(await notice().getAttribute('data-hint'),null);await dismiss();
    await restore(fixture(2));await setting('レベルアップ時のワンポイント案内を表示する',false);await complete();await show(2);
    assert.equal(await notice().getAttribute('data-hint'),null);await dismiss();
    await setting('レベルアップ時のワンポイント案内を表示する',true);await quiet();
    await restore(fixture(2,{settings:{showGrowthHints:false}}));
    await setting('レベルアップ時のワンポイント案内を表示する',true);await complete();await show(2);
    assert.equal(await notice().getAttribute('data-hint'),'weight');await dismiss();
    // The notification body is transparent to clicks but must still hold its
    // expiry while the pointer is resting over the actual hint text.
    await restore(fixture(2));await p.evaluate(()=>{window.qaShortExpiry=true;});
    await complete();await show(2);
    const hit=await notice().locator('.level-copy').evaluate(el=>{
      const r=el.getBoundingClientRect();
      for(const fy of [.5,.25,.75])for(const fx of [.5,.25,.75]){
        const x=r.left+r.width*fx,y=r.top+r.height*fy,target=document.elementFromPoint(x,y);
        if(target&&!target.closest('.level-notice,button,input,textarea,a,select,label'))return {x,y};
      }
      throw Error('no click-through text location');
    });
    await p.mouse.move(hit.x,hit.y);await p.waitForTimeout(1300);
    assert(await notice().isVisible(),'hover over notification text must hold its expiry');
    await p.evaluate(()=>document.addEventListener('click',e=>{window.qaClickPassed=!e.target.closest('.level-notice');},{capture:true,once:true}));
    await p.mouse.click(hit.x,hit.y);assert.equal(await p.evaluate(()=>window.qaClickPassed),true,'click reaches the underlying dashboard');
    await p.mouse.move(40,40);await notice().waitFor({state:'detached',timeout:3500});
    await p.evaluate(()=>{window.qaShortExpiry=false;});
    // Cancel/re-complete cannot repeat the same peak.
    await restore(fixture(2));await complete();await show(2);await dismiss();
    await p.locator('#history').click();await p.locator('.history-row').filter({hasText:name}).getByRole('button',{name:'取消'}).click();
    await close();await ready();await level(1);await complete();await level(2);await quiet();
    // Restart keeps committed level, without replay.
    await closeForRestart(ctx);await launch();p=await page();await level(2);await quiet();
    // Another tab's successful write refreshes XP but never replays a notification.
    await restore(fixture(10));const peer=await page();await p.bringToFront();await complete();await show(10);await dismiss();
    await peer.bringToFront();await level(10,peer);await quiet(peer);await peer.close();
    // Hold the write until actual user focus/IME state is active. No notice until
    // release of the editor; typing/selection should be unaffected.
    await restore(fixture(2));await delayNextWrite();await p.getByRole('checkbox',{name:name+'を完了',exact:true}).click();
    await p.waitForFunction(()=>typeof window.qaRelease==='function');
    await userInput().focus();await userInput().fill('架空の入力途中');
    await userInput().dispatchEvent('compositionstart');await p.evaluate(()=>window.qaRelease());await ready();await level(2);await quiet();
    assert.equal(await userInput().inputValue(),'架空の入力途中');
    await userInput().dispatchEvent('compositionend');await userInput().evaluate(el=>el.blur());await show(2);await dismiss();await userInput().fill('');await userInput().evaluate(el=>el.blur());
    // A first visit or JSON restore must not replay; a failed write never presents
    // and retry must not replay an earlier failed celebration.
    await restore(fixture(5));await p.evaluate(()=>{window.qaOriginal=PaletteStore.write;PaletteStore.write=async()=>{throw Error('架空の容量不足');};});
    await p.getByRole('checkbox',{name:name+'を完了',exact:true}).click();await p.getByText('未保存・対処',{exact:true}).waitFor();await level(4);await quiet();
    await p.evaluate(()=>{PaletteStore.write=window.qaOriginal;});
    await p.locator('#storage').click();await button('保存を再試行').click();await ready();await quiet();
    await close();await level(5);await quiet();
    // Growth display off does not stop XP accounting.
    await restore(fixture(10));await setting('成長記録・レベルを表示する',false);await complete();await quiet();
    assert(await p.locator('#growth-mini').isHidden());await setting('成長記録・レベルを表示する',true);await level(10);await quiet();
    // A level-up due to a saved task while the help dialog is opened waits until
    // it closes. Do the same with a drag event from the real reorder handle.
    await restore(fixture(2,{tasks:2}));
    await delayNextWrite();await p.getByRole('checkbox',{name:name+'を完了',exact:true}).click();
    await p.waitForFunction(()=>typeof window.qaRelease==='function');await p.locator('#help').click();
    await p.locator('#welcome-dialog').waitFor();await p.evaluate(()=>window.qaRelease());await ready();await level(2);await quiet();
    await p.locator('#welcome-start').click();await show(2);await dismiss();
    await restore(fixture(2,{tasks:2}));
    await delayNextWrite();await p.getByRole('checkbox',{name:name+'を完了',exact:true}).click();await p.waitForFunction(()=>typeof window.qaRelease==='function');
    const grip=p.locator('#tasks .task-grip').first();
    await grip.dispatchEvent('dragstart',{dataTransfer:await p.evaluateHandle(()=>new DataTransfer())});
    await p.evaluate(()=>window.qaRelease());await ready();await level(2);await quiet();
    await grip.dispatchEvent('dragend');await show(2);await dismiss();
    // Simulate backgrounding during a local save without freezing Chromium's
    // timers (a real background page may throttle them, masking the bug). No
    // 200ms polling may run while hidden; a visibility event resumes the notice.
    await restore(fixture(2));await delayNextWrite();
    await p.getByRole('checkbox',{name:name+'を完了',exact:true}).click();await p.waitForFunction(()=>typeof window.qaRelease==='function');
    await p.evaluate(()=>{
      window.qaHidden=true;window.qaDelays.length=0;
      Object.defineProperty(document,'hidden',{configurable:true,get:()=>window.qaHidden});
      document.dispatchEvent(new Event('visibilitychange'));window.qaRelease();
    });
    await ready();await level(2);await quiet();
    const before=await p.evaluate(()=>window.qaDelays.filter(x=>x===200).length);
    await p.waitForTimeout(750);
    assert.equal(await p.evaluate(()=>window.qaDelays.filter(x=>x===200).length),before,'no hidden-tab notice polling');
    await p.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
    await show(2);await dismiss();
    // Opening the journal starts exactly two short animations; no repeat on
    // list expansion/pager or on ordinary data refresh, and re-open starts both.
    await restore(fixture(10));
    await p.evaluate(()=>{window.qaAnimation=[];document.addEventListener('animationstart',e=>{
      if(e.animationName.startsWith('growth-book-'))window.qaAnimation.push(e.animationName);
    });});
    async function journalOpen(expectedCount){
      await p.locator('#growth-open').click();await dialog().waitFor();await p.waitForFunction(n=>window.qaAnimation.length===n,expectedCount);
      const result=await p.evaluate(()=>({animations:[...window.qaAnimation],total:document.querySelector('.growth-stats dd').textContent}));
      assert.equal(result.total,G.project(fixture(10)).totalXP.toLocaleString('ja-JP')+' XP');
      assert.deepEqual(result.animations.slice(-2).sort(),['growth-book-fill','growth-book-hop']);
    }
    await journalOpen(2);await p.getByText('経験値の獲得履歴',{exact:true}).click();
    await p.getByRole('button',{name:'次へ',exact:true}).click();await p.waitForTimeout(650);
    assert.equal(await p.evaluate(()=>window.qaAnimation.length),2);await shot('journal');await close();
    await journalOpen(4);await close();await dialog().waitFor({state:'detached'});
    await restore(fixture(5,{amount:0,tasks:0}));
    await p.locator('#growth-open').click();await dialog().waitFor();
    assert.equal(await p.locator('.growth-hero progress').evaluate(e=>e.position),0);await p.waitForFunction(()=>window.qaAnimation.length===6);await close();
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.locator('#growth-open').click();await dialog().waitFor();await p.waitForTimeout(600);assert.equal(await p.evaluate(()=>window.qaAnimation.length),6);await close();
    await restore(fixture(100));await complete();await show(100);assert.match(await notice().locator('.level-art img').getAttribute('src'),/-still\.webp$/);await dismiss();
    await p.locator('#growth-open').click();await dialog().waitFor();assert.equal(await p.locator('.growth-hero progress').evaluate(e=>e.position),1);assert.equal(await p.locator('.growth-caption').innerText(),'MAX');await close();
    await p.emulateMedia({reducedMotion:'no-preference'});
    // Reduce motion while the book and fill are still moving. The committed
    // values stay visible immediately and the overlay must disappear.
    await restore(fixture(10));
    await p.locator('#growth-open').click();
    await p.waitForFunction(()=>document.querySelector('.growth-intro-fill'));
    const displayed=await p.locator('.growth-stats dd').first().innerText();
    const progress=await p.locator('.growth-hero progress').evaluate(e=>e.position);
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.locator('.growth-intro-fill').waitFor({state:'detached'});
    assert.equal(await p.locator('.growth-hero progress').evaluate(e=>e.position),progress);
    assert.equal(await p.locator('.growth-hero progress').evaluate(e=>getComputedStyle(e).opacity),'1');
    assert.equal(await p.locator('.growth-stats dd').first().innerText(),displayed);
    const countAfterSwitch=await p.evaluate(()=>window.qaAnimation.length);
    await p.emulateMedia({reducedMotion:'no-preference'});await p.waitForTimeout(550);
    assert.equal(await p.evaluate(()=>window.qaAnimation.length),countAfterSwitch,'re-enable does not replay entry');
    await close();
    await setting('達成演出を表示する',false);await p.locator('#growth-open').click();await dialog().waitFor();await p.waitForTimeout(650);assert.equal(await p.evaluate(()=>window.qaAnimation.length),countAfterSwitch);await close();
    // Verify actual unpacked path/http entry point and external requests.
    server=http.createServer((req,res)=>void serve(req,res));
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+server.address().port+prefix+'index.html';
    await p.close();p=await page(url);await restore(fixture(50));await complete();await show(50);await dismiss();
    // Force the dynamic animation to fail; the still fallback preserves the
    // meaningful level and usable close button. No app test hook is required.
    let failedMotion=0;await p.route(/piyochiku-trophy\.webp(?:$|[?#])/,route=>{failedMotion++;return route.abort();});
    await restore(fixture(10));await complete();await level(10);await notice().waitFor({state:'visible'});
    await p.waitForFunction(()=>document.querySelector('.level-notice .level-art img')?.getAttribute('src')?.endsWith('piyochiku-trophy-still.webp'));
    await notice().locator('.level-art img').evaluate(img=>img.decode());assert.equal(failedMotion,1);await dismiss();
    await restore(fixture(5,{settings:{animations:false}}));await complete();await show(5);
    assert.equal(await notice().evaluate(el=>el.classList.contains('level-moving')),false);await dismiss();
    assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
    console.log('PASS Stage3: local milestones/restore/cancel/restart/peer/IME/save recovery/visibility/direct and subdirectory 1920×1080 100%');
  }finally{if(ctx)await ctx.close();if(server)await new Promise(resolve=>server.close(resolve));await fs.rm(profile,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
