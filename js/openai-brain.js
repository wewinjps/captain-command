/* Captain AI — 🤖 OPENAI · AI 두뇌 연결 (BYOK) · 2026-12-18 · #47672
 *
 *  · 키 원문은 이 화면을 떠나지 않는다(입력 즉시 서버로 1회 전송, 응답은 마스킹만).
 *    localStorage·콘솔·DOM 어디에도 저장하지 않는다(입력칸은 전송 후 비운다).
 *  · 연결/해제/테스트/모델 선택/사용량·추정비용·한도(DAILY_COST_LIMIT·MAX_STEPS·MAX_TOKENS·MAX_RETRIES).
 *  · 한도 초과로 서버가 자동 중지하면 빨간 배지 + 안내 문구를 보여준다.
 *  · OpenAI 미연결이면 "무료 Pool 로 계속 동작" 안내만 뜨고 앱은 그대로 쓸 수 있다.
 */
(function (global) {
  "use strict";

  var C = global.CPT_CONFIG || {};
  var API = "/api/captain/agent/rt/openai";

  function base() { return ((C.live && C.live.base) || "https://donjul-api.onrender.com").replace(/\/$/, ""); }
  function token() { try { return (global.CPT_AUTH && global.CPT_AUTH.token) ? global.CPT_AUTH.token() : ""; } catch (e) { return ""; } }
  /* 관리자 모드(가입 없이 관리자 코드로 진입)는 CPT_AUTH 토큰이 비어 있고, 서버가 발급한
   * 관리자 세션(X-Admin-Token — CPT_ADMIN_HDR.add 가 헤더에 싣는다)만 있다.
   * 이때도 두뇌 연결 상태를 불러와야 모델 목록·한도가 보인다(판정은 서버가 한다). */
  function adminActive() {
    try { return !!(global.CPT_ADMIN_HDR && global.CPT_ADMIN_HDR.active && global.CPT_ADMIN_HDR.active()); } catch (e) { return false; }
  }
  function hasAuth() { return !!(token() || adminActive()); }
  function headers() {
    var h = { "Content-Type": "application/json" };
    if (C.api && C.api.token) h["X-Proxy-Token"] = C.api.token;
    var tk = token();
    if (tk) h["Authorization"] = "Bearer " + tk;
    try { if (global.CPT_ADMIN_HDR) h = global.CPT_ADMIN_HDR.add(h); } catch (e) {}
    return h;
  }
  function req(method, path, body) {
    return fetch(base() + API + path, {
      method: method, headers: headers(), cache: "no-store",
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j }; });
    }).catch(function () { return { status: 0, body: { ok: false, error: "연결 실패" } }; });
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function usd(v) {
    var n = Number(v || 0);
    return "$" + (n < 0.01 && n > 0 ? n.toFixed(4) : n.toFixed(2));
  }

  var S = { status: null, gbStatus: null, busy: false, msg: "", err: "" };
  var MOUNT_ID = "openaiBrainSec";

  function badge(on, text) {
    var bg = on ? "#0f7b3f" : "#5b6470";
    return '<span style="display:inline-block;padding:2px 8px;border-radius:999px;background:' + bg +
      ';color:#fff;font-size:11px;font-weight:700">' + esc(text) + "</span>";
  }

  function row(id, label, val, type, step) {
    return '<div class="auto-row"><label for="' + id + '">' + esc(label) + "</label>" +
      '<input id="' + id + '" type="' + type + '" step="' + step + '" value="' + esc(val == null ? "" : val) + '" style="width:110px"></div>';
  }

  function html() {
    var st = S.status || {};
    var connected = !!st.connected;
    var lim = st.limits || {};
    var use = st.usage_today || {};
    var pct = 0;
    if (Number(st.limit_usd) > 0) pct = Math.min(100, Math.round((Number(use.usd || 0) / Number(st.limit_usd)) * 100));
    var models = (st.models || []).map(function (m) {
      var sel = (st.model === m.id) ? " selected" : "";
      return '<option value="' + esc(m.id) + '"' + sel + ">" + esc(m.label) + " · " + usd(m.in_usd) + "/" + usd(m.out_usd) + " (1M tok)</option>";
    }).join("");
    var stopped = !!use.stopped;
    var u = [];
    u.push('<section id="' + MOUNT_ID + '" class="auto-sec wide" style="margin-top:14px">');
    u.push('<h3><span aria-hidden="true">🤖</span> OPENAI · AI 두뇌 연결 ' +
      badge(connected, connected ? "연결됨" : "미연결") +
      (stopped ? ' <span style="color:#c62828;font-weight:700;font-size:12px">⏸ 한도 도달 — 자동 중지</span>' : "") + "</h3>");
    u.push('<p class="auto-note">무료 AI로 부족할 때만 쓰는 <b>상위 두뇌</b>입니다. 키는 서버 금고에 암호화되어 저장되고, 화면에는 마스킹만 보입니다. ' +
      "연결하지 않아도 앱은 지금처럼 무료 Pool·결정형 엔진으로 동작합니다.</p>");
    var gline = gbText();
    if (gline) u.push('<p class="auto-note" id="obGptBrainBadge" style="margin-top:4px">🧠 ' + esc(gline) + "</p>");

    if (connected) {
      u.push('<div class="auto-row"><label>연결 상태</label><div>' +
        '<code style="font-size:13px">' + esc(st.mask || "sk-••••••••••••") + "</code> · 모델 <b>" + esc(st.model || "") + "</b>" +
        (st.connected_at ? ' · <span style="opacity:.7">' + esc(String(st.connected_at).slice(0, 16)) + " 연결</span>" : "") +
        "</div></div>");
    }

    u.push('<div class="auto-row"><label for="obKey">' + (connected ? "키 교체" : "API Key") + "</label>" +
      '<input id="obKey" type="password" autocomplete="off" spellcheck="false" placeholder="sk-..." style="flex:1;min-width:180px"></div>');

    u.push('<div class="auto-row"><label for="obModel">모델</label>' +
      '<select id="obModel" style="flex:1;min-width:180px">' + models + "</select></div>");

    u.push('<div class="auto-row" style="gap:8px;flex-wrap:wrap">' +
      '<button class="btn btn-sm" type="button" id="obConnect">' + (connected ? "교체 저장" : "연결") + "</button>" +
      '<button class="btn btn-ghost btn-sm" type="button" id="obTest">연결 테스트</button>' +
      '<button class="btn btn-ghost btn-sm" type="button" id="obModelSave">모델 적용</button>' +
      (connected ? '<button class="btn btn-ghost btn-sm" type="button" id="obDisconnect">해제</button>' : "") +
      "</div>");

    u.push('<h4 style="margin:14px 0 6px">오늘 사용량 · 추정 비용</h4>');
    u.push('<div style="font-size:13px;line-height:1.7">호출 <b>' + esc(use.calls || 0) + "</b>회 · 토큰 " +
      "<b>" + esc((use.in_tokens || 0) + "/" + (use.out_tokens || 0)) + "</b> · 추정 <b>" + usd(use.usd) + "</b> / 한도 " + usd(st.limit_usd) +
      " · 남은 " + usd(st.remaining_usd) + "</div>");
    u.push('<div style="height:8px;background:#e6e9ee;border-radius:99px;overflow:hidden;margin:6px 0 2px">' +
      '<div style="height:100%;width:' + pct + "%;background:" + (pct >= 90 ? "#c62828" : pct >= 60 ? "#ef6c00" : "#0f7b3f") + '"></div></div>');
    if (stopped) u.push('<p class="auto-note" style="color:#c62828">한도에 도달해 유료 호출을 멈췄습니다. 무료 Pool로는 계속 실행됩니다. 한도를 올리거나 내일 자동 재개됩니다.</p>');

    u.push('<h4 style="margin:14px 0 6px">한도 설정</h4>');
    u.push('<div class="auto-grid" style="gap:8px">' +
      row("obCost", "DAILY_COST_LIMIT (USD)", lim.daily_cost_usd, "number", "0.01") +
      row("obSteps", "MAX_STEPS", lim.max_steps, "number", "1") +
      row("obTokens", "MAX_TOKENS", lim.max_tokens, "number", "128") +
      row("obRetries", "MAX_RETRIES", lim.max_retries, "number", "0") + "</div>");
    u.push('<div class="auto-row"><button class="btn btn-sm" type="button" id="obLimits">한도 저장</button></div>');

    if (S.msg) u.push('<p class="auto-note" style="color:#0f7b3f">' + esc(S.msg) + "</p>");
    if (S.err) u.push('<p class="auto-note" style="color:#c62828">' + esc(S.err) + "</p>");
    u.push('<p class="auto-note" style="opacity:.7">🔒 키는 프런트·localStorage·24시간 백업·로그에 저장되지 않습니다. 다른 계정과 공유되지 않으며, 해제하면 서버 금고에서 즉시 삭제됩니다.</p>');
    u.push("</section>");
    return u.join("");
  }

  function paint() {
    var host = document.getElementById("accountsBody");
    if (!host) return;
    var old = document.getElementById(MOUNT_ID);
    if (old) old.remove();
    host.insertAdjacentHTML("beforeend", html());
    bind();
  }

  function bind() {
    var $ = function (id) { return document.getElementById(id); };
    if ($("obConnect")) $("obConnect").onclick = connect;
    if ($("obTest")) $("obTest").onclick = test;
    if ($("obDisconnect")) $("obDisconnect").onclick = disconnect;
    if ($("obModelSave")) $("obModelSave").onclick = saveModel;
    if ($("obLimits")) $("obLimits").onclick = saveLimits;
  }

  function val(id) { var e = document.getElementById(id); return e ? String(e.value || "").trim() : ""; }
  function setMsg(m, e) { S.msg = m || ""; S.err = e || ""; paint(); }

  function gbText() {
    var g = S.gbStatus;
    if (!g || !g.ok) return "";
    var bb = g.brain_b || {}, lk = bb.openai_lock || {}, cg = g.cost_governors || {};
    if (lk.locked) return "GPT Brain — Brain B: 무료 폴백 · OpenAI LOCK(" + (lk.kind || "locked") + ")";
    if (cg.effective) return "GPT Brain — Brain B: OpenAI 사용 가능";
    return "GPT Brain — Brain B: 무료 폴백 (유료 관문 닫힘: " + (cg.blocked_by || "off") + ")";
  }
  function refreshGptBrain() {
    return fetch(base() + "/api/captain/gpt-brain/status", { headers: headers(), cache: "no-store" })
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function (j) { S.gbStatus = (j && j.ok && j.brain_b) ? j : null; })
      .catch(function () { S.gbStatus = null; });
  }

  function refresh() {
    if (!hasAuth()) { S.status = null; S.gbStatus = null; return Promise.resolve(null); }
    return req("GET", "").then(function (r) {
      if (r.body && r.body.ok) S.status = r.body;
      else if (r.status === 401 || r.status === 403) S.status = null;   /* 세션 만료 → 거짓 '연결됨' 금지 */
      return refreshGptBrain().then(function () { return S.status; });
    });
  }

  function connect() {
    var key = val("obKey");
    if (!key) { setMsg("", "API Key를 입력해 주세요."); return; }
    S.busy = true;
    req("POST", "/connect", { api_key: key, model: val("obModel") || "" }).then(function (r) {
      S.busy = false;
      var b = r.body || {};
      var el = document.getElementById("obKey");
      if (el) el.value = "";                       // 원문을 화면에 남기지 않는다
      if (!b.ok) { setMsg("", b.error || "연결하지 못했습니다."); return; }
      var t = b.test || {};
      setMsg("연결했습니다. " + (t.ok ? "키 확인 OK" + (t.available_models ? " · 사용 가능 모델 " + t.available_models.length + "종" : "") : "키 확인은 나중에 [연결 테스트]로 다시 해보세요."), "");
      refresh().then(paint);
    });
  }

  function test() {
    req("POST", "/test", { deep: false }).then(function (r) {
      var b = r.body || {};
      if (b.ok) setMsg("연결 테스트 성공 · " + (b.ms || 0) + "ms · 모델 " + ((b.available_models || []).length) + "종 사용 가능", "");
      else setMsg("", b.error || "테스트 실패");
    });
  }

  function disconnect() {
    if (!global.confirm("OpenAI 연결을 해제할까요? 저장된 키는 서버 금고에서 삭제되고, 이후 무료 Pool로만 실행됩니다.")) return;
    req("POST", "/disconnect", {}).then(function (r) {
      var b = r.body || {};
      setMsg(b.ok ? "해제했습니다. 키가 삭제되었습니다." : "", b.ok ? "" : (b.error || "해제 실패"));
      refresh().then(paint);
    });
  }

  function saveModel() {
    req("POST", "/model", { model: val("obModel") }).then(function (r) {
      var b = r.body || {};
      setMsg(b.ok ? "모델을 " + b.model + " 로 바꿨습니다." : "", b.ok ? "" : (b.error || "모델 변경 실패"));
      refresh().then(paint);
    });
  }

  function saveLimits() {
    var limits = {
      daily_cost_usd: Number(val("obCost") || 0),
      max_steps: Number(val("obSteps") || 8),
      max_tokens: Number(val("obTokens") || 2000),
      max_retries: Number(val("obRetries") || 2)
    };
    req("POST", "/limits", { limits: limits }).then(function (r) {
      var b = r.body || {};
      setMsg(b.ok ? "한도를 저장했습니다." : "", b.ok ? "" : (b.error || "저장 실패"));
      refresh().then(paint);
    });
  }

  function watch() {
    var host = document.getElementById("accountsBody");
    if (!host) return;
    if (host.getAttribute("data-ob-watch") === "1") {
      if (host.childElementCount > 0 && !document.getElementById(MOUNT_ID)) open();
      return;
    }
    host.setAttribute("data-ob-watch", "1");
    var mo = new MutationObserver(function () {
      if (!document.getElementById(MOUNT_ID)) paint();
    });
    try { mo.observe(host, { childList: true }); } catch (e) {}
    if (host.childElementCount > 0) open();
    var opener = document.querySelector('[data-sheet="accountsSheet"]');
    if (opener && opener.getAttribute("data-ob-open") !== "1") {
      opener.setAttribute("data-ob-open", "1");
      opener.addEventListener("click", function () { setTimeout(open, 250); });
    }
  }

  function open() {
    refresh().then(function () { paint(); watch(); });
  }

  global.CPT_OPENAI = { open: open, refresh: refresh, status: function () { return S.status; } };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { watch(); });
  } else {
    watch();
  }
})(window);
