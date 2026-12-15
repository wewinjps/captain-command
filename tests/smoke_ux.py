#!/usr/bin/env python3
"""캡틴 AI — UX 동선 육안 검수용 스모크 (개발 중 임시 도구)

  python3 tests/smoke_ux.py            # 로컬
  python3 tests/smoke_ux.py --live     # 라이브

부팅(①) → 소개·가입(②) → 채팅(③) → 자동화(④) → 관제(⑤) 화면을 순서대로 캡처하고
콘솔 오류·가로 스크롤·요소 잘림을 같이 기록한다.
"""
import argparse
import http.server
import os
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "browser", "ux")
os.makedirs(SHOTS, exist_ok=True)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass


class Server(socketserver.TCPServer):
    allow_reuse_address = True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true")
    ap.add_argument("--port", type=int, default=8101)
    ap.add_argument("--lang", default="ko")
    args = ap.parse_args()
    httpd = None
    if not args.live:
        httpd = Server(("127.0.0.1", args.port), Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{args.port}/"
    else:
        base = "https://wewinjps.github.io/captain-command/"

    errs = []
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 1280, "height": 900}, locale="ko-KR")
        pg = ctx.new_page()
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        pg.goto(base + "?lang=" + args.lang, wait_until="load")
        pg.wait_for_timeout(350)
        pg.screenshot(path=os.path.join(SHOTS, f"{args.lang}-01-boot.png"))
        pg.wait_for_timeout(2900)
        pg.screenshot(path=os.path.join(SHOTS, f"{args.lang}-02-gate.png"))
        print("boot hidden:", pg.locator("#boot").is_hidden(), "gate open:", pg.locator("#introGate").is_visible())
        # 가입
        pg.fill("#gateName", "캡틴")
        pg.fill("#gateEmail", "captain@example.com")
        pg.select_option("#gateAge", "40s")
        pg.click("#gateGo")
        pg.wait_for_timeout(700)
        pg.screenshot(path=os.path.join(SHOTS, f"{args.lang}-03-chat.png"))
        print("gate closed:", pg.locator("#introGate").is_hidden())
        # 탭 3개
        for tab, name in [("auto", "04-auto"), ("ops", "05-ops"), ("chat", "06-chat-again")]:
            pg.click(f'#tabBtn{tab[0].upper()+tab[1:]}')
            pg.wait_for_timeout(500)
            pg.screenshot(path=os.path.join(SHOTS, f"{args.lang}-{name}.png"))
        m = b.new_context(viewport={"width": 430, "height": 932}, locale="ko-KR", is_mobile=True, has_touch=True)
        mp = m.new_page()
        mp.on("console", lambda x: errs.append(x.text) if x.type == "error" else None)
        mp.goto(base + "?lang=" + args.lang, wait_until="load")
        mp.wait_for_timeout(3200)
        mp.screenshot(path=os.path.join(SHOTS, f"{args.lang}-07-mobile-gate.png"))
        print("mobile hscroll:", mp.evaluate("() => document.documentElement.scrollWidth - window.innerWidth"))
        b.close()
    if httpd:
        httpd.shutdown()
    soft = [e for e in errs if not e.startswith("Failed to load resource")]
    print("console errors:", soft[:5])
    return 0


if __name__ == "__main__":
    sys.exit(main())
