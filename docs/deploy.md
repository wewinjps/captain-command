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
