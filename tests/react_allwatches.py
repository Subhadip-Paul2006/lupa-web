"""Real-server test of the React All watches page: the groups of the board, Mine and Everyone, Stop selected,
Done (Show, Watch again, Remove), the view-only reader, and the narrow widths.
Run: cd tests && python3 react_allwatches.py   (ports are taken from the process id, so two runs do not meet)"""
import re, sys, time
from harness import Stack, READER

DANA = "danatoken_0123456789"
DEMO = "demo.OrderService"


def watch(s, line, token=None, **more):
    body = {"app": "demo", "class": DEMO, "kind": "line", "line": line, "expr": []}
    body.update(more)
    return s.call("/probes", "POST", body, **({"token": token} if token else {}))["id"]


import os
SERVER = int(os.environ.get("LUPA_TEST_SERVER", 7800 + os.getpid() % 150))
SECOND = 1 if "LUPA_TEST_SERVER" in os.environ else 150
WEB = int(os.environ.get("LUPA_TEST_WEB", SERVER + 400))
with Stack(server_port=SERVER, web_port=WEB, extra_server_args=["--user", "dana:" + DANA]) as s:
    pg = s.page
    # five kinds of watch: three that collect (two of admin, one of dana), one that cannot start, three that will be finished
    a1 = watch(s, 11)
    a2 = watch(s, 14, endLine=15)
    d1 = watch(s, 17, token=DANA)
    bad = watch(s, 9999)
    never = watch(s, 12, ttl=3, when="order.quantity > 1000000")
    asked = watch(s, 18, maxHits=2)
    short = watch(s, 10, ttl=3)
    pg.wait_for_timeout(1500)
    s.sign_in()
    pg.goto(s.web + "#/all")
    pg.wait_for_selector(".aw-row", timeout=20000)

    # ---- the page of the board
    s.check(pg.inner_text("h1").startswith("All watches"), "title is All watches: %r" % pg.inner_text("h1"))
    s.check("This app only: demo" in pg.inner_text(".pagetitle"), "pill says This app only: demo")
    s.check("What is being watched in demo right now, grouped by what each one is doing." in pg.inner_text(".pagetitle"), "the lead line of the board")
    s.check(pg.locator(".placeitem.now", has_text="All watches").count() == 1, "Places has All watches selected")
    s.check(pg.locator(".aw-look").count() == 0, "no view-only banner for a person who can change watches")
    pg.wait_for_function("document.querySelectorAll('.aw-row.failed').length === 1", timeout=20000)
    pg.wait_for_function("/runs?, newest|captures?, newest/.test(document.querySelector('.aw-table').innerText)", timeout=20000)
    titles = pg.locator(".aw-gt b").all_inner_texts()
    s.check(titles[:3] == ["Got values", "Waiting for your code to run", "Could not start"] or titles[:2] == ["Got values", "Could not start"], "groups by what each one did: %r" % titles)
    s.check("Open one to see its values next to the code." in pg.inner_text(".aw-table"), "group Got values has the board's line")
    s.check("Lupa could not put the watch in the app." in pg.inner_text(".aw-table"), "group Could not start has the board's line")
    bad = pg.locator(".aw-row.failed")
    s.check("There is no code on line 9999." in bad.inner_text(), "the Could not start row says why (from the server): %r" % bad.inner_text().replace("\n", " "))
    head = pg.locator(".aw-head").inner_text().replace("\n", " ")
    s.check("Watch What it did Started by Stops in" in head, "column heads: %r" % head)
    cols = pg.evaluate("getComputedStyle(document.querySelector('.aw-head')).gridTemplateColumns").split(" ")
    s.check(cols[0] == "28px" and cols[2:] == ["256px", "100px", "90px", "120px"], "grid 28 | flexible | 256 | 100 | 90 | 120: %r" % cols)
    got = pg.locator(".aw-row:not(.failed):not(.done)")
    first = got.first.inner_text()
    s.check(re.search(r"Lines? \d+( to \d+)? in", first) is not None, "first line of a row is the label: %r" % first.replace("\n", " | "))
    s.check("OrderService" in first and "admin" in first and " min" in first and "Open in code" in first, "row has class, who started it, Stops in and the button: %r" % first.replace("\n", " | "))
    s.check(pg.locator(".aw-row .aw-l2 .midname").count() >= 3 and pg.locator(".aw-row .aw-l3").first.inner_text().strip() == "demo", "class line and package line (mono): %r" % pg.locator(".aw-row .aw-l3").first.inner_text())
    s.check("admin" in pg.inner_text(".aw-table") and "dana" in pg.inner_text(".aw-table"), "Started by shows both people")
    s.check(pg.locator(".aw-pick input[type=checkbox]").count() >= 4, "checkboxes on the rows")
    s.check(re.search(r"Everyone's watches in demo: \d+ watches, 3 collecting, 1 could not start\.", pg.inner_text(".aw-summary")) is not None, "summary: %r" % pg.inner_text(".aw-summary"))
    s.check(pg.locator(".aw-seg button[aria-pressed=true]").inner_text() == "Everyone", "Everyone is pressed first")
    chips = pg.locator(".aw-chips").inner_text().replace("\n", " ")
    s.check(re.match(r"All \d+ Got values 3 Waiting 0 Could not start 1 Done", chips) is not None, "state chips with counts, All counts every watch: %r" % chips)
    s.check(re.search(r"Showing (\d+) of \1 watches in 1 class\.", pg.inner_text(".aw-foot")) is not None, "footer count: %r" % pg.inner_text(".aw-foot").replace("\n", " | "))
    s.check("Filter first, then select: Select all picks only the rows that match." in pg.inner_text(".aw-foot"), "footer hint")
    s.check(pg.locator("select[aria-label=Group] option").all_inner_texts() == ["Group: what it did", "Group: class", "Group: package", "Group: person"], "Group select options")
    # nothing scrolls sideways, and the rows keep their sizes
    s.check(pg.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 1, "no sideways scroll at 1440")

    # ---- Mine and Everyone
    pg.click(".aw-seg button:has-text('Mine')")
    pg.wait_for_function("document.querySelectorAll('.aw-row:not(.failed):not(.done)').length === 2")
    s.check(re.search(r"Your watches in demo: \d+ watches, 2 collecting", pg.inner_text(".aw-summary")) is not None, "Mine: %r" % pg.inner_text(".aw-summary"))
    s.check("dana" not in pg.inner_text(".aw-table"), "Mine hides the watch of the other person")
    pg.click(".aw-seg button:has-text('Everyone')")
    pg.wait_for_function("document.querySelectorAll('.aw-row:not(.failed):not(.done)').length === 3")

    # ---- group by class and person
    pg.select_option("select[aria-label=Group]", "class"); pg.wait_for_timeout(300)
    s.check("OrderService" in pg.locator(".aw-gt").first.inner_text() and re.search(r"\d+ watches", pg.locator(".aw-gt").first.inner_text()) is not None, "Group: class: %r" % pg.locator(".aw-gt").first.inner_text().replace("\n", " "))
    pg.select_option("select[aria-label=Group]", "person"); pg.wait_for_timeout(300)
    s.check(pg.locator(".aw-gt b").all_inner_texts()[:2] == ["admin", "dana"], "Group: person, yours first: %r" % pg.locator(".aw-gt b").all_inner_texts())
    pg.select_option("select[aria-label=Group]", "did")

    # ---- state chips
    pg.click(".aw-chips button:has-text('Could not start')")
    pg.wait_for_function("document.querySelectorAll('.aw-row').length === 1")
    s.check(pg.locator(".aw-row.failed").count() == 1, "the chip Could not start shows one row")
    pg.click(".aw-chips button:has-text('All')")
    pg.wait_for_function("document.querySelectorAll('.aw-row:not(.done)').length === 4")

    # ---- open in code
    got.last.locator("button", has_text="Open in code").click()
    pg.wait_for_selector(".cls", timeout=10000)
    s.check("class" in pg.evaluate("location.hash"), "Open in code goes to the class: %s" % pg.evaluate("location.hash"))
    pg.go_back()
    pg.wait_for_selector(".aw-row", timeout=10000)

    # ---- select two, Select all only picks what matches, Stop selected
    boxes = pg.locator(".aw-row:not(.failed) .aw-pick")
    boxes.nth(0).click(); boxes.nth(2).click()
    pg.wait_for_selector(".aw-selected")
    s.check(pg.locator(".aw-selected").inner_text() == "2 selected", "footer says 2 selected: %r" % pg.inner_text(".aw-foot"))
    s.check(pg.locator(".aw-foot button.primary").inner_text() == "Stop 2 selected", "button says Stop 2 selected")
    s.check("A watch of another person stops too; they are not told, it is only in History." in pg.inner_text(".aw-foot"), "the footer says what stopping does")
    pg.click(".aw-foot button:has-text('Clear')")
    s.check(pg.locator(".aw-selected").count() == 0, "Clear empties the choice")
    pg.fill(".aw-search", "dana")
    pg.wait_for_function("document.querySelectorAll('.aw-row').length === 1")
    s.check(re.search(r"Showing 1 of \d+ watches in 1 class\.", pg.inner_text(".aw-foot")) is not None, "search narrows the footer count: %r" % pg.inner_text(".aw-foot").split("\n")[0])
    pg.click(".aw-foot button:has-text('Select all')")
    s.check(pg.locator(".aw-selected").inner_text() == "1 selected", "Select all picks only the matching row")
    pg.click(".aw-foot button:has-text('Clear')")
    pg.fill(".aw-search", "")
    pg.wait_for_function("document.querySelectorAll('.aw-row:not(.done)').length === 4")
    boxes.nth(0).click(); boxes.nth(2).click()
    ids = {p["id"] for p in s.call("/probes")}
    pg.click(".aw-foot button.primary")
    pg.wait_for_selector(".confirmbox")
    s.check(pg.locator(".confirmbox b").inner_text() == "Stop 2 watches?" and pg.locator(".confirmrow button").nth(0).inner_text() == "Keep them running", "two watches ask first: %r" % pg.inner_text(".confirmbox"))
    pg.click(".confirmrow button:has-text('Keep them running')")
    s.check({p["id"] for p in s.call("/probes")} == ids, "Keep them running stops nothing")
    pg.click(".aw-foot button.primary")
    pg.wait_for_selector(".confirmbox")
    pg.click(".confirmrow button.primary")
    pg.wait_for_function("document.querySelectorAll('.aw-row:not(.failed):not(.done)').length === 1", timeout=15000)
    left = {p["id"] for p in s.call("/probes")}
    s.check(len(ids - left) == 2, "two watches are gone from the server (%d before, %d after)" % (len(ids), len(left)))
    s.check(pg.locator(".aw-selected").count() == 0, "the selection is gone after stopping")

    # ---- Done
    pg.wait_for_function("/Done 3/.test(document.querySelector('.aw-chips').innerText.replace(/\\n/g, ' '))", timeout=25000)
    pg.click(".aw-chips button:has-text('Done')")
    pg.wait_for_selector(".aw-row.done")
    text = pg.inner_text(".aw-table")
    s.check(text.count("Never ran in") >= 1, "a watch that never ran says so: %r" % text.replace("\n", " | ")[:400])
    s.check("Nothing reached the line while the condition order.quantity > 1000000 was true." in text, "the never-ran watch with a condition says why")
    s.check("Collected 2 captures, as asked" in text, "the watch that reached its limit says so, in captures")
    s.check("Watch again starts a new watch on line 18 with its own captures." in text, "limit watch: the explanation names the noun")
    s.check("There is nothing to open." in text, "never-ran watch: there is nothing to open")
    s.check(pg.locator(".aw-row.done", has_text="Collected").locator("button", has_text="Open in code").count() == 1, "a finished watch with captures has Open in code")
    s.check(pg.locator(".aw-row.done", has_text="Never ran").first.locator(".aw-act button").count() == 0, "a watch with nothing has no Open in code")
    s.check(pg.locator(".aw-row.done .aw-end").first.inner_text().startswith("ended "), "ended time is shown: %r" % pg.locator(".aw-row.done .aw-end").first.inner_text())
    row = pg.locator(".aw-row.done", has_text="Collected")
    row.locator("button", has_text="Watch again").click()
    pg.wait_for_selector(".cls", timeout=15000)
    now = s.call("/probes")
    s.check(any(p["line"] == 18 and p["id"] != asked for p in now), "Watch again started a new watch on line 18 on the server")
    pg.go_back(); pg.wait_for_selector(".aw-row", timeout=10000)
    pg.click(".aw-chips button:has-text('Done')")
    pg.wait_for_selector(".aw-row.done")
    before = len(s.call("/probes"))
    pg.locator(".aw-row.done", has_text="Never ran").first.locator("button", has_text="Remove").click()
    pg.wait_for_function("document.querySelectorAll('.aw-row.done').length === 2", timeout=15000)
    s.check(len(s.call("/probes")) == before - 1, "Remove deleted one finished watch on the server")
    pg.click(".aw-chips button:has-text('All')")

    # ---- many watches: rows load as you scroll, 100 at a time
    for i in range(130):
        try:
            s.call("/probes", "POST", {"app": "demo", "class": DEMO, "kind": "line", "line": 30 + i, "expr": []}, token=DANA)
        except Exception:
            pass
    pg.goto(s.web + "#/all"); pg.reload()
    pg.wait_for_selector(".aw-more", timeout=20000)
    s.check(pg.locator(".aw-row").count() == 100, "first page is 100 rows: %d" % pg.locator(".aw-row").count())
    s.check(re.fullmatch(r"More rows load as you scroll\. \d+ of \d+ are below\.", pg.inner_text(".aw-more").strip()) is not None, "sentence about the rows below: %r" % pg.inner_text(".aw-more"))
    pg.evaluate("document.querySelector('main.view').scrollTo(0, 1e9)")
    pg.wait_for_function("document.querySelectorAll('.aw-row').length > 100", timeout=10000)
    s.check(pg.locator(".aw-row").count() > 100, "scrolling loads the next rows (%d)" % pg.locator(".aw-row").count())
    sticky = pg.evaluate("[document.querySelector('.aw-head'), document.querySelector('.aw-gt')].map(e => getComputedStyle(e).position)")
    s.check(sticky == ["sticky", "sticky"], "column header and group header are sticky: %r" % sticky)
    pg.fill(".aw-search", "line 17")
    pg.wait_for_function("document.querySelectorAll('.aw-row').length < 20")
    s.check(True, "search by line narrows the list")
    pg.fill(".aw-search", "nothing-like-this")
    s.check("No watch matches." in pg.inner_text(".aw-empty"), "empty text when nothing matches")
    pg.fill(".aw-search", "")

    # ---- narrow screens: no sideways scroll, the buttons are still there
    for width, height in ((1024, 800), (390, 844), (320, 700)):
        pg.set_viewport_size({"width": width, "height": height})
        pg.wait_for_timeout(400)
        wide = pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        s.check(wide <= 1, "%d px: no sideways scroll (%d px too wide)" % (width, wide))
        s.check(pg.locator(".aw-row button", has_text="Open in code").first.is_visible(), "%d px: Open in code is visible" % width)
    pg.set_viewport_size({"width": 1440, "height": 900})

    # ---- the person who can only look
    pg.evaluate("sessionStorage.clear()")
    s.sign_in(READER)
    pg.goto(s.web + "#/all"); pg.reload()
    pg.wait_for_selector(".aw-row", timeout=20000)
    s.check("You can only look." in pg.inner_text(".aw-look") and "You can open any watch and read its values." in pg.inner_text(".aw-look"), "banner: %r" % pg.inner_text(".aw-look"))
    s.check(pg.locator(".lookpill").inner_text() == "Can only look", "the top bar has the pill Can only look")
    s.check(pg.locator(".aw-pick").count() == 0 and pg.locator(".aw-offbox[aria-disabled=true]").count() >= 1, "reader: the row boxes are off controls")
    off = pg.locator(".aw-foot button.off")
    s.check(off.count() == 1 and "Stop selected" in off.inner_text() and off.get_attribute("aria-disabled") == "true", "reader: Stop selected is off (aria-disabled)")
    s.check(off.get_attribute("aria-describedby") == "aw-look-why" and "You can only look, so Stop is off. Ask an administrator for the role Can look and change watches." in pg.inner_text("#aw-look-why"), "reader: the reason is written next to it")
    st = pg.evaluate("(() => { const e = document.querySelector('.aw-foot button.off'); const c = getComputedStyle(e); return [c.borderTopStyle, c.borderTopWidth, c.borderTopColor, e.querySelector('svg').getBoundingClientRect().width]; })()")
    s.check(st == ["dashed", "1px", "rgb(143, 116, 153)", 14], "reader: dashed 1px #8F7499 edge and a 14 px lock: %r" % st)
    off.focus(); s.check(pg.evaluate("document.activeElement.classList.contains('off')"), "reader: the off control can be focused")
    s.check(pg.locator(".aw-row:not(.done) button", has_text="Open in code").count() >= 1, "reader can still open a watch")
    pg.click(".aw-chips button:has-text('Done')")
    pg.wait_for_selector(".aw-row.done")
    s.check(pg.locator(".aw-row.done button.off", has_text="Remove").count() >= 1 and pg.locator(".aw-row.done button.off", has_text="Watch again").count() >= 1, "reader: Watch again and Remove are off controls")
    pg.screenshot(path="/tmp/react-allwatches.png")
first = s.finish()

# no program connected: the page names no empty application
with Stack(server_port=SERVER + SECOND, web_port=WEB + SECOND, demo=False) as t:
    t.sign_in()
    t.page.goto(t.web + "#/all"); t.page.reload(); t.page.wait_for_selector("h1")
    t.page.wait_for_timeout(1500)
    text = t.page.inner_text(".pagemain")
    t.check("No program is connected yet, so there are no watches to show." in text and t.page.locator("button:has-text('Connect a program')").count() == 1, "no program: a clear state with the way to connect")
    t.check(not any(x in text for x in ("in :", "in yet", "none collecting", "Nobody is watching", "This app only")), "no program: no empty name anywhere: %r" % text.replace("\n", " | ")[:120])
    second = t.finish()
sys.exit(first or second)
