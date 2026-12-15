#!/usr/bin/env python3
"""캡틴 AI 라이브 실전 채점 — 1번 일반 AI · 2번 에이전트(브라우저 완주) · 산출물(HTML/PDF) · 멀티모달

실제 공개 앱(https://wewinjps.github.io/captain-command/)을 크로미움으로 열어 누르고, 화면에 실제로
나온 것만 확인한다. 비용 0원(무료 키).

실행:  LD_LIBRARY_PATH=/workspace/.chromedeps/lib python3 tests/live_agent_e2e.py
결과:  /workspace/reports/agent-99-2026-12-16/e2e.json  + 스크린샷
"""
from __future__ import annotations

import json
import os
import time

from playwright.sync_api import sync_playwright

LIVE = "https://wewinjps.github.io/captain-command/"
OUT = "/workspace/reports/agent-99-2026-12-16"
SHOTS = os.path.join(OUT, "shots")
os.makedirs(SHOTS, exist_ok=True)

WEB_URL = "https://news.ycombinator.com/"
WEB_GOAL = "이 사이트 첫 화면의 상위 기사 5건을 제목과 링크로 표로 정리하고, 공통 주제를 3줄로 요약해 줘."

results = []


def check(name, ok, detail=""):
    results.append({"check": name, "ok": bool(ok), "detail": str(detail)[:600]})
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else " — " + str(detail)[:400]))


