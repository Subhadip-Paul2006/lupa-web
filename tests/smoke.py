import sys
from harness import Stack
with Stack(7625, 8085) as s:
    s.sign_in()
    s.check(s.page.locator("button:text-is('+ Connect')").count() == 1, "top bar has + Connect")
    s.check(s.page.locator("button:text-is('Requests')").count() == 1, "top bar has Requests")
sys.exit(s.finish())
