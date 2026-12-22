"""Offline UI acceptance. Optional: SCREENSHOT=docs/qa/routines.png CHROMIUM_PATH=... python3 tests/routines-browser.py"""
from pathlib import Path
from datetime import datetime
import json, os
from playwright.sync_api import sync_playwright
ROOT=Path("index.html").resolve().as_uri()
with sync_playwright() as w:
    b=w.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None, args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=b.new_context(viewport={"width":1920,"height":1080},timezone_id="Asia/Tokyo",locale="ja-JP",offline=True)
    p=ctx.new_page(); p.set_default_timeout(5000)
    errors=[]; net=[]
    p.on("pageerror",lambda e:errors.append(str(e)))
    p.on("request",lambda r:net.append(r.url) if r.url.startswith(("http://","https://")) else None)
    # 2026-12-22 is a Tuesday.
    p.clock.install(time=datetime.fromisoformat("2026-12-22T08:28:00+09:00"))
    p.clock.pause_at(datetime.fromisoformat("2026-12-22T08:29:00+09:00"))
    p.goto(ROOT)
    def stable():
        p.wait_for_function("!document.querySelector('main').inert && document.querySelector('#storage').textContent==='保存・復元'",polling=50)
    def click(label): p.get_by_role("button",name=label,exact=True).click()
    def close(): p.locator("dialog form[method=dialog] button").click()
    def get(title):return p.get_by_label(title,exact=True)
    def make(label,cycle,when=None):
        p.locator("#new-routine").click();get("ルーチン名").fill(label);get("周期").select_option(cycle)
        assert get("出現時刻").is_visible()==(cycle=="daily")
        if cycle=="daily" and when:get("出現時刻").fill(when)
        if cycle=="weekly":
            click("追加");assert p.locator("dialog").is_visible()
            get("火").check();get("金").check()
        if cycle in ["annual","semiannual","quarterly"]:get("起点月・指定月").select_option("12")
        if cycle in ["annual","semiannual","quarterly","monthly"]:get("指定日").select_option("22")
        click("追加");stable();assert not p.locator("dialog").is_visible()
    def names():return p.locator("#routines .name").all_text_contents()
    def geometry():return p.locator("main .panel").evaluate_all("(es)=>es.map(e=>[e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight])")
    def backup():
        p.locator("#storage").click()
        with p.expect_download() as info: click("JSONを書き出す")
        data=json.loads(Path(info.value.path()).read_text());close();return data
    def restore(data):
        p.locator("#storage").click();p.get_by_label("復元するJSON").set_input_files({"name":"synthetic.json","mimeType":"application/json","buffer":json.dumps(data).encode()})
        click("全件を置き換える");p.get_by_text("復元しました。",exact=True).wait_for();close();stable()
    stable();original=geometry()
    for label,cycle in [("机を整える","daily"),("図書リストを確認","weekly"),("月末資料の準備","monthly"),("季節の展示を考える","quarterly"),("備品を点検","semiannual"),("年間カレンダーを作る","annual")]: make(label,cycle)
    assert names()==["年間カレンダーを作る","備品を点検","季節の展示を考える","月末資料の準備","図書リストを確認","机を整える"]
    colors=p.locator("#routines .entry").evaluate_all("(es)=>es.map(e=>getComputedStyle(e).backgroundColor)")
    assert len(set(colors))==5
    make("朝のチェック","daily","08:30");p.locator("#waiting").click()
    assert "08:30" in p.locator("#routine-waiting").inner_text() and geometry()==original
    p.clock.fast_forward(60000)
    assert "朝のチェック" in names()
    grip=p.locator("#routines .task-grip").first;grip.press("ArrowDown")
    order=names(); assert order[0]=="備品を点検"
    stable();p.reload();stable();assert names()==order
    # Actual native pointer drag between different frequencies.
    source=p.locator("#routines .task-grip").nth(1);target=p.locator("#routines .entry").nth(3)
    source.drag_to(target,target_position={"x":50,"y":3});assert names()!=order
    p.locator("#routines .entry").filter(has_text="朝のチェック").locator("input").click();stable();p.reload();stable()
    assert "朝のチェック" not in names() and p.locator("output").inner_text()=="1"
    p.locator("#waiting").click();assert "完了済み" in p.locator("#routine-waiting").inner_text()
    p.locator("#history").click();click("取消");assert "朝のチェック" in names() and p.locator("output").inner_text()=="0"
    p.locator("#routines .name").filter(has_text="朝のチェック").click();click("今回はしない")
    assert "今回はしない" in p.locator("#routine-waiting").inner_text()
    p.locator("#routine-waiting .routine-wait-row").filter(has_text="朝のチェック").get_by_text("今すぐ復活").click()
    assert "朝のチェック" in names() and p.locator("output").inner_text()=="0"
    p.locator("#routines .name").filter(has_text="朝のチェック").click();get("ルーチン名").fill("朝のチェック（変更）");click("保存")
    p.locator("#routines .name").filter(has_text="朝のチェック（変更）").click();click("削除…");click("キャンセル")
    assert get("ルーチン名").input_value()=="朝のチェック（変更）";close()
    p.locator("#routines .entry").filter(has_text="朝のチェック（変更）").locator("input").click();stable()
    data=backup();restore(data); assert "朝のチェック（変更）" not in names() and p.locator("output").inner_text()=="1"
    # Store 100 extra waiting items through the same validated JSON restore pathway.
    bulk=p.evaluate("""data=>{for(let i=0;i<100;i++) PaletteRoutines.add(data,'架空の待機 '+i,{...PaletteCalendar.defaults(),time:'23:59'});
      return data;}""",data);restore(bulk)
    assert p.locator("#routine-waiting .routine-wait-row").count()==101 and geometry()==original
    assert p.locator("#routine-waiting").evaluate("e=>e.scrollHeight>e.clientHeight")
    restore(data)
    if dest:=os.getenv("SCREENSHOT"):
        Path(dest).parent.mkdir(parents=True,exist_ok=True);p.screenshot(path=dest)
    p.clock.fast_forward(24*60*60*1000)
    p.evaluate("window.dispatchEvent(new Event('pageshow'))")
    assert names()[0]=="年間カレンダーを作る"
    # Capacity failure leaves memory editable and safe JSON export, previous on-disk doc untouched.
    stable();before=backup()
    p.evaluate("PaletteStore.write=async()=>{throw new DOMException('full','QuotaExceededError')};void 0")
    p.locator("#new-routine").click();get("ルーチン名").fill("未保存の架空ルーチン");click("追加")
    p.get_by_text("未保存・対処",exact=True).wait_for();assert "未保存の架空ルーチン" in names()
    assert len(backup()["items"])==len(before["items"])+1
    p.reload();stable();assert "未保存の架空ルーチン" not in names()
    # Out-of-range flag in the real editor; undo/skip are not treated as predictions.
    p.clock.set_system_time(datetime.fromisoformat("2029-01-01T10:00+09:00"))
    p.locator("#new-routine").click();get("休日の場合").select_option("before")
    assert "祝日調整未確定" in p.locator(".routine-editor .preview").inner_text();close()
    p.locator("#guide").click();assert "1067件" in p.locator("#contents").inner_text();close()
    # A user can do a future annual early, then change to daily without hiding months of work.
    item="架空：周期を変更"
    p.locator("#new-routine").click();get("ルーチン名").fill(item);get("周期").select_option("annual")
    get("起点月・指定月").select_option("4");get("指定日").select_option("1");click("追加");stable()
    if p.locator("#waiting").get_attribute("aria-expanded")!="true":p.locator("#waiting").click()
    waiting=p.locator("#routine-waiting .routine-wait-row").filter(has_text=item)
    waiting.get_by_text("今すぐ復活").click();p.get_by_label(item+"を完了").click();stable()
    waiting.get_by_role("button",name=item,exact=True).click();get("周期").select_option("daily")
    assert "2029-01-01" in p.locator(".routine-editor .preview").inner_text()
    click("保存");stable();p.reload();stable();assert item in names()
    assert not net and not errors,(net,errors)
    print("PASS",b.version,"offline UI: six cycles/five colors, exact release, DnD/keyboard, restore/skip/undo, waiting 101, quota failure, range warning, zero network requests")
    ctx.close();b.close()
