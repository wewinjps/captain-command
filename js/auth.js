/* 캡틴 AI — 👤 내 계정 (아이디·비밀번호 회원가입 / 로그인 / 지인 VIP 무제한)
 *
 *  2026-12-17 대표 지시 (#46020 · #46033 · #46045)
 *   · 남들이 각자 가입해서 쓰는 앱이다. 아이디마다 자기 공간(채팅·자동화·커맨드센터·기억)이 따로 있어야 한다.
 *   · 아이디·비밀번호로 가입·로그인한 뒤에만, 그 계정에 지인 VIP 무제한 코드를 넣을 수 있다.
 *     코드만 치고 들어오는 길은 없다.
 *
 *  지키는 선
 *   · 비밀번호는 서버(donjul-api)가 PBKDF2 로만 보관·검증한다. 앱은 비밀번호를 저장하지 않는다.
 *   · 로그인하면 서버가 준 계정 토큰과 '계정 전용 24시간 업무 열쇠'만 이 기기에 둔다.
 *   · 계정을 바꾸면 js/store-ns.js 가 저장 키를 계정 네임스페이스로 바꿔, 이전 사람 기록이 보이지 않는다.
 *   · 로그아웃하면 이 기기의 토큰만 폐기한다(서버 세션 삭제).
 */
