"""Real-browser test of the shell parts of the real-data round: the Hide question (Data-Confirm), the read-only states
that live in the shell, code and values files (Data-Read-only), and the Menu focus trap on a phone-width screen.
The History overlay and the Menu are covered in react_settings.py. Run:
    cd tests && LUPA_JAR=/path/lupa-server.jar python3 react_shell.py     (server port 7760, web port 8760; change with SHELL_SERVER_PORT / SHELL_WEB_PORT)
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, READER

with Stack(int(os.environ.get("SHELL_SERVER_PORT", 7760)), int(os.environ.get("SHELL_WEB_PORT", 8760))) as s:
    s.sign_in()
    pg = s.page
    probe = s.call("/probes", "POST", {"kind": "line", "app": "demo", "class": "demo.OrderService", "line": 9, "expr": [], "ttl": 600})["id"]
    pg.goto(s.web + "#/class/demo.OrderService/" + probe)
    pg.wait_for_selector(".crow", timeout=15000)
    pg.wait_for_selector(".thide", state="attached", timeout=40000)
    pg.click("button:has-text('Open all')")
    def hover_hide():
        for _ in range(10):
            if not pg.locator(".trow:visible").count() and pg.locator("button:has-text('Open all')").count():
                pg.click("button:has-text('Open all')")
            rows = pg.locator(".trow:visible")
            for i in range(rows.count()):
                rows.nth(i).evaluate("el => el.scrollIntoView({ block: 'center' })")
                rows.nth(i).hover(timeout=5000)
                if pg.locator(".thide:visible").count():
                    return pg.locator(".thide:visible").first
            pg.wait_for_timeout(300)
        raise AssertionError("no Hide control became visible")
    def reopen():
        hover_hide().click()
        pg.wait_for_selector(".confirmbox")
    opener = hover_hide()
    name = opener.get_attribute("aria-label").replace("Hide ", "")
    opener.click()
    pg.wait_for_selector(".confirmbox")
    box = pg.locator(".confirmbox")
    s.check(box.get_attribute("role") == "alertdialog" and box.get_attribute("aria-modal") == "true", "Hide asks in a dialog (alertdialog, modal), not window.confirm")
    s.check(box.locator("b").inner_text() == 'Hide every value called "%s"?' % name, "title names the value: %r" % box.locator("b").inner_text())
    s.check(box.locator("p").first.inner_text() == 'Every variable or field called "%s" shows as *** in new captures, in every application. Earlier captures keep what they held. You can take the name off again in Settings.' % name, "body copy is the board's")
    s.check(box.locator("button").all_inner_texts() == ["Keep showing it", "Hide it everywhere"] and "Esc cancels" in box.inner_text(), "buttons: Keep showing it, Hide it everywhere, and Esc cancels")
    s.check(pg.evaluate("document.activeElement.textContent") == "Keep showing it", "Keep showing it has the focus at open")
    s.check(pg.evaluate("getComputedStyle(document.activeElement).outlineColor") != "" and pg.evaluate("parseFloat(getComputedStyle(document.activeElement).outlineWidth)") == 2, "the focused button has the 2 px ring")
    size = box.bounding_box()
    s.check(abs(size["width"] - 420) < 1, "the dialog is 420 wide: %.0f" % size["width"])
    pg.keyboard.press("Tab"); pg.keyboard.press("Tab")
    s.check(pg.evaluate("document.activeElement.textContent") == "Keep showing it", "Tab cycles the two buttons only")
    pg.keyboard.press("Escape")
    s.check(pg.locator(".confirmbox").count() == 0 and pg.evaluate("document.activeElement.classList.contains('thide') || Boolean(document.activeElement.closest('[data-vrow]'))"), "Esc keeps and the focus returns to the Hide control (or its row when the control is drawn only on hover)")
    reopen()
    pg.mouse.click(10, 10)
    s.check(pg.locator(".confirmbox").count() == 0, "a click on the scrim keeps")
    reopen()
    pg.click(".confirmbox >> text=Keep showing it")
    s.check(pg.locator(".confirmbox").count() == 0, "Keep showing it keeps")
    rules_before = s.call("/settings/masking")
    # failure: nothing is saved, the main button says Try again and has the focus
    pg.route("**/settings/masking", lambda r: r.abort() if r.request.method == "POST" else r.continue_())
    reopen()
    pg.click(".confirmbox button.primary")
    pg.wait_for_selector(".confirmerr")
    s.check(pg.inner_text(".confirmerr") == "Could not save. Nothing was hidden. Check the server and try again.", "failure line: %r" % pg.inner_text(".confirmerr"))
    s.check(pg.inner_text(".confirmbox button.primary") == "Try again" and pg.evaluate("document.activeElement.textContent") == "Try again", "failure: the main button says Try again and has the focus")
    s.check(s.call("/settings/masking")["names"] == rules_before["names"], "failure: nothing was hidden on the server")
    pg.unroute("**/settings/masking")
    # saving: both off, the main button says Hiding...
    def slow(route):
        if route.request.method == "POST":
            pg.wait_for_timeout(1500)
        route.continue_()
    pg.route("**/settings/masking", slow)
    pg.click(".confirmbox button.primary")
    pg.wait_for_selector(".confirmbox button.saving")
    s.check(pg.inner_text(".confirmbox button.primary") == "Hiding..." and all(b.is_disabled() for b in pg.locator(".confirmbox button").all()), "saving: both buttons off, the main one says Hiding...")
    pg.wait_for_function("!document.querySelector('.confirmbox')", timeout=10000)
    pg.unroute("**/settings/masking")
    s.check(name in s.call("/settings/masking")["names"], "Hide it everywhere hides the name on the server")
    s.check(pg.evaluate("document.querySelector('#root').hasAttribute('inert')") is False, "the page is live again after the dialog")

    # ---- read-only user ----
    pg.context.clear_cookies()
    pg.goto(s.web)
    pg.evaluate("localStorage.clear(); sessionStorage.clear(); localStorage.setItem('lupa.server', '%s')" % s.server)
    s.sign_in(READER)
    s.check(pg.locator(".lookpill").inner_text() == "Can only look" and pg.evaluate("parseFloat(getComputedStyle(document.querySelector('.lookpill')).fontSize)") >= 14, "top bar pill: Can only look, 14 px")
    pg.goto(s.web + "#/class/demo.OrderService/" + probe)
    pg.wait_for_selector(".crow", timeout=15000)
    pg.wait_for_selector(".thide", state="attached", timeout=40000)
    pg.click("button:has-text('Open all')")
    off = hover_hide()
    s.check(off.get_attribute("aria-disabled") == "true" and off.get_attribute("aria-describedby") and off.is_visible() is not None, "Values: Hide is on the screen, aria-disabled, with a described reason")
    reason_id = off.get_attribute("aria-describedby")
    s.check(pg.inner_text("#" + pg.evaluate("CSS.escape('%s')" % reason_id)) == "Hiding a name needs the role Can look and change watches.", "Values: the reason text is the board's")
    s.check(off.evaluate("e => getComputedStyle(e).borderStyle") == "dashed" and off.locator("svg.lockicon").count() == 1, "an off control has a dashed edge and a lock icon")
    off.focus()
    s.check(pg.evaluate("document.activeElement.classList.contains('thide')"), "an off control still takes the keyboard focus")
    off.click(force=True)
    s.check("Hiding a name needs the role Can look and change watches." in pg.locator(".offpop").inner_text() and pg.locator(".confirmbox").count() == 0, "pressing it shows the reason and does nothing else")
    pg.keyboard.press("Escape")
    pg.locator(".crow[data-n='12']").click()
    pg.wait_for_selector(".linectl.lookonly")
    pop = pg.inner_text(".linectl.lookonly")
    s.check(pop.startswith("You can only look\nStarting a watch needs the role Can look and change watches. Ask an administrator."), "a click on a line: the pop-up says: %r" % pop[:120])
    s.check(pg.locator(".linectl.lookonly button.offctl[aria-disabled=true]").count() == 1, "the start button stays, drawn off")
    s.errors = [e for e in s.errors if "ERR_FAILED" not in e]   # the aborted save of the failure case
    s.finish_code = s.finish()
sys.exit(s.finish_code)
