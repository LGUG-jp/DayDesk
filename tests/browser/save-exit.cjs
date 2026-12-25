// Synthetic profile only. Check navigation at the boundary before an IndexedDB write starts.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const url=pathToFileURL(path.resolve(__dirname,'../../index.html')).href;
async function main(){
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),'tp-save-exit-'));
  let ctx;
  const start=()=>chromium.launchPersistentContext(profile,{executablePath:process.env.CHROMIUM_PATH || undefined,args:['--no-sandbox','--disable-dev-shm-usage'],offline:true});
  const ready=p=>p.waitForFunction(()=>!document.querySelector('main').inert && document.querySelector('#storage').textContent==='セーブ・ロード');
  async function open(){const p=await ctx.newPage();await p.goto(url);await ready(p);if(await p.locator('#welcome-dialog').count()) await p.locator('#welcome-start').click();return p;}
  async function delayNextWrite(p){
    await p.evaluate(()=>{
      const write=PaletteStore.write;
      PaletteStore.write=async(...args)=>{
        PaletteStore.write=write;
        await new Promise(resolve=>{ window.releaseWrite=resolve; });
        return write(...args);
      };
    });
  }
  try{
    ctx=await start();let p=await open();
    await p.locator('.note textarea').fill('合成・前回の確定値');await ready(p);
    await delayNextWrite(p);
    await p.locator('.note textarea').fill('合成・保存中の値');
    await p.locator('#guide').click(); // real user activation and blur/flush
    await p.waitForFunction(()=>typeof window.releaseWrite==='function');
    assert.equal(await p.locator('#storage').textContent(),'保存中…');
    const request=p.waitForEvent('dialog');
    const attempted=p.reload({timeout:4000}).catch(()=>null);
    const d=await request;assert.equal(d.type(),'beforeunload');await d.dismiss();
    await attempted;
    assert.equal(await p.locator('.note textarea').inputValue(),'合成・保存中の値');
    await p.evaluate(()=>window.releaseWrite());await ready(p);
    await ctx.close();ctx=await start();p=await open();
    assert.equal(await p.locator('.note textarea').inputValue(),'合成・保存中の値');
    await delayNextWrite(p);
    await p.locator('.note textarea').fill('合成・確定前に終了');await p.locator('#guide').click();
    await p.waitForFunction(()=>typeof window.releaseWrite==='function');
    assert.equal(await p.locator('#storage').textContent(),'保存中…');
    await p.close({runBeforeUnload:false});await ctx.close();
    ctx=await start();p=await open();
    assert.equal(await p.locator('.note textarea').inputValue(),'合成・保存中の値');
    assert.equal(await p.locator('#storage').textContent(),'セーブ・ロード');
    // A confirmed restore has pending work even though the current document itself
    // has no dirty edits. Reload must ask before abandoning the replacement.
    const fixture=await p.evaluate(()=>({...PaletteData.empty(),note:'架空の復元結果'}));
    await p.locator('#storage').click();
    await p.getByLabel('ロードするデータ(JSON)を選択').setInputFiles({name:'restore.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
    await delayNextWrite(p);await p.getByText('全件を置き換える',{exact:true}).click();
    await p.waitForFunction(()=>typeof window.releaseWrite==='function');
    assert.equal(await p.locator('#storage').textContent(),'復元中…');
    const prompt=p.waitForEvent('dialog',{timeout:2500});
    const reload=p.reload({timeout:4000}).catch(()=>null);
    const warning=await prompt;assert.equal(warning.type(),'beforeunload');await warning.dismiss();await reload;
    await p.evaluate(()=>window.releaseWrite());await p.getByText('復元しました。',{exact:true}).waitFor();
    await ctx.close();ctx=await start();p=await open();
    assert.equal(await p.locator('.note textarea').inputValue(),'架空の復元結果');
    console.log('PASS restoring reload warning / native reload warning / cancel retains edited text / cold restart after commit / discard while write pending preserves previous complete version');
  }finally{await ctx?.close();await fs.rm(profile,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
