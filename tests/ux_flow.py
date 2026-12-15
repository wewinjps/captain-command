#!/usr/bin/env python3
"""캡틴 AI — 상용화 UX 5단계 실측 검증 (Playwright)

  python3 tests/ux_flow.py            # 로컬 (저장소를 8098 포트로 띄워 검증)
  python3 tests/ux_flow.py --live     # https://wewinjps.github.io/captain-command/

검증 항목
  ① 로고 부팅 화면 — 골드 방패 C + 캡틴 AI/에이전트 커맨드센터, 2~4초 로딩, ?adm=1 은 즉시 통과
  ② 신규 유저 소개 — 5일 무료 체험 강조 · 첫 가입 50% 반값 · 간단 가입(닉네임·이메일·연령대)
     가입/유료/관리자 유저에게는 다시 뜨지 않는다
  ③ 피클형 채팅 — 말풍선 · 사진/파일/동영상 첨부 · 복사/.md/.txt/PDF 내보내기
  ④ 자동화 설정 — AI·브라우저·출력·일정·알림 설정과 프리셋, 다시 열어도 저장 유지
  ⑤ 관제·지시·가동·결과 — 4단계 카드 + 「오늘 한 일」/「전체 한 일」 구분(건수까지)
  + 요금제: 30일 / 1년 전환, 원 단위 표기, 첫 가입 50% 반값, 요금제 무관 동일 기능 · 매일 기본 크레딧
  + 기존 6탭(채팅·작업실·브라우저 작업·템플릿·가격·사용법) · AI 고객센터 · 공지 배너 · ?adm=1 보존
  + 7개 언어 · 모바일(430px) 가로 스크롤 0
"""
import argparse
import http.server
import json
import os
import socketserver
import sys
import threading
import time

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "browser", "ux")
os.makedirs(SHOTS, exist_ok=True)
results = []


def check(name, ok, detail=""):
    results.append((name, bool(ok), str(detail)))
    print(("PASS " if ok else "FAIL ") + name + ((" — " + str(detail)) if detail else ""))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass


class Server(socketserver.TCPServer):
    allow_reuse_address = True


