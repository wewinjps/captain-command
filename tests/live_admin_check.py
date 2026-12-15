#!/usr/bin/env python3
"""캡틴 AI — 관리자 모드(?adm=1) · 대표님 전용 Pro 키 실측 검증 (Playwright)

로컬: python3 tests/live_admin_check.py            # 저장소를 http://127.0.0.1:8099 로 띄워 검증
라이브: python3 tests/live_admin_check.py --live    # https://wewinjps.github.io/captain-command/

환경변수(저장소에 값을 남기지 않는다)
  CPT_ADMIN_PIN   관리자 6자리 PIN (필수 — 없으면 관리자 검증은 건너뛴다)
  CPT_TEST_KEY    tools/issue_key.py 로 발급한 실제 활성키 (선택 — 있으면 플랜·유료 판정까지 검증)

검증 항목
  A. 일반 주소: 관리자 UI(DOM·문구) 0건 · 크레딧 5 · 콘솔 오류 0 · 소스에 PIN 원문 0건
  B. ?adm=1: 잠금 화면이 뜨고, 틀린 PIN 은 차단, 5회 오입력은 15분 잠금
  C. ?adm=1 + 맞는 PIN: 👑 배지 · 크레딧 ∞ · 5일 체험 잠금 해제 · 자가진단/엔진 상태 · 콘솔 오류 0
  D. 활성키 등록: PRO 플랜 기록 · 브라우저 작업 '유료' 판정(체험 3회 제한 해제)
"""
import argparse
import http.server
import os
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "browser")
os.makedirs(SHOTS, exist_ok=True)

PIN = os.environ.get("CPT_ADMIN_PIN", "").strip()
KEY = os.environ.get("CPT_TEST_KEY", "").strip()

results = []


def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + ((" — " + str(detail)) if detail else ""))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass


class Server(socketserver.TCPServer):
    allow_reuse_address = True


