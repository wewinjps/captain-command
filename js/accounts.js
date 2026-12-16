/* Captain AI — 🔗 내 계정 연동 · 24시간 루프 영구 백업 (2026-12-16)
 *
 *  왜: 피클 대비 가장 낮던 축이 '외부 서비스 연동(16%)' 이었다. 캡틴 AI 안에서 내 GitHub 저장소·
 *      커밋·이슈와 내 Google 드라이브·문서·시트·Gmail·캘린더를 실제로 읽고, 만든 산출물을
 *      내 Google 문서/시트로 바로 저장할 수 있게 한다. (스티어링 #42180 — 구글 앱 최대 활용)
 *
 *  보안 원칙
 *    · 토큰은 **이 브라우저 localStorage 에만** 둔다. 서버(donjul-api)는 요청 헤더로 받아
 *      그 요청 처리에만 쓰고 저장·기록하지 않는다(/api/link/*).
 *    · 공개 저장소(GitHub Pages)에는 어떤 키도 넣지 않는다.
 *    · Google 로그인은 OAuth 2.0 암시적 흐름(클라이언트 ID 공개, 비밀키 없음) — 토큰은 1시간.
 *
 *  24시간 루프 영구 보존
 *    · Render 무료 인스턴스는 재배포 때 임시 디스크가 비워져 captain_loop.json 이 사라진다.
 *    · 그래서 2분마다 서버 업무 상태를 이 기기에 백업하고, 앱을 열거나 서버가 비었을 때
 *      /api/captain/loop/import 로 되살린다(회차·성공·실패까지 이어받음, 0원).
 *
 *  공개 API: CPT_ACCOUNTS.open() · actsHtml() · handleAct() · sendDoc() · sendSheet()
 *            · loopBackup() · loopRestore() · gh(call) · gg(call)
 */
