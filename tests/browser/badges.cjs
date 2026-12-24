'use strict';
// Synthetic data only. Supports testing an extracted delivery ZIP and HTTP subdirectory.
process.env.TZ='Asia/Tokyo';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const D=require('../../js/data.js'),B=require('../../js/badge-model.js'),C=require('../../js/badge-catalog.js');
const root=path.resolve(process.env.BADGE_ROOT||path.join(__dirname,'../..')),url=process.env.BADGE_URL||pathToFileURL(path.join(root,'index.html')).href;
const now=new Date('2028-09-20T13:00:00+09:00');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
  try{
    const ctx=await browser.newContext({offline:!process.env.BADGE_URL,locale:'ja-JP',timezoneId:'Asia/Tokyo',viewport:{width:1920,height:1080},deviceScaleFactor:1,reducedMotion:'reduce'});
    if(process.env.BADGE_URL){const origin=new URL(url).origin;await ctx.route(/^https?:\/\//,r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());}
    const errors=[],images=[];
    const p=await ctx.newPage();p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>{if(r.url().includes('/assets/badges/'))images.push(r.url());});
    const ready=pg=>pg.waitForFunction(()=>!document.querySelector('main').inert&&document.querySelector('#storage').textContent==='セーブ・ロード');
    const close=pg=>pg.keyboard.press('Escape');
    const open=pg=>pg.locator('#badges-open').click();
    const add=async(pg,name)=>{await pg.locator('#add input').fill(name);await pg.locator('#add input').press('Enter');await ready(pg);};
    const count=pg=>pg.locator('.badge-banner strong').innerText();
    const restore=async(pg,data)=>{
      await pg.locator('#storage').click();await pg.getByLabel('ロードするデータ(JSON)を選択').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
      await pg.getByRole('button',{name:'全件を置き換える',exact:true}).click();
      await pg.getByText('復元しました。',{exact:true}).waitFor();await close(pg);await ready(pg);
    };
    const exported=async(pg)=>{
      await pg.locator('#storage').click();const [dl]=await Promise.all([pg.waitForEvent('download'),pg.getByRole('button',{name:'セーブデータ(JSON)を保存',exact:true}).click()]);
      const obj=JSON.parse(await fs.readFile(await dl.path(),'utf8'));await close(pg);await ready(pg);return obj;
    };
    const shot=async(name)=>{if(process.env.BADGE_SHOTS){await fs.mkdir(process.env.BADGE_SHOTS,{recursive:true});await p.screenshot({path:path.join(process.env.BADGE_SHOTS,name+'.png')});}};
    await p.clock.setFixedTime(now);await p.goto(url);await ready(p);
    if(await p.locator('#welcome-start').isVisible())await p.locator('#welcome-start').click();
    const geom=()=>p.locator('main .panel').evaluateAll(es=>es.map(e=>[e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight]));
    const initialGeometry=await geom();assert.equal(images.length,0,'dashboard must not fetch badge illustrations');
    await open(p);
    const panel=p.locator('.badge-book');await panel.waitFor();
    assert.equal(await panel.locator('[data-badge]').count(),85);
    for(const rule of C.all.filter(r=>r.hidden)){
      assert.ok(!(await panel.innerText()).includes(rule.name));
      assert.equal(await panel.locator('[src="'+rule.src+'"],[data-badge="'+rule.id+'"]').count(),0);
    }
    assert.equal(await panel.getByLabel('分類').count(),1);
    await panel.getByLabel('獲得状態').selectOption('yes');assert.equal(await panel.locator('[data-badge]').count(),1);
    await panel.getByLabel('獲得状態').selectOption('');
    await panel.locator('[data-badge="001"]').focus();await p.keyboard.press('Enter');
    assert.match(await panel.locator('.badge-detail').innerText(),/たまごからこんにちは.*初起動/s);
    await panel.locator('#badge-back').click();assert.equal(await p.evaluate(()=>document.activeElement.dataset.badge),'001');
    await panel.locator('[data-badge="076"]').click();
    assert.match(await panel.locator('.badge-detail').innerText(),/現在の進捗：1 \/ 10/);
    await panel.locator('#badge-back').click();
    await close(p);await add(p,'架空のタスク 1');
    await p.locator('.badge-toast').filter({hasText:'未来の仕事人'}).waitFor({state:'visible'});
    assert.match(await p.locator('.badge-toast').innerText(),/称号を獲得：未来の仕事人/);
    await open(p);assert.equal(await panel.locator('[data-badge="002"].earned').count(),1);await close(p);
    await add(p,'架空のタスク 2');await add(p,'架空のタスク 3');
    await p.locator('#tasks .entry input[type=checkbox]').first().click();await ready(p);
    await open(p);assert.equal(await panel.locator('[data-badge="003"].earned').count(),1);await close(p);
    // Whitespace-only memo must not unlock badge 006.
    await p.locator('main textarea').fill('   ');await p.locator('main textarea').blur();await ready(p);
    await open(p);assert.equal(await panel.locator('[data-badge="006"].earned').count(),0);await close(p);
    // Perform actual edits and exports, twice each on the same day.
    await p.locator('main textarea').fill('架空の付箋メモ');await ready(p);
    await p.locator('main textarea').fill('架空の付箋メモ追記');await ready(p);
    const backup1=await exported(p),backup2=await exported(p);
    assert.equal(backup1.badgeAwards['006'],'2028-09-20');
    assert.equal(backup1.badgeAwards['008'],'2028-09-20');
    for(const backup of [backup1,backup2]){
      assert.equal(backup.badgeFacts.filter(f=>f.kind==='memo').length,1);
      assert.equal(backup.badgeFacts.filter(f=>f.kind==='backup').length,1);
    }
    // Migration from a quote-bearing legacy backup should observe the real header
    // but should NOT deliver a new-award notification after restore closes.
    const old=D.empty(), own=D.quoteAdd(old,'これはテスト用の一言です',now);
    for(const q of D.quotes(old))if(q.id!==own.id)D.quoteDelete(old,q.id,now);
    D.parse(JSON.stringify(old));
    await restore(p,old);
    await p.locator('#message').filter({hasText:own.text}).waitFor();
    await ready(p);await p.waitForTimeout(900);
    assert.equal(await p.locator('.badge-toast').count(),0,'legacy quote observation after restore must stay silent');
    await open(p);assert.equal(await panel.locator('[data-badge="081"].earned').count(),1);await close(p);
    const d=D.empty();
    for(let i=0;i<35;i++){
      const date=new Date(2028,7,1+i,10);
      D.visit(d,date);
      for(let j=0;j<3;j++){const t=D.create(d,'task','架空の仕事 '+i+'-'+j,date);t.weight=j;D.action(d,t.id,'complete',date);}
    }
    const first=B.project(d);d.badgeAwards=first.earned;
    await restore(p,d);assert.equal(await p.locator('.badge-toast').count(),0,'restore must stay silent');
    await open(p);assert.deepEqual(await geom(),initialGeometry);
    await panel.locator('img').first().evaluate(async img=>img.decode());await shot('index');
    await panel.locator('[data-badge="001"]').click();await shot('detail');
    await close(p);const out=await exported(p);
    assert.equal(out.badgeAwards['001'],first.earned['001']);
    await p.reload();await ready(p);await open(p);assert.match(await panel.locator('.badge-banner').innerText(),/\/ 100/);await close(p);
    // All official assets (including hidden awarded ones) can load offline, no broken or mismapped runtime files.
    d.badgeAwards=Object.fromEntries(C.all.map(r=>[r.id,'2028-08-01']));
    await restore(p,d);await open(p);assert.equal(await count(p),'100 / 100 種類');
    assert.equal(await panel.locator('[data-badge]').count(),100);
    const decode=await panel.locator('img').evaluateAll(async images=>Promise.all(images.map(async img=>{img.loading='eager';await img.decode();return img.naturalWidth>0&&img.naturalHeight>0;})));
    assert.equal(decode.length,100);assert.ok(decode.every(Boolean));
    await panel.getByLabel('分類').selectOption('隠し称号');assert.equal(await panel.locator('[data-badge]').count(),15);
    await panel.locator('#badge-history').click();assert.equal(await panel.locator('[data-badge]').count(),100);
    await close(p);
    // Peer sync should not enqueue a notification for a remote replacement.
    const peer=await ctx.newPage();peer.on('pageerror',e=>errors.push(String(e)));await peer.clock.setFixedTime(now);await peer.goto(url);await ready(peer);
    const empty=D.empty();await restore(p,empty);await peer.bringToFront();
    await peer.waitForFunction(()=>document.querySelector('#storage').textContent==='セーブ・ロード');await peer.waitForTimeout(800);
    await open(peer);assert.equal(await peer.locator('.badge-book [data-badge]').count(),85);assert.equal(await peer.locator('.badge-toast').count(),0);
    assert.deepEqual(errors,[]);
    console.log('Badges: offline UI, dashboard geometry, keyboard, hidden names/URLs, local awards, JSON/reload/peer restore, 100 WebP decodes and screenshots: PASS');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
