'use strict';
// Synthetic long-history benchmark. CHROMIUM_PATH=/tmp/chromium node tests/browser/performance-93-probe.cjs
process.env.TZ='Asia/Tokyo';
const assert=require('node:assert/strict'), fs=require('node:fs/promises'), os=require('node:os'), path=require('node:path');
const {performance}=require('node:perf_hooks'), {pathToFileURL}=require('node:url'), {chromium}=require('playwright');
const D=require('../../js/data.js'),G=require('../../js/growth-model.js'),A=require('../../js/activity-model.js');
const now=new Date('2026-12-26T13:00:00+09:00');
function fixture(days){
  const d=D.empty(),start=new Date(2026,11,26-days,12),routines=[];
  d.settings.animations=false;d.settings.showGrowthHints=false;
  let serial=0;
  const id=()=> (++serial).toString(16).padStart(32,'0');
  function e(op,at,t=null,occurrence=null) {
    d.events.push({id:id(),target:t?.id??null,op,at:at.toISOString(),day:D.day(at),name:t?.name??null,occurrence,undoOf:null});
  }
  function item(kind,name,at,fields){
    const t={id:id(),kind,name,created:at.toISOString(),updated:at.toISOString(),order:d.items.length,...fields};
    d.items.push(t);e('register',at,t);return t;
  }
  for(let i=0;i<days;i++){
    const at=new Date(2026,11,26-days+i,12);e('visit',at);
    for(let j=0;j<4;j++){
      const t=item('task','架空の資料確認',at,{priority:1,progress:0,weight:null,due:null});e('complete',at,t);
    }
    if(!i)for(let j=0;j<16;j++)routines.push(item('routine','架空の定例確認',start,{frequency:'daily',time:'00:00',weekdays:[],monthDay:1,month:1,next:null,starts:D.day(start),holidayMode:'none',weekend:true,holidays:true}));
    for(const t of routines){
      if(i)e('return',at,t);
      e('complete',at,t,D.day(at)+'T00:00:00.000Z');
      t.through=D.day(at);t.updated=at.toISOString();t.lastReason='完了済み';
    }
  }
  item('task','測定用',now,{priority:1,progress:0,weight:null,due:null});
  const raw=JSON.stringify(d);D.parse(raw);return raw;
}
const median=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)];
async function main(){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'tp93-'));
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
  try {
    for(const days of (process.env.PERF_DAYS ? process.env.PERF_DAYS.split(',').map(Number) : [30,1825])){
      const raw=fixture(days),file=path.join(dir,days+'.json');await fs.writeFile(file,raw);
      const ctx=await browser.newContext({offline:!process.env.PERF_URL,locale:'ja-JP',timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});
      const p=await ctx.newPage();p.setDefaultTimeout(60000);
      const errors=[];p.on('pageerror',e=>errors.push(e.message));
      await p.clock.setFixedTime(now);await p.addInitScript(()=>{Math.random=()=>.5;});
      await p.goto(process.env.PERF_URL||pathToFileURL(path.resolve('index.html')).href);
      const stable=()=>p.waitForFunction(()=>document.querySelector('#storage').textContent==='セーブ・ロード'&&!document.querySelector('main').inert);
      await stable();const welcome=p.locator('#welcome-start');if(await welcome.isVisible())await welcome.click();
      const saved=()=>p.evaluate(async()=>{const db=await PaletteStore.open();try{const r=await PaletteStore.read(db),d=PaletteData.parse(r.json),a=PaletteActivity.summarize(d);return {tasks:a.tasks,routines:a.routines,xp:PaletteGrowth.project(d).totalXP,events:d.events.length,last:d.events.at(-1).op};}finally{db.close();}});
      const runs=[];
      console.log('fixture',days,raw.length,Buffer.byteLength(raw));
      for(let i=0;i<3;i++){
        await p.locator('#storage').click();await p.locator('dialog input[type=file]').setInputFiles(file);
        await p.getByRole('button',{name:'全件を置き換える',exact:true}).click();
        await p.getByText('復元しました。',{exact:true}).waitFor();await p.locator('dialog form[method=dialog] button').click();await stable();
        await p.reload();await stable();
        const before=await saved();assert.equal(before.tasks,days*4);assert.equal(before.routines,days*16);
        await p.evaluate(()=>{
          const stats={};window.qaPerf={stats,long:[],start:0,blocking:null,longSupported:PerformanceObserver.supportedEntryTypes.includes('longtask')};
          const wrap=(obj,k,label)=>{const fn=obj[k];obj[k]=function(...a){const n=performance.now();try{return fn.apply(this,a);}finally{if(window.qaPerf.start){const t=(stats[label]||={n:0,ms:0});t.n++;t.ms+=performance.now()-n;}}}};
          for(const [obj,k,label] of [[PaletteData,'action','action'],[PaletteData,'replay','publicReplay'],[PaletteCompletion,'record','record'],[PaletteGrowth,'project','growth'],[PaletteBadges,'project','badges']])wrap(obj,k,label);
          if(window.qaPerf.longSupported)new PerformanceObserver(l=>{for(const e of l.getEntries())if(e.startTime+e.duration>=window.qaPerf.start&&window.qaPerf.start)window.qaPerf.long.push(e.duration);}).observe({type:'longtask',buffered:false});
          const input=document.querySelector('#tasks .entry input');input.addEventListener('click',()=>{window.qaPerf.start=performance.now();setTimeout(()=>{window.qaPerf.blocking=performance.now()-window.qaPerf.start;},0);},{once:true,capture:true});
        });
        const t=performance.now();await p.getByRole('checkbox',{name:'測定用を完了',exact:true}).click();await stable();
        const elapsed=performance.now()-t;
        await p.waitForTimeout(100);
        const metrics=await p.evaluate(()=>{const q=window.qaPerf;q.start=0;return q;});
        const after=await saved();assert.equal(after.tasks,before.tasks+1);assert.equal(after.routines,before.routines);assert.equal(after.xp,before.xp+10);
        assert.equal(after.last,'complete');assert.equal(await p.locator('output').innerText(),'1');
        runs.push({elapsed,metrics,before,after});console.log(JSON.stringify(runs.at(-1)));
      }
      console.log('MEDIAN',days,median(runs.map(x=>x.elapsed)),'long',runs.map(x=>x.metrics.long),'timer delay',runs.map(x=>x.metrics.blocking));
      assert.deepEqual(errors,[]);await ctx.close();
    }
  }finally{await browser.close();await fs.rm(dir,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
