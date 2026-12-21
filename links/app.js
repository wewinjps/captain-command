/* 꿀팁노트 · 쿠팡 꿀템 번호 검색 허브
 * items.json 한 파일만 바꾸면 번호·상품·캡션이 자동 반영됩니다.
 */
(function () {
  'use strict';

  var $ = function (s, el) { return (el || document).querySelector(s); };
  /* sort: popular(인기순·기본) | num(번호순) | discount(할인순) — 2026-12-22 #58334 "판매는 인기순으로"
   * attr: 영상→허브 링크의 유입 파라미터(?src=tiktok&cid=06-01) — 검색해도 URL 에 보존한다 */
  var state = { q: '', cat: 'all', sort: 'popular', data: null, items: [], catMap: {},
                attr: { src: '', cid: '' }, events: null, lastSearchLog: { q: '', t: 0 } };
  var qInput, qClear, chipsEl, numstripEl, listEl, emptyEl, errEl, infoEl, resetBtn, updatedEl, sticky, toTop, sortEl;

  /* ── 0원 클라이언트 실측 이벤트(개인정보 0건 · 외부 전송 0) ───────────────
   * 번호 검색·쿠팡 보기 클릭을 localStorage 에만 익명 카운터로 쌓는다.
   * 나중에 자체 백엔드 집계 엔드포인트가 열리면 window.HONEYTIP_EVENT_ENDPOINT 를 지정하면
   * saveEvents() 의 sendBeacon 훅이 그대로 전송한다(기본값 비활성 · 유료 애널리틱스 0건). */
  var EVT_KEY = 'honeytip_linkhub_events_v1';
  var EVT_CAP = 200;

  function cleanParam(v, re) {
    var s = String(v || '').trim();
    return re.test(s) ? s : '';
  }

  function loadEvents() {
    var base = { v: 1, since: new Date().toISOString(), updated_at: '', searches: {}, clicks: {}, content: {}, events: [] };
    try {
      var raw = localStorage.getItem(EVT_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          base.searches = o.searches || {}; base.clicks = o.clicks || {};
          base.content = o.content || {}; base.events = Array.isArray(o.events) ? o.events : [];
          base.since = o.since || base.since;
        }
      }
    } catch (e) { /* localStorage 차단 환경 — 메모리 카운터만 */ }
    state.events = base;
    return base;
  }

  function saveEvents() {
    if (!state.events) return;
    try {
      state.events.updated_at = new Date().toISOString();
      localStorage.setItem(EVT_KEY, JSON.stringify(state.events));
    } catch (e) { /* no-op */ }
    try {
      var ep = window.HONEYTIP_EVENT_ENDPOINT || (document.body && document.body.getAttribute('data-event-endpoint')) || '';
      if (ep && navigator.sendBeacon) {
        var last = state.events.events[0];
        if (last && !last.sent) { if (navigator.sendBeacon(ep, JSON.stringify(last))) last.sent = true; }
      }
    } catch (e) { /* no-op — 엔드포인트 미설정 기분 전송 0건 */ }
  }

  function logEvent(type, payload) {
    if (!state.events) loadEvents();
    var ev = { t: new Date().toISOString(), e: type };
    if (payload) {
      for (var k in payload) {
        if (Object.prototype.hasOwnProperty.call(payload, k) && payload[k] !== '' && payload[k] != null) ev[k] = payload[k];
      }
    }
    ev.src = ev.src || state.attr.src || '';
    ev.cid = ev.cid || state.attr.cid || '';
    var evs = state.events.events;
    evs.unshift(ev);
    if (evs.length > EVT_CAP) evs.length = EVT_CAP;

    function contentRow(cid) {
      var row = state.events.content[cid] || { hub_visits: 0, link_clicks: 0, number_searches: 0 };
      state.events.content[cid] = row;
      return row;
    }
    if (type === 'number_search') {
      if (ev.no != null) {
        var k1 = String(ev.no);
        state.events.searches[k1] = (state.events.searches[k1] || 0) + 1;
        contentRow(ev.cid || ('no:' + ev.no)).number_searches += 1;
      }
    } else if (type === 'link_click') {
      if (ev.no != null) {
        var k2 = String(ev.no);
        state.events.clicks[k2] = (state.events.clicks[k2] || 0) + 1;
        contentRow(ev.cid || ('no:' + ev.no)).link_clicks += 1;
      }
    } else if (type === 'hub_visit') {
      if (ev.cid || ev.no != null) contentRow(ev.cid || ('no:' + ev.no)).hub_visits += 1;
    }
    saveEvents();
    return ev;
  }

  function trackNumberSearch(q, num) {
    var key = String(q || '').trim();
    var now = Date.now();
    if (state.lastSearchLog.q === key && (now - state.lastSearchLog.t) < 1200) return;
    state.lastSearchLog = { q: key, t: now };
    logEvent('number_search', { no: num, q: key });
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function won(n) { return Number(n).toLocaleString('ko-KR') + '원'; }
  function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }

  function load() {
    return fetch('items.json?ts=' + Date.now(), { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  function parseQuery(q) {
    var raw = String(q || '').trim();
    if (!raw) return { type: 'all', raw: '' };
    /* 6 · 06 · 0006 · 6번 → 모두 같은 번호(6)로 정규화 — 0001~9999 확장 호환 (#58309) */
    var m = raw.match(/^0*(\d{1,4})\s*번?$/);
    if (m) return { type: 'num', num: parseInt(m[1], 10), raw: raw };
    return { type: 'text', tokens: norm(raw).split(' ').filter(Boolean), raw: raw };
  }

  function haystack(it) {
    var c = state.catMap[it.category] || {};
    return norm([
      it.code, it.id + '번', it.title, it.full_title, it.hook, it.unit,
      (it.keywords || []).join(' '), (it.points || []).join(' '),
      c.label || '', c.emoji || ''
    ].join(' '));
  }

  function sortList(list) {
    var arr = list.slice();
    if (state.sort === 'num') {
      arr.sort(function (a, b) { return a.id - b.id; });
    } else if (state.sort === 'discount') {
      arr.sort(function (a, b) {
        return (Number(b.discount_pct) || 0) - (Number(a.discount_pct) || 0) || a.id - b.id;
      });
    } else {
      /* 인기순(기본) — popularity_rank(실판매 데이터가 쌓이면 실판매 인기순으로 승격된 값) 오름차순 */
      arr.sort(function (a, b) {
        return (Number(a.popularity_rank) || 9999) - (Number(b.popularity_rank) || 9999) || a.id - b.id;
      });
    }
    return arr;
  }

  function filtered() {
    var pq = parseQuery(state.q);
    var out = state.items.filter(function (it) {
      if (state.cat !== 'all' && it.category !== state.cat) return false;
      if (pq.type === 'num') return it.id === pq.num;
      if (pq.type === 'text') {
        var h = haystack(it);
        return pq.tokens.every(function (t) { return h.indexOf(t) !== -1; });
      }
      return true;
    });
    return { pq: pq, list: sortList(out) };
  }

  function cardHTML(it, isHit) {
    var c = state.catMap[it.category] || { label: it.category, emoji: '🛍️' };
    var thumb = it.image
      ? '<div class="thumb"><img src="' + esc(it.image) + '" alt="' + esc(it.title) + '" width="88" height="88" loading="lazy" decoding="async"></div>'
      : '<div class="thumb noimg" aria-hidden="true">' + esc(c.emoji) + '</div>';
    var pct = it.discount_pct ? '<span class="off">' + esc(it.discount_pct) + '%</span>' : '';
    var was = it.original_price ? '<s class="was">' + won(it.original_price) + '</s>' : '';
    var rankBadge = (state.sort === 'popular' && it.popularity_rank && !isHit)
      ? '<span class="rank-badge">인기 ' + esc(it.popularity_rank) + '위</span>' : '';
    var cidAttr = state.attr.cid ? ' data-content-id="' + esc(state.attr.cid) + '"' : '';
    var srcAttr = state.attr.src ? ' data-src="' + esc(state.attr.src) + '"' : '';
    return '' +
      '<article class="card' + (isHit ? ' is-hit' : '') + '" id="item-' + it.id + '" data-id="' + it.id + '" data-no="' + it.id + '" data-cat="' + esc(it.category) + '"' + cidAttr + srcAttr + '>' +
        rankBadge +
        (isHit ? '<span class="hit-flag">검색한 ' + it.id + '번</span>' : '') +
        '<div class="card-main">' +
          '<div class="num" aria-hidden="true">' + esc(it.code) + '</div>' +
          thumb +
          '<div class="card-info">' +
            '<div class="pills">' +
              '<span class="pill cat">' + esc(c.emoji + ' ' + c.label) + '</span>' +
              '<span class="pill unit">' + esc(it.unit) + '</span>' +
            '</div>' +
            '<h2 class="title">' + esc(it.title) + '</h2>' +
            '<p class="hook">' + esc(it.hook) + '</p>' +
          '</div>' +
        '</div>' +
        '<div class="price-row">' + pct + '<span class="now">' + won(it.price) + '</span>' + was + '</div>' +
        '<a class="cta" href="' + esc(it.url) + '" target="_blank" rel="noopener sponsored nofollow" data-no="' + it.id + '"' + cidAttr + srcAttr + ' aria-label="' + esc(it.title) + ' 쿠팡에서 보기">쿠팡에서 보기 <span aria-hidden="true">→</span></a>' +
        '<p class="micro">가격 확인 ' + esc(it.checked_at || '') + ' · 쿠팡 화면 기준</p>' +
      '</article>';
  }

  function render() {
    var r = filtered();
    var pq = r.pq;
    var hitId = pq.type === 'num' ? pq.num : null;

    listEl.innerHTML = r.list.map(function (it) { return cardHTML(it, it.id === hitId); }).join('');
    // 깨진 이미지는 이모지 자리표시로
    Array.prototype.forEach.call(listEl.querySelectorAll('.thumb img'), function (img) {
      img.addEventListener('error', function () {
        var t = img.parentNode;
        var cat = t.closest('.card') ? t.closest('.card').getAttribute('data-cat') : '';
        var c = state.catMap[cat] || { emoji: '🛍️' };
        t.classList.add('noimg');
        t.textContent = c.emoji;
      });
    });

    var total = state.items.length;
    var sortLabel = ({ popular: '인기순', num: '번호순', discount: '할인순' })[state.sort] || '인기순';
    var info = '';
    if (pq.type === 'num') {
      info = r.list.length ? ('🔎 ' + pq.num + '번 상품') : ('🔎 ' + pq.num + '번 — 찾는 번호가 없어요');
    } else if (pq.type === 'text') {
      info = '🔎 "' + pq.raw + '" 검색 결과 ' + r.list.length + '개 · ' + sortLabel;
    } else if (state.cat !== 'all') {
      var c = state.catMap[state.cat];
      info = (c ? c.emoji + ' ' + c.label + ' · ' : '') + r.list.length + '개 · ' + sortLabel;
    } else {
      info = sortLabel + ' · 전체 ' + total + '개';
    }
    infoEl.textContent = info;
    if (sortEl) {
      Array.prototype.forEach.call(sortEl.querySelectorAll('.sortbtn'), function (b) {
        b.setAttribute('aria-pressed', b.getAttribute('data-sort') === state.sort ? 'true' : 'false');
      });
    }

    var hasFilter = !!(state.q.trim() || state.cat !== 'all');
    resetBtn.hidden = !hasFilter;
    emptyEl.hidden = r.list.length !== 0;
    if (r.list.length === 0) {
      var sub = $('.empty-sub', emptyEl);
      if (sub) sub.textContent = pq.type === 'num'
        ? ('번호는 1~' + total + '까지 있어요. 번호나 상품명을 다시 확인해 주세요.')
        : '번호(1~' + total + ')나 상품명을 다시 확인해 주세요.';
    }

    // 칩·번호 버튼 상태
    Array.prototype.forEach.call(chipsEl.querySelectorAll('.chip'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-cat') === state.cat ? 'true' : 'false');
    });
    var activeNum = (pq.type === 'num') ? pq.num : null;
    Array.prototype.forEach.call(numstripEl.querySelectorAll('.numb'), function (b) {
      b.setAttribute('aria-pressed', Number(b.getAttribute('data-num')) === activeNum ? 'true' : 'false');
    });

    syncURL();
    return r;
  }

  function syncURL() {
    try {
      var sp = new URLSearchParams();
      if (state.q.trim()) sp.set('q', state.q.trim());
      if (state.cat !== 'all') sp.set('cat', state.cat);
      if (state.sort !== 'popular') sp.set('sort', state.sort);
      /* 유입 파라미터 보존 — ?src=tiktok&cid=06-01 이 검색·정렬을 거쳐도 그대로 남는다 */
      if (state.attr.src) sp.set('src', state.attr.src);
      if (state.attr.cid) sp.set('cid', state.attr.cid);
      var qs = sp.toString();
      var url = location.pathname + (qs ? '?' + qs : '') + location.hash;
      history.replaceState(null, '', url);
    } catch (e) { /* no-op */ }
  }

  function scrollToHit(id) {
    var el = document.getElementById('item-' + id);
    if (!el) return;
    setTimeout(function () {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  }

  function setQuery(q, opts) {
    opts = opts || {};
    state.q = q;
    if (qInput.value !== q) qInput.value = q;
    qClear.hidden = !q;
    var r = render();
    if (opts.scroll && r.pq.type === 'num' && r.list.length) scrollToHit(r.pq.num);
    if (opts.track && r.pq.type === 'num' && r.list.length) trackNumberSearch(q, r.pq.num);
  }

  function setSort(sort) {
    if (sort !== 'popular' && sort !== 'num' && sort !== 'discount') return;
    state.sort = sort;
    render();
  }

  function setCat(cat) {
    state.cat = cat;
    render();
    window.scrollTo({ top: Math.min(window.scrollY, sticky.offsetTop), behavior: 'auto' });
  }

  function resetAll() {
    state.cat = 'all';
    setQuery('');
    qInput.blur();
  }

  function buildChrome() {
    var d = state.data;
    state.catMap = {};
    (d.categories || []).forEach(function (c) { state.catMap[c.key] = c; });

    var counts = {};
    state.items.forEach(function (it) { counts[it.category] = (counts[it.category] || 0) + 1; });

    var chipHTML = '<button type="button" class="chip" data-cat="all" aria-pressed="true">전체 <span class="n">' + state.items.length + '</span></button>';
    (d.categories || []).forEach(function (c) {
      if (!counts[c.key]) return;
      chipHTML += '<button type="button" class="chip" data-cat="' + esc(c.key) + '" aria-pressed="false">' +
        esc(c.emoji + ' ' + c.label) + ' <span class="n">' + counts[c.key] + '</span></button>';
    });
    chipsEl.innerHTML = chipHTML;

    var numHTML = '';
    state.items.forEach(function (it) {
      numHTML += '<button type="button" class="numb" data-num="' + it.id + '" aria-pressed="false" aria-label="' + it.id + '번 상품 보기">' + it.id + '</button>';
    });
    numstripEl.innerHTML = numHTML;

    chipsEl.addEventListener('click', function (e) {
      var b = e.target.closest('.chip');
      if (!b) return;
      setCat(b.getAttribute('data-cat'));
    });
    numstripEl.addEventListener('click', function (e) {
      var b = e.target.closest('.numb');
      if (!b) return;
      var n = b.getAttribute('data-num');
      if (state.cat !== 'all') { state.cat = 'all'; }
      qInput.value = n;
      qClear.hidden = false;
      state.q = n;
      var r = render();
      if (r.list.length) {
        scrollToHit(r.pq.num);
        trackNumberSearch(n, r.pq.num);
      }
    });
    if (sortEl) {
      sortEl.addEventListener('click', function (e) {
        var b = e.target.closest('.sortbtn');
        if (!b) return;
        setSort(b.getAttribute('data-sort'));
      });
    }
    /* 쿠팡에서 보기 클릭 — 0원 클라이언트 실측(개인정보 0건) */
    listEl.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('a.cta') : null;
      if (!a) return;
      var card = a.closest('.card');
      var no = Number((card && card.getAttribute('data-id')) || a.getAttribute('data-no') || 0) || null;
      var cid = state.attr.cid || a.getAttribute('data-content-id') || '';
      var src = state.attr.src || a.getAttribute('data-src') || '';
      logEvent('link_click', { no: no, cid: cid, src: src, dest: 'coupang' });
    });
  }

  function initEvents() {
    var t = null;
    qInput.addEventListener('input', function () {
      clearTimeout(t);
      t = setTimeout(function () {
        setQuery(qInput.value);
      }, 60);
    });
    qInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        qInput.blur();
        setQuery(qInput.value, { scroll: true, track: true });
      }
    });
    qInput.addEventListener('change', function () {
      var v = String(qInput.value || '').trim();
      if (v && parseQuery(v).type === 'num') setQuery(v, { track: true });
    });
    qClear.addEventListener('click', function () {
      qInput.value = '';
      qClear.hidden = true;
      state.q = '';
      render();
      qInput.focus();
    });
    resetBtn.addEventListener('click', resetAll);
    $('#emptyReset').addEventListener('click', resetAll);

    window.addEventListener('scroll', function () {
      toTop.hidden = window.scrollY < 700;
      sticky.classList.toggle('is-stuck', window.scrollY > 4);
      var compact = window.scrollY > 120 && document.activeElement !== qInput;
      sticky.classList.toggle('is-compact', compact);
    }, { passive: true });

    qInput.addEventListener('focus', function () {
      sticky.classList.remove('is-compact');
    });
    qInput.addEventListener('blur', function () {
      if (window.scrollY > 120) sticky.classList.add('is-compact');
    });

    toTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function init() {
    qInput = $('#q'); qClear = $('#qClear'); chipsEl = $('#chips'); numstripEl = $('#numstrip');
    listEl = $('#list'); emptyEl = $('#empty'); errEl = $('#loadError'); infoEl = $('#resultInfo');
    resetBtn = $('#resetBtn'); updatedEl = $('#updatedAt'); sticky = $('#searchSticky'); toTop = $('#toTop');
    sortEl = $('#sortbar');

    loadEvents();

    load().then(function (d) {
      state.data = d;
      state.items = (d.items || []).slice().sort(function (a, b) { return a.id - b.id; });
      $('#totalBadge').textContent = state.items.length + '종';
      if (updatedEl) {
        var dt = (d.updated_at || '').slice(0, 10);
        updatedEl.textContent = '가격 확인 ' + (dt || '2026-12-22') + ' · 쿠팡 화면 기준';
      }
      buildChrome();
      initEvents();

      // 첫 진입: ?q= · ?cat= · ?sort= · ?src=&cid= · #item-6 / #6 / #06
      var sp = new URLSearchParams(location.search);
      var q0 = sp.get('q') || '';
      var c0 = sp.get('cat') || 'all';
      var s0 = sp.get('sort') || 'popular';
      state.attr.src = cleanParam(sp.get('src'), /^[A-Za-z0-9_.-]{1,24}$/);
      state.attr.cid = cleanParam(sp.get('cid'), /^[A-Za-z0-9_-]{1,32}$/);
      if (s0 === 'num' || s0 === 'discount' || s0 === 'popular') state.sort = s0;
      var hm = (location.hash || '').match(/#(?:item-)?(\d{1,4})$/);
      if (!q0 && hm) q0 = hm[1];
      if (c0 !== 'all' && state.catMap[c0]) state.cat = c0;
      if (q0) { qInput.value = q0; qClear.hidden = false; state.q = q0; }
      if (state.attr.cid) logEvent('hub_visit', { cid: state.attr.cid, src: state.attr.src });
      var r = render();
      if (r.pq.type === 'num' && r.list.length) {
        scrollToHit(r.pq.num);
        trackNumberSearch(q0, r.pq.num);
      }
    }).catch(function (err) {
      if (errEl) errEl.hidden = false;
      if (listEl) listEl.innerHTML = '';
      if (infoEl) infoEl.textContent = '목록을 불러오지 못했어요';
      if (window.console) console.error(err);
    });
  }

  /* 향후 자체 백엔드 집계 엔드포인트를 열기 전까지는 이 기기에만 보관 — 외부 전송 0건 */
  window.HoneyTipEvents = {
    log: logEvent,
    snapshot: function () { return state.events; },
    reset: function () { state.events = null; try { localStorage.removeItem(EVT_KEY); } catch (e) {} loadEvents(); },
    parseQuery: parseQuery
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
