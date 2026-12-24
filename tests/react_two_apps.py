"""Two applications that run the same class: a class opens in the application that was chosen, and its address says which one.

    LUPA_BUILD=../lupa/build LUPA_JAR=../lupa/build/lupa-server.jar LUPA_SOURCES=../lupa-examples/plain-demo/src python3 tests/react_two_apps.py
"""
import sys, time
from harness import BUILD, TOKEN, Stack

with Stack(server_port=7671, web_port=8171) as s:
    other = s._spawn(["java", "-cp", BUILD + "/demo", "demo.DemoApp"])
    time.sleep(2)
    found = [p for p in s.call("/discover")["processes"] if p["pid"] == other.pid]
    body = {"pid": other.pid, "app": "second"}
    if found and found[0].get("host"):
        body["host"] = found[0]["host"]
    s.call("/discover", "POST", body)
    time.sleep(4)
    watch = s.call("/probes", "POST", {"app": "demo", "kind": "line", "class": "demo.OrderService", "line": 17})["id"]
    s.sign_in()
    pg = s.page
    chip = lambda page: page.inner_text(".hostchip").split()[0]

    pg.goto(s.web + "#/class/demo.OrderService?app=second")
    pg.wait_for_selector(".crow", timeout=15000); pg.wait_for_timeout(2500)
    s.check(chip(pg) == "second" and pg.url.endswith("?app=second"), "an address with an application opens that one, though another has a watch on the class")

    pg.keyboard.press("/"); pg.locator('#find').fill("demo.CouponService"); pg.wait_for_timeout(1500); pg.keyboard.press("Enter")
    pg.wait_for_function("location.hash.includes('CouponService')", timeout=8000); pg.wait_for_timeout(2500)
    s.check(pg.url.endswith("#/class/demo.CouponService?app=second"), "a class opened from the search keeps the chosen application: " + pg.url.split("#")[-1])
    pg.keyboard.press("/"); pg.locator('#find').fill("demo.OrderService"); pg.wait_for_timeout(1500); pg.keyboard.press("Enter")
    pg.wait_for_function("location.hash.includes('OrderService')", timeout=8000); pg.wait_for_timeout(2500)
    s.check(chip(pg) == "second" and "app=second" in pg.url, "so does the class that the other application has a watch on")

    colleague = s.browser.new_context(viewport={"width": 1440, "height": 900}).new_page()
    colleague.add_init_script("localStorage.setItem('lupa.server', '%s'); sessionStorage.setItem('lupa.session', '%s')" % (s.server, TOKEN))
    colleague.goto(pg.url); colleague.wait_for_selector(".crow", timeout=15000); colleague.wait_for_timeout(2500)
    s.check(chip(colleague) == "second", "the same address opens the same application for somebody else: " + chip(colleague) + " " + colleague.url.split("#")[-1] + " from " + pg.url.split("#")[-1])

    pg.goto(s.web + "#/class/demo.OrderService/" + watch); pg.wait_for_timeout(3000)
    s.check(chip(pg) == "demo" and pg.url.endswith(watch + "?app=demo"), "an old address of a watch opens its application and is completed")
    pg.goto(s.web + "#/class/demo.OrderService?app=gone"); pg.wait_for_timeout(3000)
    s.check("gone of this address is not connected" in pg.locator("body").inner_text(), "an application that is not connected is named")
sys.exit(s.finish())
