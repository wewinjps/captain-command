/* 캡틴 AI — 사용량 원장 (이 기기 localStorage 에만 저장 · 서버 계정 없음)
 *
 * 3탭 정책 (2026-12-17 #46188·#46224 최종)
 *   ① 일반 AI      = 평생 무료 (로그인 계정은 체험 만료·미결제와 무관, generalAiFree())
 *   ② 지능 에이전트 = 5일 무료 체험 후 유료 · 지인 코드 10047777 무제한
 *   ③ 커맨드센터   = 5일 무료 체험 후 유료 · 지인 코드 10047777 무제한 (무인 자동화)
 *
 * 정책 (2026-12-15 최종 확정)
 *   ① 신규 유저: 첫 실행부터 5일(120시간) 동안 무한 사용. 일일 한도 차감 없음.
 *      · 악용·서버 보호용 분당 안전 제한은 js/app.js 의 maxRunsPerMinute 하나만 남긴다.
 *      · 무료 5일은 1인 1회 — 기기 키(cpt.trial.claim.v1, 초기화로도 안 지워짐)와
 *        서버(donjul-api /api/captain/trial-claim, 이메일 SHA-256 해시만) 로 중복을 막는다.
 *   ② 6일째부터: 하루 10회(100%) 무료. 자정(기기 시각)에 100% 로 리셋.
 *      · 반 충전 팩 = 오늘 사용량 50%(5회) 복구 · 올 충전 팩 = 100%(10회) 복구
 *   ③ 정기 이용권(한 달 30일 / 1년 365일)은 기간 동안 무한 사용.
 *   ④ 어느 쪽이든 앱의 기능은 100% 동일하다. 달라지는 것은 사용량과 기간뿐.
 *
 * 저장 구조
 *   { v:2, noTrial, trial:{startedAt,expiresAt}, pass:{until,plan,days},
 *     today:{day,used}, bonus, paid, granted, spent, createdAt, log:[] }
 */
