# 판매 상품 등록 패키지 (Gumroad · Payhip · 크티)

앱 주소: **https://wewinjps.github.io/captain-command/**
운영자 표기: **MoneyArchiveLab** · 고객지원: **wewinjps@gmail.com**
※ 상품 설명에 수익·순위 보장 문구를 쓰지 않는다(각 플랫폼 심사·표시광고법).

---

## 0. 정식 명칭 — 언어별 표기 (2026-12-15 최종 확정)

**공식 명칭은 `캡틴 AI` / `Captain AI`**, 그 아래 작은 부제로 `에이전트 커맨드센터` / `Agent Command Center`를 붙인다.
앱은 접속 언어에 따라 자동으로 바뀐다(`js/i18n.js`의 `brand`(크게) · `brandSub`(작게)). 스토어·상품 등록도 같은 표기를 쓴다.

| 언어 | 공식 명칭(크게) | 부제(작게) |
|---|---|---|
| 한국어 `ko` | **캡틴 AI** | 에이전트 커맨드센터 |
| 영어 `en` · 스페인어 `es` · 프랑스어 `fr` · 독일어 `de` | **Captain AI** | Agent Command Center |
| 일본어 `ja` | **キャプテンAI** | エージェントコマンドセンター |
| 중국어 `zh` | **队长AI** | 智能体指挥中心 |

### 스토어별 등록 명칭

| 스토어 | 앱/상품 이름 | 부제·설명 첫 줄 | 비고 |
|---|---|---|---|
| 구글 플레이 (해외) | `Captain AI` (10자) | `Agent Command Center` | 앱 이름 30자 제한 여유 있음. 짧은 이름 필드도 `Captain AI` |
| itch.io (해외) | `Captain AI` | `Agent Command Center` | 프로젝트 제목 필드 |
| Gumroad · Payhip (해외) | `Captain AI` | `Agent Command Center` | 스토어명은 MoneyArchiveLab, 상품명은 `Captain AI — 50 credits` 형태 |
| 원스토어 · 갤럭시스토어 (한국) | `캡틴 AI` (6자) | `에이전트 커맨드센터` | 국내 스토어는 한국어 정식 명칭 |
| 크티(ctee.kr) (한국) | `캡틴 AI` | `에이전트 커맨드센터` | 상품명은 `캡틴 AI 50크레딧 이용권` 형태 |

- 66번 같은 애칭·약칭은 화면·스토어·상품명 어디에도 쓰지 않는다.
- `manifest` `name`·`short_name`, iOS 홈 화면 이름은 모두 `Captain AI`.
- `<title>`·약관·개인정보처리방침의 서비스명은 `캡틴 AI` / `Captain AI` (부제는 문서 첫 문단에만 병기).

---

## 1. 상품 5종 (세 플랫폼 동일)

| 상품명 | 가격 | 크레딧 | config 키 | 결제 방식 |
|---|---|---|---|---|
| Captain AI — 50 credits | $9.99 | 50 | `pack50` | 1회 |
| Captain AI — 150 credits | $24.99 | 150 | `pack150` | 1회 |
| Captain AI — 500 credits | $69.99 | 500 | `pack500` | 1회 |
| Captain AI Starter — 300 credits / month | $19.99 | 매월 300 | `starter` | 구독 |
| Captain AI Pro — 1,000 credits / month + unattended workflow pack | $49.99 | 매월 1,000 | `pro` | 구독 |

크티(국내)는 원화 표기: **13,900 / 34,900 / 97,900 / 27,900월 / 69,900월** (부가세 포함 표기).

## 2. 상품 설명 (영문 · 그대로 붙여넣기)

> **Captain AI · Agent Command Center — give it any instruction.**
>
> One line of instruction and the AI finishes the job: business plans, marketing copy, translation, code, research summaries, data clean-up and revenue-workflow designs — with tables, checklists and schedules included.
>
> • 7 languages, detected automatically (Korean, English, Japanese, Chinese, Spanish, French, German)
> • Installs to your home screen and works like an app
> • Export with copy, .md, .txt or print to PDF
> • 🖥 Browser tasks: a real browser opens the site, clicks, fills in forms, logs in with your own account, collects data and saves screenshots (2 credits · 3 a day in the trial)
> • 1 run = 1 credit · a failed run never costs a credit
> • Your inputs are not reused as training data
>
> **This purchase gives you a license key.** Open the app, go to "Redeem an unlock code" and enter the key — your credits appear immediately and any paused work continues where it left off.
>
> Browser tasks never bypass a captcha or two-factor step, never operate someone else's account, and never enter card details or move money. Sites whose terms forbid automation are out of scope.
>
> App: https://wewinjps.github.io/captain-command/
> Support: wewinjps@gmail.com · Refunds: unused credits within 7 days