def shot(page, name, full=False):
    try:
        page.screenshot(path=os.path.join(SHOTS, name + ".png"), full_page=full)
    except Exception:
        pass


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true")
    ap.add_argument("--port", type=int, default=8098)
    ap.add_argument("--skiplive-chat", action="store_true", help="live 모드에서 크레딧을 쓰는 실채팅 검증을 건너뛴다")
    args = ap.parse_args()

    base = "https://wewinjps.github.io/captain-command/" if args.live else f"http://127.0.0.1:{args.port}/"
    httpd = None
    if not args.live:
        httpd = Server(("127.0.0.1", args.port), Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()

    console_errors = []
    attach_dir = os.path.join(ROOT, "tests", ".fixtures")
    os.makedirs(attach_dir, exist_ok=True)
    txt_path = os.path.join(attach_dir, "ux-note.txt")
    with open(txt_path, "w", encoding="utf-8") as f:
        f.write("캡틴 AI 테스트 첨부 파일입니다.\n핵심어: 무인 자동화 파이프라인\n")

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-sandbox"])

        # ══ ① 부팅 화면 — 신규 접속 ═════════════════════════════
        ctx = browser.new_context(viewport={"width": 1280, "height": 900}, locale="ko-KR", service_workers="block")
        page = ctx.new_page()
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: console_errors.append("pageerror: " + str(e)))

        t0 = time.time()
        page.goto(base, wait_until="load")
        page.wait_for_timeout(400)
        boot_visible = page.locator("#boot").is_visible()
        boot_text = page.inner_text("#boot")
        shield = page.evaluate("() => { const i = document.querySelector('#boot img'); return i ? (i.complete && i.naturalWidth > 0) : false; }")
        check("boot.visible", boot_visible, "")
        check("boot.brand", ("캡틴" in boot_text and "AI" in boot_text) and "커맨드" in boot_text, boot_text.replace("\n", " ")[:60])
        check("boot.gold-shield", shield, shield)
        shot(page, "01-boot")

        page.wait_for_function("() => document.getElementById('boot').hidden === true", timeout=8000)
        dur = time.time() - t0
        info = page.evaluate("() => window.CPT_BOOT ? window.CPT_BOOT.info() : null")
        ms = (info or {}).get("ms") or int(dur * 1000)
        check("boot.duration-2to4s", 1900 <= ms <= 4600, f"boot={ms}ms · wall={dur:.2f}s")
        check("boot.once-events", bool(info and info.get("endedAt")), info)

        # ══ ② 신규 유저 소개 + 간단 가입 ════════════════════════
        page.wait_for_timeout(600)
        gate = page.locator("#introGate")
        check("gate.shown-new-user", gate.is_visible(), "")
        gtext = page.inner_text("#introGate")
        check("gate.five-day-cta", ("5일 무료" in gtext) and page.locator("#gateFree").is_visible(), gtext.replace("\n", " ")[:70])
        check("gate.half-price", ("50%" in gtext) and page.locator("#gatePay").is_visible(), "")
        check("gate.signup-fields", page.locator("#gateName").is_visible() and page.locator("#gateEmail").is_visible() and page.locator("#gateAge").is_visible(), "")
        check("gate.privacy-note", "이 기기" in gtext and "서버" in gtext, "")
        shot(page, "02-gate")

        page.fill("#gateName", "캡틴")
        page.fill("#gateEmail", "ux-flow-%d@example.com" % int(time.time()))
        page.select_option("#gateAge", "40s")
        page.click("#gateGo")
        # 무료 체험 중복 확인(서버)이 끝난 뒤 닫힌다 — 최대 15초 기다린다
        page.wait_for_function("() => document.getElementById('introGate').hidden === true", timeout=15000)
        page.wait_for_timeout(400)
        user = page.evaluate("() => JSON.parse(localStorage.getItem('cpt.user.v1') || 'null')")
        age = page.evaluate("() => localStorage.getItem('cpt.age.v1')")
        check("gate.signup-saved", bool(user and user.get("nick") == "캡틴" and str(user.get("email", "")).startswith("ux-flow-")), user)
        check("gate.age-optional-saved", age == "40s", age)
        check("gate.closed-after-signup", page.locator("#introGate").is_hidden(), "")
        shot(page, "03-chat-after-signup")

        # ══ ③ 채팅 · 첨부 · 내보내기 ═════════════════════════════
        check("chat.open-main", page.locator("#panelChat").is_visible() and page.locator("#chatInput").is_visible(), "")
        check("chat.greet-name", "캡틴" in page.inner_text("#chatLog"), page.inner_text("#chatLog")[:60].replace("\n", " "))
        check("chat.tabs-3", page.locator(".app-tab").count() == 3, page.locator(".app-tab").count())

        page.click("#chatPlus")
        page.wait_for_timeout(200)
        check("chat.attach-menu", page.locator("#chatAttachMenu").is_visible() and page.locator("#chatAttachMenu [data-attach]").count() == 3,
              page.locator("#chatAttachMenu [data-attach]").count())
        page.click("#chatAttachMenu [data-attach='file']")
        page.set_input_files("#fileDoc", txt_path)
        page.wait_for_timeout(700)
        tray = page.inner_text("#chatTray")
        check("chat.file-attached", page.locator("#chatTray").is_visible() and "ux-note" in tray, tray.replace("\n", " "))
        check("chat.file-read-toast", "읽었" in page.inner_text("#toast"), page.inner_text("#toast")[:60])
        shot(page, "04-chat-attach")

        page.fill("#chatInput", "첨부한 파일의 핵심어를 한 줄로 알려줘.")
        page.click("#chatSend")
        try:
            page.wait_for_function(
                "() => { const b = document.querySelectorAll('#chatLog .msg.ai .bubble-md'); return b.length && b[b.length-1].innerText.length > 5; }",
                timeout=120000)
            page.wait_for_timeout(600)
            reply = page.locator("#chatLog .msg.ai .bubble-md").last.inner_text()
            check("chat.ai-reply", len(reply) > 5, reply[:70].replace("\n", " "))
            check("chat.unlimited-kept", page.inner_text("#creditCount") == "∞", page.inner_text("#creditCount"))
            acts = page.locator("#chatLog .bubble-acts [data-act]").last
            check("chat.export-buttons", page.locator("#chatLog .bubble-acts [data-act]").count() >= 4,
                  page.locator("#chatLog .bubble-acts [data-act]").all_inner_texts()[:4])
            shot(page, "05-chat-reply")
        except Exception as e:
            check("chat.ai-reply", False, repr(e)[:140])

        # ══ ④ 자동화 설정 ═══════════════════════════════════════
        page.click("#tabBtnAuto")
        page.wait_for_timeout(400)
        check("auto.panel", page.locator("#panelAuto").is_visible(), "")
        check("auto.controls", all(page.locator(sel).is_visible() for sel in
              ["#autoMode", "#autoLength", "#autoLang", "#autoOut", "#autoSchedTime", "#autoSchedInstr", "#autoNotify"]), "")
        check("auto.presets", page.locator("#autoPresets .auto-preset").count() == 9, page.locator("#autoPresets .auto-preset").count())
        page.select_option("#autoLength", "detailed")
        page.check("#autoSound")
        page.fill("#autoSchedInstr", "매일 아침 할 일 3개를 표로 정리")
        page.wait_for_timeout(300)
        page.reload(wait_until="load")
        page.wait_for_timeout(1200)
        page.click("#tabBtnAuto")
        page.wait_for_timeout(500)
        check("auto.persist", page.input_value("#autoLength") == "detailed" and page.is_checked("#autoSound")
              and "표로 정리" in page.input_value("#autoSchedInstr"),
              f"{page.input_value('#autoLength')} / {page.is_checked('#autoSound')}")
        shot(page, "06-auto")

        # ══ ⑤ 관제 · 지시 · 가동 · 결과 (오늘/전체 구분) ═══════════
        page.evaluate("""() => {
            const k = 'cpt.jobs.v1';
            const d = JSON.parse(localStorage.getItem(k) || '{"v":1,"items":[]}');
            d.items.push({id:'jold1', at: Date.now() - 5*86400000, day: '2020-01-01', kind:'work',
                          instruction:'지난주 작업 기록', status:'done', text:'옛 결과입니다.', model:'test', sec:1});
            localStorage.setItem(k, JSON.stringify(d));
        }""")
        page.reload(wait_until="load")
        page.wait_for_timeout(1200)
        page.click("#tabBtnOps")
        page.wait_for_timeout(700)
        check("ops.panel", page.locator("#panelOps").is_visible(), "")
        check("ops.stage-cards", page.locator(".ops-card").count() == 4, page.locator(".ops-card").count())
        today_n = page.inner_text("#cntToday")
        all_n = page.inner_text("#cntAll")
        check("ops.today-vs-all-distinct", today_n == "1" and all_n == "2", f"오늘={today_n} 전체={all_n}")
        check("ops.today-filter-label", "오늘 한 일" in page.inner_text("#opsFilterToday"), page.inner_text("#opsFilterToday"))
        check("ops.all-filter-label", "전체 한 일" in page.inner_text("#opsFilterAll"), page.inner_text("#opsFilterAll"))
        rows_today = page.locator("#opsList .ops-row").count()
        page.click("#opsFilterAll")
        page.wait_for_timeout(400)
        rows_all = page.locator("#opsList .ops-row").count()
        check("ops.filter-switch", rows_today == 1 and rows_all == 2, f"today rows={rows_today} all rows={rows_all}")
        page.locator("#opsList .ops-row").first.click()
        page.wait_for_timeout(300)
        check("ops.detail-open", page.locator("#opsDetail").is_visible(), page.inner_text("#opsDetailTitle")[:50])
        shot(page, "07-ops")
        page.click("#opsDetailClose")

        # ══ 요금제 · 크레딧 제도 ════════════════════════════════
        page.evaluate("() => document.getElementById('pricing').scrollIntoView()")
        page.wait_for_timeout(500)
        month_txt = page.inner_text("#plansGrid")
        check("pricing.month-prices", "39,900원" in month_txt, month_txt.replace("\n", " ")[:80])
        check("pricing.term-switch", page.locator(".term-btn").count() == 2 and page.locator("#termYear").is_visible(), "")
        page.click("#termYear")
        page.wait_for_timeout(400)
        year_txt = page.inner_text("#plansGrid")
        check("pricing.year-prices", "399,000원" in year_txt, year_txt.replace("\n", " ")[:80])
        urls = page.eval_on_selector_all("#plansGrid [data-buy]", "els => els.map(e => e.getAttribute('data-url'))")
        check("pricing.year-checkout", all(u and u.endswith("/captain-ai-year") for u in urls), urls)
        check("pricing.year-term-note", page.locator("#termNote").is_visible(), "")
        check("pricing.deal-off-default", "반값" not in month_txt and "반값" not in year_txt, "")
        shot(page, "08-pricing-year")
        page.click("#termMonth")
        page.wait_for_timeout(300)
        same = page.inner_text(".same-all")
        check("pricing.same-features-note", "100% 동일" in same and "브라우저" in same, same.replace("\n", " ")[:80])
        check("pricing.no-daily-refill", "자동 지급은 없습니다" in same and "2,500원" in same, same.replace("\n", " ")[-80:])
        page.click("#creditPill")
        page.wait_for_timeout(400)
        cmodal = page.inner_text("#creditModal")
        check("credits.gauge-shown", "무제한" in cmodal or "오늘" in cmodal, cmodal.replace("\n", " ")[:80])
        page.click('#creditModal [data-close="creditModal"]')

        # ══ 기존 기능 보존 ═══════════════════════════════════════
        check("keep.six-sections", all(page.locator("section" + s).count() == 1 for s in ["#app", "#work", "#browser", "#templates", "#pricing", "#guide"]), "")
        check("keep.browser-task", page.locator("#browserRunBtn").is_visible() and "Chromium" in page.inner_text("#browserEngineBadge"), "")
        check("keep.browser-same-all-plans", "동일" in page.inner_text("#browserRule"), page.inner_text("#browserRule"))
        check("keep.templates", page.locator("#templatesGrid .tpl").count() == 9, page.locator("#templatesGrid .tpl").count())
        check("keep.support", page.locator("#supportFab").is_visible(), "")
        page.click("#supportFab")
        page.wait_for_timeout(400)
        check("keep.support-open", page.locator("#supportPanel").is_visible(), "")
        page.click("#supportClose")

        # ?adm=1 — 부팅 즉시 통과 · 소개 화면 없음
        page.goto(base + "?adm=1", wait_until="load")
        page.wait_for_timeout(1100)
        check("adm.no-gate", page.locator("#introGate").is_hidden(), "")
        check("adm.fast-boot", page.locator("#boot").is_hidden(), "")
        shot(page, "09-adm")

        # ══ 7개 언어 ════════════════════════════════════════════
        lctx = browser.new_context(viewport={"width": 1280, "height": 900}, locale="ko-KR", service_workers="block")
        lp = lctx.new_page()
        lp.goto(base + "?lang=ko", wait_until="load")
        lp.wait_for_timeout(3600)
        got = {}
        for code in ["en", "ja", "zh", "es", "fr", "de"]:
            lp.select_option("#langSelect", code)
            lp.wait_for_timeout(350)
            got[code] = (lp.inner_text("#introGate h2")[:28], lp.get_attribute("html", "lang"))
        ko = lp.evaluate("() => window.CPT_I18N.t('introHeadline')")
        miss = [c for c, v in got.items() if not v[0] or v[0] == ko or v[1] != c]
        check("i18n.gate-7-langs", not miss, f"miss={miss} ko={ko[:18]}")
        lp.select_option("#langSelect", "en")
        lp.wait_for_timeout(300)
        check("i18n.term-year-en", "One year" in lp.inner_text(".term-switch"), lp.inner_text(".term-switch").replace("\n", " ")[:50])
        lctx.close()

        # ══ 모바일 ══════════════════════════════════════════════
        mctx = browser.new_context(viewport={"width": 430, "height": 932}, locale="ko-KR", is_mobile=True,
                                   has_touch=True, service_workers="block")
        mp = mctx.new_page()
        mp.on("pageerror", lambda e: console_errors.append("pageerror: " + str(e)))
        mp.goto(base, wait_until="load")
        mp.wait_for_timeout(3600)
        check("mobile.gate-fits", mp.locator("#introGate").is_visible()
              and mp.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 2"),
              mp.evaluate("() => document.documentElement.scrollWidth - window.innerWidth"))
        shot(mp, "10-mobile-gate")
        mp.fill("#gateName", "모바일")
        mp.fill("#gateEmail", "ux-mobile-%d@example.com" % int(time.time()))
        mp.click("#gateGo")
        mp.wait_for_function("() => document.getElementById('introGate').hidden === true", timeout=15000)
        mp.wait_for_timeout(600)
        mp.evaluate("() => document.getElementById('app').scrollIntoView()")
        mp.wait_for_timeout(400)
        check("mobile.chat-no-hscroll", mp.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 2"),
              mp.evaluate("() => document.documentElement.scrollWidth"))
        shot(mp, "11-mobile-chat")
        mctx.close()
        ctx.close()
        browser.close()

    if httpd:
        httpd.shutdown()

    soft = [e for e in console_errors if not e.startswith("Failed to load resource")]
    check("console.errors-0", not soft, "; ".join(soft[:3]))

    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print(f"\n{passed}/{total} 통과")
    fails = [r for r in results if not r[1]]
    if fails:
        print("실패:")
        for n, _, d in fails:
            print("  -", n, "|", d[:160])
    with open(os.path.join(SHOTS, "ux-report.json"), "w", encoding="utf-8") as f:
        json.dump({"passed": passed, "total": total,
                   "results": [{"name": n, "ok": ok, "detail": d} for n, ok, d in results]},
                  f, ensure_ascii=False, indent=2)
    return 0 if not fails else 1


if __name__ == "__main__":
    sys.exit(main())
