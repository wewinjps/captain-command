# 꿀팁노트 — 쿠팡 꿀템 번호 검색형 링크 허브

- 라이브: https://wewinjps.github.io/captain-command/links/
- 목적: 숏폼(틱톡·릴스·쇼츠) 영상에서 `👆<N번>검색👆` 이라고 안내하면, 시청자가 프로필 링크로 들어와
  **번호(1~N) 또는 상품명**을 검색해 쿠팡 파트너스 상품으로 바로 이동하는 0원 자체 링크 허브.
- 수록 상품: 100% 쿠팡 파트너스 상품(검증된 실제 제휴 링크만). 가짜·추정 링크 없음.
- 브랜드: `꿀팁노트` (실명·전화번호·주소 등 개인정보 0건).

## 파일 구조

| 파일 | 역할 |
|---|---|
| `index.html` | 화면 껍데기(정적). `items.json`을 읽어 렌더 |
| `styles.css` | 모바일 최우선 스타일 (틱톡·인스타 인앱 브라우저 대응) |
| `app.js` | 번호/키워드 검색·카테고리 칩·번호 바로가기·URL(`?q=6`) 동기화 |
| `items.json` | **데이터 원본.** 번호(`id`)·제목·후킹·가격·단가·이미지·제휴 URL·키워드 |
| `img/01.jpg` … | 상품 썸네일(쿠팡 상품 이미지, 320px 리사이즈) |
| `icons/`, `og.png`, `manifest.webmanifest` | 아이콘·공유 미리보기·홈화면 설치 |

## 새 상품 추가 규칙 (자동화용)

1. `items.json`의 `items` 배열 끝에 새 객체를 추가한다.
2. **`id`는 절대 재사용하거나 다시 매기지 않는다.** 기존 상품의 `id`가 바뀌면 그 번호로 올린 영상의 링크가 전부 어긋난다.
   새 번호 = `기존 최대 id + 1`, `code` = 두 자리(`01`~`99`).
3. 필수 필드: `id`, `code`, `category`(categories의 key), `title`, `hook`, `price`, `original_price`, `discount_pct`, `unit`, `url`(쿠팡 파트너스 링크), `keywords`(배열), `checked_at`.
4. `nighthawk-command`의 생성기가 `scripts/link_hub_sync.py` → `items.json`·`data/link-hub-captions.md`·`data/coupang-reel-pack.json`을
   같은 번호로 함께 만든다.
5. 가격·할인율은 확인 시점의 쿠팡 화면 기준. 바뀔 수 있으므로 `checked_at`을 반드시 갱신한다.

## 법적·정책 표시 (필수)

- 상단·하단에 공정위 대가성 고지 상시 표시:
  `이 페이지의 제휴 링크를 통해 구매 시 일정액의 수수료를 제공받을 수 있습니다. 쿠팡 파트너스 활동의 일환입니다.`
- 모든 아웃바운드 링크에 `rel="noopener sponsored nofollow"`, `target="_blank"`.
- 영상 캡션에는 `[광고]` · `AI 생성 미디어 포함` · `👆<N번>검색👆` 자동 포함(자세한 템플릿은 nighthawk `data/link-hub-captions.md`).

## 캐시

- `app.js`가 `items.json?ts=<현재시각>`으로 요청해 브라우저·서비스워커 캐시를 우회한다. GitHub Pages CDN은 최대 ~10분 지연될 수 있다.
