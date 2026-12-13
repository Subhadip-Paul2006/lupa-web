"""Real-server test of the React Requests screen. Needs the server jar, the demo build and vite (see harness.py).
The demo program makes no web requests, so the web requests are posted through the agent sync endpoint, the way an agent reports them."""
import json, sys, time, urllib.request, datetime
from harness import Stack

KEY = "reqtestkey_0123456789"
SERVER = 7621


def sync(requests):
    body = {"agent": "reqtest-agent-1", "app": "demo", "host": "test-host", "pid": 4242, "requests": requests}
    req = urllib.request.Request("http://127.0.0.1:%d/agent/sync" % SERVER, method="POST", data=json.dumps(body).encode(),
                                 headers={"X-Lupa-Agent-Key": KEY, "Content-Type": "application/json"})
    with urllib.request.urlopen(req) as a:
        return json.loads(a.read().decode())


def now(back=0):
    return (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(seconds=back)).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def traffic():
    items = []
    n = [0]

    def add(**kw):
        n[0] += 1
        base = dict(id="t%03d" % n[0], time=now(n[0]), method="GET", path="/orders/1", query="", status=200, ms=12, headers={"accept": "application/json", "host": "shop"})
        base.update(kw)
        items.append(base)
    add(path="/orders/7", query="currency=USD", ms=1400,
        calls=[{"kind": "query", "sql": "select name from items where id = ?", "ms": 40, "at": 5 + i, "rows": 1, "site": "WebDemo.items:41"} for i in range(6)]
              + [{"kind": "update", "sql": "update orders set seen = 1", "ms": 3, "at": 300, "rows": 1}, {"kind": "http", "sql": "GET http://carrier/track", "ms": 90, "at": 400, "rows": 200}],
        logs=[{"ms": 1, "level": "INFO", "logger": "demo.WebDemo", "text": "loading order 7"}, {"ms": 2, "level": "WARN", "logger": "demo.WebDemo", "text": "slow carrier"}])
    add(method="POST", path="/orders", status=201, ms=30, requestBody='{"code":"X1","card":"***"}', requestType="application/json", responseBody='{"ok":true}', responseType="application/json")
    add(path="/missing", status=404, ms=3)
    add(path="/orders/7/pay", query="coupon=BAD", status=500, ms=20, error="java.lang.IllegalStateException", errorMessage="unknown coupon BAD",
        stack="java.lang.IllegalStateException: unknown coupon BAD\n\tat demo.WebDemo.pay(WebDemo.java:88)",
        values=[{"where": "WebDemo.pay", "line": 88, "vars": [["coupon", "BAD"], ["password", "***"]]}, {"where": "WebDemo.handle", "line": 12, "vars": []}],
        logs=[{"ms": 4, "level": "ERROR", "logger": "demo.WebDemo", "text": "coupon BAD is not active"}])
    add(method="DELETE", path="/orders/3", status=204, ms=9)
    for i in range(60):
        add(path="/bulk/%d" % i, ms=5 + i)
    return items


