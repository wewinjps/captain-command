#!/usr/bin/env python3
"""캡틴 AI — 첫 가입 50% 반값 이벤트 ON/OFF 검증 (Playwright)

  python3 tests/first_deal_check.py            # 로컬
  python3 tests/first_deal_check.py --live     # 라이브

정책(2026-12-15): 이벤트는 기본 OFF. 관리자 스위치(?adm=1 의 「🎁 첫 가입 50% 반값 이벤트」,
또는 donjul-api /api/captain/deal)로 켜면 반값 배지와 WELCOME50 링크가 즉시 살아난다.
"""
import argparse
import hashlib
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
results = []


def check(name, ok, detail=""):
    results.append((name, bool(ok), str(detail)))
    print(("PASS " if ok else "FAIL ") + name + ((" — " + str(detail)) if detail else ""))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass


class Server(socketserver.TCPServer):
    allow_reuse_address = True


BADGES = {
    "ko": "50% 반값", "en": "50% off", "ja": "50%OFF", "zh": "5折",
    "es": "50% dto", "fr": "-50 %", "de": "50 % Rabatt",
}
HALF = ["1,250원", "2,250원"]


def close_sheets(page):
    page.evaluate("() => window.CPT_SCREENS && window.CPT_SCREENS.closeSheets()")
    page.wait_for_timeout(200)


