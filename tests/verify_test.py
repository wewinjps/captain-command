#!/usr/bin/env python3
"""자체 검수 모듈(js/agent-verify.js) 단독 시험 — 네트워크 없이 도는 순수 함수 시험(0원).

실행:  LD_LIBRARY_PATH=/workspace/.chromedeps/lib python3 tests/verify_test.py
실패가 있으면 종료코드 1.
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JS = os.path.join(ROOT, "js", "agent-verify.js")

GOOD = """### 한 줄 목표
HN 첫 화면 상위 기사 5건을 표로 정리한다.

### 실행 계획
- https://news.ycombinator.com/ 에 접속해 목록을 읽는다.
- 표로 옮기고 원문 링크를 남긴다.

### 실행 결과
| 순위 | 제목 | 링크 |
| --- | --- | --- |
| 1 | Show HN: A tiny agent | https://news.ycombinator.com/item?id=1 |
| 2 | Rust 2026 roadmap | https://news.ycombinator.com/item?id=2 |
| 3 | Why SQLite is fast | https://news.ycombinator.com/item?id=3 |
| 4 | A note on fonts | https://news.ycombinator.com/item?id=4 |
| 5 | Building in public | https://news.ycombinator.com/item?id=5 |

### 다음 단계
원문 5건을 열어 인용문을 확인하면 보고서가 완성됩니다."""

CASES = [
    ("정상 답변 100점", GOOD, {"wanted": 5, "collected": 5, "usedBrowser": True,
                          "links": [{"h": "https://news.ycombinator.com/item?id=1"}]},
     "r.score===100 && r.ok", "score"),
    ("구조 없는 답은 감점", "짧은 답입니다.", {}, "r.score<60 && r.high>0", "score"),
    ("자리표시 감점",
     GOOD.replace("| 5 | Building in public | https://news.ycombinator.com/item?id=5 |",
                  "| 5 | [TODO 제목] | ㅇㅇ |"), {},
     "r.issues.some(i=>i.code==='placeholder') && r.score<100", "issues"),
    ("닫히지 않은 코드블록", GOOD + "\n```html\n<div>hello</div>", {},
     "r.issues.some(i=>i.code==='fence_open')", "issues"),
    ("예시로 밝힌 ○○ 는 통과",
     GOOD.replace("https://news.ycombinator.com/item?id=5", "예: ○○로 12 (실제 주소로 바꿔 주세요)"), {},
     "!r.issues.some(i=>i.code==='placeholder')", "issues"),
    ("상대경로 링크 경고", GOOD + "\n참고: [자료](docs/file.pdf)", {},
     "r.issues.some(i=>i.code==='link_relative')", "issues"),
    ("빈 실행 결과", "### 한 줄 목표\nx\n### 실행 계획\n- a\n### 실행 결과\n\n### 다음 단계\n없음", {},
     "r.issues.some(i=>i.code==='result_empty')", "issues"),
    ("잘린 링크(수집 주소 앞부분만)",
     GOOD.replace("https://news.ycombinator.com/item?id=1", "https://github.com/lostfnm"),
     {"usedBrowser": True, "wanted": 5, "collected": 5,
      "links": [{"h": "https://github.com/lostfnm/hotd0g"}]},
     "r.issues.some(i=>i.code==='link_truncated')", "issues"),
    ("건수 부족 경고",
     GOOD.replace("https://news.ycombinator.com/item?id=5", "확인 필요"),
     {"wanted": 5, "collected": 1, "usedBrowser": True,
      "links": [{"h": "https://news.ycombinator.com/item?id=9"}]},
     "r.issues.some(i=>i.code==='count_short')", "issues"),
    ("근거 미인용 경고(표 없이)",
     "### 한 줄 목표\n수집 요약\n### 실행 계획\n- 접속\n### 실행 결과\n" + "화면에는 기사 목록이 있었다는 설명만 길게 적었고 실제 주소는 하나도 남기지 않았다. " * 2 + "\n### 다음 단계\n확인",
     {"usedBrowser": True, "links": [{"h": "https://news.ycombinator.com/item?id=9"}]},
     "r.issues.some(i=>i.code==='ungrounded')", "issues"),
    ("좋은 표는 행 집계", GOOD, {}, "r.stats.rows>=6", "stats"),
    ("재작성 지시문", GOOD + "\n[TODO]", {"wanted": 5}, "true", "brief"),
]


def main():
    fails = 0
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])
        pg = b.new_page()
        pg.set_content("<!doctype html><html><body></body></html>")
        pg.add_script_tag(path=JS)
        for name, text, ctx, cond, which in CASES:
            res = pg.evaluate(
                """([text, ctx, cond, which]) => {
                    const r = window.CPT_VERIFY.verify(text, ctx);
                    const brief = window.CPT_VERIFY.repairBrief(r, ctx);
                    let ok = false;
                    try { ok = new Function('r','brief','return (' + cond + ')')(r, brief); }
                    catch (e) { ok = false; }
                    if (which === 'brief') ok = brief.includes('결함 0건') && brief.includes('5건');
                    return { ok: ok, score: r.score, high: r.high,
                             issues: r.issues.map(i => i.code + ':' + i.severity),
                             rows: r.stats.rows, msgs: r.issues.map(i => i.msg) };
                }""",
                [text, ctx, cond, which],
            )
            ok = bool(res["ok"])
            if not ok:
                fails += 1
            print(("PASS " if ok else "FAIL ") + name +
                  ("" if ok else " — " + json.dumps(res, ensure_ascii=False)[:400]))
        b.close()
    print("\n%d/%d passed" % (len(CASES) - fails, len(CASES)))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
