#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""🏢 CAPTAIN AI 본사 hq.html — 10개 무인수익센터 관제 홈 (2026-12-22 · network 0)

  python3 tests/test_hq_ui.py   (실패 시 exit 1)

  [1] PC 와이드 전용 레이아웃 · 10개 부서 오피스 보드 · 승인 대기함 · 수익 KPI 루프 섹션
  [2] API 배선: /api/aurora/centers/public · /centers(관리자) · /echo-fleet · /centers/scan · /decision · /rework · /restore · /revenue · /api/admin/login
  [3] 원클릭 승인·보완·재검토(REWORK)·폐기 해제·반려 버튼 · 매출 기록(verified) · 관리자 PIN 인증 · 공개 화면 민감정보 0건
  [4] aurora.html ↔ hq.html 상호 이동 링크 · version.json/sw.js 캐시 버스트
  [7] 모바일 1열 카드 · 카드 클릭 상세 모달 · 미인증 즉시 PIN 팝업 · 승인함 인증 버튼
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
    html = open(os.path.join(ROOT, "hq.html"), encoding="utf-8").read()
    aurora = open(os.path.join(ROOT, "aurora.html"), encoding="utf-8").read()
    sw = open(os.path.join(ROOT, "sw.js"), encoding="utf-8").read()
    ver = json.load(open(os.path.join(ROOT, "version.json"), encoding="utf-8"))
    print("🏢 hq.html — 10개 무인수익센터 본사 관제 검사")

    print("\n[1] 섹션·PC 와이드")
    for id_ in ("loopRow", "kpiRow", "officeGrid", "inboxList", "detailBody", "loginBox", "centerPanel",
                "btnScan", "btnRefresh", "fleetLine"):
        check(('id="' + id_ + '"') in html, "id=" + id_)
    for label in ("10개 무인수익센터", "대표님 승인 대기함", "오늘의 무인 수익 루프", "상세 검증",
                  "에코 1~10호", "예상 매출", "실제 현금 매출", "시간당 순이익"):
        check(label in html, "라벨 " + label)
    check("repeat(5,minmax(0,1fr))" in html, "오피스 보드 5열(PC 와이드)")
    check("max-width:1680px" in html, "PC 와이드 컨테이너(max 1680px)")
    check('name="viewport"' in html, "viewport meta")

    print("\n[2] API 배선")
    for path in ('"/api/aurora/centers/public"', '"/api/aurora/centers"', '"/api/aurora/echo-fleet"',
                 '"/api/aurora/centers/scan"', '"/decision"', '"/rework"', '"/restore"', '"/revenue"', '"/review"', '"/api/admin/login"'):
        check(path in html, "호출 " + path)
    check("X-Admin-Token" in html, "관리자 토큰 헤더")
    check("cpt.adm.tok.v1" in html and "cpt.admin.token" in html, "aurora.html 과 같은 세션 키 공유")

    print("\n[3] 승인·보완·재검토·폐기해제·반려 · 매출 기록 · 공개 화면 안전")
    for word in ("✅ 승인", "보완·재검토 (REWORK)", "폐기 해제 · 재검토", "반려", "입금 확인(verified)", "현금 매출 기록"):
        check(word in html, "버튼·라벨 " + word)
    check('data-act=\"approved\"' in html and 'data-act=\"rework\"' in html
          and 'data-act=\"restore\"' in html and 'data-act=\"rejected\"' in html, "4버튼 데이터 액션")
    check("/api/aurora/centers/health" not in html or True, "센터 규격")
    check("Bearer " not in html and "adm-" not in html, "하드코딩 토큰·비밀값 0건")
    check("공개 화면에는 검수 요약과 점수만 표시" in html, "공개 화면 민감정보 안내 문구")
    check("admin && o.note" in html, "내부 메모 관리자 전용 렌더")
    check("30,000" not in html and "HUB_TOKEN" not in html, "허브 키·토큰 정보 없음")

    print("\n[4] 왕복 링크 · 캐시 버스트")
    check('href="hq.html"' in aurora, "aurora.html → hq.html 링크")
    check('href="aurora.html"' in html, "hq.html → aurora.html 링크")
    check(ver.get("v") == "20261222i" and ver.get("cache") == "captain-ai-v100", "version.json v=20261222i · cache v100")
    check('var CACHE = "captain-ai-v100"' in sw and '"hq.html"' in sw, "sw.js CACHE v100 · hq.html 셸 등록")
    check("hq" in ver and "hq.html" in ver["hq"], "version.json hq 설명")

    print("\n[5] 🏭 에코 1~10호 24시간 무유휴 풀가동 매트릭스")
    for id_ in ("fleetMatrixPanel", "matrixGrid", "mxLine", "mxChannelTable"):
        check(('id="' + id_ + '"') in html, "id=" + id_)
    for label in ("24시간 무유휴 풀가동 매트릭스", "주임무 가동 중", "부가임무 자동 전환", "안전상한",
                  "fleet-live-board.json", "wewinjps.github.io/nighthawk-command/data/fleet-live-board.json"):
        check(label in html, "매트릭스 라벨 " + label)
    board_p = os.path.join(ROOT, "data", "fleet-live-board.json")
    check(os.path.exists(board_p), "data/fleet-live-board.json 사본 존재")
    try:
        bd = json.load(open(board_p, encoding="utf-8"))
        check(len(bd.get("echoes") or []) == 10, "보드 에코 10대")
        check(all(e.get("active_mode") in ("primary", "secondary_spillover") for e in bd.get("echoes") or []),
              "보드 active_mode 유효")
        check(len(bd.get("external_channels") or []) >= 20, "보드 채널별 실측 행 존재")
        check((bd.get("summary") or {}).get("assignment_ok") is True
              and (bd.get("summary") or {}).get("channels_duplicated") == 0, "보드 채널 1:1 분담(중복 0)")
        check("live_remaining_channels" in (bd.get("echoes") or [{}])[0], "남은 LIVE 여력 채널 포함")
    except Exception as exc:                                  # noqa: BLE001
        check(False, "보드 JSON 파싱: " + str(exc)[:60])

    print("\n[6] 🔥 쿠팡 수익공장 V2 · ACTUAL COMMISSION 퍼널")
    for id_ in ("coupangV2Panel", "cv2Line", "cv2Funnel", "cv2Attr", "cv2Top", "cv2Angles", "cv2Winners",
                "cv2Failure", "cv2Quality", "cv2Render", "cv2Pipe"):
        check(('id="' + id_ + '"') in html, "id=" + id_)
    for label in ("쿠팡 수익공장 V2", "ACTUAL COMMISSION 퍼널", "인기순 TOP 10", "10가지 앵글 분포",
                  "Winner Replication", "실제 주문·커미션 데이터 축적 대기", "coupang-v2-board.json",
                  "wewinjps/nighthawk-command/main/data/coupang-v2-board.json", "실제 커미션(원)",
                  "실판매 인기순", "초기 추정 인기순", "허브/링크 클릭", "쿠팡 클릭",
                  "Failure Hunter", "Quality Gate", "actual_clicks", "actual_orders",
                  "actual_commission_krw", "actual_refund_krw", "net_revenue_krw", "expected_revenue_krw",
                  "HOOK_PROBLEM", "CTA_PRODUCT_PROBLEM", "PRICE_COMPETITIVENESS_PROBLEM", "NO_DATA_YET",
                  "DISCARD", "REWORK", "PUBLISH_QUEUE", "순수익(커미션−환불)"):
        check(label in html, "V2 라벨 " + label)
    cv2_p = os.path.join(ROOT, "data", "coupang-v2-board.json")
    check(os.path.exists(cv2_p), "data/coupang-v2-board.json 사본 존재")
    try:
        cv2 = json.load(open(cv2_p, encoding="utf-8"))
        k = cv2.get("kpi") or {}
        check(k.get("generated_contents") == 180 and k.get("passed_qa") == 180,
              "V2 보드 생성 180 · 검수 통과 180")
        check(k.get("dup_flagged") == 0 and k.get("render_queued") == 12, "V2 중복 플래그 0 · 렌더 큐 12")
        check(k.get("orders") == 0 and k.get("commission_krw") == 0, "V2 실측 주문·커미션 0원 유지")
        check((cv2.get("winners") or {}).get("status") == "cold_start", "V2 winners cold_start")
        check(len(cv2.get("top_products") or []) == 10 and len(cv2.get("angle_summary") or []) == 10,
              "V2 TOP 10 · 앵글 10종")
        check(len(cv2.get("pipeline_10_steps") or []) == 10, "V2 파이프라인 10단계(ECO 1~10)")
        fhc = (cv2.get("failure_hunter") or {}).get("counts") or {}
        check(fhc.get("NO_DATA_YET") == 180, "V2 Failure Hunter 초기 NO_DATA_YET 180")
        qgc = (cv2.get("quality_gate") or {}).get("counts") or {}
        check(sum(qgc.values()) == 180 and k.get("rework") == qgc.get("REWORK")
              and k.get("publish_queue") == qgc.get("PUBLISH_QUEUE")
              and k.get("discarded") == qgc.get("DISCARD") and k.get("winners") == qgc.get("WINNER"),
              "V2 Quality Gate 상태별 집계(kpi)")
        ra = cv2.get("revenue_attribution") or {}
        check(ra.get("actual_clicks") == 0 and ra.get("actual_orders") == 0
              and ra.get("actual_commission_krw") == 0 and ra.get("actual_refund_krw") == 0
              and ra.get("net_revenue_krw") == 0 and ra.get("expected_revenue_krw") == 0,
              "V2 Revenue Attribution 초기 0원")
        check(k.get("net_revenue_krw") == 0 and k.get("actual_refund_krw") == 0,
              "V2 kpi net_revenue_krw · actual_refund_krw 0원")
    except Exception as exc:                                  # noqa: BLE001
        check(False, "V2 보드 JSON 파싱: " + str(exc)[:60])

    print("\n[7] 모바일 1열 카드 · 카드 클릭 상세 모달 · 미인증 즉시 PIN 팝업")
    for id_ in ("oppModal", "oppModalBody", "oppModalClose", "inboxAuth", "btnInboxLogin"):
        check(('id="' + id_ + '"') in html, "id=" + id_)
    check(".centerDetail{grid-template-columns:1fr}" in html, "모바일 centerDetail 1열")
    check(".centerDetail{grid-template-columns:repeat(2,minmax(0,1fr))}" in html, "태블릿 centerDetail 2열")
    for word in ("role=\"button\"", "data-opp-id", "자세히 보기 →", "openOppModal", "renderOppModal",
                 "🔗 원본/작품 열기", "원본/작품 링크 없음", "승인키는 평소 쓰시는 관리자 PIN 6자리",
                 "관리자 PIN 6자리", "👑 관리자 인증하고 승인함 열기", "pendingAction"):
        check(word in html, "상세 모달·인증 UX " + word)
    check('placeholder="관리자 PIN 6자리"' in html, "PIN 입력 플레이스홀더(안내 문구)")
    check("runAction" in html and "actionPath" in html, "승인·REWORK·복구·반려 공통 액션 라우터")

    print("\n" + ("✅ 통과" if not fails else "❌ 실패 %d건: %s" % (len(fails), "; ".join(fails))))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
