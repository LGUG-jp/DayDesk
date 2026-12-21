from playwright.sync_api import sync_playwright
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from tempfile import TemporaryDirectory
import threading, os, json, shutil, ssl, subprocess

# Optional QA only: install Python Playwright separately. Run from the repo root.
# CHROMIUM_PATH can point to a local Edge/Chrome/Chromium binary.
assert Path("js/personal.js").is_file()


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def translate_path(self, path):
        return super().translate_path(
            path.removeprefix("/TaskPalette")
            if path.startswith("/TaskPalette/")
            else path
        )


s = ThreadingHTTPServer(("127.0.0.1", 0), Quiet)
threading.Thread(target=s.serve_forever, daemon=True).start()
exe = os.environ.get("CHROMIUM_PATH") or None
root = Path("index.html").resolve().as_uri()
http = f"http://127.0.0.1:{s.server_port}/TaskPalette/index.html"
with TemporaryDirectory() as profile, sync_playwright() as w:

    def launch():
        return w.chromium.launch_persistent_context(
            profile,
            executable_path=exe,
            args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
            ignore_https_errors=True,
            accept_downloads=True,
        )

    ctx = launch()
    print("Browser:", ctx.browser.version if ctx.browser else exe)

    errors = []

    def page(url):
        p = ctx.new_page()
        p.set_default_timeout(6000)
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.goto(url)
        p.wait_for_function("!document.querySelector('main').inert")
        return p

    def stable(p):
        p.wait_for_function(
            "document.querySelector('#storage').textContent==='保存・復元'"
        )

    p = page(root)
    stable(p)
    p.locator("#add input").fill("架空の行")
    p.locator("#add input").press("Enter")
    p.locator("textarea").fill("二行\nメモ")
    stable(p)
    p.locator("#tasks input").click()
    stable(p)
    p.locator("#new-routine").click()
    p.get_by_role("textbox", name="ルーチン名").fill("朝")
    p.get_by_role("button", name="追加", exact=True).last.click()
    stable(p)
    p.locator("#guide").click()
    p.get_by_role("combobox", name="重さのテーマ").select_option(index=1)
    p.locator("dialog form[method=dialog] button").click()
    stable(p)
    p.locator("#storage").click()
    with p.expect_download() as dl:
        p.get_by_text("JSONを書き出す", exact=True).click()
    data = json.loads(Path(dl.value.path()).read_text())
    assert (
        data["note"] == "二行\nメモ"
        and len(data["items"]) == 2
        and data["settings"]["theme"] == "piyochiku"
    )
    p.close()
    ctx.close()
    ctx = launch()
    p = page(root)
    stable(p)
    assert (
        p.locator("output").inner_text() == "1"
        and p.locator("textarea").input_value() == "二行\nメモ"
    )
    p.locator("#history").click()
    p.get_by_role("button", name="取消").click()
    stable(p)
    assert p.locator("output").inner_text() == "0"
    with TemporaryDirectory() as moved:
        for folder in ["js", "css", "assets"]:
            shutil.copytree(folder, Path(moved, folder))
        shutil.copyfile("index.html", Path(moved, "index.html"))
        copy = page(Path(moved, "index.html").as_uri())
        stable(copy)
        assert copy.locator("textarea").input_value() == ""
        copy.close()
    h = page(http)
    stable(h)
    assert h.locator("textarea").input_value() == ""

    def load(h, obj):
        h.locator("#storage").click()
        h.locator("input[type=file]").set_input_files(
            {
                "name": "sample.json",
                "mimeType": "application/json",
                "buffer": json.dumps(obj).encode(),
            }
        )

    def close(h):
        h.locator("dialog form[method=dialog] button").click()

    data["items"].append(
        {
            "id": "event1",
            "kind": "countdown",
            "name": "<旅行>",
            "order": 0,
            "date": "2027-01-28",
            "created": data["events"][0]["at"],
            "updated": data["events"][0]["at"],
            "iconId": "event-onsen",
        }
    )
    data["events"].append(
        dict(
            data["events"][1],
            id="register1",
            target="event1",
            op="register",
            name="<旅行>",
        )
    )
    load(h, data)
    h.get_by_text("全件を置き換える", exact=True).click()
    h.get_by_text("復元しました。", exact=True).wait_for()
    close(h)
    assert (
        h.locator("#plans").inner_text().find("<旅行>") >= 0
        and h.locator("output").inner_text() == "1"
    )
    load(h, dict(data, version=999))
    h.get_by_text(
        "復元しませんでした。JSONの形式・版・参照を確認してください。", exact=True
    ).wait_for()
    close(h)
    assert h.locator("textarea").input_value() == "二行\nメモ"
    # HTTP -> file: round trip including order, history timestamps, memo, icon and theme.
    h.locator("#storage").click()
    with h.expect_download() as transfer:
        h.get_by_text("JSONを書き出す", exact=True).click()
    exported = json.loads(Path(transfer.value.path()).read_text())
    close(h)
    assert exported == data
    load(p, exported)
    close(p)
    assert p.locator("output").inner_text() == "0"  # cancel
    load(p, exported)
    p.get_by_text("全件を置き換える", exact=True).click()
    p.get_by_text("復元しました。", exact=True).wait_for()
    close(p)
    assert p.locator("output").inner_text() == "1"
    p.locator("#storage").click()
    with p.expect_download() as direct:
        p.get_by_text("JSONを書き出す", exact=True).click()
    assert json.loads(Path(direct.value.path()).read_text()) == exported
    close(p)
    # A write rejected by the adapter behaves like a quota failure, without filling a real disk.
    p.evaluate(
        "window.originalWrite=PaletteStore.write; PaletteStore.write=async()=>{throw new DOMException('full','QuotaExceededError')}; void 0"
    )
    p.locator("textarea").fill("容量エラー後の入力")
    p.get_by_text("未保存・対処", exact=True).wait_for()
    p.locator("#storage").click()
    with p.expect_download() as fallback:
        p.get_by_text("JSONを書き出す", exact=True).click()
    assert (
        json.loads(Path(fallback.value.path()).read_text())["note"]
        == "容量エラー後の入力"
    )
    p.evaluate("PaletteStore.write=window.originalWrite; void 0")
    p.get_by_text("保存を再試行", exact=True).click()
    stable(p)
    close(p)
    p.reload()
    stable(p)
    assert p.locator("textarea").input_value() == "容量エラー後の入力"
    denied = ctx.new_page()
    denied.add_init_script(
        "Object.defineProperty(window,'indexedDB',{get(){throw new DOMException('denied','SecurityError')}})"
    )
    denied.goto(root)
    denied.get_by_text("未保存・対処", exact=True).wait_for()
    assert not denied.evaluate("""() => {
      const event = new Event('beforeunload', { cancelable: true });
      dispatchEvent(event); return event.defaultPrevented;
    }""")
    denied.locator("textarea").fill("拒否後のメモ")
    denied.locator("#storage").click()
    with denied.expect_download() as fallback:
        denied.get_by_text("JSONを書き出す", exact=True).click()
    assert json.loads(Path(fallback.value.path()).read_text())["note"] == "拒否後のメモ"
    denied.close()
    # Locally served HTTPS subdirectory, no contact with Pages or IIS.
    cert = Path(profile) / "qa.crt"
    keyfile = Path(profile) / "qa.key"
    subprocess.run(
        [
            "openssl",
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-keyout",
            str(keyfile),
            "-out",
            str(cert),
            "-days",
            "1",
            "-subj",
            "/CN=localhost",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=True,
    )
    secure = ThreadingHTTPServer(("127.0.0.1", 0), Quiet)
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(cert, keyfile)
    secure.socket = tls.wrap_socket(secure.socket, server_side=True)
    threading.Thread(target=secure.serve_forever, daemon=True).start()
    sec = page(f"https://127.0.0.1:{secure.server_port}/TaskPalette/index.html")
    stable(sec)
    load(sec, exported)
    sec.get_by_text("全件を置き換える", exact=True).click()
    sec.get_by_text("復元しました。", exact=True).wait_for()
    close(sec)
    sec.reload()
    stable(sec)
    assert sec.locator("textarea").input_value() == exported["note"]
    sec.close()
    secure.shutdown()
    # Deliberately damaged local envelope: boot must not replace it with empty defaults.
    raw = '{"broken":'
    h.evaluate(
        "async raw => {const db=await PaletteStore.open();const row=await PaletteStore.read(db);await PaletteStore.write(db,row.revision,raw);db.close()}",
        raw,
    )
    h.reload()
    h.get_by_text("未保存・対処", exact=True).wait_for()
    h.locator("#storage").click()
    with h.expect_download() as original:
        h.get_by_text("元の保存内容をそのまま退避", exact=True).click()
    assert Path(original.value.path()).read_text() == raw
    close(h)
    load(h, exported)
    h.get_by_text("全件を置き換える", exact=True).click()
    h.get_by_text("復元しました。", exact=True).wait_for()
    assert not h.get_by_text("元の保存内容をそのまま退避", exact=True).count()
    close(h)
    stable(h)
    # Failed atomic restore keeps the old view and disk copy.
    modified = dict(exported, note="置換候補")
    load(h, modified)
    h.evaluate(
        "window.originalWrite=PaletteStore.write; PaletteStore.write=async()=>{throw new DOMException('full','QuotaExceededError')}; void 0"
    )
    h.get_by_text("全件を置き換える", exact=True).click()
    h.get_by_text("復元しませんでした。 full", exact=True).wait_for()
    close(h)
    assert h.locator("textarea").input_value() == exported["note"]
    h.reload()
    stable(h)
    assert h.locator("textarea").input_value() == exported["note"]
    h2 = page(http)
    stable(h2)
    h.locator("textarea").fill("先")
    stable(h)
    h2.locator("textarea").fill("後")
    h2.get_by_text("未保存・対処", exact=True).wait_for()
    assert h2.locator("textarea").input_value() == "後"
    assert not errors, errors
    print(
        "PASS file/API・プロセス再起動、HTTP復元、完了取消、別タブ競合、再読込・設定・履歴・メモ、全種登録/移行、未知版拒否"
    )
    ctx.close()