## 3. 상품 설명 (국문 · 크티용)

> **캡틴 AI · 에이전트 커맨드센터 — 무엇이든 지시하세요.**
>
> 지시 한 줄이면 AI가 끝까지 처리합니다. 사업계획서·마케팅 카피·번역·코드·리서치 요약·데이터 정리·수익 워크플로 설계까지, 표와 체크리스트·일정을 갖춘 결과물로 돌려드립니다.
>
> • 7개 언어 자동 전환(한국어·영어·일본어·중국어·스페인어·프랑스어·독일어)
> • 홈 화면에 설치해 앱처럼 사용
> • 복사 / .md / .txt / 인쇄(PDF) 저장
> • 🖥 브라우저 작업: 실제 브라우저가 사이트로 들어가 클릭·입력·로그인(내 계정)·데이터 수집·스크린샷까지 처리 (1회 2크레딧 · 체험은 하루 3회)
> • 1회 실행 = 1크레딧 · 실패한 실행은 차감 없음
> • 입력한 내용은 학습 데이터로 재사용하지 않음
>
> **구매 후 받은 활성키를 앱의 「활성키 등록」에 입력하면 크레딧이 즉시 충전되고, 일시정지된 작업이 그대로 이어집니다.**
>
> 브라우저 작업은 캡차·2차인증을 우회하지 않고, 타인 계정을 조작하지 않으며, 카드정보 입력·송금을 하지 않습니다. 자동화를 금지한 사이트는 대상에서 제외됩니다.
>
> 앱: https://wewinjps.github.io/captain-command/
> 문의: wewinjps@gmail.com · 환불: 미사용 크레딧 결제 후 7일 이내

## 4. 플랫폼별 설정

### Gumroad
- 각 상품 → **Settings → Generate a unique license key per sale** 켜기
- 구독 상품은 *Recurring* 선택, 주기 Monthly
- 상품 링크: `https://<스토어>.gumroad.com/l/<slug>` → `providers.gumroad.checkout.<키>`
- 상품 ID → `providers.gumroad.products` (`{ credits: 50 }`, 구독은 `{ credits: 300, plan: "starter" }`)
- 정산: Settings → Payments → 국내 계좌(KRW, 수요일, 최소 $100)

### Payhip
- Digital product 5종, 구독은 *Recurring payment* 켜기
- Buy link `https://payhip.com/b/XXXX` → `providers.payhip.checkout.<키>`
- 활성키는 결제 알림을 보고 `tools/issue_key.py` 로 발급해 메일 전달(원장 커밋)

### 크티(ctee.kr)
- 상품 5종(원화, 부가세 포함), 링크 → `providers.direct_kr.checkout.<키>` (한국어 화면에서만 노출)
- 주문 확인 후 `tools/issue_key.py` 로 활성키 발급 → 문자/메일 전달

## 5. 링크를 받은 뒤 붙이는 곳 (한 곳)

```js
// js/config.js
providers: {
  gumroad:   { checkout: { pack50: "https://...", pack150: "https://...", pack500: "https://...", starter: "https://...", pro: "https://..." },
               products: { "<gumroad_product_id>": { credits: 50 } } },
  payhip:    { checkout: { pack50: "https://payhip.com/b/...", /* … */ } },
  paddle:    { checkout: { /* … */ } },
  direct_kr: { checkout: { pack50: "https://ctee.kr/...", /* … */ } }
}
```
→ 커밋·푸시하면 가격 카드에 결제 버튼과 「다른 결제 수단」 칩이 즉시 나타난다.

## 6. 활성키 발급(모든 플랫폼 공통)

```bash
python3 tools/issue_key.py --credits 50 --product pack50 --note "gumroad order 1234"
```
출력된 `CPT-XXXX-XXXX-XXXX` 를 구매자에게 전달. `data/licenses.json` 커밋·푸시 → 즉시 사용 가능.

## 7. 실제 등록 결과 (2026-12-15 실행분)

### Gumroad — 운영자 MoneyArchiveLab · 5종 전부 판매 중

