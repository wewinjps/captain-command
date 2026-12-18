/* Captain AI — 🧠 GPT 독립 Brain v2 (2026-12-18)
 *
 *  · "GPT Brain에게 분석시켜 …" / "Pickle과 GPT 둘 다 분석" / "둘이 토론해서 최종 결론" /
 *    "GPT Brain으로 오류 원인 찾아서 수정안 만들어" 명령을 감지해 /api/captain/gpt-brain/run 으로 보낸다.
 *  · 6 API 만 쓴다: POST /run · GET /status · GET /runs · POST /judge · GET|POST /patch · GET|POST /settings
 *  · 이 파일은 API 키를 아예 다루지 않는다(Byok 연결은 openai-brain.js 그대로). localStorage·sessionStorage 저장 0건.
 *    기존 회원 세션 토큰(CPT_AUTH)·관리자 세션(CPT_ADMIN_HDR)만 헤더에 싣는다(판정은 서버).
 *  · async:true 로 보내고 /runs?id= 를 1.2초마다 폴링해 단계(🧭→🔒→🐍→🤖→⚔️→⚖️)를 실시간으로 그린다.
 */
(function (global) {
  "use strict";

  var C = global.CPT_CONFIG || {};
  var API = "/api/captain/gpt-brain";
  var POLL_MS = 1200;

  var ICON = {
    planner: "🧭", isolation: "🔒", pickle: "🐍", gpt: "🤖", gpt_verify: "🤖", open_packet: "📦",
    cross_judge: "⚔️", attack: "🧨", counter: "✍️", verifier: "🔍", synthesizer: "✍️",
    meta_judge: "⚖️", degrade: "⚠️", deadline: "⏱️", auto_repair: "🔧", classify: "🧭"
  };

  function base() { return (((C.live && C.live.base) || "https://donjul-api.onrender.com")).replace(/\/$/, ""); }
  function token() { try { return (global.CPT_AUTH && global.CPT_AUTH.token) ? global.CPT_AUTH.token() : ""; } catch (e) { return ""; } }

  function headers() {
    var h = { "Content-Type": "application/json" };
    if (C.api && C.api.token) h["X-Proxy-Token"] = C.api.token;
    var tk = token();
    if (tk) h["Authorization"] = "Bearer " + tk;
    try { if (global.CPT_ADMIN_HDR) h = global.CPT_ADMIN_HDR.add(h); } catch (e) {}
    return h;
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }

  function req(method, path, body, raw) {
    var opt = { method: method, headers: headers(), cache: "no-store" };
    if (body != null) opt.body = JSON.stringify(body);
    return fetch(base() + API + path, opt).then(function (r) {
      if (raw) return r.text().then(function (t) { return { status: r.status, text: t }; });
      return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j }; });
    }).catch(function () { return { status: 0, body: { ok: false, code: "network", error: "연결 실패" } }; });
  }

  /* ── 명령 감지 · 파싱 (서버 planner.parse_command 와 같은 규칙, 최종 판정은 서버) ── */
  var CMD_RE = /(GPT\s*Brain|GPT\s*브레인|둘\s*다\s*(분석|검토|비교|판단)|둘다\s*(분석|검토)|둘이\s*토론|서로\s*토론|두\s*두뇌|교차\s*검증)/i;

  function isCommand(text) {
    var s = String(text || "").trim();
    return s.length >= 4 && s.length <= 1500 && CMD_RE.test(s);
  }

  function parseCommand(text) {
    var s = String(text || "").trim();
    var out = { is_command: false, mode: "auto", goal: s };
    if (!s) return out;
    if (isCommand(s)) out.is_command = true;
    if (/(GPT\s*Brain|GPT\s*브레인)/i.test(s) && /(오류|원인|수정안|고쳐|패치|repair)/i.test(s)) {
      out.mode = "repair";
    } else if (/(둘\s*다|둘다|두\s*두뇌|교차\s*검증)/i.test(s)) {
      out.mode = "dual";
    } else if (/(토론|debate)/i.test(s)) {
      out.mode = "debate";
    } else if (/(GPT\s*Brain|GPT\s*브레인)/i.test(s) && /(분석|판단|생각|물어|에게|한테)/i.test(s)) {
      out.mode = "gpt_only";
    }
    out.goal = s.replace(/^(?:GPT\s*Brain|GPT\s*브레인)[^\s]*\s*(?:에게|으로|한테)?\s*/i, "")
      .replace(/^(?:Pickle\s*과|Pickle\s*하고)?\s*(?:GPT\s*Brain)?\s*(?:둘\s*다|둘다)?\s*(?:에게|으로)?\s*/i, "")
      .replace(/^(?:둘이|서로)\s*토론해서\s*(?:최종\s*결론\s*내|결론\s*내)?\s*/i, "")
      .replace(/^(?:분석시켜|분석해|판단해)\s*/i, "").replace(/^[\s:,-]+/, "").trim() || s;
    return out;
  }

  /* ── 단계 렌더 ─────────────────────────────────────────────────── */
  function mapSteps(steps) {
    return (steps || []).map(function (s, i) {
      return { n: s.n || i + 1, tool: s.tool || "", label: s.label || s.tool || "",
               ok: !!s.ok, ms: s.ms || 0, note: s.note || "", at: s.at || "" };
    });
  }

  function stepsHtml(steps) {
    var rows = mapSteps(steps);
    if (!rows.length) return "";
    return '<div class="agx-steps gb-steps">' + rows.map(function (s) {
      var ic = ICON[s.tool] || "•";
      return '<div class="agx-step ' + (s.ok ? "ok" : "bad") + '"><span class="agx-ic">' + ic + "</span>" +
        '<span class="agx-lb">' + esc(s.label || s.tool) + "</span>" +
        (s.note ? '<span class="agx-nt">' + esc(String(s.note).slice(0, 140)) + "</span>" : "") +
        '<span class="agx-ms">' + (s.ok ? "✓" : "✕") + "</span></div>";
    }).join("") + "</div>";
  }

  function brainBadge(b) {
    var v = String(b || "none");
    if (v === "openai") return "🤖 Brain B: OpenAI";
    if (v === "free_fallback") return "🤖 Brain B: 무료 폴백";
    return "🤖 Brain B: 없음(Pickle 단독)";
  }

  function delay(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }

  /* ── 실행: POST /run(async) → GET /runs?id= 폴링 ─────────────────── */
  function run(opts) {
    opts = opts || {};
    var instruction = String(opts.instruction || "").slice(0, 4000);
    var pc = parseCommand(instruction);
    var stop = false;
    var api = { stop: function () { stop = true; } };
    var body = { command: instruction, goal: pc.goal || instruction, mode: pc.mode || "auto", async: true };
    var p = req("POST", "/run", body).then(function (r) {
      var b = r.body || {};
      if (r.status === 401) { var e1 = new Error("login"); e1.code = "login"; throw e1; }
      if (r.status === 402) { var e2 = new Error(b.error || "paywall"); e2.code = "paywall"; throw e2; }
      if (r.status === 403) { var e3 = new Error(b.error || "gate"); e3.code = "gate"; throw e3; }
      if (r.status === 503 || r.status === 429 || r.status === 409) {
        var e5 = new Error(b.error || "잠시 뒤 다시 시도해 주세요."); e5.code = b.code || "busy"; throw e5;
      }
      if ((r.status !== 200 && r.status !== 202) || !b.run_id) {
        var e4 = new Error(b.error || "gpt_brain_unavailable"); e4.code = b.code || "unavailable"; throw e4;
      }
      var runId = b.run_id;
      var deadline = Date.now() + (opts.timeoutMs || 200000);
      var lastN = -1;
      function finish(tree, row, st) {
        var steps = mapSteps((tree && tree.steps) || []);
        var out = {
          ok: st === "COMPLETED", status: (st === "COMPLETED" ? "done" : st === "PAUSED_RAM" ? "needs_input" : "failed"),
          task_id: runId, run_id: runId, engine: "gpt_brain", steps: steps,
          reply: (row && row.final_text) || "", final_text: (row && row.final_text) || "",
          winner: ((tree && tree.decision) || {}).winner || "", score: row && row.score,
          confidence: row && row.confidence, brain_b: row && row.brain_b,
          degraded: !!(row && row.degraded), paid: !!(row && row.paid), cost_usd: (row && row.cost_usd) || 0,
          calls: row && row.calls_json, isolation: row && row.isolation, tree: tree,
          next_action: st === "PAUSED_RAM" ? { type: "resume", run_id: runId } : { type: "none" },
          sources: [], artifacts: [], screenshots: []
        };
        if (opts.onStep) { try { opts.onStep(out); } catch (e) {} }
        return out;
      }
      function tick() {
        if (stop) { var es = new Error("abort"); es.code = "abort"; throw es; }
        if (Date.now() > deadline) { var et = new Error("timeout"); et.code = "timeout"; throw et; }
        return req("GET", "/runs?id=" + encodeURIComponent(runId)).then(function (g) {
          var d = g.body || {};
          var row = d.run || {};
          var tree = d.tree || {};
          var st = String(row.status || "RUNNING");
          var steps = mapSteps(tree.steps || []);
          if (steps.length !== lastN) {
            lastN = steps.length;
            if (opts.onStep) { try { opts.onStep({ status: "running", run_id: runId, steps: steps, tree: tree, row: row }); } catch (e) {} }
          }
          if (st === "RUNNING") return delay(POLL_MS).then(tick);
          return finish(tree, row, st);
        });
      }
      return tick();
    });
    p.cancel = api.stop;
    return p;
  }

  function status() { return req("GET", "/status").then(function (r) { return r.body || {}; }); }
  function runs(q) {
    var qs = [];
    if (q && q.id) qs.push("id=" + encodeURIComponent(q.id));
    if (q && q.limit) qs.push("limit=" + encodeURIComponent(q.limit));
    if (q && q.status) qs.push("status=" + encodeURIComponent(q.status));
    return req("GET", "/runs" + (qs.length ? "?" + qs.join("&") : "")).then(function (r) { return r.body || {}; });
  }
  function judge(payload) { return req("POST", "/judge", payload || {}).then(function (r) { return r.body || {}; }); }
  function settings(body) {
    if (body) return req("POST", "/settings", body).then(function (r) { return r.body || {}; });
    return req("GET", "/settings").then(function (r) { return r.body || {}; });
  }
  function resumeRun(runId) { return req("POST", "/run", { action: "resume", run_id: runId }).then(function (r) { return r.body || {}; }); }
  function cancelRun(runId) { return req("POST", "/run", { action: "cancel", run_id: runId }).then(function (r) { return r.body || {}; }); }

  global.CPT_GPTBRAIN = {
    isCommand: isCommand, parseCommand: parseCommand, run: run, status: status, runs: runs,
    judge: judge, settings: settings, resumeRun: resumeRun, cancelRun: cancelRun,
    stepsHtml: stepsHtml, brainBadge: brainBadge, req: req, base: base, headers: headers, esc: esc, ICON: ICON
  };
})(window);
