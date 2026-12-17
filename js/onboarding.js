/* 캡틴 AI — 앱 진입 동선
 *   ① 로고 부팅 화면(약 5초, 7개 언어) → ② 신규 유저 소개 + 10초 간단 가입 → ③ 메인 채팅(js/studio.js)
 *
 * 지키는 선
 *  · 부팅은 탭 세션당 1회. 새로고침으로 매번 기다리게 하지 않는다. ?noboot=1 로 건너뛴다.
 *  · ?adm=1 (대표님)은 부팅을 빠르게 통과하고 소개·가입 화면을 띄우지 않는다.
 *  · 이름·이메일은 이 기기(localStorage)에만 저장한다. 서버로 보내는 것은 기존과 같이
 *    언어·타임존·익명 기기 ID, 그리고 '고른 경우에만' 연령대뿐이다(js/captain-live.js 와 같은 규칙).
 *  · 이미 가입·무료 시작·유료 키 등록을 마친 사람에게는 다시 띄우지 않는다.
 *  · 무료 5일은 1인 1회다. 기기 이력(cpt.trial.claim.v1, 초기화로 지워지지 않음)과
 *    서버(donjul-api /api/captain/trial-claim, 이메일 SHA-256 해시만) 둘 다 확인해
 *    재가입으로 무료 체험이 두 번 열리지 않게 한다.
 */
