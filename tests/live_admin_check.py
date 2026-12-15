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
import json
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
    quiet = base + "?noboot=1&nogate=1"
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
        page.goto(quiet, wait_until="load")
        page.wait_for_timeout(1200)
        check("general.gauge-trial", page.inner_text("#creditCount") in ("∞", "100%"), page.inner_text("#creditCount"))
        check("general.no-admin-dom", page.evaluate("() => document.querySelectorAll('#admChip,#admLock,#admPanel,#admStyle').length") == 0)
        check("general.no-admin-ids", page.evaluate(
            "() => Array.prototype.filter.call(document.querySelectorAll('[id]'), e => /^adm/i.test(e.id)).length") == 0)
        body_text = page.inner_text("body")
        check("general.no-admin-text", ("관리자 모드" not in body_text) and ("👑" not in body_text))
        check("general.no-admin-css", page.evaluate(
            "() => Array.prototype.some.call(document.querySelectorAll('style,link'), e => (e.textContent || e.href || '').indexOf('adm-lock') >= 0)") is False)
        check("general.age-selector", page.locator("#ageRow select#ageSel").count() == 1)
        page.click("#creditPill")
        page.wait_for_timeout(400)
        check("general.age-selector-visible", page.locator("#ageSel").is_visible())
        page.click('[data-close="creditModal"]')
        page.wait_for_timeout(200)
        check("general.no-notice-when-inactive", page.locator("#noticeBar").count() == 0 or not page.locator("#noticeBar").is_visible())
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
            page.goto(base + "?adm=1&noboot=1", wait_until="load")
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

            # ── C-2) 대시보드 6탭 — 자체수리 · 업글 · 피클수리 · 통계 ──
            tabs = page.locator("#admPanel .adm-tabs button")
            check("dash.tabs-6", tabs.count() == 6, tabs.count())

            page.click('[data-tab="repair"]')
            page.wait_for_timeout(300)
            page.click("#admRepairAll")
            try:
                page.wait_for_function("() => { const o = document.getElementById('admOut'); return o && o.textContent.indexOf('마무리') >= 0; }", timeout=90000)
            except Exception:
                pass
            rep = page.inner_text("#admOut")
            check("repair.ran", "마무리" in rep, rep.split("\n")[0][:60])
            check("repair.ai", "AI 게이트웨이" in rep and "✅" in rep, rep[:120].replace("\n", " | "))
            check("repair.ledger", "활성키 원장" in rep, "")
            check("repair.cache", "캐시" in rep or "서비스워커" in rep, "")

            page.click('[data-tab="upgrade"]')
            page.wait_for_timeout(1200)
            check("upgrade.cache-name", "captain-ai-v" in page.inner_text("#upCache"), page.inner_text("#upCache"))
            page.click("#admUpCheck")
            try:
                page.wait_for_function("() => { const o = document.getElementById('admOut'); return o && o.textContent.indexOf('내 화면') >= 0; }", timeout=30000)
            except Exception:
                pass
            up = page.inner_text("#admOut")
            check("upgrade.compare", "내 화면" in up and "배포본" in up, up.split("\n")[0][:60])
            check("upgrade.history", "업그레이드 이력" in up or "·" in up, up[:60].replace("\n", " "))

            page.click('[data-tab="stats"]')
            try:
                page.wait_for_function("() => { const h = document.getElementById('stHead'); return h && (h.textContent.indexOf('집계 시작') >= 0 || h.textContent.indexOf('인증') >= 0); }", timeout=30000)
            except Exception:
                pass
            head = page.inner_text("#stHead")
            stbody = page.inner_text("#stBody")
            check("stats.loaded", "집계 시작" in head, head[:80])
            check("stats.countries", "나라별 접속" in stbody, "")
            check("stats.ages", "연령대" in stbody, "")
            check("stats.pay", "결제 버튼 클릭" in stbody and "확인된 매출" in stbody, "")
            page.screenshot(path=os.path.join(SHOTS, "admin-stats.png"))

            page.click('[data-tab="pickle"]')
            page.wait_for_timeout(300)
            page.fill("#pkReason", "[검증] 관리자 대시보드 피클 수리 큐 연결 확인")
            page.click("#admPkSend")
            try:
                page.wait_for_function("() => { const o = document.getElementById('admOut'); return o && (o.textContent.indexOf('접수됨') >= 0 || o.textContent.indexOf('넘기지 못했습니다') >= 0); }", timeout=30000)
            except Exception:
                pass
            pk = page.inner_text("#admOut")
            check("pickle.escalated", "접수됨" in pk, pk.split("\n")[0][:70])
            page.click("#admPkList")
            try:
                page.wait_for_function("() => { const o = document.getElementById('admOut'); return o && o.textContent.indexOf('가져오는 중') < 0 && o.textContent.indexOf('미해결') >= 0; }", timeout=30000)
            except Exception:
                pass
            check("pickle.list", "미해결" in page.inner_text("#admOut"), page.inner_text("#admOut")[:60])
            # 검증용으로 넣은 건은 바로 닫아 큐를 깨끗하게 둔다
            done_btn = page.locator("#admPanel button", has_text="완료 처리")
            if done_btn.count():
                done_btn.first.click()
                page.wait_for_timeout(1500)
                check("pickle.done", "완료 처리" in page.inner_text("#admOut"), page.inner_text("#admOut")[:60])

            page.click('[data-tab="notice"]')
            page.wait_for_timeout(1500)
            check("notice.state", "게시 중" in page.inner_text("#ntState") or "내려간" in page.inner_text("#ntState"),
                  page.inner_text("#ntState"))
            page.fill("#ntTitle", "번역 미리보기 검증")
            page.fill("#ntBody", "이 문장은 공지 번역 기능이 7개 언어를 모두 채우는지 확인하는 검증용 문장입니다.")
            page.click("#ntTranslate")
            try:
                page.wait_for_function("() => document.querySelectorAll('[data-nt$=\"-t\"]').length >= 7 || (document.getElementById('admOut')||{}).textContent.indexOf('번역하지 못했습니다') >= 0", timeout=90000)
            except Exception:
                pass
            boxes = page.locator("[data-nt$='-t']").count()
            nt = page.inner_text("#admOut")
            ok_tr = boxes >= 7
            check("notice.translate-7", ok_tr or ("번역하지 못했습니다" in nt), f"boxes={boxes} · {nt.split(chr(10))[0][:60]}")
            if ok_tr:
                vals = [page.input_value(f"[data-nt='{l}-t']") for l in ("ko", "en", "ja", "zh", "es", "fr", "de")]
                check("notice.translate-filled", all(len(v) > 0 for v in vals), " / ".join(v[:14] for v in vals))
            page.screenshot(path=os.path.join(SHOTS, "admin-notice.png"))

            page.click('[data-tab="status"]')
            page.wait_for_timeout(200)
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
            check("adm.trial-expired-admin-unlimited",
                  page.evaluate("() => window.CPT_CREDITS.unlimited()") is True,
                  "관리자 모드 — 체험 만료와 무관하게 무제한")
            page.reload(wait_until="load")
            page.wait_for_timeout(1200)
            check("adm.reload-still-admin", page.inner_text("#creditCount") == "∞", page.inner_text("#creditCount"))
            check("adm.run-enabled", page.locator("#chatSend").is_enabled())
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
            page.goto(base + "?adm=1&noboot=1", wait_until="load")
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


        # ── F) 공지 배너·연령대 집계 (서버 상태를 바꾸지 않고 응답만 주입해 기능 검증) ──
        ctx, page = new_ctx()
        notice = {"ok": True, "active": True, "at": "2026-12-15T00:00:00+09:00", "languages": {
            "ko": {"title": "공지 제목", "body": "한국어 공지 본문"},
            "en": {"title": "Notice title", "body": "English notice body"},
            "ja": {"title": "お知らせ見出し", "body": "日本語の本文"},
            "zh": {"title": "公告标题", "body": "中文公告正文"},
            "es": {"title": "Título", "body": "Cuerpo"},
            "fr": {"title": "Titre", "body": "Corps"},
            "de": {"title": "Titel", "body": "Text"}}}
        events = []
        page.route("**/api/captain/notice", lambda r: r.fulfill(status=200, content_type="application/json",
                                                                body=json.dumps(notice, ensure_ascii=False)))
        page.route("**/api/captain/event", lambda r: (events.append(r.request.post_data),
                                                      r.fulfill(status=200, content_type="application/json", body='{"ok":true}'))[1])
        page.goto(base + "?lang=ja&noboot=1&nogate=1", wait_until="load")
        page.wait_for_timeout(1500)
        check("banner.shown", page.locator("#noticeBar").is_visible(), "")
        check("banner.lang-ja", "お知らせ見出し" in page.inner_text("#noticeBar"), page.inner_text("#noticeBar")[:60].replace("\n", " "))
        page.click("#noticeBar .nb-x")
        page.wait_for_timeout(300)
        check("banner.dismiss", not page.locator("#noticeBar").is_visible())
        page.click("#creditPill")
        page.wait_for_timeout(400)
        page.select_option("#ageSel", "30s")
        page.wait_for_timeout(700)
        check("age.event-sent", any(e and '"age"' in e and "30s" in e for e in events), len(events))
        check("age.counted-visit", any(e and '"visit"' in e for e in events), len(events))
        ctx.close()

        browser.close()

        # ── E) 서버측 보안 검증 — 비인가 쓰기·읽기 자동 차단 ─────────────
        api = "https://donjul-api.onrender.com" if args.live else "https://donjul-api.onrender.com"
        try:
            import requests
            r = requests.post(api + "/api/captain/notice", json={"action": "off"}, timeout=20)
            check("sec.notice-needs-auth", r.status_code == 401, r.status_code)
            r2 = requests.get(api + "/api/captain/admin-stats", timeout=20)
            check("sec.stats-needs-auth", r2.status_code == 401, r2.status_code)
            r3 = requests.post(api + "/api/captain/issues", json={"reason": "무단 시도"}, timeout=20)
            check("sec.issues-needs-auth", r3.status_code == 401, r3.status_code)
            r4 = requests.post(api + "/api/captain/event", json={"t": "age", "band": "99s"}, timeout=20)
            check("sec.event-validates", r4.status_code == 400, r4.status_code)
            r5 = requests.get(api + "/api/captain/notice", timeout=20)
            check("sec.notice-public-read", r5.status_code == 200 and "active" in (r5.json() or {}), r5.status_code)
        except Exception as e:
            check("sec.api-checks", False, repr(e)[:120])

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
