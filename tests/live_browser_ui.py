"""라이브 앱에서 「🖥 브라우저 작업」을 실제로 실행해 끝까지 확인한다.

1) 공개 앱(https://wewinjps.github.io/captain-command/)을 연다
2) 브라우저 작업 탭에 주소·목표를 넣고 「브라우저로 실행」을 누른다
3) AI 계획 → 실행기 → 진행률 → 결과(수집 데이터·스크린샷)까지 화면에서 확인한다
4) 걸린 시간을 잰다 (POST부터 완료까지)

사용: LD_LIBRARY_PATH=... python3 tests/live_browser_ui.py
"""
import json
import os
import sys
import time

from playwright.sync_api import sync_playwright

LIVE = "https://wewinjps.github.io/captain-command/"
SHOTS = "/workspace/captain-browser-proof/live"
os.makedirs(SHOTS, exist_ok=True)

URL = sys.argv[1] if len(sys.argv) > 1 else "https://news.ycombinator.com/"
GOAL = sys.argv[2] if len(sys.argv) > 2 else "첫 화면의 상위 기사 제목 5개를 뽑고 스크린샷 저장"

result = {"ok": False}

with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 1000}, locale="ko-KR",
                        service_workers="block")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    page.goto(LIVE + "?noboot=1&nogate=1", wait_until="load")
    page.wait_for_timeout(1000)
    page.select_option("#langSelect", "ko")
    page.wait_for_timeout(300)

    page.fill("#browserUrl", URL)
    page.fill("#browserGoal", GOAL)
    page.evaluate("() => document.getElementById('browser').scrollIntoView()")
    page.wait_for_timeout(300)

    t0 = time.time()
    page.click("#browserRunBtn")
    final = None
    while time.time() - t0 < 300:
        page.wait_for_timeout(2000)
        meta = page.inner_text("#browserMeta")
        line = page.inner_text("#browserStatusLine")
        print(f"  [{time.time()-t0:6.1f}s] meta={meta!r} line={line!r}")
        shots = page.locator("#browserShots img").count()
        if shots and ("완료" in meta or "막힘" in meta or "실패" in meta):
            final = {"meta": meta, "line": line, "shots": shots}
            break

    page.wait_for_timeout(2500)          # 이미지 로딩 시간
    total = time.time() - t0
    page.evaluate("() => document.getElementById('browser').scrollIntoView()")
    page.wait_for_timeout(400)
    page.screenshot(path=os.path.join(SHOTS, "live-app-browser-task.png"), full_page=False)
    page.evaluate("() => document.getElementById('browserShots').scrollIntoView()")
    page.wait_for_timeout(600)
    page.screenshot(path=os.path.join(SHOTS, "live-app-browser-shots.png"), full_page=False)

    data_text = page.inner_text("#browserData")[:800]
    step_items = page.locator("#browserSteps li").count()
    imgs = page.locator("#browserShots img").count()
    loaded = page.evaluate("() => Array.from(document.querySelectorAll('#browserShots img')).map(i => i.naturalWidth > 0)")

    result = {
        "ok": bool(final) and imgs > 0 and all(loaded or [False]),
        "meta": (final or {}).get("meta", ""),
        "status_line": (final or {}).get("line", ""),
        "steps_rendered": step_items,
        "images": imgs,
        "images_loaded": loaded,
        "data_preview": data_text.replace("\n", " | ")[:400],
        "seconds_post_to_done": round(total, 1),
        "page_errors": errors[:3],
    }
    ctx.close()
    b.close()

print(json.dumps(result, ensure_ascii=False, indent=1))
