/* Captain AI — 에이전트 자체 검수(自檢) · 2026-12-16
 *
 *  2번 에이전트창이 답을 '한 번 쓰고 끝'내지 않도록, 결과를 내보내기 전에 스스로 채점한다.
 *  서버 호출 없이 브라우저 안에서 도는 순수 함수다(0원·즉시).
 *
 *  검사 항목
 *   ① 구조 — 네 제목(한 줄 목표 / 실행 계획 / 실행 결과 / 다음 단계)이 순서대로 있는가
 *   ② 자리표시 — TODO·TBD·XXX·ㅇㅇ·○○·"여기에 작성" 같은 채우지 않은 칸
 *   ③ 잘림 — 코드블록이 닫히지 않았거나 문장이 중간에 끊긴 답
 *   ④ 링크 — 주소가 비었거나 상대경로·가짜 예시 주소(example.com)인 링크
 *   ⑤ 근거 — 실제 브라우저로 수집했는데 그 링크/표를 하나도 인용하지 않은 답
 *   ⑥ 건수 — 사용자가 "5건"을 요청했는데 수집·정리가 그보다 적은 경우
 *   ⑦ 빈 결과 — 실행 결과 절이 비었거나 한 줄뿐인 답
 *
 *  점수는 100점에서 감점한다. high(치명) 감점이 남아 있으면 한 번 더 고쳐 쓴다(재작성).
 *  이 파일은 화면과 무관하게 tests/verify.test.mjs 로 단독 시험할 수 있다.
 */
