# 외부 감시(1시간 체크) 편입용 사양

`🦅-나이트호크-24시간-무인-감시-돌파/check.sh` 같은 감시 작업에 이 앱을 넣을 때 쓰는 값이다.

## 감시 대상 URL

| # | URL | 기대 |
|---|---|---|
| 1 | `https://wewinjps.github.io/captain-command/` | HTTP **200** · 본문에 `id="runBtn"` 포함 · 본문 길이 > 4,000바이트 |
| 2 | `https://wewinjps.github.io/captain-command/manifest.webmanifest` | 200 · 본문에 `"Captain AI Command Center"` |
| 3 | `https://wewinjps.github.io/captain-command/sw.js` | 200 · 본문에 `captain-ai-v` |
| 4 | `https://wewinjps.github.io/captain-command/legal/terms.html` | 200 · `data-lang="ko"` 포함 |
| 5 | `https://wewinjps.github.io/captain-command/data/licenses.json` | 200 · JSON `codes` 배열 존재 |
| 6 | `https://wewinjps.github.io/captain-command/icons/icon-192.png` | 200 · Content-Type `image/png` |
| 7 | `https://donjul-api.onrender.com/api/ai/warm` | 200 · JSON `ok:true` (AI 엔진 가동) |

## 판정

- **정상**: 1~6 모두 200 + 마커 확인, 7이 200(`ok:true`)
- **주의**: 1~6 정상인데 7이 200이 아니면 → 화면은 열리지만 실행 실패. 5분 뒤 재확인 후 알림.
- **이상**: 1번이 200이 아니거나 `runBtn` 마커 없음 → 배포/캐시 사고. 즉시 알림.
- 선택: `?health=1` 페이지에서 `Self health check ✅ OK` 문자열이 보이면 앱 내부 14개 진단도 통과한 것.

## check.sh 예시

```bash
url="https://wewinjps.github.io/captain-command/"
body=$(curl -sS -m 20 "$url" || true)
[ -n "$body" ] && echo "$body" | grep -q 'id="runBtn"' || exit 1
curl -sf -m 10 "https://wewinjps.github.io/captain-command/manifest.webmanifest" | grep -q "Captain AI" || exit 1
curl -sf -m 10 "https://wewinjps.github.io/captain-command/data/licenses.json" | grep -q '"codes"' || exit 1
warm=$(curl -sS -m 25 "https://donjul-api.onrender.com/api/ai/warm" || true)
echo "$warm" | grep -q '"ok": *true' || echo "WARN: AI gateway not warm"
exit 0
```

## 브라우저 작업 실행기 감시 (2026-12-15 추가)

`🦅 나이트호크` 의 `check.sh` 가 매 회차 `GET https://captain-browser.onrender.com/health` 를 부른다.

- 판정: `ok:true` 이고 `playwright:true` 이면 정상.
- 무료 플랜은 15분 미사용 시 잠들기 때문에 **1회 실패로는 알리지 않는다.**
  실패가 시작된 시각(`bw_fail_first_at`)을 state 에 남기고 **6시간 이상 계속 실패할 때만** 경보한다.
- 경보 문구: "브라우저 작업 실행기가 6시간 넘게 응답하지 않음 — Render 서비스 상태·빌드 로그 확인"