def serve(port):
    httpd = Server(("127.0.0.1", port), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def wrong_pin(pin):
    """PIN 과 겹치지 않는 6자리(끝자리만 바꾼 값)"""
    return (pin[:5] + str((int(pin[5]) + 1) % 10)) if pin else "000000"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true")
    ap.add_argument("--port", type=int, default=8099)
    args = ap.parse_args()

    base = "https://wewinjps.github.io/captain-command/" if args.live else f"http://127.0.0.1:{args.port}/"
    httpd = None if args.live else serve(args.port)
    errors = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-sandbox"])

        def new_ctx():
            ctx = browser.new_context(viewport={"width": 1280, "height": 900}, locale="ko-KR",
                                      service_workers="block",
                                      permissions=["clipboard-read", "clipboard-write"])
            page = ctx.new_page()
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            return ctx, page

        # ── A) 일반 주소 — 관리자 흔적 0건 ──────────────────────────
        ctx, page = new_ctx()
        page.goto(base, wait_until="load")
        page.wait_for_timeout(1200)
        check("general.credits-5", page.inner_text("#creditCount") == "5", page.inner_text("#creditCount"))
        check("general.no-admin-dom", page.evaluate("() => document.querySelectorAll('#admChip,#admLock,#admPanel,#admStyle').length") == 0)
        check("general.no-admin-ids", page.evaluate(
            "() => Array.prototype.filter.call(document.querySelectorAll('[id]'), e => /^adm/i.test(e.id)).length") == 0)
        body_text = page.inner_text("body")
        check("general.no-admin-text", ("관리자 모드" not in body_text) and ("👑" not in body_text))
        check("general.no-admin-css", page.evaluate(
            "() => Array.prototype.some.call(document.querySelectorAll('style,link'), e => (e.textContent || e.href || '').indexOf('adm-lock') >= 0)") is False)
        page.screenshot(path=os.path.join(SHOTS, "admin-general.png"))

        # ── A-2) 배포 소스에 PIN 원문이 없는지 ──────────────────────
        if PIN:
            leaked = []
            for path in ["index.html", "js/admin.js", "js/app.js", "sw.js", "data/licenses.json"]:
                try:
                    txt = page.request.get(base + path).text()
                except Exception:
                    txt = ""
                if PIN and PIN in txt:
                    leaked.append(path)
            check("general.pin-not-in-source", not leaked, ",".join(leaked) or "PIN 원문 0건")
        ctx.close()

        if not PIN:
            print("[skip] CPT_ADMIN_PIN 없음 — 관리자 모드 실측(B·C)을 건너뜁니다.")
        else:
            # ── B) 틀린 PIN 차단 ────────────────────────────────────
            ctx, page = new_ctx()
            page.goto(base + "?adm=1", wait_until="load")
            page.wait_for_timeout(800)
            check("adm.lock-shown", page.locator("#admLock").is_visible())
            page.fill("#admPin", wrong_pin(PIN))
            page.click("#admGo")
            page.wait_for_timeout(1200)
            check("adm.wrong-rejected", page.locator("#admLock").is_visible()
                  and ("맞지 않습니다" in page.inner_text("#admMsg")), page.inner_text("#admMsg"))
            check("adm.wrong-no-chip", page.locator("#admChip").count() == 0)

            # ── C) 맞는 PIN → 관리자 모드 ──────────────────────────
            page.fill("#admPin", PIN)
            page.click("#admGo")
            page.wait_for_timeout(1600)
            check("adm.lock-closed", not page.locator("#admLock").is_visible())
            check("adm.chip", page.locator("#admChip").is_visible() and "관리자 모드" in page.inner_text("#admChip"),
                  page.inner_text("#admChip") if page.locator("#admChip").count() else "none")
            check("adm.credits-inf", page.inner_text("#creditCount") == "∞", page.inner_text("#creditCount"))
            page.click("#admChip")
            page.wait_for_timeout(400)
            check("adm.panel", page.locator("#admPanel").is_visible())
            check("adm.panel-unlimited", ("무제한" in page.inner_text("#admPanel")) and ("해제" in page.inner_text("#admPanel")),
                  page.inner_text("#admPanel")[:80].replace("\n", " "))
            page.click("#admHealth")
            page.wait_for_timeout(900)
            check("adm.selfcheck", "자가진단" in page.inner_text("#admOut"), page.inner_text("#admOut")[:60].replace("\n", " "))
            page.click("#admEngine")
            try:
                page.wait_for_function("() => { const o = document.getElementById('admOut'); return o && o.textContent.indexOf('게이트') >= 0; }", timeout=60000)
            except Exception:
                pass
            eng = page.inner_text("#admOut")
            check("adm.engine-status", ("게이트" in eng) and ("엔진 상태 확인 중" not in eng), eng[:90].replace("\n", " "))
            page.screenshot(path=os.path.join(SHOTS, "admin-panel.png"))
            page.click("#admChip")
            page.wait_for_timeout(300)

            # 체험 만료 상태에서도 관리자 모드는 잠기지 않고 실행된다
            page.evaluate("""() => {
                const CR = window.CPT_CREDITS;
                const d = CR.get();
                d.trial.startedAt = Date.now() - 121 * 3600000;
                d.trial.expiresAt = d.trial.startedAt + 120 * 3600000;
                CR.saveSig(d);
                localStorage.setItem('cpt.credits.v1', JSON.stringify(d));
                CR.saveSig(d);
            }""")
            check("adm.trial-expired-normal-locked", page.evaluate("() => window.CPT_CREDITS.locked()") is False,
                  "관리자 모드에서 locked()=false")
            page.reload(wait_until="load")
            page.wait_for_timeout(1200)
            check("adm.reload-still-admin", page.inner_text("#creditCount") == "∞", page.inner_text("#creditCount"))
            check("adm.run-enabled", page.locator("#runBtn").is_enabled())
            check("adm.no-lock-modal", not page.locator("#lockModal").is_visible())

            # ── D) 활성키 등록 → PRO 플랜 · 브라우저 '유료' 판정 ────
            if KEY:
                page.fill("#unlockInput", KEY)
                page.click("#unlockBtn")
                page.wait_for_timeout(2500)
                msg = page.inner_text("#unlockMsg")
                check("key.accepted", ("충전" in msg) or ("99999" in msg.replace(",", "")) or ("PRO" in msg.upper()), msg[:60])
                plan = page.evaluate("() => JSON.parse(localStorage.getItem('cpt.plan.v1') || 'null')")
                check("key.plan-pro", bool(plan) and str(plan.get("plan", "")).lower() == "pro", plan)
                check("key.saved-for-worker", page.evaluate("() => !!localStorage.getItem('cpt.license.v1')"))
                check("key.credits-99999", page.evaluate(
                    "() => JSON.parse(localStorage.getItem('cpt.credits.v1')).credits") >= 99999,
                      page.evaluate("() => JSON.parse(localStorage.getItem('cpt.credits.v1')).credits"))
                # 관리자 모드를 끄면 실제 크레딧(99999)이 보인다
                page.click("#admChipX")
                page.wait_for_timeout(500)
                check("key.admin-off-restores", page.inner_text("#creditCount") != "∞", page.inner_text("#creditCount"))
                page.screenshot(path=os.path.join(SHOTS, "admin-pro-key.png"))
            else:
                print("[skip] CPT_TEST_KEY 없음 — 활성키 등록(D)을 건너뜁니다.")
            ctx.close()

            # ── B-2) 5회 오입력 → 15분 잠금 ─────────────────────────
            ctx, page = new_ctx()
            page.goto(base + "?adm=1", wait_until="load")
            page.wait_for_timeout(700)
            for i in range(5):
                page.fill("#admPin", wrong_pin(PIN))
                page.click("#admGo")
                page.wait_for_timeout(900)
            lock_msg = page.inner_text("#admMsg")
            check("adm.lockout-after-5", ("분" in lock_msg) or ("잠금" in lock_msg), lock_msg[:70])
            check("adm.lockout-input-disabled", page.locator("#admPin").is_disabled())
            check("adm.lockout-no-chip", page.locator("#admChip").count() == 0)
            page.screenshot(path=os.path.join(SHOTS, "admin-lockout.png"))
            ctx.close()

        browser.close()

    if httpd:
        httpd.shutdown()

    soft = [e for e in errors if not e.startswith("Failed to load resource")]
    check("console.errors-0", not soft, "; ".join(soft[:3]))

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\n{passed}/{len(results)} 통과")
    fails = [r for r in results if not r[1]]
    for n, _, d in fails:
        print("  -", n, "|", d)
    return 0 if not fails else 1


if __name__ == "__main__":
    sys.exit(main())
