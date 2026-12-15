#!/usr/bin/env python3
"""캡틴 AI 공통 두뇌(게이트웨이) 라이브 채점 — 2026-12-16

항목(각 100점) — 실제 라이브 서버(donjul-api.onrender.com)에 요청해 잰다. 비용 0원(무료 키).
  ① 일반 AI 답변(사실·계산)   ② 일상 질문(짧은 답)   ③ 창작(카피·문장)
  ④ 에이전트형 딥 답변(문서)   ⑤ 산출물 HTML             ⑥ PDF 문서
  ⑦ 이미지 1장                 ⑧ 멀티모달(사진 읽기)     ⑨ 상태/한도 보고(/api/ai/status quota)

점수 규칙은 '거짓으로 높이지 않는다' — 실패·느림·자리표시·등급 저하는 그대로 감점한다.
실행:  python3 tests/live_gateway_score.py [--json out.json]
"""
from __future__ import annotations

import argparse
import base64
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

BASE = "https://donjul-api.onrender.com"
TOKEN = "FklXY-saxtpIB4tanzAVCmU1"
REPORT_DIR = "/workspace/reports/agent-99-2026-12-16"

PLACEHOLDER = re.compile(r"(\[TODO|TBD|FIXME|\bXXX|ㅇㅇ|○○|여기에\s*(작성|입력)|lorem ipsum)", re.I)
GREETING = re.compile(r"^\s*(물론(입니다|이죠)|좋은 질문|무엇을 도와|Sure[,!]|Certainly|As an AI|Here is)", re.I)


def post(path, body, timeout=180, raw=False):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode("utf-8"),
                                 headers={"Content-Type": "application/json",
                                          "X-Proxy-Token": TOKEN})
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            data = r.read()
            if raw:
                return {"ok": r.status == 200, "status": r.status, "bytes": data,
                        "ctype": r.headers.get("Content-Type", ""), "ms": int((time.time() - t0) * 1000)}
            return {"ok": r.status == 200, "status": r.status, "json": json.loads(data),
                    "ms": int((time.time() - t0) * 1000)}
    except urllib.error.HTTPError as e:
        try:
            j = json.loads(e.read())
        except Exception:
            j = {}
        return {"ok": False, "status": e.code, "json": j, "ms": int((time.time() - t0) * 1000)}
    except Exception as e:                        # noqa: BLE001
        return {"ok": False, "status": 0, "error": type(e).__name__, "ms": int((time.time() - t0) * 1000)}


def get(path, timeout=60):
    req = urllib.request.Request(BASE + path, headers={"X-Proxy-Token": TOKEN})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


def chat(mode, prompt, max_tokens=3000, temperature=None, parts=None, timeout=180, ensemble=False):
    msg = {"role": "user", "content": prompt}
    if parts:
        msg = {"role": "user", "content": [{"type": "text", "text": prompt}] + parts}
    body = {"mode": mode, "max_tokens": max_tokens, "messages": [msg]}
    if ensemble:
        body["ensemble"] = True
    if temperature is not None:
        body["temperature"] = temperature
    return post("/api/v1/chat/completions", body, timeout=timeout)


def speed_score(ms):
    if ms <= 6000:
        return 20
    if ms <= 12000:
        return 16
    if ms <= 25000:
        return 11
    if ms <= 45000:
        return 6
    return 2


def text_scores(text, ms, tier, want_table=False, want_numbers=False, min_len=400):
    t = text or ""
    s = {}
    s["형식"] = 20 if (not GREETING.search(t) and (t.count("###") >= 2 or "| " in t or "\n- " in t)) else 10
    if want_table and "|" not in t:
        s["형식"] = max(0, s["형식"] - 8)
    s["내용"] = (25 if len(t) >= min_len else (18 if len(t) >= min_len * 0.6 else 10))
    if want_numbers and not re.search(r"\d", t):
        s["내용"] = max(0, s["내용"] - 8)
    s["자기검증"] = 15 if not PLACEHOLDER.search(t) else 4
    if re.search(r"확인 필요|확인이 필요|가정|추정", t):
        s["자기검증"] = min(15, s["자기검증"] + 0)   # 표기했다고 더 주지는 않는다
    s["속도"] = speed_score(ms)
    s["등급"] = 10 if tier == "strong" else 4
    return s


