"""Optional browser QA. Run in repo root, CHROMIUM_PATH can select a local executable."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json, os
from playwright.sync_api import sync_playwright

def run(ctx):
    p=ctx.new_page()
    p.set_default_timeout(6000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    url=Path('index.html').resolve().as_uri()
    p.goto(url)
    p.wait_for_function("!document.querySelector('main').inert")
    def saved():
        p.wait_for_function("document.querySelector('#storage').textContent==='保存・復元'")
    def close(): p.locator('dialog form[method=dialog] button').click()
    def add(s):
        p.locator('#add input').fill(s);p.locator('#add input').press('Enter')
    def counts(): return p.locator('#tasks .entry').count()
    def geometry(): return p.locator('main .panel').evaluate_all("(es)=>es.map(e=>[e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight])")
    p.set_viewport_size({'width':1536,'height':720})
    start=geometry()
    assert counts()==0
    # Accepting a composition must not add, but a subsequent deliberate Enter should.
    p.locator('#add input').fill('会議 <付箋>')
    p.locator('#add input').evaluate("""el=>{
      el.dispatchEvent(new CompositionEvent('compositionstart'));
      el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true}));
      el.form.requestSubmit(); el.dispatchEvent(new CompositionEvent('compositionend'));
    }""")
    assert counts()==0
    p.wait_for_timeout(50);p.locator('#add input').press('Enter');assert counts()==1
    row=p.locator('#tasks .entry').first
    row.locator('.name').click()
    p.get_by_label('締め切り（任意）').fill('2028-02-29');p.get_by_role('button',name='保存',exact=True).click()
    row.locator('.task-progress').click();p.get_by_role('button',name='回答待ち',exact=True).click()
    row.locator('.task-weight').click();p.get_by_role('button',name='ヘビー',exact=False).first.click()
    weight=row.locator('.weight-icon img').get_attribute('src')
    p.locator('#guide').click();p.get_by_label('重さのテーマ').select_option(index=1);close()
    assert row.locator('.weight-icon img').get_attribute('src')!=weight
    row.locator('.name').click();p.get_by_role('button',name='今日はしない').click();assert counts()==0
    p.locator('#hidden-list').click();p.get_by_role('button',name='今日に戻す').click();close()
    assert counts()==1 and '回答待ち' in row.locator('.task-progress').get_attribute('title')
    row.locator('input').click();assert counts()==0 and p.locator('output').inner_text()=='1'
    p.locator('#history').click();p.get_by_role('button',name='取消').click();assert counts()==1
    row.locator('.name').click();p.get_by_role('button',name='削除…').click()
    p.get_by_role('button',name='キャンセル').click();close();assert counts()==1
    for i in range(9): add('予定'+str(i))
    assert counts()==10 and geometry()==start
    for dims in [(1536,720),(1920,900)]:
        p.set_viewport_size(dict(zip(['width','height'],dims)))
        assert p.eval_on_selector('#tasks','e=>e.clientHeight/e.firstChild.offsetHeight')>=9.5
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    p.set_viewport_size({'width':1536,'height':720})
    # Fill the remaining fixture through the normal form handler.
    p.locator('#add').evaluate("""f=>{for(let i=10;i<105;i++){
      f.querySelector('input').value=i===10?'長文'.repeat(120):'同名'; f.requestSubmit();
    }}""")
    assert counts()==105 and geometry()==start
    last=p.locator('#tasks .entry').last.get_attribute('data-item-id')
    first=row.get_attribute('data-item-id')
    row.locator('.task-grip').focus();p.keyboard.press('ArrowDown')
    assert p.locator('#tasks .entry').nth(1).get_attribute('data-item-id')==first
    p.keyboard.press('ArrowUp')
    # Drag from the viewport start into the lower edge until it scrolls to the end.
    h=row.locator('.task-grip').bounding_box();area=p.locator('#tasks').bounding_box()
    x=h['x']+8;y=h['y']+10
    p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+8,y+6,steps=5)
    p.mouse.move(x+60,area['y']+area['height']-2,steps=12)
    p.wait_for_function("document.querySelector('#tasks').scrollTop>30")
    p.wait_for_function("(()=>{const e=document.querySelector('#tasks');return e.scrollHeight-e.clientHeight-e.scrollTop<3})()",timeout=18000)
    p.mouse.move(x+61,area['y']+area['height']-1);p.mouse.up()
    saved();p.reload();p.wait_for_function("document.querySelectorAll('#tasks .entry').length===105")
    assert p.locator('#tasks .entry').last.get_attribute('data-item-id')==first
    assert p.locator('#tasks .entry').nth(103).get_attribute('data-item-id')==last
    assert geometry()==start
    p.locator('#storage').click()
    with p.expect_download() as dl: p.get_by_role('button',name='JSONを書き出す').click()
    content=Path(dl.value.path()).read_bytes()
    props=json.loads(content)
    t=next(v for v in props['items'] if v['id']==first)
    assert (t['priority'],t['progress'],t['weight'],t['due'])==(1,3,2,'2028-02-29')
    p.get_by_label('復元するJSON').set_input_files(dict(name='test.json',mimeType='application/json',buffer=content))
    p.get_by_role('button',name='全件を置き換える').click();p.get_by_text('復元しました。',exact=True).wait_for();close()
    assert counts()==105 and p.locator('#tasks .entry').last.get_attribute('data-item-id')==first
    row.locator('.name').click();p.get_by_role('button',name='削除…').click()
    p.get_by_role('button',name='削除する').click();assert counts()==104
    assert p.locator('output').inner_text()=='0'
    # Synthetic local date at year boundary: survive a sleeping tab and a closed page.
    p.clock.set_fixed_time('2026-12-31T12:00:00')
    target=p.locator('#tasks .entry').last
    target.locator('.name').click()
    p.get_by_label('締め切り（任意）').fill('2026-12-31');p.get_by_role('button',name='保存',exact=True).click()
    assert target.locator('.badge').inner_text()=='本日まで！'
    target.locator('.name').click();p.get_by_role('button',name='今日はしない').click()
    saved();p.clock.set_fixed_time('2027-01-01T12:00:00')
    p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    assert counts()==104 and target.locator('.badge').inner_text()=='1日超過！'
    target.locator('.name').click();p.get_by_role('button',name='今日はしない').click()
    saved();p.clock.set_fixed_time('2027-01-02T12:00:00');p.reload()
    p.wait_for_function("document.querySelectorAll('#tasks .entry').length===104")
    assert target.locator('.badge').inner_text()=='2日超過！'
    # Failed write retains task edits and is never reported as saved.
    saved()
    p.evaluate("PaletteStore.write=async()=>{throw new DOMException('quota','QuotaExceededError')};void 0")
    add('未保存の入力');p.get_by_text('未保存・対処',exact=True).wait_for()
    assert p.locator('#tasks .name').last.inner_text()=='未保存の入力'
    assert not errors,errors
    print('PASS file: CRUD, IME events, status/weight, hide/restore, completion/undo, 105 rows, scrolling DnD, keyboard, JSON, 2 viewports')
with TemporaryDirectory() as profile,sync_playwright() as w:
    ctx=w.chromium.launch_persistent_context(profile,executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
    run(ctx);ctx.close()
