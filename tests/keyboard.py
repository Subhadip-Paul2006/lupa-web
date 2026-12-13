# Keyboard flow on the code screen: Tab to the code, move with arrows, select a block, start a watch with Enter.
import re,secrets,sys
from playwright.sync_api import sync_playwright
U=sys.argv[1]; code=sys.argv[2]; pw=secrets.token_urlsafe(12)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg=b.new_page(viewport={"width":1440,"height":900}); errs=[]
    pg.on("console",lambda m: m.type=="error" and errs.append(m.text[:160])); pg.on("pageerror",lambda e: errs.append("PAGEERR "+str(e)[:200]))
    pg.goto(U); pg.wait_for_timeout(800)
    pg.fill("#name","tester"); pg.fill("#password",pw); pg.fill("#setup-code",code)
    pg.click("text=Create account"); pg.wait_for_timeout(2500)
    pg.goto(U+"#/class/demo.OrderService"); pg.wait_for_timeout(2500)
    box=pg.query_selector(".cls .codebox"); box.focus()
    print("focused codebox:",pg.evaluate("document.activeElement.className"))
    for _ in range(8): pg.keyboard.press("ArrowDown")
    pg.keyboard.press("Space"); pg.wait_for_timeout(500)
    for _ in range(3): pg.keyboard.press("Shift+ArrowDown")
    pg.wait_for_timeout(400)
    sel=pg.evaluate("[...document.querySelectorAll('.crow.sel')].map(r=>r.dataset.n)")
    print("selected lines:",sel)
    pg.screenshot(path="/tmp/ws/fix/shots/kb-sel.png"); print("CTL:",pg.inner_text(".linectl").replace("\n"," | "))
    pg.keyboard.press("Enter"); pg.wait_for_timeout(500); print("focus after Enter:",pg.evaluate("document.activeElement.tagName+\" \"+(document.activeElement.placeholder||document.activeElement.textContent||\"\").slice(0,40)")); pg.get_by_role("button",name=re.compile("Watch (line|lines) ")).first.click(); pg.wait_for_timeout(6000)
    print("watch rows:",[x.inner_text().replace("\n"," / ") for x in pg.query_selector_all(".wrow")][:2])
    print("tinted rows:",len(pg.query_selector_all(".crow.watched")))
    pg.screenshot(path="/tmp/ws/fix/shots/kb-watch-dark.png")
    pg.click("#theme") if pg.query_selector("#theme") else None
    pg.wait_for_timeout(500); pg.screenshot(path="/tmp/ws/fix/shots/kb-watch-other.png")
    print("ERR",errs)
    b.close()
