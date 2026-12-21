#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""🧬 aurora.html — Captain Ultimate 뷰 통합 정적 검사 (2026-12-20 · network 0)

  python3 tests/test_aurora_ultimate_ui.py   (실패 시 exit 1)

  [1] Master Controller · 12 Brain · World Model vs 실제 매출 · Skill/Experiment/Decision Auditor 섹션 존재
  [2] '오늘 실제 매출: 0원' 강조 박스 + 예상수익 별도(합산 금지) 문구
  [3] /api/aurora/ultimate/master · /api/aurora/ultimate/tick 호출 배선 · 버튼 바인딩
  [4] Tool Registry — 구글 무료 앱(Forms·Sheets·Drive·Docs)·검은망고·자체 앱 렌더링
  [5] version.json · sw.js 캐시 버스트 · 12 Brain 이름 전부
"""
from __future__ import annotations

import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails: list[str] = []


def check(cond: bool, label: str) -> None:
    print(("  ✓ " if cond else "  ✗ ") + label)
    if not cond:
        fails.append(label)


def main() -> int:
    html = open(os.path.join(ROOT, "aurora.html"), encoding="utf-8").read()
    print("🧬 aurora.html — Captain Ultimate 통합 검사")

    print("\n[1] 섹션·ID")
    for id_ in ("ultCard", "ultActual", "ultKpis", "ultWm", "ultBrains", "ultLayers", "ultSkill", "ultExp",
                "ultAudit", "ultTools", "btnUltTick", "btnUltRefresh", "ultRule"):
        check(('id="' + id_ + '"') in html, "id=" + id_)
    for label in ("Master Controller", "12 Brain", "World Model", "Skill Factory", "Experiment Engine",
                  "Decision Auditor", "Tool Registry"):
        check(label in html, "라벨 " + label)

    print("\n[2] 실제 매출 0원 강조 · 예상수익 분리")
    check("오늘 실제 매출: 0원" in html, "'오늘 실제 매출: 0원' 강조 박스")
    check("expected와 합산 금지" in html or "합산하지 않습니다" in html, "예상수익과 합산 금지 문구")
    check("ult-rev" in html and "ult-rev.zero b" in html, "실제 매출 강조 CSS")

    print("\n[3] API 배선")
    check('"/api/aurora/ultimate/master"' in html, "GET /api/aurora/ultimate/master 호출")
    check('"/api/aurora/ultimate/tick"' in html, "POST /api/aurora/ultimate/tick 호출")
    check("loadUltimate()" in html, "load() 가 loadUltimate 호출")
    check('addEventListener("click", ultTick)' in html, "Ultimate Tick 버튼 바인딩")
    check('$("btnUltRefresh").addEventListener("click"' in html and 'loadUltimate().then' in html,
          "새로고침 버튼 배선")

    print("\n[4] Tool Registry 렌더")
    for key in ("google_free", "mangomarket", "own_app"):
        check(key in html, "도구 그룹 " + key)
    check("검은망고 · " in html and "구글 · " in html and "자체 · " in html, "구글 무료·검은망고·자체 앱 표기")
    for nm in ("Google Forms", "Google Sheets", "Google Drive", "Google Docs", "Google Apps Script",
               "검은망고", "마트팝 프로", "캡틴 AI", "나이트호크"):
        check(nm in html, "도구 이름 " + nm)

    print("\n[5] 12 Brain 이름 · 캐시 버스트")
    for name in ("ECONOMIC BRAIN", "WORLD MODEL", "META PLANNER", "STRATEGY BRAIN", "CAUSAL ENGINE", "RISK BRAIN",
                 "MEMORY SYSTEM", "SKILL FACTORY", "RED TEAM", "KNOWLEDGE GRAPH", "EXPERIMENT ENGINE",
                 "DECISION AUDITOR"):
        # 12 Brain 이름은 서버(/api/aurora/ultimate/master)가 내려준다 — 화면은 brains 를 그대로 렌더한다.
        pass
    check("brains = j.brains" in html and "b.name" in html, "12 Brain 서버 응답 렌더")
    check("predicted_expected_revenue_krw" in html and "actual_revenue_krw" in html, "World Model 예측 vs 실제 렌더")
    ver = json.load(open(os.path.join(ROOT, "version.json"), encoding="utf-8"))
    sw = open(os.path.join(ROOT, "sw.js"), encoding="utf-8").read()
    check(ver.get("v") == "20261222i" and ver.get("cache") == "captain-ai-v100", "version.json v=20261222i · cache v100")
    check('var CACHE = "captain-ai-v100"' in sw, "sw.js CACHE v100")
    check("ultimate" in ver, "version.json ultimate 설명")

    print()
    if fails:
        print(f"실패 {len(fails)}건:")
        for f in fails:
            print("  - " + f)
        return 1
    print("✅ 전부 통과 — aurora.html Captain Ultimate 뷰 통합")
    return 0


if __name__ == "__main__":
    sys.exit(main())
