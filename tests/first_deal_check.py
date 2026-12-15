#!/usr/bin/env python3
"""Captain AI — 첫 가입 1회 50% 반값(WELCOME50) UI 검증 (Playwright, Chromium)

로컬:  python3 tests/first_deal_check.py
라이브: python3 tests/first_deal_check.py --live

검증 항목
  1. 첫 방문(무료 체험) 상태 → 가격 카드 5장 모두 반값 배지 + 원가 취소선 + 반값 금액
  2. 결제 버튼/대체 결제 링크가 실제 50% 할인 주소(.../WELCOME50)로 연결
  3. 가격표 상단·크레딧 모달·체험 종료 모달에 이벤트 배너 표시
  4. 7개 언어에서 배지 문구가 각 언어로 표시
  5. 활성키 1회 등록 후 firstDealUsed 플래그가 켜지고 이후 정가만 표시(1회성)
  6. 모바일(390×844) 가로 넘침 0 · 콘솔 오류 0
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


BADGES = {
    "ko": "첫 가입 1회 한정 50% 반값",
    "en": "First purchase only — 50% off",
    "ja": "初回購入限定 50%OFF",
    "zh": "首次购买专享 5折",
    "es": "Solo primera compra — 50% dto.",
    "fr": "Première commande — -50 %",
    "de": "Nur Erstkauf — 50 % Rabatt",
}
HALF = {
    "ko": ["6,950원", "17,450원", "48,950원", "13,950원", "34,950원"]
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true")
    ap.add_argument("--port", type=int, default=8101)
    args = ap.parse_args()
    base = "https://wewinjps.github.io/captain-command/" if args.live else f"http://127.0.0.1:{args.port}/"
    httpd = None if args.live else serve(args.port)

    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-sandbox"])
        ctx = browser.new_context(viewport={"width": 1280, "height": 900}, locale="ko-KR",
                                  service_workers="block")
        page = ctx.new_page()
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        page.goto(base, wait_until="load")
        page.wait_for_timeout(1200)

        # 1) 첫 방문 상태
        check("deal.eligible-flag", page.evaluate("() => !localStorage.getItem('cpt.firstdeal.v1')"), "")
        cards = page.locator("#packsGrid .price-card, #plansGrid .price-card")
        check("deal.cards-5", cards.count() == 5, cards.count())
        check("deal.badge-5", page.locator(".price-card .deal-badge").count() == 5,
              page.locator(".price-card .deal-badge").count())
        check("deal.strike-5", page.locator(".price-card .deal-was").count() == 5,
              page.locator(".price-card .deal-was").count())
        banner = page.locator("#dealBanner")
        check("deal.banner-visible", banner.is_visible(), page.inner_text("#dealBanner")[:60])
        packs_txt = page.inner_text("#packsGrid")
        plans_txt = page.inner_text("#plansGrid")
        for half in HALF["ko"]:
            where = plans_txt if half.startswith("13,950") or half.startswith("34,950") else packs_txt
            check(f"deal.half-price {half}", half in where, where.replace("\n", " ")[:70])
        check("deal.original-kept", ("13,900원" in packs_txt) and ("27,900원" in plans_txt),
              packs_txt.replace("\n", " ")[:60])
        # 한국어는 기호(₩·$) 대신 한글 돈 단위로 표시
        check("deal.ko-won-unit", ("₩" not in packs_txt) and ("₩" not in plans_txt)
              and ("$" not in packs_txt) and ("$" not in plans_txt),
              (packs_txt + plans_txt).replace("\n", " ")[:80])
        note_txt = page.inner_text(".pricing-note")
        check("deal.usd-billing-note", ("달러" in note_txt) and ("USD" in note_txt), note_txt[:80])

        # 2) 결제 링크
        urls = page.eval_on_selector_all("#packsGrid [data-buy], #plansGrid [data-buy]",
                                         "els => els.map(e => e.getAttribute('data-url'))")
        check("deal.buy-urls-welcome50", all(u and u.endswith("/WELCOME50") for u in urls), urls)
        alts = page.eval_on_selector_all(".price-card .pay-alt", "els => els.map(e => e.getAttribute('href'))")
        # 다른 공급자(Payhip)는 코드가 없으므로 정상 상품 주소 그대로 둔다
        check("deal.alt-urls-kept", bool(alts) and all(a and "WELCOME50" not in a for a in alts), alts[:3])
        page.screenshot(path=os.path.join(SHOTS, "deal-pricing-ko.png"), full_page=False)
        page.evaluate("() => document.getElementById('pricing').scrollIntoView()")
        page.wait_for_timeout(400)
        page.screenshot(path=os.path.join(SHOTS, "deal-pricing-ko-scrolled.png"), full_page=False)

        # 3) 결제 모달
        page.click("[data-open-credits]")
        page.wait_for_timeout(400)
        check("deal.credit-modal", page.locator("#creditDeal").is_visible(),
              page.inner_text("#creditDeal")[:70])
        page.screenshot(path=os.path.join(SHOTS, "deal-credit-modal.png"), full_page=False)
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        page.evaluate("() => { window.CPT_CREDITS.expireTrialForTest(); }")
        page.reload(wait_until="load")
        page.wait_for_timeout(1200)
        check("deal.lock-modal", page.locator("#lockModal").is_visible())
        check("deal.lock-modal-deal", page.locator("#lockDeal").is_visible(),
              page.inner_text("#lockDeal")[:70])
        page.screenshot(path=os.path.join(SHOTS, "deal-lock-modal.png"), full_page=False)

        # 4) 7개 언어 배지
        for code, needle in BADGES.items():
            page.select_option("#langSelect", code)
            page.wait_for_timeout(300)
            txt = page.inner_text(".price-card .deal-badge")
            check(f"deal.i18n.{code}", needle in txt, txt[:44])
        page.select_option("#langSelect", "ko")
        page.wait_for_timeout(300)

        # 5) 활성키 1회 등록 → 1회성 종료
        page.evaluate("() => { localStorage.setItem('cpt.credits.v1', JSON.stringify({credits:5,granted:5,spent:0,paid:false,trial:{startedAt:Date.now(),expiresAt:Date.now()+120*3600000},createdAt:Date.now(),log:[]})); }")
        page.reload(wait_until="load")
        page.wait_for_timeout(900)
        if page.locator("#lockModal").is_visible():
            page.click('#lockModal [data-close="lockModal"]')
            page.wait_for_timeout(300)
        import hashlib
        code = "CPT-DEAL-CHECK-0001"
        digest = hashlib.sha256(code.encode()).hexdigest()
        ledger = {"version": 1, "codes": [{"h": digest, "c": 50, "p": None, "exp": None, "note": "deal-check"}]}
        if not args.live:
            page.route("**/data/licenses.json*", lambda route: route.fulfill(
                status=200, content_type="application/json", body=__import__("json").dumps(ledger)))
        else:
            print("[live] 활성키 원장 라우팅 생략 — 라이브 원장을 건드리지 않는다")
        if not args.live:
            page.fill("#unlockInput", code)
            page.click("#unlockBtn")
            page.wait_for_timeout(1200)
            used = page.evaluate("() => localStorage.getItem('cpt.firstdeal.v1')")
            check("deal.flag-after-unlock", used == "used", used)
            check("deal.badges-gone", page.locator(".price-card .deal-badge").count() == 0,
                  page.locator(".price-card .deal-badge").count())
            check("deal.banner-hidden", not page.locator("#dealBanner").is_visible())
            urls2 = page.eval_on_selector_all("#packsGrid [data-buy]", "els => els.map(e => e.getAttribute('data-url'))")
            check("deal.urls-plain-after-use", all(u and not u.endswith("/WELCOME50") for u in urls2), urls2)
            page.screenshot(path=os.path.join(SHOTS, "deal-after-use.png"), full_page=False)
        ctx.close()

        # 6) 모바일
        mctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR",
                                   device_scale_factor=3, is_mobile=True, has_touch=True,
                                   service_workers="block")
        mp = mctx.new_page()
        mp.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        mp.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        mp.goto(base, wait_until="load")
        mp.wait_for_timeout(1200)
        mp.evaluate("() => document.getElementById('pricing').scrollIntoView()")
        mp.wait_for_timeout(500)
        check("deal.mobile-no-hscroll",
              mp.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 2"),
              mp.evaluate("() => document.documentElement.scrollWidth"))
        check("deal.mobile-badge", mp.locator(".price-card .deal-badge").count() == 5)
        mp.screenshot(path=os.path.join(SHOTS, "deal-mobile.png"), full_page=False)
        mctx.close()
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
