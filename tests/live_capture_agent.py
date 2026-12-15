#!/usr/bin/env python3
"""라이브 에이전트 답변 1건 캡처 — 화면에 실제로 나온 본문·검수·브라우저 수집 기록을 JSON 으로 남긴다.

실행: LD_LIBRARY_PATH=/workspace/.chromedeps/lib python3 tests/live_capture_agent.py [URL] [목표]
결과: /workspace/reports/agent-99-2026-12-16/agent-answer.json + shots/02b-agent-full.png
"""
import json
import os
import sys
import time

from playwright.sync_api import sync_playwright

OUT = "/workspace/reports/agent-99-2026-12-16"
LIVE = "https://wewinjps.github.io/captain-command/"
URL = sys.argv[1] if len(sys.argv) > 1 else "https://news.ycombinator.com/"
GOAL = sys.argv[2] if len(sys.argv) > 2 else "이 사이트 첫 화면의 상위 기사 5건을 제목과 링크로 표로 정리하고, 공통 주제를 3줄로 요약해 줘."
os.makedirs(os.path.join(OUT, "shots"), exist_ok=True)

with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 1200}, locale="ko-KR")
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
    pg.fill("#agentInput", URL + " " + GOAL)
    t0 = time.time()
    pg.click("#agentForm .chat-send")
    while time.time() - t0 < 300:
        pg.wait_for_timeout(2500)
        try:
            if (pg.eval_on_selector_all("#agentRail .agent-step.done", "e=>e.length") >= 5
                    and "실행 결과" in pg.inner_text("#agentLog")):
                break
        except Exception:
            pass
    sec = time.time() - t0
    data = pg.evaluate("""() => {
        const msgs = window.CPT_AGENT.messages();
        const last = [...msgs].reverse().find(m => m.role === 'ai' && !m.thinking);
        return { text: last ? last.text : '', meta: last ? last.meta : '', warn: last ? last.warn : '',
                 task: last && last.task ? {status: last.task.status, final_url: last.task.final_url,
                    rows: (last.task.data.tables || []).map(t => (t.rows || t).length),
                    links: (last.task.data.links || []).length,
                    notes: last.task.notes, timing: last.task.timing_ms} : null,
                 rail: [...document.querySelectorAll('#agentRail .agent-step')].map(e => e.textContent + ':' + e.className) };
    }""")
    data["sec"] = round(sec, 1)
    data["errors"] = errs[:5]
    json.dump(data, open(os.path.join(OUT, "agent-answer.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)
    pg.screenshot(path=os.path.join(OUT, "shots", "02b-agent-full.png"), full_page=True)
    print("sec", round(sec, 1), "| meta", data["meta"])
    print("warn", data["warn"])
    print("task", json.dumps(data["task"], ensure_ascii=False)[:300])
    print("len", len(data["text"]))
    b.close()
