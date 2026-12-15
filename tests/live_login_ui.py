"""라이브 앱에서 「로그인 포함 브라우저 작업」을 실행해 증명한다.

공개 앱에서 「이 사이트는 내 로그인이 필요해요」를 켜고 아이디·비밀번호를 넣어
실제 사이트에 로그인 → 보안 영역 확인 → 스크린샷까지 앱 화면에서 확인한다.
(데모 사이트의 공개 테스트 계정을 사용한다: tomsmith / SuperSecretPassword!)
"""
import json
import os
import time

from playwright.sync_api import sync_playwright

LIVE = "https://wewinjps.github.io/captain-command/"
SHOTS = "/workspace/captain-browser-proof/live"
os.makedirs(SHOTS, exist_ok=True)

with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 1100}, locale="ko-KR", service_workers="block")
    page = ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))

    page.goto(LIVE + "?noboot=1&nogate=1", wait_until="load")
    page.wait_for_timeout(1200)
    page.select_option("#langSelect", "ko")
    page.wait_for_timeout(300)

    page.fill("#browserUrl", "https://the-internet.herokuapp.com/login")
    page.fill("#browserGoal", "내 계정으로 로그인해서 보안 영역에 들어간 뒤 안내 문구를 수집하고 스크린샷 저장")
    page.check("#browserLoginOn")
    page.wait_for_timeout(200)
    page.fill("#browserLoginUser", "tomsmith")
    page.fill("#browserLoginPass", "SuperSecretPassword!")
    page.evaluate("() => document.getElementById('browser').scrollIntoView()")
    page.wait_for_timeout(300)

    t0 = time.time()
    page.click("#browserRunBtn")
    done = None
    while time.time() - t0 < 300:
        page.wait_for_timeout(2000)
        meta = page.inner_text("#browserMeta")
        if "완료" in meta or "막힘" in meta or "실패" in meta:
            done = meta
            break
    page.wait_for_timeout(3000)
    page.evaluate("() => document.getElementById('browser').scrollIntoView()")
    page.wait_for_timeout(400)
    page.screenshot(path=os.path.join(SHOTS, "final-live-login.png"), full_page=False)
    page.evaluate("() => document.getElementById('browserShots').scrollIntoView({block:'center'})")
    page.wait_for_timeout(700)
    page.screenshot(path=os.path.join(SHOTS, "final-live-login-shots.png"), full_page=False)

    out = {
        "meta": done,
        "seconds": round(time.time() - t0, 1),
        "data": page.inner_text("#browserData")[:300].replace("\n", " | "),
        "shots_loaded": page.evaluate(
            "() => Array.from(document.querySelectorAll('#browserShots img')).map(i => i.naturalWidth > 0)"),
        "password_field_cleared": page.input_value("#browserLoginPass") == "",
        "errors": errs[:3],
    }
    print(json.dumps(out, ensure_ascii=False, indent=1))
    ctx.close()
    b.close()
