/* Captain AI — 설정 한 곳
 * 결제·가격·AI 게이트웨이 주소는 전부 이 파일에서만 바꾼다. (나머지 코드 수정 불필요)
 *
 * 결제 공급자 2곳을 동시에 넣을 수 있다.
 *   · gumroad — 계정만 있으면 즉시 판매. 상품마다 '라이선스 키'를 켜면 앱이 키를 직접 검증한다.
 *   · paddle  — 정식 MoR(세금·환불·분쟁 대행). 계정 활성화(도메인 심사 + 신원 인증) 뒤 링크를 넣는다.
 * active 를 바꾸면 화면의 결제 버튼이 그쪽으로 붙는다. 비어 있는 쪽은 자동으로 다른 쪽을 쓴다.
 */
window.CPT_CONFIG = {
  version: "1.5.0",
  build: "2026-12-15",

  brand: {
    name: "Captain AI",
    sub: "Agent Command Center",
    nameLocal: {
      ko: "캡틴 AI", ja: "キャプテンAI", zh: "队长AI",
      es: "Captain AI", fr: "Captain AI", de: "Captain AI", en: "Captain AI"
    },
    subLocal: {
      ko: "에이전트 커맨드센터", ja: "エージェントコマンドセンター", zh: "智能体指挥中心",
      es: "Agent Command Center", fr: "Agent Command Center", de: "Agent Command Center", en: "Agent Command Center"
    },
    operator: "MoneyArchiveLab",
    contact: "wewinjps@gmail.com",
    site: "https://wewinjps.github.io/captain-command/"
  },

  /* AI 호출 — 키는 서버에만 있고 앱은 게이트 토큰만 가진다. */
  api: {
    url: "https://donjul-api.onrender.com/api/v1/chat/completions",
    warm: "https://donjul-api.onrender.com/api/ai/warm",
    status: "https://donjul-api.onrender.com/api/ai/status",
    /* 주소가 죽었을 때 넘어갈 백업 주소(같은 OpenAI 호환 규격이어야 함). 비어 있어도 동작. */
    fallbackUrls: [],
    token: "FklXY-saxtpIB4tanzAVCmU1",
    timeoutMs: 45000,
    retry: 2,
    /* 기기당 실행 빈도 제한 — 오작동·스크립트 남용으로 크레딧·엔진을 낭비하는 것을 막는다 */
    maxRunsPerMinute: 12
  },

  /* 운영 API — 익명 접속 집계 · 연령대(선택) · 7개 언어 공지 (js/captain-live.js, js/admin.js) */
  live: {
    base: "https://donjul-api.onrender.com",
    event: "/api/captain/event",
    notice: "/api/captain/notice",
    stats: "/api/captain/admin-stats",
    issues: "/api/captain/issues"
  },

  /* 크레딧 정책 */
  credits: {
    freeTrial: 5,            // 신규 1회 지급
    trialHours: 120,         // 무료 체험 5일(120시간)
    perRun: 1,               // 실행 1회 = 1크레딧
    maxInputChars: 8000,
    tokens: { fast: 1400, precise: 2600, creative: 2600 }
  },

  /* ── 결제 ─────────────────────────────────────────────
   * 해외: Gumroad · Payhip · Paddle / 국내: 크티(ctee.kr) — 카카오페이·토스·네이버페이
   * 각 공급자의 checkout.<상품ID> 에 링크를 넣으면 화면에 그 결제 수단이 나타난다.
   * active 는 '기본 버튼'이 향할 공급자. 국내(ko) 접속자는 direct_kr 이 먼저 노출된다.
   */
  payment: {
    active: "gumroad",
    providers: {
      gumroad: {
        label: "Gumroad",
        merchantOfRecord: "Gumroad, Inc.",
        checkout: {
          pack50: "https://moneyarchivelab.gumroad.com/l/captain-ai-50",
          pack150: "https://moneyarchivelab.gumroad.com/l/captain-ai-150",
          pack500: "https://moneyarchivelab.gumroad.com/l/captain-ai-500",
          starter: "https://moneyarchivelab.gumroad.com/l/captain-ai-starter",
          pro: "https://moneyarchivelab.gumroad.com/l/captain-ai-pro"
        },
        /* Gumroad 상품 설정에서 'Generate a unique license key' 를 켠 뒤 상품ID를 넣는다 */
        products: {
          "9_I_OrE9JwHEk6VZFl60OA==": { credits: 50 },
          "50oHJ9kTb6FiovRQ06aplA==": { credits: 150 },
          "0-PlbNyjG-vsiAHkufTcZg==": { credits: 500 },
          "Whk_hUl2iwYOQDgEulXreQ==": { credits: 300, plan: "starter" },
          "a9d9-BhcVKA6SgTR0z22GQ==": { credits: 1000, plan: "pro" }
        },
        licenseApi: "https://api.gumroad.com/v2/licenses/verify",
        maxUses: 3,
        planDays: 30
      },
      payhip: {
        label: "Payhip",
        merchantOfRecord: "Payhip Ltd.",
        checkout: {
          pack50: "https://payhip.com/b/YygMm",
          pack150: "https://payhip.com/b/mTpNt",
          pack500: "https://payhip.com/b/pJW4b",
          starter: "",
          pro: ""
        },
        /* Payhip 결제도 활성키 원장으로 지급한다(구매 후 tools/issue_key.py) */
        unlockLedger: "data/licenses.json",
        planDays: 30
      },
      paddle: {
        label: "Paddle",
        merchantOfRecord: "Paddle.com Market Ltd.",
        checkout: { pack50: "", pack150: "", pack500: "", starter: "", pro: "" },
        unlockLedger: "data/licenses.json",
        planDays: 30
      },
      direct_kr: {
        label: "크티 · 간편결제",
        merchantOfRecord: "크티(ctee.kr)",
        onlyFor: ["ko"],                 // 한국어 접속자에게만 노출
        checkout: { pack50: "", pack150: "", pack500: "", starter: "", pro: "" },
        /* 크티는 결제 후 주문번호가 오므로, 활성키를 발급해 메일로 전달한다 */
        unlockLedger: "data/licenses.json",
        planDays: 30
      }
    },
    ledgerUrl: "data/licenses.json",
    refundWindowDays: 7
  },

  /* ── 가격표 ──────────────────────────────────────────────
   * 실제 결제 통화는 USD. 표시 금액은 언어에 맞춘 근사치이며 결제 화면 금액이 기준이다.
   * 월 구독은 1회성 팩보다 크레딧당 단가가 확실히 싸다(최대 75%).
   */
  catalog: {
    packs: [
      { id: "pack50",  credits: 50,  usd: 9.99,  price: { USD: "$9.99",  KRW: "₩13,900", JPY: "¥1,560", CNY: "¥72",  EUR: "€9.99"  } },
      { id: "pack150", credits: 150, usd: 24.99, price: { USD: "$24.99", KRW: "₩34,900", JPY: "¥3,900", CNY: "¥179", EUR: "€24.99" } },
      { id: "pack500", credits: 500, usd: 69.99, price: { USD: "$69.99", KRW: "₩97,900", JPY: "¥10,900", CNY: "¥499", EUR: "€69.99" } }
    ],
    plans: [
      { id: "starter", credits: 300,  usd: 19.99, popular: true,  price: { USD: "$19.99", KRW: "₩27,900", JPY: "¥3,100", CNY: "¥143", EUR: "€19.99" } },
      { id: "pro",     credits: 1000, usd: 49.99, popular: false, pro: true, price: { USD: "$49.99", KRW: "₩69,900", JPY: "¥7,800", CNY: "¥357", EUR: "€49.99" } }
    ]
  },

  /* ── 첫 가입 1회 반값(50%) 이벤트 ─────────────────────────
   * Gumroad 상품 5종에 Offer Code WELCOME50 을 걸어 두었다(새 고객 1인 1회,
   * 구독은 첫 결제에만). 실제 결제창에서 2026-12-15 확인한 금액:
   *   $9.99→$4.99 · $24.99→$12.49 · $69.99→$34.99 · $19.99→$9.99(첫 달) · $49.99→$24.99(첫 달)
   * 앱은 아직 유료 활성키를 한 번도 쓰지 않은 첫 가입·무료 체험자에게만 반값을 보여준다(1회성).
   * price 의 현지 금액은 표시용 근사치이고, 실제 청구 금액은 결제 화면이 기준이다.
   */
  firstDeal: {
    enabled: true,
    percent: 50,
    code: "WELCOME50",
    /* 공급자별 할인 링크 규칙 — gumroad 는 상품 주소 뒤에 /코드 를 붙인다 */
    urlStyle: { gumroad: "path" },
    price: {
      pack50:  { USD: "$4.99",  KRW: "₩6,950",  JPY: "¥780",   CNY: "¥36",  EUR: "€4.99"  },
      pack150: { USD: "$12.49", KRW: "₩17,450", JPY: "¥1,950", CNY: "¥90",  EUR: "€12.49" },
      pack500: { USD: "$34.99", KRW: "₩48,950", JPY: "¥5,450", CNY: "¥250", EUR: "€34.99" },
      starter: { USD: "$9.99",  KRW: "₩13,950", JPY: "¥1,550", CNY: "¥72",  EUR: "€9.99"  },
      pro:     { USD: "$24.99", KRW: "₩34,950", JPY: "¥3,900", CNY: "¥179", EUR: "€24.99" }
    }
  },

  storage: {
    lang: "cpt.lang",
    firstDeal: "cpt.firstdeal.v1",
    credits: "cpt.credits.v1",
    history: "cpt.history.v1",
    unlocked: "cpt.unlocked.v1",
    plan: "cpt.plan.v1",
    mode: "cpt.mode",
    installDismissed: "cpt.install.dismissed"
  }
};
