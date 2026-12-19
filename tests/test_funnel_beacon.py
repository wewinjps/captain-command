#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""🧪 ① visit / landing_view 비콘 + UTM 보관 · register 전달 (2026-12-20) — 로컬 정적 서버 + 모의 가로채기

  PYTHONPATH=/workspace/.pwlibs python3 tests/test_funnel_beacon.py

  · 실제 사이트로 나가는 요청은 0건 — page.route 로 donjul-api 요청을 가로채 본문만 확인한다.
  · 확인: ① 세션당 1회 visit·landing_view ② 7개 파라미터만 sessionStorage 보관
          ③ 개인정보 모양 UTM 값 차단 ④ reload 중복 0 ⑤ register body 에 attribution 실림
          ⑥ 비콘 실패(네트워크 오류)여도 페이지 동작 무영향
"""
from __future__ import annotations

import functools
import http.server
import json
import os
import tempfile
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAILS: list[str] = []


def ok(cond: bool, msg: str) -> None:
    print(("  ✅ " if cond else "  ❌ ") + msg)
    if not cond:
        FAILS.append(msg)


def serve(directory: str):
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=directory)
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def main() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:                                  # noqa: BLE001
        print("playwright 없음:", exc)
        return 2

    # 테스트용 하네스 페이지 — 실제 js/funnel-beacon.js·js/auth.js 를 그대로 불러온다
    tmp = tempfile.mkdtemp(prefix="beacon-")
    with open(os.path.join(tmp, "harness.html"), "w", encoding="utf-8") as f:
        f.write("""<!doctype html><html><head><meta charset="utf-8"><title>harness</title></head><body>
