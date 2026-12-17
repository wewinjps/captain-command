/* 캡틴 AI — 🔐 내 금고 (Secret Vault · Secret Broker) 2026-12-17 (#46243)
 *
 *  · 사용자가 로그인 후 ⋯ → 🔐 내 금고 에서 직접 민감 항목(사이트 로그인·계좌·신상정보·카드)을 등록·삭제한다.
 *  · 서버는 항목을 대칭키 암호화(Fernet)로만 저장하고, 목록 API 는 라벨·종류·마스킹된 끝자리만 돌려준다.
 *    원문 비밀값은 등록 직후에도 다시 조회할 수 없다(서버에도 평문 0건).
 *  · 에이전트가 로그인을 할 때는 금고 키 이름(vault_ref)만 요청하고, Policy Firewall + Capability Token 을
 *    통과한 브라우저 실행기만 서버 안에서 복호화해 입력 칸에 직접 채운다.
 */
(function (global) {
  "use strict";

  var C = global.CPT_CONFIG || {};
  var $ = function (id) { return document.getElementById(id); };
  var KIND = { login: "로그인", card: "카드", account: "계좌", identity: "신상정보", note: "메모" };
  var state = { items: [], busy: false, msg: "", err: "" };

  function base() { return (C.live && C.live.base) || "https://donjul-api.onrender.com"; }
  function token() { try { return (global.CPT_AUTH && global.CPT_AUTH.token) ? global.CPT_AUTH.token() : ""; } catch (e) { return ""; } }
  function loggedIn() { try { return !!(global.CPT_AUTH && global.CPT_AUTH.loggedIn && global.CPT_AUTH.loggedIn()); } catch (e) { return false; } }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function toast(msg, kind) {
    try { if (global.CPT_CORE && global.CPT_CORE.toast) return global.CPT_CORE.toast(msg, kind); } catch (e) {}
  }

  function api(path, opts) {
    opts = opts || {};
    var h = { "Content-Type": "application/json" };
    var tk = token();
    if (tk) h["Authorization"] = "Bearer " + tk;
    return fetch(base() + "/api/captain/vault" + path, {
      method: opts.method || "GET", headers: h, cache: "no-store",
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j }; });
    }).catch(function () { return { status: 0, body: { ok: false, error: "네트워크 오류" } }; });
  }

  function rowsHtml() {
    if (!state.items.length) {
      return '<p class="sheet-sub">저장된 항목이 없습니다. 위에서 첫 항목을 등록해 보세요.</p>';
    }
    return '<ul class="vault-list">' + state.items.map(function (it) {
      return '<li class="vault-item" data-vid="' + esc(it.id) + '">' +
        '<div class="vault-main"><b>' + esc(it.label) + '</b> <span class="vault-kind">' + esc(KIND[it.kind] || it.kind) + '</span>' +
        (it.site ? ' <span class="vault-site">' + esc(it.site) + '</span>' : '') +
        '<div class="vault-mask">' + esc(it.masked || (it.tail ? "••••" + it.tail : "••••••")) + '</div></div>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-vdel="' + esc(it.id) + '">삭제</button></li>';
    }).join("") + '</ul>';
  }

  function paint() {
    var box = $("vaultBody");
    if (!box) return;
    if (!loggedIn()) {
      box.innerHTML = '<p class="sheet-sub">아이디·비밀번호로 로그인한 뒤 내 금고를 쓸 수 있습니다.</p>' +
        '<div class="acc-acts"><button class="btn btn-primary" type="button" id="vaultLogin">로그인하기</button></div>';
      var lb = $("vaultLogin");
      if (lb) lb.addEventListener("click", function () {
        try { if (global.CPT_SCREENS) global.CPT_SCREENS.closeSheets(); } catch (e) {}
        try { if (global.CPT_AUTH && global.CPT_AUTH.openGate) global.CPT_AUTH.openGate("login"); } catch (e) {}
      });
      return;
    }
    box.innerHTML =
      '<p class="sheet-sub">🔒 항목은 서버에서 대칭키 암호화(Fernet)로만 저장됩니다. 목록에는 라벨·종류·<b>마스킹된 끝자리</b>만 보이고, 원문 비밀값은 저장 후 다시 조회할 수 없습니다.</p>' +
      '<div class="vault-form">' +
        '<label>항목 이름 <input id="vaultLabel" type="text" maxlength="80" placeholder="예) 네이버 로그인"></label>' +
        '<label>종류 <select id="vaultKind">' +
          '<option value="login">로그인</option><option value="account">계좌</option>' +
          '<option value="identity">신상정보</option><option value="card">카드</option>' +
          '<option value="note">메모</option></select></label>' +
        '<label>사이트·기관 (선택) <input id="vaultSite" type="text" maxlength="200" placeholder="예) naver.com / 농협"></label>' +
        '<label>아이디·이름 (선택) <input id="vaultUser" type="text" maxlength="200" placeholder="예) myid"></label>' +
        '<label>비밀값 (원문 저장·재조회 불가) <input id="vaultValue" type="password" maxlength="4000" autocomplete="off" placeholder="비밀번호·계좌번호 등"></label>' +
        '<div class="acc-acts"><button class="btn btn-primary" type="button" id="vaultAdd"' + (state.busy ? " disabled" : "") + '>' + (state.busy ? "저장 중…" : "🔐 금고에 저장") + '</button>' +
        '<button class="btn btn-ghost btn-sm" type="button" id="vaultRefresh">새로고침</button></div>' +
      '</div>' +
      (state.err ? '<p class="bubble-err">' + esc(state.err) + '</p>' : "") +
      (state.msg ? '<p class="bubble-warn">' + esc(state.msg) + '</p>' : "") +
      '<div class="adm-h">내 금고 항목 (' + state.items.length + ')</div>' +
      rowsHtml();

    var add = $("vaultAdd");
    if (add) add.addEventListener("click", submit);
    var rf = $("vaultRefresh");
    if (rf) rf.addEventListener("click", load);
    Array.prototype.forEach.call(box.querySelectorAll("[data-vdel]"), function (b) {
      b.addEventListener("click", function () { remove(b.getAttribute("data-vdel")); });
    });
  }

  function load() {
    paint();
    if (!loggedIn()) return Promise.resolve();
    return api("").then(function (r) {
      if (r.status === 200 && r.body && r.body.ok) {
        state.items = r.body.items || [];
      } else {
        state.items = [];
        state.err = (r.body && r.body.error) || "금고를 불러오지 못했습니다.";
      }
      paint();
    });
  }

  function submit() {
    if (state.busy) return;
    var label = ($("vaultLabel") && $("vaultLabel").value || "").trim();
    var kind = ($("vaultKind") && $("vaultKind").value) || "login";
    var value = ($("vaultValue") && $("vaultValue").value) || "";
    var site = ($("vaultSite") && $("vaultSite").value || "").trim();
    var username = ($("vaultUser") && $("vaultUser").value || "").trim();
    state.err = ""; state.msg = "";
    if (label.length < 1) { state.err = "항목 이름을 넣어 주세요."; paint(); return; }
    if (!value && !username) { state.err = "저장할 값(비밀번호·계좌번호 등)을 넣어 주세요."; paint(); return; }
    state.busy = true; paint();
    api("", { method: "POST", body: { label: label, kind: kind, value: value, site: site, username: username } })
      .then(function (r) {
        state.busy = false;
        if (r.status === 200 && r.body && r.body.ok) {
          state.msg = "🔐 금고에 저장했습니다 — 원문은 다시 조회할 수 없고, 끝자리만 표시됩니다.";
          state.items = [r.body.item].concat(state.items.filter(function (x) { return x && x.id !== (r.body.item || {}).id; }));
          var nv = $("vaultValue"); if (nv) nv.value = "";
          paint();
          toast("금고에 저장했습니다", "ok");
        } else {
          state.err = (r.body && r.body.error) || "저장하지 못했습니다.";
          paint();
        }
      });
  }

  function remove(id) {
    if (!id) return;
    if (!global.confirm("이 금고 항목을 삭제할까요? 되돌릴 수 없습니다.")) return;
    api("/" + encodeURIComponent(id), { method: "DELETE" }).then(function (r) {
      if (r.status === 200 && r.body && r.body.ok) {
        state.items = state.items.filter(function (x) { return x && x.id !== id; });
        state.msg = "금고 항목을 삭제했습니다."; state.err = "";
        paint();
        toast("삭제했습니다", "ok");
      } else {
        state.err = (r.body && r.body.error) || "삭제하지 못했습니다.";
        paint();
      }
    });
  }

  function init() {
    /* 시트([data-sheet=vaultSheet]) 를 열 때마다 최신 목록을 불러온다 */
    document.addEventListener("click", function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-sheet="vaultSheet"], #menuVault') : null;
      if (t) setTimeout(load, 30);
    });
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { if ($("vaultSheet")) paint(); });
    else if ($("vaultSheet")) paint();
  }

  global.CPT_VAULT = { load: load, paint: paint };
  init();
})(window);
