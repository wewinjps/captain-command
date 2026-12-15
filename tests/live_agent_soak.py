#!/usr/bin/env python3
"""에이전트 완주율(soak) 측정 — 서로 다른 사이트 5건을 실제로 완주시키고 성공률·시간·검수점수를 잰다.

실행: LD_LIBRARY_PATH=/workspace/.chromedeps/lib python3 tests/live_agent_soak.py [건수]
결과: /workspace/reports/agent-99-2026-12-16/soak.json
"""
import json
import os
import sys
import time

from playwright.sync_api import sync_playwright

OUT = "/workspace/reports/agent-99-2026-12-16"
LIVE = "https://wewinjps.github.io/captain-command/"
N = int(sys.argv[1]) if len(sys.argv) > 1 else 5

TASKS = [
    ("https://news.ycombinator.com/", "첫 화면 상위 기사 5건을 제목·링크 표로 정리해 줘."),
    ("https://example.com/", "이 페이지의 제목과 본문 요지를 3줄로 정리해 줘."),
    ("https://en.wikipedia.org/wiki/South_Korea", "첫 문단과 목차 소제목 5개를 뽑아 표로 정리해 줘."),
    ("https://github.com/trending", "오늘의 트렌딩 저장소 5건을 이름·언어·설명으로 표로 정리해 줘."),
    ("https://news.ycombinator.com/best", "베스트 기사 5건을 제목·링크로 표로 정리해 줘."),
]

with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 1100}, locale="ko-KR")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(LIVE + "?noboot=1", wait_until="load")
    pg.wait_for_timeout(1200)
    if pg.is_visible("#gateSkip"):
        pg.click("#gateSkip")
        pg.wait_for_timeout(300)
    pg.click("#tabBtnAgent")
    pg.wait_for_timeout(300)

    runs = []
    for i, (url, goal) in enumerate(TASKS[:N]):
        pg.fill("#agentInput", url + " " + goal)
        t0 = time.time()
        pg.click("#agentForm .chat-send")
        done = False
        while time.time() - t0 < 300:
            pg.wait_for_timeout(2500)
            try:
                if (pg.eval_on_selector_all("#agentRail .agent-step.done", "e=>e.length") >= 5
                        and pg.eval_on_selector_all("#agentLog .msg.ai", "e=>e.length") > i):
                    body = pg.inner_text("#agentLog .msg.ai:last-child")
                    if "실행 결과" in body or "실패" in body or "중단" in body:
                        done = True
                        break
            except Exception:
                pass
        sec = round(time.time() - t0, 1)
        info = pg.evaluate("""() => {
            const msgs = window.CPT_AGENT.messages();
            const last = [...msgs].reverse().find(m => m.role === 'ai' && !m.thinking);
            return { text: last ? last.text : '', warn: last ? last.warn : '', meta: last ? last.meta : '',
                     err: last ? (last.error || '') : '', hasTask: !!(last && last.task),
                     taskStatus: last && last.task ? last.task.status : '',
                     rows: last && last.task ? (last.task.data.tables || []).map(t => (t.rows || t).length) : [] };
        }""")
        ok = done and "실행 결과" in info["text"] and len(info["text"]) > 200
        runs.append({"url": url, "goal": goal, "sec": sec, "ok": ok,
                     "task": info["taskStatus"], "has_task": info["hasTask"], "rows": info["rows"],
                     "warn": info["warn"], "meta": info["meta"], "chars": len(info["text"]),
                     "error": info["err"]})
        print(("PASS " if ok else "FAIL ") + url + "  %.1fs  task=%s  %s" % (sec, info["taskStatus"], info["warn"][:60]))
    b.close()

passed = sum(1 for r in runs if r["ok"])
out = {"at": time.strftime("%Y-%m-%d %H:%M:%S"), "runs": runs, "passed": passed, "total": len(runs),
       "rate": round(passed / len(runs) * 100, 1) if runs else 0,
       "avg_sec": round(sum(r["sec"] for r in runs) / len(runs), 1) if runs else 0,
       "errors": errs[:5]}
json.dump(out, open(os.path.join(OUT, "soak.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("\n== 완주 %d/%d (%.1f%%) · 평균 %.1fs ==" % (passed, len(runs), out["rate"], out["avg_sec"]))
