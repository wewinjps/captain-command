/* 캡틴 AI — 「🖥️ 브라우저 작업」 화면
 *
 * 하는 일: 사용자가 주소와 목표를 넣으면
 *   ① AI 가 '무엇을 어떤 순서로 할지' 계획(단계 목록)을 세우고
 *   ② 실행 서버(Render 무료·실제 크로미움)가 그 계획을 실제로 수행하고
 *   ③ 이 화면이 진행 상황·스크린샷·수집 데이터를 그대로 보여준다.
 *
 * 지켜야 할 선(법적 책임 0건 · 과장 0건)
 *   · 캡차·2차인증은 우회하지 않는다 → 실행기가 멈추고 '사람이 한 번 넘겨야 함'으로 보고한다.
 *   · 카드번호 입력·송금·이체 자동화는 하지 않는다.
 *   · 로그인 정보는 보내는 즉시 쓰이고 서버 메모리에서 지워진다(브라우저에 저장하지 않는다).
 *   · 막힌 것은 숨기지 않고 그대로 표시한다.
 */
(function (global) {
  "use strict";
  var C = global.CPT_CONFIG;
  var BASE = (C.browser && C.browser.base) || "https://captain-browser.onrender.com";
  var TOKEN = (C.browser && C.browser.token) || C.api.token;
  var COST = (C.credits && C.credits.browserRun) || 2;
  var TRIAL_PER_DAY = 3;
  var POLL_MS = 2500;
  var MAX_WAIT_MS = 240000;

  var state = {
    deviceId: "",
    taskId: "",
    timer: null,
    started: 0,
    polling: false,
    last: null,
    woke: 0
  };

  function $(id) { return document.getElementById(id); }
  function t(k, v) { return global.CPT_I18N ? global.CPT_I18N.t(k, v) : k; }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function toast(msg, kind) {
    var el = $("toast");
    if (!el) return;
    el.textContent = msg || "";
    el.className = "toast show" + (kind ? " " + kind : "");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { el.className = "toast"; }, 4200);
  }

  /* ── 기기 식별·체험 하루 제한 ─────────────────────────────── */
  function deviceId() {
    if (state.deviceId) return state.deviceId;
    var k = "cpt.bt.device.v1", v = "";
    try { v = localStorage.getItem(k) || ""; } catch (e) {}
    if (!v) {
      v = "d-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      try { localStorage.setItem(k, v); } catch (e) {}
    }
    state.deviceId = v;
    return v;
  }

  function paid() {
    try {
      var u = JSON.parse(localStorage.getItem(C.storage.unlocked) || "null");
      var p = JSON.parse(localStorage.getItem(C.storage.plan) || "null");
      return !!(u && (u.plan || u.unlock)) || !!(p && (p.plan || p.id));
    } catch (e) { return false; }
  }

  /* 유료 확인용 활성키(기기에만 있음). 서버는 해시를 공개 원장과 대조한다. */
  function licenseCode() {
    try { return localStorage.getItem("cpt.license.v1") || ""; } catch (e) { return ""; }
  }

  function trialToday() {
    var k = "cpt.bt.trial.v1";
    var today = new Date().toISOString().slice(0, 10);
    var rec = { day: today, n: 0 };
    try {
      var raw = JSON.parse(localStorage.getItem(k) || "null");
      if (raw && raw.day === today) rec = raw;
    } catch (e) {}
    return rec;
  }

  function bumpTrial() {
    var rec = trialToday();
    rec.n += 1;
    try { localStorage.setItem("cpt.bt.trial.v1", JSON.stringify(rec)); } catch (e) {}
    return rec;
  }

  /* ── AI 계획(단계 목록) ─────────────────────────────────── */
  var PLAN_SYS = [
    "You are the planner of Captain AI's browser worker. Turn the user's goal into a short, safe action plan",
    "that a real Chromium browser will execute on the given starting URL.",
    "Reply with JSON only, exactly this shape: {\"steps\": [ {\"action\": \"...\", ...} ]}",
    "Allowed actions (use no others): goto{url}, click{selector|text}, fill{selector|label,value}, press{selector?,key},",
    "select{selector,value}, check{selector}, wait{ms}, wait_for{selector|text}, scroll{to:\"bottom\"|\"top\"|px},",
    "back, reload, extract{name,selector?,attr?}, extract_links{selector?}, extract_table{selector?},",
    "screenshot{name}, login{}, assert_text{text}.",
    "Rules:",
    "1) Start with goto to the starting URL (or a deeper URL you can infer from it).",
    "2) YOU CANNOT SEE THE PAGE, so never invent CSS selectors such as '#mw-content-text > div > p'.",
    "   Use visible text for clicking/filling ({\"action\":\"click\",\"text\":\"Search\"}, {\"action\":\"fill\",\"label\":\"Search\",\"value\":\"...\"}) and leave selector out of extract steps.",
    "3) For data collection use extract without a selector (the whole visible text is captured) or extract_table when a table is likely.",
    "4) Include one screenshot step in the middle. Do not use wait_for with short generic words like a country name.",
    "5) If the goal needs the user's own account, put {\"action\":\"login\"} once right after the first goto. Never invent credentials.",
    "6) Never plan payment, card entry, money transfer, captcha solving, or sign-up for other people.",
    "7) At most 10 steps. Two wait{ms:800} steps are enough.",
    "8) Do not add commentary outside the JSON."
  ].join("\n");

  function parseSteps(text) {
    var s = String(text || "");
    var a = s.indexOf("{"), b = s.lastIndexOf("}");
    if (a < 0 || b <= a) return null;
    try {
      var obj = JSON.parse(s.slice(a, b + 1));
      if (!obj || !Array.isArray(obj.steps)) return null;
      var ok = obj.steps.filter(function (x) { return x && typeof x.action === "string"; });
      if (!ok.length) return null;
      return ok.slice(0, 12);
    } catch (e) { return null; }
  }

  function makePlan(url, goal, useLogin, done) {
    var ask = "Starting URL: " + url + "\nGoal: " + goal +
      (useLogin ? "\nThe user will provide their own account credentials, so include one login step." : "");
    global.CPT_API.chat({
      mode: "precise",
      maxTokens: 1200,
      messages: [
        { role: "system", content: PLAN_SYS },
        { role: "user", content: ask }
      ]
    }).then(function (r) {
      var steps = parseSteps(r.text);
      if (!steps) return done(null);
      if (useLogin && !steps.some(function (s) { return s.action === "login"; })) {
        steps.splice(1, 0, { action: "login" });
      }
      done(steps);
    }).catch(function () { done(null); });
  }

  /* ── 진행 상태 그리기 ───────────────────────────────────── */
  function setLine(text, kind) {
    var el = $("browserStatusLine");
    if (!el) return;
    el.textContent = text || "";
    el.className = "bt-status" + (kind ? " " + kind : "");
  }

  function renderSteps(list) {
    var box = $("browserSteps");
    if (!box) return;
    if (!list || !list.length) { box.innerHTML = ""; return; }
    box.innerHTML = list.map(function (s) {
      return '<li class="' + (s.ok ? "ok" : "bad") + '">' +
        '<span class="bt-i">' + (s.ok ? "✓" : "✕") + "</span>" +
        "<b>" + esc(s.action) + "</b> " + esc(s.target || "") +
        '<small>' + (s.ms ? (s.ms / 1000).toFixed(1) + "s" : "") + "</small>" +
        (s.detail ? '<small class="bt-d">' + esc(s.detail) + "</small>" : "") +
        "</li>";
    }).join("");
  }

  function renderResult(task) {
    var empty = $("browserEmpty"), body = $("browserBody");
    if (empty) empty.hidden = !!task;
    if (body) body.hidden = !task;
    if (!task) return;
    state.last = task;

    var st = task.status;
    var label = st === "done" ? t("browserDone") : st === "blocked" ? t("browserBlocked")
      : st === "failed" ? t("browserFailed") : st === "cancelled" ? t("browserCancelled")
      : st === "queued" ? t("browserQueued") : t("browserRunning");
    var meta = $("browserMeta");
    if (meta) {
      meta.textContent = label + (task.elapsed_ms ? " · " + (task.elapsed_ms / 1000).toFixed(1) + "s" : "") +
        (task.progress && task.progress.total ? " · " + task.progress.done + "/" + task.progress.total : "");
    }
    renderSteps(task.steps);

    var blocked = $("browserBlockedBox");
    if (blocked) {
      if (task.blocked) {
        blocked.hidden = false;
        blocked.innerHTML = "<b>" + esc(t("browserBlockedTitle")) + "</b><p>" +
          esc(task.blocked.message || task.blocked.code) + "</p>" +
          '<p class="bt-sub">' + esc(t("browserBlockedHint")) + "</p>";
      } else { blocked.hidden = true; blocked.innerHTML = ""; }
    }

    var dataBox = $("browserData");
    if (dataBox) {
      var d = task.data || {}, html = "";
      if (task.final_url) html += '<p class="bt-sub">' + esc(t("browserFinalUrl")) + ": " +
        '<a href="' + esc(task.final_url) + '" target="_blank" rel="noopener">' + esc(task.final_url.slice(0, 90)) + "</a></p>";
      if (d.title) html += "<h4>" + esc(d.title) + "</h4>";
      var items = d.items || {};
      Object.keys(items).forEach(function (k) {
        html += '<div class="bt-item"><b>' + esc(k) + "</b><span>" + esc(String(items[k]).slice(0, 1200)) + "</span></div>";
      });
      if (d.headings && d.headings.length) {
        html += "<p class=\"bt-sub\">" + d.headings.slice(0, 8).map(esc).join(" · ") + "</p>";
      }
      if (d.tables && d.tables.length) {
        d.tables.forEach(function (rows) {
          if (!rows || !rows.length) return;
          html += '<div class="tablewrap"><table><tbody>' + rows.slice(0, 15).map(function (r) {
            return "<tr>" + String(r).split(" | ").map(function (c) { return "<td>" + esc(c) + "</td>"; }).join("") + "</tr>";
          }).join("") + "</tbody></table></div>";
        });
      }
      if (d.links && d.links.length) {
        html += '<p class="bt-sub">' + esc(t("browserLinks")) + ": " + d.links.slice(0, 8).map(function (l) {
          return '<a href="' + esc(l.h) + '" target="_blank" rel="noopener">' + esc((l.t || l.h).slice(0, 40)) + "</a>";
        }).join(" · ") + "</p>";
      }
      if (d.text && !items.length) html += '<p class="bt-text">' + esc(String(d.text).slice(0, 1500)) + "</p>";
      if (task.notes && task.notes.length) {
        html += '<p class="bt-sub">' + task.notes.map(esc).join("<br>") + "</p>";
      }
      dataBox.innerHTML = html;
    }

    var shots = $("browserShots");
    if (shots) {
      shots.innerHTML = (task.screenshots || []).map(function (s) {
        return '<figure class="bt-shot"><a href="' + BASE + esc(s.url) + '" target="_blank" rel="noopener">' +
          '<img loading="lazy" src="' + BASE + esc(s.url) + '" alt="' + esc(s.name) + '"></a>' +
          "<figcaption>" + esc(s.name) + "</figcaption></figure>";
      }).join("");
    }
  }

  /* ── 작업 실행 ──────────────────────────────────────────── */
  function post(path, body) {
    return fetch(BASE + path, {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", "X-Proxy-Token": TOKEN },
      body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        return { status: r.status, body: j };
      });
    });
  }

  function get(path) {
    return fetch(BASE + path, { cache: "no-store", headers: { "X-Proxy-Token": TOKEN } })
      .then(function (r) { return r.json().catch(function () { return {}; }); });
  }

  function wake() {
    var now = Date.now();
    if (now - state.woke < 120000) return;
    state.woke = now;
    fetch(BASE + "/health", { cache: "no-store", mode: "cors" }).catch(function () {});
  }

  function paintTrialRule() {
    var el = $("browserRule");
    if (!el) return;
    /* 요금제(5일 체험·크레딧 팩·Starter·Pro)와 상관없이 브라우저 작업 조건은 같다. */
    el.textContent = t("browserRuleTrial", { n: "", c: COST });
  }

  function stop() {
    if (!state.taskId) return;
    post("/api/browser/task/" + encodeURIComponent(state.taskId) + "/cancel", {});
    setLine(t("browserStopping"), "");
  }

  function poll() {
    if (!state.taskId || state.polling) return;
    state.polling = true;
    get("/api/browser/task/" + encodeURIComponent(state.taskId)).then(function (j) {
      state.polling = false;
      if (!j.ok) {
        if (j.error === "not_found") {
          setLine(t("browserLost"), "bad");
          finish();
        }
        return;
      }
      var task = j.task;
      if (task.status === "queued") {
        setLine(t("browserQueuedLine", { p: task.queue_position || 1 }));
      } else if (task.status === "running") {
        setLine(t("browserRunningLine", { d: (task.progress || {}).done || 0, t: (task.progress || {}).total || 0 }));
      }
      renderResult(task);
      if (["done", "failed", "blocked", "cancelled"].indexOf(task.status) >= 0) {
        finish(task);
        return;
      }
      if (Date.now() - state.started > MAX_WAIT_MS) {
        setLine(t("browserTimeout"), "bad");
        finish();
        return;
      }
      state.timer = setTimeout(poll, POLL_MS);
    }).catch(function () {
      state.polling = false;
      state.timer = setTimeout(poll, POLL_MS * 2);
    });
  }

  function finish(task) {
    if (state.timer) { clearTimeout(state.timer); state.timer = null; }
    if (global.CPT_JOBS && state.jobId) {
      var doneOk = !!(task && task.status === "done");
      global.CPT_JOBS.update(state.jobId, {
        status: doneOk ? "done" : "failed",
        note: task ? String(task.status || "") : "unknown",
        text: task && task.data ? JSON.stringify(task.data).slice(0, 4000) : "",
        sec: task && task.elapsed_ms ? task.elapsed_ms / 1000 : 0
      });
      state.jobId = null;
    }
    var btn = $("browserRunBtn");
    if (btn) { btn.disabled = false; btn.classList.remove("busy"); btn.querySelector(".run-label").textContent = t("run"); }
    var stopBtn = $("browserStopBtn");
    if (stopBtn) stopBtn.hidden = true;
    if (task) {
      setLine(task.status === "done" ? t("browserDoneLine", { s: ((task.elapsed_ms || 0) / 1000).toFixed(1) })
        : task.status === "blocked" ? t("browserBlocked") : t("browserFailed"),
        task.status === "done" ? "ok" : "bad");
      if (task.status !== "done") {
        global.CPT_CREDITS.refund(COST, "browser failed");
        toast(t("browserRefunded"), "info");
        paintCreditsUi();
      }
    }
    paintTrialRule();
  }

  function paintCreditsUi() {
    var el = $("creditCount");
    if (el && global.CPT_CREDITS) el.textContent = String(global.CPT_CREDITS.balance());
    var pill = $("creditPill");
    if (pill) pill.classList.remove("pulse");
  }

  function start() {
    if (state.timer) return;
    var urlEl = $("browserUrl"), goalEl = $("browserGoal");
    var url = (urlEl.value || "").trim();
    var goal = (goalEl.value || "").trim();
    if (!url) { toast(t("browserNeedUrl"), "warn"); urlEl.focus(); return; }
    if (!goal) { toast(t("browserNeedGoal"), "warn"); goalEl.focus(); return; }
    if (!/^https?:\/\//i.test(url)) { url = "https://" + url; urlEl.value = url; }

    var studio = global.CPT_STUDIO && global.CPT_STUDIO.settings ? global.CPT_STUDIO.settings() : null;
    if (studio && studio.browser === false) { toast(t("autoBrowserOff"), "warn"); return; }
    if (!global.CPT_CREDITS.unlimited() && global.CPT_CREDITS.leftRuns() <= 0) { toast(t("toastNoCredits"), "warn"); return; }
    if (!global.CPT_CREDITS.spend(COST)) {
      toast(t("toastNoCredits"), "warn");
      var p = $("pricing"); if (p) p.scrollIntoView({ behavior: "smooth" });
      return;
    }
    paintCreditsUi();
    if (global.CPT_JOBS) {
      var bj = global.CPT_JOBS.add({ kind: "browser", status: "running", instruction: url + " · " + goal });
      state.jobId = bj && bj.id;
    }

    var login = null;
    var luser = $("browserLoginUser"), lpass = $("browserLoginPass");
    if ($("browserLoginOn") && $("browserLoginOn").checked) {
      if (!luser.value.trim() || !lpass.value) { toast(t("browserNeedLogin"), "warn"); return; }
      login = { username: luser.value.trim(), password: lpass.value };
    }

    var btn = $("browserRunBtn");
    btn.disabled = true; btn.classList.add("busy");
    btn.querySelector(".run-label").textContent = t("browserPlanning");
    var stopBtn = $("browserStopBtn"); if (stopBtn) stopBtn.hidden = false;
    setLine(t("browserPlanning"), "");
    renderResult(null);

    makePlan(url, goal, !!login, function (steps) {
      var payload = { url: url, goal: goal, steps: steps || [], device_id: deviceId(),
                      locale: (document.documentElement.lang || "ko"),
                      plan: paid() ? "paid" : "trial", license: licenseCode() };
      if (login) payload.login = login;
      if (!steps) setLine(t("browserNoPlan"), "warn");
      post("/api/browser/task", payload).then(function (r) {
        if (lpass) lpass.value = "";
        if (r.status !== 200 || !r.body.ok) {
          finish();
          var why = (r.body && r.body.error) || ("HTTP " + r.status);
          if (why === "device_day") toast(t("browserTrialLimit"), "warn");
          else if (why === "ip_hour" || why === "ip_day") toast(t("browserRateLimit"), "warn");
          else toast(t("browserQueueFail") + " — " + why, "warn");
          global.CPT_CREDITS.refund(COST, "browser queue failed");
          paintCreditsUi();
          return;
        }
        if (!paid()) bumpTrial();
        paintTrialRule();
        state.taskId = r.body.task_id;
        state.started = Date.now();
        setLine(t("browserQueuedLine", { p: r.body.queue_position || 1 }), "");
        poll();
      }).catch(function () {
        if (lpass) lpass.value = "";
        finish();
        global.CPT_CREDITS.refund(COST, "browser net");
        paintCreditsUi();
        toast(t("browserOffline"), "warn");
      });
    });
  }

  function setupLogin() {
    var on = $("browserLoginOn"), box = $("browserLoginBox");
    if (!on || !box) return;
    var sync = function () { box.hidden = !on.checked; };
    on.addEventListener("change", sync);
    sync();
  }

  function init() {
    var btn = $("browserRunBtn");
    if (!btn) return;
    btn.addEventListener("click", start);
    var stopBtn = $("browserStopBtn");
    if (stopBtn) stopBtn.addEventListener("click", stop);
    var goalEl = $("browserGoal");
    if (goalEl) {
      goalEl.addEventListener("input", function () {
        var n = $("browserChar"); if (n) n.textContent = String(goalEl.value.length);
      });
    }
    var urlEl = $("browserUrl");
    if (urlEl) urlEl.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); if (goalEl) goalEl.focus(); }
    });
    setupLogin();
    paintTrialRule();
    // 언어를 바꾸면 JS로 그린 문구도 다시 그린다(HTML의 data-i18n 은 i18n 쪽에서 자동 처리)
    document.addEventListener("cpt:lang", function () {
      paintTrialRule();
      var m = $("browserMeta");
      if (m && state.last) renderResult(state.last);
    });
    // 이 화면이 보이면 실행기를 미리 깨운다(무료 플랜은 잠들어 있으면 첫 요청이 느리다)
    var sec = $("browser");
    if (sec && "IntersectionObserver" in global) {
      new IntersectionObserver(function (rows) {
        rows.forEach(function (r) { if (r.isIntersecting) wake(); });
      }, { threshold: 0.15 }).observe(sec);
    }
    document.addEventListener("cpt:sub", function (e) {
      if (e && e.detail && e.detail.sub === "browser") wake();
    });
    var link = document.querySelector('a[href="#browser"]');
    if (link) link.addEventListener("click", wake);
  }

  global.CPT_BROWSER = { init: init, start: start, wake: wake, render: renderResult, base: BASE };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})(window);
