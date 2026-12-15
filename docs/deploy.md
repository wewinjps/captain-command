# 배포 · 운영

## 주소

- 라이브: **https://wewinjps.github.io/captain-command/**
- 저장소: https://github.com/wewinjps/captain-command (public)
- 방식: `main` 브랜치 루트 → GitHub Pages (Jekyll 비활성: `.nojekyll`)

## 최초 배포 (1회)

```bash
cd build/captain-command
git init -b main
git add -A && git commit -m "feat: Captain AI Command Center v1.1.0 (7 lang, credits, trial lock, AI support)"
gh repo create wewinjps/captain-command --public --source=. --remote=origin --push
gh api -X POST repos/wewinjps/captain-command/pages \
  -f 'source[branch]=main' -f 'source[path]=/' -H "Accept: application/vnd.github+json"
```

## 이후 업데이트

```bash
git add -A && git commit -m "…" && git push
```

- 서비스 워커 캐시는 `sw.js` 의 `var CACHE = "captain-ai-vNN"` 값을 올려야 기존 방문자에게 반영된다.
- 결제 링크·가격 변경은 `js/config.js` 만 고친다(자세히: [payments.md](payments.md)).

## 배포 후 확인 (1분)

```bash
curl -sI https://wewinjps.github.io/captain-command/ | head -1          # 200
curl -s  https://wewinjps.github.io/captain-command/ | grep -c 'runBtn'  # 1
curl -sI https://wewinjps.github.io/captain-command/manifest.webmanifest | head -1
curl -s  https://donjul-api.onrender.com/api/ai/warm                     # {"ok":true,...}
python3 tests/e2e.py --live    # 전체 자동 검증 + 스크린샷
```

## PWA 설치 확인

- 안드로이드 크롬: 주소창 옆 설치 아이콘 또는 메뉴 ⋮ → "앱 설치" (manifest + SW + HTTPS 조건 충족)
- 아이폰 사파리: 공유 → "홈 화면에 추가"
- 데스크톱 크롬/엣지: 주소창 오른쪽 설치 아이콘

## 브라우저 작업 실행기 (captain-browser) — 2026-12-15 추가

| 항목 | 값 |
| --- | --- |
| 서비스 | Render 무료 웹서비스 `captain-browser` (Docker) |
| 주소 | https://captain-browser.onrender.com |
| 코드 | 비공개 저장소 `wewinjps/donjul-api` 의 `captain-browser/` (Dockerfile·app.py·engine.py) |
| 헬스 | `GET /health` → `{ok:true, playwright:true, queued, running, uptime_s}` |
| 비용 | 0원 — 무료 플랜(512MB·0.1vCPU), 외부 유료 API 없음 |

동작: 앱이 `POST /api/browser/task {url, goal, steps, login?}` → 서버가 대기열에 넣고
크로미움으로 실행 → 앱이 `GET /api/browser/task/<id>` 로 2.5초마다 폴링해 진행률·단계·수집
데이터·스크린샷을 표시한다.

- 결과는 공개 저장소(GitHub Pages)에 커밋하지 않는다. 서버 메모리·임시 디스크에만 60분 보관 후 파기.
- 로그인 정보는 서버 메모리에만 두고 작업 종료 즉시 파기한다(로그·파일·결과에 남기지 않음).
- 무료 플랜은 15분 미사용 시 잠든다 → 첫 실행은 깨어나는 시간이 더 걸리고, 앱은 이를 「대기」로 표시한다.

### 배포·수정 방법

```bash
cd donjul-api && git add captain-browser && git commit -m "..." && git push origin main
# Render 가 main 브랜치를 감시해 자동 재배포한다(autoDeploy=yes).
curl -s -H "Authorization: Bearer $RENDER_API_KEY" \
  "https://api.render.com/v1/services/srv-dcg97eo473hc739figp0/deploys?limit=1"
```

### 하지 않는 일 (설계상 거부)

캡차·2차인증 우회, 타인 계정 조작, 카드정보 입력, 송금·결제 자동화, 자동화 금지 사이트.
실행기(`engine.py`)가 단계 실행 중 이를 감지하면 **멈추고 「막힘」으로 사유를 남긴다**.