<div id="toast"></div><div id="accountBody"></div>
<script src="/js/config.js"></script>
<script src="/js/funnel-beacon.js?v=20261220a" data-service="captain-ai" data-landing="1"></script>
<script src="/js/auth.js?v=20261220a"></script>
</body></html>""")
    # 정적 서버 루트: tmp(하네스) + 저장소 js 폴더를 /js 로
    os.symlink(os.path.join(ROOT, "js"), os.path.join(tmp, "js"))
    srv, port = serve(tmp)
    base = "http://127.0.0.1:%d/harness.html" % port

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            ctx = browser.new_context()
            page = ctx.new_page()
            hits: list[dict] = []
            fail_mode = {"on": False}

            def route(r):
                req = r.request
                if "/api/funnel/event" in req.url:
                    if fail_mode["on"]:
                        return r.abort()
                    try:
                        hits.append(json.loads(req.post_data or "{}"))
                    except Exception:                        # noqa: BLE001
                        hits.append({"_raw": req.post_data})
                    return r.fulfill(status=200, content_type="application/json", body='{"ok":true}')
                if "/api/captain/account/register" in req.url:
                    try:
                        body = json.loads(req.post_data or "{}")
                    except Exception:                        # noqa: BLE001
                        body = {}
                    hits.append({"_register": body})
                    return r.fulfill(status=200, content_type="application/json",
                                     body=json.dumps({"ok": True, "account": {"id": "acc1", "username": body.get("username"),
                                                                              "nick": "tester"}, "token": "tok"}))
                return r.continue_()

            page.route("https://donjul-api.onrender.com/**", route)
            page.route("**/api/**", route)

            print("[1] 페이지 진입 — 7개 파라미터 보관 + visit·landing_view 세션당 1회")
            url = (base + "?utm_source=nighthawk&utm_medium=card&utm_campaign=funnel&utm_content=pp-1"
                          "&service=captain-ai&job_id=nh-20261219-abcd1234&factory_id=3")
            page.goto(url)
            page.wait_for_timeout(300)
            events = [h.get("t") for h in hits if "t" in h]
            ok(events.count("visit") == 1 and events.count("landing_view") == 1, f"비콘 1회씩: {events}")
            v = next((h for h in hits if h.get("t") == "visit"), {})
            ok(v.get("utm_source") == "nighthawk" and v.get("utm_medium") == "card" and v.get("utm_campaign") == "funnel"
               and v.get("utm_content") == "pp-1" and v.get("service") == "captain-ai"
               and v.get("job_id") == "nh-20261219-abcd1234" and v.get("factory_id") == "3",
               f"비콘 body 7개 파라미터: { {k: v.get(k) for k in ('utm_source','utm_medium','utm_campaign','utm_content','service','job_id','factory_id')} }")
            attr = page.evaluate("JSON.parse(sessionStorage.getItem('cpt.attr.v1') || '{}')")
            ok(attr.get("utm_source") == "nighthawk" and attr.get("job_id") == "nh-20261219-abcd1234",
               f"sessionStorage 보관: {attr}")
            ok(set(attr.keys()) <= {"utm_source", "utm_medium", "utm_campaign", "utm_content", "service", "job_id", "factory_id"},
               "보관 키는 정확히 7개 파라미터뿐(개인정보 0건)")

            print("[2] 새로고침 — 같은 세션 중복 비콘 0")
            n_before = len([h for h in hits if "t" in h])
            page.reload()
            page.wait_for_timeout(300)
            n_after = len([h for h in hits if "t" in h])
            ok(n_after == n_before == 2, f"reload 후 비콘 증가 0 ({n_before} → {n_after})")

            print("[3] register 요청 body 에 attribution 동봉")
            page.evaluate("window.CPT_AUTH.register({username:'tester1', password:'pass1234word', nick:'테스터'})")
            page.wait_for_timeout(300)
            reg = next((h["_register"] for h in hits if "_register" in h), {})
            ok(reg.get("utm_source") == "nighthawk" and reg.get("utm_medium") == "card"
               and reg.get("utm_campaign") == "funnel" and reg.get("utm_content") == "pp-1"
               and reg.get("job_id") == "nh-20261219-abcd1234" and reg.get("factory_id") == "3"
               and reg.get("service") == "captain-ai",
               f"register body attribution: { {k: reg.get(k) for k in ('utm_source','utm_medium','utm_campaign','utm_content','service','job_id','factory_id')} }")
            ok(reg.get("password") == "pass1234word" and reg.get("username") == "tester1", "기존 가입 필드 보존")

            print("[4] 개인정보 모양 UTM 값 — 통째로 버림")
            ctx2 = browser.new_context()
            page2 = ctx2.new_page()
            hits2: list[dict] = []
            page2.route("https://donjul-api.onrender.com/**", lambda r: (hits2.append(json.loads(r.request.post_data or "{}")),
                                                                       r.fulfill(status=200, content_type="application/json", body='{"ok":true}')))
            page2.goto(base + "?utm_source=a@b.com&utm_medium=010-1234-5678&utm_content=ok-1")
            page2.wait_for_timeout(300)
            attr2 = page2.evaluate("JSON.parse(sessionStorage.getItem('cpt.attr.v1') || '{}')")
            ok("utm_source" not in attr2 and "utm_medium" not in attr2 and attr2.get("utm_content") == "ok-1",
               f"PII 값 차단 · 정상 값만 보관: {attr2}")
            ok(all("a@b.com" not in json.dumps(h) and "010-1234-5678" not in json.dumps(h) for h in hits2),
               "비콘에도 개인정보 0건")

            print("[5] 파라미터 없는 진입 — 기본 service 로 visit 1회 (랜딩 뷰도 1회)")
            ctx3 = browser.new_context()
            page3 = ctx3.new_page()
            hits3: list[dict] = []
            page3.route("https://donjul-api.onrender.com/**", lambda r: (hits3.append(json.loads(r.request.post_data or "{}")),
                                                                       r.fulfill(status=200, content_type="application/json", body='{"ok":true}')))
            page3.goto(base)
            page3.wait_for_timeout(300)
            ev3 = [h.get("t") for h in hits3]
            ok(ev3.count("visit") == 1 and hits3[0].get("service") == "captain-ai", f"기본 진입 비콘: {ev3} / service {hits3[0].get('service')}")

            print("[6] 비콘 실패(네트워크 오류)여도 페이지·기능 무영향")
            ctx4 = browser.new_context()
            page4 = ctx4.new_page()
            page4.route("https://donjul-api.onrender.com/**", lambda r: r.abort())
            errs: list = []
            page4.on("pageerror", lambda e: errs.append(str(e)))
            page4.goto(url)
            page4.wait_for_timeout(300)
            ok(page4.evaluate("typeof window.CPT_FUNNEL === 'object' && typeof window.CPT_AUTH === 'object'") is True and not errs,
               f"비콘 실패에도 스크립트 정상 · pageerror {len(errs)}건")
            ok(page4.evaluate("JSON.parse(sessionStorage.getItem('cpt.attr.v1') || '{}').utm_source") == "nighthawk",
               "실패해도 attribution 보관은 유지")
            browser.close()
    finally:
        srv.shutdown()

    print()
    if FAILS:
        print("❌ 실패 %d건:" % len(FAILS))
        for f in FAILS:
            print("   -", f)
        return 1
    print("✅ 유입 비콘·UTM 전달 전체 통과")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
