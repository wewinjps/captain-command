#!/usr/bin/env python3
"""라이브 화면 검증 — 2번 AI 에이전트가 '이론' 대신 실제 실행 단계/파일을 보여 주는지.

공개 앱(https://wewinjps.github.io/captain-command/)을 크로미움으로 열어 QA 계정으로 로그인하고,
대표 지시 "고서를 찾아 번역해서 팔자"를 실제로 보낸 뒤 화면에 나온 것만 확인한다.

실행: LD_LIBRARY_PATH=/workspace/.chromedeps/lib python3 tests/live_action_first.py
"""
from __future__ import annotations

import json
import os
import time

from playwright.sync_api import sync_playwright

LIVE = "https://wewinjps.github.io/captain-command/"
OUT = "/workspace/reports/action-first-2026-12-17"
SHOTS = os.path.join(OUT, "shots")
os.makedirs(SHOTS, exist_ok=True)
USER = os.environ.get("QA_USER") or "agentqa1217"
PW = os.environ.get("QA_PW") or "Qa!1217pass"
INSTR = os.environ.get("INSTR") or "고서를 찾아 번역해서 팔자"

results = []


def check(name, ok, detail=""):
    results.append({"check": name, "ok": bool(ok), "detail": str(detail)[:600]})
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else " — " + str(detail)[:400]))


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 430, "height": 932}, locale="ko-KR",
                            accept_downloads=True, user_agent=(
                                "Mozilla/5.0 (Linux; Android 14; SM-F731N) AppleWebKit/537.36 "
                                "(KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36"))
        page = ctx.new_page()
        errors, bad = [], []
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        page.on("console", lambda m: errors.append("console.error: " + m.text) if m.type == "error" else None)
        page.on("response", lambda r: bad.append("%s %s" % (r.status, r.url[:110])) if r.status >= 400 else None)

        page.goto(LIVE + "?noboot=1", wait_until="load")
        page.wait_for_timeout(1500)
        page.screenshot(path=os.path.join(SHOTS, "00-open.png"))

        # ── 로그인 (QA 계정) ────────────────────────────────────
        logged = False
        try:
            if page.is_visible("#gateTabLogin"):
                page.click("#gateTabLogin")
                page.wait_for_timeout(300)
                page.fill("#gateUserL", USER)
                page.fill("#gatePwL", PW)
                page.click("#gateGo")
                page.wait_for_timeout(3500)
                logged = not page.is_visible("#gateOverlay:not([hidden])") if page.query_selector("#gateOverlay") else True
            else:
                logged = True
        except Exception as e:
            print("login flow:", e)
        check("QA 계정 로그인", logged, page.inner_text("#gateErr") if page.query_selector("#gateErr") else "")
        page.screenshot(path=os.path.join(SHOTS, "01-login.png"))

        # ── 2번 에이전트 ───────────────────────────────────────
        try:
            page.click("#gateSkip") if page.is_visible("#gateSkip") else None
        except Exception:
            pass
        page.click("#tabBtnAgent")
        page.wait_for_timeout(600)
        page.fill("#agentInput", INSTR)
        page.click("#agentForm .chat-send")

        seen_tools = set()
        final = ""
        t0 = time.time()
        deadline = t0 + 240
        while time.time() < deadline:
            page.wait_for_timeout(2500)
            try:
                rows = page.eval_on_selector_all(
                    "#agentLog .agx-step",
                    "els => els.map(e => ({ cls: e.className, txt: e.textContent }))")
            except Exception:
                rows = []
            for r in rows:
                seen_tools.add((r.get("txt") or "")[:40])
            try:
                final = page.inner_text("#agentLog .msg.ai:last-child")
            except Exception:
                final = ""
            if rows and "실행" not in (page.inner_text("#agentRail") or "") and final:
                # 마지막 단계 후 답이 붙었는지
                if "지금 바로 해봤어요" in final or "남은 한" in final or "막힌 구간" in final:
                    break
        took = time.time() - t0
        page.screenshot(path=os.path.join(SHOTS, "02-agent-steps.png"))
        page.screenshot(path=os.path.join(SHOTS, "03-agent-full.png"), full_page=True)

        n_steps = page.eval_on_selector_all("#agentLog .agx-step", "e => e.length")
        n_ok = page.eval_on_selector_all("#agentLog .agx-step.ok", "e => e.length")
        files = page.eval_on_selector_all("#agentLog .agx-file", "e => e.length")
        nexts = page.eval_on_selector_all("#agentLog .agx-next", "e => e.length")

        check("실행 단계가 화면에 보임", n_steps >= 3, "%d단계(성공 %d)" % (n_steps, n_ok))
        check("실제 파일 다운로드 버튼", files >= 1, "%d개" % files)
        check("답이 결과 중심(지금 바로 해봤어요)", "지금 바로 해봤어요" in final, final[:120])
        check("PDF 링크 실제 포함", ".pdf" in final or "내려받기" in final, final[-200:])
        check("출처(구텐베르크/위키문헌) 표시", ("gutenberg.org" in final) or ("wikisource.org" in final), "")
        check("이론 나열 아님(1.~하세요 패턴 없음)",
              not any(x in final for x in ("1. 사이트에 접속하세요", "2. 번역하세요", "~할 수 있습니다")), "")
        check(f"{int(took)}초 안에 완료", took < 240, "%.1fs" % took)

        # ── 파일 실제 내려받기 ────────────────────────────────
        dl_ok, dl_name, dl_size = False, "", 0
        try:
            with page.expect_download(timeout=60000) as di:
                page.click("#agentLog .agx-file")
            d = di.value
            path = os.path.join(OUT, "download.pdf")
            d.save_as(path)
            dl_ok = os.path.getsize(path) > 10000
            dl_name = d.suggested_filename
            dl_size = os.path.getsize(path)
            with open(path, "rb") as f:
                dl_ok = dl_ok and f.read(5) == b"%PDF-"
        except Exception as e:
            print("download:", e)
        check("PDF 실제 내려받기", dl_ok, "%s %d bytes" % (dl_name, dl_size))

        check("콘솔 치명 오류 0", len([e for e in errors if "favicon" not in e]) == 0, errors[:3])
        check("API 4xx/5xx 없음", len([x for x in bad if "/api/" in x and " 404 " not in x]) == 0, bad[:4])

        out = {"at": time.strftime("%Y-%m-%d %H:%M:%S"), "instruction": INSTR, "steps": n_steps,
               "ok_steps": n_ok, "files": files, "next_cards": nexts, "took_s": round(took, 1),
               "final": final, "download": {"name": dl_name, "bytes": dl_size, "ok": dl_ok},
               "checks": results, "errors": errors[:8], "bad": bad[:8]}
        with open(os.path.join(OUT, "ui-e2e.json"), "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, indent=2)
        print("saved", os.path.join(OUT, "ui-e2e.json"))
        b.close()
    fails = [r for r in results if not r["ok"]]
    print("\n%d/%d PASS" % (len(results) - len(fails), len(results)))
    return 0 if not fails else 2


if __name__ == "__main__":
    raise SystemExit(main())
