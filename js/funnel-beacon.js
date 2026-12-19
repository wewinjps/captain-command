/* 캡틴 AI — 유입 추적 비콘 (2026-12-20 · Aurora Step 1 · UTM attribution)
 *
 *  이 파일이 하는 일
 *   ① 페이지 진입 시 URL query 의 7개 파라미터만 sessionStorage 에 보관한다 —
 *      utm_source · utm_medium · utm_campaign · utm_content · service · job_id · factory_id
 *      (개인정보 없음 — 이메일·전화번호·주민번호 모양의 값은 통째로 버린다)
 *   ② 같은 세션에서 visit · landing_view 비콘을 페이지당 1회만 보낸다
 *      → POST https://donjul-api.onrender.com/api/funnel/event
 *      (실패해도 페이지 동작에는 어떤 영향도 없다 — 조용히 무시)
 *   ③ 회원가입 요청(js/auth.js register)이 보관된 attribution 을 body 에 함께 보낸다.
 *
 *  사용: <script src="js/funnel-beacon.js?v=20261220a" data-service="captain-ai" data-landing="1"></script>
 *  · data-service : 이 페이지의 서비스(기본 captain-ai)
 *  · data-landing="1" : 랜딩 페이지 → landing_view 비콘도 1회 보낸다
 */
(function (global) {
  "use strict";
  var API = "https://donjul-api.onrender.com/api/funnel/event";
  var ATTR_KEY = "cpt.attr.v1";
  var BEACON_KEY = "cpt.beacon.v1";
  var FIELDS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "service", "job_id", "factory_id"];
  var LIMIT = { utm_source: 48, utm_medium: 48, utm_campaign: 48, utm_content: 64,
                service: 24, job_id: 64, factory_id: 8 };
  var SAFE = /[^A-Za-z0-9_.:-]+/g;
  var PII = /@|01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}|\d{6}[-–]\d{7}/;

  function clean(k, v) {
    var s = String(v == null ? "" : v).trim();
    if (!s || PII.test(s)) return "";
    return s.replace(SAFE, "").slice(0, LIMIT[k] || 48);
  }

  function ss() { try { return global.sessionStorage; } catch (e) { return null; } }
  function readJson(key) {
    var s = ss(); if (!s) return {};
    try { var o = JSON.parse(s.getItem(key) || "{}"); return (o && typeof o === "object") ? o : {}; } catch (e) { return {}; }
  }
  function writeJson(key, obj) { var s = ss(); if (!s) return; try { s.setItem(key, JSON.stringify(obj)); } catch (e) {} }

  function queryParams() {
    var out = {};
    var qs = String((global.location && global.location.search) || "").replace(/^\?/, "");
    if (!qs) return out;
    var parts = qs.split("&");
    for (var i = 0; i < parts.length; i++) {
      var kv = parts[i].split("=");
      var k = "";
      var v = "";
      try { k = decodeURIComponent(kv[0] || ""); v = decodeURIComponent((kv[1] || "").replace(/\+/g, " ")); }
      catch (e) { k = kv[0] || ""; v = kv[1] || ""; }
      if (FIELDS.indexOf(k) >= 0 && v) out[k] = v;
    }
    return out;
  }

  function capture() {
    var q = queryParams(), cur = readJson(ATTR_KEY), hit = false;
    for (var i = 0; i < FIELDS.length; i++) {
      var k = FIELDS[i];
      if (q[k]) {
        var c = clean(k, q[k]);
        if (c) { cur[k] = c; hit = true; }
      }
    }
    if (hit) writeJson(ATTR_KEY, cur);
    return cur;
  }

  function cfg() {
    var c = { service: "captain-ai", landing: false };
    try {
      var s = global.document && global.document.currentScript;
      if (s && s.getAttribute) {
        c.service = clean("service", s.getAttribute("data-service") || "captain-ai") || "captain-ai";
        c.landing = s.getAttribute("data-landing") === "1";
      }
    } catch (e) {}
    return c;
  }

  function beacon(event, attr) {
    var payload = { t: event };
    var svc = attr.service || cfg.service || "captain-ai";
    payload.service = svc;
    for (var i = 0; i < FIELDS.length; i++) {
      var k = FIELDS[i];
      if (k !== "service" && attr[k]) payload[k] = attr[k];
    }
    try {
      var p = global.fetch(API, {
        method: "POST", mode: "cors", cache: "no-store", keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (p && typeof p.catch === "function") p.catch(function () {});
    } catch (e) { /* 실패해도 페이지 동작 무영향 */ }
  }

  /* 페이지 진입 — 세션당 1회 visit (+ 랜딩이면 landing_view 1회) */
  function fireOnce() {
    var attr = capture();
    var sent = readJson(BEACON_KEY);
    var changed = false;
    if (!sent.visit) { beacon("visit", attr); sent.visit = 1; changed = true; }
    if (cfg().landing && !sent.landing) { beacon("landing_view", attr); sent.landing = 1; changed = true; }
    if (changed) { sent.at = Date.now(); writeJson(BEACON_KEY, sent); }
  }

  /* 가입 요청 body 에 넣을 attribution — 저장된 7개 파라미터만 */
  function attribution() {
    var cur = readJson(ATTR_KEY), out = {};
    for (var i = 0; i < FIELDS.length; i++) {
      var k = FIELDS[i];
      if (cur[k]) out[k] = cur[k];
    }
    return out;
  }
  function attributionBody() {
    var a = attribution(), out = {}, keys = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "service", "job_id", "factory_id"];
    for (var i = 0; i < keys.length; i++) if (a[keys[i]]) out[keys[i]] = a[keys[i]];
    return out;
  }

  global.CPT_FUNNEL = {
    attribution: attribution,
    attributionBody: attributionBody,
    beacon: beacon,
    FIELDS: FIELDS.slice(0)
  };

  try { fireOnce(); } catch (e) {}
})(window);
