/* 캡틴 AI — 기기 저장소 계정별 분리 (2026-12-17 · 대표 지시 #46020·#46033·#46045)
 *
 *  같은 브라우저에서 아이디 A 로 쓰다가 로그아웃하고 아이디 B 로 들어와도
 *  채팅 기록 · 실행 기록(관제/지시/결과) · 24시간 업무 열쇠 · 자동화 설정 · 크레딧 · 기억 · 연동 토큰이
 *  1바이트도 섞이지 않도록, cpt.* 저장 키를 계정 네임스페이스로 자동으로 옮겨 준다.
 *
 *    로그인 전(손님)   cpt.g.<…>          — 아무 계정에도 속하지 않는 빈 공간
 *    로그인 계정       cpt.a.<account_id>.<…>
 *    대표님 관리자 모드(?adm=1)  기존 키 그대로 — 이 기기에 쌓아 온 대표님 작업·기록을 유지한다
 *
 *  기기 공통으로 남겨야 하는 키(언어·무료 체험 1회 이력·기기 ID·관리자 인증·VIP 코드 해시 등)는
 *  KEEP 목록에 넣어 그대로 둔다. 이 파일은 다른 스크립트보다 먼저 로드되어야 한다.
 */
(function (w) {
  "use strict";

  var AUTH_KEY = "cpt.auth.v1";           /* 로그인 상태(토큰·계정) — 항상 기기 공통 */
  var GUEST = "cpt.g.";
  var PREFIX = "cpt.a.";

  /* 기기 공통 키 — 계정과 무관하게 남아야 하는 것만 */
  var KEEP = [
    /^cpt\.auth\.v1$/, /^cpt\.lang$/, /^cpt\.lang\.manual$/, /^cpt\.mode$/, /^cpt\.install\./,
    /^cpt\.trial\.claim\.v1$/, /^cpt\.age\.v1$/, /^cpt\.device\.v1$/,
    /^cpt\.adm\./, /^cpt\.vip\.hash\.v1$/, /^cpt\.boot\./, /^cpt\.intro\.skip/,
    /^cpt\.ns\./, /^cpt\.acct\./
  ];

  var raw = {
    get: Storage.prototype.getItem,
    set: Storage.prototype.setItem,
    del: Storage.prototype.removeItem
  };

  function auth() {
    try { return JSON.parse(raw.get.call(w.localStorage, AUTH_KEY) || "null"); } catch (e) { return null; }
  }

  function adminMode() {
    try { return /[?&]adm=1(?:&|$)/.test(w.location.search || ""); } catch (e) { return false; }
  }

  function prefix() {
    var a = auth();
    if (a && a.id) return PREFIX + String(a.id).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) + ".";
    if (adminMode()) return "";                 /* 대표님 기기 — 기존 저장소 그대로 */
    return GUEST;
  }

  function scoped(key) {
    var k = String(key == null ? "" : key);
    if (k.indexOf("cpt.") !== 0) return k;      /* 다른 앱·브라우저 키는 건드리지 않는다 */
    for (var i = 0; i < KEEP.length; i++) if (KEEP[i].test(k)) return k;
    return prefix() + k;
  }

  Storage.prototype.getItem = function (k) {
    if (this !== w.localStorage) return raw.get.call(this, k);
    return raw.get.call(this, scoped(k));
  };
  Storage.prototype.setItem = function (k, v) {
    if (this !== w.localStorage) return raw.set.call(this, k, v);
    return raw.set.call(this, scoped(k), v);
  };
  Storage.prototype.removeItem = function (k) {
    if (this !== w.localStorage) return raw.del.call(this, k);
    return raw.del.call(this, scoped(k));
  };

  w.CPT_NS = {
    key: scoped,
    prefix: prefix,
    auth: auth,
    adminMode: adminMode,
    /* 계정 전환 직후처럼 저장 위치가 바뀌는 순간, 값을 그 자리에서 읽고 싶을 때 */
    rawGet: function (k) { return raw.get.call(w.localStorage, k); },
    rawSet: function (k, v) { return raw.set.call(w.localStorage, k, v); },
    rawDel: function (k) { return raw.del.call(w.localStorage, k); }
  };
})(window);
