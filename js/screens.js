/* 캡틴 AI — 창(화면) 전환기
 *
 * 접속 후 화면은 딱 세 창이다.
 *   ① app        — AI 채팅 (기본 · 지시하면 그 창에서 바로 실행되고 결과가 같은 창으로 돌아온다)
 *   ② panelAuto  — 지시 (지시문 · 프리셋 · 예약/반복 · 브라우저 작업 · 템플릿 · 출력/알림)
 *   ③ panelOps   — 관제 (지시 · 가동 · 결과 · 오늘 한 일 / 전체 한 일)
 *
 * 한 번에 한 창만 보인다. 요금제·설치/사용법은 창이 아니라 시트(레이어)로 열어
 * 첫 화면에 요금·설정·관제가 함께 깔리지 않게 한다.
 *
 * 다른 스크립트는 window.CPT_SCREENS.go('ops') 처럼 부르고,
 * 필요하면 document 의 'cpt:screen' / 'cpt:sub' 이벤트를 듣는다.
 */
(function (global) {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var SCREEN = { chat: "app", auto: "panelAuto", ops: "panelOps" };
  var SUBS = { instr: "subInstr", browser: "subBrowser", tpl: "subTpl", out: "subOut" };
  var state = { screen: "chat", sub: "instr" };

  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  function emit(name, detail) {
    try { document.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (e) {}
  }

  function paintTabs() {
    each(document.querySelectorAll(".app-tab"), function (b) {
      var on = b.getAttribute("data-tab") === state.screen;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.setAttribute("tabindex", on ? "0" : "-1");
    });
    each(document.querySelectorAll(".sub-tab"), function (b) {
      var on = b.getAttribute("data-subtab") === state.sub;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
  }

  /* ── 창 전환 ───────────────────────────────────────────── */
  function go(name, opts) {
    opts = opts || {};
    var wantSub = null;
    if (name === "browser") { name = "auto"; wantSub = "browser"; }
    else if (name === "templates" || name === "tpl") { name = "auto"; wantSub = "tpl"; }
    else if (name === "instr") { name = "auto"; wantSub = "instr"; }
    if (!SCREEN[name]) name = "chat";

    state.screen = name;
    Object.keys(SCREEN).forEach(function (k) {
      var el = $(SCREEN[k]);
      if (el) el.hidden = k !== name;
    });
    if (wantSub) setSub(wantSub);
    paintTabs();
    closeSheets();
    document.documentElement.setAttribute("data-screen", name);

    if (name === "chat") {
      var log = $("chatLog");
      if (log) log.scrollTop = log.scrollHeight;
      if (opts.focus) {
        var ta = $("chatInput");
        if (ta) { try { ta.focus(); } catch (e) {} }
      }
    } else {
      try { global.scrollTo({ top: 0, behavior: opts.instant ? "auto" : "smooth" }); } catch (e) { global.scrollTo(0, 0); }
    }
    emit("cpt:screen", { screen: name, sub: state.sub });
  }

  /* ── 지시 창 안의 하위 화면 ────────────────────────────── */
  function setSub(name) {
    if (!SUBS[name]) name = "instr";
    state.sub = name;
    Object.keys(SUBS).forEach(function (k) {
      var el = $(SUBS[k]);
      if (el) el.hidden = k !== name;
    });
    paintTabs();
    emit("cpt:sub", { sub: name });
  }

  /* ── 시트 (요금제 · 설치/사용법) ───────────────────────── */
  function closeSheets() {
    each(document.querySelectorAll(".sheet"), function (s) {
      s.classList.remove("open");
      s.hidden = true;
    });
    document.body.classList.remove("sheet-open");
  }

  function openSheet(id, opts) {
    var el = $(id);
    if (!el) return;
    closeSheets();
    el.hidden = false;
    try { el.classList.add("open"); } catch (e) {}
    document.body.classList.add("sheet-open");
    if (opts && opts.anchor) {
      setTimeout(function () {
        var a = $(opts.anchor);
        if (a) { try { a.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) {} }
        else { try { el.querySelector(".sheet-body").scrollTop = 0; } catch (e) {} }
      }, 120);
    } else {
      try { el.querySelector(".sheet-body").scrollTop = 0; } catch (e) {}
    }
    var x = el.querySelector("[data-sheet-close]");
    if (x) { try { x.focus(); } catch (e) {} }
    emit("cpt:sheet", { id: id, open: true });
  }

  function isSheetOpen() {
    return !!document.querySelector(".sheet.open");
  }

  /* ── 상단 ⋯ 메뉴 ───────────────────────────────────────── */
  function bindMore() {
    var btn = $("moreBtn"), menu = $("moreMenu");
    if (!btn || !menu) return;
    function setOpen(on) {
      menu.hidden = !on;
      btn.setAttribute("aria-expanded", on ? "true" : "false");
    }
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      setOpen(menu.hidden);
    });
    document.addEventListener("click", function (e) {
      if (menu.hidden) return;
      if (menu.contains(e.target) || e.target === btn) return;
      setOpen(false);
    });
    each(menu.querySelectorAll("[data-sheet]"), function (b) {
      b.addEventListener("click", function () {
        setOpen(false);
        openSheet(b.getAttribute("data-sheet"));
      });
    });
    each(menu.querySelectorAll("[data-goto]"), function (b) {
      b.addEventListener("click", function () {
        setOpen(false);
        go(b.getAttribute("data-goto"));
      });
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !menu.hidden) setOpen(false);
    });
  }

  /* ── 창 탭 · 하위 탭 ───────────────────────────────────── */
  function bindTabs() {
    each(document.querySelectorAll(".app-tab"), function (b) {
      b.addEventListener("click", function () {
        go(b.getAttribute("data-tab"), { focus: true, instant: true });
      });
    });
    each(document.querySelectorAll(".sub-tab"), function (b) {
      b.addEventListener("click", function () { setSub(b.getAttribute("data-subtab")); });
    });
  }

  function bindSheets() {
    each(document.querySelectorAll(".sheet"), function (s) {
      s.addEventListener("click", function (e) { if (e.target === s) closeSheets(); });
    });
    each(document.querySelectorAll("[data-sheet-close]"), function (b) {
      b.addEventListener("click", function () { closeSheets(); });
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheets(); });
  }

  /* ── 예전 앵커(#pricing · #guide · #browser …)도 그대로 동작하게 ── */
  function routeHash(hash, opts) {
    var id = String(hash || "").replace(/^#/, "");
    if (!id) return false;
    if (id === "pricing") { openSheet("pricingSheet", opts); return true; }
    if (id === "unlock") { openSheet("pricingSheet", { anchor: "unlock" }); return true; }
    if (id === "guide" || id === "install") { openSheet("helpSheet"); return true; }
    if (id === "browser" || id === "templates" || id === "work" || id === "app" || id === "top") {
      go(id === "browser" || id === "templates" ? id : "chat");
      return true;
    }
    if (id === "chat" || id === "auto" || id === "ops") { go(id); return true; }
    return false;
  }

  function bindAnchors() {
    document.addEventListener("click", function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
      if (!a) return;
      if (routeHash(a.getAttribute("href"))) e.preventDefault();
    });
  }

  function init() {
    bindTabs();
    bindMore();
    bindSheets();
    bindAnchors();
    try {
      if (global.location.hash) routeHash(global.location.hash);
      else {
        /* 화면이 숨겨진 채 남지 않도록 한 번 정리한다 */
        Object.keys(SCREEN).forEach(function (k) {
          var el = $(SCREEN[k]);
          if (el) el.hidden = k !== state.screen;
        });
        Object.keys(SUBS).forEach(function (k) {
          var el = $(SUBS[k]);
          if (el) el.hidden = k !== state.sub;
        });
      }
    } catch (err) {}
    paintTabs();
    document.documentElement.setAttribute("data-screen", state.screen);
  }

  global.CPT_SCREENS = {
    go: go,
    sub: setSub,
    openSheet: openSheet,
    closeSheets: closeSheets,
    isSheetOpen: isSheetOpen,
    current: function () { return { screen: state.screen, sub: state.sub }; }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})(window);
