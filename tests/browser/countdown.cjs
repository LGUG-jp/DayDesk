// All names/dates in this QA are synthetic. SCREENSHOT optionally writes the full-HD dashboard.
'use strict';
const {launchClockedProfile,closeForRestart}=require('./helpers/clocked-profile.cjs');
const assert=require('node:assert/strict'), fs=require('node:fs/promises'), os=require('node:os');
const path=require('node:path'), {pathToFileURL}=require('node:url');
const url=pathToFileURL(path.resolve(__dirname,'../../index.html')).href;
const fixture=['星空観察会','春の演奏会','読書会','架空の旅行','花だより','模擬資格試験'];
const errors=[],requests=[];
const ready=p=>p.waitForFunction(()=>!document.querySelector('main').inert && document.querySelector('#storage').textContent==='セーブ・ロード');
const close=p=>p.locator('dialog form[method=dialog] button').click();
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const titles=p=>p.locator('#plans .plan-title').allTextContents();
const dims=p=>p.locator('main .panel').evaluateAll(es=>es.map(e=>[e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight]));
async function main(){
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),'palette-countdown-'));
  const start=()=>launchClockedProfile(profile,{
    executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage'],
    viewport:{width:1920,height:1080},timezoneId:'Asia/Tokyo',locale:'ja-JP',offline:true,
  });
  let ctx;
  async function page(maskedBoot=false) {
    const p=await ctx.newPage();
    p.setDefaultTimeout(6000);
    p.on('pageerror',e=>errors.push(String(e)));
    p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
    if(maskedBoot) await p.addInitScript((tokens)=>{
      window.exposures=[];
      const inspect=n=>{
        if(n.nodeType===1 && (n.matches('script,style') || n.closest('script,style'))) return;
        const str=n.nodeType===1?n.outerHTML:n.textContent;
        if(str && tokens.some(t=>str.includes(t))) window.exposures.push(str.slice(0,90));
      };
      new MutationObserver(records=>{for(const m of records){
        if(m.type==='childList') m.addedNodes.forEach(inspect);
        else inspect(m.target);
      }}).observe(document,{subtree:true,childList:true,attributes:true,characterData:true});
    },fixture);
    await p.clock.install({time:new Date('2028-02-28T23:58:00+09:00')});
    await p.clock.pauseAt(new Date('2028-02-28T23:59:00+09:00'));
    await p.goto(url);await ready(p);
    if(await p.locator('#welcome-dialog').count()) await p.locator('#welcome-start').click();
    return p;
  }
  try {
    ctx=await start();let p=await page();const geometry=await dims(p);
    assert.deepEqual(await titles(p),[]);
    for(let i=0;i<6;i++) {
      await p.locator('#new-countdown').click();
      const name=p.getByLabel('予定名',{exact:true});
      if(i===0) {
        // A pinned submit button stays reachable at the end of the gallery.
        // Both the invalid input and its explanation must also be visible.
        const pick=p.locator('.plan-form summary'), last=p.locator('.plan-form .icon-choice').last();
        const add=btn(p.locator('dialog'),'予定を追加');
        const unobscured=el=>{
          const dialog=el.closest('dialog'), rect=el.getBoundingClientRect();
          return rect.top>=dialog.querySelector('.line').getBoundingClientRect().bottom-1
            && rect.bottom<=dialog.getBoundingClientRect().bottom+1;
        };
        await pick.click();
        await last.scrollIntoViewIfNeeded();
        await add.click();
        assert.equal(await name.evaluate(el=>document.activeElement===el && !el.validity.valid),true);
        assert.ok(await name.evaluate(unobscured),'required name hidden behind header');
        await name.fill('　');
        await last.scrollIntoViewIfNeeded();
        await add.click();
        const error=p.locator('.plan-form [role=alert]');
        assert.match(await error.innerText(),/予定名/);
        assert.ok(await error.evaluate(unobscured),'name error below expanded gallery');
        assert.deepEqual(await titles(p),[]);
        await pick.click();
      }
      await name.fill(fixture[i]);
      await p.getByLabel('日付',{exact:true}).fill('2028-03-0'+(i+1));
      if(i===0) {
        await p.getByLabel('予定名',{exact:true}).evaluate(el=>{
          el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true}));
          el.form.requestSubmit();
        });
        assert.equal(await p.locator('dialog[open]').count(),1);
        await p.clock.fastForward(1);
      }
      await p.locator('.plan-form summary').click();
      await p.locator('.plan-form .icon-choice').first().waitFor();
      assert.equal(await p.locator('.plan-form .icon-choice').count(),80);
      const art=['星','音符','参考書','旅行','桜','試験'][i];
      if(i===5) {
        const search=p.getByLabel('イラストを検索');
        await search.fill('該当しない絵柄');
        await p.getByText('該当するイラストはありません。').waitFor();
        await search.fill(art);
        assert.equal(await p.locator('.icon-choice:visible').count(),1);
        await search.press('Enter');
        assert.ok(await p.getByLabel('予定名',{exact:true}).isVisible());
        await search.fill('');
        assert.equal(await p.locator('.icon-choice:visible').count(),80);
      }
      await btn(p,art).click();
      if(i===0) {
        assert.deepEqual(
          await p.locator('dialog .line button').allTextContents(),
          ['予定を追加','閉じる'],
        );
      }
      await btn(p.locator('dialog'),'予定を追加').click();await ready(p);
      assert.deepEqual(await titles(p),fixture.slice(0,Math.min(5,i+1)));
    }
    await p.locator('#all').click();
    await p.getByRole('button',{name:/模擬資格試験/}).click();
    await p.getByLabel('日付',{exact:true}).fill('2028-02-29');
    assert.deepEqual(
      await p.locator('dialog .line button').allTextContents(),
      ['保存','閉じる'],
    );
    await btn(p,'保存').click();
    assert.deepEqual(
      await p.locator('dialog .line button').allTextContents(),
      ['閉じる'],
    );
    await close(p);await ready(p);
    const order=[fixture[5],...fixture.slice(0,4)];
    assert.deepEqual(await titles(p),order);
    assert.equal(await p.locator('#plans .badge').first().innerText(),'あと1日');
    assert.deepEqual(await dims(p),geometry);
    assert.equal(await p.locator('#plans').evaluate(e=>e.scrollWidth<=e.clientWidth && e.scrollHeight<=e.clientHeight),true);
    if(process.env.SCREENSHOT) await p.screenshot({path:process.env.SCREENSHOT});
    await p.locator('#privacy').click(); await ready(p);
    assert.deepEqual(await dims(p),geometry);
    assert.equal(await p.locator('#plans img').count(),0);
    await p.locator('#all').click();
    assert.doesNotMatch(await p.locator('dialog').ariaSnapshot(),/資格試験|2028-|あと\d+日/);
    await close(p);await closeForRestart(ctx);
    ctx=await start();p=await page(true);
    assert.deepEqual(await p.evaluate(()=>window.exposures),[]);
    assert.equal(await p.locator('#plans img, #plans [title], #plans time').count(),0);
    assert.doesNotMatch(await p.locator('.events').ariaSnapshot(),/資格試験|2028-|あと\d+日/);
    await p.locator('#privacy').click();await ready(p);
    assert.deepEqual(await titles(p),order);
    assert.match(await p.locator('#plans img').first().getAttribute('src'),/event-exam/);
    await p.clock.fastForward(60000);
    assert.equal(await p.locator('#plans .badge').first().innerText(),'本日！');
    // Simulate resume without timer callbacks: an open management list must roll over too.
    await p.locator('#all').click();
    await p.clock.setSystemTime(new Date('2028-03-01T12:00:00+09:00'));
    await p.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
    assert.ok(!(await titles(p)).includes(fixture[5]));
    assert.match(await p.locator('.plan-group').last().innerText(),/過去の予定（1件）[\s\S]*模擬資格試験/);
    await p.getByRole('button',{name:/模擬資格試験/}).click();
    const memo= p.getByLabel('メモ（任意）',{exact:true});
    await memo.fill('架空の予定メモ\n下書き');
    // Escape used to dismiss the native confirmation, rather than discard
    // editor input. Preserve that keyboard behavior in the in-page view.
    await btn(p,'削除').click();await p.keyboard.press('Escape');
    assert.equal(await memo.inputValue(),'架空の予定メモ\n下書き');
    await btn(p,'削除').click();await btn(p,'キャンセル').click();
    assert.equal(await p.getByLabel('予定名',{exact:true}).inputValue(),fixture[5]);
    assert.equal(await memo.inputValue(),'架空の予定メモ\n下書き');
    await btn(p,'保存').click(); await p.getByRole('button',{name:/模擬資格試験/}).click();
    assert.equal(await memo.inputValue(),'架空の予定メモ\n下書き');
    await btn(p,'削除').click();await btn(p,'削除する').click();await close(p);await ready(p);
    await p.locator('#storage').click();
    const [dl]=await Promise.all([p.waitForEvent('download'),btn(p,'セーブデータ(JSON)を保存').click()]);
    const data=JSON.parse(await fs.readFile(await dl.path(),'utf8'));
    assert.equal(data.items.find(i=>i.name===fixture[5]).iconId,'event-exam');
    assert.ok(data.items.find(i=>i.name===fixture[5]).deletedAt);
    assert.equal('note' in data.items.find(i=>i.name===fixture[5]),false);
    data.items[0].iconId='future-material';data.settings.privateMode=true;
    await p.getByLabel('ロードするデータ(JSON)を選択').setInputFiles({name:'example.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await btn(p,'全件を置き換える').click();await p.getByText('復元しました。',{exact:true}).waitFor();await close(p);
    assert.deepEqual(await titles(p),[]);
    await p.locator('#privacy').click();await ready(p);
    assert.equal((await titles(p))[0],fixture[0]);
    assert.match(await p.locator('#plans img').first().getAttribute('src'),/event-star/);
    // If an IndexedDB write is rejected, hide immediately; a restart must not flash the old visible snapshot.
    await p.evaluate(()=>{PaletteStore.write=async()=>{throw Error('テスト用保存拒否');};});
    await p.locator('#privacy').click();await btn(p,'未保存・対処').waitFor();await closeForRestart(ctx);
    ctx=await start();p=await page(true);
    assert.deepEqual(await titles(p),[]);assert.deepEqual(await p.evaluate(()=>window.exposures),[]);
    await p.locator('#privacy').click();await ready(p);
    assert.ok((await titles(p)).includes(fixture[0]));
    // Explicitly unhiding after a failed hide must clear the pending mask marker.
    await p.evaluate(()=>{PaletteStore.write=async()=>{throw Error('テスト用保存拒否');};});
    await p.locator('#privacy').click();await btn(p,'未保存・対処').waitFor();
    await p.locator('#privacy').click();
    assert.ok((await titles(p)).includes(fixture[0]));
    await closeForRestart(ctx);
    ctx=await start();p=await page();
    assert.ok((await titles(p)).includes(fixture[0]));
    // A different tab can be the one being shared, including an open editor.
    const other=await page();
    await other.locator('#plans .name').first().click();
    assert.ok(await other.getByLabel('予定名',{exact:true}).inputValue());
    await other.getByLabel('メモ（任意）',{exact:true}).fill('機密ではない架空下書き');
    await p.locator('#privacy').click();await ready(p);
    await other.locator('#privacy[aria-pressed=true]').waitFor();
    assert.equal(await other.locator('dialog[open]').count(),0,'mask closes rather than revives an editor');
    assert.doesNotMatch(await other.locator('dialog').ariaSnapshot(),/架空下書き/);
    assert.deepEqual(await titles(other),[]);
    assert.doesNotMatch(await other.locator('dialog').ariaSnapshot(),/星空観察会|2028-|あと\d+日/);
    assert.equal(await other.locator('dialog .plan-form, #plans img, #plans time').count(),0);
    // Showing one tab must not unmask an already shared tab or revive its editor.
    await p.locator('#privacy').click();await ready(p);
    assert.deepEqual(await titles(other),[]);await other.close();
    // Hide a separately open delete confirmation, not just the live editor.
    await ready(p);
    const confirming=await page();
    await confirming.locator('#plans .name').first().click();
    await confirming.getByLabel('メモ（任意）',{exact:true}).fill('削除確認中の架空下書き');
    await confirming.getByLabel('予定名',{exact:true}).fill('削除確認前の未保存名');
    await btn(confirming,'削除').click();
    await btn(confirming,'削除する').waitFor();
    await p.locator('#privacy').click();await ready(p);
    await confirming.locator('#privacy[aria-pressed=true]').waitFor();
    assert.equal(await confirming.locator('dialog[open], dialog .plan-form, dialog .dialog-action').count(),0);
    assert.doesNotMatch(await confirming.locator('dialog').innerHTML(),/星空観察会|架空下書き|未保存名/);
    await p.locator('#privacy').click();await ready(p);
    assert.equal(await confirming.locator('dialog[open]').count(),0);
    assert.deepEqual(await titles(confirming),[]);await confirming.close();

    // A backup that requests privacy also hides an already-open list in a peer.
    const listTab=await page();await listTab.locator('#all').click();
    data.settings.privateMode=true;
    await p.locator('#storage').click();
    await p.getByLabel('ロードするデータ(JSON)を選択').setInputFiles({name:'masked-example.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await btn(p,'全件を置き換える').click();await p.getByText('復元しました。',{exact:true}).waitFor();await close(p);
    await listTab.getByText('予定は非表示です。表示するにはカードの目のボタンを押してください。').waitFor();
    assert.deepEqual(await titles(listTab),[]);await listTab.close();

    data.settings.privateMode=false;
    await p.locator('#storage').click();
    await p.getByLabel('ロードするデータ(JSON)を選択').setInputFiles({name:'visible-example.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await btn(p,'全件を置き換える').click();await p.getByText('復元しました。',{exact:true}).waitFor();await close(p);
    assert.deepEqual(await titles(p),[],'restoring a visible backup must not disclose plans during screen sharing');
    await closeForRestart(ctx);ctx=await start();p=await page(true);
    assert.deepEqual(await p.evaluate(()=>window.exposures),[]);assert.deepEqual(await titles(p),[]);
    await p.locator('#privacy').click();await ready(p);
    assert.ok((await titles(p)).includes(fixture[0]));
    // Hold the callback after IndexedDB actually commits a visible restore.
    // A peer's concurrent hide is observed even though its stale document cannot be saved.
    const racing=await page();
    await p.evaluate(()=>{
      const write=PaletteStore.write;
      PaletteStore.write=async (...args)=>{
        PaletteStore.write=write;
        const rev=await write(...args);
        await new Promise(resolve=>{window.releaseRestore=resolve;});
        return rev;
      };
    });
    await p.locator('#storage').click();
    await p.getByLabel('ロードするデータ(JSON)を選択').setInputFiles({name:'race-example.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await btn(p,'全件を置き換える').click();await p.waitForFunction(()=>typeof window.releaseRestore==='function');
    await racing.locator('#privacy').click();await btn(racing,'未保存・対処').waitFor();
    await p.locator('#privacy[aria-pressed=true]').waitFor();
    await p.evaluate(()=>window.releaseRestore());
    await p.getByText('復元しました。',{exact:true}).waitFor();await close(p);await ready(p);
    assert.deepEqual(await titles(p),[]);await closeForRestart(ctx);
    ctx=await start();p=await page(true);
    assert.deepEqual(await p.evaluate(()=>window.exposures),[]);assert.deepEqual(await titles(p),[]);
    assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
    console.log('PASS countdown: CRUD, full-HD layout, 80 icons, ordering, hidden cold start, DST-safe local days, JSON, failed mask save, cross-tab mask and masked restore');
  } finally { await ctx?.close();await fs.rm(profile,{recursive:true,force:true}); }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
