"""모바일(430×932)에서 「브라우저 작업」 탭이 깨지지 않는지 확인한다."""
import os

from playwright.sync_api import sync_playwright

LIVE = "https://wewinjps.github.io/captain-command/"
SHOTS = "/workspace/captain-browser-proof/live"
os.makedirs(SHOTS, exist_ok=True)

with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 430, "height": 932}, locale="ko-KR", service_workers="block")
    page = ctx.new_page()
    page.goto(LIVE + "?noboot=1&nogate=1", wait_until="load")
    page.wait_for_timeout(1200)
    page.select_option("#langSelect", "ko")
    page.wait_for_timeout(300)
    page.evaluate("() => document.getElementById('browser').scrollIntoView()")
    page.wait_for_timeout(600)
    w = page.evaluate("() => document.documentElement.scrollWidth")
    print("scrollWidth:", w, "viewport: 430")
    print("run button visible:", page.locator("#browserRunBtn").is_visible())
    page.screenshot(path=os.path.join(SHOTS, "live-mobile-browser.png"), full_page=False)
    page.evaluate("() => document.getElementById('browserGoal').scrollIntoView({block:'center'})")
    page.wait_for_timeout(400)
    page.screenshot(path=os.path.join(SHOTS, "live-mobile-browser2.png"), full_page=False)
    ctx.close()
    b.close()
print("saved", SHOTS)
