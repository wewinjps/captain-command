/* Captain AI — ③ AI 커맨드센터 (24시간 무한가동)
 *
 *  상단(화면 절반) = 업무지시창 · 하단 = 실시간 현황판.
 *  · 지시를 넣으면 먼저 "이렇게 진행해서 결과를 내겠습니다" 실행 계획을 보여 주고, 등록하면
 *    서버(donjul-api)가 앱을 닫아도 계속 회차를 돌린다(무료 엔진, 0원).
 *  · 현황판: 가동 중 업무 · 회차 · 성공/대기/실패 · 진행률 · 결과물 링크 · 실시간 로그.
 *  · 자가수리 모드: 1차(캡틴이 스스로 진단·복구) → 안 되면 2차 심층 복구 시스템(서버 큐)으로 넘긴다.
 *    화면에는 2차 시스템의 이름만 보인다(내부 존재·내부 이름은 절대 노출하지 않는다).
 */
(function (global) {
  "use strict";

  var C = global.CPT_CONFIG || {};
  var I = global.CPT_I18N;
  var CORE = global.CPT_CORE;
  var $ = function (id) { return document.getElementById(id); };
  var t = function (k, v) { return I && I.t ? I.t(k, v) : k; };

  var K_KEY = "cpt.loop.key.v1";
  var K_WATCH = "cpt.loop.watch.v1";
  var EVERY = [15, 30, 60, 180, 360, 720, 1440];

  var state = {
    key: "",
    jobs: [],
    kpi: { active: 0, rounds: 0, ok: 0, fail: 0, waiting: 0, running: 0 },
    logs: [],
    plan: "",
    busy: false,
    polling: null,
    watch: true,
    repairing: false,
    lastRepair: 0,
    failStreak: 0,
    escalated: {},
    planText: "",
    seeding: false,
    lastSeedTry: 0
  };

  function base() { return (C.live && C.live.base) || ""; }
  function api(path) { return base() + path; }

  function loopKey() {
    try {
      var k = localStorage.getItem(K_KEY);
      if (k && k.length >= 20) return k;
      /* 계정의 24시간 업무 열쇠 — 로그인한 계정이면 서버가 그 계정에 묶은 열쇠를 그대로 쓴다 */
      try {
        var a = global.CPT_AUTH && global.CPT_AUTH.current ? global.CPT_AUTH.current() : null;
        if (a && a.loop_key && String(a.loop_key).length >= 20) { localStorage.setItem(K_KEY, String(a.loop_key)); return String(a.loop_key); }
      } catch (e) {}
      var bytes = new Uint8Array(24);
      (global.crypto || {}).getRandomValues ? global.crypto.getRandomValues(bytes) : null;
      var s = Array.prototype.map.call(bytes, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
      if (s.length < 20) s = String(Date.now()) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
      localStorage.setItem(K_KEY, s);
      return s;
    } catch (e) { return "fallback" + Date.now(); }
  }

  function authHeaders(h) {
    h = Object.assign({}, h || {});
    /* 2026-12-17 (#46188·#46224): 로그인 계정 토큰 — 서버가 커맨드센터 자격(5일 체험/유료·VIP)을 검사한다 */
    try { var tk = global.CPT_AUTH && global.CPT_AUTH.token ? global.CPT_AUTH.token() : ""; if (tk) h["Authorization"] = "Bearer " + tk; } catch (e) {}
    try { if (C.api && C.api.token) h["X-Proxy-Token"] = C.api.token; } catch (e) {}
    return h;
  }

  function fetchJson(url, opts) {
    var o = Object.assign({ cache: "no-store" }, opts || {});
    o.headers = authHeaders(Object.assign({ "Content-Type": "application/json" }, (opts && opts.headers) || {}));
    return fetch(url, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, body: j }; });
    });
  }

  /* ── 로그 ─────────────────────────────────────────────── */
  function pushLog(msg, level) {
    var d = new Date();
    var p = function (n) { return ("0" + n).slice(-2); };
    state.logs.push({ at: p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds()), msg: msg, level: level || "info" });
    if (state.logs.length > 160) state.logs = state.logs.slice(-160);
    paintLog();
  }

  function paintLog() {
    var box = $("boardLog");
    if (!box) return;
    var atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.innerHTML = state.logs.map(function (l) {
      return '<div class="' + (l.level || "info") + '"><span class="t">' + l.at + "</span> " + CORE.esc(l.msg) + "</div>";
    }).join("");
    if (atBottom) box.scrollTop = box.scrollHeight;
  }

  /* ── 계획 ─────────────────────────────────────────────── */
  function plan() {
    var ta = $("cmdInput");
    var text = (ta && ta.value || "").trim();
    if (text.length < 4) { CORE.toast(t("wCmdNeedText"), "warn"); if (ta) ta.focus(); return; }
    var box = $("cmdPlan");
    if (box) {
      box.hidden = false;
      box.innerHTML = '<h4>' + CORE.esc(t("wCmdPlanTitle")) + "</h4><div class='thinking'><i></i><i></i><i></i><span>" + CORE.esc(t("wCmdPlanning")) + "</span></div>";
    }
    pushLog(t("wCmdPlanning"), "gold");
    var t0 = Date.now();
    fetchJson(api("/api/captain/loop/plan"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ instruction: text })
    }).then(function (r) {
      var sec = ((Date.now() - t0) / 1000).toFixed(1);
      if (!r.ok || !r.body || !r.body.ok) {
        if (box) box.innerHTML = '<h4>' + CORE.esc(t("wCmdPlanTitle")) + '</h4><p class="bubble-err">' + CORE.esc(t("wCmdPlanFail")) + "</p>";
        pushLog(t("wCmdPlanFail"), "bad");
        return;
      }
      state.planText = r.body.plan || "";
      if (box) {
        box.hidden = false;
        box.innerHTML = '<h4>' + CORE.esc(t("wCmdPlanTitle")) + "</h4>" +
          '<div class="bubble-md">' + global.CPT_MD.render(state.planText) + "</div>" +
          '<p class="cmd-plan-hint">' + CORE.esc(t("wCmdPlanHint")) + " · " + sec + "s</p>";
      }
      pushLog(t("wCmdPlanOk", { s: sec }), "ok");
    }).catch(function () {
      if (box) box.innerHTML = '<h4>' + CORE.esc(t("wCmdPlanTitle")) + '</h4><p class="bubble-err">' + CORE.esc(t("wCmdPlanFail")) + "</p>";
      pushLog(t("wCmdPlanFail"), "bad");
    });
  }

  /* ── 등록·가동 ────────────────────────────────────────── */
  function registerJob() {
    var ta = $("cmdInput");
    var text = (ta && ta.value || "").trim();
    if (text.length < 4) { CORE.toast(t("wCmdNeedText"), "warn"); if (ta) ta.focus(); return; }
    var sel = $("cmdEvery");
    var every = sel ? Number(sel.value) || 60 : 60;
    var btn = $("cmdRunBtn");
    if (btn) btn.disabled = true;
    pushLog(t("wCmdRegistering"), "gold");
    fetchJson(api("/api/captain/loop/job"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: state.key, instruction: text, every_min: every })
    }).then(function (r) {
      if (btn) btn.disabled = false;
      if (!r.ok || !r.body || !r.body.ok) {
        var em = (r.body && r.body.error) || t("wCmdRegisterFail");
        CORE.toast(em, "warn");
        pushLog(em, "bad");
        if (r.status === 401 || r.status === 403) {
          /* 5일 체험 종료 등 자격 부족 — 요금 플랜/지인 코드 안내를 연다 */
          try { if (global.CPT_SCREENS) global.CPT_SCREENS.openSheet("pricingSheet"); } catch (e) {}
        }
        return;
      }
      CORE.toast(t("wCmdRegistered"), "ok");
      pushLog(t("wCmdRegistered") + " · " + r.body.job.title, "ok");
      if (ta) ta.value = "";
      refresh(true);
    }).catch(function () {
      if (btn) btn.disabled = false;
      CORE.toast(t("wCmdRegisterFail"), "warn");
      pushLog(t("wCmdRegisterFail"), "bad");
    });
  }

  /* ── 현황판 ───────────────────────────────────────────── */
  function when(iso) {
    if (!iso) return "—";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    var p = function (n) { return ("0" + n).slice(-2); };
    return (d.getMonth() + 1) + "/" + d.getDate() + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  function progressOf(j) {
    if (!j.enabled) return 0;
    if (j.running) return 100;
    var last = j.last_at ? new Date(j.last_at).getTime() : (j.created ? new Date(j.created).getTime() : 0);
    if (!last) return 0;
    var span = Math.max(60, (j.every_min || 60) * 60) * 1000;
    return Math.max(0, Math.min(100, Math.round(((Date.now() - last) / span) * 100)));
  }

  function artifactUrl(j, a) {
    return api("/api/captain/loop/artifact?key=" + encodeURIComponent(state.key) + "&id=" + encodeURIComponent(j.id) + "&round=" + encodeURIComponent(a.round || ""));
  }

  function jobHtml(j) {
    var p = progressOf(j);
    var st = j.enabled ? (j.running ? t("wCmdRunning") : t("wCmdOn")) : t("wCmdOff");
    var arts = (j.artifacts || []).slice(-3).reverse().map(function (a) {
      return '<a href="' + CORE.esc(artifactUrl(j, a)) + '" target="_blank" rel="noopener">📄 ' + CORE.esc(t("wCmdRoundN", { n: a.round })) + "</a>";
    }).join("");
    return '<li class="job' + (j.enabled ? "" : " off") + '" data-job="' + j.id + '">' +
      '<div class="job-top"><span class="job-state ' + (j.enabled ? "on" : "off") + '">' + CORE.esc(st) + "</span>" +
      "<b>" + CORE.esc(j.title) + "</b>" +
      '<span class="job-num">' + CORE.esc(t("wCmdEveryN", { n: j.every_min })) + " · " +
      CORE.esc(t("wCmdRounds", { n: j.rounds })) + " · ✅" + (j.ok || 0) + " · ⚠" + (j.fail || 0) + "</span>" +
      '<span class="job-acts">' +
      '<button type="button" data-jobact="run">' + CORE.esc(t("wCmdRunNow")) + "</button>" +
      '<button type="button" data-jobact="explain" title="왜 제외했어? — 판단 근거 설명">왜?</button>' +
      '<button type="button" data-jobact="toggle">' + CORE.esc(j.enabled ? t("wCmdStop") : t("wCmdStart")) + "</button>" +
      '<button type="button" data-jobact="delete">✕</button>' +
      "</span></div>" +
      '<div class="job-bar"><i style="width:' + p + '%"></i></div>' +
      '<div class="job-line">' + CORE.esc(t("wCmdNext")) + " <b>" + CORE.esc(when(j.next_at)) + "</b> · " +
      CORE.esc(t("wCmdLast")) + " <b>" + CORE.esc(when(j.last_at)) + "</b>" +
      (j.last_error ? ' · <span style="color:#ffb4ae">' + CORE.esc(j.last_error).slice(0, 90) + "</span>" : "") + "</div>" +
      (j.last_text ? '<div class="job-line">' + CORE.esc(String(j.last_text).replace(/\s+/g, " ").slice(0, 150)) + "…</div>" : "") +
      (arts ? '<div class="job-files">' + arts + "</div>" : "") +
      "</li>";
  }

  function bindJobs() {
    Array.prototype.forEach.call(document.querySelectorAll("#boardJobs [data-jobact]"), function (b) {
      b.addEventListener("click", function () {
        var row = b.closest("[data-job]");
        if (!row) return;
        var id = row.getAttribute("data-job");
        var job = state.jobs.filter(function (x) { return x.id === id; })[0];
        if (!job) return;
        var act = b.getAttribute("data-jobact");
        if (act === "run") {
          pushLog(t("wCmdRunNow") + " · " + job.title, "gold");
          fetchJson(api("/api/captain/loop/job/run"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: state.key, id: id }) })
            .then(function () { setTimeout(function () { refresh(true); }, 900); });
        } else if (act === "toggle") {
          fetchJson(api("/api/captain/loop/job/toggle"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: state.key, id: id, enabled: !job.enabled }) })
            .then(function () { refresh(true); });
        } else if (act === "explain") {
          /* ③ Command Center → ② Agent / ① Chat — 저장된 판단 기준·회차 결과·이벤트로 제외 이유를 설명한다 */
          var ex0 = row.querySelector(".intel-explain");
          if (ex0) { ex0.remove(); return; }
          b.disabled = true; b.textContent = "…";
          fetchJson(api("/api/captain/intel/explain"), {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ job_id: id, question: "왜 제외했어?" })
          }).then(function (r) {
            b.disabled = false; b.textContent = "왜?";
            if (!r.ok || !r.body || !r.body.ok) {
              pushLog((r.body && r.body.error) || "판단 근거를 불러오지 못했습니다", "bad");
              return;
            }
            var dv = document.createElement("div");
            dv.className = "job-line intel-explain";
            dv.style.whiteSpace = "pre-wrap";
            dv.textContent = r.body.text || "";
            row.appendChild(dv);
          }).catch(function () { b.disabled = false; b.textContent = "왜?"; });
        } else if (act === "delete") {
          if (!global.confirm(t("wCmdDeleteConfirm"))) return;
          fetchJson(api("/api/captain/loop/job/delete"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: state.key, id: id }) })
            .then(function () { refresh(true); });
        }
      });
    });
  }

  function paintKpi() {
    var k = state.kpi || {};
    var set = function (id, v) { var e = $(id); if (e) e.textContent = v; };
    set("kpiRun", (k.active || 0) + (k.running ? " · " + k.running : ""));
    set("kpiRounds", k.rounds || 0);
    set("kpiOk", k.ok || 0);
    set("kpiFail", (k.fail || 0) + " / " + (k.waiting || 0));
  }

  function paintJobs() {
    var ul = $("boardJobs");
    if (!ul) return;
    if (!state.jobs.length) {
      ul.innerHTML = '<li class="board-empty">' + CORE.esc(t("wCmdEmpty")) + "</li>";
      return;
    }
    ul.innerHTML = state.jobs.map(jobHtml).join("");
    bindJobs();
  }

  function paintClock() {
    var el = $("bhTime");
    if (!el) return;
    var d = new Date();
    var p = function (n) { return ("0" + n).slice(-2); };
    el.textContent = p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
  }

  /* ── 기본 리서치·점검 루프 — 24시간 루프가 빈손(jobs:0)이면 서버에 기본 루프를 등록한다 ── */
  function seedDefaults() {
    var now = Date.now();
    if (state.seeding || now - state.lastSeedTry < 30000) return;
    state.seeding = true;
    state.lastSeedTry = now;
    fetchJson(api("/api/captain/loop/seed"), {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: state.key })
    }).then(function (r) {
      state.seeding = false;
      if (r.ok && r.body && r.body.ok && r.body.seeded) {
        pushLog("기본 리서치·점검 루프 " + r.body.seeded + "개 등록", "ok");
        refresh(true);
      }
    }).catch(function () { state.seeding = false; });
  }

  function refresh(loud) {
    /* 계정 로그인 뒤 서버가 준 24시간 업무 열쇠로 바뀌었으면 그 열쇠를 쓴다 */
    var _k = loopKey();
    if (_k && _k !== state.key) state.key = _k;
    if (!state.key) return Promise.resolve();
    return fetchJson(api("/api/captain/loop/jobs?key=" + encodeURIComponent(state.key))).then(function (r) {
      if (!r.ok || !r.body || !r.body.ok) return;
      var prev = state.jobs.map(function (j) { return j.id + ":" + j.rounds + ":" + j.fail; }).join("|");
      state.jobs = r.body.jobs || [];
      /* 2026-12-17(#46020): 기본 루프 자동 등록은 대표님 관리자 모드에서만.
       * 일반 가입자·지인 VIP 의 커맨드센터는 '본인이 직접 시킨 업무'만 있는 깨끗한 빈 공간으로 시작한다. */
      if (!state.jobs.length && global.CPT_ADMIN && global.CPT_ADMIN.active && global.CPT_ADMIN.active()) seedDefaults();
      state.kpi = r.body.kpi || state.kpi;
      paintKpi();
      paintJobs();
      /* 새 회차·실패가 생기면 로그에 남긴다 */
      state.jobs.forEach(function (j) {
        (j.logs || []).slice(-4).forEach(function (l) {
          if (!l || !l.at) return;
          var sig = j.id + l.at + l.msg;
          if (state.escalated[sig]) return;
          state.escalated[sig] = 1;
          if (state.logs.some(function (x) { return x.raw === sig; })) return;
          var d = new Date(l.at);
          var p = function (n) { return ("0" + n).slice(-2); };
          state.logs.push({ at: p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds()), msg: j.title + " · " + l.msg, level: l.level || "info", raw: sig });
        });
      });
      if (state.logs.length > 160) state.logs = state.logs.slice(-160);
      paintLog();
      if (loud && prev !== state.jobs.map(function (j) { return j.id + ":" + j.rounds + ":" + j.fail; }).join("|")) {
        CORE.toast(t("wCmdRefreshed"), "ok");
      }
    }).catch(function () {});
  }

  /* ── 자가진단 · 자가수리(1차 → 2차) ───────────────────── */
  function check(name, ok, detail) { return { name: name, ok: !!ok, detail: detail || "" }; }

  function repairBox(html) {
    var box = $("repairBox");
    if (!box) return;
    box.hidden = false;
    box.innerHTML = html;
  }

  function firstPass() {
    var checks = [];
    var t0 = Date.now();
    pushLog(t("wRepairStart"), "gold");
    repairBox('<b>' + CORE.esc(t("wRepairRunning")) + "</b>");

    var apiCheck = fetchJson(api("/api/ai/status")).then(function (r) {
      var engines = (r.body && r.body.engines) || [];
      var ready = engines.filter(function (e) { return e.ready; }).map(function (e) { return e.id; });
      if (ready.length) return check(t("wRepairApi"), true, ready.join("·"));
      return fetchJson(api("/api/ai/warm")).then(function () {
        return fetchJson(api("/api/ai/status"));
      }).then(function (r2) {
        var ready2 = ((r2.body && r2.body.engines) || []).filter(function (e) { return e.ready; }).map(function (e) { return e.id; });
        return check(t("wRepairApi"), ready2.length > 0, ready2.join("·") || "none");
      });
    }).catch(function () { return check(t("wRepairApi"), false, "net"); });

    var bw = String((C.browser && C.browser.base) || "https://captain-browser.onrender.com");
    var browserCheck = fetch(bw + "/health", { cache: "no-store" }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        return check(t("wRepairBrowser"), r.ok && (j.ok !== false), "v" + ((j && j.version) || "?"));
      });
    }).catch(function () { return check(t("wRepairBrowser"), false, "offline"); });

    var jobsCheck = fetchJson(api("/api/captain/loop/jobs?key=" + encodeURIComponent(state.key))).then(function (r) {
      var jobs = (r.body && r.body.jobs) || [];
      var stuck = jobs.filter(function (j) { return j.running; });
      var failing = jobs.filter(function (j) { return j.enabled && (j.consec_fail || 0) >= 2; });
      var fixes = [];
      stuck.forEach(function (j) {
        fixes.push(fetchJson(api("/api/captain/loop/job/run"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: state.key, id: j.id }) }));
      });
      failing.forEach(function (j) {
        fixes.push(fetchJson(api("/api/captain/loop/job/run"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: state.key, id: j.id }) }));
      });
      return Promise.all(fixes).then(function () {
        return check(t("wRepairJobs"), stuck.length === 0 && failing.length === 0,
          jobs.length ? (jobs.length + " · " + t("wRepairFixed", { n: stuck.length + failing.length })) : t("wRepairNoJobs"));
      });
    }).catch(function () { return check(t("wRepairJobs"), false, "net"); });

    return Promise.all([apiCheck, browserCheck, jobsCheck]).then(function (list) {
      checks = list;
      var failed = checks.filter(function (c) { return !c.ok; });
      var sec = ((Date.now() - t0) / 1000).toFixed(1);
      var html = "<b>" + CORE.esc(t("wRepairFirst")) + " · " + (failed.length ? t("wRepairFailN", { n: failed.length }) : t("wRepairPass")) + " (" + sec + "s)</b>" +
        "<ul>" + checks.map(function (c) {
          return "<li>" + (c.ok ? "✅" : "❌") + " " + CORE.esc(c.name) + (c.detail ? " · " + CORE.esc(c.detail) : "") + "</li>";
        }).join("") + "</ul>";
      repairBox(html);
      pushLog(t("wRepairFirst") + " · " + (failed.length ? "FAIL " + failed.length : "PASS"), failed.length ? "bad" : "ok");
      if (!failed.length) { state.failStreak = 0; refresh(); return { ok: true, checks: checks, sec: sec }; }
      state.failStreak += 1;
      return { ok: false, checks: checks, sec: sec };
    });
  }

  /* ── 고객 수리 버튼: 1차 수리와 '동시에' 감시 큐에 접수 ─────────────
   * 2026-12-16 지시: "고객이 수리버튼 누르면 즉각 캡틴이 1차수리. 동시에 너도 감시모드로 들어가고
   *                  수리가 안되면 너가 즉각 반응조치"
   *  그래서 버튼을 누른 순간 ① 1차 자가수리를 시작하고 ② 같은 순간 서버 감시 큐에 pending 으로 접수한다.
   *  1차가 성공하면 받은 토큰(upd)으로 'self_repaired' 로 바꾼다 → 감시망은 미해결만 본다.
   *  실패·미해결이면 pending 그대로 남아 24시간 감시(check.sh)와 피클이 즉시 집어 간다.
   */
  function openTicket(detail) {
    return fetchJson(api("/api/captain/escalate"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        symptom: detail || t("wRepairBtnTicket"),
        kind: "customer-repair",
        source: "repair-button",
        level: 1,
        page: location.pathname,
        version: C.version || "",
        ua: navigator.userAgent,
        dev: deviceTag()
      })
    }).then(function (r) {
      if (!r.ok || !r.body || !r.body.ok) return null;
      pushLog(t("wRepairTicketOpen", { id: r.body.id }), "gold");
      return { id: r.body.id, upd: r.body.upd || "" };
    }).catch(function () { return null; });
  }

  function closeTicket(ticket, ok, checks, sec) {
    if (!ticket || !ticket.id) return Promise.resolve();
    var failed = (checks || []).filter(function (c) { return !c.ok; });
    var note = ok
      ? t("wRepairTicketFixed", { s: sec || "0" })
      : (failed.map(function (c) { return c.name + (c.detail ? "(" + c.detail + ")" : ""); }).join(", ") || "1차 실패");
    return fetchJson(api("/api/captain/escalate/update"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: ticket.id, upd: ticket.upd,
        status: ok ? "self_repaired" : "pending",
        note: note, checks: checks || []
      })
    }).then(function (r) {
      if (r.ok && r.body && r.body.ok) {
        pushLog(ok ? t("wRepairTicketClosed", { id: ticket.id }) : t("wRepairTicketKept", { id: ticket.id }),
          ok ? "ok" : "bad");
        CORE.toast(ok ? t("wRepairTicketClosedToast") : t("wRepairTicketKeptToast"), ok ? "ok" : "warn");
      }
      return r;
    }).catch(function () {});
  }

  function deviceTag() {
    try {
      var k = "cpt.device.v1", v = localStorage.getItem(k) || "";
      if (!v) { v = "d-" + Math.random().toString(36).slice(2, 10); localStorage.setItem(k, v); }
      return v;
    } catch (e) { return ""; }
  }

  function escalate(checks, sec) {
    var failed = (checks || []).filter(function (c) { return !c.ok; });
    /* 버튼으로 이미 접수한 건이 있으면 새로 만들지 않고 그 건을 그대로 2차로 올린다(중복 접수 방지) */
    if (state.ticket && state.ticket.id) {
      pushLog(t("wRepairSecondRun"), "gold");
      closeTicket(state.ticket, false, checks, sec);
      repairBox('<b>' + CORE.esc(t("wRepairFirst")) + " · " + CORE.esc(t("wRepairFailN", { n: failed.length })) + "</b>" +
        '<div class="rb-2nd">🛠 ' + CORE.esc(t("wRepairSecond")) + " · " + CORE.esc(t("wRepairTicket", { id: state.ticket.id })) +
        "<br>" + CORE.esc(t("wRepairSecondNote")) + "</div>");
      pollTicket(state.ticket.id);
      return Promise.resolve();
    }
    var symptom = failed.map(function (c) { return c.name + (c.detail ? "(" + c.detail + ")" : ""); }).join(", ") || "command-center";
    repairBox('<b>' + CORE.esc(t("wRepairFirst")) + " · " + CORE.esc(t("wRepairFailN", { n: failed.length })) + "</b>" +
      "<ul>" + failed.map(function (c) { return "<li>❌ " + CORE.esc(c.name) + " · " + CORE.esc(c.detail) + "</li>"; }).join("") + "</ul>" +
      '<div class="rb-2nd">🛠 ' + CORE.esc(t("wRepairSecondRun")) + "</div>");
    pushLog(t("wRepairSecondRun"), "gold");
    return fetchJson(api("/api/captain/escalate"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        symptom: symptom,
        checks: checks,
        tries: state.failStreak,
        kind: "command-center",
        page: location.pathname,
        version: C.version || "",
        ua: navigator.userAgent
      })
    }).then(function (r) {
      if (!r.ok || !r.body || !r.body.ok) {
        pushLog(t("wRepairSecondFail"), "bad");
        repairBox('<b>' + CORE.esc(t("wRepairSecond")) + '</b><p class="bubble-err">' + CORE.esc(t("wRepairSecondFail")) + "</p>");
        return;
      }
      var id = r.body.id;
      pushLog(t("wRepairSecondOk", { id: id }), "gold");
      repairBox('<b>' + CORE.esc(t("wRepairFirst")) + " · " + CORE.esc(t("wRepairFailN", { n: failed.length })) + "</b>" +
        '<div class="rb-2nd">🛠 ' + CORE.esc(t("wRepairSecond")) + " · " + CORE.esc(t("wRepairTicket", { id: id })) +
        "<br>" + CORE.esc(t("wRepairSecondNote")) + "</div>");
      pollTicket(id);
    }).catch(function () {
      pushLog(t("wRepairSecondFail"), "bad");
    });
  }

  function pollTicket(id) {
    var tries = 0;
    var timer = setInterval(function () {
      tries += 1;
      if (tries > 30) { clearInterval(timer); return; }
      fetchJson(api("/api/captain/escalate/status?id=" + encodeURIComponent(id))).then(function (r) {
        if (!r.ok || !r.body || !r.body.ok) return;
        if (r.body.status === "done") {
          clearInterval(timer);
          pushLog(t("wRepairDone2") + (r.body.note ? " · " + r.body.note : ""), "ok");
          CORE.toast(t("wRepairDone2"), "ok");
          repairBox('<b>' + CORE.esc(t("wRepairDone2")) + "</b>" +
            (r.body.note ? '<div class="rb-2nd">' + CORE.esc(r.body.note) + "</div>" : ""));
          refresh();
        }
      }).catch(function () {});
    }, 20000);
  }

  function selfRepair() {
    if (state.repairing) return;
    state.repairing = true;
    var btn = $("selfRepair");
    if (btn) btn.disabled = true;
    /* ② 감시 큐 접수는 1차 수리와 동시에 — 결과를 기다리지 않는다(피클이 바로 본다) */
    var ticket = openTicket(t("wRepairBtnTicket"));
    firstPass().then(function (res) {
      state.lastRepair = Date.now();
      return ticket.then(function (tk) {
        if (!res.ok) {
          /* 1차 실패 → 큐는 pending 유지(사유·검사 결과를 붙인다) + 2차 심층 복구 요청 */
          return closeTicket(tk, false, res.checks, res.sec).then(function () {
            if (tk) state.ticket = tk;      /* 2차 접수 시 같은 건에 이어 붙인다 */
            return escalate(res.checks, res.sec);
          });
        }
        CORE.toast(t("wRepairPass"), "ok");
        return closeTicket(tk, true, res.checks, res.sec);
      });
    }).finally(function () {
      state.repairing = false;
      if (btn) btn.disabled = false;
    });
  }

  /* 24시간 자동 감시 — 60초마다 조용히 1차 진단, 두 번 연속 못 고치면 2차로 넘긴다 */
  function watchTick() {
    if (!state.watch || state.repairing) return;
    if (document.hidden) return;
    firstPass().then(function (res) {
      state.lastRepair = Date.now();
      if (!res.ok && state.failStreak >= 2) escalate(res.checks, res.sec);
    });
  }

  function bindWatch() {
    var b = $("repairAuto");
    if (!b) return;
    try { state.watch = localStorage.getItem(K_WATCH) !== "0"; } catch (e) {}
    paintWatch();
    b.addEventListener("click", function () {
      state.watch = !state.watch;
      try { localStorage.setItem(K_WATCH, state.watch ? "1" : "0"); } catch (e) {}
      paintWatch();
      pushLog(state.watch ? t("wWatchOnLog") : t("wWatchOffLog"), "gold");
    });
    setInterval(function () { if (state.watch) watchTick(); }, 60000);
  }

  /* 🏆 공모전 집중 모드 (2026-12-16 #43238·#43256·#43281·#43292)
     data/focus-mode.json 의 contest_only=true 이면 AI 커맨드센터(24시간 루프)의 기본 일감을
     '공모전 출품 패키지'로 세팅하고, 지휘실 위에 배너를 띄운다. 파일이 없거나 꺼져 있으면 아무것도 안 한다. */
  var FOCUS_TEXT = {
    ko: "공모전 출품 패키지를 매 회차 1건씩 만들어 대표 확인 목록에 올려줘. 목표는 무조건 1등 — 허접한 초안·일반론·추상적 미사여구·자리표시 금지, 주최 측 심사 배점표·요강·실제 근거에 맞춘 최상급 프리미엄 퀄리티만 통과. 100점 미만이면 승인대기로 올리지 말고 다시 써. ① 새 국내·전세계 공모전 후보 3건 발굴(참가비 0원·저작권 비양도·생성형 AI 허용·개인 참여 가능) ② 통과한 1건은 요강 대조 → 배점표 항목별 1:1 대응표 → 실제 근거 붙인 최상급 본문 → 0원 예산 → 마감 역산 일정까지 완성 ③ 제출은 절대 하지 말고 '승인 대기'로만 남겨. 확인 못 한 마감·상금은 '확인 필요'로 표시.",
    en: "Produce one contest entry package each round and leave it in the owner approval list. Target 1st place only — premium quality only, zero generic filler: no sloppy drafts, vague praise or placeholders; match the host's scoring rubric, brief and real evidence 1:1. Below 100/100, never mark it 'awaiting approval' — rewrite first. (1) find 3 new domestic/global contests (free entry, no rights transfer, generative AI allowed, individuals eligible) (2) take one that passes and finish it: brief check, 1:1 scoring table, evidence-backed premium text, zero-cost budget, deadline-back schedule (3) never submit — stop at 'awaiting approval'. Mark unverified deadlines and prizes as 'needs checking'.",
    ja: "毎回1件、コンテスト出品パッケージを作り代表確認リストに入れてください。目標は1位のみ — 雑な下書き・一般論・抽象的な美辞麗句・プレースホルダー禁止、主催者の審査配点表・要項・実際の根拠に1:1で応えた最高級プレミアム品質のみ通過。100点未満は承認待ちに上げず書き直す。①新しい国内・世界の公募候補を3件発掘(参加費0円・著作権非譲渡・生成AI可・個人参加可) ②通過した1件は要項照合→配点表1:1対応→実際の根拠を付けた最高級本文→0円予算→締切逆算日程まで完成 ③提出は絶対にせず「承認待ち」で止める。未確認の締切・賞金は「要確認」。",
    zh: "每轮做出1份参赛作品包并放入代表确认清单。目标只有第一名 — 禁止敷衍草稿、泛泛之谈、抽象套话、占位符，必须严格1:1对应主办方评分表、征稿要求与实际依据，只有最高级优质内容才能通过。低于100分不得放入「等待批准」，先重写。①发掘3个新的国内/全球征稿(免费、版权不转让、允许生成式AI、个人可参加) ②通过的一件完成:要项对照→评分表1:1对应表→有实际依据的最高级正文→零预算→按截止日倒排 ③绝不提交,停在「等待批准」。未确认的截止日与奖金标「需确认」。",
    es: "Prepara un paquete de concurso por ronda y déjalo en la lista de aprobación. Objetivo: solo el 1er puesto — calidad premium únicamente, cero relleno genérico: sin borradores descuidados, elogios vagos ni marcadores; corresponde 1:1 con la rúbrica, las bases y la evidencia real. Por debajo de 100/100 no lo pases a «pendiente de aprobación»: reescríbelo primero. (1) busca 3 concursos nuevos (entrada gratis, sin cesión de derechos, IA generativa permitida, personas individuales) (2) elige uno que pase y complétalo: bases, tabla de puntuación 1:1, texto premium con evidencia, presupuesto cero, calendario inverso (3) nunca envíes: termina en «pendiente de aprobación». Marca lo no verificado como «por comprobar».",
    fr: "Préparez un dossier de candidature par cycle et laissez-le dans la liste de validation. Objectif : uniquement la 1re place — qualité premium uniquement, zéro remplissage générique : pas de brouillon bâclé, d'éloges vagues ni de marqueurs ; correspondance 1:1 avec la grille de notation, le règlement et des preuves réelles. En dessous de 100/100, ne le mettez pas en « en attente de validation » : réécrivez d'abord. (1) trouvez 3 concours nouveaux (gratuit, sans cession de droits, IA générative autorisée, candidats individuels) (2) retenez-en un et terminez-le : règlement, tableau de notation 1:1, texte premium argumenté, budget zéro, rétroplanning (3) n'envoyez jamais : arrêtez à « en attente de validation ». Marquez « à vérifier » ce qui n'est pas confirmé.",
    de: "Erstelle pro Runde ein Wettbewerbs-Paket und lege es in die Freigabeliste. Ziel: nur der 1. Platz — ausschließlich Premium-Qualität, null generischer Füllstoff: keine schlampigen Entwürfe, vagen Lobhudeleien oder Platzhalter; 1:1 passend zu Bewertungsraster, Ausschreibung und echten Belegen. Unter 100/100 niemals als „wartet auf Freigabe“ ablegen — zuerst neu schreiben. (1) finde 3 neue Wettbewerbe (kostenlos, keine Rechteabtretung, generative KI erlaubt, Einzelpersonen) (2) wähle einen und stelle ihn fertig: Ausschreibung, 1:1-Bewertungstabelle, belegter Premium-Text, Null-Budget, rückwärts gerechneter Zeitplan (3) niemals einreichen — bei „wartet auf Freigabe“ stoppen. Ungeprüftes als „zu prüfen“ markieren."
  };

  function focusLang() {
    var l = (global.CPT_CONFIG && global.CPT_CONFIG.lang) || (global.CPT_I18N && global.CPT_I18N.lang) || "ko";
    return FOCUS_TEXT[l] ? l : "ko";
  }

  function applyFocusMode() {
    var url = "data/focus-mode.json?t=" + Date.now();
    fetch(url, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (f) {
      if (!f || f.contest_only !== true) return;
      var panel = $("panelOps");
      if (panel && !$("cmdFocus")) {
        var box = document.createElement("div");
        box.id = "cmdFocus";
        box.className = "cmd-focus";
        box.style.cssText = "margin:12px 0;padding:10px 14px;border-radius:12px;" +
          "background:linear-gradient(90deg,rgba(255,190,80,.18),rgba(255,92,114,.10));" +
          "border:1px solid rgba(255,190,80,.42);font-size:12.5px;line-height:1.5;color:#FFE0B0";
        box.innerHTML = "🏆 <b>공모전 집중 모드 가동 중</b> — 24시간 루프의 기본 일감이 공모전 출품 패키지입니다. " +
          "<b>목표는 무조건 1등</b> — 허접한 초안·일반론·추상적 미사여구·자리표시 금지, 심사 배점표·요강·실제 근거에 맞춘 최상급 프리미엄 퀄리티만 통과(100점 미만은 승인대기로 올리지 않습니다). " +
          "제출·발송·게시는 대표 승인 뒤에만 합니다(자동 0건).";
        var form = $("cmdForm");
        if (form && form.parentNode) form.parentNode.insertBefore(box, form);
        else panel.insertBefore(box, panel.firstChild);
      }
      var ta = $("cmdInput");
      if (ta && !ta.value.trim()) ta.value = FOCUS_TEXT[focusLang()]();
    }).catch(function () { /* 파일이 없으면 평소 화면 그대로 */ });
  }

  function paintEvery() {
    var sel = $("cmdEvery");
    if (!sel) return;
    var cur = sel.value || "60";
    sel.innerHTML = EVERY.map(function (n) {
      return '<option value="' + n + '"' + (String(n) === String(cur) ? " selected" : "") + ">" + CORE.esc(t("wCmdEveryOpt", { n: n })) + "</option>";
    }).join("");
  }

  function paintWatch() {
    var b = $("repairAuto");
    if (!b) return;
    b.setAttribute("aria-pressed", state.watch ? "true" : "false");
    b.textContent = state.watch ? t("wWatchOn") : t("wWatchOff");
  }

  /* ── 초기화 ───────────────────────────────────────────── */
  function bind() {
    state.key = loopKey();
    /* 🔗 내 계정 연동(js/accounts.js) — 기기 열쇠가 생긴 순간을 알려 24시간 업무를 바로 기기에 백업한다 */
    try { document.dispatchEvent(new CustomEvent("cpt:loopkey", { detail: { key: state.key } })); } catch (e) {}
    global.addEventListener("cpt:vip", function () { try { refresh(true); } catch (e) {} });
    document.addEventListener("cpt:auth", function () { try { refresh(true); } catch (e) {} });
    /* 계정의 24시간 업무 열쇠가 도착하면(로그인·/me) 그 열쇠로 현황판을 즉시 다시 그린다 (#46243 실측에서 발견) */
    document.addEventListener("cpt:loopkey", function (e) {
      var k = (e.detail && e.detail.key) || "";
      if (k && k !== state.key) { state.key = k; try { refresh(true); } catch (e2) {} }
    });
    var form = $("cmdForm");
    if (form) form.addEventListener("submit", function (e) { e.preventDefault(); registerJob(); });
    var p = $("cmdPlan");
    if (p) p.hidden = true;
    var pb = $("cmdPlanBtn");
    if (pb) pb.addEventListener("click", plan);
    var rb = $("cmdRunBtn");
    if (rb) rb.addEventListener("click", function (e) { e.preventDefault(); registerJob(); });
    var sr = $("selfRepair");
    if (sr) sr.addEventListener("click", selfRepair);
    paintEvery();
    applyFocusMode();
    bindWatch();
    setInterval(paintClock, 1000);
    paintClock();
    document.addEventListener("cpt:lang", function () {
      paintWatch();
      paintEvery();
      paintKpi();
      paintJobs();
      paintLog();
    });
    global.addEventListener("cpt:screen", function (e) {
      if (e.detail && e.detail.screen === "ops") refresh(true);
    });
    var ta = $("cmdInput");
    if (ta) ta.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); plan(); }
    });
    refresh();
    setInterval(function () { if (!document.hidden) refresh(); }, 12000);
    /* i18n 이 언어를 확정한 뒤에 그린다(첫 프레임이 영어로 남지 않게) */
    setTimeout(function () { paintEvery(); pushLog(t("wCmdLogReady"), "ok"); }, 320);
  }

  function init() {
    if (!$("panelOps")) return;
    bind();
  }

  global.CPT_CMD = {
    refresh: refresh,
    plan: plan,
    register: registerJob,
    repair: selfRepair,
    firstPass: firstPass,
    escalate: escalate,
    state: function () { return state; }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})(window);
