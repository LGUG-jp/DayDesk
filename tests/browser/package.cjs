// Issue #36: test the ZIP, not the source tree. All fixture data is fictional.
// npm run package, then CHROMIUM_PATH=... node tests/browser/package.cjs
// Uses the OS's independent ZIP extractor: unzip (Unix) / Expand-Archive (Windows).
'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const http=require('node:http');
const {spawnSync}=require('node:child_process');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

const zip=path.resolve(process.argv[2]||'dist/TaskPalette.zip');
const prefix='/qa/municipal/taskpalette/';
const initial='2026-12-31T12:00:00+09:00', today='2027-01-04T12:00:00+09:00';
const duration={normal:2000,milestone3:4500,milestone5:6000,milestone10:8000,gold:12000,legend:15000};
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webp':'image/webp','.ico':'image/x-icon'};

function extract(dest) {
  const win=process.platform==='win32';
  const actual=win ? spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
    'Expand-Archive -LiteralPath $env:TP_QA_ZIP -DestinationPath $env:TP_QA_DEST -ErrorAction Stop'],
    {env:{...process.env,TP_QA_ZIP:zip,TP_QA_DEST:dest},encoding:'utf8'})
    :spawnSync('unzip',['-q',zip,'-d',dest],{encoding:'utf8'});
  if(actual.error) throw actual.error;
  assert.equal(actual.status,0,'Independent ZIP extraction failed: '+actual.stderr);
}
async function serve(root,req,res) {
  try {
    const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    assert(pathname.startsWith(prefix));
    const rel=pathname.slice(prefix.length)||'index.html';
    assert(/^(?:index\.html|(?:assets|css|js)\/[\w./-]+)$/.test(rel));
    assert(!rel.split('/').some(x=>!x||x==='.'||x==='..'));
    const body=await fs.readFile(path.join(root,rel));
    res.writeHead(200,{'Content-Type':types[path.extname(rel)]||'application/octet-stream','Content-Length':body.length});
    res.end(req.method==='HEAD'?undefined:body);
  } catch {res.writeHead(404).end();}
}
const ready=p=>p.waitForFunction(()=>!document.querySelector('main').inert&&document.querySelector('#storage').textContent==='セーブ・ロード',null,{polling:50});
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const close=p=>p.locator('dialog form[method=dialog] button').click();
const count=(p,n)=>p.waitForFunction(n=>document.querySelector('output').textContent===String(n),n,{polling:50});
const pose=(p,id)=>p.waitForFunction(id=>document.querySelector('.portrait').dataset.pose===id,id,{polling:50});
async function decode(p,selector){
  const images=await p.locator(selector).evaluateAll(async els=>{
    await Promise.all(els.map(e=>e.decode()));
    return els.map(e=>({src:e.getAttribute('src'),width:e.naturalWidth,height:e.naturalHeight}));
  });
  assert(images.length>0 && images.every(i=>i.width>0&&i.height>0),selector+' not decoded');
  return images;
}
async function assets(p){
  // A headless file: launch may not automatically fetch the icon in the tab
  // chrome. Explicitly decode the actual link target in the packaged document.
  const meta=await p.evaluate(async()=>{
    const urls=[document.querySelector('link[rel=icon]').href,...ICONS.weight.map(i=>i.src),ICONS.mascot.src];
    const imgs=await Promise.all(urls.map(async src=>{const img=new Image();img.src=src;await img.decode();return [src,img.naturalWidth,img.naturalHeight];}));
    return {imgs,weight:ICONS.weight.length,holiday:PaletteHolidays.calendar?.count};
  });
  assert.equal(meta.imgs.length,10);
  assert.equal(meta.weight,8);
  assert(meta.imgs.every(([,w,h])=>w>0&&h>0));
  assert.equal(meta.holiday,1067);
  await decode(p,'img.brand');
  // The ZIP is independent of the source tree. Exercise all 5 lazy growth
  // motions and fallback poses, plus the two reused completion-material IDs.
  const growth=await p.evaluate(async()=>{
    const assets=PaletteGrowthAssets, all=Object.values(assets.scenes);
    const urls=[assets.book,...all.flatMap(s=>[s.motion,s.still])];
    return Promise.all(urls.map(async src=>{
      const image=new Image(); image.src=src; await image.decode();
      return [src,image.naturalWidth,image.naturalHeight];
    }));
  });
  assert.equal(growth.length,15);
  assert.equal(new Set(growth.map(g=>g[0])).size,15);
  assert(growth.every(([,w,h])=>w>0&&h>0));
  assert(growth.filter(([src])=>src.includes('assets/growth/')&&!src.includes('-book.')).every(([,w,h])=>w===320&&h===320));
}
async function add(p,name){
  const input=p.getByLabel('タスク名',{exact:true});
  await input.fill(name);await input.press('Enter');await ready(p);
}
async function complete(p,name,draw=0.5){
  await p.evaluate(draw=>{window.qaDraw=draw;},draw);
  await p.getByRole('checkbox',{name:name+'を完了',exact:true}).click();await ready(p);
}
async function scene(p,id,held=id){
  const portrait=p.locator('.portrait');
  await p.waitForFunction(id=>document.querySelector('.portrait').dataset.scene===id,id,{polling:50,timeout:5000});
  const [motion]=await decode(p,'.portrait img');
  assert.match(motion.src,/^assets\/completion\/[^/]+\.webp(?:[?#].*)?$/);
  await p.waitForFunction(()=>!document.querySelector('.portrait').dataset.scene,null,{polling:50,timeout:duration[id]+5000});
  await pose(p,held);
  const [still]=await decode(p,'.portrait img');
  if(held==='normal') assert.match(still.src,/mascot-pencil\.png$/);
  else assert.match(still.src,/assets\/completion\/[^/]+-pose\.webp$/);
  assert.equal(await portrait.locator('img').count(),1);
}
async function backup(p) {
  await p.locator('#storage').click();
  const [dl]=await Promise.all([p.waitForEvent('download'),button(p,'セーブデータ(JSON)を保存').click()]);
  const data=JSON.parse(await fs.readFile(await dl.path(),'utf8'));
  await close(p);return data;
}
async function restore(p,data){
  await p.locator('#storage').click();
  await p.getByLabel('ロードするデータ(JSON)を選択').setInputFiles({name:'qa.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await button(p,'全件を置き換える').click();
  await p.getByText('復元しました。',{exact:true}).waitFor();await close(p);await ready(p);
}
async function scenario(p,kind){
  await ready(p);
  await p.locator('#welcome-dialog').waitFor({state:'visible'});
  const [waveMotion]=await decode(p,'#welcome-dialog .welcome-mascot img');
  assert.equal(waveMotion.src,'assets/welcome/piyochiku-wave.webp');
  await p.locator('#welcome-start').click();
  assert.equal(await p.locator('#welcome-dialog').count(),0);
  await count(p,0);await pose(p,'normal');await assets(p);
  const routine='架空の休日ルーチン';
  // 2027-01-01 is a holiday, followed by a weekend. Actual UI preview and
  // scheduled appearance on Monday verify the packaged holiday data is used.
  await p.locator('#new-routine').click();
  await p.getByLabel('ルーチン名',{exact:true}).fill(routine);
  await p.getByLabel('メモ（任意）',{exact:true}).fill('架空のルーチン手順\n2行目');
  await p.getByLabel('周期',{exact:true}).selectOption('annual');
  await p.getByLabel('指定月',{exact:true}).selectOption('1');
  await p.getByRole('radiogroup',{name:'指定日',exact:true}).getByRole('radio',{name:'1日',exact:true}).click();
  await p.getByLabel('休日の場合',{exact:true}).selectOption('after');
  await p.getByLabel('土日',{exact:true}).check();await p.getByLabel('祝日',{exact:true}).check();
  assert.match(await p.locator('.routine-editor .preview').innerText(),/2027-01-01.+2027-01-04/);
  await button(p,'このルーチンを追加').click();await ready(p);
  assert.equal(await p.getByRole('checkbox',{name:routine+'を完了',exact:true}).count(),0);
  await p.clock.setFixedTime(new Date(today));await p.evaluate(()=>window.dispatchEvent(new Event('pageshow')));await ready(p);
  assert.equal(await p.getByRole('checkbox',{name:routine+'を完了',exact:true}).count(),1);

  // Open the actual dynamic icon gallery, decode every entry (not merely the
  // initially visible ones), then select the last image and save a plan.
  await p.locator('#new-countdown').click();
  await p.getByLabel('予定名',{exact:true}).fill('架空の予定 '+kind);
  await p.getByLabel('日付',{exact:true}).fill('2027-01-10');
  await p.getByLabel('メモ（任意）',{exact:true}).fill('架空の予定用メモ');
  await p.locator('.plan-form summary').click();
  const gallery=p.locator('.plan-form .icon-choice');
  await gallery.first().waitFor();
  assert.equal(await gallery.count(),80);
  const icons=await decode(p,'.plan-form .icon-choice img');
  assert.equal(icons.length,80);assert.equal(new Set(icons.map(i=>i.src)).size,80);
  await gallery.last().click();await button(p.locator('dialog'),'予定を追加').click();await ready(p);
  const iconSrc=(await decode(p,'#plans img'))[0].src;
  assert.equal(iconSrc,icons.at(-1).src);

  await p.locator('.note textarea').fill('架空の付箋 '+kind+'\n2行目');
  await p.locator('#storage').click();await close(p);await ready(p);
  for(let i=1;i<=12;i++) await add(p,'架空のタスク '+i);
  const first=p.locator('#tasks .entry').filter({hasText:'架空のタスク 1'}).first();
  await first.locator('.name').click();
  await p.getByLabel('メモ（任意）',{exact:true}).fill('架空のタスク用メモ🐣');
  await button(p,'保存').click();await ready(p);
  await first.locator('.task-weight').click();
  await p.getByRole('button',{name:/^ライト/}).click();await ready(p);
  const before=(await decode(p,'#tasks .weight-icon img'))[0].src;
  await p.locator('#guide').click();await p.getByLabel('重さのテーマ').selectOption({index:1});await close(p);await ready(p);
  assert.notEqual((await decode(p,'#tasks .weight-icon img'))[0].src,before);
  await complete(p,'架空のタスク 1');await count(p,1);await scene(p,'normal');
  await complete(p,'架空のタスク 2');await complete(p,routine);await count(p,3);await scene(p,'milestone3');
  await complete(p,'架空のタスク 3');await complete(p,'架空のタスク 4');await count(p,5);await scene(p,'milestone5');
  for(let i=5;i<=9;i++) await complete(p,'架空のタスク '+i);
  await count(p,10);await scene(p,'milestone10');
  await complete(p,'架空のタスク 10',0.005);await count(p,11);await scene(p,'gold');
  await complete(p,'架空のタスク 11',0);await count(p,12);await scene(p,'legend');

  await p.reload();await ready(p);await count(p,12);await pose(p,'legend');
  assert.equal(await p.locator('#welcome-dialog').count(),0);
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.getByRole('button',{name:'使い方を見る',exact:true}).click();
  await p.locator('#welcome-dialog').waitFor({state:'visible'});
  const [waveStill]=await decode(p,'#welcome-dialog .welcome-mascot img');
  assert.equal(waveStill.src,'assets/welcome/piyochiku-wave-still.webp');
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('#welcome-dialog').count(),0);
  await p.emulateMedia({reducedMotion:'no-preference'});
  assert.equal(await p.locator('.portrait').getAttribute('data-scene'),null);
  await decode(p,'.portrait img');
  assert.equal(await p.locator('.note textarea').inputValue(),'架空の付箋 '+kind+'\n2行目');
  assert.equal(await p.getByRole('checkbox',{name:'架空のタスク 12を完了',exact:true}).count(),1);
  assert.equal((await decode(p,'#plans img'))[0].src,iconSrc);
  await p.locator('#history').click();assert.equal(await p.locator('.history-row').count(),12);await close(p);
  assert.equal(await p.evaluate(()=>readCommittedGrowth().totalXP),745); // two visits, capped registrations, saved task weights, routine, gold→legend
  await p.locator('#growth-open').click();
  assert.equal(await p.locator('.growth-stats dd').first().innerText(),'745 XP');
  await decode(p,'.growth-hero img');
  await p.getByText('経験値の獲得履歴',{exact:true}).click();
  assert.match(await p.locator('.growth-history').innerText(),/伝説ぴよちくの初出現/);
  await p.keyboard.press('Escape');
  const data=await backup(p);
  assert.equal(data.items.find(i=>i.name===routine).note,'架空のルーチン手順\n2行目');
  assert.equal(data.items.find(i=>i.name==='架空の予定 '+kind).note,'架空の予定用メモ');
  assert.equal(data.items.find(i=>i.name==='架空のタスク 1').note,'架空のタスク用メモ🐣');
  assert.ok(data.events.every(e=>!Object.hasOwn(e,'note')));
  console.log('PASS',kind,': 5 features, stored 12 completions, 80 event + 8 weight icons, holiday adjustment, favicon/logo, 6 motion assets and held pose/reload');
  return data;
}

async function main(){
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'TaskPalette-package-'));
  const extracted=path.join(temp,'独立展開');
  let browser,server;
  const errors=[], failed=[], external=[], badStatus=[];
  try{
    await fs.mkdir(extracted);
    extract(extracted);
    assert((await fs.stat(path.join(extracted,'index.html'))).isFile(),'index.html must be at ZIP root');
    server=http.createServer((req,res)=>serve(extracted,req,res));
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    const local='http://127.0.0.1:'+server.address().port+prefix;
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
    const launch=async(address,offline)=>{
      const ctx=await browser.newContext({viewport:{width:1920,height:900},locale:'ja-JP',timezoneId:'Asia/Tokyo',acceptDownloads:true,offline});
      await ctx.route(/^https?:\/\//,route=>route.request().url().startsWith(local)?route.continue():route.abort());
      const p=await ctx.newPage();p.setDefaultTimeout(8000);
      p.on('pageerror',e=>errors.push(String(e)));
      p.on('console',msg=>{if(msg.type()==='error'&&!/ERR_ABORTED/.test(msg.text()))errors.push(msg.text());});
      p.on('response',r=>{if(r.status()>=400)badStatus.push([r.status(),r.url()]);});
      p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(local))external.push(r.url());});
      p.on('requestfailed',r=>{const reason=r.failure()?.errorText;if(reason!=='net::ERR_ABORTED')failed.push([reason,r.url()]);});
      await p.clock.setFixedTime(new Date(initial));
      await p.addInitScript(()=>{window.qaDraw=0.5;Math.random=()=>window.qaDraw;});
      const earlyGrowth=[];
      const recordGrowth=req=>{
        const pathname=new URL(req.url()).pathname;
        if (pathname.includes('/assets/growth/') && !pathname.endsWith('/piyochiku-book.webp')) earlyGrowth.push(pathname);
      };
      p.on('request',recordGrowth);
      await p.goto(address);await ready(p);
      p.off('request',recordGrowth);
      assert.deepEqual(earlyGrowth,[],'Growth level animation and still assets must not preload at startup');
      return p;
    };
    const file=await launch(pathToFileURL(path.join(extracted,'index.html')).href,true);
    const web=await launch(local+'index.html',false);
    // Both browser runs read only the extracted directory; they never have
    // access to the original source checkout via the local HTTP fixture.
    const [fileData]=await Promise.all([scenario(file,'file:'),scenario(web,'HTTP subdirectory')]);
    // The browser contexts/origins are independent. Restore the file backup
    // in HTTP, verify the actual serialized document and persisted held pose.
    await restore(web,fileData);await count(web,12);await pose(web,'legend');
    assert.equal(await web.locator('.note textarea').inputValue(),'架空の付箋 file:\n2行目');
    assert.deepEqual(await backup(web),fileData);
    assert.deepEqual(await web.evaluate(()=>readCommittedGrowth()),await file.evaluate(()=>readCommittedGrowth()));
    await web.reload();await ready(web);await pose(web,'legend');await count(web,12);
    assert.deepEqual({errors,failed,external,badStatus},{errors:[],failed:[],external:[],badStatus:[]});
    console.log('PASS',browser.version(),'independent ZIP extraction, JSON file→HTTP restore/reload, zero external requests / 404 / failed resources / unhandled errors');
  }finally{
    await browser?.close();
    if(server?.listening) await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
    await fs.rm(temp,{recursive:true,force:true});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
