"""Offline sticky note QA (#8). Optional: SCREENSHOT=docs/qa/note.png CHROMIUM_PATH=... python3 tests/note-browser.py"""
from pathlib import Path
from datetime import datetime
import json, os, tempfile
from playwright.sync_api import sync_playwright

ROOT = Path("index.html").resolve().as_uri()
CHROME = os.getenv("CHROMIUM_PATH") or None

def stable(p):
    p.wait_for_function(
        "!document.querySelector('main').inert && document.querySelector('#storage').textContent==='保存・復元'",
        polling=50,
    )

def geometry(p):
    return p.locator("main .panel").evaluate_all(
        "(es)=>es.map(e=>[e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight])"
    )

def click_btn(p, label):
    p.get_by_role("button", name=label, exact=True).click()

def close_dialog(p):
    p.locator("dialog form[method=dialog] button").click()

with sync_playwright() as w:
    b = w.chromium.launch(executable_path=CHROME, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = b.new_context(
        viewport={"width": 1920, "height": 1080},
        timezone_id="Asia/Tokyo",
        locale="ja-JP",
        offline=True,
    )
    p = ctx.new_page()
    p.set_default_timeout(5000)
    errors, net = [], []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: net.append(r.url) if r.url.startswith(("http://", "https://")) else None)

    p.clock.install(time=datetime.fromisoformat("2026-12-22T08:28:00+09:00"))
    p.clock.pause_at(datetime.fromisoformat("2026-12-22T08:29:00+09:00"))
    p.goto(ROOT)
    stable(p)
    original_geom = geometry(p)
    note = p.locator(".note textarea")

    # 1. Ruled background scrolls locally with content and long text wraps inside memo.
    styles = note.evaluate("el => ({ attach: getComputedStyle(el).backgroundAttachment, wrap: getComputedStyle(el).overflowWrap })")
    assert styles["attach"] == "local", styles
    assert styles["wrap"] in ("anywhere", "break-word"), styles

    # 2. Direct edit preserving newlines & blank lines, persisted after blur & reload.
    multiline = "会議メモ\n\n・資料の差し替え\n・配布順の確認\n\n次の確認は木曜"
    note.fill(multiline)
    note.blur()
    stable(p)
    p.reload()
    stable(p)
    assert note.input_value() == multiline

    # 3. Simulated Japanese IME composition: no premature save during composition, saved on compositionend.
    note.focus()
    note.evaluate("""el => {
      el.setSelectionRange(el.value.length, el.value.length);
      el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
      el.value += '\\nにほん';
      el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, data: 'にほん' }));
    }""")
    p.clock.fast_forward(300)
    assert p.locator("#storage").text_content() == "保存中…"
    note.evaluate("""el => {
      el.value = el.value.slice(0, -3) + '日本語変換テスト';
      el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '日本語変換テスト' }));
    }""")
    stable(p)
    p.reload()
    stable(p)
    assert note.input_value().endswith("\n日本語変換テスト")

    # 4. Rich-text paste strips HTML formatting and preserves newlines & blank lines.
    note.focus()
    note.evaluate("""el => {
      el.value = '';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }""")
    p.evaluate("""() => {
      const el = document.querySelector('.note textarea');
      const dt = new DataTransfer();
      dt.setData('text/html', '<b>太字</b><br><br><span style="color:red">2行目</span>');
      dt.setData('text/plain', '太字\\n\\n2行目');
      const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      el.dispatchEvent(ev);
      if (!ev.defaultPrevented) {
        const text = dt.getData('text/plain');
        el.setRangeText(text, el.selectionStart, el.selectionEnd, 'end');
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }""")
    note.blur()
    stable(p)
    p.reload()
    stable(p)
    assert note.input_value() == "太字\n\n2行目"

    # 5. Full clear -> reload -> re-entry -> reload.
    note.fill("")
    note.blur()
    stable(p)
    p.reload()
    stable(p)
    assert note.input_value() == ""
    reentered = "再入力の1行目\n\n再入力の3行目"
    note.fill(reentered)
    note.blur()
    stable(p)
    p.reload()
    stable(p)
    assert note.input_value() == reentered

    # 6. Add a routine waking at 08:30, then keep focus & mid-text cursor in memo across clock tick,
    # routine revival, and midnight date rollover.
    p.locator("#new-routine").click()
    p.get_by_label("ルーチン名", exact=True).fill("朝の点検")
    p.get_by_label("周期", exact=True).select_option("daily")
    p.get_by_label("出現時刻", exact=True).fill("08:30")
    click_btn(p, "追加")
    stable(p)
    assert "朝の点検" not in p.locator("#routines .name").all_text_contents()

    note.focus()
    note.evaluate("el => el.setSelectionRange(4, 4)")
    # Advance 1 minute: clock updates 08:29 -> 08:30 and routine wakes up!
    p.clock.fast_forward(60_000)
    assert "朝の点検" in p.locator("#routines .name").all_text_contents()
    cursor_after_wake = note.evaluate("el => [document.activeElement === el, el.selectionStart, el.selectionEnd, el.value]")
    assert cursor_after_wake == [True, 4, 4, reentered], cursor_after_wake

    # Advance across midnight (2026-12-22 08:30 -> 2026-12-23 00:05): memo stays and cursor stays!
    p.clock.fast_forward(15 * 3600 * 1000 + 35 * 60 * 1000)
    cursor_after_midnight = note.evaluate("el => [document.activeElement === el, el.selectionStart, el.selectionEnd, el.value]")
    assert cursor_after_midnight == [True, 4, 4, reentered], cursor_after_midnight
    stable(p)
    p.reload()
    stable(p)
    assert note.input_value() == reentered

    # 7. CRLF JSON restore does not jump cursor on subsequent render.
    p.locator("#storage").click()
    with p.expect_download() as dl:
        click_btn(p, "JSONを書き出す")
    exported = json.loads(Path(dl.value.path()).read_text(encoding="utf-8"))
    exported["note"] = "CRLF行1\r\n\r\nCRLF行3"
    p.get_by_label("復元するJSON").set_input_files(
        {"name": "crlf.json", "mimeType": "application/json", "buffer": json.dumps(exported).encode()}
    )
    click_btn(p, "全件を置き換える")
    p.get_by_text("復元しました。", exact=True).wait_for()
    close_dialog(p)
    stable(p)
    note.focus()
    note.evaluate("el => el.setSelectionRange(3, 3)")
    p.clock.fast_forward(60_000)
    assert note.evaluate("el => [document.activeElement === el, el.selectionStart, el.selectionEnd]") == [True, 3, 3]

    # Merely leaving an unedited restored CRLF note must not create a new storage
    # generation and block a legitimate edit in another already-open tab.
    stable(p)
    other = ctx.new_page()
    other.clock.install(time=datetime.fromisoformat("2026-12-23T00:06:00+09:00"))
    other.goto(ROOT)
    stable(other)
    other_note = other.get_by_role("textbox", name="メモ", exact=True)
    assert other_note.input_value() == "CRLF行1\n\nCRLF行3"
    note.focus()
    note.blur()
    stable(p)

    # Cancelled IME conversion (Escape) must also leave the storage generation
    # and original CRLF JSON untouched, so the other tab can still save.
    note.focus()
    note.evaluate("""el => {
      const original = el.value;
      el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
      el.value += 'にほん';
      el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, data: 'にほん' }));
      el.value = original;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, data: '' }));
      el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '' }));
    }""")
    stable(p)
    note.blur()
    stable(p)
    assert note.input_value() == "CRLF行1\n\nCRLF行3"
    other_note.fill("他タブで追記したメモ")
    other_note.blur()
    other.wait_for_function("document.querySelector('#storage').textContent !== '保存中…'", polling=50)
    assert other.locator("#storage").text_content() == "保存・復元", other.locator("#storage").get_attribute("title")
    other.close()
    p.reload()
    stable(p)
    assert note.input_value() == "他タブで追記したメモ"

    # 8. 100 lines + long unbroken URL: wraps internally, scrolls internally, 5-card geometry unchanged.
    long_lines = "\n".join(
        [f"{i:03d}行目：定例連絡と確認事項のメモ" for i in range(1, 100)]
        + ["https://example.invalid/" + "segment-" * 20]
    )
    note.fill(long_lines)
    note.blur()
    stable(p)
    assert geometry(p) == original_geom
    metrics = note.evaluate("el => ({ sh: el.scrollHeight, ch: el.clientHeight, sw: el.scrollWidth, cw: el.clientWidth })")
    assert metrics["sh"] > metrics["ch"], metrics
    assert metrics["sw"] <= metrics["cw"], metrics
    # Also verify at 1536x720 viewport that 5 cards fit and stay stable.
    p.set_viewport_size({"width": 1536, "height": 720})
    geom_720_full = geometry(p)
    note.fill("")
    assert geometry(p) == geom_720_full
    note.fill(long_lines)
    note.blur()
    stable(p)
    assert geometry(p) == geom_720_full
    p.set_viewport_size({"width": 1920, "height": 1080})

    # 9. Mode switch isolates sample memo and preserves personal memo.
    p.locator("#mode").select_option(index=0)
    assert "水曜の会議は第2会議室" in note.input_value()
    p.locator("#mode").select_option("personal")
    assert note.input_value() == long_lines

    # 10. Optional screenshot with clean synthetic memo content.
    if os.getenv("SCREENSHOT"):
        sample_memo = (
            "今週の連絡メモ\n\n"
            "・火曜 14:00 定例会の配布資料を確認\n"
            "・備品発注リストの予備数をチェック\n\n"
            "来週の予定メモ\n"
            "・掲示板の案内文を見直す\n"
            "・新年度スケジュールの下書きを作る"
        )
        note.fill(sample_memo)
        note.blur()
        stable(p)
        note.evaluate("el => el.scrollTop = 0")
        p.screenshot(path=os.getenv("SCREENSHOT"))

    ctx.close()

    # 11. Storage denied -> memo remains editable & copyable -> after recovery, retry saves & survives reload.
    with tempfile.TemporaryDirectory() as td:
        ctx2 = w.chromium.launch_persistent_context(
            td,
            executable_path=CHROME,
            viewport={"width": 1920, "height": 1080},
            timezone_id="Asia/Tokyo",
            locale="ja-JP",
            offline=True,
            args=["--no-sandbox", "--disable-dev-shm-usage"],
        )
        p2 = ctx2.new_page()
        p2.set_default_timeout(5000)
        p2.on("pageerror", lambda e: errors.append(str(e)))
        p2.on("request", lambda r: net.append(r.url) if r.url.startswith(("http://", "https://")) else None)
        p2.add_init_script("""(() => {
          const idbGet = Object.getOwnPropertyDescriptor(window, 'indexedDB').get;
          window.__allowIdb = false;
          Object.defineProperty(window, 'indexedDB', {
            configurable: true,
            get() {
              if (!window.__allowIdb) throw new DOMException('Denied', 'SecurityError');
              return idbGet.call(window);
            },
          });
        })()""")
        p2.goto(ROOT)
        p2.wait_for_function("!document.querySelector('main').inert && document.querySelector('#storage').textContent==='未保存・対処'")
        n2 = p2.locator(".note textarea")
        denied_text = "保存拒否中のメモ\n\nコピーして退避可能"
        n2.fill(denied_text)
        # Verify selectable & copyable even while storage is denied.
        selected = n2.evaluate("""el => {
          el.focus();
          el.select();
          return el.value.slice(el.selectionStart, el.selectionEnd);
        }""")
        assert selected == denied_text

        # Storage recovers -> click retry -> saves cleanly!
        p2.evaluate("window.__allowIdb = true")
        p2.locator("#storage").click()
        click_btn(p2, "保存を再試行")
        p2.get_by_text("端末内に保存済み", exact=True).wait_for()
        close_dialog(p2)
        stable(p2)

        # Reload with storage allowed -> memo persisted!
        p2.add_init_script("window.__allowIdb = true;")
        p2.reload()
        stable(p2)
        assert n2.input_value() == denied_text
        ctx2.close()

    b.close()
    assert not errors, errors
    assert not net, net
    print("PASS note-browser.py (#8 sticky note: IME, paste, clear/re-entry, cursor stability, midnight, 100 lines, denied->retry)")