def wait_text(page, sel, min_len=40, timeout=180):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            txt = page.inner_text(sel)
        except Exception:
            txt = ""
        if txt and len(txt.strip()) >= min_len:
            return txt, time.time() - t0
        page.wait_for_timeout(1500)
    try:
        return page.inner_text(sel), time.time() - t0
    except Exception:
        return "", time.time() - t0


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 1280, "height": 1000}, locale="ko-KR",
                            accept_downloads=True)
        page = ctx.new_page()
        errors = []
        bad = []
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        page.on("console", lambda m: errors.append("console." + m.type + ": " + m.text)
                if m.type == "error" else None)
        page.on("response", lambda r: bad.append("%s %s" % (r.status, r.url[:110]))
                if r.status >= 400 else None)

        page.goto(LIVE + "?noboot=1", wait_until="load")
        page.wait_for_timeout(1200)
        if page.is_visible("#gateSkip"):
            page.click("#gateSkip")
            page.wait_for_timeout(400)
        try:
            page.select_option("#langSelect", "ko")
        except Exception:
            pass
        page.wait_for_timeout(500)

        # ── ① 1번 일반 AI ─────────────────────────────────────────
        t0 = time.time()
        page.fill("#chatInput", "한국어로. 퇴근 후 30분 운동을 4주 이어가려면 첫 주에 할 일 3가지만, 각 한 줄로.")
        page.click("#chatSend")
        txt, waited = wait_text(page, "#chatLog .msg.ai:last-child .bubble-md", 60, 120)
        sec = time.time() - t0
        check("① 1번 일반 AI 응답", len(txt) > 60, "%.1fs / %d자" % (sec, len(txt)))
        check("① 1번 응답이 한국어", any("\uac00" <= c <= "\ud7a3" for c in txt), txt[:80])
        page.screenshot(path=os.path.join(SHOTS, "01-free.png"))

        # ── ② 2번 에이전트 — 실제 브라우저 완주 ───────────────────
        page.click("#tabBtnAgent")
        page.wait_for_timeout(400)
        page.fill("#agentInput", WEB_URL + " " + WEB_GOAL)
        t0 = time.time()
        page.click("#agentForm .chat-send")
        # 진행 단계가 실제로 움직이는지 (레일)
        rail_seen = set()
        deadline = time.time() + 260
        while time.time() < deadline:
            page.wait_for_timeout(2000)
            try:
                labels = page.eval_on_selector_all("#agentRail .agent-step",
                                                   "els => els.map(e => e.textContent + ':' + e.className)")
                rail_seen.update(labels)
            except Exception:
                pass
            try:
                done = page.eval_on_selector_all("#agentRail .agent-step.done", "e => e.length")
            except Exception:
                done = 0
            try:
                body = page.inner_text("#agentLog")
            except Exception:
                body = ""
            if done >= 5 and "실행 결과" in body:
                break
        agent_sec = time.time() - t0
        body = page.inner_text("#agentLog")
        bubble = ""
        try:
            bubble = page.inner_text("#agentLog .msg.ai:last-child")
        except Exception:
            pass
        page.screenshot(path=os.path.join(SHOTS, "02-agent.png"), full_page=False)

        check("② 에이전트 응답 도착", "실행 결과" in body, "%.1fs" % agent_sec)
        check("② 5단계 레일 완료", page.eval_on_selector_all("#agentRail .agent-step.done", "e => e.length") >= 5,
              page.inner_text("#agentRail"))
        for h in ("한 줄 목표", "실행 계획", "실행 결과", "다음 단계"):
            check("② 제목 '%s'" % h, h in body)
        check("② 실제 브라우저 표/데이터", bool(page.query_selector(".chat-bt .bt-table, .chat-bt .bt-item")),
              "표 없음")
        check("② 자체 검수 표시", "자체 검수" in bubble, bubble[-200:])
        check("② 웹 수집 반영 표시", ("웹 수집 반영" in bubble) or ("BROWSER" in body), bubble[:200])
        check("② 실패/차단 사유 숨기지 않음", not ("browserFailed" in body), body[-200:])

        # ── ③ 산출물 HTML → 공유 링크 · PDF ──────────────────────
        page.fill("#agentInput", "한국어로. 부가세 포함/제외 계산기를 완결된 HTML 한 파일로 만들어 줘. "
                                 "doctype·charset·viewport·CSS·JS 내장, 입력 3개(공급가액·세율·포함여부), 결과 3개.")
        page.click("#agentForm .chat-send")
        t0 = time.time()
        artbar = False
        while time.time() - t0 < 240:
            page.wait_for_timeout(2500)
            if page.query_selector("#agentLog .msg.ai:last-child .artbar"):
                artbar = True
                break
        check("③ 산출물 줄(.html/미리보기/공유/PDF)", artbar, "artbar 없음")
        page.screenshot(path=os.path.join(SHOTS, "03-artifact.png"))

        share_ok = False
        if artbar:
            try:
                info = page.evaluate("""() => {
                    const msgs = window.CPT_AGENT.messages();
                    const last = [...msgs].reverse().find(m => m.role === 'ai' && m.text);
                    const list = window.CPT_DELIVER.artifacts(last.text);
                    if (!list.length) return {ok:false, why:'no-artifact'};
                    const html = window.CPT_DELIVER.polishHtml(list[0].code);
                    return {ok:true, html: html.slice(0,80), len: html.length,
                            hasDoctype: /<!doctype/i.test(html), hasViewport: /viewport/i.test(html),
                            hasScript: /<script/i.test(html), partial: !!list[0].partial};
                }""")
                check("③ 산출물 파싱(doctype·viewport·script)",
                      info.get("ok") and info.get("hasDoctype") and info.get("hasViewport") and info.get("hasScript"), info)
                # 공유 링크 생성 → 새 탭에서 실제로 열리는지
                page.click("#agentLog .msg.ai:last-child [data-artact='share']")
                page.wait_for_timeout(1500)
                url = page.evaluate("""async () => {
                    const msgs = window.CPT_AGENT.messages();
                    const last = [...msgs].reverse().find(m => m.role === 'ai' && m.text);
                    const list = window.CPT_DELIVER.artifacts(last.text);
                    const html = window.CPT_DELIVER.polishHtml(list[0].code);
                    try { return await window.CPT_DELIVER.shareUrl(html); } catch (e) { return ''; }
                }""")
                if url:
                    pg2 = ctx.new_page()
                    pg2.goto(url, wait_until="load")
                    pg2.wait_for_timeout(900)
                    body2 = pg2.inner_text("body")
                    share_ok = len(url) > 40 and ("부가세" in body2 or "VAT" in body2 or "계산" in body2)
                    pg2.screenshot(path=os.path.join(SHOTS, "04-share.png"))
                    pg2.close()
                check("③ 공유 링크 열림(0원·계정 없이)", share_ok, (url or "")[:120])
            except Exception as e:                    # noqa: BLE001
                check("③ 산출물 파싱", False, type(e).__name__ + ": " + str(e)[:200])

            # PDF — 실제 .pdf 파일이 내려오는지
            try:
                with page.expect_download(timeout=60000) as dl:
                    page.click("#agentLog .msg.ai:last-child [data-artact='pdf']")
                d = dl.value
                path = os.path.join(SHOTS, "artifact.pdf")
                d.save_as(path)
                head = open(path, "rb").read(5)
                check("③ PDF 다운로드(%PDF)", head == b"%PDF-" and os.path.getsize(path) > 12000,
                      "%s / %d bytes" % (head, os.path.getsize(path)))
            except Exception as e:                    # noqa: BLE001
                check("③ PDF 다운로드", False, type(e).__name__ + ": " + str(e)[:200])

        # ── ④ 멀티모달(사진) ─────────────────────────────────────
        try:
            from PIL import Image, ImageDraw
            img_path = os.path.join(OUT, "vision-test.png")
            im = Image.new("RGB", (400, 260), "white")
            dr = ImageDraw.Draw(im)
            dr.ellipse((20, 20, 180, 180), fill=(220, 30, 30))
            dr.rectangle((220, 60, 380, 220), fill=(30, 80, 220))
            im.save(img_path)
            page.set_input_files("#agentFileImage", img_path)
            page.wait_for_timeout(1200)
            page.fill("#agentInput", "이 사진에 있는 도형을 색과 모양으로 설명해 줘. 두 문장.")
            page.click("#agentForm .chat-send")
            txt2, _ = wait_text(page, "#agentLog .msg.ai:last-child .bubble-md", 30, 150)
            hit = sum(1 for k in ("빨", "파", "원", "네모", "사각", "red", "blue") if k in txt2.lower())
            check("④ 사진 읽기(도형 2개 설명)", hit >= 2 and len(txt2) > 25, "hit=%d / %s" % (hit, txt2[:120]))
            page.screenshot(path=os.path.join(SHOTS, "05-vision.png"))
        except Exception as e:                        # noqa: BLE001
            check("④ 사진 읽기", False, type(e).__name__ + ": " + str(e)[:200])

        check("콘솔 오류 0", len(errors) == 0, json.dumps(errors[:5], ensure_ascii=False))
        results.append({"check": "4xx/5xx 응답 기록", "ok": True,
                        "detail": json.dumps(bad[:8], ensure_ascii=False)})
        b.close()

    passed = sum(1 for r in results if r["ok"])
    out = {"at": time.strftime("%Y-%m-%d %H:%M:%S"), "url": LIVE, "passed": passed,
           "total": len(results), "percent": round(passed / len(results) * 100, 1), "checks": results}
    with open(os.path.join(OUT, "e2e.json"), "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)
    print("\n== 라이브 실전 %d/%d (%.1f%%) ==" % (passed, len(results), out["percent"]))
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
