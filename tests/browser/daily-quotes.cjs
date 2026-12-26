// #21: browser acceptance using fictional phrases and disposable storage.
// CHROMIUM_PATH=/path/to/chromium [QUOTE_SHOTS=docs/qa/daily-quotes]
// [QUOTE_ROOT=/path/to/unpacked/zip] node tests/browser/daily-quotes.cjs
'use strict';
const {launchClockedProfile,closeForRestart}=require('./helpers/clocked-profile.cjs');
process.env.TZ='Asia/Tokyo';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {pathToFileURL}=require('node:url'),D=require('../../js/data.js'),G=require('../../js/growth-model.js');
const root=path.resolve(process.env.QUOTE_ROOT||path.join(__dirname,'../..'));
const day1='2028-02-29T12:00:00+09:00',day2='2028-03-01T12:00:00+09:00',today=new Date(day1);
const prefix='/qa/municipal/taskpalette/';
const local=pathToFileURL(path.join(root,'index.html')).href;
const phrases=['一歩ずつ、丁寧に。🐤','ひと息ついたら、また一歩。'];
const hostile='引用：<b>見出し</b> & <template>架空</template> 🐣';
const long='🐣'.repeat(120),tooLong='🐣'.repeat(121);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webp':'image/webp','.ico':'image/x-icon'};
async function serve(req,res){
  try{
    const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    assert(pathname.startsWith(prefix));const rel=pathname.slice(prefix.length);
    assert(/^(?:index\.html|(?:assets|css|js)\/[\w./-]+)$/.test(rel));
    assert(!rel.split('/').some(x=>!x||x==='.'||x==='..'));
    const bytes=await fs.readFile(path.join(root,rel));res.writeHead(200,{'Content-Type':types[path.extname(rel)]||'application/octet-stream'}).end(bytes);
  }catch{res.writeHead(404).end();}
}
(async()=>{
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),'tp-quotes-'));
  let ctx,p,server;
  const errors=[],external=[],failed=[];
  const button=(name,page=p)=>page.getByRole('button',{name,exact:true});
  const ready=(page=p)=>page.waitForFunction(()=>!document.querySelector('main').inert&&document.querySelector('#storage').textContent==='セーブ・ロード');
  const close=(page=p)=>page.keyboard.press('Escape');
  const header=()=>p.locator('.daily');
  const message=()=>p.locator('#message').textContent();
  const editor=()=>p.locator('.quote-view');
  const rows=()=>p.locator('.quote-list [data-quote-id]');
  const input=()=>p.locator('#quote-text');
  const total=()=>p.evaluate(()=>readCommittedGrowth().totalXP);
  const geometry=()=>p.evaluate(()=>{
    const coords=e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height];};
    return {header:coords(document.querySelector('header')),items:['#date','#clock','#growth-open','#storage','#help','#guide'].map(s=>coords(document.querySelector(s))),
      panels:[...document.querySelectorAll('main .panel')].map(coords),width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight};
  });
  async function launch(){
    ctx=await launchClockedProfile(profile,{executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'],locale:'ja-JP',timezoneId:'Asia/Tokyo',viewport:{width:1920,height:1080},deviceScaleFactor:1,reducedMotion:'reduce',acceptDownloads:true});
    await ctx.route(/^https?:\/\//,r=>r.request().url().startsWith('http://127.0.0.1:')?r.continue():r.abort());
  }
  async function page(url=local,when=day1){
    const pg=await ctx.newPage();pg.setDefaultTimeout(10000);
    pg.on('pageerror',e=>errors.push(String(e)));
    pg.on('request',r=>{const u=r.url();if(/^https?:/.test(u)&&!u.startsWith('http://127.0.0.1:'))external.push(u);});
    pg.on('requestfailed',r=>failed.push(r.url()));
    await pg.addInitScript(()=>{Math.random=()=>.5;});
    await pg.clock.setFixedTime(new Date(when));await pg.goto(url);await ready(pg);
    if(await pg.locator('#welcome-start').isVisible())await pg.locator('#welcome-start').click();
    return pg;
  }
  async function settings(){
    await p.locator('#guide').click();await p.locator('#quote-settings').click();await editor().waitFor();
  }
  async function add(text,{valid=true}={}){
    const before=await rows().count();await input().fill(text);
    const submit=p.locator('#quote-add');
    if(await submit.isEnabled())await submit.click();else assert(!valid,'valid input must allow submit');
    if(valid){
      await p.waitForFunction(n=>document.querySelectorAll('.quote-list [data-quote-id]').length===n,before+1);await ready();
    }else{
      await p.waitForTimeout(150);assert.equal(await rows().count(),before);
    }
  }
  async function remove(id,confirmed=true){
    const before=await rows().count(),r=p.locator('.quote-list [data-quote-id="'+id+'"]');
    await r.getByRole('button',{name:/削除/}).click();await p.locator('#quote-confirm').waitFor();
    await p.locator(confirmed?'#quote-confirm':'#quote-cancel').click();
    await p.waitForFunction(n=>document.querySelectorAll('.quote-list [data-quote-id]').length===n,before-(confirmed?1:0));
    await ready();
  }
  async function backup(){
    await p.locator('#storage').click();const [dl]=await Promise.all([p.waitForEvent('download'),button('セーブデータ(JSON)を保存').click()]);
    const doc=JSON.parse(await fs.readFile(await dl.path(),'utf8'));await close();return doc;
  }
  // Recovery instructions must match the button a user can actually find
  // after closing the quote editor, not only its normal idle label.
  async function checkRecoveryHint(){
    const status=editor().locator('.quote-status');
    await status.getByText(/保存できませんでした/).waitFor();
    const actual=await p.locator('#storage').innerText();
    assert.equal(actual,'未保存・対処');
    assert.ok((await status.innerText()).includes('「'+actual+'」'),'recovery message must name the visible header button');
  }
  async function restore(doc){
    await p.locator('#storage').click();await p.getByLabel('ロードするデータ(JSON)を選択').setInputFiles({name:'fiction.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});
    await button('全件を置き換える').click();await p.getByText('復元しました。',{exact:true}).waitFor();await close();await ready();
  }
  async function shot(name,target=p){
    if(process.env.QUOTE_SHOTS){const folder=path.resolve(process.env.QUOTE_SHOTS);await fs.mkdir(folder,{recursive:true});await target.screenshot({path:path.join(folder,name+'.png')});}
  }
  function quoteEvents(doc){return doc.events.filter(e=>e.op==='quote-add'||e.op==='quote-delete');}
  function assertNoText(doc){
    for(const event of quoteEvents(doc)){
      assert.match(event.target,/^[A-Za-z0-9_-]+$/);
      assert.equal(event.name,null);assert.equal(event.occurrence,null);assert.equal(event.undoOf,null);
      assert(!Object.hasOwn(event,'text'));assert(!Object.hasOwn(event,'quote'));
      for(const text of [...phrases,hostile,long])assert(!JSON.stringify(event).includes(text),'quote text copied into activity history');
    }
  }
  async function assertFixed(bounds){
    const current=await geometry();
    assert.deepEqual(current.items,bounds.items,'clock, date and operation controls must not move');
    assert.deepEqual(current.panels,bounds.panels,'all five cards stay fixed');
    assert.equal(current.width,1920);assert.equal(current.height,1080);
  }
  try{
    await launch();p=await page();const bounds=await geometry();assert.equal(await total(),5);
    await settings();assert.equal(await rows().count(),10);
    await add('　 \t ',{valid:false});await add(tooLong,{valid:false});assert.equal(await total(),5);
    // Delay an actual write: neither the candidate list nor committed XP may
    // change before IndexedDB acknowledges the operation.
    await p.evaluate(()=>{
      const write=PaletteStore.write;
      PaletteStore.write=async(...args)=>{PaletteStore.write=write;await new Promise(resolve=>window.qaRelease=resolve);return write(...args);};
    });
    await input().fill('  '+phrases[0]+'  ');await p.locator('#quote-add').click();
    await p.waitForFunction(()=>typeof window.qaRelease==='function');
    assert.equal(await rows().count(),10);assert.equal(await total(),5);
    await p.evaluate(()=>window.qaRelease());await ready();
    assert.equal(await rows().count(),11);assert.equal(await total(),7);
    await add(phrases[0],{valid:false});assert.equal(await total(),7);
    await add(phrases[1]);assert.equal(await total(),9);
    await add('Cafe\u0301');await add('Café',{valid:false});assert.equal(await total(),9);
    assert.equal(await rows().count(),13);await shot('validation',p.locator('dialog'));
    const firstCustom=await rows().filter({hasText:phrases[0]}).getAttribute('data-quote-id');
    await remove(firstCustom,false);assert.equal(await total(),9);assert.equal(await rows().count(),13);
    await remove(firstCustom);assert.equal(await total(),9);
    await close();await assertFixed(bounds);
    // Remove the exact displayed candidate. Its text must disappear and the
    // header switches immediately to another candidate (without any random draw).
    const shown=await message();await settings();
    const displayedId=await rows().filter({hasText:shown}).getAttribute('data-quote-id');
    await remove(displayedId);assert.notEqual(await message(),shown);
    const remaining=await rows().evaluateAll(es=>es.map(e=>e.dataset.quoteId));
    for(const id of remaining)await remove(id);
    assert.equal(await rows().count(),0);assert(await header().isHidden());assert.equal(await total(),9);
    await close();await shot('empty-header',p.locator('header'));await assertFixed(bounds);
    const emptyBackup=await backup();assert.deepEqual(emptyBackup.quotes,[]);assertNoText(emptyBackup);
    assert.equal(quoteEvents(emptyBackup).filter(e=>e.op==='quote-add').length,3);
    assert.equal(quoteEvents(emptyBackup).filter(e=>e.op==='quote-delete').length,13);
    // Empty is not legacy/default. Persist through reload and real browser restart.
    await p.reload();await ready();assert(await header().isHidden());
    await closeForRestart(ctx);await launch();p=await page();assert(await header().isHidden());await assertFixed(bounds);
    await settings();assert.equal(await rows().count(),0);
    await add(hostile);assert.equal(await message(),hostile);assert.equal(await p.locator('#message b, #message template, .quote-text b, .quote-text template').count(),0);
    const hostileId=await rows().first().getAttribute('data-quote-id');await remove(hostileId);
    await add(long);assert.equal(await message(),long);
    await close();await assertFixed(bounds);await shot('long-header',p.locator('header'));
    await settings();await remove(await rows().first().getAttribute('data-quote-id'));
    await add(phrases[0]);await add(phrases[1]);
    await input().fill('今日も、小さな一歩から。');await shot('settings',p.locator('dialog'));await input().fill('');await close();
    const selected=await message();assert(phrases.includes(selected));await shot('header',p.locator('header'));await assertFixed(bounds);
    const custom=await backup();assertNoText(custom);assert.deepEqual(custom.quotes.map(q=>q.text),phrases);
    assert.equal(await total(),9);
    await p.reload();await ready();assert.equal(await message(),selected);
    // A local date change may add only the ordinary first-visit XP, not an extra
    // quote-edit award. The next candidate changes and stays fixed the same day.
    await p.clock.setFixedTime(new Date(day2));await p.evaluate(()=>window.dispatchEvent(new Event('pageshow')));await ready();
    await p.waitForFunction(text=>document.querySelector('#message').textContent!==text,selected);
    assert.equal(await total(),14);const next=await message(),laterBounds=await geometry();assert(phrases.includes(next));
    await p.reload();await ready();assert.equal(await message(),next);assert.equal(await total(),14);
    const changedDay=await backup();assert.equal(quoteEvents(changedDay).length,quoteEvents(custom).length);
    // A failed quote write leaves the committed header, candidates and XP
    // untouched. Storage recovery alone cannot apply the rejected operation;
    // the retained draft can be explicitly submitted afterward.
    await settings();await p.evaluate(()=>{window.qaWrite=PaletteStore.write;PaletteStore.write=async()=>{throw new DOMException('架空の容量不足','QuotaExceededError');};});
    await input().fill('架空の保存再試行');await p.locator('#quote-add').click();
    await p.getByText('未保存・対処',{exact:true}).waitFor();
    await checkRecoveryHint();
    assert.equal(await total(),14);assert.equal(await rows().count(),2);assert.equal(await message(),next);
    assert.equal(await input().inputValue(),'架空の保存再試行');
    await p.evaluate(()=>{PaletteStore.write=window.qaWrite;});
    await close();await p.locator('#storage').click();await button('保存を再試行').click();await ready();await close();
    assert.equal(await total(),14);assert.deepEqual(quoteEvents(await backup()),quoteEvents(changedDay));
    await settings();assert.equal(await input().inputValue(),'架空の保存再試行');
    await p.locator('#quote-add').click();await p.waitForFunction(()=>document.querySelectorAll('.quote-list [data-quote-id]').length===3);await ready();await close();
    assert.equal(await total(),16);const recovered=await backup();
    assert.equal(quoteEvents(recovered).length,quoteEvents(changedDay).length+1);
    assert(recovered.quotes.some(q=>q.text==='架空の保存再試行'));assertNoText(recovered);
    // A delete that fails is also rolled back, even for today's exact
    // displayed quote. The confirmation remains cancellable and no XP changes.
    const beforeFailure=await message();
    await settings();const failedId=await rows().filter({hasText:beforeFailure}).getAttribute('data-quote-id');
    await p.evaluate(()=>{window.qaWrite=PaletteStore.write;PaletteStore.write=async()=>{throw new DOMException('架空の容量不足','QuotaExceededError');};});
    await p.locator('.quote-list [data-quote-id="'+failedId+'"]').getByRole('button',{name:/削除/}).click();
    await p.locator('#quote-confirm').click();await p.getByText('未保存・対処',{exact:true}).waitFor();
    await checkRecoveryHint();
    assert.equal(await message(),beforeFailure);assert.equal(await rows().count(),3);assert.equal(await total(),16);
    await p.evaluate(()=>{PaletteStore.write=window.qaWrite;});await p.locator('#quote-cancel').click();
    await close();await p.locator('#storage').click();await button('保存を再試行').click();await ready();await close();
    assert.deepEqual(quoteEvents(await backup()),quoteEvents(recovered));assert.equal(await total(),16);
    // A legacy v1 from before #21 receives the ten defaults with no retroactive
    // add/delete history. Explicit emptiness and custom-only backups stay exact.
    const legacy=D.empty();delete legacy.quotes;D.visit(legacy,new Date(day2));
    await settings();await input().fill('復元前の未送信下書き');await close();
    await restore(legacy);assert.equal(await total(),5);await settings();assert.equal(await input().inputValue(),'');assert.equal(await rows().count(),10);await close();
    await restore(emptyBackup);assert(await header().isHidden());
    await restore(recovered);const roundtrip=await backup();assert.deepEqual(roundtrip.quotes,recovered.quotes);assert.deepEqual(quoteEvents(roundtrip),quoteEvents(recovered));assert.equal(await total(),16);
    // Many candidates remain scrollable and individually removable without
    // moving the dashboard header; only local text is ever rendered.
    const many=D.empty();D.visit(many,new Date(day2));
    for(const q of D.quotes(many))D.quoteDelete(many,q.id,new Date(day2));
    for(let i=0;i<150;i++)D.quoteAdd(many,'架空の言葉 '+(i+1),new Date(day2));
    await restore(many);await settings();assert.equal(await rows().count(),150);
    await remove(many.quotes.at(-1).id);assert.equal(await rows().count(),149);await close();await assertFixed(laterBounds);
    // Exercise a real XP threshold crossed solely by a saved quote change.
    const peak=D.empty();
    for(const when of ['2028-02-28T12:00:00+09:00',day1,day2])D.visit(peak,new Date(when));
    D.create(peak,'countdown','架空の予定',today);assert.equal(G.project(peak).totalXP,18);
    await restore(peak);await settings();await add('架空のレベルアップ');assert.equal(await total(),20);
    await close();await p.locator('.level-notice[data-level="2"]').waitFor();
    await p.locator('.level-dismiss').click();assert.equal(await total(),20);
    // Independent serving location: JSON migration covers app subfolder and the
    // entire workflow uses only bundled assets (also accepts an extracted ZIP).
    server=http.createServer((req,res)=>void serve(req,res));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const url='http://127.0.0.1:'+server.address().port+prefix+'index.html';
    await p.close();p=await page(url,day2);await restore(recovered);
    assert.equal(await total(),16);assert.deepEqual((await backup()).quotes,recovered.quotes);
    await settings();const id=await rows().first().getAttribute('data-quote-id');await remove(id);await close();
    assert.equal(await total(),18);assert.deepEqual(external,[]);assert.deepEqual(failed,[]);assert.deepEqual(errors,[]);
    console.log('PASS #21 defaults/zero/one/150/120 codepoints/duplicates/literal text/confirmation/rollover/restart/JSON/failure/XP cap/level-up/1920×1080/file+HTTP');
  }finally{if(ctx)await ctx.close();if(server)await new Promise(resolve=>server.close(resolve));await fs.rm(profile,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
