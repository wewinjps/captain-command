/* Captain AI — 🧠 GPT 독립 Brain 관리자 패널 (2026-12-18 · owner_admin 전용)
 *
 *  · 상태: GET /status — 3중 비용 차단(GLOBAL·TENANT·TASK) · OPENAI_LOCK · 무료 Registry · RAM Guard
 *  · 실행 기록: GET /runs · ?id= — 두뇌 결과·교차심판·단계
 *  · 수리 제안(Patch): GET|POST /patch — diagnose/import/risk/sandbox/approve/apply/reject/rollback/export
 *  · 승인(approve) 응답의 1회용 authorization 은 메모리에만 잠깐 들고 적용(apply) 시 1회 사용 후 버린다.
 *    localStorage·sessionStorage·로그 저장 0건. 이 파일은 API 키를 다루지 않는다.
 *  · 관리자 판정은 전부 서버가 한다(회원 403 admin_only). 이 패널은 화면만 그린다.
 */
(function (global) {
  "use strict";

  var SEC_ID = "gptBrainAdminSec";
  var S = { status: null, runs: [], run: null, patches: [], patch: null, token: "", diffText: "", msg: "", err: "", busy: false, settings: null,
            bridgeTokens: [], bridgeToken: "", bridgeTokenId: "" };

  function GB() { return global.CPT_GPTBRAIN || null; }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function $(id) { return document.getElementById(id); }
  function req(method, path, body, raw) {
    var g = GB();
    if (g) return g.req(method, path, body, raw);
    return Promise.resolve({ status: 0, body: {} });
  }
  function badge(on, text, color) {
    var bg = on ? (color || "#0f7b3f") : "#5b6470";
    return '<span style="display:inline-block;padding:2px 8px;border-radius:999px;background:' + bg +
      ';color:#fff;font-size:11px;font-weight:700">' + esc(text) + "</span>";
  }
  function fmtTime(s) { return String(s || "").replace("T", " ").slice(0, 16); }

  /* ── 🔗 ChatGPT 앱 읽기 전용 브리지 (2026-12-18 · #48793) ── */
  function bridgeBase() {
    var g = GB();
    var b = (g && g.base) ? g.base() : "https://donjul-api.onrender.com";
    return String(b || "").replace(/\/$/, "") + "/api/captain/chatgpt-bridge";
  }
  function bridgeOpenapiUrl() { return bridgeBase() + "/openapi.json"; }
  function bridgeReq(method, path, body) {
    var g = GB();
    var opt = { method: method, cache: "no-store",
                headers: (g && g.headers) ? g.headers() : { "Content-Type": "application/json" } };
    if (body != null) opt.body = JSON.stringify(body);
    return fetch(bridgeBase() + path, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j }; });
    }).catch(function () { return { status: 0, body: { ok: false, error: "연결 실패" } }; });
  }
  function refreshBridge() {
    return bridgeReq("GET", "/admin/tokens").then(function (r) {
      var j = r.body || {};
      if (r.status === 200 && j.ok) S.bridgeTokens = j.tokens || [];
      return r;
    });
  }
  function copyText(val) {
    try { if (navigator.clipboard && val) { navigator.clipboard.writeText(val); return true; } } catch (e) {}
    try {
      var ta = document.createElement("textarea");
      ta.value = val; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select(); document.execCommand("copy"); document.body.removeChild(ta);
      return true;
    } catch (e2) { return false; }
  }

  function html() {
    var st = S.status || {};
    var bb = st.brain_b || {};
    var lk = bb.openai_lock || {};
    var cg = st.cost_governors || {};
    var ram = st.ram || {};
    var fr = st.free_registry || {};
    var lim = st.limits || {};
    var u = [];
    u.push('<section id="' + SEC_ID + '" class="auto-sec wide" style="margin-top:14px">');
    u.push('<h3><span aria-hidden="true">🧠</span> GPT 독립 Brain ' +
      badge(!!st.enabled, st.enabled === false ? "꺼짐" : "켜짐") + " " +
      badge(!lk.locked, lk.locked ? "OPENAI_LOCK" : "LOCK 없음", lk.locked ? "#c62828" : "#0f7b3f") + " " +
      badge(!!cg.effective, cg.effective ? "유료 OpenAI 가능" : "무료 폴백 모드") +
      ' <span style="font-size:11px;opacity:.6">' + esc(st.build || "") + "</span></h3>");
    u.push('<p class="auto-note">Pickle 과 별개로 판단하는 두 번째 두뇌입니다. 유료 OpenAI 호출은 <b>GLOBAL(OPENAI_ENABLED) → TENANT → TASK</b> 세 관문을 모두 통과해야만 나가며, 기본 전부 꺼짐·하루 한도 0원입니다. GPT Brain 은 패치 <b>제안</b>까지만 하고, 적용은 사람 승인 + 1회용 토큰 + <code>GPT_PATCH_APPLY=1</code> 일 때만 됩니다.</p>');

    /* 상태 요약 */
    u.push('<div class="auto-grid" style="gap:8px;font-size:13px;line-height:1.7">');
    u.push("<div><b>Brain B</b>: " + esc(bb.provider || "") + " / " + esc(bb.model || "") + " · " +
      badge(!!bb.openai_connected, bb.openai_connected ? "키 연결됨" : "키 미연결") + "</div>");
    u.push("<div><b>비용 관문</b>: GLOBAL " + (cg.global_openai_enabled ? "ON" : "OFF") + " · TENANT " +
      (cg.tenant_openai_enabled ? "ON" : "OFF") + " · TASK 기본 OFF · 한도 $" + esc(cg.daily_cost_limit_usd || 0) +
      " · 오늘 $" + esc(cg.cost_today_usd || 0) + (cg.blocked_by ? " · <b>막힘: " + esc(cg.blocked_by) + "</b>" : "") + "</div>");
    u.push("<div><b>무료 Registry</b>: " + esc(fr.count || 0) + "개 · 최선 " +
      esc((fr.best_candidate && (fr.best_candidate.provider_id + "/" + fr.best_candidate.model)) || "—") +
      " · 상위3 " + esc((fr.top3 || []).map(function (x) { return x.provider_id + "/" + x.model + "(" + x.score + ")"; }).join(", ") || "—") + "</div>");
    u.push("<div><b>RAM Guard</b>: " + esc(ram.mode || "") + " · " + esc(ram.pct || 0) + "% · level " + esc(ram.level || 0) +
      " · 새 실행 " + (ram.allow_new_run ? "허용" : "거부") + "</div>");
    u.push("<div><b>오늘 실행</b>: " + esc(lim.used_today || 0) + " / " + esc(lim.daily_call_limit || 0) + "회</div>");
    if (lk.locked) {
      u.push("<div style='color:#c62828'><b>OPENAI_LOCK</b>: " + esc(lk.kind || "") + " · " + esc(lk.reason || "") +
        " · 잠금 " + esc(fmtTime(lk.locked_at)) + " · 재검증 가능 " + esc(fmtTime(lk.recheck_after)) +
        (lk.recheck_due ? " (지금 재검증 가능 — 자동 해제 아님)" : "") + "</div>");
    }
    u.push("</div>");

    /* 버튼 */
    u.push('<div class="auto-row" style="gap:8px;flex-wrap:wrap">' +
      '<button class="btn btn-sm" type="button" id="gbRefresh">🔄 새로고침</button>' +
      '<button class="btn btn-ghost btn-sm" type="button" id="gbRecheck">🔁 OpenAI 재검증(1회 probe)</button>' +
      '<button class="btn btn-ghost btn-sm" type="button" id="gbUnlock">🔓 관리자 정상 확인 해제</button>' +
      "</div>");

    /* 설정 */
    var s = S.settings || {};
    u.push('<h4 style="margin:14px 0 6px">설정 (유료 개방은 PAID_ON 확인 필요)</h4>');
    u.push('<div class="auto-grid" style="gap:8px">' +
      '<div class="auto-row"><label for="gbTenantPaid">TENANT 유료 스위치</label><select id="gbTenantPaid" style="width:120px">' +
      '<option value="0"' + (s.tenant_openai_enabled ? "" : " selected") + '>OFF</option>' +
      '<option value="1"' + (s.tenant_openai_enabled ? " selected" : "") + ">ON</option></select></div>" +
      '<div class="auto-row"><label for="gbCostLimit">하루 유료 한도 (USD, ≤50)</label><input id="gbCostLimit" type="number" step="0.01" min="0" max="50" value="' + esc(s.daily_cost_limit_usd == null ? 0 : s.daily_cost_limit_usd) + '" style="width:100px"></div>' +
      '<div class="auto-row"><label for="gbCallLimit">하루 실행 상한</label><input id="gbCallLimit" type="number" min="1" max="500" value="' + esc(s.daily_call_limit || 40) + '" style="width:90px"></div>' +
      '<div class="auto-row"><label for="gbModel">OpenAI 모델(계정 설정)</label><input id="gbModel" type="text" placeholder="(비우면 기본값)" value="' + esc(s.openai_model || "") + '" style="width:200px"></div>' +
      '<div class="auto-row"><label for="gbConfirmPaid">유료 개방 확인</label><input id="gbConfirmPaid" type="text" placeholder="PAID_ON" style="width:120px"></div>' +
      "</div>");
    u.push('<div class="auto-row"><button class="btn btn-sm" type="button" id="gbSaveSettings">설정 저장</button></div>');

    /* 실행 기록 */
    u.push('<h4 style="margin:14px 0 6px">최근 실행 ' + badge(S.runs.length > 0, String(S.runs.length) + "건") + "</h4>");
    u.push('<div id="gbRuns" style="font-size:12px;line-height:1.7">' + (S.runs.length ? S.runs.map(function (r) {
      return '<div><a href="#" data-gbrun="' + esc(r.id) + '">' + esc(r.id.slice(-8)) + "</a> · " + esc(r.mode) + " · " +
        esc(r.band || "") + " · " + esc(r.status) + " · " + esc(r.winner || "") + " · " + esc(r.brain_b || "") +
        " · $" + esc(r.cost_usd || 0) + " · " + esc(fmtTime(r.created_at)) + "</div>";
    }).join("") : '<div class="auto-note">아직 실행 기록이 없습니다.</div>') + "</div>");
    if (S.run) {
      var rr = S.run.run || {};
      var tr = S.run.tree || {};
      u.push('<div style="border:1px solid #d8dde5;border-radius:8px;padding:8px;margin-top:6px;font-size:12px">' +
        "<b>실행 " + esc(rr.id || "") + "</b> · " + esc(rr.status) + " · band " + esc(rr.band) + " · winner " +
        esc(((tr.decision || {}).winner) || "") + " · score " + esc(rr.score == null ? "—" : rr.score) + " · brain_b " + esc(rr.brain_b) +
        " · paid " + esc(!!rr.paid) + " · $" + esc(rr.cost_usd || 0) +
        '<div class="auto-note" style="white-space:pre-wrap;max-height:180px;overflow:auto">' + esc(rr.final_text || "") + "</div>" +
        '<div class="auto-note">단계: ' + esc((tr.steps || []).map(function (x) { return (x.ok ? "✓" : "✕") + x.label; }).join(" → ")) + "</div></div>");
    }

    /* 🔗 ChatGPT 앱 읽기 전용 브리지 */
    u.push('<h4 style="margin:14px 0 6px">🔗 폰 ChatGPT 앱 연동 (읽기 전용 브리지)</h4>');
    u.push('<div class="auto-note">폰 ChatGPT 앱 → <b>GPT 탐색 → 만들기(Configure) → Actions → Import from URL</b> 에 아래 주소를 넣고, 인증은 <b>API Key · Auth Type Bearer</b> 에 이 패널에서 발급한 토큰을 붙여넣습니다. 읽기(GET) 전용이라 코드 수정·승인·설정 변경·금고 열람은 불가능합니다.</div>');
    u.push('<div class="auto-row" style="gap:6px;flex-wrap:wrap"><input id="brUrl" type="text" readonly value="' + esc(bridgeOpenapiUrl()) + '" style="flex:1;min-width:220px;font-size:12px"><button class="btn btn-ghost btn-sm" type="button" id="brCopyUrl">📋 주소 복사</button></div>');
    u.push('<div class="auto-row" style="gap:6px;flex-wrap:wrap"><input id="brLabel" type="text" placeholder="토큰 이름 (예: 폰 ChatGPT)" style="width:170px"><button class="btn btn-sm" type="button" id="brIssue">🔑 토큰 발급</button><button class="btn btn-ghost btn-sm" type="button" id="brRefresh">🔄 목록</button></div>');
    if (S.bridgeToken) {
      u.push('<div style="border:1px solid #d8dde5;border-radius:8px;padding:8px;margin-top:6px;font-size:12px">' +
        '<b>새 토큰 (지금 한 번만 표시 — 복사해 두세요)</b>' +
        '<textarea id="brTokenOut" readonly spellcheck="false" style="width:100%;min-height:44px;font-size:12px;margin-top:4px">' + esc(S.bridgeToken) + '</textarea>' +
        '<div class="auto-row" style="gap:6px"><button class="btn btn-sm" type="button" id="brCopyToken">📋 토큰 복사</button></div>' +
        '<div class="auto-note">이 화면을 닫거나 새로고침하면 원문은 다시 보이지 않습니다(서버에는 SHA-256 해시만 저장).</div></div>');
    }
    u.push('<div id="brTokens" style="font-size:12px;line-height:1.7;margin-top:6px">' + (S.bridgeTokens.length ? S.bridgeTokens.map(function (t) {
      return '<div>' + (t.active ? "🟢" : "⚪") + ' ' + esc(t.label || "") + " · " + esc(t.id) + " · " + esc(t.revoked_at ? ("폐기 " + fmtTime(t.revoked_at)) : "활성") +
        (t.last_used_at ? " · 마지막 사용 " + esc(fmtTime(t.last_used_at)) : " · 사용 0회") +
        (t.active ? ' <button class="btn btn-ghost btn-sm" type="button" data-brrevoke="' + esc(t.id) + '">폐기</button>' : "") + "</div>";
    }).join("") : '<div class="auto-note">발급된 브리지 토큰이 없습니다.</div>') + "</div>");

    /* 수리 제안(Patch) */
    u.push('<h4 style="margin:14px 0 6px">🛠 수리 제안(Patch) — 적용은 승인+1회용 토큰 후에만</h4>');
    u.push('<div class="auto-note">unified diff 를 붙여넣고 [가져오기] → [리스크] → [샌드박스] → [승인] → [적용]. 보호 11개 영역(인증·권한·RLS·테넌트격리·API키·금고·과금·결제·운영환경·DB마이그레이션·보안설정)은 CRITICAL — 제안만 남고 적용 불가.</div>');
    u.push('<textarea id="gbDiffIn" spellcheck="false" placeholder="--- a/...&#10;+++ b/...&#10;@@ ..." style="width:100%;min-height:90px;font-family:monospace;font-size:12px">' + esc(S.diffText || "") + "</textarea>");
    u.push('<div class="auto-row" style="gap:8px;flex-wrap:wrap">' +
      '<button class="btn btn-sm" type="button" id="gbImport">📥 가져오기(리스크 평가)</button>' +
      '<button class="btn btn-ghost btn-sm" type="button" id="gbPatchRefresh">🔄 목록 새로고침</button>' +
      "</div>");
    u.push('<div id="gbPatches" style="font-size:12px;line-height:1.7;margin-top:6px">' + (S.patches.length ? S.patches.map(function (p) {
      return '<div><a href="#" data-gbpatch="' + esc(p.id) + '">' + esc(p.id.slice(-8)) + "</a> · " + esc(p.status) + " · " +
        esc(p.risk_level || "") + "(" + esc(p.risk_score) + ") · " + esc(p.files_count) + "파일 +" + esc(p.lines_added) + "/-" + esc(p.lines_removed) +
        " · " + esc(String(p.symptom || "").slice(0, 40)) + " · " + esc(fmtTime(p.created_at)) + "</div>";
    }).join("") : '<div class="auto-note">제안이 없습니다.</div>') + "</div>");
    if (S.patch) {
      var pt = S.patch.patch || {};
      var rk = S.patch.risk || {};
      u.push('<div style="border:1px solid #d8dde5;border-radius:8px;padding:8px;margin-top:6px;font-size:12px">' +
        "<b>" + esc(pt.id) + "</b> · " + esc(pt.status) + " · risk " + esc(rk.level) + " (" + esc(rk.score) + ") · 허용: " +
        esc((S.patch.allowed_actions || []).join(", ") || "없음") +
        '<div class="auto-note">factors: ' + esc(JSON.stringify(rk.factors || {})) + "</div>" +
        '<pre style="max-height:160px;overflow:auto;font-size:11px">' + esc((S.patch.diff || "").slice(0, 4000)) + "</pre>" +
        '<div class="auto-row" style="gap:8px;flex-wrap:wrap">' +
        '<button class="btn btn-ghost btn-sm" type="button" id="gbRisk">🧪 리스크 재평가</button>' +
        '<button class="btn btn-ghost btn-sm" type="button" id="gbSandbox">📦 샌드박스</button>' +
        '<button class="btn btn-sm" type="button" id="gbApprove">✅ 승인(1회용 토큰 발급)</button>' +
        '<button class="btn btn-ghost btn-sm" type="button" id="gbApply">🚀 적용</button>' +
        '<button class="btn btn-ghost btn-sm" type="button" id="gbReject">⛔ 거절</button>' +
        '<button class="btn btn-ghost btn-sm" type="button" id="gbRollback">↩️ 롤백</button>' +
        '<button class="btn btn-ghost btn-sm" type="button" id="gbExport">📋 내보내기(복사)</button>' +
        "</div>" +
        (S.token ? '<div style="color:#b26a00">1회용 authorization 이 메모리에 있습니다(30분·1회용, 새로고침 시 사라짐). 멈추지 말고 바로 [적용]에 쓰세요.</div>' : "") +
        '<textarea id="gbExportOut" readonly spellcheck="false" style="width:100%;min-height:60px;font-size:11px;margin-top:6px" placeholder="내보내기 결과가 여기에 표시됩니다(비밀값 scrub됨)."></textarea>' +
        "</div>");
    }
    if (S.msg) u.push('<p class="auto-note" style="color:#0f7b3f">' + esc(S.msg) + "</p>");
    if (S.err) u.push('<p class="auto-note" style="color:#c62828">' + esc(S.err) + "</p>");
    u.push('<p class="auto-note" style="opacity:.7">🔒 이 패널은 API 키를 다루지 않습니다(localStorage 저장 0건). 승인 토큰은 메모리에만 1회 표시됩니다.</p>');
    u.push("</section>");
    return u.join("");
  }

  function paint() {
    var host = $("gptBrainAdminHost");
    if (!host) return;
    var old = $(SEC_ID);
    if (old) old.remove();
    host.insertAdjacentHTML("beforeend", html());
    bind();
  }

  function setMsg(m, e) { S.msg = m || ""; S.err = e || ""; paint(); }

  function refresh() {
    var jobs = [
      req("GET", "/status").then(function (r) { if (r.body && r.body.ok) S.status = r.body; }),
      req("GET", "/settings").then(function (r) { if (r.body && r.body.ok) S.settings = r.body.settings || {}; }),
      req("GET", "/runs?limit=8").then(function (r) { S.runs = (r.body && r.body.runs) || []; }),
      req("GET", "/patch?limit=10").then(function (r) { if (r.status === 200) S.patches = (r.body && r.body.patches) || []; }),
      refreshBridge()
    ];
    return Promise.all(jobs).then(function () { paint(); });
  }

  function loadRun(id) {
    return req("GET", "/runs?id=" + encodeURIComponent(id)).then(function (r) {
      if (r.body && r.body.ok) { S.run = r.body; setMsg("실행 기록을 불러왔습니다.", ""); }
      else setMsg("", (r.body && r.body.error) || "불러오지 못했습니다.");
    });
  }
  function loadPatch(id) {
    return req("GET", "/patch?id=" + encodeURIComponent(id)).then(function (r) {
      if (r.status === 200 && r.body && r.body.ok) { S.patch = r.body; setMsg("제안을 불러왔습니다.", ""); }
      else setMsg("", (r.body && r.body.error) || "불러오지 못했습니다.");
    });
  }

  function patchAction(action, body) {
    if (S.busy) return;
    S.busy = true;
    var b = Object.assign({ action: action }, body || {});
    return req("POST", "/patch", b).then(function (r) {
      S.busy = false;
      var j = r.body || {};
      if (r.status !== 200 || !j.ok) { setMsg("", j.error || ("실패(" + r.status + ")")); return; }
      if (action === "approve") { S.token = j.authorization || ""; }
      if (action === "apply" || action === "reject" || action === "rollback") { S.token = ""; }
      if (j.proposal_id) S.patch = null;
      setMsg(action + " 완료 · " + (j.status || (j.proposal_id ? j.proposal_id : "")), "");
      return refresh().then(function () { if (j.proposal_id) return loadPatch(j.proposal_id); });
    });
  }

  function saveSettings() {
    var paid = $("gbTenantPaid") ? $("gbTenantPaid").value === "1" : false;
    var cost = Number(($("gbCostLimit") && $("gbCostLimit").value) || 0);
    var body = { daily_call_limit: Number(($("gbCallLimit") && $("gbCallLimit").value) || 40),
                 daily_cost_limit_usd: isFinite(cost) ? cost : 0,
                 tenant_openai_enabled: paid,
                 openai_model: ($("gbModel") && $("gbModel").value || "").trim() };
    var confirm = ($("gbConfirmPaid") && $("gbConfirmPaid").value || "").trim();
    if (paid || body.daily_cost_limit_usd > 0) {
      if (confirm !== "PAID_ON") { setMsg("", "유료 개방에는 확인란에 PAID_ON 을 입력해 주세요."); return; }
      body.confirm = confirm;
    }
    req("POST", "/settings", body).then(function (r) {
      var j = r.body || {};
      if (r.status !== 200 || !j.ok) { setMsg("", j.error || "설정 저장 실패"); return; }
      S.settings = j.settings || S.settings;
      setMsg("설정을 저장했습니다.", "");
    });
  }

  function bind() {
    function on(id, fn) { var el = $(id); if (el) el.onclick = fn; }
    on("gbRefresh", function () { setMsg("", ""); refresh(); });
    on("gbRecheck", function () {
      req("POST", "/settings", { action: "openai_recheck" }).then(function (r) {
        var j = r.body || {};
        if (r.status !== 200 || !j.ok) { setMsg("", j.error || "재검증 불가"); return; }
        setMsg(j.unlocked ? "재검증 성공 — OPENAI_LOCK 해제" : ("재검증 실패 — LOCK 유지 (" + ((j.probe || {}).kind || "") + ")"), "");
      });
    });
    on("gbUnlock", function () {
      req("POST", "/settings", { action: "openai_unlock", confirm: "OPENAI_OK" }).then(function (r) {
        var j = r.body || {};
        if (r.status !== 200 || !j.ok) { setMsg("", j.error || "해제 실패"); return; }
        setMsg("관리자 정상 확인으로 OPENAI_LOCK 을 해제했습니다.", "");
      });
    });
    on("gbSaveSettings", saveSettings);
    on("gbPatchRefresh", function () { refresh(); });
    on("brCopyUrl", function () { if (copyText(bridgeOpenapiUrl())) setMsg("Import URL 을 복사했습니다. ChatGPT Actions 의 Import from URL 에 붙여넣으세요.", ""); else setMsg("", "복사 권한이 없습니다 — 주소 칸을 길게 눌러 직접 복사하세요."); });
    on("brRefresh", function () { refreshBridge().then(function () { setMsg("브리지 토큰 목록을 새로고침했습니다.", ""); }); });
    on("brIssue", function () {
      if (S.busy) return;
      S.busy = true;
      var label = ($("brLabel") && $("brLabel").value || "").trim() || "폰 ChatGPT";
      bridgeReq("POST", "/admin/tokens", { label: label }).then(function (r) {
        S.busy = false;
        var j = r.body || {};
        if (r.status !== 200 || !j.ok) { setMsg("", j.error || ("토큰 발급 실패(" + r.status + ")")); return; }
        S.bridgeToken = j.token || ""; S.bridgeTokenId = j.token_id || "";
        setMsg("브리지 토큰을 발급했습니다 — 원문은 지금 한 번만 표시됩니다. 복사해 두세요.", "");
        refreshBridge().then(function () { paint(); });
      });
    });
    on("brCopyToken", function () {
      if (copyText(S.bridgeToken || "")) setMsg("토큰을 복사했습니다. ChatGPT Actions 인증(API Key · Bearer)에 붙여넣으세요.", "");
      else setMsg("", "복사 권한이 없습니다 — 토큰 칸을 길게 눌러 직접 복사하세요.");
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-brrevoke]"), function (b) {
      b.onclick = function () {
        var id = b.getAttribute("data-brrevoke");
        bridgeReq("DELETE", "/admin/tokens/" + encodeURIComponent(id)).then(function (r) {
          var j = r.body || {};
          if (r.status !== 200 || !j.ok) { setMsg("", j.error || "폐기 실패"); return; }
          if (S.bridgeTokenId === id) S.bridgeToken = "";
          setMsg("브리지 토큰을 폐기했습니다 — 즉시 401 이 됩니다.", "");
          refreshBridge().then(function () { paint(); });
        });
      };
    });
    on("gbImport", function () {
      var t = ($("gbDiffIn") && $("gbDiffIn").value) || "";
      if (!t.trim()) { setMsg("", "diff 를 붙여넣어 주세요."); return; }
      patchAction("import", { text: t, symptom: "관리자 패널 가져오기" });
    });
    if (S.patch) {
      var pid = (S.patch.patch || {}).id;
      on("gbRisk", function () { patchAction("risk", { proposal_id: pid }); });
      on("gbSandbox", function () { patchAction("sandbox", { proposal_id: pid }); });
      on("gbApprove", function () { patchAction("approve", { proposal_id: pid }); });
      on("gbApply", function () { patchAction("apply", { proposal_id: pid, authorization: S.token || "" }); });
      on("gbReject", function () { patchAction("reject", { proposal_id: pid, reason: "관리자 거절" }); });
      on("gbRollback", function () { patchAction("rollback", { proposal_id: pid }); });
      on("gbExport", function () {
        req("GET", "/patch?id=" + encodeURIComponent(pid) + "&action=export", null, true).then(function (r) {
          var out = $("gbExportOut");
          if (out) { out.value = r.text || ""; try { out.select(); if (navigator.clipboard) navigator.clipboard.writeText(out.value); } catch (e) {} }
          setMsg("내보내기 복사 완료 — 비밀값은 서버에서 scrub 되었습니다.", "");
        });
      });
    }
    Array.prototype.forEach.call(document.querySelectorAll("[data-gbrun]"), function (a) {
      a.onclick = function (ev) { ev.preventDefault(); loadRun(a.getAttribute("data-gbrun")); };
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-gbpatch]"), function (a) {
      a.onclick = function (ev) { ev.preventDefault(); S.token = ""; loadPatch(a.getAttribute("data-gbpatch")); };
    });
  }

  function mount(host) {
    host = host || $("gptBrainAdminHost");
    if (!host) return false;
    if (!$("gptBrainAdminHost")) {
      var d = document.createElement("div");
      d.id = "gptBrainAdminHost";
      host.appendChild(d);
    }
    if (!S.status) paint();
    refresh();
    return true;
  }

  global.CPT_GPTBRAIN_ADMIN = { mount: mount, refresh: refresh, state: S };
})(window);
