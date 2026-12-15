# 결제 연결 가이드 (Gumroad 우선 · Paddle 병행)

앱은 **결제 공급자를 갈아끼울 수 있게** 만들어져 있다. `js/config.js` 의 `payment` 블록만 고치면
화면·가격 버튼·활성키 검증이 전부 그쪽으로 붙는다. 코드 수정은 필요 없다.

```js
payment: {
  active: "gumroad",                       // 화면 버튼이 향할 공급자
  providers: {
    gumroad: { checkout: { pack50: "", ... }, products: { "<상품ID>": { credits: 50 } } },
    paddle:  { checkout: { pack50: "", ... } }
  }
}
```

---

## 0. 먼저 확인된 사실 (2026-12-15 기준, 공식 출처)

| 공급자 | 한국 사업자 | 신규 가입 | 비고 |
|---|---|---|---|
| **Lemon Squeezy** | 지원국 목록에 한국 포함 | ❌ **2026-11-16부로 신규 스토어 가입 종료** | 2027-03-31 결제 처리 종료. [공지](https://www.lemonsqueezy.com/blog/saying-goodbye-to-lemon-squeezy) · [마이그레이션](https://docs.lemonsqueezy.com/migration) |
| Stripe Managed Payments (LS 후속) | ❌ 한국 미지원 | — | 지원 사업자 소재지 37곳(북미·유럽·호주/홍콩/일본/싱가포르)에 한국 없음. [문서](https://docs.stripe.com/payments/managed-payments/eligibility) |
| **Gumroad** | ✅ 한국 계좌 정산(KRW, 수요일, 최소 $100) | ✅ 즉시 | 판매 수수료 10% + $0.50(＋카드 처리 2.9%+$0.30) · Discover 노출 판매는 30% |
| **Paddle** | ✅ (제재 28개국 외 전 세계) | ✅ 다만 심사 필요 | MoR · 수수료 5% + $0.50 · 도메인 심사 + 신원/사업자 인증 + 은행 또는 Payoneer 정산 |
| **Payhip** | ✅ | ✅ 즉시 | 무료 플랜 수수료 5%(유료 플랜 0~2%) · PayPal/Stripe 정산 · EU VAT 대행 옵션 |
| **크티(ctee.kr)** | 🇰🇷 국내 | ✅ 즉시 | 카카오페이·토스·네이버페이 · 국내 통장 정산 · 한국어 접속자에게 우선 노출 |

→ **결론: Lemon Squeezy로 새로 시작하는 것은 불가능**하다.
→ 앱은 **4개 결제 경로**를 동시에 붙일 수 있게 만들어져 있다: **Gumroad · Payhip · Paddle · 크티(국내)**.
   상품별로 링크가 있는 결제 수단만 화면에 나타나고, `active` 가 기본 버튼이 된다. 한국어 접속자에게는 `direct_kr`(크티) 이 먼저 노출된다.

---

## 1. Gumroad — 지금 바로 판매 (권장 1단계)

### 1-1. 계정
1. https://gumroad.com 가입 (메일: `wewinjps@gmail.com` — 앱·약관·환불 창구와 같은 주소)
2. **Settings → Payments** 에서 정산 수단 등록: 본인 명의 국내 은행 계좌(원화). 정산은 수요일에 이뤄지고 최소 $100 부터다.
3. 프로필에 판매자명을 `MoneyArchiveLab` 으로 두면 영수증에 그 이름이 표시된다.
   ※ 다른 사업자(기존 대출 약정이 있는 사업자) 정보는 절대 사용하지 않는다. 결제 계정은 이 서비스 전용으로만 쓴다.

### 1-2. 상품 5개 만들기
각 상품은 **Digital product** 로 만들고, **"Generate a unique license key for each sale"** 를 반드시 켠다.

| 상품명(권장) | 가격 | 크레딧 | config 키 |
|---|---|---|---|
| Captain AI — 50 credits | $9.99 | 50 | `pack50` |
| Captain AI — 150 credits | $24.99 | 150 | `pack150` |
| Captain AI — 500 credits | $69.99 | 500 | `pack500` |
| Captain AI Starter — 300 credits / month | $19.99/월 (recurring) | 매월 300 | `starter` |
| Captain AI Pro — 1,000 credits / month + unattended workflow pack | $49.99/월 (recurring) | 매월 1,000 | `pro` |

상품 파일에는 앱 주소와 사용법 1장(PDF/텍스트)을 첨부하면 구매자가 바로 시작할 수 있다:
`https://wewinjps.github.io/captain-command/` → 「활성키 등록」에 키 입력.

### 1-3. config에 붙이기
1. 각 상품의 **공유 링크**(`https://<name>.gumroad.com/l/<slug>`) → `providers.gumroad.checkout.<키>`
2. 각 상품의 **product ID** → `providers.gumroad.products`
   ```js
   products: {
     "AbCdEfGhIjKlMn": { credits: 50 },              // 50크레딧 팩
     "MnOpQrStUvWxYz": { credits: 150 },
     "ZyXwVuTsRqPoNm": { credits: 500 },
     "StarterProductId": { credits: 300, plan: "starter" },
     "ProProductId":     { credits: 1000, plan: "pro" }
   }
   ```
   `plan` 이 있으면 **구독**으로 취급해 30일마다 크레딧을 다시 지급한다(구독 유지 시).
3. `active: "gumroad"` 유지 → 푸시. 끝.

### 1-4. 동작 방식 (서버 0원)
- 구매 → Gumroad가 라이선스 키 메일 발송 → 앱 「활성키 등록」에 입력
- 앱이 `POST https://api.gumroad.com/v2/licenses/verify` 로 직접 검증(CORS 허용 확인됨)
- 환불·차지백된 주문의 키는 거부, 같은 키의 기기 등록은 `maxUses`(기본 3)까지
- 구독은 30일마다 라이선스를 재검증해 크레딧을 자동 지급하고, 해지(`subscription_cancelled_at`)되면 중단

---

## 2. Paddle — 정식 MoR (2단계, 세금·분쟁 대행)

1. https://paddle.com 가입 → **Verify your account**
   - 사업자 유형: 개인/개인사업자 선택 가능(법인 설립 후에는 ㈜선행 정보로 갱신)
   - **도메인 심사**: 사이트 주소를 제출한다. `github.io` 하위 주소보다 **자체 도메인**이 승인이 빠르다.
     (도메인을 붙이면 `CNAME` 파일 한 줄로 GitHub Pages에 연결 가능 — 필요하면 별도 작업)
   - 신원 인증(신분증 + 주소 증명), 정산 계좌(국내 은행) 또는 Payoneer
2. **Catalog → Products** 에서 5개 상품 생성(가격·주기 동일), 각 상품의 **Checkout link** 복사
3. `js/config.js` 의 `providers.paddle.checkout` 에 링크 입력 → `active: "paddle"` 로 변경
4. Paddle은 라이선스 키를 발급하지 않으므로, 판매 후 **활성키 원장**으로 지급한다:
   ```bash
   python3 tools/issue_key.py --credits 50 --product pack50 --note "paddle order 12345"
   ```
   → 출력된 코드를 구매자에게 메일로 전달, `data/licenses.json` 커밋·푸시하면 즉시 사용 가능.

### 자동화(선택, 서버 있을 때)
Paddle 웹훅(`transaction.completed`)을 받으면 원장에 자동 추가할 수 있다. 아래는 Render 등에 올릴 최소 예시다.
**서명 검증을 반드시 하고, 저장소에는 이 코드와 별개로 비밀키를 두지 않는다.**

```python
# pip install flask requests
import hashlib, hmac, json, os, subprocess
from flask import Flask, request, abort
app = Flask(__name__)
SECRET = os.environ["PADDLE_WEBHOOK_SECRET"].encode()

@app.post("/paddle/webhook")
def hook():
    raw = request.get_data()
    sig = request.headers.get("Paddle-Signature", "")
    # Paddle Billing: ts=...;h1=... 형식 → ts + ":" + raw 로 HMAC-SHA256
    ts = dict(p.split("=", 1) for p in sig.split(";")).get("ts", "")
    expected = hmac.new(SECRET, (ts + ":").encode() + raw, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, dict(p.split("=", 1) for p in sig.split(";")).get("h1", "")):
        abort(403)
    body = json.loads(raw)
    if body.get("event_type") == "transaction.completed":
        item = body["data"].get("items", [{}])[0]
        price_id = item.get("price", {}).get("id", "")
        credits = {"pri_pack50": 50, "pri_pack150": 150, "pri_pack500": 500}.get(price_id, 0)
        if credits:
            subprocess.run(["python3", "tools/issue_key.py", "--credits", str(credits),
                            "--product", price_id, "--note", body["data"]["id"]], check=True)
    return "", 200
```

---

## 3. 직접 판매·수동 지급

활성키 원장은 공급자와 무관하게 동작한다. 계좌이체·수동 판매에도 그대로 쓸 수 있다.

```bash
python3 tools/issue_key.py --credits 300 --product starter --note "직접 판매 2026-12-20"
```

- 코드는 `CPT-XXXX-XXXX-XXXX`. **원문은 저장되지 않고 SHA-256 해시만** `data/licenses.json` 에 남는다.
- 한 코드는 기기에서 한 번만 등록된다. 인원수만큼 발급할 것(`--count 5`).
- 만료가 필요하면 `--exp 2027-12-31`.

---

## 4. 가격을 바꿀 때

1. `js/config.js` 의 `catalog` (USD·현지 표기) 수정
2. 판매처(Gumroad/Paddle)의 상품 가격도 같은 값으로 수정
3. `legal/refund.html`·`legal/terms.html` 에 가격이 직접 적힌 곳은 없다(가격은 화면 기준) → 수정 불필요
4. `sw.js` 의 `CACHE` 값을 올려 기존 방문자에게 즉시 반영

## 5. 세금·법적 메모

- Gumroad·Paddle 모두 **MoR** 로서 판매세·VAT 계산·신고·영수증을 처리한다. 개인사업자 등록 없이도 해외 판매가 가능하다.
- 한국 부가세 신고 시 MoR 정산금은 "수출/해외 플랫폼 정산"으로 회계 처리한다(세무사 확인 권장).
- 앱은 카드 정보를 저장하지 않으며, 약관·개인정보·환불·AI 고지 4종을 7개 언어로 제공한다.
- **수익 보장·순위 보장 문구는 어디에도 쓰지 않는다**(MoR 심사·표시광고법 리스크).


---

## 6. Payhip — 무료 플랜으로 바로 시작

1. https://payhip.com 로그인(vault에 `wewinjps@gmail.com` 계정 저장됨)
2. **Add New Product** → *Digital product* × 5개, 가격·통화(USD) 동일하게:
   50/$9.99 · 150/$24.99 · 500/$69.99 · Starter $19.99/월(**Recurring**) · Pro $49.99/월(**Recurring**)
3. 각 상품의 **Buy link**(`https://payhip.com/b/XXXX`) 복사 → `js/config.js` 의 `providers.payhip.checkout.<상품ID>`
4. 결제 후 활성키 지급(두 가지 중 하나)
   - **Payhip의 라이선스 키 기능을 쓰는 경우**: 상품 설정에서 license key 를 켜고, 앱의 `products` 매핑에 **Payhip 상품ID**를 넣으면 Gumroad와 동일한 검증 흐름을 쓸 수 있다(공급자 API 형식이 다르면 `js/app.js` 의 `verifyGumroadKey` 를 복제해 `verifyPayhipKey` 로 붙인다).
   - **간단한 방법(권장)**: 결제 알림 메일을 보고 `python3 tools/issue_key.py --credits 50 --product pack50 --note "payhip order …"` 로 코드 발급 → 구매자 메일로 전달. `data/licenses.json` 커밋·푸시하면 즉시 사용 가능.
5. Payhip 무료 플랜은 판매액의 5% 수수료, 유료 플랜은 0~2%. EU VAT 대행 옵션을 켜면 세금 처리가 간단해진다.

## 7. 크티(ctee.kr) — 국내 간편결제(카카오페이·토스·네이버페이)

1. https://ctee.kr 로그인(vault에 계정 저장됨) → **상품 만들기**로 5개 상품 등록(원화 표기: 13,900 / 34,900 / 97,900 / 27,900월 / 69,900월)
2. 각 상품 링크를 `js/config.js` 의 `providers.direct_kr.checkout.<상품ID>` 에 넣는다.
   `direct_kr.onlyFor: ["ko"]` 라서 **한국어 화면에서만** 이 버튼이 보인다(해외 접속자는 해외 결제만 본다).
3. 결제가 들어오면 주문 확인 → `tools/issue_key.py` 로 활성키 발급 → 구매자에게 메일/문자 전달.
   ```bash
   python3 tools/issue_key.py --credits 50 --product pack50 --note "ctee 주문 2026-12-15-001"
   ```
4. 국내 결제는 부가세 포함 표기(가격에 VAT 포함). 표시 금액과 실제 결제 금액이 같도록 상품 가격을 맞춘다.

## 8. 네 수단을 동시에 켤 때의 화면

- 각 가격 카드: 기본 버튼(active 공급자) + 그 아래 「다른 결제 수단」 칩(Gumroad / Payhip / Paddle / 크티)
- 링크가 비어 있는 수단은 자동으로 숨겨진다 → 준비된 것만 노출되므로 **지금 바로 열 수 있는 것부터 켜면 된다**.
- 5일 체험 잠금 해제는 어느 수단으로 사도 동일하다: 활성키(라이선스 키) 등록 → 즉시 해제 + 기존 작업 유지.
