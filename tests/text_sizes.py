"""Browser test for the text-size rule (Data-Text board, lupa-web #13): everything a person reads is 14 px or more.

It fails when a visible text node (or the visible text of an input or placeholder) has a computed font size under 14 px
and is not marked as a tiny label. A tiny label is an element with the class `tiny` or the attribute `data-tiny`
(12 px, for counts like "57 classes" and key hints like "/"). Put the mark on the element that holds the text, or on an ancestor.

Pages: Home, Code (a line selected), All watches, Requests, Settings (three tabs), Connect, the Menu and the History overlay,
at 1440x900 dark and 390x844 light. Run:  cd tests && LUPA_JAR=/path/lupa-server.jar python3 text_sizes.py
Own ports: server 7761, web 8761 (change with LUPA_TEXT_SERVER_PORT / LUPA_TEXT_WEB_PORT).
To look at an app that already runs: LUPA_TEXT_WEB=http://host:port/ LUPA_TEXT_SERVER=http://host:port LUPA_TEXT_CLASS=some.Class python3 text_sizes.py
"""
import os, sys
from playwright.sync_api import sync_playwright

TOKEN = "admintoken_0123456789"
MIN = 14

FIND = """([min, rootSel]) => {
  const out = []; const root = (rootSel && document.querySelector(rootSel)) || document.body;
  const tiny = (el) => Boolean(el.closest('[data-tiny], .tiny'));
  const shown = (el) => {
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    for (let p = el; p; p = p.parentElement) { if (p.hasAttribute('inert') && false) return false; }
    return true;
  };
  const path = (el) => { const parts = []; for (let p = el; p && parts.length < 3; p = p.parentElement) parts.push(p.tagName.toLowerCase() + (p.className && typeof p.className === 'string' ? '.' + p.className.trim().split(/\\s+/).slice(0, 2).join('.') : '')); return parts.join(' < '); };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.nodeValue.replace(/\\s+/g, ' ').trim();
    const el = n.parentElement;
    if (!text || !el || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'OPTION'].includes(el.tagName)) continue;
    if (!shown(el)) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < min && !tiny(el)) out.push({ size, text: text.slice(0, 40), where: path(el) });
  }
  for (const el of root.querySelectorAll('input, textarea')) {
    if (!shown(el) || !(el.value || el.placeholder) || ['checkbox', 'radio', 'hidden'].includes(el.type)) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < min && !tiny(el)) out.push({ size, text: (el.value || el.placeholder).slice(0, 40), where: path(el) });
  }
  return out;
}"""


def scan(pg, label, failures, seen, root=""):
    found = pg.evaluate(FIND, [MIN, root])
    keys = set()
    for f in found:
        k = (f["size"], f["text"], f["where"])
        if k in keys:
            continue
        keys.add(k)
    for size, text, where in sorted(keys):
        line = "%s: %.1f px %r in %s" % (label, size, text, where)
        if line not in seen:
            seen.add(line)
            failures.append(line)
            print("FAIL " + line)
    if not keys:
        print("PASS %s: no text under %d px outside tiny labels" % (label, MIN))


def tour(pg, base, theme, width, class_name, failures, seen):
    tag = "%dx %s" % (width, theme)
    def go(path, wait):
        pg.goto(base + path)
        pg.reload()
        pg.wait_for_selector(wait, timeout=15000)
        pg.wait_for_timeout(1200)
    go("#/", "main.view h1")
    scan(pg, "Home " + tag, failures, seen)
    go("#/class/" + class_name, ".crow")
    pg.locator(".crow").nth(3).click()
    pg.wait_for_timeout(500)
    scan(pg, "Code " + tag, failures, seen)
    go("#/all", "main.view h1")
    scan(pg, "All watches " + tag, failures, seen)
    go("#/requests", "main.view h1")
    scan(pg, "Requests " + tag, failures, seen)
    go("#/settings", "#settings-page")
    for tab in ["What is hidden", "People", "Your account"]:
        pg.click("button[role=tab]:has-text('%s')" % tab)
        pg.wait_for_timeout(500)
        scan(pg, "Settings / %s %s" % (tab, tag), failures, seen)
    go("#/connect", "main.view h1")
    scan(pg, "Connect " + tag, failures, seen)
    pg.click("button.menubtn")
    pg.wait_for_selector(".menupanel")
    scan(pg, "Menu " + tag, failures, seen, ".menupanel")
    pg.locator(".menuitem:has-text('History')").click()
    pg.wait_for_selector(".hxo-row, .hxo-fail", timeout=10000)
    scan(pg, "History " + tag, failures, seen, ".hxo")


def run(pw, base, server, class_name, failures, seen):
    browser = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for width, height, theme in [(1440, 900, "dark"), (390, 844, "light")]:
        ctx = browser.new_context(viewport={"width": width, "height": height})
        ctx.add_init_script("sessionStorage.setItem('lupa.session','%s');localStorage.setItem('lupa.theme','%s');localStorage.setItem('lupa.server','%s')" % (TOKEN, theme, server))
        pg = ctx.new_page()
        tour(pg, base, theme, width, class_name, failures, seen)
        ctx.close()
    browser.close()


def main():
    failures, seen = [], set()
    live = os.environ.get("LUPA_TEXT_WEB")
    stack = None
    if live:
        base, server, class_name = live, os.environ["LUPA_TEXT_SERVER"], os.environ.get("LUPA_TEXT_CLASS", "demo.OrderService")
    else:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        from harness import Stack
        stack = Stack(int(os.environ.get("LUPA_TEXT_SERVER_PORT", 7761)), int(os.environ.get("LUPA_TEXT_WEB_PORT", 8761))).__enter__()
        base, server, class_name = stack.web, stack.server, "demo.OrderService"
    try:
        if stack:
            run(stack.pw, base, server, class_name, failures, seen)
        else:
            with sync_playwright() as pw:
                run(pw, base, server, class_name, failures, seen)
    finally:
        if stack:
            stack.__exit__(None, None, None)
    print("\n%d place(s) with text under %d px that is not a tiny label" % (len(failures), MIN))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
