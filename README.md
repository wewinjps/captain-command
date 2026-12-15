# Captain AI Command Center

**캡틴 AI 커맨드센터** — 지시 한 줄로 문서형 결과물을 끝까지 만들어 주는 글로벌 상용 AI 커맨드센터 (PWA).
운영: **MoneyArchiveLab** · 라이브: https://wewinjps.github.io/captain-command/

> ⚠️ 이 저장소는 **공개**입니다. 실제 API 키, 계좌번호, 개인정보, 내부 시스템 정보를 여기에 넣지 마세요.
> AI 키는 중계 서버(donjul-api)의 환경변수에만 있고, 앱은 게이트 토큰만 사용합니다.

## 무엇을 하는 앱인가

| | |
|---|---|
| **입력** | 무엇이든 지시 (사업계획서·마케팅 카피·번역·코드·리서치·데이터 정리·이메일·요약·수익 워크플로 설계) |
| **출력** | 표·체크리스트·일정까지 갖춘 문서형 결과물 → 복사 / `.md` / `.txt` / 인쇄(PDF) |
| **언어** | 한국어·영어·일본어·중국어·스페인어·프랑스어·독일어 (브라우저 언어 자동 감지, `?lang=` 강제 가능) |
| **설치** | PWA — 안드로이드 크롬 "앱 설치", 아이폰 사파리 "홈 화면에 추가" |
| **과금** | 1회 실행 = 1크레딧 · 무료 체험 5일/5크레딧 → 유료 전환 시 기존 작업 그대로 재개 |
| **고객센터** | 앱 안 「💬 AI 고객센터」 — 7개국어 24시간 응대(무료, 크레딧 미차감) |

## 핵심 가치 3가지

1. **초고속 멀티 AI 두뇌** — 서버에서 여러 무료 엔진을 묶어 가장 빠른 응답을 먼저 채택(헤지 레이싱).
2. **끝까지 실행하는 에이전트** — 초안에서 멈추지 않고 표·체크리스트·일정을 포함한 결과물로 마무리.
3. **수익 워크플로 자동화** — 콘텐츠·상품 문안·마케팅·리서치 파이프라인을 템플릿으로 자동 생성·정리.
   (수익·순위를 보장하지 않습니다. 실행 계획을 만드는 도구입니다.)

## 가격

| 상품 | 가격 | 크레딧 |
|---|---|---|
| 무료 체험 | $0 | 5 (5일간) |
| 크레딧 팩 50 | $9.99 | 50 |
| 크레딧 팩 150 | $24.99 | 150 |
| 크레딧 팩 500 | $69.99 | 500 |
| **Starter** (월) | $19.99/월 | 매월 300 |
| **Pro 무인자동화** (월) | $49.99/월 | 매월 1,000 + 24시간 무인 워크플로 설계 팩 |

결제는 merchant of record(현재 **Gumroad 우선, Paddle 병행 가능**)가 처리하며, 카드 정보는 앱에 남지 않습니다.
설정 방법은 [docs/payments.md](docs/payments.md).

## 구조

```
index.html               앱 화면 (히어로 · 작업실 · 템플릿 · 가격 · 사용법 · 푸터 · 모달 · AI 고객센터)
css/app.css              화면 스타일 (다크 + 골드, 모바일/인쇄 대응)
css/legal.css            법적 문서 스타일
js/config.js             ★ 설정 한 곳 — 브랜드 · AI 게이트웨이 · 가격 · 결제 공급자 · 체험 기간
js/i18n.js               7개 언어 UI 문자열 + 9개 실전 템플릿
js/credits.js            크레딧 원장 · 5일 체험 · 변조 방어(서명·불변식)
js/api.js                AI 호출 (재시도 → 게이트웨이 재기동 → 백업 주소 자가 복구)
js/markdown.js           안전한 Markdown 렌더러 (모든 HTML 이스케이프)
js/app.js                화면 동작 · 실행 · 내보내기 · 활성키 · 잠금/복구 · 자가 진단
js/support.js            AI 고객센터 위젯 (프롬프트 탈취 방어 포함)
legal/{terms,privacy,refund,ai}.html   4종 법적 문서 × 7개 언어
data/licenses.json       활성키 원장 (SHA-256 해시만 저장)
tools/issue_key.py       활성키 발급기 (Paddle·수동 판매 경로용)
tools/make_icons.py      PWA 아이콘 · OG 이미지 생성
tests/e2e.py             Playwright 자동 검증 (데스크톱 1280 / 모바일 430)
sw.js · manifest.webmanifest   PWA (오프라인 화면, 홈 화면 설치)
```

## 운영 방법

- **가격·상품 바꾸기**: `js/config.js` 의 `catalog` 만 수정.
- **결제 링크 붙이기**: `js/config.js` 의 `payment.providers.<공급자>.checkout.<상품ID>` 에 URL 입력 → 버튼이 즉시 그쪽으로 연결.
- **활성키 발급**: `python3 tools/issue_key.py --credits 300 --product starter` → 나온 코드를 구매자에게 전달.
- **배포**: `main` 브랜치에 푸시하면 GitHub Pages가 자동 반영. 서비스 워커 캐시는 `sw.js` 의 `CACHE` 값을 올려 갱신.

## 검증

```bash
# 로컬 (127.0.0.1:8099 에 띄워서)
python3 tests/e2e.py
# 라이브
python3 tests/e2e.py --live
```
결과: [docs/verification.md](docs/verification.md) · 스크린샷: `browser/`

## 보안 요약

- CSP 메타 + 모든 출력 HTML 이스케이프(XSS 0건) · 링크는 http/https 만 허용
- 입력 8,000자 제한 · 기기당 분당 실행 12회 제한 · 고객센터 시간당 20회
- AI 실패 시 자동 재시도 → 게이트웨이 재기동 → 백업 주소, 실패한 실행은 **크레딧 자동 환불**
- 체험 시각·크레딧 변조 감지(`integrityOk`) → 즉시 잠금
- 시스템 프롬프트·내부 구조·API 주소·키·운영자 개인정보는 AI가 답하지 않도록 차단(프롬프트 탈취 방어)
- 공개 저장소에 개인정보·비밀키 0건

자세한 내용: [docs/security.md](docs/security.md)

## 라이선스

© 2026 MoneyArchiveLab. All rights reserved. [LICENSE](LICENSE) 참고.