(function (global) {
  "use strict";

  var HEADINGS = ["한 줄 목표", "실행 계획", "실행 결과", "다음 단계"];

  /* 감점 폭 — 합이 100을 넘지 않게 잡는다 */
  var W = {
    heading: 22,        /* 제목 하나 빠짐 */
    order: 6,
    placeholder: 26,
    fence: 18,
    truncated: 14,
    link: 8,
    ungrounded: 9,
    count: 10,
    emptyResult: 20
  };

  function norm(s) { return String(s == null ? "" : s); }

  /* ── ① 구조 ────────────────────────────────────────────── */
  function checkHeadings(text) {
    var issues = [];
    var found = [];
    HEADINGS.forEach(function (h) {
      /* "### 한 줄 목표 — …" / "**한 줄 목표**" / "한 줄 목표:" 모두 인정 */
      var re = new RegExp("(^|\\n)\\s*(?:#{1,6}\\s*|\\*\\*)?\\s*" + h + "\\s*(?:\\*\\*)?\\s*[:：—\\-]?", "m");
      if (re.test(text)) found.push(h);
      else issues.push({ code: "heading_missing", severity: "high", msg: "‘" + h + "’ 절이 없습니다." });
    });
    /* 순서 — 찾은 것들의 위치가 뒤섞였는지 */
    var pos = found.map(function (h) { return text.indexOf(h); });
    for (var i = 1; i < pos.length; i += 1) {
      if (pos[i] >= 0 && pos[i - 1] >= 0 && pos[i] < pos[i - 1]) {
        issues.push({ code: "heading_order", severity: "warn", msg: "제목 순서가 " + HEADINGS.join(" → ") + " 가 아닙니다." });
        break;
      }
    }
    return issues;
  }

  /* ── ② 자리표시 ────────────────────────────────────────── */
  var PLACEHOLDER_PATTERNS = [
    { re: /\[\s*(?:TODO|TBD|FIXME|채울\s*것|내용\s*삽입)[^\]]*\]/i, msg: "TODO/TBD 형식의 빈칸" },
    { re: /\b(?:TODO|TBD|FIXME)\b/, msg: "TODO/TBD 표시" },
    { re: /\bXXX+\b/, msg: "XXX 표시" },
    { re: /\bX{2,}\s*(?:원|개|명|건|일|%|페이지)/, msg: "X로 비워 둔 수치" },
    { re: /ㅇㅇ+/, msg: "ㅇㅇ 자리표시" },
    { re: /(?:여기|이곳)\s*(?:에)?\s*(?:작성|입력|넣)/, msg: "‘여기에 작성’ 안내만 남은 칸" },
    { re: /(?:주소|연락처|이름|가격)\s*[:：]\s*(?:\(|$)/m, msg: "값 없이 비어 있는 항목" }
  ];

  function placeholderLines(text) {
    /* "예: 대구 서구 ○○로 12 (실제 주소로 바꿔 주세요)" 처럼 예시임을 밝힌 줄은 통과시킨다. */
    return norm(text).split("\n").filter(function (line) {
      if (/예\s*[:：]|예시|바꿔\s*주세요|실제\s*값/.test(line)) return false;
      return true;
    });
  }

  function checkPlaceholders(text) {
    var issues = [];
    var seen = {};
    placeholderLines(text).forEach(function (line) {
      PLACEHOLDER_PATTERNS.forEach(function (p) {
        if (seen[p.msg]) return;
        if (p.re.test(line)) {
          seen[p.msg] = 1;
          issues.push({ code: "placeholder", severity: "high",
            msg: p.msg + " — " + line.trim().slice(0, 60) });
        }
      });
    });
    return issues;
  }

  /* ── ③ 잘림 ────────────────────────────────────────────── */
  function checkTruncation(text) {
    var s = norm(text).trim();
    var issues = [];
    var fences = (s.match(/```/g) || []).length;
    if (fences % 2 === 1) {
      issues.push({ code: "fence_open", severity: "high", msg: "코드블록이 닫히지 않았습니다(답이 잘렸습니다)." });
    }
    if (s.length > 200) {
      var tail = s.slice(-2);
      if (/[,、·:：\-–—]$/.test(tail) || /[(\[{]$/.test(s.slice(-1))) {
        issues.push({ code: "truncated", severity: "warn", msg: "마지막 문장이 끊긴 것처럼 보입니다." });
      }
      if (/(그리고|및|또는|예를\s*들어|다음과\s*같이)\s*$/.test(s.slice(-20))) {
        issues.push({ code: "truncated", severity: "warn", msg: "문장이 이어질 자리에서 끝났습니다." });
      }
    }
    return issues;
  }

  /* ── ④ 링크 ────────────────────────────────────────────── */
  function markdownLinks(text) {
    var out = [];
    var re = /\[([\s\S]{0,160}?)\]\(\s*([^)\s]*)\s*\)/g, m;
    var s = norm(text);
    while ((m = re.exec(s))) out.push({ t: m[1], href: m[2], md: true });
    /* 맨 주소도 본다(본문에 그대로 적은 참고 주소 — 링크 정확도 검사에서는 제외) */
    var re2 = /(?<![("'\w])(https?:\/\/[^\s<>"')\]]+)/g;
    while ((m = re2.exec(s))) out.push({ t: "", href: m[1], md: false });
    return out;
  }

  function checkLinks(text) {
    var issues = [];
    var links = markdownLinks(text);
    var empty = 0, rel = 0;
    links.forEach(function (l) {
      var h = norm(l.href).trim();
      if (!h || h === "#") {
        empty += 1;
        if (empty === 1) issues.push({ code: "link_empty", severity: "warn", msg: "주소가 비어 있는 링크가 있습니다." });
        return;
      }
      if (/^javascript:/i.test(h)) {
        issues.push({ code: "link_js", severity: "high", msg: "javascript: 링크는 쓰지 않습니다." });
        return;
      }
      if (!/^(https?:|mailto:|tel:|#|\/)/i.test(h)) {
        rel += 1;
        if (rel <= 2) issues.push({ code: "link_relative", severity: "warn", msg: "상대경로 링크는 다른 곳에서 열리지 않습니다: " + h.slice(0, 60) });
        return;
      }
      if (/^https?:\/\/(?:www\.)?(?:example\.(?:com|org|net)|test\.com|도메인)/i.test(h)) {
        issues.push({ code: "link_placeholder", severity: "warn", msg: "예시용 주소가 그대로 남아 있습니다: " + h.slice(0, 60) });
      }
    });
    return issues;
  }

  /* ── ④b 링크 정확도 — 실제로 수집한 주소와 같은가 ─────────────
   * 라이브(2026-12-16)에서 확인된 결함: 수집 주소는 https://github.com/lostfnm/hotd0g 인데
   * 답에는 https://github.com/lostfnm 으로 **잘려** 적혔다. 형식은 정상이라 위 검사로는 안 잡혔다.
   * 그래서 '수집한 주소의 앞부분만 쓴 링크'를 잘림으로 보고, 정확한 주소를 알려 준다.
   */
  function checkLinkFidelity(text, ctx) {
    /* 비교 대상은 '실제로 수집한 모든 주소' — 페이지 링크(links) + 표 칸별 링크(table hrefs).
     * 표 링크를 빼면, 본문 링크는 맞는데 표의 주소만 잘린 경우를 놓친다(라이브에서 그랬다). */
    var pool = []
      .concat((ctx && ctx.links) || [])
      .concat((ctx && ctx.hrefs) || [])
      .map(function (l) { return String((l && (l.h || l)) || "").trim(); })
      .filter(Boolean);
    if (!pool.length) return { issues: [], fixed: [] };
    var issues = [], fixed = [];
    var tableCells = [];
    norm(text).split("\n").forEach(function (line) {
      if (!/^\s*\|/.test(line)) return;
      line.split("|").forEach(function (c) { tableCells.push(String(c).trim()); });
    });
    function inTable(href) {
      /* 칸 전체가 그 주소이거나, [이름](주소) 안에 정확히 들어 있을 때만 */
      return tableCells.some(function (c) {
        return c === href || c.indexOf("](" + href + ")") >= 0;
      });
    }
    markdownLinks(text).forEach(function (l) {
      /* 본문에 그냥 적은 참고 주소는 표 링크와 비교하지 않는다(표 안 주소·마크다운 링크만) */
      if (l.md === false && !inTable(norm(l.href).trim())) return;
      var h = norm(l.href).trim();
      if (!/^https?:/i.test(h)) return;
      if (pool.indexOf(h) >= 0 && !pool.some(function (p) { return p !== h && p.indexOf(h) === 0; })) return;
      /* ① 수집 주소의 앞부분만 쓴 경우(잘림) — h 가 더 긴 수집 주소의 시작과 같다 */
      var cut = pool.filter(function (p) { return p !== h && p.indexOf(h) === 0; })[0] ||
                pool.filter(function (p) { return p.indexOf(h + "/") === 0 || p.indexOf(h + "?") === 0; })[0];
      if (cut && fixed.length < 4) {
        issues.push({ code: "link_truncated", severity: "high",
          msg: "링크가 잘렸습니다: " + h + " → 실제 주소 " + cut.slice(0, 90) });
        fixed.push(cut);
      }
    });
    /* 표의 '링크' 칸이 주소가 아닌 글자인 경우 — 머리글 줄은 제외한다 */
    var lines = norm(text).split("\n");
    var badCell = lines.filter(function (line, idx) {
      if (!/^\s*\|/.test(line)) return false;
      if (idx + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[idx + 1])) return false;   /* 머리글 */
      var cells = line.split("|").slice(1, -1);
      var last = String(cells[cells.length - 1] || "").trim();
      if (/^(링크|link|links|url|주소|href|비고)$/i.test(last)) return false;
      return !!last && !/^https?:|^-+$|^:?-|^\s*$/.test(last) && !/\[.+\]\(https?:/.test(last);
    });
    if (badCell.length && fixed.length < 4) {
      issues.push({ code: "link_cell_text", severity: "warn",
        msg: "표의 링크 칸이 주소가 아닙니다: " + badCell[0].slice(0, 70) });
    }
    return { issues: issues, fixed: fixed };
  }

  /* ── ⑤ 근거 · ⑥ 건수 · ⑦ 빈 결과 ─────────────────────── */
  function checkGrounding(text, ctx) {
    var issues = [];
    if (ctx && ctx.usedBrowser) {
      var links = (ctx.links || []).map(function (x) { return String((x && (x.h || x)) || ""); });
      var quoted = links.some(function (h) {
        if (!h) return false;
        var path = h.replace(/^https?:\/\/[^/]+/i, "").split("?")[0];
        return norm(text).indexOf(h) >= 0 || (path.length > 6 && norm(text).indexOf(path) >= 0);
      });
      var rowsInAnswer = (norm(text).match(/^\s*\|.+\|\s*$/gm) || []).length;
      if (links.length && !quoted && rowsInAnswer < 2) {
        issues.push({ code: "ungrounded", severity: "warn",
          msg: "실제로 수집한 링크가 답에 하나도 인용되지 않았습니다." });
      }
    }
    return issues;
  }

  function checkCount(text, ctx) {
    if (!ctx || !ctx.wanted) return [];
    var got = Number(ctx.collected || 0);
    if (got >= ctx.wanted) return [];
    return [{ code: "count_short", severity: "warn",
      msg: "요청 " + ctx.wanted + "건 중 실제 수집은 " + got + "건입니다 — 부족한 이유를 밝혀야 합니다." }];
  }

  function resultSection(text) {
    var s = norm(text);
    var i = s.indexOf("실행 결과");
    if (i < 0) return "";
    var rest = s.slice(i + 4);
    var next = rest.search(/\n[^\n]*다음 단계/);
    return (next >= 0 ? rest.slice(0, next) : rest).trim();
  }

  function checkEmptyResult(text) {
    var sec = resultSection(text);
    if (!sec) return [];
    var body = sec.replace(/[#*`:>\-\s]/g, "");
    if (body.length < 40) {
      return [{ code: "result_empty", severity: "high", msg: "‘실행 결과’ 절이 사실상 비어 있습니다." }];
    }
    return [];
  }

  /* ── 종합 ──────────────────────────────────────────────── */
  function verify(text, ctx, opts) {
    ctx = ctx || {};
    opts = opts || {};
    var s = norm(text);
    var issues = [];
    if (!s.trim()) {
      return { score: 0, ok: false, issues: [{ code: "empty", severity: "high", msg: "빈 답변입니다." }], stats: {} };
    }
    if (opts.structure !== false) issues = issues.concat(checkHeadings(s));
    var fidelity = checkLinkFidelity(s, ctx);
    issues = issues.concat(checkPlaceholders(s), checkTruncation(s), checkLinks(s),
      checkGrounding(s, ctx), checkCount(s, ctx), fidelity.issues);
    if (opts.structure !== false) issues = issues.concat(checkEmptyResult(s));

    var cut = 0, high = 0;    issues.forEach(function (it) {
      if (it.severity === "high") { cut += W[it.code] || W.placeholder; high += 1; }
      else cut += Math.min(W[it.code] || 4, 8) * 0.5;
    });
    var score = Math.max(0, Math.min(100, Math.round(100 - cut)));
    return {
      score: score,
      ok: high === 0 && score >= 95,
      issues: issues,
      high: high,
      stats: {
        chars: s.length,
        headings: HEADINGS.filter(function (h) { return s.indexOf(h) >= 0; }).length,
        links: markdownLinks(s).length,
        rows: (s.match(/^\s*\|.+\|\s*$/gm) || []).length
      }
    };
  }

  /* 재작성 지시 — 두 번째 호출에 붙인다(짧고 정확하게) */
  function repairBrief(v, ctx) {
    var list = (v && v.issues || []).slice(0, 6).map(function (it) { return "- " + it.msg; });
    var wanted = (ctx && ctx.wanted) ? ("\n- 요청 건수: " + ctx.wanted + "건. 모자라면 모자란 이유와 확인 방법을 밝혀라.") : "";
    var links = (ctx && ctx.links || []).slice(0, 6).map(function (l) { return String((l && (l.h || l)) || ""); })
      .filter(Boolean);
    var exact = links.length ? ("\n- 아래는 실제로 수집한 주소다. 링크는 이 주소를 **한 글자도 바꾸지 말고** 그대로 써라:\n  " +
      links.join("\n  ")) : "";
    return "[자체 검수에서 발견된 결함 — 같은 요청을 결함 0건으로 다시 완성하라]\n" +
      list.join("\n") + wanted + exact +
      "\n\n규칙: 네 제목(### 한 줄 목표 / ### 실행 계획 / ### 실행 결과 / ### 다음 단계)을 그대로 쓰고, " +
      "TODO·○○·ㅇㅇ·X표 같은 자리표시를 남기지 말고, 코드블록을 반드시 닫고, " +
      "근거가 되는 실제 링크·표를 본문에 넣어라. 이미 맞는 내용은 버리지 말고 고쳐서 전체 답을 다시 출력하라.";
  }

  function summary(v) {
    if (!v) return "";
    if (!v.issues.length) return "자체 검수 " + v.score + "점 · 지적 0건";
    var hi = v.issues.filter(function (i) { return i.severity === "high"; });
    var low = v.issues.filter(function (i) { return i.severity !== "high"; });
    var parts = [];
    if (hi.length) parts.push("치명 " + hi.length);
    if (low.length) parts.push("주의 " + low.length);
    return "자체 검수 " + v.score + "점 · " + parts.join(" · ") + " — " +
      v.issues.slice(0, 3).map(function (i) { return i.msg; }).join(" / ");
  }

  var API = {
    verify: verify, repairBrief: repairBrief, summary: summary,
    headings: HEADINGS.slice(), markdownLinks: markdownLinks,
    checkHeadings: checkHeadings, checkPlaceholders: checkPlaceholders,
    checkTruncation: checkTruncation, checkLinks: checkLinks, resultSection: resultSection,
    checkLinkFidelity: checkLinkFidelity
  };
  global.CPT_VERIFY = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
