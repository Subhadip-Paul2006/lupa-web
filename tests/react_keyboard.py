"""Real-server test of the React web app: keyboard selection, watch start, captured values.
Usage: python3 tests/react_keyboard.py <build-dir-with-lupa-server.jar-and-demo> [sources-dir]"""
import json, os, signal, subprocess, sys, time, shutil, tempfile, urllib.request
from playwright.sync_api import sync_playwright

BUILD = os.path.abspath(sys.argv[1])
JAR = os.environ.get("LUPA_JAR", BUILD + "/lupa-server.jar")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOKEN = "admintoken_0123456789"
SERVER_PORT, WEB_PORT = 7612, 8081
SOURCES = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else BUILD + "/../../lupa-examples/plain-demo/src"
data = tempfile.mkdtemp(prefix="lupa-react-")
pids = []

def spawn(cmd, **kw):
    p = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True, **kw)
    pids.append(p.pid)
    return p

def call(path, method="GET", body=None):
    req = urllib.request.Request("http://127.0.0.1:%d%s" % (SERVER_PORT, path), method=method,
                                 data=json.dumps(body).encode() if body else None,
                                 headers={"Authorization": "Bearer " + TOKEN, "Content-Type": "application/json"})
    with urllib.request.urlopen(req) as a:
        return json.loads(a.read().decode() or "null")

failures = []
def check(ok, what):
    print(("PASS " if ok else "FAIL ") + what)
    if not ok: failures.append(what)

try:
    spawn(["java", "-jar", JAR, "--port", str(SERVER_PORT), "--data", data, "--user", "admin:" + TOKEN, "--sources", SOURCES, "--allow-origin", "http://127.0.0.1:%d" % WEB_PORT])
    demo = spawn(["java", "-cp", BUILD + "/demo", "demo.DemoApp"])
    env = dict(os.environ, LUPA_SERVER="http://127.0.0.1:9")   # the page is NOT proxied: every call is cross-origin
    spawn(["npx", "vite", "--host", "127.0.0.1", "--port", str(WEB_PORT), "--strictPort"], cwd=ROOT + "/apps/web", env=env)
    time.sleep(6)
    found = call("/discover")
    mine = [x for x in found["processes"] if x["pid"] == demo.pid]
    check(bool(mine), "demo program found by the server")
    call("/discover", "POST", {"pid": demo.pid, "app": "demo", **({"host": mine[0]["host"]} if mine and mine[0].get("host") else {})})
    time.sleep(3)

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        pg = browser.new_page(viewport={"width": 1440, "height": 900})
        pg.add_init_script("localStorage.setItem('lupa.server', 'http://127.0.0.1:%d')" % SERVER_PORT)   # the page and the server are on different addresses
        errors = []
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errors.append("pageerror " + str(e)))
        pg.goto("http://127.0.0.1:%d/" % WEB_PORT)
        pg.wait_for_selector("text=Use an access token instead")
        check(pg.locator("input[aria-label='Lupa server address']").count() == 1, "the sign-in asks for the server address")
        pg.click("summary")
        pg.fill("input[autocomplete=off][type=password]", TOKEN)
        pg.click("text=Sign in with the token")
        pg.wait_for_selector("header.top", timeout=10000)
        try: pg.wait_for_function("document.querySelector('button.health') && document.querySelector('button.health').innerText.startsWith('1 program')", timeout=15000)
        except Exception: pass
        check(pg.inner_text("button.health").strip() == "1 program connected", "top bar says 1 program connected (" + pg.inner_text("button.health").strip() + ")")
        pg.goto("http://127.0.0.1:%d/#/class/demo.OrderService" % WEB_PORT)
        pg.wait_for_selector(".crow", timeout=15000)
        pg.focus(".codebox")
        for _ in range(8): pg.keyboard.press("ArrowDown")
        pg.keyboard.press(" ")
        for _ in range(3): pg.keyboard.press("Shift+ArrowDown")
        selected = pg.eval_on_selector_all(".crow.sel", "els => els.map(e => Number(e.dataset.n))")
        check(selected == [9, 10, 11, 12], "lines 9 to 12 selected by keys: %s" % selected)
        check("Lines 9 to 12 are selected." in pg.inner_text(".linectl"), "watch question says Lines 9 to 12 are selected")
        pg.keyboard.press("Enter")
        pg.wait_for_timeout(300)
        check(pg.evaluate("document.activeElement.placeholder") == "x == 0", "Enter moved focus to the Only when field")
        pg.keyboard.press("Enter")
        pg.wait_for_timeout(1500)
        check(pg.locator(".crow.watched").count() == 4, "4 rows tinted as watched: %d" % pg.locator(".crow.watched").count())
        check("/p" in pg.url.split("class/")[1] and (pg.locator(".waiting").count() > 0 or pg.locator(".stepper").count() > 0), "the new watch is open (" + pg.url.split("#")[1] + ")")
        try:
            pg.wait_for_selector(".stepper b", timeout=30000)
            text = pg.inner_text(".stepper b")
            check(text.startswith("Run ") and " of " in text, "stepper says '%s'" % text)
            check(pg.locator(".panel.runs").count() == 1 and "Runs through lines 9–12" in pg.inner_text(".panel.runs"), "runs panel for the block is shown")
            check(pg.locator(".crow.ran").count() > 0, "lines that ran are marked: %d" % pg.locator(".crow.ran").count())
            pg.keyboard.press("Escape")
        except Exception as failure:
            check(False, "a capture arrived and was shown: %s" % str(failure)[:80])
        pg.screenshot(path="/tmp/react-shot.png")
        pg.goto("http://127.0.0.1:%d/#/class/demo.OrderService" % WEB_PORT)
        pg.wait_for_selector(".crow", timeout=15000)
        pg.focus(".codebox")
        for _ in range(16): pg.keyboard.press("ArrowDown")
        pg.keyboard.press(" "); pg.keyboard.press("Enter"); pg.wait_for_timeout(300); pg.keyboard.press("Enter")
        pg.wait_for_timeout(1500)
        rows = pg.locator(".rail .wrow")
        check(rows.count() >= 2, "two watches are listed in the rail: %d" % rows.count())
        for i in range(rows.count()):
            rows.nth(i).click(); pg.wait_for_timeout(600)
        pg.wait_for_timeout(1500)
        check(pg.locator(".codebox").count() == 1, "page still shows the code after switching watches")
        check("Recent classes" in pg.inner_text(".rail") and pg.locator(".rail .seg").count() == 1, "rail has Recent classes and the Mine/Everyone toggle")
        check(pg.locator(".badge").count() >= 1, "source note over the code: " + (pg.inner_text(".badge").strip()[:60] if pg.locator(".badge").count() else ""))
        check(not errors, "no console or page errors %s" % errors[:3])
        browser.close()
finally:
    for pid in pids:
        try: os.killpg(pid, signal.SIGTERM)
        except Exception: pass
    shutil.rmtree(data, ignore_errors=True)
sys.exit(1 if failures else 0)
