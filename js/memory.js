/* Captain AI — 장기기억 (이 기기에만 저장) · 2026-12-16
 *
 *  왜: 세션이 바뀌면 어제 하던 일이 사라졌다(장기기억 46% — 피클 대비 최약 축).
 *  무엇: ① 대화가 끝날 때마다 세션 요약·핵심 맥락을 localStorage 에 자동 축적
 *        ② 다음 요청의 system 에 [LONG-TERM MEMORY] 블록으로 자동 주입
 *        ③ "이어서/계속/아까/어제" 라고 하면 직전 세션의 마지막 대화를 함께 붙인다
 *  원칙: 서버로 보내지 않는다(이 브라우저 localStorage 전용). 지어낸 기억을 쓰지 말라고 프롬프트에 명시.
 *  공개 API: CPT_MEMORY.record / promptBlock / wantsContinue / recent / clear / sessionId / newSession
 */
(function (global) {
  "use strict";

  var KEY = "cpt.memory.v1";
  var SID_FREE = "cpt.free.sid.v1";
  var SID_AGENT = "cpt.agent.sid.v1";
  var MAX_SESSIONS = 12;
  var MAX_TURNS = 10;

  function now() { return Date.now(); }

  function load() {
    try {
      var d = JSON.parse(localStorage.getItem(KEY) || "null");
      if (d && Object.prototype.toString.call(d.sessions) === "[object Array]") return d;
    } catch (e) {}
    return { sessions: [] };
  }

  function save(d) {
    try {
      while (d.sessions.length > MAX_SESSIONS) d.sessions.shift();
      localStorage.setItem(KEY, JSON.stringify(d));
      return true;
    } catch (e) { return false; }
  }

  function pad(n) { return ("0" + n).slice(-2); }

  function dayKey(ts) {
    var d = new Date(ts || now());
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  /* 마크다운 기호를 걷어낸 평문 */
  function plain(s) {
    return String(s == null ? "" : s)
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/`([^`]*)`/g, "$1")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]*)\]\(([^)]*)\)/g, "$1")
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/^[>\s]*[-*+]\s+/gm, "")
      .replace(/[*_~|]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function clip(s, n) {
    s = String(s == null ? "" : s);
    return s.length > n ? s.slice(0, n - 1).trim() + "…" : s;
  }

  function titleOf(text) {
    var t = plain(text);
    if (!t) return "(제목 없음)";
    /* 첫 문장(마침표·줄바꿈 기준)을 제목으로 */
    var m = t.match(/^(.{2,60}?)(?:[.?!。]|$)/);
    return clip(m ? m[1] : t, 56);
  }

  function uid() {
    return "s" + now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  /* 창별 세션 id — 새 대화를 누르면 새 세션으로 갈라진다 */
  function sessionId(win) {
    var k = win === "agent" ? SID_AGENT : SID_FREE;
    try {
      var v = localStorage.getItem(k);
      if (v && v.length >= 6) return v;
      v = uid();
      localStorage.setItem(k, v);
      return v;
    } catch (e) { return "mem-" + win; }
  }

  function newSession(win) {
    var k = win === "agent" ? SID_AGENT : SID_FREE;
    var v = uid();
    try { localStorage.setItem(k, v); } catch (e) {}
    return v;
  }

  /* 한 번의 주고받기 기록 */
  function record(win, sid, userText, aiText) {
    var u = plain(userText), a = plain(aiText);
    if (!u && !a) return null;
    var d = load();
    var s = null, i;
    for (i = 0; i < d.sessions.length; i++) {
      if (d.sessions[i].id === sid) { s = d.sessions[i]; break; }
    }
    if (!s) {
      s = { id: sid || uid(), win: win === "agent" ? "agent" : "free", at: now(), title: titleOf(userText), summary: "", turns: [] };
      d.sessions.push(s);
    }
    s.at = now();
    s.turns.push({ u: clip(u, 500), a: clip(a, 900), at: now() });
    if (s.turns.length > MAX_TURNS) s.turns = s.turns.slice(-MAX_TURNS);
    if (!s.title) s.title = titleOf(userText);
    /* 요약 — 첫 지시 + 마지막 답의 앞부분(추출 요약: 비용 0) */
    var head = clip(plain(userText), 120);
    var tail = clip(a, 180);
    s.summary = (head || s.title) + (tail ? " → " + tail : "");
    save(d);
    return s;
  }

  function wantsContinue(text) {
    return /(이어서|이어\s*서|계속|아까|전에|어제|지난번|지난\s*번|그거|그건|위에서|앞서|방금|이전에|resume|continue|as\s+before|earlier|previous)/i.test(String(text || ""));
  }

  /* 다음 요청의 system 에 붙일 기억 블록 — 관련 없으면 빈 문자열 */
  function promptBlock(win, currentText, excludeSid) {
    var d = load();
    if (!d.sessions.length) return "";
    var recent = [];
    for (var i = d.sessions.length - 1; i >= 0 && recent.length < 5; i--) {
      var s = d.sessions[i];
      if (excludeSid && s.id === excludeSid) continue;   /* 지금 이어지는 세션은 대화 기록으로 이미 들어간다 */
      recent.push(s);
    }
    if (!recent.length) return "";
    var lines = ["[LONG-TERM MEMORY — saved on this device only, not on the server]"];
    lines.push("Previous sessions (newest first):");
    recent.forEach(function (s) {
      var w = s.win === "agent" ? "agent" : "general";
      lines.push("- " + dayKey(s.at) + " [" + w + "] " + clip(s.title, 60) + " — " + clip(s.summary, 240));
    });
    if (wantsContinue(currentText)) {
      var last = d.sessions[d.sessions.length - 1];
      if (last && last.turns && last.turns.length) {
        lines.push("");
        lines.push("The user is continuing earlier work. Last session (" + dayKey(last.at) + ", " + clip(last.title, 50) + ") ended with:");
        last.turns.slice(-2).forEach(function (t) {
          if (t.u) lines.push("  User: " + clip(t.u, 400));
          if (t.a) lines.push("  You: " + clip(t.a, 500));
        });
      }
    }
    lines.push("Use this memory only when relevant; if the user says 이어서/계속/아까/어제, continue from the saved context above instead of starting over. Never invent memories beyond these lines.");
    return lines.join("\n");
  }

  function recent(n) {
    var d = load();
    return d.sessions.slice(-(n || 5)).reverse();
  }

  function count() { return load().sessions.length; }

  function clear() {
    try { localStorage.removeItem(KEY); } catch (e) {}
  }

  global.CPT_MEMORY = {
    KEY: KEY,
    record: record,
    promptBlock: promptBlock,
    wantsContinue: wantsContinue,
    recent: recent,
    count: count,
    clear: clear,
    sessionId: sessionId,
    newSession: newSession,
    plain: plain,
    clip: clip
  };
})(window);