with Stack(server_port=SERVER, web_port=8082, extra_server_args=["--agent-key", KEY]) as s:
    s.sync_ok = False
    time.sleep(1)
    answer = sync(traffic())
    time.sleep(1)
    listed = s.call("/requests?app=demo&limit=500")
    s.check(len(listed) == 65, "server stored the 65 posted requests (got %d)" % len(listed))
    s.sign_in()
    pg = s.page
    pg.click("button[title='Requests this application has served']")
    pg.wait_for_selector(".arow.rrow:not(.head)", timeout=10000)
    s.check(pg.url.endswith("#/requests"), "top bar button opens #/requests")
    s.check(pg.locator("h1").inner_text() == "Requests", "screen title is Requests")
    s.check(pg.locator("text=What clients sent to demo.").count() == 1, "intro text names the application")
    rows = pg.locator(".arow.rrow:not(.head)")
    s.check(rows.count() == 50, "first page shows 50 rows (got %d)" % rows.count())
    s.check("1 to 50 of 65" in pg.locator(".foot").inner_text(), "footer counts 1 to 50 of 65")
    pg.click("text=Next")
    s.check("51 to 65 of 65" in pg.locator(".foot").inner_text(), "next page shows 51 to 65")
    pg.click("text=Previous")
    s.check("1 to 50 of 65" in pg.locator(".foot").inner_text(), "previous page goes back")
    # filters
    pg.click(".frow:has-text('5xx')")
    pg.wait_for_function("document.querySelectorAll('.arow.rrow:not(.head)').length == 1")
    s.check("IllegalStateException" in pg.locator(".arow.rrow:not(.head)").inner_text(), "5xx filter leaves the failed request")
    s.check(pg.locator(".frow[aria-pressed=true]:has-text('5xx')").count() == 1, "5xx filter is pressed")
    pg.click("text=Clear filters >> nth=0")
    pg.wait_for_function("document.querySelectorAll('.arow.rrow:not(.head)').length == 50")
    pg.click(".frow:has-text('POST')")
    pg.wait_for_function("document.querySelectorAll('.arow.rrow:not(.head)').length == 1")
    s.check("POST /orders" in pg.locator(".arow.rrow:not(.head)").inner_text(), "method filter POST")
    pg.click(".frow:has-text('POST')")
    pg.wait_for_function("document.querySelectorAll('.arow.rrow:not(.head)').length == 50")
    pg.click(".frow:has-text('Ended in an exception')")
    pg.wait_for_function("document.querySelectorAll('.arow.rrow:not(.head)').length == 1")
    pg.click(".frow:has-text('Ended in an exception')")
    pg.wait_for_function("document.querySelectorAll('.arow.rrow:not(.head)').length == 50")
    pg.fill("input[aria-label='Search requests']", "/orders/7")
    pg.wait_for_function("document.querySelectorAll('.arow.rrow:not(.head)').length == 2")
    s.check(True, "search narrows the list to 2 rows")
    pg.fill("input[aria-label='Search requests']", "nothing-like-this")
    pg.wait_for_selector("text=No request matches these filters.")
    s.check(True, "empty search shows the no-match text")
    pg.click(".list >> text=Clear filters")
    pg.wait_for_function("document.querySelectorAll('.arow.rrow:not(.head)').length == 50")
    s.check(pg.input_value("input[aria-label='Search requests']") == "", "clearing filters empties the search box")
    # open the failed request
    pg.click(".frow:has-text('5xx')")
    pg.wait_for_function("document.querySelectorAll('.arow.rrow:not(.head)').length == 1")
    pg.click(".arow.rrow:not(.head)")
    pg.wait_for_selector(".rtabs")
    s.check(pg.locator("h1").inner_text() == "GET /orders/7/pay", "row opens its detail")
    s.check("It failed with IllegalStateException: unknown coupon BAD. The client got 500." in pg.locator(".rsummary").inner_text(), "summary says what happened")
    s.check(pg.locator(".rtab[aria-selected=true]").inner_text().startswith("Flow"), "first tab is Flow")
    s.check("coupon BAD is not active" in pg.locator(".rflow").inner_text(), "flow shows the log line")
    for tab, expect in [("Request", "Never stored"), ("Response", "No response body was stored."), ("Logs 1", "coupon BAD is not active"),
                        ("Values at the error 2", "masked"), ("Stack", "WebDemo.java:88")]:
        pg.click(".rtab:has-text('%s')" % tab)
        s.check(expect in pg.locator("section.list").inner_text(), "tab %s shows %r" % (tab, expect))
    pg.click(".rtab:has-text('Values at the error')")
    pg.click(".rframe >> nth=1")
    s.check("Frame 1: WebDemo.handle" in pg.locator(".rvars").inner_text(), "second frame can be picked")
    pg.click("button:has-text('Pick, keep it longer')")
    pg.wait_for_selector("button:has-text('Unpick')")
    s.check("Until you unpick it" in pg.locator(".rstrip").inner_text(), "pick keeps the request longer")
    pg.click("button:has-text('Unpick')")
    pg.wait_for_selector("button:has-text('Pick, keep it longer')")
    pg.click("button:has-text('Back to requests')")
    pg.wait_for_selector(".arow.rrow:not(.head)")
    # the slow request with database calls and N+1
    pg.click(".filters >> text=Clear filters")
    pg.wait_for_function("document.querySelectorAll('.arow.rrow:not(.head)').length == 50")
    pg.fill("input[aria-label='Search requests']", "currency=USD")
    pg.wait_for_function("document.querySelectorAll('.arow.rrow:not(.head)').length == 1")
    pg.click(".arow.rrow:has-text('/orders/7?currency=USD')")
    pg.wait_for_selector(".rtabs")
    s.check("One query ran 6 times" in pg.locator(".rsummary").inner_text(), "summary names the one-by-one query")
    pg.click(".rsummary .link:has-text('Database') >> nth=0")
    s.check("The same query ran 6 times in this one request" in pg.locator("section.list").inner_text(), "database tab warns about N+1")
    pg.click(".rtab:has-text('Request')")
    s.check("currency=USD" in pg.locator("section.list").inner_text(), "request tab shows the query string")
    pg.click("button:has-text('Newer')") if not pg.locator("button:has-text('Newer')").is_disabled() else None
    pg.click("button:has-text('Back to requests')")
    # queries panel, limits panel, banner
    pg.click(".rreplay:has-text('Database queries of demo') button:has-text('Show')")
    pg.wait_for_selector(".rquery")
    s.check("select name from items where id = ?" in pg.locator(".rquery").first.inner_text(), "queries panel lists the query")
    s.check(pg.locator("input[aria-label='Requests stored per minute']").count() == 1, "limits panel is shown")
    s.check(pg.locator("button:has-text('Stop storing')").count() == 1, "banner offers Stop storing")
    pg.click("button:has-text('Stop storing')")
    pg.wait_for_selector("button:has-text('Start storing requests')")
    pg.click("button:has-text('Start storing requests')")
    pg.wait_for_selector("button:has-text('Stop storing')")
    s.check(True, "storing can be stopped and started again")
    # trace the next one: arm, then the agent reports the request with a trace
    pg.fill("input[aria-label='Search requests']", "currency=USD")
    pg.wait_for_function("document.querySelectorAll('.arow.rrow:not(.head)').length == 1")
    pg.click(".arow.rrow:has-text('/orders/7?currency=USD')")
    pg.wait_for_selector(".rtabs")
    pg.click("button:has-text('Trace the next one like this')")
    pg.wait_for_selector(".rtracebar:has-text('Waiting for the next GET /orders/{id}')")
    s.check(True, "trace banner shows the waiting text")
    cmd = s.call("/requests/trace?app=demo")
    sync([dict(id="tr1", time=now(), method="GET", path="/orders/7", query="", status=200, ms=50, headers={},
               trace={"id": cmd["id"], "mode": "tree", "endpoint": cmd["endpoint"], "nodes": [[0, "demo.WebDemo", "order", 10, 20, 0, 40], [1, "demo.Repo", "load", 5, 9, 0, 30]]})])
    pg.wait_for_selector(".rtracebar button:has-text('Open the trace')", timeout=15000)
    s.check(True, "trace poll noticed the captured request")
    pg.click("button:has-text('Open the trace')")
    pg.wait_for_selector(".rnode")
    s.check(pg.locator(".rnode").count() == 2 and "WebDemo.order" in pg.locator(".rtrace").inner_text(), "trace tab shows the call tree")
    s.check(pg.locator(".rtab[aria-selected=true]").inner_text() == "Trace", "Trace tab is selected")
    pg.click("button:has-text('Back to requests')")
    s.check(True, "back to the list")
    # advanced panels (replay and check) with no test environment listed
    pg.goto(s.web + "?advanced#/requests")
    pg.wait_for_selector(".arow.rrow:not(.head)")
    s.check(pg.locator("text=Check a fix against real failures").count() == 1, "?advanced shows the check panel")
    s.check(pg.locator(".rreplay:has-text('Check a fix') .note").count() == 1, "check panel says no test environment is listed")
    pg.click(".rreplay:has-text('Check a fix') button:has-text('Add one')")
    pg.fill("label:has-text('Name') input", "staging")
    pg.fill("label:has-text('Address') input", "http://127.0.0.1:9")
    pg.click("text=This is a test environment, not production")
    pg.click("button:has-text('Add test environment')")
    pg.wait_for_selector("select[aria-label='Test environment']", timeout=10000)
    s.check(True, "a test environment can be added and then picked")
    pg.fill("input[aria-label='Search requests']", "/missing")
    pg.wait_for_function("document.querySelectorAll('.arow.rrow:not(.head)').length == 1")
    pg.click(".arow.rrow:has-text('/missing')")
    pg.wait_for_selector("text=Send this request again")
    s.check(pg.locator("button:has-text('Send again')").count() == 1, "replay panel shows in the detail")
sys.exit(s.finish())