(function (global) {
  "use strict";

  var C = global.CPT_CONFIG || {};
  var I = global.CPT_I18N;
  var CR = global.CPT_CREDITS;
  var $ = function (id) { return document.getElementById(id); };
  var t = function (k, v) { return I && I.t ? I.t(k, v) : k; };

  var AUTH_KEY = "cpt.auth.v1";
  var LOOP_KEY = "cpt.loop.key.v1";
  var USER_KEY = (C.storage && C.storage.user) || "cpt.user.v1";
  var K_AUTO = (C.storage && C.storage.auto) || "cpt.auto.v1";

  function base() {
    return (C.live && C.live.base) || String((C.api && C.api.url) || "").replace(/\/api\/v1\/.*$/, "");
  }
  function url(path) { return base() + "/api/captain/account" + path; }

  function current() {
    try {
      var a = JSON.parse(localStorage.getItem(AUTH_KEY) || "null");
      return (a && a.token && a.id) ? a : null;
    } catch (e) { return null; }
  }
  function saveAuth(a) {
    try { localStorage.setItem(AUTH_KEY, JSON.stringify(a)); } catch (e) {}
  }
  function clearAuth() {
    try { localStorage.removeItem(AUTH_KEY); } catch (e) {}
  }
  function loggedIn() { return !!current(); }
  function isVip() { var a = current(); return !!(a && a.vip); }

  function call(path, body, opts) {
    opts = opts || {};
    var headers = { "Content-Type": "application/json" };
    var a = current();
    if (a && a.token) headers["Authorization"] = "Bearer " + a.token;
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, opts.timeoutMs || 15000) : null;
    return fetch(url(path), {
      method: opts.method || (body === undefined ? "GET" : "POST"),
      cache: "no-store",
      headers: headers,
      body: body === undefined ? undefined : JSON.stringify(body || {}),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        return { status: r.status, ok: r.ok, body: j };
      });
    }).finally(function () { if (timer) clearTimeout(timer); });
  }

  /* 로그인·가입 성공 뒤: 계정 토큰 · 전용 업무 열쇠 · 닉네임 · VIP 를 이 기기에 반영한다. */
  function adopt(res, from) {
    var acc = (res && res.account) || {};
    var a = {
      id: acc.id, username: acc.username, nick: acc.nick || acc.username,
      token: res.token, vip: !!res.vip, at: Date.now(), from: from || "",
      loop_key: acc.loop_key || ""
    };
    saveAuth(a);
    try { localStorage.setItem(USER_KEY, JSON.stringify({ nick: a.nick, username: a.username, at: Date.now() })); } catch (e) {}
    if (acc.loop_key) {
      try { localStorage.setItem(LOOP_KEY, String(acc.loop_key)); } catch (e) {}
    }
    remember(a, acc.loop_key);
    try {
      document.dispatchEvent(new CustomEvent("cpt:loopkey", { detail: { key: acc.loop_key || "" } }));
    } catch (e) {}
    if (CR && CR.setVip) CR.setVip(!!res.vip);
    return a;
  }

  /* 이 기기에 계정 증표를 남긴다 — 무료 서버 디스크가 초기화되어도 같은 계정으로 되살릴 수 있게.
   * 비밀번호·해시는 저장하지 않는다(계정 ID 와 서버가 발급한 전용 열쇠만). */
  var REC = "cpt.acct.rec.";
  function remember(a, loopKey) {
    if (!a || !a.id || !loopKey) return;
    try {
      var rec = { id: a.id, username: a.username, loop_key: loopKey, at: Date.now() };
      if (global.CPT_NS && global.CPT_NS.rawSet) global.CPT_NS.rawSet(REC + String(a.username).toLowerCase(), JSON.stringify(rec));
    } catch (e) {}
  }
  function memoryOf(username) {
    try {
      var raw = global.CPT_NS && global.CPT_NS.rawGet ? global.CPT_NS.rawGet(REC + String(username || "").toLowerCase()) : null;
      var rec = raw ? JSON.parse(raw) : null;
      return (rec && rec.id && rec.loop_key) ? rec : null;
    } catch (e) { return null; }
  }

  /* 서버에 계정이 없을 때(초기화) 이 기기의 증표로 같은 계정을 되살린다. */
  function restore(p) {
    var rec = memoryOf(p.username);
    if (!rec) return Promise.resolve({ ok: false, error: "이 기기에 계정 기록이 없습니다. 새로 가입해 주세요." });
    return call("/restore", { username: p.username, password: p.password, nick: p.nick || "",
                              account_id: rec.id, loop_key: rec.loop_key })
      .then(function (r) {
        if (!r.ok || !r.body || !r.body.ok) return { ok: false, error: (r.body && r.body.error) || "계정을 되살리지 못했습니다." };
        adopt(r.body, "restore");
        return { ok: true, account: r.body.account, restored: true };
      })
      .catch(function () { return { ok: false, error: "서버에 연결하지 못했습니다." }; });
  }

  /* 화면을 새로 그린다 — 저장 키 위치가 계정으로 바뀌므로 새로고침이 가장 확실하다. */
  function reloadForAccount(opts) {
    var skipGate = !(opts && opts.showGate);
    try { sessionStorage.setItem("cpt.boot.done.v1", "1"); } catch (e) {}
    try {
      if (skipGate) sessionStorage.setItem("cpt.intro.skip.v1", "1");
      else sessionStorage.removeItem("cpt.intro.skip.v1");
    } catch (e) {}
    try { global.location.reload(); } catch (e) {}
  }

  function register(p) {
    /* #46224 — 상용화 총괄 통계용 선택 항목(연령대·국가·언어). 대화 원문·비밀값은 보내지 않는다. */
    var body = { username: p.username, password: p.password, nick: p.nick || "",
                 age_band: p.age_band || "", country: p.country || "", locale: p.locale || "" };
    /* ① 2026-12-20 유입 추적(attribution) — 랜딩에서 sessionStorage 에 보관한 UTM 4개·service·job_id·factory_id 를
     *   가입 요청 body 에 함께 보낸다(개인정보 0건 · js/funnel-beacon.js). 서버가 signup·free_trial_start 에 기록한다. */
    try {
      var fn = global.CPT_FUNNEL;
      var a = fn && fn.attributionBody ? fn.attributionBody() : {};
      for (var k in a) { if (Object.prototype.hasOwnProperty.call(a, k)) body[k] = a[k]; }
    } catch (e) {}
    return call("/register", body)
      .then(function (r) {
        if (!r.ok || !r.body || !r.body.ok) {
          return { ok: false, error: (r.body && r.body.error) || "가입하지 못했습니다.", status: r.status };
        }
        adopt(r.body, "register");
        return { ok: true, account: r.body.account };
      })
      .catch(function () { return { ok: false, error: "서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.", status: 0 }; });
  }

  function login(p) {
    return call("/login", { username: p.username, password: p.password })
      .then(function (r) {
        if (!r.ok || !r.body || !r.body.ok) {
          return { ok: false, error: (r.body && r.body.error) || "로그인하지 못했습니다.", status: r.status };
        }
        adopt(r.body, "login");
        return { ok: true, account: r.body.account };
      })
      .catch(function () { return { ok: false, error: "서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.", status: 0 }; });
  }

  function logout() {
    return call("/logout", {})
      .catch(function () { return { ok: false }; })
      .then(function () {
        clearAuth();
        /* 로그아웃 다음에는 반드시 가입/로그인 화면부터 보여 준다(둘러보기 스킵을 풀어 둔다) */
        reloadForAccount({ showGate: true });
        return { ok: true };
      });
  }

  function me() {
    if (!loggedIn()) return Promise.resolve(null);
    return call("/me").then(function (r) {
      if (r.status === 401) {
        clearAuth();
        /* 서버가 이 세션을 모른다(만료·서버 초기화) → 로그인 화면으로 돌린다(한 번만) */
        try {
          if (!sessionStorage.getItem("cpt.auth.relogin")) {
            sessionStorage.setItem("cpt.auth.relogin", "1");
            reloadForAccount({ showGate: true });
          }
        } catch (e) {}
        return null;
      }
      if (!r.ok || !r.body || !r.body.ok) return null;
      var a = current() || {};
      var acc = r.body.account || {};
      a.vip = !!acc.vip;
      a.nick = acc.nick || a.nick;
      a.username = acc.username || a.username;
      a.id = acc.id || a.id;
      if (acc.loop_key) {
        var _lk = String(acc.loop_key);
        a.loop_key = _lk;
        try { localStorage.setItem(LOOP_KEY, _lk); } catch (e) {}
        try { document.dispatchEvent(new CustomEvent("cpt:loopkey", { detail: { key: _lk } })); } catch (e) {}
      }
      saveAuth(a);
      if (CR && CR.setVip) CR.setVip(!!acc.vip);
      return acc;
    }).catch(function () { return null; });
  }

  /* 지인 VIP 무제한 코드 — 로그인한 계정에만 서버가 적용한다. */
  function applyVip(code) {
    if (!loggedIn()) {
      return Promise.resolve({ ok: false, needLogin: true, error: "먼저 아이디·비밀번호로 로그인해 주세요." });
    }
    return call("/vip", { code: String(code || "").trim() })
      .then(function (r) {
        if (!r.ok || !r.body || !r.body.ok) {
          return { ok: false, error: (r.body && r.body.error) || "코드를 적용하지 못했습니다." };
        }
        var a = current() || {};
        a.vip = true;
        saveAuth(a);
        if (CR && CR.setVip) CR.setVip(true);
        try { global.dispatchEvent(new Event("cpt:vip")); } catch (e) {}
        if (global.CPT_VIP && global.CPT_VIP.paint) global.CPT_VIP.paint();
        paint();
        return { ok: true };
      })
      .catch(function () { return { ok: false, error: "서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요." }; });
  }

  /* ══ 이 기기에 남아 있던(계정 이전) 기록 가져오기 ═════════════════
   * 2026-12-17 이전에는 계정 없이 기기에만 기록을 쌓았다. 그 기록은 지금 "계정 없는 옛 공간"에 있다.
   * 대표님처럼 오래 쓴 사람이 기록을 잃지 않도록, 로그인한 계정으로 **한 번 눌러** 가져오게 한다.
   * (자동으로 섞지 않는다 — 다른 사람 계정에 옛 기록이 따라가지 않게 하기 위해서다.)
   */
  var LEGACY_KEYS = ["cpt.jobs.v1", "cpt.history.v1", "cpt.memory.v1", "cpt.loop.key.v1", "cpt.auto.v1", "cpt.firstdeal.v1"];

  function legacyHas() {
    try {
      if (!(global.CPT_NS && global.CPT_NS.rawGet)) return false;
      for (var i = 0; i < LEGACY_KEYS.length; i++) if (global.CPT_NS.rawGet(LEGACY_KEYS[i])) return true;
    } catch (e) {}
    return false;
  }

  function importLegacy() {
    try {
      var moved = 0;
      for (var i = 0; i < LEGACY_KEYS.length; i++) {
        var k = LEGACY_KEYS[i];
        var old = global.CPT_NS.rawGet(k);
        if (!old) continue;
        if (localStorage.getItem(k)) continue;      /* 이 계정에 이미 자기 기록이 있으면 덮어쓰지 않는다 */
        localStorage.setItem(k, old);
        moved++;
      }
      return moved;
    } catch (e) { return 0; }
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }

  function toast(msg, kind) {
    var el = $("toast");
    if (!el) return;
    el.textContent = msg || "";
    el.className = "toast show" + (kind ? " " + kind : "");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.className = "toast"; }, 4600);
  }

  function paint() {
    var box = $("accountBody");
    var a0 = current();
    var label = $("menuAccountLabel");
    if (label) label.textContent = a0 ? ("내 계정 · " + (a0.nick || a0.username) + (a0.vip ? " (VIP)" : "")) : "내 계정 · 로그인";
    if (!box) return;
    var a = a0;
    if (!a) {
      box.innerHTML =
        '<p class="sheet-sub">아이디·비밀번호로 가입하거나 로그인하면, 이 기기에서 그 계정의 공간(채팅·자동화·커맨드센터·기억)이 열립니다.</p>' +
        '<div class="acc-acts">' +
        '<button class="btn btn-primary" type="button" id="accOpenGate">회원가입</button>' +
        '<button class="btn btn-soft" type="button" id="accOpenLogin">로그인</button>' +
        '</div>';
    } else {
      box.innerHTML =
        '<div class="acc-who"><b>' + esc(a.nick) + '</b> <span class="acc-dim">@' + esc(a.username) + '</span>' +
        (a.vip ? ' <span class="acc-vip">VIP 무제한</span>' : '') + '</div>' +
        '<div class="acc-line">내 공간 · 계정 ID <code>' + esc(String(a.id).slice(0, 8)) + '</code> · 채팅·자동화·커맨드센터 기록이 이 계정에만 저장됩니다.</div>' +
        (a.vip ? '' :
          '<div class="acc-vip-box"><b>지인 VIP 무제한 코드</b>' +
          '<div class="acc-vip-row"><input id="accVipCode" type="text" maxlength="32" autocomplete="off" spellcheck="false" placeholder="가입 후 받은 코드">' +
          '<button class="btn btn-primary btn-sm" type="button" id="accVipApply">적용</button></div>' +
          '<p class="acc-dim">코드는 로그인한 이 계정에만 적용됩니다. 다른 계정으로 로그인하면 VIP 는 따라가지 않습니다.</p></div>') +
        '<div class="acc-acts"><button class="btn btn-ghost btn-sm" type="button" id="accLogout">로그아웃</button></div>' +
        (legacyHas() ?
          '<div class="acc-vip-box"><b>이 기기의 기존 기록 가져오기</b>' +
          '<p class="acc-dim">계정을 만들기 전에 이 기기에만 쌓아 둔 채팅·실행 기록이 있습니다. 이 계정으로 옮길까요? (다른 계정에는 따라가지 않습니다)</p>' +
          '<div class="acc-acts"><button class="btn btn-soft btn-sm" type="button" id="accImportLegacy">이 계정으로 가져오기</button></div></div>' : '');
    }
    var imp = $("accImportLegacy");
    if (imp) imp.addEventListener("click", function () {
      var n = importLegacy();
      toast(n ? ("이 기기의 기존 기록 " + n + "종을 이 계정으로 가져왔습니다.") : "가져올 기록이 없습니다.", n ? "ok" : "warn");
      if (n) setTimeout(reloadForAccount, 900);
    });
    var g = $("accOpenGate"), l = $("accOpenLogin");
    if (g) g.addEventListener("click", function () { openGate("signup"); });
    if (l) l.addEventListener("click", function () { openGate("login"); });
    var lo = $("accLogout");
    if (lo) lo.addEventListener("click", function () {
      if (!global.confirm("로그아웃할까요? 이 기기에서 로그인만 해제되고, 계정의 기록은 서버에 그대로 남습니다.")) return;
      lo.disabled = true;
      logout();
    });
    var va = $("accVipApply");
    if (va) va.addEventListener("click", function () {
      var inp = $("accVipCode");
      var v = (inp && inp.value || "").trim();
      if (!v) { if (inp) inp.focus(); return; }
      va.disabled = true;
      applyVip(v).then(function (r) {
        va.disabled = false;
        if (r.ok) {
          if (inp) inp.value = "";
          toast("VIP 무제한이 이 계정에 적용되었습니다.", "ok");
        } else if (r.needLogin) {
          toast(r.error, "warn");
          openGate("login");
        } else toast(r.error, "warn");
      });
    });
  }

  function openGate(tab) {
    var gate = $("introGate");
    if (gate) {
      gate.hidden = false;
      setTimeout(function () { gate.classList.add("open"); }, 20);
    }
    if (global.CPT_ONBOARD && global.CPT_ONBOARD.setTab) global.CPT_ONBOARD.setTab(tab || "signup");
    try {
      var app = $("appRoot");
      if (app && gate) app.hidden = true;
    } catch (e) {}
  }

  /* 이 기기에 이미 로그인 정보가 있으면 VIP 상태를 서버와 맞춘다(다른 기기에서 코드를 넣었을 수 있다) */
  function syncOnBoot() {
    if (!loggedIn()) { paint(); return; }
    var a = current();
    if (a.vip && CR && CR.setVip) CR.setVip(true);
    me().then(function () { paint(); });
  }

  function init() {
    try { sessionStorage.removeItem("cpt.auth.relogin"); } catch (e) {}
    paint();
    syncOnBoot();
    document.addEventListener("cpt:lang", paint);
    document.addEventListener("cpt:auth", paint);
  }

  global.CPT_AUTH = {
    current: current, loggedIn: loggedIn, isVip: isVip,
    register: register, login: login, logout: logout, me: me, applyVip: applyVip,
    paint: paint, openGate: openGate, reloadForAccount: reloadForAccount,
    restore: restore, memoryOf: memoryOf,
    token: function () { var a = current(); return a ? a.token : ""; }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})(window);