def score_item(name, res, checker):
    text = ""
    if res.get("json"):
        ch = (res["json"].get("choices") or [{}])[0] or {}
        text = (ch.get("message") or {}).get("content") or ""
    detail = {"status": res.get("status"), "ms": res.get("ms"), "model": (res.get("json") or {}).get("model"),
              "tier": (res.get("json") or {}).get("tier"), "chars": len(text)}
    if not res.get("ok") or not text:
        return {"item": name, "score": 0, "max": 100,
                "detail": dict(detail, error=(res.get("json") or {}).get("error") or res.get("error")),
                "text": text[:400]}
    parts = checker(text, res)
    total = int(round(sum(parts.values())))
    return {"item": name, "score": max(0, min(100, total)), "max": 100,
            "detail": dict(detail, parts=parts), "text": text[:1200]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", default=os.path.join(REPORT_DIR, "gateway-score.json"))
    ap.add_argument("--ensemble", action="store_true", help="교차검수 앙상블(200% 모드)로 채점")
    args = ap.parse_args()
    os.makedirs(REPORT_DIR, exist_ok=True)
    ENS = bool(args.ensemble)

    out = {"at": time.strftime("%Y-%m-%d %H:%M:%S"), "base": BASE, "ensemble": ENS, "items": []}

    # 0) 상태·한도
    try:
        st = get("/api/ai/status")
        q = st.get("quota") or {}
        keys = {k: {"total": v.get("total"), "ready": v.get("ready")} for k, v in (q.get("keys") or {}).items()}
        quota_ok = bool(q) and (q.get("best_engine") or "") != ""
        out["status"] = {"build": st.get("build"), "keys": keys, "best": q.get("best_engine"),
                         "degraded": q.get("degraded"), "cooling": q.get("cooling")}
        out["items"].append({"item": "⑨ 상태·한도 보고(/api/ai/status quota)", "score": 100 if quota_ok else 40,
                             "max": 100, "detail": out["status"]})
        print("[status]", json.dumps(out["status"], ensure_ascii=False))
    except Exception as e:                        # noqa: BLE001
        out["items"].append({"item": "⑨ 상태·한도 보고", "score": 0, "max": 100,
                             "detail": {"error": type(e).__name__}})

    # ① 사실·계산
    r = chat("precise", "한국어로 답해줘. 연봉 4,200만원 직장인의 2026년 근로소득세를 단순경비율 없이 "
                        "근로소득공제·기본공제(본인 1명)·연금보험료(소득의 9%)만 반영해 추정하고, "
                        "계산식을 단계마다 보여 주고 세율 구간을 표로 정리해 줘. 추정임을 명시해.", max_tokens=2600,
                                    ensemble=ENS)
    out["items"].append(score_item("① 일반 AI · 사실·계산", r,
                                   lambda t, res: text_scores(t, res["ms"], (res.get("json") or {}).get("tier"),
                                                              want_table=True, want_numbers=True, min_len=700)))
    print("[①]", out["items"][-1]["score"])

    # ② 일상 질문(짧은 답)
    r = chat("smart", "한국어로. 퇴근 후 30분 운동을 4주 이어가려면 첫 주에 무엇부터 해야 하는지 3문장으로.", max_tokens=900,
                                    ensemble=ENS)
    def daily(t, res):
        s = text_scores(t, res["ms"], (res.get("json") or {}).get("tier"), min_len=120)
        if len(t) > 900:
            s["내용"] = max(0, s["내용"] - 6)      # 짧은 질문에 과한 분량도 감점
        return s
    out["items"].append(score_item("② 일상 질문(간결)", r, daily))
    print("[②]", out["items"][-1]["score"])

    # ③ 창작
    r = chat("creative", "한국어로. 동네 국수집 인스타그램 첫 게시물 문구 3개를 써 줘. 각 2문장, "
                         "과장 광고 문구 금지, 해시태그 5개 포함.", max_tokens=1600, temperature=0.9, ensemble=ENS)
    def creative(t, res):
        s = text_scores(t, res["ms"], (res.get("json") or {}).get("tier"), min_len=200)
        s["내용"] = 25 if ("#" in t and len(t) >= 200) else 14
        return s
    out["items"].append(score_item("③ 창작(카피)", r, creative))
    print("[③]", out["items"][-1]["score"])

    # ④ 에이전트형 딥(문서)
    r = chat("deep", "한국어로. 소상공인 매장의 4주 매출 회복 실행계획서를 완성해 줘. "
                     "주차별 표(목표·행동·측정지표), 예상 비용, 위험과 대응, 마지막에 오늘 바로 할 3가지를 포함. "
                     "자리표시 금지. 모르는 값은 '확인 필요'로 표시.", max_tokens=4096, ensemble=ENS)
    out["items"].append(score_item("④ 에이전트형 딥(문서)", r,
                                   lambda t, res: text_scores(t, res["ms"], (res.get("json") or {}).get("tier"),
                                                              want_table=True, min_len=1800)))
    print("[④]", out["items"][-1]["score"])

    # ⑤ HTML 산출물
    r = chat("deep", "한국어로. 부가세 포함/제외 계산기 HTML 한 파일을 완성해 줘. "
                     "입력: 공급가액·부가세율·포함여부. 결과: 공급가액·부가세·합계. "
                     "한 파일로 바로 열리게(doctype, charset, viewport, CSS·JS 내장). 설명은 짧게.", max_tokens=4096,
                                    ensemble=ENS)
    def html_art(t, res):
        blocks = re.findall(r"```html\s*([\s\S]*?)```", t, re.I)
        code = blocks[0] if blocks else ""
        s = {}
        s["형식"] = 10 if code else 0
        ok_bits = sum(1 for k in ("<!doctype", "charset", "viewport", "<script", "<style") if k in code.lower())
        s["내용"] = int(round(25 * ok_bits / 5))
        if re.search(r"function|addEventListener|oninput", code, re.I):
            s["내용"] = min(25, s["내용"] + 0)
        s["자기검증"] = 15 if (code and not PLACEHOLDER.search(code) and code.count("<div") >= 3) else 5
        s["속도"] = speed_score(res["ms"])
        s["등급"] = 10 if (res.get("json") or {}).get("tier") == "strong" else 4
        s["완결"] = 20 if (code and "```" in t and len(code) > 1500) else 8
        return s
    out["items"].append(score_item("⑤ 산출물 HTML", r, html_art))
    print("[⑤]", out["items"][-1]["score"])

    # ⑥ PDF
    md = ("# 테스트 문서\n\n## 1. 표\n\n| 항목 | 값 |\n| --- | --- |\n| 매출 | 1,200,000원 |\n| 비용 | 800,000원 |\n\n"
          "## 2. 본문\n\n한글 폰트·표·제목 서식이 살아 있는지 확인합니다. " + ("문장입니다. " * 40))
    r = post("/api/report/pdf", {"markdown": md, "title": "PDF 검증 문서", "filename": "verify"}, timeout=120, raw=True)
    pdf_ok = r.get("ok") and r.get("bytes", b"")[:5] == b"%PDF-" and len(r.get("bytes") or b"") > 12000
    out["items"].append({"item": "⑥ PDF 문서", "score": 100 if pdf_ok else (40 if r.get("ok") else 0), "max": 100,
                         "detail": {"status": r.get("status"), "bytes": len(r.get("bytes") or b""),
                                    "ctype": r.get("ctype"), "ms": r.get("ms")}})
    print("[⑥]", out["items"][-1]["score"])

    # ⑦ 이미지
    r = post("/api/image/generate", {"prompt": "a clean flat illustration of a red shield on white background", "steps": 4},
             timeout=120, raw=True)
    img = r.get("bytes") or b""
    is_img = img[:8] == b"\x89PNG\r\n\x1a\n" or img[:3] == b"\xff\xd8\xff" or (img[:4] == b"RIFF" and img[8:12] == b"WEBP")
    out["items"].append({"item": "⑦ 이미지 1장", "score": 100 if (r.get("ok") and is_img) else (50 if r.get("ok") else 0),
                         "max": 100, "detail": {"status": r.get("status"), "bytes": len(img),
                                                "ctype": r.get("ctype"), "ms": r.get("ms"),
                                                "head": img[:4].hex() if img else ""}})
    print("[⑦]", out["items"][-1]["score"])

    # ⑧ 멀티모달(사진) — 작은 테스트 이미지를 만들어 보낸다
    try:
        from PIL import Image, ImageDraw
        im = Image.new("RGB", (480, 320), "white")
        d = ImageDraw.Draw(im)
        d.ellipse((30, 30, 210, 210), fill=(220, 30, 30))
        d.rectangle((260, 80, 450, 240), fill=(30, 80, 220))
        buf = io.BytesIO()
        im.save(buf, format="PNG")
        b64 = base64.b64encode(buf.getvalue()).decode()
        r = chat("smart", "이 사진에 있는 도형 2개를 색과 모양으로 설명해 줘. 한국어로.",
                 max_tokens=800,
                 parts=[{"type": "image_url", "image_url": {"url": "data:image/png;base64," + b64}}])
        def vision(t, res):
            s = text_scores(t, res["ms"], (res.get("json") or {}).get("tier"), min_len=40)
            hit = sum(1 for k in ("빨", "red", "파", "blue", "원", "사각", "네모") if k in t.lower())
            s["내용"] = 25 if hit >= 3 else (14 if hit >= 2 else 4)
            return s
        out["items"].append(score_item("⑧ 멀티모달(사진 읽기)", r, vision))
        print("[⑧]", out["items"][-1]["score"])
    except Exception as e:                        # noqa: BLE001
        out["items"].append({"item": "⑧ 멀티모달(사진 읽기)", "score": 0, "max": 100,
                             "detail": {"error": type(e).__name__ + ": " + str(e)[:120]}})

    total = sum(i["score"] for i in out["items"])
    maxi = sum(i["max"] for i in out["items"])
    out["total"] = total
    out["max"] = maxi
    out["percent"] = round(total / maxi * 100, 1) if maxi else 0
    with open(args.json, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)
    print("\n== 게이트웨이 채점 %d/%d (%.1f%%) ==" % (total, maxi, out["percent"]))
    for i in out["items"]:
        print("  %-28s %3d/%d" % (i["item"], i["score"], i["max"]))
    print("saved", args.json)
    return 0


if __name__ == "__main__":
    sys.exit(main())
