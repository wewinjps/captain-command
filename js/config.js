/* Captain AI Command Center — 설정 한 곳
 * 결제·가격·AI 게이트웨이 주소는 전부 이 파일에서만 바꾼다. (나머지 코드 수정 불필요)
 *
 * 결제 공급자 2곳을 동시에 넣을 수 있다.
 *   · gumroad — 계정만 있으면 즉시 판매. 상품마다 '라이선스 키'를 켜면 앱이 키를 직접 검증한다.
 *   · paddle  — 정식 MoR(세금·환불·분쟁 대행). 계정 활성화(도메인 심사 + 신원 인증) 뒤 링크를 넣는다.
 * active 를 바꾸면 화면의 결제 버튼이 그쪽으로 붙는다. 비어 있는 쪽은 자동으로 다른 쪽을 쓴다.
 */
window.CPT_CONFIG = {
  version: "1.1.0",
  build: "2026-12-15",

  brand: {
    name: "Captain AI Command Center",
    nameLocal: {
      ko: "캡틴 AI 커맨드센터", ja: "キャプテンAIコマンドセンター", zh: "队长AI指挥中心",
      es: "Capitán AI Command Center", fr: "Capitaine AI Command Center", de: "Captain AI Command Center", en: "Captain AI Command Center"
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

  /* 크레딧 정책 */
  credits: {
    freeTrial: 5,            // 신규 1회 지급
    trialHours: 120,         // 무료 체험 5일(120시간)
    perRun: 1,               // 실행 1회 = 1크레딧
    maxInputChars: 8000,
    tokens: { fast: 1400, precise: 2600, creative: 2600 }
  },

  /* ── 결제 ───────────────────────────────────────────── */
  payment: {
    active: "gumroad",                       // 'gumroad' | 'paddle'
    providers: {
      gumroad: {
        label: "Gumroad",
        merchantOfRecord: "Gumroad, Inc.",
        /* 상품 페이지 주소 (Gumroad → Product → Share → Copy link) */
        checkout: {
          pack50: "",
          pack150: "",
          pack500: "",
          starter: "",
          pro: ""
        },
        /* Gumroad 상품 설정에서 'Generate a unique license key' 를 켜고, 상품 ID를 여기에 넣는다.
         * 상품 ID는 Gumroad 상품 편집 화면 URL의 마지막 부분이거나 API 로 확인한다. */
        products: {
          // "<gumroad_product_id>": { credits: 50, plan: null }
        },
        licenseApi: "https://api.gumroad.com/v2/licenses/verify",
        maxUses: 3,                          // 같은 키로 등록 가능한 기기 수(재설치 여유)
        planDays: 30                          // 구독 크레딧 지급 주기
      },
      paddle: {
        label: "Paddle",
        merchantOfRecord: "Paddle.com Market Ltd.",
        /* Paddle → Checkout links (또는 가격 ID로 만든 링크) */
        checkout: {
          pack50: "",
          pack150: "",
          pack500: "",
          starter: "",
          pro: ""
        },
        /* Paddle 결제는 라이선스 키를 발급하지 않으므로, 판매 후 아래 원장에 활성키를 넣어 지급한다.
         * tools/issue_key.py 로 만들 수 있다. */
        unlockLedger: "data/licenses.json"
      }
    },
    ledgerUrl: "data/licenses.json",          // 공통 활성키 원장(공급자 무관)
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

  storage: {
    lang: "cpt.lang",
    credits: "cpt.credits.v1",
    history: "cpt.history.v1",
    unlocked: "cpt.unlocked.v1",
    plan: "cpt.plan.v1",
    mode: "cpt.mode",
    installDismissed: "cpt.install.dismissed"
  }
};
