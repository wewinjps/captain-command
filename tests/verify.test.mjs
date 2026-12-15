/* 자체 검수 모듈 단독 시험 — node tests/verify.test.mjs
 * 네트워크 없이 도는 순수 함수 시험(0원). 실패하면 종료코드 1.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.dirname(new URL(import.meta.url).pathname);
const src = path.join(root, "..", "js", "agent-verify.js");
const code = readFileSync(src, "utf8");
const sandbox = { module: { exports: {} } };
new Function("window", "module", code)(sandbox, sandbox.module);
const V = sandbox.module.exports;

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass += 1; console.log("PASS " + name); }
  else { fail += 1; console.log("FAIL " + name + (extra ? " — " + extra : "")); }
}

const GOOD = `### 한 줄 목표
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
원문 5건을 열어 인용문을 확인하면 보고서가 완성됩니다.`;

let v = V.verify(GOOD, { wanted: 5, collected: 5, usedBrowser: true, links: [{ h: "https://news.ycombinator.com/item?id=1" }] });
check("정상 답변 100점", v.score === 100 && v.ok, v.score + " " + JSON.stringify(v.issues));
check("표 행 집계", v.stats.rows >= 6, v.stats.rows);

v = V.verify("짧은 답입니다.", {});
check("구조 없는 답은 감점", v.score < 60 && v.high > 0, v.score);

v = V.verify(GOOD.replace("| 5 | Building in public | https://news.ycombinator.com/item?id=5 |", "| 5 | [TODO 제목] | ㅇㅇ |"), {});
check("자리표시 감점", v.issues.some(i => i.code === "placeholder") && v.score < 100, JSON.stringify(v.issues));

v = V.verify(GOOD + "\n```html\n<div>hello</div>", {});
check("닫히지 않은 코드블록", v.issues.some(i => i.code === "fence_open"), JSON.stringify(v.issues));

v = V.verify(GOOD.replace("https://news.ycombinator.com/item?id=5", "예: ○○로 12 (실제 주소로 바꿔 주세요)"), {});
check("예시로 밝힌 ○○ 는 통과", !v.issues.some(i => i.code === "placeholder"), JSON.stringify(v.issues));

v = V.verify(GOOD + "\n참고: [자료](docs/file.pdf)", {});
check("상대경로 링크 경고", v.issues.some(i => i.code === "link_relative"), JSON.stringify(v.issues));

v = V.verify("### 한 줄 목표\nx\n### 실행 계획\n- a\n### 실행 결과\n\n### 다음 단계\n없음", {});
check("빈 실행 결과", v.issues.some(i => i.code === "result_empty"), JSON.stringify(v.issues));

v = V.verify(GOOD.replace(/https:\/\/news\.ycombinator\.com[^\s|)]*/g, "확인 필요"), { wanted: 5, collected: 1, usedBrowser: true, links: [{ h: "https://news.ycombinator.com/item?id=9" }] });
check("근거 미인용 경고", v.issues.some(i => i.code === "ungrounded"), JSON.stringify(v.issues.map(i => i.code)));
check("건수 부족 경고", v.issues.some(i => i.code === "count_short"), JSON.stringify(v.issues.map(i => i.code)));

const brief = V.repairBrief(v, { wanted: 5 });
check("재작성 지시문", brief.includes("결함 0건") && brief.includes("5건"), brief.slice(0, 80));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
