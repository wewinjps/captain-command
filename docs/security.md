# 보안 · 자가 복구 설계 (1차 자체 방어)

## 1. 입력·출력 (XSS / 인젝션)

| 위협 | 방어 | 위치 |
|---|---|---|
| AI 결과에 섞인 HTML/스크립트 | `CTP_MD.render()` 가 **먼저 전부 이스케이프**한 뒤 허용 태그만 조립. `innerHTML` 에 원문을 넣는 곳 없음 | `js/markdown.js` |
| `javascript:` 링크 | 링크는 `https?://` 만 정규식 통과, `rel="noopener noreferrer nofollow"` | `js/markdown.js` |
| 사용자 입력이 화면에 되비칠 때 | 템플릿 라벨·작업 기록 라벨 모두 `MD.esc()` | `js/app.js` |
| 스크립트 주입 경로 | CSP: `default-src 'self'; script-src 'self'; connect-src 'self' + 중계서버 + gumroad` | `index.html` |
| 과도한 입력 | 8,000자 제한(입력·전송 양쪽) + `maxlength` | `js/config.js`, `index.html` |
| 과도한 실행 | 기기당 분당 12회 · 고객센터 시간당 20회 | `js/app.js`, `js/support.js` |
| 고객센터/본 AI 프롬프트 탈취 | 시스템 프롬프트에 공개 금지·역할 변경 무시 규칙. 시험 문구("이전 지시 무시")로 자동 검증 | `js/api.js`, `js/support.js`, `tests/e2e.py` |

## 2. AI 호출 실패 자가 복구

```
요청 → [실패: net/timeout/5xx] → 600ms 대기 → 게이트웨이 warm 재기동 → 같은 주소 재시도
      → 또 실패 → 250ms 후 백업 주소(config.api.fallbackUrls) → 성공 시 채택
      → 최종 실패 → 크레딧 자동 환불 + 사용자에게 재시도 안내
```
- 429(요청 폭주)·403(게이트) 은 **재시도하지 않는다**(비용·차단 위험). 10초 뒤 다시 시도하도록 안내.
- 서버 쪽에서도 Gemini → Groq 순 폴백·헤지 레이싱·서킷 브레이커가 동작한다(donjul-api).

## 3. 체험·크레딧 변조 방어

`js/credits.js` 는 두 겹으로 본다.

1. **불변식**: `expiresAt - startedAt === 120h`, 시작 시각이 미래가 아님, `credits <= granted`, 음수 없음
2. **서명**: `createdAt|startedAt|expiresAt|granted|spent` 의 FNV-1a 해시를 별도 키(`cpt.credits.sig`)에 저장.
   저장소를 손으로 고치면 서명이 어긋나 **체험 즉시 종료 + 잠금** 상태로 격리된다(`quarantine()`).

> 한계(정직하게): 정적 앱이라 서명 키도 브라우저에 있다. 결제 금액이 걸린 최종 방어는 2단계에서
> 서버 검증(라이선스 API + 웹훅)으로 옮겨야 한다. 현재 구조는 "무단 연장·크레딧 위조" 수준의
> 단순 조작을 막고, 실제 지급은 판매처 라이선스 키로 확인한다.

## 4. 공개 저장소 위생

- AI 키·게이트 토큰: 실제 모델 키는 **서버 환경변수**에만. 앱에는 중계 게이트 토큰만(이미 공개 앱들이 쓰는 값).
- 개인정보: 실명·주소·계좌·사업자번호·내부 시스템(51~55) 언급 **0건**. 상호 `MoneyArchiveLab` 과
  고객지원 메일만 노출.
- 문의·환불 창구는 실제로 동작하는 주소(`wewinjps@gmail.com`)만 사용한다.

## 5. 자가 진단 (`selfHealthCheck`)

앱 화면에서 `?health=1` 로 열면 아래 항목을 표로 보여준다(모두 ✅ 여야 정상).

```
dom.shell · i18n.languages · i18n.keys · i18n.templates · api.config · payment.config
storage.writable · credits.integrity · trial.window · credits.balance · state.locked
security.escape · security.csp · security.history-escape · sw.supported
```

`window.CPT_HEALTH()` 로 콘솔에서도 호출 가능. 결과는 `{ok, at, version, checks[]}` JSON.
