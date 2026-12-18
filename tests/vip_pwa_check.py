#!/usr/bin/env python3
"""캡틴 AI — 지인 VIP 추천코드 + PWA 새 버전(🔄 업데이트 받기) 검증

  python3 tests/vip_pwa_check.py             # 로컬 (임시 사본으로 SW 교체까지 실측)
  python3 tests/vip_pwa_check.py --live      # 라이브(추천코드·설치·업데이트 UI 존재 확인)

검증
  ① 추천코드(지인 코드, 환경변수 CAPTAIN_FRIEND_CODE) → VIP 무제한(크레딧 UI 숨김, 잠금 없음, 계속 유지)
  ② 잘못된 코드는 거부
  ③ 홈 화면 설치용 manifest + 아이콘 192/512
  ④ 새 서비스 워커가 대기하면 「🔄 업데이트 받기」가 뜨고, 한 번 눌러 새 버전으로 교체
"""
import argparse
import http.server
import json
import os
import shutil
import socketserver
import subprocess
import sys
import threading

from playwright.sync_api import sync_playwright

VIP_CODE = os.environ.get("CAPTAIN_FRIEND_CODE") or ""
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "browser", "pwa")
os.makedirs(SHOTS, exist_ok=True)
SITE = os.path.join(ROOT, "..", "..", "tmp", "pwa-site")
results = []


def check(name, ok, detail=""):
    results.append((name, bool(ok), str(detail)))
    print(("PASS " if ok else "FAIL ") + name + ((" — " + str(detail)) if detail else ""))


def make_copy():
    shutil.rmtree(SITE, ignore_errors=True)
    shutil.copytree(ROOT, SITE, ignore=shutil.ignore_patterns(".git", "browser", "tests", "releases", "shots"))
    return SITE


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=SITE, **kw)

    def log_message(self, *a):
        pass


class Server(socketserver.TCPServer):
    allow_reuse_address = True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true")
    ap.add_argument("--port", type=int, default=8118)
    args = ap.parse_args()

    if not args.live:
        make_copy()
        httpd = Server(("127.0.0.1", args.port), Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{args.port}/"
    else:
        httpd = None
        base = "https://wewinjps.github.io/captain-command/"

    errs = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-sandbox"])

        # ── ① 추천코드 → VIP 무제한 ─────────────────────────────
        ctx = browser.new_context(viewport={"width": 1280, "height": 900}, locale="ko-KR")
        page = ctx.new_page()
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(base + "?noboot=1", wait_until="load")
        page.wait_for_timeout(3600)          # 부팅 → 소개 화면
        check("vip.gate-open", page.locator("#introGate").is_visible(), "")
        check("vip.code-field", page.locator("#vipCode").is_visible(), "")

        if not VIP_CODE:
            print("(skip) CAPTAIN_FRIEND_CODE 환경변수가 없어 VIP 코드 검증을 건너뜁니다.")
        page.fill("#vipCode", "00000000")
        page.click("#vipApply")
        page.wait_for_timeout(800)
        check("vip.wrong-code", page.evaluate("() => window.CPT_CREDITS.isVip()") is False,
              page.inner_text("#toast")[:40])

        page.fill("#vipCode", VIP_CODE)
        page.click("#vipApply")
        page.wait_for_timeout(900)
        check("vip.code-accepted", page.evaluate("() => window.CPT_CREDITS.isVip()") is True, "")
        check("vip.badge", page.locator("#vipBadge").is_visible(), page.inner_text("#vipBadge"))
        check("vip.credit-ui-hidden", page.locator("#creditPill").is_hidden()
              and page.locator("#creditGauge").is_hidden()
              and page.evaluate("() => document.body.classList.contains('vip-mode')"), "")
        check("vip.gate-closed", page.locator("#introGate").is_hidden(), "")
        check("vip.unlimited", page.evaluate("() => window.CPT_CREDITS.unlimited()") is True, "")
        check("vip.no-lock", page.locator("#chatSend").is_enabled(), "")
        page.screenshot(path=os.path.join(SHOTS, "vip-on.png"), full_page=False)

        page.reload(wait_until="load")
        page.wait_for_timeout(1200)
        check("vip.persists", page.evaluate("() => window.CPT_CREDITS.isVip()") is True, "")
        check("vip.badge-after-reload", page.locator("#vipBadge").is_visible(), "")

        # ── ③ 설치(manifest·아이콘) ─────────────────────────────
        man = page.evaluate("""async () => {
            const l = document.querySelector('link[rel=manifest]');
            if (!l) return null;
            const r = await fetch(l.href, {cache:'no-store'});
            return await r.json();
        }""")
        check("pwa.manifest", bool(man) and bool(man.get("name")) and man.get("start_url") is not None,
              man.get("name") if man else "none")
        icons = (man or {}).get("icons") or []
        sizes = [i.get("sizes") for i in icons]
        check("pwa.icons", any("192" in (s or "") for s in sizes) and any("512" in (s or "") for s in sizes), sizes)
        check("pwa.update-ui", page.locator("#updateBar").count() == 1 and page.locator("#updateNow").count() == 1, "")
        ctx.close()

        # ── ④ 새 버전 감지 → 한 번 눌러 교체(로컬 사본에서 실측) ──
        if not args.live:
            sctx = browser.new_context(viewport={"width": 1280, "height": 900}, locale="ko-KR")
            sp = sctx.new_page()
            sp.goto(base + "?noboot=1?nogate=1", wait_until="load")
            sp.wait_for_function("() => navigator.serviceWorker && navigator.serviceWorker.controller", timeout=20000)
            old_cache = sp.evaluate("() => caches.keys()")
            check("sw.registered", bool(old_cache), old_cache)

            sw_path = os.path.join(SITE, "sw.js")
            src = open(sw_path, encoding="utf-8").read()
            import re
            src = re.sub(r'var CACHE = "[^"]+"', 'var CACHE = "captain-ai-vTEST"', src, count=1)
            open(sw_path, "w", encoding="utf-8").write(src)

            sp.reload(wait_until="load")
            try:
                sp.wait_for_selector("#updateBar:not([hidden])", timeout=20000)
                shown = True
            except Exception:
                shown = False
            check("update.button-appears", shown, "")
            sp.screenshot(path=os.path.join(SHOTS, "update-bar.png"), full_page=False)
            if shown:
                sp.click("#updateNow")
                sp.wait_for_timeout(3500)
                caches = sp.evaluate("() => caches.keys()")
                check("update.switched", any("vTEST" in c for c in caches), caches)
            sctx.close()
        browser.close()

    if httpd:
        httpd.shutdown()
    shutil.rmtree(SITE, ignore_errors=True)

    soft = [e for e in errs if "Failed to load" not in e]
    check("console.errors-0", not soft, "; ".join(soft[:3]))

    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print(f"\n{passed}/{total} 통과")
    fails = [r for r in results if not r[1]]
    for n, _, d in fails:
        print("  -", n, "|", str(d)[:140])
    with open(os.path.join(SHOTS, "vip-pwa-report.json"), "w", encoding="utf-8") as f:
        json.dump({"passed": passed, "total": total,
                   "results": [{"name": n, "ok": ok, "detail": d} for n, ok, d in results]},
                  f, ensure_ascii=False, indent=2)
    return 0 if not fails else 1


if __name__ == "__main__":
    sys.exit(main())