| 상품 | 가격 | 판매 페이지 | 상품 ID(라이선스 검증) |
|---|---|---|---|
| pack50 | $9.99 | https://moneyarchivelab.gumroad.com/l/captain-ai-50 | `9_I_OrE9JwHEk6VZFl60OA==` |
| pack150 | $24.99 | https://moneyarchivelab.gumroad.com/l/captain-ai-150 | `50oHJ9kTb6FiovRQ06aplA==` |
| pack500 | $69.99 | https://moneyarchivelab.gumroad.com/l/captain-ai-500 | `0-PlbNyjG-vsiAHkufTcZg==` |
| starter | $19.99/월 (멤버십) | https://moneyarchivelab.gumroad.com/l/captain-ai-starter | `Whk_hUl2iwYOQDgEulXreQ==` |
| pro | $49.99/월 (멤버십) | https://moneyarchivelab.gumroad.com/l/captain-ai-pro | `a9d9-BhcVKA6SgTR0z22GQ==` |

- 5개 모두 상품 Content에 **License key 블록**이 있어 구매 영수증에 키가 자동 발급된다. 앱은 `api.gumroad.com/v2/licenses/verify`로 키를 직접 검증하므로 별도 원장 등록이 필요 없다.
- Gumroad Discover(추천 노출)는 *1건 이상 판매 + 잔액 $100* 조건 전에는 켜지지 않는다.
- 상품 커버/썸네일은 Gumroad 업로더가 파일 선택 단계에서 멈춰 이미지 없이 발행됐다. 필요하면 각 상품 → Edit → Cover에서 직접 올린다(1200×630 `icons/og-1200.png`).

### Payhip — 스토어 MoneyArchiveLab · 팩 3종 판매 중

| 상품 | 가격 | 판매 페이지 |
|---|---|---|
| pack50 | US$9.99 | https://payhip.com/b/YygMm |
| pack150 | US$24.99 | https://payhip.com/b/mTpNt |
| pack500 | US$69.99 | https://payhip.com/b/pJW4b |

- 각 상품 Advanced options → *Generate unique license keys for each sale* 를 켰다. Payhip은 키를 영수증에 넣어 주므로, 판매 알림을 보고 원문 키의 SHA-256을 `data/licenses.json`에 넣으면 앱 원장 경로로도 검증된다(현재는 Gumroad 경로가 우선).
- **결제 수단 미연결**: Payhip 스토어에 PayPal/Stripe가 연결되지 않아 상품 페이지에 "Seller is unable to receive payments"가 뜬다. 연결은 대표님 계정 권한 결정이므로 자동으로 하지 않았다 → Settings → Payments에서 PayPal 또는 Stripe를 연결하면 즉시 결제 가능.
- **구독 2종 보류**: Payhip은 구독(멤버십) 판매에 Stripe 연결을 요구한다("We're not able to support PayPal subscriptions yet"). Stripe 연결 후 멤버십 상품을 발행하면 된다(초안 `Membership Pricing` 화면까지 만들어 둠).

### 크티(ctee.kr) — 플레이스 @moneyarchivelab · 50·150크레딧 판매 중

| 상품 | 가격 | 상태 |
|---|---|---|
| 50크레딧 이용권 | ₩13,900 | 등록 완료(완성형·생성형 AI 표기) |
| 150크레딧 이용권 | ₩34,900 | 등록 완료 |
| 500크레딧 이용권 | ₩97,900 | 콘솔이 백지로 멈춰 등록 보류 — 다음 접속 때 추가 |
| Starter (월 300) | ₩27,900/월 | 보류 — 크티 멤버십 상품으로 별도 발행 필요 |
| Pro (월 1,000) | ₩69,900/월 | 보류 — 위와 동일 |

- 크티 콘텐츠 상품은 결제 즉시 파일이 제공되므로, 상품 파일로 `listings/captain-ai-getting-started.txt`(활성키 등록 안내문)를 올리고 실제 활성키는 결제 확인 후 `tools/issue_key.py`로 발급해 문자·메일로 전달한다.
- 크티 상세 페이지에는 생성형 AI 사용 고지(대부분 AI로 제작)와 환불·문의를 명시했다.

## 8. 등록 후 남은 일(사람 결정이 필요한 것)

1. **Payhip 결제 수단 연결**(PayPal 또는 Stripe) — 연결하면 팩 3종 즉시 판매.
2. **Payhip 구독 2종** — Stripe 연결 후 멤버십으로 발행.
3. **크티 500·구독 2종** — 콘솔 정상화 후 등록.
4. Gumroad 상품 커버 이미지·카테고리 보완과 Discover 신청(첫 판매 후).
