# 검증 결과 (Playwright · 2026-12-15)

## 요약

| 항목 | 결과 |
|---|---|
| 자동 검증 항목 | **52 / 52 통과** |
| 콘솔 오류 | **0건** (CSP frame-ancestors 경고 제거 후) |
| 실제 AI 호출 | **HTTP 200**, 결과 표시·크레딧 5→4 차감 확인 |
| AI 고객센터 | **HTTP 200**, 한국어 답변 · 프롬프트 탈취 요구 거부 확인 |
| 데스크톱 | 1280×900 |
| 모바일 | 430×932 (가로 스크롤 없음) |
| 체험 만료→잠금→유료 복구 | 통과(작업 내역 유지) |
| 저장소 변조 방어 | 통과(`integrityOk=false` → 잠금) |

## 실행 방법

```bash
python3 tests/e2e.py          # 로컬 127.0.0.1:8099
python3 tests/e2e.py --live   # 라이브 URL
```

## 상세 (로컬 실행 로그)

- 로드: 7개 언어 자동 감지(ko), 템플릿 9개, 크레딧 5, 체험 배지 표시
- 다국어: en·ja·zh·es·fr·de 전환 시 히어로 문구·`<html lang>` 실제 변경
- 실행: 지시 입력 → 결과 렌더(표·목록 포함) → 메타(모델·초·글자수) 표시
- 내보내기: 클립보드 복사 토스트, `.md` 다운로드 파일 생성(>20바이트), 인쇄 버튼 노출
- 가격: 팩 3종·구독 2종, 한국어 표기 ₩27,900 / ₩69,900 확인, 결제 링크 미설정 시 안내 토스트
- 약관: 4개 문서 × 7개 언어 섹션, 한 번에 하나만 표시, `?lang=en` 반영
- 자가 진단: `?health=1` → `Self health check ✅ OK` (14개 항목 전부 통과)
- 체험 만료: 잠금 모달 + 실행 버튼 비활성 + 기존 작업 기록 유지
- 활성키: 300크레딧 코드 등록 → 304크레딧, 잠금 해제, '유료' 배지, 기록 유지
- 변조: `expiresAt` 연장·크레딧 위조 → 감지·잠금
- XSS: `<img onerror>`·`javascript:` 링크가 이스케이프되어 실행 불가
- 모바일: 히어로·작업실·가격 섹션 레이아웃 정상, 헤더 한 줄 유지

## 스크린샷

| 파일 | 내용 |
|---|---|
| `browser/desktop-home.png` | 데스크톱 히어로(방패 배경) |
| `browser/desktop-result.png` | 실제 AI 결과 |
| `browser/desktop-trial-locked.png` | 체험 만료 잠금 |
| `browser/desktop-unlocked.png` | 활성키 등록 후 복구 |
| `browser/desktop-support.png` | AI 고객센터 대화 |
| `browser/mobile-home2.png` · `mobile-pricing2.png` | 모바일 홈·가격 |
| `browser/desktop-pricing-multi.png` | 4개 결제 경로 노출(국내=크티 우선) |
| `browser/e2e-report.json` | 52개 항목 원본 결과 |

## 라이브 검증

라이브 URL 검증은 저장소 공개 직후 `python3 tests/e2e.py --live` 로 같은 항목을 다시 돌린다.
(2026-12-15 현재 GitHub 권한 제약으로 저장소 생성이 막혀 라이브 배포 전 단계 — 아래 참고)

### 라이브 확인 명령 (배포 후)

```bash
curl -sI https://wewinjps.github.io/captain-command/ | head -1
curl -s  https://wewinjps.github.io/captain-command/ | grep -c 'id="runBtn"'
curl -s  https://wewinjps.github.io/captain-command/manifest.webmanifest | head -3
curl -s  https://donjul-api.onrender.com/api/ai/warm
```
