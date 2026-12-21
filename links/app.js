/* 꿀팁노트 · 쿠팡 꿀템 번호 검색 허브
 * items.json 한 파일만 바꾸면 번호·상품·캡션이 자동 반영됩니다.
 */
(function () {
  'use strict';

  var $ = function (s, el) { return (el || document).querySelector(s); };
  var state = { q: '', cat: 'all', data: null, items: [], catMap: {} };
  var qInput, qClear, chipsEl, numstripEl, listEl, emptyEl, errEl, infoEl, resetBtn, updatedEl, sticky, toTop;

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
    var m = raw.match(/^(\d{1,2})\s*번?$/);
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
    out.sort(function (a, b) { return a.id - b.id; });
    return { pq: pq, list: out };
  }

  function cardHTML(it, isHit) {
    var c = state.catMap[it.category] || { label: it.category, emoji: '🛍️' };
    var thumb = it.image
      ? '<div class="thumb"><img src="' + esc(it.image) + '" alt="' + esc(it.title) + '" width="88" height="88" loading="lazy" decoding="async"></div>'
      : '<div class="thumb noimg" aria-hidden="true">' + esc(c.emoji) + '</div>';
    var pct = it.discount_pct ? '<span class="off">' + esc(it.discount_pct) + '%</span>' : '';
    var was = it.original_price ? '<s class="was">' + won(it.original_price) + '</s>' : '';
    return '' +
      '<article class="card' + (isHit ? ' is-hit' : '') + '" id="item-' + it.id + '" data-id="' + it.id + '" data-cat="' + esc(it.category) + '">' +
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
        '<a class="cta" href="' + esc(it.url) + '" target="_blank" rel="noopener sponsored nofollow" aria-label="' + esc(it.title) + ' 쿠팡에서 보기">쿠팡에서 보기 <span aria-hidden="true">→</span></a>' +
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
    var info = '';
    if (pq.type === 'num') {
      info = r.list.length ? ('🔎 ' + pq.num + '번 상품') : ('🔎 ' + pq.num + '번 — 찾는 번호가 없어요');
    } else if (pq.type === 'text') {
      info = '🔎 "' + pq.raw + '" 검색 결과 ' + r.list.length + '개';
    } else if (state.cat !== 'all') {
      var c = state.catMap[state.cat];
      info = (c ? c.emoji + ' ' + c.label + ' · ' : '') + r.list.length + '개 · 번호순';
    } else {
      info = '번호순 · 전체 ' + total + '개';
    }
    infoEl.textContent = info;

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
      if (r.list.length) scrollToHit(r.pq.num);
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
        setQuery(qInput.value, { scroll: true });
      }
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

      // 첫 진입: ?q= · ?cat= · #item-6 / #6
      var sp = new URLSearchParams(location.search);
      var q0 = sp.get('q') || '';
      var c0 = sp.get('cat') || 'all';
      var hm = (location.hash || '').match(/#(?:item-)?(\d{1,2})$/);
      if (!q0 && hm) q0 = hm[1];
      if (c0 !== 'all' && state.catMap[c0]) state.cat = c0;
      if (q0) { qInput.value = q0; qClear.hidden = false; state.q = q0; }
      var r = render();
      if (r.pq.type === 'num' && r.list.length) scrollToHit(r.pq.num);
    }).catch(function (err) {
      if (errEl) errEl.hidden = false;
      if (listEl) listEl.innerHTML = '';
      if (infoEl) infoEl.textContent = '목록을 불러오지 못했어요';
      if (window.console) console.error(err);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