def open_pricing(page):
    """요금제는 창이 아니라 시트다 — 검사 전에 시트를 연다."""
    page.evaluate("() => window.CPT_SCREENS && window.CPT_SCREENS.openSheet('pricingSheet')")
    page.wait_for_timeout(350)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true")
    ap.add_argument("--port", type=int, default=8101)
    args = ap.parse_args()
    base = "https://wewinjps.github.io/captain-command/" if args.live else f"http://127.0.0.1:{args.port}/"
    quiet = base + "?noboot=1&nogate=1"
    httpd = None
    if not args.live:
        httpd = Server(("127.0.0.1", args.port), Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()

    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-sandbox"])
        ctx = browser.new_context(viewport={"width": 1280, "height": 900}, locale="ko-KR",
                                  service_workers="block")
        page = ctx.new_page()
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        page.goto(quiet, wait_until="load")
        page.wait_for_timeout(1300)
        open_pricing(page)

        # ① 기본값 OFF — 정가만 보이고 배지·배너·WELCOME50 없음
        cards = page.locator("#packsGrid .price-card, #plansGrid .price-card")
        check("deal.cards-3", cards.count() == 3, cards.count())
        check("deal.off-no-badge", page.locator(".price-card .deal-badge").count() == 0,
              page.locator(".price-card .deal-badge").count())
        check("deal.off-banner-hidden", page.locator("#dealBanner").is_hidden(), "")
        packs_txt = page.inner_text("#packsGrid")
        plans_txt = page.inner_text("#plansGrid")
        check("deal.off-full-price", "2,500원" in packs_txt and "4,500원" in packs_txt and "39,900원" in plans_txt,
              packs_txt.replace("\n", " ")[:70])
        check("deal.ko-won-unit", "₩" not in (packs_txt + plans_txt), (packs_txt + plans_txt)[:60])
        urls = page.eval_on_selector_all("#packsGrid [data-buy], #plansGrid [data-buy]",
                                         "els => els.map(e => e.getAttribute('data-url'))")
        check("deal.off-plain-urls", all(u and "WELCOME50" not in u for u in urls), urls)
        page.screenshot(path=os.path.join(SHOTS, "deal-off.png"), full_page=False)

        # ② 관리자 스위치 ON (기기 저장값) → 즉시 배지·WELCOME50
        page.evaluate("() => localStorage.setItem('cpt.deal.on', '1')")
        page.reload(wait_until="load")
        page.wait_for_timeout(1300)
        open_pricing(page)
        check("deal.on-badge-2", page.locator(".price-card .deal-badge").count() == 2,
              page.locator(".price-card .deal-badge").count())
        check("deal.on-strike-2", page.locator(".price-card .deal-was").count() == 2,
              page.locator(".price-card .deal-was").count())
        check("deal.on-banner", page.locator("#dealBanner").is_visible(), page.inner_text("#dealBanner")[:50])
        half_txt = page.inner_text("#packsGrid") + page.inner_text("#plansGrid")
        for h in HALF:
            check(f"deal.half {h}", h in half_txt, half_txt.replace("\n", " ")[:70])
        pack_urls = page.eval_on_selector_all("#packsGrid [data-buy]", "els => els.map(e => e.getAttribute('data-url'))")
        plan_urls = page.eval_on_selector_all("#plansGrid [data-buy]", "els => els.map(e => e.getAttribute('data-url'))")
        check("deal.on-welcome50-packs", all(u and u.endswith("/WELCOME50") for u in pack_urls), pack_urls)
        check("deal.pass-excluded", all(u and "WELCOME50" not in u for u in plan_urls), plan_urls)
        check("deal.pass-full-price", "39,900원" in page.inner_text("#plansGrid"), page.inner_text("#plansGrid").replace("\n", " ")[:60])
        page.click("#termYear")
        page.wait_for_timeout(400)
        year_urls = page.eval_on_selector_all("#plansGrid [data-buy]", "els => els.map(e => e.getAttribute('data-url'))")
        check("deal.on-year-url", all(u and "captain-ai-year" in u for u in year_urls), year_urls)
        check("deal.year-full-price", "399,000원" in page.inner_text("#plansGrid"), page.inner_text("#plansGrid").replace("\n", " ")[:70])
        page.click("#termMonth")
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(SHOTS, "deal-on.png"), full_page=False)

        # ③ 결제 모달 · 사용량 0% 모달에도 이벤트 문구
        close_sheets(page)
        page.click("[data-open-credits]")
        page.wait_for_timeout(400)
        check("deal.credit-modal", page.locator("#creditDeal").is_visible(), page.inner_text("#creditDeal")[:60])
        page.click('#creditModal [data-close="creditModal"]')
        page.wait_for_timeout(300)
        page.evaluate("() => { window.CPT_CREDITS.expireTrialForTest(); window.CPT_CREDITS.useTodayForTest(0); }")
        page.reload(wait_until="load")
        page.wait_for_timeout(1300)
        check("deal.empty-modal", page.locator("#lockModal").is_visible())
        check("deal.empty-modal-deal", page.locator("#lockDeal").is_visible(), page.inner_text("#lockDeal")[:60])
        page.screenshot(path=os.path.join(SHOTS, "deal-empty-modal.png"), full_page=False)
        page.click('#lockModal [data-close="lockModal"]')

        # ④ 7개 언어 배지
        for code, needle in BADGES.items():
            close_sheets(page)
            page.select_option("#langSelect", code)
            page.wait_for_timeout(320)
            txt = page.evaluate("() => { const b = document.querySelector('.price-card .deal-badge'); return b ? b.textContent.trim() : ''; }")
            check(f"deal.i18n.{code}", needle in txt, txt[:40])
        page.select_option("#langSelect", "ko")
        page.wait_for_timeout(300)

        # ⑤ 활성키 등록 = 첫 결제 → 이벤트 1회 종료
        page.evaluate("""() => { localStorage.removeItem('cpt.firstdeal.v1');
            localStorage.setItem('cpt.deal.on','1'); }""")
        page.reload(wait_until="load")
        page.wait_for_timeout(1000)
        if page.locator("#lockModal").is_visible():
            page.click('#lockModal [data-close="lockModal"]')
            page.wait_for_timeout(400)
        open_pricing(page)
        code = "CPT-DEAL-CHECK-0001"
        digest = hashlib.sha256(code.encode()).hexdigest()
        ledger = {"version": 1, "codes": [{"h": digest, "c": 5, "exp": None, "note": "deal-check"}]}
        if not args.live:
            page.route("**/data/licenses.json*", lambda route: route.fulfill(
                status=200, content_type="application/json", body=json.dumps(ledger)))
        else:
            print("[live] 활성키 원장 라우팅 생략 — 라이브 원장을 건드리지 않는다")
        if not args.live:
            page.fill("#unlockInput", code)
            page.click("#unlockBtn")
            page.wait_for_timeout(1400)
            used = page.evaluate("() => localStorage.getItem('cpt.firstdeal.v1')")
            check("deal.flag-after-unlock", used == "used", used)
            check("deal.badges-gone", page.locator(".price-card .deal-badge").count() == 0,
                  page.locator(".price-card .deal-badge").count())
            check("deal.banner-hidden-after", not page.locator("#dealBanner").is_visible())
            urls2 = page.eval_on_selector_all("#packsGrid [data-buy]", "els => els.map(e => e.getAttribute('data-url'))")
            check("deal.urls-plain-after-use", all(u and not u.endswith("/WELCOME50") for u in urls2), urls2)
        ctx.close()

        # ⑥ 모바일
        mctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR",
                                   device_scale_factor=3, is_mobile=True, has_touch=True,
                                   service_workers="block")
        mp = mctx.new_page()
        mp.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        mp.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        mp.goto(quiet, wait_until="load")
        mp.wait_for_timeout(1300)
        mp.evaluate("() => { localStorage.setItem('cpt.deal.on','1'); }")
        mp.reload(wait_until="load")
        mp.wait_for_timeout(1200)
        open_pricing(mp)
        check("deal.mobile-no-hscroll", mp.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 2"),
              mp.evaluate("() => document.documentElement.scrollWidth"))
        check("deal.mobile-badge", mp.locator(".price-card .deal-badge").count() >= 1,
              mp.locator(".price-card .deal-badge").count())
        mp.screenshot(path=os.path.join(SHOTS, "deal-mobile.png"), full_page=False)
        mctx.close()
        browser.close()

    if httpd:
        httpd.shutdown()

    soft = [e for e in errors if not e.startswith("Failed to load resource")]
    check("console.errors-0", not soft, "; ".join(soft[:3]))

    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print(f"\n{passed}/{total} 통과")
    fails = [r for r in results if not r[1]]
    for n, _, d in fails:
        print("  -", n, "|", d[:150])
    with open(os.path.join(SHOTS, "deal-report.json"), "w", encoding="utf-8") as f:
        json.dump({"passed": passed, "total": total,
                   "results": [{"name": n, "ok": ok, "detail": d} for n, ok, d in results]},
                  f, ensure_ascii=False, indent=2)
    return 0 if not fails else 1


if __name__ == "__main__":
    sys.exit(main())