(function (global) {
  "use strict";

  var C = global.CPT_CONFIG || {};
  var I = global.CPT_I18N;
  var MD = global.CPT_MD;
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return MD ? MD.esc(s) : String(s == null ? "" : s); }
  function toast(msg, kind) {
    var el = $("toast");
    if (!el) return;
    el.textContent = msg || "";
    el.className = "toast show" + (kind ? " " + kind : "");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.className = "toast"; }, 4200);
  }

  var K = {
    gh: "cpt.link.gh.v1",
    gt: "cpt.link.gt.v1",
    gtExp: "cpt.link.gtexp.v1",
    gclient: "cpt.link.gclient.v1",
    who: "cpt.link.who.v1",
    loop: "cpt.loop.backup.v1",
    loopAt: "cpt.loop.backup.at.v1"
  };

  function base() { return (C.live && C.live.base) || String((C.api && C.api.url) || "").replace(/\/api\/v1\/.*$/, ""); }
  function ls(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function lsSet(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); return true; } catch (e) { return false; } }
  function lsJson(k) { try { return JSON.parse(ls(k) || "null"); } catch (e) { return null; } }

  function ghToken() { return ls(K.gh); }
  function gtToken() {
    var t = ls(K.gt);
    var exp = Number(ls(K.gtExp) || 0);
    if (!t) return "";
    if (exp && Date.now() > exp - 30000) return "";      /* 만료 30초 전부터는 없는 것으로 본다 */
    return t;
  }

  function call(path, body, headers) {
    var url = base() + path;
    return fetch(url, {
      method: "POST",
      cache: "no-store",
      headers: Object.assign({ "Content-Type": "application/json" }, headers || {}),
      body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j }; });
    });
  }

  function gh(body) {
    var tok = ghToken();
    if (!tok) return Promise.resolve({ status: 401, body: { ok: false, error: "GitHub 토큰이 없습니다." } });
    return call("/api/link/github", body, { "X-GitHub-Token": tok });
  }

  function gg(body) {
    var tok = gtToken();
    if (!tok) return Promise.resolve({ status: 401, body: { ok: false, error: "Google 연결이 없습니다." } });
    return call("/api/link/google", body, { "X-Google-Token": tok });
  }

  /* ══ 마크다운 → 문서/시트용 텍스트 ══════════════════════════════════ */
  function plainText(markdown) {
    return String(markdown || "")
      .replace(/```[\s\S]*?```/g, function (m) { return m.replace(/```[a-zA-Z]*\n?/g, ""); })
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/`([^`]*)`/g, "$1")
      .replace(/!\[[^\]]*\]\(([^)]*)\)/g, "$1")
      .replace(/\[([^\]]*)\]\(([^)]*)\)/g, "$1 ($2)")
      .replace(/^\s*>\s?/gm, "")
      .replace(/^\s*[-*+]\s+/gm, "• ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  /* 첫 마크다운 표 → CSV (없으면 산출물 전체를 1열 CSV 로) */
  function tablesToCsv(markdown) {
    var lines = String(markdown || "").split(/\r?\n/);
    var rows = [], i = 0;
    for (; i < lines.length; i++) {
      if (/\|/.test(lines[i]) && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1] || "")) break;
    }
    if (i < lines.length) {
      var j = i;
      for (; j < lines.length && /\|/.test(lines[j]); j++) {
        if (/^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[j])) continue;   /* 구분선 */
        var cells = lines[j].replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|");
        rows.push(cells.map(function (c) {
          var v = plainText(c.trim()).replace(/"/g, '""');
          return '"' + v + '"';
        }).join(","));
      }
    }
    if (rows.length) return rows.join("\n");
    /* 표가 없으면: 전체 본문을 한 줄씩(1열) — 그대로 시트에 붙일 수 있게 */
    return plainText(markdown).split(/\r?\n/).map(function (l) {
      return '"' + String(l).replace(/"/g, '""') + '"';
    }).join("\n");
  }

  function titleOf(markdown) {
    var m = String(markdown || "").match(/^\s*#{1,3}\s+(.+)$/m);
    var t = m ? m[1] : (String(markdown || "").trim().split("\n")[0] || "캡틴 AI 산출물");
    return String(t).replace(/[*_`#>]/g, "").trim().slice(0, 70) || "캡틴 AI 산출물";
  }

  function stamp() {
    var d = new Date(), p = function (n) { return ("0" + n).slice(-2); };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes());
  }

  function copyText(s) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(s).then(function () { return true; }).catch(function () { return false; });
    }
    return Promise.resolve(false);
  }

  function download(name, text, mime) {
    try {
      var blob = new Blob([text], { type: mime || "text/plain;charset=utf-8" });
      var a = document.createElement("a");
      var url = URL.createObjectURL(blob);
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1200);
      return true;
    } catch (e) { return false; }
  }

  /* ══ Google 로그인 (OAuth 2.0 암시적 흐름 — 비밀키 없는 공개 클라이언트) ══ */
  function googleClientId() {
    return ls(K.gclient) || (C.link && C.link.googleClientId) || "";
  }

  function googleLogin() {
    var cid = googleClientId().trim();
    if (!cid) {
      toast("Google OAuth 클라이언트 ID 를 먼저 넣어 주세요.", "warn");
      var f = $("linkGClient");
      if (f) f.focus();
      return;
    }
    var redirect = (global.location && global.location.origin) ? global.location.origin + global.location.pathname : "";
    var scope = [
      "https://www.googleapis.com/auth/drive.file",
      "https://www.googleapis.com/auth/spreadsheets.readonly",
      "https://www.googleapis.com/auth/calendar.readonly",
      "https://www.googleapis.com/auth/userinfo.email"
    ].join(" ");
    var url = "https://accounts.google.com/o/oauth2/v2/auth?response_type=token" +
      "&client_id=" + encodeURIComponent(cid) +
      "&redirect_uri=" + encodeURIComponent(redirect) +
      "&scope=" + encodeURIComponent(scope) +
      "&prompt=consent";
    try { global.location.href = url; } catch (e) { toast("로그인 창을 열지 못했습니다.", "warn"); }
  }

  /* 앱으로 돌아왔을 때 주소의 #access_token=… 을 잡아 저장한다(주소창에서는 즉시 지운다) */
  function catchToken() {
    var h = String(global.location && global.location.hash || "");
    if (!h || h.indexOf("access_token=") < 0) return false;
    var q = {};
    h.replace(/^#/, "").split("&").forEach(function (kv) {
      var i = kv.indexOf("=");
      if (i > 0) q[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1));
    });
    if (!q.access_token) return false;
    lsSet(K.gt, q.access_token);
    lsSet(K.gtExp, String(Date.now() + Number(q.expires_in || 3600) * 1000));
    try { history.replaceState(null, "", global.location.pathname + global.location.search); } catch (e) {}
    return true;
  }

  /* ══ Google 로 보내기 (문서 / 시트) ═════════════════════════════════ */
  function sendDoc(markdown, title) {
    var text = plainText(markdown);
    var name = (title || titleOf(markdown)) + " (" + stamp() + ")";
    if (!text) { toast("보낼 내용이 없습니다.", "warn"); return Promise.resolve(false); }
    if (!gtToken()) return docFallback(text, name);
    toast("Google 드라이브에 문서로 저장하는 중…", "info");
    return call("/api/link/google/save", { kind: "doc", name: name, text: text }, { "X-Google-Token": gtToken() })
      .then(function (r) {
        var b = r.body || {};
        if (b.ok && b.file && b.file.link) {
          toast("Google 문서로 저장했습니다.", "ok");
          try { global.open(b.file.link, "_blank", "noopener"); } catch (e) {}
          return true;
        }
        toast((b.error || "저장하지 못했습니다") + (b.detail ? " · " + String(b.detail).slice(0, 80) : "") + " — 대신 파일로 내려받고 붙여넣기 안내를 띄웁니다.", "warn");
        return docFallback(text, name);
      });
  }

  function docFallback(text, name) {
    download(name + ".txt", text, "text/plain;charset=utf-8");
    copyText(text).then(function (ok) {
      var msg = ok ? "본문을 복사해 두었습니다. 열리는 새 문서에 Ctrl+V 로 붙여넣으면 끝납니다."
                   : "내려받은 .txt 를 Google 문서에서 열면 그대로 편집됩니다.";
      toast(msg, "info");
      try { global.open("https://docs.new", "_blank", "noopener"); } catch (e) {}
    });
    return Promise.resolve(true);
  }

  function sendSheet(markdown, title) {
    var csv = tablesToCsv(markdown);
    var name = (title || titleOf(markdown)) + " (" + stamp() + ")";
    if (!csv) { toast("보낼 내용이 없습니다.", "warn"); return Promise.resolve(false); }
    if (!gtToken()) return sheetFallback(csv, name);
    toast("Google 드라이브에 스프레드시트로 저장하는 중…", "info");
    return call("/api/link/google/save", { kind: "sheet", name: name, text: csv }, { "X-Google-Token": gtToken() })
      .then(function (r) {
        var b = r.body || {};
        if (b.ok && b.file && b.file.link) {
          toast("Google 스프레드시트로 저장했습니다.", "ok");
          try { global.open(b.file.link, "_blank", "noopener"); } catch (e) {}
          return true;
        }
        toast((b.error || "저장하지 못했습니다") + (b.detail ? " · " + String(b.detail).slice(0, 80) : "") + " — CSV 로 내려받습니다.", "warn");
        return sheetFallback(csv, name);
      });
  }

  function sheetFallback(csv, name) {
    download(name + ".csv", csv, "text/csv;charset=utf-8");
    copyText(csv).then(function (ok) {
      toast(ok ? "CSV 를 복사해 두었습니다. 새 시트 첫 칸에 붙여넣으면 표로 나뉩니다."
               : "내려받은 .csv 를 Google 스프레드시트에서 열면 표로 들어갑니다.", "info");
      try { global.open("https://sheets.new", "_blank", "noopener"); } catch (e) {}
    });
    return Promise.resolve(true);
  }

  /* ══ 답변 말풍선에 붙는 버튼 ═══════════════════════════════════════ */
  function actsHtml() {
    return '<button type="button" data-act="gdoc">📄 Docs</button>' +
           '<button type="button" data-act="gsheet">📊 Sheets</button>';
  }

  function handleAct(act, out) {
    if (act === "gdoc") { sendDoc(out); return true; }
    if (act === "gsheet") { sendSheet(out); return true; }
    return false;
  }

  /* ══ 24시간 루프 영구 백업 ═════════════════════════════════════════ */
  function loopKey() {
    try {
      var k = localStorage.getItem("cpt.loop.key.v1");
      if (k && k.length >= 20) return k;
    } catch (e) {}
    return "";
  }

  /* 무중단 복구 훅 (2026-12-16) — 재배포 직후 502·빈 응답이 와도 몇 초 뒤 스스로 다시 맞춘다. */
  var loopRetry = 0, loopRetryTimer = 0;
  function loopRetryLater(fn) {
    if (loopRetry >= 6) return;
    loopRetry++;
    if (loopRetryTimer) return;
    var wait = Math.min(120000, 8000 * Math.pow(2, loopRetry - 1));
    loopRetryTimer = setTimeout(function () { loopRetryTimer = 0; if (loopKey()) fn(); }, wait);
  }
  function loopSyncCheck() {
    /* 서버 재직후 점검: 서버 건수가 기기 백업보다 적으면 /import 로 되살리고 결과를 다시 읽어 확인한다. */
    return loopRestore(false);
  }

  function loopBackup(silent) {
    var key = loopKey();
    if (!key) return Promise.resolve(false);
    return fetch(base() + "/api/captain/loop/export?key=" + encodeURIComponent(key), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) return false;
        var jobs = j.jobs || [];
        if (!jobs.length && lsJson(K.loop)) {
          /* 재배포로 서버가 비었는데 이 기기에 백업이 있으면 — 다음 2분을 기다리지 않고 바로 되살린다 */
          setTimeout(function () { loopRestore(false); }, 1200);
          return false;
        }
        loopRetry = 0;
        lsSet(K.loop, JSON.stringify({ at: j.at || new Date().toISOString(), jobs: jobs }));
        lsSet(K.loopAt, j.at || new Date().toISOString());
        paintLoop();
        if (!silent) toast("24시간 업무 " + jobs.length + "건을 이 기기에 백업했습니다.", "ok");
        return true;
      }).catch(function () {
        loopRetryLater(function () { loopBackup(true); });   /* 재배포 중 502·네트워크 끊김 → 잠시 뒤 자동 재시도 */
        return false;
      });
  }

  function loopRestore(force) {
    var key = loopKey();
    var bak = lsJson(K.loop);
    if (!key || !bak || !bak.jobs || !bak.jobs.length) {
      if (!force) return Promise.resolve(false);
      toast("이 기기에 백업이 없습니다.", "warn");
      return Promise.resolve(false);
    }
    return fetch(base() + "/api/captain/loop/jobs?key=" + encodeURIComponent(key), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (j) {
        var have = (j && j.jobs) ? j.jobs.length : 0;
        if (have >= bak.jobs.length && !force) { loopRetry = 0; return false; }   /* 서버가 더 최신이면 건드리지 않는다 */
        return call("/api/captain/loop/import", { key: key, jobs: bak.jobs, mode: "merge" })
          .then(function (r2) {
            var b = r2.body || {};
            if (b.ok && b.restored > 0) {
              /* 무결성 확인 — 되살린 뒤 서버를 다시 읽어 건수가 백업과 맞는지 본다. 모자라면 다음 차수에 이어 복구. */
              return fetch(base() + "/api/captain/loop/jobs?key=" + encodeURIComponent(key), { cache: "no-store" })
                .then(function (rr) { return rr.json(); })
                .then(function (vj) {
                  var nowN = (vj && vj.jobs) ? vj.jobs.length : 0;
                  var okAll = nowN >= bak.jobs.length;
                  loopRetry = 0;
                  toast("백업에서 24시간 업무 " + b.restored + "건을 되살렸습니다." +
                        (okAll ? " · 무결성 확인" : " · " + nowN + "/" + bak.jobs.length + "건 확인"), okAll ? "ok" : "warn");
                  if (!okAll) loopRetryLater(function () { loopRestore(false); });
                  return true;
                })
                .catch(function () { loopRetry = 0; toast("백업에서 24시간 업무 " + b.restored + "건을 되살렸습니다.", "ok"); return true; });
            }
            if (b.ok && b.restored === 0) { loopRetry = 0; return false; }
            loopRetryLater(function () { loopRestore(false); });
            return false;
          });
      }).catch(function () {
        loopRetryLater(function () { loopRestore(false); });   /* 재배포 중 502 → 잠시 뒤 자동 재시도 */
        return false;
      });
  }

  function paintLoop() {
    var box = $("linkLoopState");
    if (!box) return;
    var bak = lsJson(K.loop);
    var at = ls(K.loopAt);
    if (!bak) { box.innerHTML = '<span class="lk-dim">아직 백업이 없습니다. 커맨드센터를 한 번 열면 자동으로 시작합니다.</span>'; return; }
    box.innerHTML = "이 기기 백업 · <b>" + (bak.jobs || []).length + "건</b> · " +
      '<span class="lk-dim">' + esc(String(at || "").replace("T", " ").slice(0, 16)) + "</span>";
  }

  /* ══ 패널 ════════════════════════════════════════════════════════ */
  function paintWho() {
    var w = lsJson(K.who) || {};
    var gb = $("linkGhState"), gg2 = $("linkGgState");
    if (gb) {
      gb.innerHTML = w.gh
        ? '<b class="lk-on">● 연결됨</b> · ' + esc(w.gh) + (w.ghRepos !== undefined ? " · 저장소 " + esc(w.ghRepos) + "개" : "")
        : '<span class="lk-dim">○ 연결 안 됨 — GitHub 토큰을 붙여 넣으면 저장소·커밋·이슈를 읽습니다.</span>';
    }
    if (gg2) {
      gg2.innerHTML = (w.gg && gtToken())
        ? '<b class="lk-on">● 연결됨</b> · ' + esc(w.gg)
        : '<span class="lk-dim">○ 연결 안 됨 — Google 로그인(또는 액세스 토큰)으로 드라이브·문서·시트·Gmail 을 씁니다.</span>';
    }
    var cl = $("linkGClient");
    if (cl && !cl.value) cl.value = googleClientId();
    paintLoop();
  }

  function saveWho(patch) {
    var w = lsJson(K.who) || {};
    Object.keys(patch).forEach(function (k) { w[k] = patch[k]; });
    lsSet(K.who, JSON.stringify(w));
    paintWho();
  }

  function ghConnect() {
    var el = $("linkGhToken");
    var v = (el && el.value || "").trim();
    if (v.length < 20) { toast("GitHub 토큰(fine-grained PAT)을 붙여 넣어 주세요.", "warn"); return; }
    lsSet(K.gh, v);
    if (el) el.value = "";
    toast("GitHub 토큰을 이 기기에만 저장했습니다. 확인 중…", "info");
    gh({ action: "me" }).then(function (r) {
      var b = r.body || {};
      if (b.ok && b.user) {
        saveWho({ gh: b.user.login, ghRepos: b.user.public_repos });
        toast("GitHub 연결됨 · " + b.user.login, "ok");
        ghRepos();
      } else {
        lsSet(K.gh, "");
        saveWho({ gh: "" });
        toast((b.error || "토큰을 확인하지 못했습니다") + (b.detail ? " · " + b.detail : ""), "warn");
      }
    });
  }

  function ghDisconnect() {
    lsSet(K.gh, "");
    saveWho({ gh: "", ghRepos: undefined });
    var box = $("linkGhData"); if (box) box.innerHTML = "";
    toast("GitHub 연결을 해제했습니다(이 기기에서 토큰 삭제).", "ok");
  }

  function ghRepos() {
    var box = $("linkGhData");
    if (box) box.innerHTML = '<div class="lk-dim">저장소를 읽는 중…</div>';
    gh({ action: "repos", per_page: 20 }).then(function (r) {
      var b = r.body || {};
      if (!b.ok) { if (box) box.innerHTML = '<div class="lk-bad">' + esc(b.error || "실패") + "</div>"; return; }
      var rows = (b.repos || []).map(function (x, i) {
        return '<button type="button" class="lk-row" data-ghrepo="' + esc(x.full_name) + '">' +
          '<b>' + esc(x.full_name) + "</b>" +
          '<span>' + esc(x.lang || "") + (x.private ? " · 비공개" : "") + " · " + esc(String(x.updated || "").slice(0, 10)) + "</span>" +
          "</button>";
      }).join("");
      if (box) box.innerHTML = '<div class="lk-list">' + (rows || '<div class="lk-dim">저장소가 없습니다.</div>') + "</div>" +
        '<p class="lk-dim">저장소를 누르면 최근 커밋·이슈를 읽습니다.</p>';
      bindRows();
    });
  }

  function ghRepoView(repo) {
    var box = $("linkGhData");
    var cur = $("linkGhRepo");
    if (cur) cur.value = repo;
    if (box) box.innerHTML = '<div class="lk-dim">' + esc(repo) + " 읽는 중…</div>";
    Promise.all([
      gh({ action: "commits", repo: repo, per_page: 6 }),
      gh({ action: "issues", repo: repo, state: "open", per_page: 6 })
    ]).then(function (res) {
      var c = (res[0].body || {}), s = (res[1].body || {});
      var html = '<div class="lk-card"><h4>' + esc(repo) + "</h4>";
      html += "<b>최근 커밋</b>";
      if (c.ok && (c.commits || []).length) {
        html += "<ul>" + c.commits.map(function (x) {
          return "<li><code>" + esc(x.sha) + "</code> " + esc(x.msg) + ' <span class="lk-dim">' + esc(x.author || "") +
            " " + esc(String(x.date || "").slice(0, 10)) + "</span></li>";
        }).join("") + "</ul>";
      } else html += '<div class="lk-bad">' + esc(c.error || "커밋 없음") + "</div>";
      html += "<b>열린 이슈·PR</b>";
      if (s.ok && (s.issues || []).length) {
        html += "<ul>" + s.issues.map(function (x) {
          return "<li>#" + esc(x.n) + " " + esc(x.title) + " " + (x.is_pr ? '<span class="lk-tag">PR</span>' : "") +
            ' <span class="lk-dim">' + esc(x.user || "") + "</span></li>";
        }).join("") + "</ul>";
      } else html += '<div class="lk-dim">열린 이슈가 없습니다.</div>';
      html += '<div class="lk-acts">' +
        '<button type="button" data-ghctx="' + esc(repo) + '">캡틴에게 이 저장소 맥락 넣기</button>' +
        '<button type="button" data-ghback="1">목록으로</button></div></div>';
      if (box) box.innerHTML = html;
      bindRows();
    });
  }

  function ghContext(repo) {
    Promise.all([gh({ action: "commits", repo: repo, per_page: 8 }),
                 gh({ action: "issues", repo: repo, state: "open", per_page: 8 }),
                 gh({ action: "repo", repo: repo })]).then(function (res) {
      var r0 = (res[2].body || {}).repo || {};
      var c = (res[0].body || {}).commits || [];
      var s = (res[1].body || {}).issues || [];
      var text = "[내 GitHub 저장소 " + repo + (r0.desc ? " — " + r0.desc : "") + "]\n" +
        "최근 커밋:\n" + c.map(function (x) { return "- " + x.sha + " " + x.msg; }).join("\n") +
        "\n열린 이슈:\n" + (s.map(function (x) { return "- #" + x.n + " " + x.title; }).join("\n") || "- 없음") +
        "\n\n위 저장소를 근거로 다음을 해 줘: ";
      var ta = $("chatInput") || $("cmdInput");
      if (ta) {
        ta.value = text;
        try { ta.focus(); ta.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) {}
      }
      if (global.CPT_SCREENS) global.CPT_SCREENS.closeSheets();
      toast("지시창에 저장소 맥락을 넣었습니다. 할 일만 덧붙여 실행하세요.", "ok");
    });
  }

  function ggConnectToken() {
    var el = $("linkGgToken");
    var v = (el && el.value || "").trim();
    if (v.length < 20) { toast("Google 액세스 토큰을 붙여 넣어 주세요.", "warn"); return; }
    lsSet(K.gt, v);
    lsSet(K.gtExp, String(Date.now() + 3500 * 1000));
    if (el) el.value = "";
    testGoogle();
  }

  function testGoogle() {
    var box = $("linkGgData");
    if (box) box.innerHTML = '<div class="lk-dim">Google 계정을 확인하는 중…</div>';
    gg({ action: "me" }).then(function (r) {
      var b = r.body || {};
      if (!b.ok) {
        if (box) box.innerHTML = '<div class="lk-bad">' + esc(b.error || "실패") + (b.detail ? " · " + esc(b.detail) : "") + "</div>";
        return;
      }
      saveWho({ gg: b.user && (b.user.email || b.user.name) });
      gg({ action: "drive.list", pageSize: 6 }).then(function (r2) {
        var c = r2.body || {};
        var html = '<div class="lk-card"><h4>' + esc((b.user && b.user.email) || "Google") + "</h4>";
        if (c.ok && (c.files || []).length) {
          html += "<b>드라이브 최근 파일</b><ul>" + c.files.map(function (f) {
            var link = f.link ? '<a href="' + esc(f.link) + '" target="_blank" rel="noopener">열기</a>' : "";
            return "<li>" + esc(f.name) + ' <span class="lk-dim">' + esc(String(f.modified || "").slice(0, 10)) + "</span> " + link + "</li>";
          }).join("") + "</ul>";
        } else if (c.ok) {
          html += '<div class="lk-dim">앱으로 만든 파일이 아직 없습니다. 답변의 <b>📄 Docs · 📊 Sheets</b> 를 누르면 이 드라이브에 바로 저장됩니다.</div>';
        } else html += '<div class="lk-bad">' + esc(c.error || "드라이브 파일을 읽지 못했습니다") + "</div>";
        html += '<div class="lk-acts"><button type="button" data-ggtest="1">다시 확인</button>' +
          '<button type="button" data-ggoff="1">연결 해제</button></div></div>';
        if (box) box.innerHTML = html;
        bindRows();
      });
    });
  }

  /* ── 드라이브 저장 테스트 — 서버 응답을 그대로 보여 준다(안 되면 왜인지 화면에서 바로 확인) ── */
  function saveTest() {
    var box = $('linkGgData');
    if (!box) return;
    if (!gtToken()) { box.innerHTML = '<div class="lk-bad">Google 연결이 없습니다. 먼저 로그인해 주세요.</div>'; return; }
    box.innerHTML = '<div class="lk-dim">드라이브에 테스트 문서를 만드는 중…</div>';
    var name = '캡틴 AI 연결 테스트 ' + stamp();
    call('/api/link/google/save', { kind: 'doc', name: name, text: '캡틴 AI 연결 테스트 — 이 문서가 보이면 저장이 정상입니다.' },
      { 'X-Google-Token': gtToken() }).then(function (r) {
      var b = r.body || {};
      if (b.ok && b.file) {
        box.innerHTML = '<div class="lk-card"><b class="lk-on">● 저장 성공</b><ul><li><a href="' +
          esc(b.file.link || '#') + '" target="_blank" rel="noopener">' + esc(b.file.name || name) + '</a></li></ul></div>';
        return;
      }
      box.innerHTML = '<div class="lk-card"><b class="lk-bad">저장 실패 (HTTP ' + esc(r.status) + ')</b>' +
        '<div class="lk-dim">' + esc(b.error || '') + (b.detail ? ' · ' + esc(b.detail) : '') + '</div></div>';
    }).catch(function (e) {
      box.innerHTML = '<div class="lk-bad">요청 실패 · ' + esc(String(e && e.name)) + '</div>';
    });
  }

  function ggDisconnect() {
    lsSet(K.gt, ""); lsSet(K.gtExp, "");
    saveWho({ gg: "" });
    var box = $("linkGgData"); if (box) box.innerHTML = "";
    toast("Google 연결을 해제했습니다(이 기기에서 토큰 삭제).", "ok");
  }

  /* ── Google Apps Script (0원 무료 자동화) 코드 ──────────────── */
  var APPS_SCRIPT = [
    "/** 캡틴 AI · 0원 Google 자동화 (Apps Script)",
    " *  ① 매일 아침 캡틴 AI 산출물을 내 드라이브 폴더에 쌓기",
    " *  ② 만든 문서를 PDF 로 내보내 메일로 받기",
    " *  쓰는 법: script.new → 이 코드 붙여넣기 → 저장 → '트리거'에서 매일 7시 선택",
    " */",
    "var FOLDER_NAME = '캡틴AI';",
    "var MAIL_TO = Session.getActiveUser().getEmail();",
    "",
    "function dailyNote() {",
    "  var sh = SpreadsheetApp.create('캡틴AI 기록 ' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'));",
    "  sh.getSheets()[0].appendRow(['날짜', '지표', '값']);",
    "  sh.getSheets()[0].appendRow([new Date(), '기록 시작', '']);",
    "  Logger.log(sh.getUrl());",
    "  return sh.getUrl();",
    "}",
    "",
    "function doPost(e) {",
    "  // 캡틴 AI가 보낸 {title, text} 를 내 드라이브 폴더에 Google 문서로 저장",
    "  var body = JSON.parse(e.postData.contents);",
    "  var folder = DriveApp.getFoldersByName(FOLDER_NAME);",
    "  var dir = folder.hasNext() ? folder.next() : DriveApp.createFolder(FOLDER_NAME);",
    "  var file = dir.createFile('dummy.txt', body.text || '', 'text/plain');",
    "  Drive.Files.update({ name: body.title, mimeType: 'application/vnd.google-apps.document' }, file.getId(), '',",
    "    { convert: true });",
    "  return ContentService.createTextOutput(JSON.stringify({ ok: true, url: file.getUrl() }))",
    "    .setMimeType(ContentService.MimeType.JSON);",
    "}"
  ].join("\n");

  function copyScript() {
    copyText(APPS_SCRIPT).then(function (ok) {
      toast(ok ? "Apps Script 코드를 복사했습니다. script.new 에 붙여넣으세요." : "복사하지 못했습니다 — 화면의 코드를 길게 눌러 복사하세요.", ok ? "ok" : "warn");
    });
  }

  function openScript() {
    try { global.open("https://script.new", "_blank", "noopener"); } catch (e) {}
  }

  /* ══ 패널 렌더 ═══════════════════════════════════════════════════ */
  function render() {
    var box = $("accountsBody");
    if (!box || box.getAttribute("data-built") === "1") { paintWho(); return; }
    var html = "" +
      '<p class="sheet-sub">내 GitHub · Google 을 캡틴 AI 에 연결합니다. 토큰은 <b>이 기기에만</b> 저장되고, ' +
      "서버에는 남지 않습니다(요청 처리에만 사용). 연결하면 캡틴이 내 저장소·문서를 근거로 일하고, " +
      "만든 산출물을 내 Google 문서·시트로 바로 저장합니다.</p>" +

      '<div class="lk-sec"><div class="card-head"><h3>🐙 GitHub</h3></div>' +
      '<div class="lk-state" id="linkGhState"></div>' +
      '<div class="lk-form"><input id="linkGhToken" type="password" autocomplete="off" spellcheck="false" ' +
      'placeholder="fine-grained PAT (Contents·Issues·Metadata 읽기 권한)">' +
      '<button type="button" class="btn btn-primary btn-sm" id="linkGhSave">연결</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="linkGhOff">해제</button></div>' +
      '<div class="lk-form"><input id="linkGhRepo" type="text" spellcheck="false" placeholder="소유자/저장소 (예: wewinjps/captain-command)">' +
      '<button type="button" class="btn btn-ghost btn-sm" id="linkGhOpen">열기</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="linkGhList">내 저장소</button></div>' +
      '<div id="linkGhData" class="lk-data"></div></div>' +

      '<div class="lk-sec"><div class="card-head"><h3>🔵 Google (드라이브 · 문서 · 시트 · Gmail · 캘린더)</h3></div>' +
      '<div class="lk-state" id="linkGgState"></div>' +
      '<div class="lk-form"><input id="linkGClient" type="text" spellcheck="false" placeholder="Google OAuth 클라이언트 ID (…apps.googleusercontent.com)">' +
      '<button type="button" class="btn btn-primary btn-sm" id="linkGgLogin">Google 로그인</button></div>' +
      '<div class="lk-form"><input id="linkGgToken" type="password" autocomplete="off" spellcheck="false" placeholder="또는 액세스 토큰 붙여넣기(1시간)">' +
      '<button type="button" class="btn btn-ghost btn-sm" id="linkGgSave">토큰으로 연결</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="linkGgOff">해제</button></div>' +
      '<p class="lk-dim">로그인 없이도 답변마다 <b>📄 Docs · 📊 Sheets</b> 버튼으로 내려받아 바로 열 수 있고, ' +
      "연결하면 <b>내 드라이브에 문서·시트로 직접 저장</b>합니다.</p>" +
      '<div id="linkGgData" class="lk-data"></div>' +
      '<div class="lk-acts"><button type="button" class="btn btn-ghost btn-sm" id="linkScriptCopy">Apps Script 코드 복사</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="linkScriptOpen">script.new 열기</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="linkGgSaveTest">드라이브 저장 테스트</button></div>' +
      '<p class="lk-dim">Apps Script 는 0원 — 매일 자동 기록·문서 생성·메일 발송을 구글 안에서 돌립니다.</p></div>' +

      '<div class="lk-sec"><div class="card-head"><h3>♾ 24시간 업무 영구 보존</h3></div>' +
      '<div class="lk-state" id="linkLoopState"></div>' +
      '<div class="lk-acts"><button type="button" class="btn btn-ghost btn-sm" id="linkLoopBak">지금 백업</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="linkLoopRes">백업에서 복구</button></div>' +
      '<p class="lk-dim">서버가 재배포로 비워져도 이 기기 백업에서 회차·결과까지 그대로 되살립니다(2분마다 자동).</p></div>' +

      '<details class="lk-sec"><summary>🔐 보안 · 무엇이 서버로 가나요?</summary>' +
      "<ul class=\"lk-dim\"><li>토큰은 이 브라우저 localStorage 에만 저장됩니다.</li>" +
      "<li>서버는 요청 헤더로 받아 그 요청 처리에만 쓰고, 저장·기록하지 않습니다.</li>" +
      "<li>GitHub 은 <b>읽기만</b> 합니다(이슈·커밋 생성 안 함). Google 은 드라이브/문서/시트/Gmail/캘린더 읽기 + 내 드라이브 저장.</li>" +
      "<li>해제를 누르면 이 기기의 토큰이 지워집니다(서버에 사본은 원래 없습니다).</li></ul></details>";

    box.innerHTML = html;
    box.setAttribute("data-built", "1");

    function on(id, ev, fn) { var el = $(id); if (el) el.addEventListener(ev, fn); }
    on("linkGhSave", "click", ghConnect);
    on("linkGhOff", "click", ghDisconnect);
    on("linkGhList", "click", ghRepos);
    on("linkGhOpen", "click", function () {
      var v = ($("linkGhRepo") && $("linkGhRepo").value || "").trim();
      if (v.indexOf("/") < 0) { toast("소유자/저장소 형식으로 적어 주세요.", "warn"); return; }
      ghRepoView(v);
    });
    on("linkGgLogin", "click", googleLogin);
    on("linkGgSave", "click", ggConnectToken);
    on("linkGgOff", "click", ggDisconnect);
    on("linkScriptCopy", "click", copyScript);
    on("linkScriptOpen", "click", openScript);
    on("linkGgSaveTest", "click", saveTest);
    on("linkLoopBak", "click", function () { loopBackup(false); });
    on("linkLoopRes", "click", function () { loopRestore(true); });
    on("linkGClient", "change", function () {
      var v = ($("linkGClient").value || "").trim();
      lsSet(K.gclient, v);
      toast(v ? "클라이언트 ID 를 이 기기에 저장했습니다." : "클라이언트 ID 를 지웠습니다.", "ok");
    });
    bindRows();
    paintWho();
  }

  function bindRows() {
    var box = $("linkGhData");
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll("[data-ghrepo]"), function (b) {
      b.addEventListener("click", function () { ghRepoView(b.getAttribute("data-ghrepo")); });
    });
    Array.prototype.forEach.call(box.querySelectorAll("[data-ghctx]"), function (b) {
      b.addEventListener("click", function () { ghContext(b.getAttribute("data-ghctx")); });
    });
    Array.prototype.forEach.call(box.querySelectorAll("[data-ghback]"), function (b) {
      b.addEventListener("click", ghRepos);
    });
    var gb = $("linkGgData");
    if (gb) {
      Array.prototype.forEach.call(gb.querySelectorAll("[data-ggtest]"), function (b) {
        b.addEventListener("click", testGoogle);
      });
      Array.prototype.forEach.call(gb.querySelectorAll("[data-ggoff]"), function (b) {
        b.addEventListener("click", ggDisconnect);
      });
    }
  }

  function open() {
    if (global.CPT_SCREENS && global.CPT_SCREENS.openSheet) global.CPT_SCREENS.openSheet("accountsSheet");
    else render();
  }

  /* ══ 부팅 ═══════════════════════════════════════════════════════ */
  function boot() {
    var got = catchToken();
    render();
    paintWho();
    if (got) testGoogle();
    /* 루프 백업 — 앱을 열 때 복구 확인 → 2분마다 백업
     *  · 커맨드센터를 처음 열면 기기 열쇠가 **나중에** 생기기 때문에, 열쇠가 생기는 순간(cpt:loopkey)
     *    과 첫 90초(5초 간경)에도 백업을 시도한다 — 처음 업무가 백업 없이 날아가지 않게. */
    document.addEventListener("cpt:loopkey", function () {
      setTimeout(function () { loopRestore(false); }, 1500);
      setTimeout(function () { loopBackup(true); }, 4000);
    });
    var early = 0;
    var earlyTimer = setInterval(function () {
      early++;
      if (loopKey()) { loopBackup(true); clearInterval(earlyTimer); }
      else if (early > 24) clearInterval(earlyTimer);
    }, 5000);
    setTimeout(function () { loopRestore(false); }, 4000);
    setTimeout(function () { loopBackup(true); }, 12000);
    setInterval(function () { loopBackup(true); }, 120000);
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) loopBackup(true);
      else { loopRestore(false); }             /* 화면으로 돌아오면 서버 재배포 여부를 바로 확인·복구 */
    });
    window.addEventListener("online", function () {   /* 재연결(재배포 직후 포함) → 즉시 동기화 */
      setTimeout(function () { loopRestore(false); }, 1200);
      setTimeout(function () { loopBackup(true); }, 4000);
    });
    setTimeout(function () { loopSyncCheck(); }, 15000);   /* 부팅 15초 뒤 한 번 더 — 서버가 막 깨어난 직후를 잡는다 */
  }

  global.CPT_ACCOUNTS = {
    open: open,
    render: render,
    actsHtml: actsHtml,
    handleAct: handleAct,
    sendDoc: sendDoc,
    sendSheet: sendSheet,
    plainText: plainText,
    tablesToCsv: tablesToCsv,
    loopBackup: loopBackup,
    loopRestore: loopRestore,
    gh: gh,
    gg: gg,
    googleLogin: googleLogin,
    appsScript: APPS_SCRIPT
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})(window);