(function (global) {
  "use strict";

  var C = global.CPT_CONFIG || {};
  var I = global.CPT_I18N;
  var CR = global.CPT_CREDITS;
  var t = function (k, v) { return I && I.t ? I.t(k, v) : k; };
  var $ = function (id) { return document.getElementById(id); };

  var K_USER = (C.storage && C.storage.user) || "cpt.user.v1";
  var K_AGE = "cpt.age.v1";                       // js/captain-live.js 와 같은 키
  var S_BOOT = "cpt.boot.done.v1";
  var S_GATE = "cpt.intro.skip.v1";
  var A = C.app || {};

  var info = { startedAt: 0, endedAt: 0, ms: 0, skipped: false };

  function param(name) {
    try { return new URLSearchParams(global.location.search).get(name); } catch (e) { return null; }
  }

  function adminRequested() {
    return !!(global.CPT_ADMIN && global.CPT_ADMIN.requested && global.CPT_ADMIN.requested());
  }
  function adminOn() { return !!(global.CPT_ADMIN && global.CPT_ADMIN.active && global.CPT_ADMIN.active()); }

  function readUser() {
    try { return JSON.parse(localStorage.getItem(K_USER) || "null"); } catch (e) { return null; }
  }
  function saveUser(u) {
    try { localStorage.setItem(K_USER, JSON.stringify(u)); } catch (e) {}
  }
  function paid() {
    try { return !!CR.get().paid; } catch (e) { return false; }
  }
  function registered() {
    if (global.CPT_AUTH && global.CPT_AUTH.loggedIn && global.CPT_AUTH.loggedIn()) return true;
    var u = readUser();
    return !!(u && u.nick);
  }

  function sess(key) {
    try { return sessionStorage.getItem(key); } catch (e) { return null; }
  }
  function setSess(key, v) {
    try { sessionStorage.setItem(key, v); } catch (e) {}
  }

  function reducedMotion() {
    try { return global.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
  }

  /* 오프닝은 화면에 약 5초를 그대로 보여 준다(2026-12-16 상향).
   *  · 대문 글을 읽고 들어오게 하는 것이 목적이라, 파일 로딩 시간으로 깎지 않는다.
   *  · 같은 탭 세션의 두 번째 접속은 건너뛴다(?noboot=1 과 ?adm=1 도 즉시 통과). */
  function bootDuration() {
    if (param("noboot") === "1") return 0;
    if (sess(S_BOOT) === "1") return 0;                       // 같은 탭 세션에서 두 번째 접속
    if (adminRequested()) return Number(A.bootAdminMs || 600);
    if (reducedMotion()) return Number(A.bootReducedMs || 900);
    var want = Number(A.bootMs || 5000);
    /* 대문 글(브랜드·한 줄 소개·안내 칩)을 읽고 들어오도록 화면에 5초를 그대로 보여 준다.
     *  파일 로딩이 늦어도 오프닝을 깎지 않는다(최소 4000ms). */
    return Math.max(4000, want);
  }

  /* ── ① 부팅 화면 ───────────────────────────────────────── */
  function boot() {
    var el = $("boot");
    var dur = bootDuration();
    info.startedAt = Date.now();
    if (!el || dur <= 0) {
      if (el) el.hidden = true;
      finishBoot(0, true);
      return;
    }
    document.documentElement.setAttribute("data-booting", "1");
    el.hidden = false;
    var bar = $("bootBar");
    if (bar) {
      bar.style.transition = "width " + Math.max(0, dur - 260) + "ms cubic-bezier(.22,.9,.24,1)";
      setTimeout(function () { bar.style.width = "100%"; }, 60);
    }
    var skip = $("bootSkip");
    if (skip) {
      skip.addEventListener("click", function () { finishBoot(Date.now() - info.startedAt, true); });
    }
    setTimeout(function () {
      var note = $("bootNote");
      if (note) note.textContent = t("bootReady");
      setTimeout(function () { finishBoot(Date.now() - info.startedAt, false); }, 160);
    }, dur);
  }

  function finishBoot(ms, skipped) {
    if (info.endedAt) return;
    info.endedAt = Date.now();
    info.ms = ms || (info.endedAt - info.startedAt);
    info.skipped = !!skipped;
    setSess(S_BOOT, "1");
    document.documentElement.removeAttribute("data-booting");
    var el = $("boot");
    if (el && !el.hidden) {
      el.classList.add("done");
      setTimeout(function () { el.hidden = true; }, 460);
    }
    try { global.dispatchEvent(new CustomEvent("cpt:booted", { detail: { ms: info.ms, skipped: info.skipped } })); } catch (e) {}
    setTimeout(maybeShowGate, skipped ? 40 : 220);
  }

  /* ── ② 신규 유저 소개 · 간단 가입 ───────────────────────── */
  function shouldShowGate() {
    if (adminRequested() || adminOn()) return false;
    if (param("nogate") === "1") return false;          // 검사·둘러보기용
    if (registered() || paid()) return false;
    if (sess(S_GATE) === "1") return false;
    return true;
  }

  function buildAgeOptions() {
    var sel = $("gateAge");
    if (!sel) return;
    var bands = A.introAgeBands || ["10s", "20s", "30s", "40s", "50s", "60s+"];
    var cur = sel.value;
    sel.innerHTML = '<option value="" data-i18n="gateAgeNone">' + (I.dict[I.lang] && I.dict[I.lang].gateAgeNone || "") + "</option>" +
      bands.map(function (b) {
        return '<option value="' + b + '">' + b.replace("s+", "+").replace("s", "s") + "</option>";
      }).join("");
    sel.value = cur || "";
  }

  /* 이 기기에서 무료 체험을 이미 받았으면 게이트의 무료 버튼을 그 사실에 맞게 바꾼다 */
  function paintGateClaim() {
    var d = CR && CR.get ? CR.get() : null;
    /* 반값 이벤트가 꺼져 있으면 '50% 반값' 대신 '이용권 보기'로 바꾼다 */
    var dealOn = !!(global.CPT_APP && global.CPT_APP.dealOn && global.CPT_APP.dealOn());
    var pay = $("gatePay");
    if (pay) {
      var pl = pay.querySelector("span");
      if (pl) pl.textContent = dealOn ? t("gatePay") : t("gatePayPlain");
      pay.classList.toggle("plain", !dealOn);
    }
    var pnote = $("gatePayNote");
    if (pnote) pnote.hidden = !dealOn;
    var used = !!(d && d.noTrial);
    /* 로그인 전(손님) 공간은 일부로 '무료 5일 이미 사용'으로 보이면 안 된다 — 가입하면 그 계정에 5일이 열린다. */
    try { if (global.CPT_NS && global.CPT_NS.prefix && global.CPT_NS.prefix() === "cpt.g.") used = false; } catch (e) {}
    var free = $("gateFree");
    if (free) {
      var label = free.querySelector("span");
      var note = free.querySelector("small");
      if (label) label.textContent = used ? "🚫 " + t("gateUsedFree") : t("gateFree");
      if (note) note.textContent = used ? t("gateUsedFreeNote") : t("gateFreeNote");
      free.classList.toggle("used", used);
      free.setAttribute("aria-disabled", used ? "true" : "false");
    }
    return used;
  }

  function maybeShowGate() {
    if (!shouldShowGate()) { showApp(); return; }
    var gate = $("introGate");
    if (!gate) { showApp(); return; }
    hideApp();
    buildAgeOptions();
    if (I && I.apply) I.apply();
    paintGateClaim();            // i18n 적용 뒤에 라벨을 확정한다
    gate.hidden = false;
    setTimeout(function () { gate.classList.add("open"); }, 30);
    var name = $("gateName");
    if (name) setTimeout(function () { try { name.focus(); } catch (e) {} }, 400);
  }

  function closeGate() {
    var gate = $("introGate");
    if (gate) {
      gate.classList.remove("open");
      setTimeout(function () { gate.hidden = true; }, 260);
    }
    showApp();
  }

  /* 접속 후 화면(세 창)은 가입·소개가 끝날 때까지 감춰 둔다 — 첫 화면은 채팅 하나뿐 */
  function showApp() {
    var root = $("appRoot");
    if (root) root.hidden = false;
  }
  function hideApp() {
    var root = $("appRoot");
    if (root) root.hidden = true;
  }

  function gateError(msg) {
    var el = $("gateErr");
    if (!el) return;
    el.hidden = !msg;
    el.textContent = msg || "";
  }

  var USER_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{3,19}$/;
  var state = { gateTab: "signup", busy: false };

  function setTab(tab) {
    state.gateTab = tab === "login" ? "login" : "signup";
    var s = $("gateFieldsSignup"), l = $("gateFieldsLogin");
    if (s) s.hidden = state.gateTab !== "signup";
    if (l) l.hidden = state.gateTab !== "login";
    var ts = $("gateTabSignup"), tl = $("gateTabLogin");
    if (ts) { ts.classList.toggle("on", state.gateTab === "signup"); ts.setAttribute("aria-selected", state.gateTab === "signup" ? "true" : "false"); }
    if (tl) { tl.classList.toggle("on", state.gateTab === "login"); tl.setAttribute("aria-selected", state.gateTab === "login" ? "true" : "false"); }
    var head = $("gateSignupHead");
    if (head) head.innerHTML = state.gateTab === "login" ? '<span>' + t("accLogin") + "</span>" : '<span>' + t("accSignupHead") + "</span>";
    var go = $("gateGo");
    if (go) go.innerHTML = '<span>' + (state.gateTab === "login" ? t("accGoLogin") : t("accGoSignup")) + "</span>";
    gateError("");
  }

  /* 아이디·비밀번호로 가입/로그인한다 — 계정이 생기면 그 계정의 공간이 이 기기에 열린다.
   * 지인 VIP 무제한 코드는 여기서 받지 않는다(로그인 뒤 ⋯ → 👤 내 계정 에서 넣는다). */
  function submitGate(e) {
    if (e) e.preventDefault();
    if (state.busy) return;
    var A = global.CPT_AUTH;
    if (!A) { gateError("계정 기능을 불러오지 못했습니다. 새로고침해 주세요."); return; }
    gateError("");
    var go = $("gateGo");
    var free = $("gateFree");
    function busy(on) {
      state.busy = on;
      if (go) go.disabled = on;
      if (free) { free.disabled = on; free.classList.toggle("busy", on); }
    }

    if (state.gateTab === "login") {
      var u = String(($("gateUserL") && $("gateUserL").value) || "").trim();
      var p = String(($("gatePwL") && $("gatePwL").value) || "");
      if (!u || !p) { gateError(t("accNeedId") + " " + t("accNeedPw")); return; }
      busy(true);
      A.login({ username: u, password: p }).then(function (r) {
        busy(false);
        if (!r.ok) {
          /* 무료 서버 디스크가 초기화되어 계정이 사라졌는데 이 기기에 증표가 있으면 — 그 계정으로 되살린다. */
          if (A.memoryOf && A.memoryOf(u)) { offerRestore(u, p); return; }
          gateError(r.error || "로그인하지 못했습니다.");
          return;
        }
        finishSignup(r.account);
      });
      return;
    }

    var nick = String(($("gateName") && $("gateName").value) || "").trim();
    var username = String(($("gateUser") && $("gateUser").value) || "").trim();
    var pw = String(($("gatePw") && $("gatePw").value) || "");
    var pw2 = String(($("gatePw2") && $("gatePw2").value) || "");
    if (nick.length < 2) { gateError(t("gateNameErr")); var n1 = $("gateName"); if (n1) n1.focus(); return; }
    if (!USER_RE.test(username)) {
      gateError(t("accIdRule"));
      var u1 = $("gateUser"); if (u1) u1.focus();
      return;
    }
    if (pw.length < 8) { gateError(t("accPwRule")); var p1 = $("gatePw"); if (p1) p1.focus(); return; }
    if (pw2 && pw !== pw2) { gateError(t("accPwDiff")); var p2 = $("gatePw2"); if (p2) p2.focus(); return; }
    var band = String(($("gateAge") && $("gateAge").value) || "").trim();
    if (band) { try { localStorage.setItem(K_AGE, band); } catch (err) {} }

    busy(true);
    /* #46224 — 상용화 총괄 컨트롤박스 통계용 선택 항목(연령대·국가·언어). 익명 집계에만 쓴다. */
    A.register({ username: username, password: pw, nick: nick, age_band: band,
                 locale: (global.navigator && global.navigator.language) || "", country: guessCountry() }).then(function (r) {
      busy(false);
      if (!r.ok) { gateError(r.error || "가입하지 못했습니다."); return; }
      finishSignup(r.account);
    });
  }

  /* 브라우저 언어/시간대에서 국가 코드를 추정한다(선택 항목 — 정확하지 않으면 빈 값). */
  function guessCountry() {
    try {
      var lang = (global.navigator && global.navigator.language) || "";
      var m = /[-_]([A-Za-z]{2})$/.exec(lang);
      if (m) return m[1].toUpperCase();
      var tz = "";
      try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e2) {}
      var map = { "Asia/Seoul": "KR", "Asia/Tokyo": "JP", "Asia/Shanghai": "CN", "Asia/Taipei": "TW",
                  "Asia/Hong_Kong": "HK", "Asia/Singapore": "SG", "America/New_York": "US",
                  "America/Los_Angeles": "US", "America/Chicago": "US", "Europe/London": "GB",
                  "Europe/Berlin": "DE", "Europe/Paris": "FR", "Europe/Madrid": "ES" };
      return map[tz] || "";
    } catch (e) { return ""; }
  }

  /* 서버가 계정을 잃었을 때(무료 디스크 초기화) 이 기기의 증표로 같은 계정을 되살린다. */
  function offerRestore(username, password) {
    var ok = false;
    try {
      ok = global.confirm("서버에 이 아이디의 계정 기록이 없습니다(무료 서버가 초기화되었습니다).\n" +
        "이 기기에 남아 있는 계정 기록으로 같은 계정을 되살릴까요?\n" +
        "비밀번호는 방금 입력한 값으로 다시 저장됩니다. (기기의 채팅·실행 기록은 그대로 이어집니다)");
    } catch (e) { ok = false; }
    if (!ok) { gateError("아이디 또는 비밀번호가 맞지 않습니다. 새로 가입하거나 다시 시도해 주세요."); return; }
    var A = global.CPT_AUTH;
    A.restore({ username: username, password: password }).then(function (r) {
      if (!r.ok) { gateError(r.error || "계정을 되살리지 못했습니다."); return; }
      finishSignup(r.account);
    });
  }

  function finishSignup(acc) {
    var nick = (acc && (acc.nick || acc.username)) || "";
    saveUser({ nick: nick, username: acc && acc.username, at: Date.now() });
    setSess(S_GATE, "1");
    try { toast(t("trialClaimNew", { n: nick }) || "가입되었습니다.", "ok"); } catch (e) {}
    try { global.dispatchEvent(new CustomEvent("cpt:signup", { detail: { nick: nick, account: acc && acc.id } })); } catch (err) {}
    /* 저장 키 위치가 계정 공간으로 바뀐다 — 새로 그려서 그 계정만의 빈 공간을 연다 */
    if (global.CPT_AUTH && global.CPT_AUTH.reloadForAccount) global.CPT_AUTH.reloadForAccount();
  }

  /* 이메일 원문은 보내지 않는다 — SHA-256 해시만 서버에 물어본다(원문 미저장). */
  function sha256hex(text) {
    var t0 = String(text || "").trim().toLowerCase();
    if (global.crypto && global.crypto.subtle && global.TextEncoder) {
      return global.crypto.subtle.digest("SHA-256", new global.TextEncoder().encode(t0)).then(function (buf) {
        return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
      }).catch(function () { return ""; });
    }
    return Promise.resolve("");
  }

  function claimTrial(email) {
    var base = (C.live && C.live.base) || "";
    var url = base ? base + "/api/captain/trial-claim" : "";
    if (!url) return Promise.resolve("granted");
    return sha256hex(email).then(function (hash) {
      if (!hash) return "offline";
      var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 7000) : null;
      return fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        signal: ctrl ? ctrl.signal : undefined,
        body: JSON.stringify({ email_hash: hash })
      }).then(function (r) { return r.json(); })
        .then(function (j) {
          if (j && j.ok && j.claim === "already") return "already";
          if (j && j.ok) { if (CR.markClaim) CR.markClaim(); return "granted"; }
          return "offline";
        })
        .catch(function () { return "offline"; })
        .finally(function () { if (timer) clearTimeout(timer); });
    });
  }

  /* ── 친구 초대(추천) — 서버 원장과 실제로 주고받는다 ────────────────
   *  · 친구가 내 코드로 가입 → 서버가 초대자에게 +3일 (10명째 ×2배 보너스 = 합계 60일)
   *  · 내 코드의 적립 일수를 받아 '무료 체험 만료일'에 실제로 더한다(credits.addTrialDays).
   *  · 코드는 이메일 해시에서 결정적으로 만들어 저장 전에도 같은 값이 나온다(원문 미전송).
   */
  var K_REF = "cpt.ref.v1";

  function refState() {
    try { return JSON.parse(localStorage.getItem(K_REF) || "{}") || {}; } catch (e) { return {}; }
  }
  function saveRef(v) {
    try { localStorage.setItem(K_REF, JSON.stringify(v || {})); } catch (e) {}
  }
  function liveBase() { return (C.live && C.live.base) || ""; }

  function postJson(url, body) {
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 8000) : null;
    return fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
      signal: ctrl ? ctrl.signal : undefined, body: JSON.stringify(body || {})
    }).then(function (r) { return r.json(); })
      .finally(function () { if (timer) clearTimeout(timer); });
  }

  function prepRef(emailHash) {
    var base = liveBase();
    if (!base || !emailHash) return Promise.resolve(null);
    return postJson(base + "/api/captain/ref/new", { email_hash: emailHash }).then(function (j) {
      if (!j || !j.ok) return null;
      var st = refState();
      st.code = j.code;
      st.count = j.count || 0;
      st.days = j.days || 0;
      st.bonus = !!j.bonus;
      st.link = j.link || "";
      st.hash = emailHash;
      saveRef(st);
      applyRefDays(st);
      paintRefCard(st);
      return st;
    }).catch(function () { return null; });
  }

  /* 서버가 준 적립 일수를 체험 만료일에 실제로 더한다(같은 값은 한 번만) */
  function applyRefDays(st) {
    if (!st || !CR || !CR.addTrialDays) return 0;
    var added = CR.addTrialDays(st.days || 0);
    if (added > 0) toast(t("refDaysAdded", { n: added }), "ok");
    return added;
  }

  function claimRef(code, emailHash) {
    var base = liveBase();
    if (!base) return Promise.resolve(null);
    return postJson(base + "/api/captain/ref/claim", { code: code, email_hash: emailHash }).then(function (j) {
      if (j && j.ok) toast(t("refCredited", { code: j.code, n: j.days || 0 }), "ok");
      else if (j && j.error === "not_found") toast(t("refNotFound"), "warn");
      else if (j && j.error === "self") toast(t("refSelf"), "warn");
      return j;
    }).catch(function () { return null; });
  }

  function paintRefCard(st) {
    var card = $("refCard");
    if (!card) return;
    var s2 = st || refState();
    if (!s2.code) { card.hidden = true; return; }
    card.hidden = false;
    var codeEl = $("refCode");
    if (codeEl) codeEl.textContent = s2.code;
    var stateEl = $("refState");
    if (stateEl) {
      stateEl.textContent = (t("refProgress", { n: s2.count || 0, d: s2.days || 0 }) +
        (s2.bonus ? " · " + t("refBonusOn") : ""));
    }
  }

  function copyRef(kind) {
    var s2 = refState();
    if (!s2.code) return;
    var url = s2.link || ("https://wewinjps.github.io/captain-command/?ref=" + s2.code);
    var text = kind === "link" ? url : s2.code;
    var done = function () { toast(kind === "link" ? t("refLinkCopied") : t("refCodeCopied"), "ok"); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { prompt(t("refCopyManual"), text); });
    } else {
      try {
        var ta = document.createElement("textarea");
        ta.value = text; ta.style.position = "fixed"; ta.style.top = "-1000px";
        document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); done();
      } catch (e) { prompt(t("refCopyManual"), text); }
    }
  }

  function bindRef() {
    var a = $("refCopyLink"), b = $("refCopyCode");
    if (a) a.addEventListener("click", function () { copyRef("link"); });
    if (b) b.addEventListener("click", function () { copyRef("code"); });
    var apply = $("vipApply");
    if (apply) apply.addEventListener("click", function () {
      var code = ($("vipCode") && $("vipCode").value || "").trim().toUpperCase();
      if (!code) return;
      var base = liveBase();
      if (!base) return;
      fetch(base + "/api/captain/ref/status?code=" + encodeURIComponent(code), { cache: "no-store" })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (j && j.ok) toast(t("refValid", { c: j.code, n: j.count || 0 }), "ok");
          else toast(t("refNotFound"), "warn");
        }).catch(function () {});
    });
  }

  /* 주소에 ?ref=CODE 가 있으면 추천칸에 미리 채운다 */
  function takeRefFromUrl() {
    try {
      var m = String(location.search || "").match(/[?&]ref=([A-Za-z0-9]{4,12})/);
      if (!m) return;
      var el = $("vipCode");
      if (el && !el.value) { el.value = m[1].toUpperCase(); el.classList.add("prefilled"); }
      var row = $("gateRefRow");
      if (row) row.classList.add("has");
    } catch (e) {}
  }

  /* 돌아온 사용자: 저장된 해시로 내 코드 적립 상태를 새로 받아 만료일에 반영 */
  function refreshRef() {
    var st = refState();
    if (!st.hash) return Promise.resolve(null);
    var base = liveBase();
    if (!base) return Promise.resolve(null);
    return fetch(base + "/api/captain/ref/status?code=" + encodeURIComponent(st.code || ""), { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) return null;
        st.count = j.count || 0; st.days = j.days || 0; st.bonus = !!j.bonus;
        saveRef(st); applyRefDays(st); paintRefCard(st);
        return st;
      }).catch(function () { return null; });
  }

  function goPricing() {
    setSess(S_GATE, "1");
    if (global.CPT_SCREENS) global.CPT_SCREENS.openSheet("pricingSheet");
    var banner = $("dealBanner");
    if (banner) { banner.classList.add("flash"); setTimeout(function () { banner.classList.remove("flash"); }, 2600); }
  }

  function toast(msg, kind) {
    var el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.className = "toast show" + (kind ? " " + kind : "");
    setTimeout(function () { el.className = "toast"; }, 4600);
  }

  /* 빈칸이면 그 칸으로 안내하고, 채워져 있으면 곧바로 가입·로그인한다 — 버튼은 노란 것 하나뿐 */
  function gateTryStart() {
    var form = $("gateForm");
    if (form) form.classList.add("hi");
    var hint = $("gateGoHint");
    if (hint) hint.hidden = false;
    if (state.gateTab === "login") {
      var ul = $("gateUserL");
      if (!ul || !String(ul.value || "").trim()) { gateError(t("accNeedId")); if (ul) ul.focus(); return; }
      submitGate();
      return;
    }
    var nick = ($("gateName") && $("gateName").value || "").trim();
    if (nick.length < 2) {
      gateError(t("gateNameErr"));
      var n1 = $("gateName"); if (n1) n1.focus();
      return;
    }
    var us = $("gateUser");
    if (!us || !USER_RE.test(String(us.value || "").trim())) {
      gateError(t("accIdRule"));
      if (us) us.focus();
      return;
    }
    var pw = $("gatePw");
    if (!pw || String(pw.value || "").length < 8) {
      gateError(t("accPwRule"));
      if (pw) pw.focus();
      return;
    }
    submitGate();
  }

  function bindGate() {
    var free = $("gateFree");
    if (free) free.addEventListener("click", gateTryStart);

    var pay = $("gatePay");
    if (pay) pay.addEventListener("click", function () { closeGate(); goPricing(); });

    var form = $("gateForm");
    if (form) form.addEventListener("submit", submitGate);

    /* 회원가입 ↔ 로그인 탭 */
    Array.prototype.forEach.call(document.querySelectorAll("[data-gatetab]"), function (b) {
      b.addEventListener("click", function () { setTab(b.getAttribute("data-gatetab")); });
    });

    var skip = $("gateSkip");
    if (skip) skip.addEventListener("click", function () {
      setSess(S_GATE, "1");
      closeGate();
    });
  }

  /* 관리자 모드가 켜지면 소개 화면은 즉시 닫는다 */
  function bindAdmin() {
    global.addEventListener("cpt:admin", function () {
      if (adminOn()) {
        var gate = $("introGate");
        if (gate && !gate.hidden) closeGate();
      }
    });
  }

  function init() {
    bindGate();
    bindRef();
    takeRefFromUrl();
    bindAdmin();
    document.addEventListener("cpt:lang", function () { buildAgeOptions(); });
    boot();
  }

  global.addEventListener("cpt:deal", function () { paintGateClaim(); });

  /* 로그인한 사용자가 앱을 열 때마다 초대 적립을 확인한다(받은 3일이 실제로 늘어난다) */
  global.addEventListener("cpt:signup", function () { setTimeout(function () { refreshRef(); }, 1200); });
  setTimeout(function () {
    try { if (registered() && !($("introGate") && !$("introGate").hidden)) refreshRef(); } catch (e) {}
  }, 2500);

  global.CPT_BOOT = {
    info: function () {
      return { startedAt: info.startedAt, endedAt: info.endedAt, ms: info.ms, skipped: info.skipped };
    },
    user: readUser,
    registered: registered,
    ref: function () { return refState(); },
    setTab: setTab,
    gateOpen: function () {
      var g = $("introGate");
      return !!(g && !g.hidden);
    }
  };
  global.CPT_ONBOARD = global.CPT_BOOT;

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})(window);