(function (global) {
  "use strict";
  var C = global.CPT_CONFIG || {};
  var K = (C.storage && C.storage.credits) || "cpt.credits.v1";
  var CT = C.credits || {};
  var TRIAL_HOURS = CT.trialHours || 120;
  var DAILY_RUNS = Math.max(1, Math.floor(CT.dailyRuns || 10));
  var HALF_RUNS = Math.max(1, Math.floor(CT.halfRuns || Math.round(DAILY_RUNS / 2)));
  var FULL_RUNS = Math.max(1, Math.floor(CT.fullRuns || DAILY_RUNS));
  /* 무료 체험 1회 수령 이력 — 이 키는 '데이터 초기화'(reset)로도 지워지지 않는다. */
  var K_CLAIM = "cpt.trial.claim.v1";

  function dayKey(ts) {
    var d = new Date(ts || Date.now());
    var p = function (n) { return ("0" + n).slice(-2); };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }

  function claimSeen() {
    try { return !!localStorage.getItem(K_CLAIM); } catch (e) { return false; }
  }
  /* 로그인 전(손님) 공간인가 — 손님에게는 무료 5일을 주지 않고, 기기 1회 이력도 소모하지 않는다.
   * (2026-12-17) 계정으로 가입한 첫 사람이 무료 5일을 제대로 받게 하기 위한 구분. */
  function guestSpace() {
    try { return !!(global.CPT_NS && global.CPT_NS.prefix && global.CPT_NS.prefix() === "cpt.g."); } catch (e) { return false; }
  }
  function markClaim() {
    try { if (!localStorage.getItem(K_CLAIM)) localStorage.setItem(K_CLAIM, String(Date.now())); } catch (e) {}
    return claimSeen();
  }

  function read() {
    var raw = null;
    try { raw = localStorage.getItem(K); } catch (e) {}
    if (!raw) return null;
    try {
      var d = JSON.parse(raw);
      if (!d || typeof d !== "object") return null;
      if (!Array.isArray(d.log)) d.log = [];
      var now = Date.now();
      if (!d.trial) d.trial = { startedAt: d.createdAt || now, expiresAt: (d.createdAt || now) + TRIAL_HOURS * 3600000 };
      if (typeof d.paid !== "boolean") d.paid = false;
      if (typeof d.noTrial !== "boolean") d.noTrial = false;
      if (typeof d.vip !== "boolean") d.vip = false;
      if (!d.pass || typeof d.pass !== "object") d.pass = { until: 0, plan: "", days: 0 };
      if (!d.today || typeof d.today !== "object") d.today = { day: dayKey(now), used: 0 };
      if (typeof d.today.used !== "number" || d.today.used < 0) d.today.used = 0;
      if (typeof d.runs !== "number" || d.runs < 0) d.runs = 0;
      /* 구버전(일일 게이지·티켓) 데이터 → 회차 잔액으로 합친다 */
      if (Array.isArray(d.tickets)) { d.tickets.forEach(function (v) { d.runs += Number(v) || 0; }); d.tickets = []; }
      if (typeof d.bonus === "number" && d.bonus > 0) { d.runs += d.bonus; d.bonus = 0; }
      if (d.today && typeof d.today.used === "number") d.today.used = 0;
      if (typeof d.granted !== "number") d.granted = 0;
      if (typeof d.spent !== "number") d.spent = 0;
      /* 구버전(크레딧 잔액 모델) 데이터 — 남은 크레딧을 회차로 옮긴다(1크레딧 = 1회). */
      if (d.v !== 2) {
        var legacy = Number(d.credits) || 0;
        if (legacy > 0) d.runs += legacy;
        d.v = 2;
        d.log.push({ at: now, kind: "note", amount: legacy, note: "migrated to run gauge" });
      }
      return d;
    } catch (e) { return null; }
  }

  function write(d) {
    if (d.log && d.log.length > 60) d.log = d.log.slice(-60);
    try { localStorage.setItem(K, JSON.stringify(d)); } catch (e) {}
    saveSig(d);
    return d;
  }

  function init() {
    var d = read();
    if (d) return d;
    var now = Date.now();
    var guest = guestSpace();
    var used = claimSeen();                 // 이 기기는 이미 무료 5일을 받았다
    d = {
      v: 2,
      noTrial: used || guest,
      trial: { startedAt: now, expiresAt: now + TRIAL_HOURS * 3600000 },
      pass: { until: 0, plan: "", days: 0 },
      today: { day: dayKey(now), used: 0 },
      runs: 0,
      paid: false,
      granted: 0,
      spent: 0,
      createdAt: now,
      log: [{ at: now, kind: "note", amount: 0, note: guest ? "guest space (no trial)" : (used ? "trial already used on this device" : "free 5 days started") }]
    };
    if (!used && !guest) markClaim();        // 이 기기의 1회 권리를 여기서 쓴다(계정 공간에서만)
    return write(d);
  }

  function get() {
    var d = read() || init();
    if (!guestSpace() && !d.noTrial && !claimSeen()) markClaim();   // 이미 무료 5일을 쓴 기기는 이력을 남긴다
    if (d.today && d.today.day !== dayKey()) { d.today = { day: dayKey(), used: 0 }; }
    return d;
  }

  function trialActive() {
    var d = get();
    return !d.noTrial && Date.now() < d.trial.expiresAt;
  }
  /* 친구 초대 보너스 일수 적용 — 서버가 확인해 준 일수만 넘어온다(앱이 임의로 만들지 않는다).
   * 같은 보너스는 한 번만 더한다(누적 일수 = 서버 값). 반환: 새로 더한 일수 */
  function addTrialDays(days) {
    var n = Math.max(0, Math.min(60, Math.floor(Number(days) || 0)));
    var d = read() || init();
    var have = Math.max(0, Math.floor(Number((d.trial && d.trial.bonusDays) || 0)));
    if (n <= have) return 0;
    var add = n - have;
    d.trial = d.trial || { startedAt: Date.now(), expiresAt: Date.now() };
    d.trial.bonusDays = n;
    d.trial.expiresAt = d.trial.startedAt + (TRIAL_HOURS + n * 24) * 3600000;
    if (d.trial.expiresAt < Date.now()) d.trial.expiresAt = Date.now() + add * 86400000;
    d.noTrial = false;
    write(d);
    saveSig(d);
    return add;
  }

  function trialBonusDays() {
    var d = get();
    return Math.max(0, Math.floor(Number((d.trial && d.trial.bonusDays) || 0)));
  }

  function trialMsLeft() { var d = get(); return d.noTrial ? 0 : Math.max(0, d.trial.expiresAt - Date.now()); }
  function trialDaysLeft() { return Math.ceil(trialMsLeft() / 86400000); }

  function passActive() { return Date.now() < (get().pass.until || 0); }
  function passDaysLeft() { return Math.max(0, Math.ceil(((get().pass.until || 0) - Date.now()) / 86400000)); }

  /* 이 기기에서 지금 '무한 사용'인가 (지인 VIP · 무료 5일 · 이용권 기간) */
  function unlimited() { return isVip() || trialActive() || passActive(); }

  /* 2026-12-17 (#46188·#46224): ① 일반 AI 는 로그인한 모든 계정에 '평생 무료'.
   * 체험 만료·결제 여부와 무관하게 계속 쓸 수 있다(크레딧·체험 게이트를 타지 않는다). */
  function loggedIn() {
    try { return !!(global.CPT_AUTH && global.CPT_AUTH.loggedIn && global.CPT_AUTH.loggedIn()); } catch (e) { return false; }
  }
  function generalAiFree() { return loggedIn() || isVip() || trialActive() || passActive(); }

  function isVip() { return !!get().vip; }
  function setVip(on) {
    var d = get();
    d.vip = !!on;
    if (on) d.paid = true;
    d.log.push({ at: Date.now(), kind: "note", amount: 0, note: on ? "vip pass on" : "vip pass off" });
    return write(d);
  }

  function usedToday() { return 0; }
  /* 남은 회차 — 충전 팩(반 5회 · 올 10회)으로만 채워진다. 매일 무료 지급은 없다. */
  function leftRuns() { return get().runs; }
  function tickets() { return []; }
  function ticketCount() { return 0; }
  function ticketRuns() { return 0; }
  function bonusRuns() { return get().runs; }
  function percentLeft() {
    if (unlimited()) return 100;
    return Math.max(0, Math.min(100, Math.round((leftRuns() / DAILY_RUNS) * 100)));
  }
  function balance() { return unlimited() ? Infinity : leftRuns(); }

  /* 실행 차감 — 무한 사용(무료 5일·이용권) 중에는 차감하지 않고 통계만 센다. */
  function spend(n) {
    n = Math.max(1, Math.floor(n || 1));
    var d = get();
    if (unlimited()) { d.spent += n; d.log.push({ at: Date.now(), kind: "run", amount: 0, note: "run (unlimited)" }); write(d); return true; }
    if (d.runs < n) return false;
    d.runs -= n;
    d.spent += n;
    d.log.push({ at: Date.now(), kind: "run", amount: -n, note: "run" });
    write(d);
    return true;
  }

  function useTicket() { return 0; }

  function refund(n) {
    n = Math.max(1, Math.floor(n || 1));
    var d = get();
    d.runs += n;
    d.spent = Math.max(0, d.spent - n);
    d.log.push({ at: Date.now(), kind: "refund", amount: n, note: "run failed" });
    return write(d);
  }

  /* 충전 팩 — 반(5회)·올(10회) 회차를 잔액에 더한다. 다 쓰면 잠긴다. */
  function addRuns(n, note) {
    n = Math.max(1, Math.floor(n || 1));
    var d = get();
    d.runs += n;
    d.granted += n;
    if (String(note || "").indexOf("free") !== 0) d.paid = true;
    d.log.push({ at: Date.now(), kind: "refill", amount: n, note: note || "refill" });
    return write(d);
  }

  /* 이용권 — 남은 기간 뒤에 이어 붙인다. */
  function startPass(days, plan, note) {
    var d = get();
    var n = Math.max(1, Math.floor(days || 30));
    var base = Math.max(Date.now(), d.pass.until || 0);
    d.pass = { until: base + n * 86400000, plan: plan || "pass", days: n };
    d.paid = true;
    d.log.push({ at: Date.now(), kind: "pass", amount: n, note: note || ("pass " + n + "d") });
    return write(d);
  }

  function markPaid() {
    var d = get();
    d.paid = true;
    return write(d);
  }

  /* 서버 확인 결과 이미 무료 5일을 받은 이메일이면 무한 체험 없이 시작한다. */
  function setNoTrial(reason) {
    var d = get();
    d.noTrial = true;
    d.log.push({ at: Date.now(), kind: "note", amount: 0, note: "trial blocked: " + (reason || "already claimed") });
    markClaim();
    return write(d);
  }

  /* 테스트·검증용 */
  function expireTrialForTest() {
    /* 체험 기간을 '과거로 통째로' 옮긴다(길이는 유지) — 무결성 검사에 걸리지 않는 정상 만료. */
    var d = get();
    var now = Date.now();
    d.trial = { startedAt: now - TRIAL_HOURS * 3600000 - 60000, expiresAt: now - 60000 };
    d.noTrial = false;
    return write(d);
  }
  function useTodayForTest(n) {
    var d = get();
    d.runs = Math.max(0, Math.floor(n || 0));
    return write(d);
  }

  /* ── 무결성(단순 변조 방어) ──────────────────────────────────────────
   * 정적 앱이므로 서명 키도 클라이언트에 있다. 결제·과금의 최종 방어는 결제 공급자와 서버 몫이다.
   */
  var SIG_KEY = "cpt.credits.sig";
  var SALT = "captain-ai|2026|v2";

  function sigOf(d) {
    var raw = [SALT, d.createdAt || 0, d.trial.startedAt, d.trial.expiresAt, d.pass.until || 0,
      d.today.day, d.runs, d.granted, d.spent].join("|");
    var h = 2166136261;
    for (var i = 0; i < raw.length; i++) {
      h ^= raw.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h.toString(36);
  }
  function saveSig(d) {
    try { localStorage.setItem(SIG_KEY, sigOf(d)); } catch (e) {}
  }

  function invariants(d) {
    var now = Date.now();
    var t = d.trial || {};
    if (!(t.startedAt > 0) || !(t.expiresAt > 0)) return false;
    if (t.expiresAt < t.startedAt) return false;
    /* 기간 연장 변조 검사 — 단, '친구 초대 보너스'는 서버가 준 일수(bonusDays)만큼 정당하게 늘어난다.
     * bonusDays 는 0~60일(초대 10명 ×2배 상한)까지만 인정한다. */
    var bonusD = Math.max(0, Math.floor(Number(t.bonusDays) || 0));
    if (bonusD > 60) return false;
    if (t.expiresAt - t.startedAt !== (TRIAL_HOURS + bonusD * 24) * 3600000) return false;
    if (t.startedAt > now + 5 * 60000) return false;                        // 미래 시작점
    if (typeof d.runs !== "number" || d.runs < 0 || d.runs > 5000000) return false;
    if ((d.pass.until || 0) > now + 400 * 86400000) return false;           // 1년 이상 미래 = 변조
    return true;
  }

  function integrityOk() {
    var d = read();
    if (!d) return true;
    if (!invariants(d)) return false;
    var saved = null;
    try { saved = localStorage.getItem(SIG_KEY); } catch (e) {}
    if (!saved) { saveSig(d); return true; }
    return saved === sigOf(d);
  }

  function quarantine(reason) {
    var d = read() || init();
    d.tamper = { at: Date.now(), reason: String(reason || "integrity") };
    d.paid = false;
    d.pass = { until: 0, plan: "", days: 0 };
    d.noTrial = true;
    d.runs = 0;                                     // 변조 발견 즉시 잠근다
    write(d);
    saveSig(d);
    return d;
  }

  function reset() {
    try { localStorage.removeItem(K); localStorage.removeItem(SIG_KEY); } catch (e) {}
    return init();
  }

  /* 구 코드 호환 — 남은 '크레딧'을 회차로 읽는다 */
  function legacyCredits() { return leftRuns(); }

  global.CPT_CREDITS = {
    get: get, balance: balance, spend: spend, refund: refund, reset: reset,
    addRuns: addRuns, startPass: startPass, markPaid: markPaid,
    trial: function () { return get().trial; }, trialActive: trialActive, trialMsLeft: trialMsLeft,
    trialDaysLeft: trialDaysLeft, passActive: passActive, passDaysLeft: passDaysLeft,
    unlimited: unlimited, usedToday: usedToday, leftRuns: leftRuns, bonusRuns: bonusRuns,
    percentLeft: percentLeft, dailyRuns: DAILY_RUNS, halfRuns: HALF_RUNS, fullRuns: FULL_RUNS,
    expireTrialForTest: expireTrialForTest, useTodayForTest: useTodayForTest,
    integrityOk: integrityOk, quarantine: quarantine, saveSig: saveSig,
    claimSeen: claimSeen, markClaim: markClaim, setNoTrial: setNoTrial,
    loggedIn: loggedIn, generalAiFree: generalAiFree,
    isVip: isVip, setVip: setVip,
    dailyLeft: function () { return leftRuns(); }, paidLeft: bonusRuns, dailyAmount: DAILY_RUNS,
    tickets: tickets, ticketCount: ticketCount, ticketRuns: ticketRuns, useTicket: useTicket,
    dayKey: dayKey, freeAmount: HALF_RUNS, trialHours: TRIAL_HOURS,
    addTrialDays: addTrialDays, trialBonusDays: trialBonusDays
  };
})(window);
