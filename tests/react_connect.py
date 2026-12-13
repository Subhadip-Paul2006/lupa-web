"""Real-server test of the React Connect and AllWatches screens.
Run: cd tests && python3 react_connect.py   (server port 7623, web port 8084)"""
import os, signal, subprocess, sys, time
from harness import Stack, BUILD, TOKEN, READER

with Stack(server_port=7623, web_port=8084, demo=False) as s:
    pg = s.page
    demo = subprocess.Popen(["java", "-cp", BUILD + "/demo", "demo.DemoApp"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    s.pids.append(demo.pid)   # stopped by pid with the rest
    try:
        # ---------- Connect ----------
        s.sign_in()
        pg.goto(s.web + "#/connect")
        pg.wait_for_selector("h1", timeout=10000)
        s.check("Connect your first" in pg.inner_text("h1"), "no application yet: heading says Connect your first application")
        pg.wait_for_selector(".found", timeout=20000)
        s.check(pg.locator(".found", has_text="process %d" % demo.pid).count() == 1, "the demo program appears in the list (pid %d)" % demo.pid)
        s.check(pg.locator(".found button.primary", has_text="Connect").count() >= 1, "it has a Connect button")
        s.check(pg.locator("button", has_text="Back").count() == 0, "no Back button while no application is connected")
        field = pg.locator(".found", has_text="process %d" % demo.pid).locator("input")
        s.check(field.get_attribute("aria-label").startswith("Name for "), "name field has the legacy aria-label")
        field.fill("demo")
        # choices of language and place and the command
        pg.select_option("select.waypick >> nth=0", "1")
        s.check("python app.py" in pg.inner_text(".copybox >> nth=1 >> pre"), "choosing Python changes the command: %r" % pg.inner_text(".copybox >> nth=1 >> pre")[:60])
        pg.select_option("select.waypick >> nth=0", "0")
        pg.select_option("select.waypick >> nth=2", "docker")
        s.check("ENTRYPOINT" in pg.inner_text(".copybox >> nth=1 >> pre") and "/app/my-app.jar" in pg.inner_text(".copybox >> nth=1 >> pre"), "Docker place shows an ENTRYPOINT line")
        s.check(pg.locator("a", has_text="download lupa-agent.zip").get_attribute("href").endswith("/lupa-agent.zip"), "the lupa-agent.zip link is shown")
        pg.select_option("select.waypick >> nth=1", "starter")
        s.check(pg.locator("select.waypick").count() == 2 and "<dependency>" in pg.inner_text(".copybox >> nth=1 >> pre"), "starter hides Where it runs and shows the dependency")
        s.check(pg.locator("a", has_text="download lupa-agent.zip").count() == 0, "starter has no download link")
        pg.select_option("select.waypick >> nth=1", "jar")
        s.check(pg.locator("select.waypick").count() == 3, "back to jar: the place choice is back")
        # the typed name survives the 4 second reload of the list
        pg.wait_for_timeout(5000)
        s.check(field.input_value() == "demo", "typed name kept across the list refresh")
        # connect
        pg.locator(".found", has_text="process %d" % demo.pid).locator("button.primary").click()
        try:
            pg.wait_for_function("[...document.querySelectorAll('select[aria-label=Application] option')].some(o => o.value === 'demo')", timeout=40000)
            pg.wait_for_selector("button.health:not(.down)", timeout=20000)
        except Exception:
            print("DEBUG", pg.inner_text(".view")[:600].replace("\n", " | "), "| status:", pg.inner_text(".bar"), "| apps", s.call("/apps"), s.call("/discover")["processes"][:3])
            raise
        s.check("1 program connected" in pg.inner_text("button.health"), "top bar says: %s" % pg.inner_text("button.health"))
        try: pg.wait_for_function("location.hash === '' || location.hash === '#/'", timeout=10000)
        except Exception: pass
        s.check("#/" == pg.evaluate("location.hash") or pg.evaluate("location.hash") in ("", "#/"), "after connecting the page went home (%r)" % pg.evaluate("location.hash"))
        # connected program is shown as connected, with Disconnect
        pg.goto(s.web + "#/connect")
        mine = pg.locator(".found", has_text="process %d" % demo.pid)
        mine.locator(".badge").wait_for(timeout=20000)
        s.check("connected as demo" in mine.locator(".badge").inner_text(), "the list shows: %s" % mine.locator(".badge").inner_text())
        s.check(mine.locator("button", has_text="Disconnect").count() == 1, "Disconnect is offered")
        try:
            pg.locator("button", has_text="Back").wait_for(timeout=10000)
        except Exception:
            print("DEBUG2", pg.inner_text(".view")[:400].replace("\n", " | "), pg.evaluate("location.hash"), s.call("/apps"))
            raise
        s.check(pg.locator("button", has_text="Back").count() == 1, "Back button now shown")
        pg.locator("button", has_text="Back").click()
        pg.wait_for_selector(".hero h1", timeout=5000)
        s.check("suspect" in pg.inner_text(".hero h1"), "Back goes home")

        # ---------- AllWatches ----------
        for line, cls in [(9, "demo.OrderService"), (10, "demo.OrderService"), (12, "demo.OrderService"), (17, "demo.OrderService"), (5, "demo.CouponService"), (3000, "demo.CouponService")]:
            s.call("/probes", "POST", {"app": "demo", "class": cls, "kind": "line", "line": line, "expr": []})
        s.call("/probes", "POST", {"app": "demo", "class": "demo.OrderService", "kind": "exception"})
        pg.goto(s.web + "#/all")
        pg.wait_for_selector(".all .arow:not(.head)", timeout=15000)
        rows = pg.locator(".all .arow:not(.head)")
        total = len(s.call("/probes"))
        s.check(rows.count() == total, "all %d watches listed (%d rows)" % (total, rows.count()))
        s.check("All watches in demo" in pg.inner_text(".list .head h1"), "heading: " + pg.inner_text(".list .head h1"))
        s.check(pg.locator(".grp").count() == 2, "two class groups")
        s.check("Showing %d of %d" % (total, total) in pg.inner_text(".foot"), "foot: " + pg.inner_text(".foot"))
        # filters
        pg.locator(".filters button.frow", has_text="Mine").click()
        s.check(pg.locator(".filters button.frow[aria-pressed=true]", has_text="Mine").count() == 1, "Mine filter pressed")
        pg.locator(".filters button.frow", has_text="Everyone").click()
        pg.locator(".filters button.frow", has_text="demo.CouponService").click()
        s.check(rows.count() == 2 and pg.locator(".grp").count() == 1, "class filter: %d rows" % rows.count())
        pg.locator(".filters button.frow", has_text="demo.CouponService").click()
        s.check(rows.count() == total, "pressing the class filter again clears it")
        wanted = None
        for word in ["Capturing", "Ready", "Waiting", "Problem", "Finished"]:
            n = int(pg.locator(".filters button.frow", has_text=word).locator("em").inner_text().replace(",", ""))
            if n > 0:
                wanted = (word, n); break
        s.check(wanted is not None, "some state filter has watches: %s" % (wanted,))
        word, n = wanted
        pg.locator(".filters button.frow", has_text=word).click()
        s.check(rows.count() == n and all(word in rows.nth(i).locator(".st").inner_text() for i in range(rows.count())), "state filter %s: %d rows, as counted" % (word, rows.count()))
        zero = [w for w in ["Capturing", "Ready", "Waiting", "Problem", "Finished"] if w != word and pg.locator(".filters button.frow", has_text=w).locator("em").inner_text() == "0"]
        if zero:
            pg.locator(".filters button.frow", has_text=zero[0]).click()
            s.check(rows.count() == 0 and "No watch matches" in pg.inner_text(".empty"), "state filter %s (0 watches) shows the empty text" % zero[0])
            pg.locator(".filters button.frow", has_text=zero[0]).click()
        pg.locator(".filters button.frow", has_text=word).click()
        pg.locator(".filters button.frow", has_text=word).click()
        pg.fill("input[aria-label='Search watches']", "line 12")
        s.check(rows.count() == 1, "search 'line 12' finds one: %d" % rows.count())
        pg.fill("input[aria-label='Search watches']", "nothing-like-this")
        s.check("No watch matches" in pg.inner_text(".empty"), "empty text when nothing matches")
        pg.fill("input[aria-label='Search watches']", "")
        s.check(pg.locator(".filters button.frow", has_text="admin").count() == 1, "Started by lists admin")
        # open a watch
        pg.locator(".grp button", has_text="Open the class").first.click()
        pg.wait_for_selector(".cls", timeout=10000)
        s.check("/class/" in pg.evaluate("location.hash") or "class" in pg.evaluate("location.hash"), "Open the class: " + pg.evaluate("location.hash"))
        pg.goto(s.web + "#/all")
        pg.wait_for_selector(".all .arow:not(.head)")
        # pick several and stop
        boxes = pg.locator(".arow input[type=checkbox]")
        boxes.nth(0).check(); boxes.nth(1).check(); boxes.nth(2).check()
        s.check("3 selected" in pg.inner_text(".selbar"), "selection bar: " + pg.inner_text(".selbar").replace("\n", " "))
        pg.locator(".selbar button", has_text="Clear").click()
        s.check(pg.locator(".selbar").count() == 0, "Clear empties the selection")
        boxes.nth(0).check(); boxes.nth(1).check(); boxes.nth(2).check()
        before = len(s.call("/probes"))
        pg.locator(".selbar button", has_text="Stop 3").click()
        pg.wait_for_function("document.querySelectorAll('.selbar').length === 0", timeout=15000)
        pg.wait_for_timeout(1000)
        probes = s.call("/probes")
        gone = before - len(probes)
        stopped = [p for p in probes if p["status"] == "EXPIRED"]
        s.check(gone == 3 or len(stopped) >= 3, "three watches stopped on the server (removed %d, expired %d)" % (gone, len(stopped)))
        # a single Stop
        pg.wait_for_selector(".arow:not(.head) button:has-text('Stop')", timeout=10000)
        n0 = len(s.call("/probes"))
        pg.locator(".arow:not(.head) button", has_text="Stop").first.click()
        pg.wait_for_timeout(2000)
        s.check(len(s.call("/probes")) == n0 - 1, "a single Stop removed one watch on the server (%d -> %d)" % (n0, len(s.call("/probes"))))
        # show more: 45 more watches
        for i in range(45):
            s.call("/probes", "POST", {"app": "demo", "class": "demo.Gen%d" % (i % 3), "kind": "line", "line": 4 + i, "expr": []})
        pg.goto(s.web + "#/all")
        pg.wait_for_selector(".foot button", timeout=15000)
        s.check("Showing 40 of" in pg.inner_text(".foot"), "first page shows 40: " + pg.inner_text(".foot"))
        pg.locator(".foot button", has_text="Show the next 40").click()
        s.check(pg.locator(".all .arow:not(.head)").count() > 40, "Show the next 40 adds rows: %d" % pg.locator(".all .arow:not(.head)").count())
        # polling is cleaned up: leaving the screen stops /discover calls
        pg.goto(s.web + "#/connect")
        pg.wait_for_selector(".found, .empty", timeout=15000)
        hits = []
        pg.on("request", lambda r: hits.append(r.url) if "/discover" in r.url and r.method == "GET" else None)
        pg.wait_for_timeout(9000)   # not time.sleep: the page's events are delivered only while playwright waits
        s.check(len(hits) >= 1, "Connect polls /discover while open (%d calls in 9 s)" % len(hits))
        pg.goto(s.web + "#/all")
        pg.wait_for_timeout(1000)
        hits.clear()
        pg.wait_for_timeout(9000)
        s.check(len(hits) == 0, "no /discover calls after leaving Connect (%d)" % len(hits))

        # ---------- reader (can look, cannot change) ----------
        pg.evaluate("sessionStorage.clear()")
        s.sign_in(READER)
        pg.goto(s.web + "#/all")
        pg.wait_for_selector(".all .arow:not(.head)", timeout=15000)
        s.check(pg.locator(".arow:not(.head) button:not([disabled])").count() == 0, "reader: every Stop/Remove button is disabled")
        pg.locator(".arow input[type=checkbox]").first.check()
        s.check(pg.locator(".selbar button.primary").is_disabled(), "reader: Stop N is disabled")
        pg.goto(s.web + "#/connect")
        pg.wait_for_timeout(3000)
        pg.wait_for_selector(".panelbox", timeout=10000)
        s.check("may change every application" in pg.inner_text(".panelbox"), "reader Connect screen says: " + pg.inner_text(".panelbox")[:100])
        # the browser logs the server's expected 403 for /discover as a console error: not a page fault
        s.errors[:] = [e for e in s.errors if "403" not in e]
    finally:
        try: os.killpg(demo.pid, signal.SIGTERM)
        except Exception: pass
    pg.screenshot(path="/tmp/react-connect.png")
    sys.exit(s.finish())
