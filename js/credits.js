/* 크레딧 원장 — 이 기기(localStorage)에만 저장한다. 서버 계정 없음.
 * 구조: { credits, granted, spent, paid, trial:{startedAt, expiresAt}, log:[...] }
 *
 * 무료 체험: 최초 시작 시각부터 5일(120시간) + 크레딧 5개.
 * 5일이 지나면(또는 체험 크레딧을 다 쓰면) 자동화 실행을 잠그고, 유료 전환 시 그대로 해제한다.
 */
(function (global) {
  "use strict";
  var C = global.CPT_CONFIG || {};
  var K = (C.storage && C.storage.credits) || "cpt.credits.v1";
  var FREE = (C.credits && C.credits.freeTrial) || 5;
  var TRIAL_HOURS = (C.credits && C.credits.trialHours) || 120;

  function read() {
    var raw = null;
    try { raw = localStorage.getItem(K); } catch (e) {}
    if (!raw) return null;
    try {
      var d = JSON.parse(raw);
      if (typeof d.credits !== "number") return null;
      if (!Array.isArray(d.log)) d.log = [];
      if (!d.trial) d.trial = { startedAt: d.createdAt || Date.now(), expiresAt: (d.createdAt || Date.now()) + TRIAL_HOURS * 3600000 };
      if (typeof d.paid !== "boolean") d.paid = false;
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
    d = {
      credits: FREE,
      granted: FREE,
      spent: 0,
      paid: false,
      trial: { startedAt: now, expiresAt: now + TRIAL_HOURS * 3600000 },
      createdAt: now,
      log: [{ at: now, kind: "grant", amount: FREE, note: "free trial" }]
    };
    return write(d);
  }

  function get() { return read() || init(); }
  function balance() { return get().credits; }

  function isPaidNote(note) {
    var n = String(note || "");
    return n.indexOf("free") !== 0 && (n.indexOf("pack") === 0 || n.indexOf("ledger") === 0 || n.indexOf("plan") === 0 || n.indexOf("license") === 0);
  }

  function add(n, note) {
    n = Math.max(0, Math.floor(n || 0));
    var d = get();
    if (!n) return d;
    d.credits += n;
    d.granted += n;
    if (isPaidNote(note)) d.paid = true;
    d.log.push({ at: Date.now(), kind: "grant", amount: n, note: note || "credit pack" });
    return write(d);
  }

  function spend(n) {
    n = Math.max(1, Math.floor(n || 1));
    var d = get();
    if (d.credits < n) return false;
    d.credits -= n;
    d.spent += n;
    d.log.push({ at: Date.now(), kind: "spend", amount: -n, note: "run" });
    write(d);
    return true;
  }

  function refund(n, note) {
    n = Math.max(1, Math.floor(n || 1));
    var d = get();
    d.credits += n;
    d.spent = Math.max(0, d.spent - n);
    d.log.push({ at: Date.now(), kind: "refund", amount: n, note: note || "run failed" });
    return write(d);
  }

  /* ── 무료 체험 ───────────────────────────────────────── */
  function trial() {
    var d = get();
    return d.trial;
  }

  function trialMsLeft() {
    return Math.max(0, trial().expiresAt - Date.now());
  }

  function trialActive() {
    return Date.now() < trial().expiresAt;
  }

  function trialDaysLeft() {
    return Math.ceil(trialMsLeft() / 86400000);
  }

  /* 잠금 = 체험 종료 && 유료 전환 이력 없음 */
  function locked() {
    if (!trialActive()) return !get().paid;
    return false;
  }

  function markPaid() {
    var d = get();
    d.paid = true;
    return write(d);
  }

  /* 테스트·검증용: 체험 만료를 인위적으로 만든다 (개발자 도구에서만 사용) */
  function expireTrialForTest() {
    var d = get();
    d.trial.expiresAt = Date.now() - 1000;
    return write(d);
  }

  /* ── 무결성(변조 방어) ──────────────────────────────────
   * 목적: 개발자도구로 체험 만료 시각이나 크레딧을 직접 고치는 '단순 변조'를 잡아낸다.
   * 한계: 정적 앱이므로 서명 키도 클라이언트에 있다. 결제·과금의 최종 방어는 서버(2단계)에서 해야 한다.
   */
  var SIG_KEY = "cpt.credits.sig";
  var SALT = "captain-ai|2026|v1";

  function sigOf(d) {
    var raw = [SALT, d.createdAt || 0, d.trial.startedAt, d.trial.expiresAt, d.granted, d.spent].join("|");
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
    if (t.expiresAt - t.startedAt !== TRIAL_HOURS * 3600000) return false;   // 기간 연장 변조
    if (t.startedAt > now + 5 * 60000) return false;                        // 미래 시작점
    if (typeof d.credits !== "number" || d.credits < 0) return false;
    if (d.granted < 0 || d.spent < 0) return false;
    if (d.credits > d.granted) return false;                                // 생성되지 않은 크레딧
    return true;
  }

  function integrityOk() {
    var d = read();
    if (!d) return true;
    if (!invariants(d)) return false;
    var saved = null;
    try { saved = localStorage.getItem(SIG_KEY); } catch (e) {}
    if (!saved) { saveSig(d); return true; }   // 구버전 데이터: 지금 서명을 남긴다
    return saved === sigOf(d);
  }

  /* 변조 발견 시: 체험을 즉시 종료시키고 유료 전환 전까지 잠근다. */
  function quarantine(reason) {
    var d = read() || init();
    d.tamper = { at: Date.now(), reason: String(reason || "integrity") };
    d.paid = false;
    d.trial.expiresAt = 0;
    write(d);
    saveSig(d);
    return d;
  }

  function reset() {
    try { localStorage.removeItem(K); localStorage.removeItem(SIG_KEY); } catch (e) {}
    return init();
  }

  global.CPT_CREDITS = {
    get: get, balance: balance, add: add, spend: spend, refund: refund, reset: reset,
    trial: trial, trialActive: trialActive, trialMsLeft: trialMsLeft, trialDaysLeft: trialDaysLeft,
    locked: locked, markPaid: markPaid, expireTrialForTest: expireTrialForTest,
    integrityOk: integrityOk, quarantine: quarantine, saveSig: saveSig,
    freeAmount: FREE, trialHours: TRIAL_HOURS
  };
})(window);
