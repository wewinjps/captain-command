# 판매 상품 등록 패키지 (Gumroad · Payhip · 크티)

앱 주소: **https://wewinjps.github.io/captain-command/**
운영자 표기: **MoneyArchiveLab** · 고객지원: **wewinjps@gmail.com**
※ 상품 설명에 수익·순위 보장 문구를 쓰지 않는다(각 플랫폼 심사·표시광고법).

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

> **Captain AI Command Center — give it any instruction.**
>
> One line of instruction and the AI finishes the job: business plans, marketing copy, translation, code, research summaries, data clean-up and revenue-workflow designs — with tables, checklists and schedules included.
>
> • 7 languages, detected automatically (Korean, English, Japanese, Chinese, Spanish, French, German)
> • Installs to your home screen and works like an app
> • Export with copy, .md, .txt or print to PDF
> • 1 run = 1 credit · a failed run never costs a credit
> • Your inputs are not reused as training data
>
> **This purchase gives you a license key.** Open the app, go to "Redeem an unlock code" and enter the key — your credits appear immediately and any paused work continues where it left off.
>
> App: https://wewinjps.github.io/captain-command/
> Support: wewinjps@gmail.com · Refunds: unused credits within 7 days

## 3. 상품 설명 (국문 · 크티용)

> **캡틴 AI 커맨드센터 — 무엇이든 지시하세요.**
>
> 지시 한 줄이면 AI가 끝까지 처리합니다. 사업계획서·마케팅 카피·번역·코드·리서치 요약·데이터 정리·수익 워크플로 설계까지, 표와 체크리스트·일정을 갖춘 결과물로 돌려드립니다.
>
> • 7개 언어 자동 전환(한국어·영어·일본어·중국어·스페인어·프랑스어·독일어)
> • 홈 화면에 설치해 앱처럼 사용
> • 복사 / .md / .txt / 인쇄(PDF) 저장
> • 1회 실행 = 1크레딧 · 실패한 실행은 차감 없음
> • 입력한 내용은 학습 데이터로 재사용하지 않음
>
> **구매 후 받은 활성키를 앱의 「활성키 등록」에 입력하면 크레딧이 즉시 충전되고, 일시정지된 작업이 그대로 이어집니다.**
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
