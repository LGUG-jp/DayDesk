'use strict';
// #92 long-running storage boundary probe. Run in repo root; synthetic only.
// node tests/browser/capacity-92-probe.cjs [--boundary]
// Optionally set CHROMIUM_PATH to a local browser binary. --boundary includes
// the expensive 32 MiB and 50 MiB boundary cases. --legacy-baseline is for
// reproducing the old 20 MiB implementation in a separate checkout only.
process.env.TZ='Asia/Tokyo';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {performance}=require('node:perf_hooks'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const D=require('../../js/data.js'),A=require('../../js/activity-model.js'),G=require('../../js/growth-model.js');
const now=new Date('2026-12-26T13:00:00+09:00');
const measurement='測定用', historic='架空の資料確認', max=36500;
const root=pathToFileURL(path.resolve('index.html')).href;
function fixture(count,celebrate=true) {
  const d=D.empty();
  d.settings.animations=false; // remove presentation delays, not reward logic
  d.settings.showGrowthHints=false;
  let serial=0;
  const id=()=> (++serial).toString(16).padStart(32,'0');
  function addEvent(op,at,t=null,ordinal=null) {
    const e={id:id(),target:t?.id??null,op,at:at.toISOString(),day:D.day(at),name:t?.name??null,occurrence:null,undoOf:null};
    if(op==='complete'){
      e.localTime='12:00';e.weight=t.weight;
      if(celebrate)e.celebration={draw:'normal',milestone:[3,5,10].includes(ordinal)?ordinal:null};
    }
    d.events.push(e);
  }
  function task(name,at,ordinal){
    const t={id:id(),kind:'task',name,created:at.toISOString(),updated:at.toISOString(),order:d.items.length,priority:1,progress:0,weight:null,due:null};
    d.items.push(t);addEvent('register',at,t);
    if(ordinal!==null)addEvent('complete',at,t,ordinal);
  }
  for(let i=0;i<count;){
    const at=new Date(2026,11,26-Math.max(1825,Math.ceil(count/20))+Math.floor(i/20),12);
    addEvent('visit',at);
    const n=Math.min(20,count-i);
    for(let j=1;j<=n;j++,i++)task(historic,at,j);
  }
  task(measurement,now,null);
  return d;
}
const rawBytes=d=>Buffer.byteLength(JSON.stringify(d));
function summary(d) {
  const a=A.summarize(d),g=G.project(d);
  return {bytes:rawBytes(d),tasks:a.tasks,visits:a.visits,xp:g.totalXP,highest:g.highestLevel,days:Object.keys(g.dailyXP).length,badges:Object.keys(d.badgeAwards||{}).length,rare:d.events.filter(e=>e.celebration?.draw==='gold'||e.celebration?.draw==='legend').length,last:d.events.at(-1).op};
}
function firstAbove(limit,celebrate=true,maximum=max){
  let lo=0,hi=maximum;
  if(rawBytes(fixture(hi,celebrate))<=limit)return null;
  while(lo<hi){
    const mid=Math.floor((lo+hi)/2);
    if(rawBytes(fixture(mid,celebrate))>limit)hi=mid;else lo=mid+1;
  }
  return lo;
}
async function main(){
  const legacy=fixture(max,false), full=fixture(max);
  const projected=summary(full);console.log('fixture full:',JSON.stringify(projected),'legacy bytes:',rawBytes(legacy),'pretty full:',Buffer.byteLength(JSON.stringify(full,null,2)));
  const boundary=process.argv.includes('--boundary')||process.env.CHECK92_BOUNDARY==='1';
  const first=firstAbove(D.maxSaveBytes,true,boundary?50000:max),hard=firstAbove(D.maxBytes,true,boundary?50000:max);
  console.log('limits',D.maxSaveBytes,D.maxBytes,D.maxImportBytes,'first normal overflow',first,first===null?null:rawBytes(fixture(first)),'first hard overflow',hard,hard===null?null:rawBytes(fixture(hard)));
  assert.equal(projected.tasks,36500);assert.equal(projected.visits,1825);
  const accept=!process.argv.includes('--legacy-baseline')&&process.env.CHECK92_EXPECT_ACCEPT!=='0';
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'tp92-qa-'));
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
  const errors=[];
  async function open(){
    const c=await browser.newContext({offline:true,timezoneId:'Asia/Tokyo',locale:'ja-JP',acceptDownloads:true,reducedMotion:'reduce'});
    const p=await c.newPage();p.setDefaultTimeout(60000);
    p.on('pageerror',e=>errors.push(e.message));await p.clock.setFixedTime(now);
    await p.addInitScript(()=>{ Math.random=()=>0.5; });
    await p.goto(root);await p.waitForFunction(()=>!document.querySelector('main').inert);
    const start=p.locator('#welcome-start');if(await start.isVisible())await start.click();
    return {c,p};
  }
  const stable=p=>p.waitForFunction(()=>document.querySelector('#storage').textContent==='セーブ・ロード');
  const close=p=>p.locator('dialog form[method=dialog] button').click();
  async function load(p,d,file='fixture.json'){
    const f=path.join(tmp,file);await fs.writeFile(f,JSON.stringify(d));
    await p.locator('#storage').click();const begin=performance.now();
    await p.locator('dialog input[type=file]').setInputFiles(f);
    await p.waitForFunction(()=>Array.from(document.querySelectorAll('dialog [role=status]')).some(e=>/復元しませんでした|現在の全データ/.test(e.textContent)));
    console.log('selection ms',Math.round(performance.now()-begin));
    return p.getByRole('button',{name:'全件を置き換える',exact:true});
  }
  async function restore(p,button){
    const t=performance.now();await button.click();await p.getByText('復元しました。',{exact:true}).waitFor();await close(p);await stable(p);
    console.log('restore ms',Math.round(performance.now()-t));
  }
  async function saved(p){
    return p.evaluate(async()=>{const db=await PaletteStore.open();try{const row=await PaletteStore.read(db),d=PaletteData.parse(row.json),a=PaletteActivity.summarize(d),g=PaletteGrowth.project(d);const historyDigest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({items:d.items,events:d.events})))),v=>v.toString(16).padStart(2,'0')).join('');return {revision:row.revision,bytes:PaletteData.byteLength(row.json),tasks:a.tasks,visits:a.visits,xp:g.totalXP,highest:g.highestLevel,badges:d.badgeAwards,last:d.events.at(-1).op,lastEvent:d.events.at(-1),events:d.events.length,historyDigest};}finally{db.close();}});
  }
  async function complete(p){
    const start=performance.now();await p.locator('#tasks .entry input[type=checkbox]').first().click();
    await p.waitForFunction(()=>document.querySelector('#storage').textContent==='セーブ・ロード'||document.querySelector('#storage').textContent==='未保存・対処');
    console.log('complete ms',Math.round(performance.now()-start),'status',await p.locator('#storage').innerText());
  }
  try {
    const {c,p}=await open();
    const initial=await saved(p);
    const fullButton=await load(p,full,'full.json');
    if(!accept){
      assert.equal(await fullButton.isDisabled(),true);await p.getByText(/復元しませんでした。保存データの上限を超えています。/).waitFor();
      assert.deepEqual(await saved(p),initial);console.log('full reject: old document unchanged');
      await close(p);
      assert.notEqual(first,null);
      const near=fixture(first);assert.ok(rawBytes(near)<D.maxBytes-4096);
      await restore(p,await load(p,near,'near.json'));await p.reload();await stable(p);
      const before=await saved(p);assert.equal(before.tasks,first);assert.ok(before.bytes>D.maxSaveBytes);
      await p.locator('#storage').click();await p.getByText(/容量上限が近づいています/).waitFor();await close(p);
      await complete(p);assert.equal(await p.locator('#storage').innerText(),'未保存・対処');assert.equal(await p.locator('output').innerText(),'1');
      assert.deepEqual(await saved(p),before);console.log('near-limit before/after persisted:',JSON.stringify({...before,badges:Object.keys(before.badges||{}).length}));
    }else{
      await restore(p,fullButton);await p.reload();await stable(p);
      const before=await saved(p);assert.equal(before.tasks,max);assert.equal(before.visits,1826);assert.ok(before.bytes<D.maxSaveBytes);
      await complete(p);await stable(p);
      const after=await saved(p);assert.equal(after.tasks,max+1);assert.equal(after.xp,before.xp+10);assert.equal(after.lastEvent.celebration.draw,'normal');
      await p.reload();await stable(p);assert.deepEqual(await saved(p),after);
      await p.locator('#storage').click();
      const [dl]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:'セーブデータ(JSON)を保存',exact:true}).click()]);
      await stable(p);await close(p);
      const backup=JSON.parse(await fs.readFile(await dl.path(),'utf8'));
      // Backup action may itself introduce a permanent badge, so compare the
      // actual backed-up committed state, not the pre-export badge map.
      const persisted=await saved(p);assert.equal(summary(backup).xp,persisted.xp);assert.deepEqual(backup.badgeAwards,persisted.badges);
      const fresh=await open();await restore(fresh.p,await load(fresh.p,backup,'backup.json'));
      const migrated=await saved(fresh.p);
      for(const key of ['tasks','visits','xp','highest','badges','lastEvent','events','historyDigest'])assert.deepEqual(migrated[key],persisted[key],key);
      await fresh.p.reload();await stable(fresh.p);assert.deepEqual(await saved(fresh.p),migrated);
      console.log('5-year roundtrip accepted',JSON.stringify({...migrated,badges:Object.keys(migrated.badges||{}).length}));
      await fresh.c.close();
      if(boundary){
        const hardBefore=await saved(p);
        const rejected=await load(p,fixture(hard),'hard.json');
        assert.equal(await rejected.isDisabled(),true);
        await p.getByText(/復元しませんでした。保存データの上限を超えています。/).waitFor();
        assert.deepEqual(await saved(p),hardBefore);await close(p);
        const oversized=path.join(tmp,'oversize.json');
        await fs.writeFile(oversized,' '.repeat(D.maxImportBytes+1));
        await p.locator('#storage').click();
        await p.locator('dialog input[type=file]').setInputFiles(oversized);
        await p.getByText(/復元しませんでした。ファイルサイズが大きすぎます。/).waitFor();
        assert.deepEqual(await saved(p),hardBefore);await close(p);
        console.log('hard limit and raw >50MiB reject, old 5-year data retained');
        const near=fixture(first);
        await restore(p,await load(p,near,'near.json'));await p.reload();await stable(p);
        const bounded=await saved(p);assert.equal(bounded.tasks,first);assert.ok(bounded.bytes>D.maxSaveBytes);
        await p.locator('#storage').click();await p.getByText(/容量上限が近づいています/).waitFor();await close(p);
        await complete(p);assert.equal(await p.locator('#storage').innerText(),'未保存・対処');assert.equal(await p.locator('output').innerText(),'1');
        assert.deepEqual(await saved(p),bounded);console.log('32MiB near-limit existing storage retained',bounded.bytes,bounded.tasks);
      }
    }
    await c.close();assert.deepEqual(errors,[]);console.log('PASS');
  } finally {await browser.close();await fs.rm(tmp,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
