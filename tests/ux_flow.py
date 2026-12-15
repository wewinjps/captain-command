#!/usr/bin/env python3
"""캡틴 AI — 단계별 창 구조 실측 검증 (Playwright)

  python3 tests/ux_flow.py            # 로컬 (저장소를 8098 포트로 띄워 검증)
  python3 tests/ux_flow.py --live     # https://wewinjps.github.io/captain-command/

검증 항목
  ① 부팅 화면 — 골드 방패 C + 캡틴 AI/에이전트 커맨드센터 + 소개 문구, 1~3초 로딩
  ② 가입 유도 전용 화면 — '가입하면 5일 무료 · 무제한' 강조, 다른 화면(채팅·지시·관제·요금)은 보이지 않음
  ③ 접속 직후 첫 화면 = AI 채팅 하나뿐 (요금 배너·설정·관제 카드·통계 없음)
  ④ 채팅에서 지시하면 그 자리에서 바로 실행되고 결과가 같은 창으로 돌아온다 (+ 관제에 기록)
  ⑤ 두 번째 창 = 지시 (지시문·프리셋·예약·브라우저·템플릿·출력), 세 번째 창 = 관제
  + 요금제·설치/사용법은 창이 아니라 시트로 열린다 · 7개 언어 · 모바일 하단 창 바 · 가로 스크롤 0
  + ?adm=1(부팅 즉시 통과·가입 화면 없음) · AI 고객센터 · 공지 배너 자리 보존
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


def visible_text(page, sel):
    try:
        return page.inner_text(sel)
    except Exception:
        return ""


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
        check("boot.tagline", "한 줄" in boot_text and ("5일 무료" in boot_text), boot_text.replace("\n", " ")[:80])
        shot(page, "01-boot")

        page.wait_for_function("() => document.getElementById('boot').hidden === true", timeout=8000)
        dur = time.time() - t0
        info = page.evaluate("() => window.CPT_BOOT ? window.CPT_BOOT.info() : null")
        ms = (info or {}).get("ms") or int(dur * 1000)
        check("boot.duration-1to4s", 900 <= ms <= 4600, f"boot={ms}ms · wall={dur:.2f}s")
        check("boot.once-events", bool(info and info.get("endedAt")), info)

        # ══ ② 가입 유도 전용 화면 ══════════════════════════════
        page.wait_for_timeout(600)
        gate = page.locator("#introGate")
        check("gate.shown-new-user", gate.is_visible(), "")
        gtext = page.inner_text("#introGate")
        check("gate.five-day-hero", "가입하면 5일 무료" in gtext and "무제한" in gtext, gtext.replace("\n", " ")[:80])
        check("gate.five-day-cta", ("5일 무료" in gtext) and page.locator("#gateFree").is_visible(), "")
        # 반값 이벤트는 기본 OFF — 게이트에는 '이용권 · 충전 보기'가 뜨고, 켜면 50% 문구로 바뀐다
        pay_label = page.inner_text("#gatePay")
        check("gate.pay-cta", page.locator("#gatePay").is_visible()
              and ("50%" in pay_label or "이용권" in pay_label), pay_label)
        page.evaluate("() => localStorage.setItem('cpt.deal.on','1')")
        page.reload(wait_until="load")
        page.wait_for_timeout(4000)
        deal_text = page.inner_text("#introGate")
        check("gate.half-price", ("50%" in deal_text) and page.locator("#gatePay").is_visible(), deal_text.replace("\n", " ")[:90])
        page.evaluate("() => localStorage.removeItem('cpt.deal.on')")
        check("gate.signup-fields", page.locator("#gateName").is_visible() and page.locator("#gateEmail").is_visible() and page.locator("#gateAge").is_visible(), "")
        check("gate.privacy-note", "이 기기" in gtext and "서버" in gtext, "")
        # 가입 화면에는 다른 창을 붙이지 않는다
        check("gate.only-screen", page.evaluate("() => document.getElementById('appRoot').hidden === true")
              and page.locator("#panelChat").is_hidden() and page.locator("#panelAuto").is_hidden()
              and page.locator("#pricingSheet").is_hidden(), "")
        shot(page, "02-gate")

        page.fill("#gateName", "캡틴")
        page.fill("#gateEmail", "ux-flow-%d@example.com" % int(time.time()))
        page.select_option("#gateAge", "40s")
        page.click("#gateGo")
        page.wait_for_function("() => document.getElementById('introGate').hidden === true", timeout=15000)
        page.wait_for_timeout(500)
        user = page.evaluate("() => JSON.parse(localStorage.getItem('cpt.user.v1') || 'null')")
        age = page.evaluate("() => localStorage.getItem('cpt.age.v1')")
        check("gate.signup-saved", bool(user and user.get("nick") == "캡틴" and str(user.get("email", "")).startswith("ux-flow-")), user)
        check("gate.age-optional-saved", age == "40s", age)
        check("gate.closed-after-signup", page.locator("#introGate").is_hidden(), "")
        check("gate.app-shown-after", page.evaluate("() => document.getElementById('appRoot').hidden === false"), "")

        # ══ ③ 접속 직후 첫 화면 = 채팅 하나뿐 (깔끔) ═══════════════
        check("chat.open-main", page.locator("#panelChat").is_visible() and page.locator("#chatInput").is_visible(), "")
        check("chat.greet-name", "캡틴" in page.inner_text("#chatLog"), page.inner_text("#chatLog")[:60].replace("\n", " "))
        check("chat.tabs-3", page.locator(".app-tab").count() == 3, page.locator(".app-tab").count())
        check("chat.others-hidden", page.locator("#panelAuto").is_hidden() and page.locator("#panelOps").is_hidden()
              and page.locator("#pricingSheet").is_hidden() and page.locator("#browser").is_hidden()
              and page.locator("#templatesGrid").is_hidden(), "")
        visible_extra = page.evaluate("""() => ({
            priceCards: document.querySelectorAll('.price-card:not([hidden])').length,
            opsCardsVisible: [...document.querySelectorAll('.ops-card')].filter(e => e.offsetParent).length,
            autoSecVisible: [...document.querySelectorAll('.auto-sec')].filter(e => e.offsetParent).length,
            packsVisible: !!document.querySelector('#packsGrid') && !!document.querySelector('#packsGrid').offsetParent,
            hero: !!document.querySelector('.hero'),
            navLinks: [...document.querySelectorAll('.topnav a')].filter(e => e.offsetParent).length
        })""")
        chat_text = page.inner_text("#app")
        check("chat.clean-first-screen",
              visible_extra["opsCardsVisible"] == 0 and visible_extra["autoSecVisible"] == 0
              and visible_extra["packsVisible"] is False and visible_extra["hero"] is False
              and visible_extra["navLinks"] == 0
              and ("39,900" not in chat_text) and ("오늘 한 일" not in chat_text),
              visible_extra)
        fills = page.evaluate("""() => { const p = document.getElementById('panelChat').getBoundingClientRect();
            return { h: Math.round(p.height), vh: window.innerHeight, bottom: Math.round(p.bottom) }; }""")
        check("chat.fills-viewport", fills["h"] > fills["vh"] * 0.6 and fills["bottom"] <= fills["vh"] + 2, fills)
        shot(page, "03-chat-after-signup")

        # ══ ④ 채팅에서 바로 지시 → 즉시 실행 · 결과는 같은 창 ═══════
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
        t_send = time.time()
        page.click("#chatSend")
        # 다른 창으로 이동하지 않고 바로 실행된다 — 보낸 말풍선 + 진행 표시가 즉시 뜬다
        try:
            page.wait_for_function(
                "() => { const u = document.querySelector('#chatLog .msg.me'); return !!u && u.innerText.indexOf('핵심어') >= 0; }",
                timeout=3000)
            check("chat.runs-in-place", True, f"{time.time() - t_send:.2f}s")
        except Exception as e:
            check("chat.runs-in-place", False, repr(e)[:120])
        check("chat.no-screen-switch", page.locator("#panelChat").is_visible() and page.locator("#panelOps").is_hidden(), "")
        shot(page, "05-chat-running")

        if not (args.live and args.skiplive_chat):
            try:
                page.wait_for_function(
                    "() => { const b = document.querySelectorAll('#chatLog .msg.ai .bubble-md'); return b.length && b[b.length-1].innerText.length > 5; }",
                    timeout=120000)
                page.wait_for_timeout(600)
                reply = page.locator("#chatLog .msg.ai .bubble-md").last.inner_text()
                check("chat.ai-reply", len(reply) > 5, reply[:70].replace("\n", " "))
                check("chat.unlimited-kept", page.inner_text("#creditCount") == "∞", page.inner_text("#creditCount"))
                check("chat.export-buttons", page.locator("#chatLog .bubble-acts [data-act]").count() >= 4,
                      page.locator("#chatLog .bubble-acts [data-act]").all_inner_texts()[:4])
                shot(page, "06-chat-reply")
            except Exception as e:
                check("chat.ai-reply", False, repr(e)[:140])

        # 관제 창에도 같은 실행이 기록된다
        page.click("#tabBtnOps")
        page.wait_for_timeout(700)
        check("ops.logged-from-chat", page.locator("#opsList .ops-row").count() >= 1, page.locator("#opsList .ops-row").count())

        # ══ ⑤ 두 번째 창 — 지시 (프리셋 · 예약 · 브라우저 · 템플릿 · 출력) ══
        page.click("#tabBtnAuto")
        page.wait_for_timeout(500)
        check("auto.panel", page.locator("#panelAuto").is_visible() and page.locator("#panelChat").is_hidden(), "")
        check("auto.subtabs", page.locator(".sub-tab").count() == 4, page.locator(".sub-tab").count())
        check("auto.controls", all(page.locator(sel).is_visible() for sel in
              ["#autoMode", "#autoLength", "#autoLang", "#autoSchedTime", "#autoSchedInstr", "#autoQueueAuto"]), "")
        check("auto.presets", page.locator("#autoPresets .auto-preset").count() == 9, page.locator("#autoPresets .auto-preset").count())
        page.select_option("#autoLength", "detailed")
        page.check("#autoQueueAuto")
        page.fill("#autoSchedInstr", "매일 아침 할 일 3개를 표로 정리")
        page.wait_for_timeout(300)
        page.reload(wait_until="load")
        page.wait_for_timeout(1400)
        page.click("#tabBtnAuto")
        page.wait_for_timeout(500)
        check("auto.persist", page.input_value("#autoLength") == "detailed" and page.is_checked("#autoQueueAuto")
              and "표로 정리" in page.input_value("#autoSchedInstr"),
              f"{page.input_value('#autoLength')} / {page.is_checked('#autoQueueAuto')}")
        shot(page, "07-auto")

        page.click("[data-subtab='browser']")
        page.wait_for_timeout(500)
        check("browser.subpanel", page.locator("#browser").is_visible() and page.locator("#browserUrl").is_visible(), "")
        check("browser.engine-badge", "Chromium" in page.inner_text("#browserEngineBadge"), page.inner_text("#browserEngineBadge"))
        check("browser.limits-honest", ("캡차" in page.inner_text("#browser")) and ("카드" in page.inner_text("#browser")), "")
        shot(page, "08-browser")

        page.click("[data-subtab='tpl']")
        page.wait_for_timeout(400)
        check("templates.grid", page.locator("#templatesGrid .tpl").count() == 9, page.locator("#templatesGrid .tpl").count())
        page.locator("#templatesGrid .tpl").first.click()
        page.wait_for_timeout(500)
        check("templates.fills-chat", page.locator("#panelChat").is_visible() and len(page.input_value("#chatInput")) > 10,
              page.input_value("#chatInput")[:40])
        shot(page, "09-templates")

        page.click("#tabBtnAuto")
        page.wait_for_timeout(300)
        page.click("[data-subtab='out']")
        page.wait_for_timeout(300)
        check("auto.output-sub", page.locator("#autoOut").is_visible() and page.locator("#autoReset").is_visible(), "")

        # ══ 세 번째 창 — 관제 (오늘/전체 구분) ═══════════════════
        page.evaluate("""() => {
            const k = 'cpt.jobs.v1';
            const d = JSON.parse(localStorage.getItem(k) || '{"v":1,"items":[]}');
            d.items.push({id:'jold1', at: Date.now() - 5*86400000, day: '2020-01-01', kind:'chat',
                          instruction:'지난주 작업 기록', status:'done', text:'옛 결과입니다.', model:'test', sec:1});
            localStorage.setItem(k, JSON.stringify(d));
        }""")
        page.reload(wait_until="load")
        page.wait_for_timeout(1400)
        page.click("#tabBtnOps")
        page.wait_for_timeout(700)
        check("ops.panel", page.locator("#panelOps").is_visible() and page.locator("#panelAuto").is_hidden(), "")
        check("ops.stage-cards", page.locator(".ops-card").count() == 4, page.locator(".ops-card").count())
        today_n = page.inner_text("#cntToday")
        all_n = page.inner_text("#cntAll")
        check("ops.today-vs-all-distinct", int(today_n) >= 1 and int(all_n) == int(today_n) + 1, f"오늘={today_n} 전체={all_n}")
        check("ops.today-filter-label", "오늘 한 일" in page.inner_text("#opsFilterToday"), page.inner_text("#opsFilterToday"))
        check("ops.all-filter-label", "전체 한 일" in page.inner_text("#opsFilterAll"), page.inner_text("#opsFilterAll"))
        rows_today = page.locator("#opsList .ops-row").count()
        page.click("#opsFilterAll")
        page.wait_for_timeout(400)
        rows_all = page.locator("#opsList .ops-row").count()
        check("ops.filter-switch", rows_all == rows_today + 1, f"today rows={rows_today} all rows={rows_all}")
        page.locator("#opsList .ops-row").first.click()
        page.wait_for_timeout(300)
        check("ops.detail-open", page.locator("#opsDetail").is_visible(), page.inner_text("#opsDetailTitle")[:50])
        shot(page, "10-ops")
        page.click("#opsDetailClose")

        # ══ 요금제 — 창이 아니라 시트 ═══════════════════════════
        page.click("#moreBtn")
        page.wait_for_timeout(250)
        check("more.menu", page.locator("#moreMenu").is_visible(), "")
        page.click("[data-sheet='pricingSheet']")
        page.wait_for_timeout(600)
        check("pricing.sheet", page.locator("#pricingSheet").is_visible() and page.locator("#panelOps").is_visible(), "")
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
        shot(page, "11-pricing")
        page.click("#termMonth")
        page.wait_for_timeout(300)
        same = page.inner_text(".same-all")
        check("pricing.same-features-note", "100% 동일" in same and "브라우저" in same, same.replace("\n", " ")[:80])
        check("pricing.no-daily-refill", "자동 지급은 없습니다" in same and "2,500원" in same, same.replace("\n", " ")[-80:])
        page.click("#unlockInput")
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        check("pricing.sheet-esc-close", page.locator("#pricingSheet").is_hidden(), "")

        page.click("#creditPill")
        page.wait_for_timeout(400)
        cmodal = page.inner_text("#creditModal")
        check("credits.gauge-shown", "무제한" in cmodal or "오늘" in cmodal, cmodal.replace("\n", " ")[:80])
        page.click('#creditModal [data-close="creditModal"]')

        # ══ 설치 · 사용법 시트 + 보존 기능 ═══════════════════════
        page.click("#moreBtn")
        page.wait_for_timeout(200)
        page.click("[data-sheet='helpSheet']")
        page.wait_for_timeout(500)
        check("help.sheet", page.locator("#helpSheet").is_visible() and page.locator("#installCard").count() == 1, "")
        check("help.legal-links", page.locator("#helpSheet a[href*='legal/']").count() == 4, page.locator("#helpSheet a[href*='legal/']").count())
        shot(page, "12-help")
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)

        check("keep.three-screens", all(page.locator(s).count() == 1 for s in ["section#app", "section#panelAuto", "section#panelOps"]), "")
        check("keep.support", page.locator("#supportFab").is_visible(), "")
        page.click("#supportFab")
        page.wait_for_timeout(400)
        check("keep.support-open", page.locator("#supportPanel").is_visible(), "")
        page.click("#supportClose")

        # ?adm=1 — 부팅 즉시 통과 · 소개 화면 없음
        page.goto(base + "?adm=1", wait_until="load")
        page.wait_for_timeout(1200)
        check("adm.no-gate", page.locator("#introGate").is_hidden(), "")
        check("adm.fast-boot", page.locator("#boot").is_hidden(), "")
        shot(page, "13-adm")

        # ══ 7개 언어 ════════════════════════════════════════════
        lctx = browser.new_context(viewport={"width": 1280, "height": 900}, locale="ko-KR", service_workers="block")
        lp = lctx.new_page()
        lp.goto(base + "?lang=ko", wait_until="load")
        lp.wait_for_timeout(3800)
        def set_lang(page_obj, code):
            # 가입 화면이 떠 있는 동안에는 상단 바가 숨겨져 있으므로 값만 바꿔 change 를 보낸다
            page_obj.evaluate("(c) => { const s = document.getElementById('langSelect'); s.value = c; s.dispatchEvent(new Event('change')); }", code)
            page_obj.wait_for_timeout(350)

        got = {}
        for code in ["en", "ja", "zh", "es", "fr", "de"]:
            set_lang(lp, code)
            got[code] = (lp.inner_text("#introGate h2")[:28], lp.get_attribute("html", "lang"))
        ko = lp.evaluate("() => window.CPT_I18N.t('introHeadline')")
        miss = [c for c, v in got.items() if not v[0] or v[0] == ko or v[1] != c]
        check("i18n.gate-7-langs", not miss, f"miss={miss} ko={ko[:18]}")
        set_lang(lp, "en")
        tabs = lp.evaluate("() => [document.getElementById('tabBtnAuto').textContent, document.getElementById('tabBtnOps').textContent]")
        check("i18n.tab-labels", "Instruction" in tabs[0] and "Control" in tabs[1], tabs)
        lctx.close()

        # ══ 모바일 ══════════════════════════════════════════════
        mctx = browser.new_context(viewport={"width": 430, "height": 932}, locale="ko-KR", is_mobile=True,
                                   has_touch=True, service_workers="block")
        mp = mctx.new_page()
        mp.on("pageerror", lambda e: console_errors.append("pageerror: " + str(e)))
        mp.goto(base, wait_until="load")
        mp.wait_for_timeout(3800)
        check("mobile.gate-fits", mp.locator("#introGate").is_visible()
              and mp.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 2"),
              mp.evaluate("() => document.documentElement.scrollWidth - window.innerWidth"))
        shot(mp, "14-mobile-gate")
        mp.fill("#gateName", "모바일")
        mp.fill("#gateEmail", "ux-mobile-%d@example.com" % int(time.time()))
        mp.click("#gateGo")
        mp.wait_for_function("() => document.getElementById('introGate').hidden === true", timeout=15000)
        mp.wait_for_timeout(700)
        check("mobile.chat-no-hscroll", mp.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 2"),
              mp.evaluate("() => document.documentElement.scrollWidth"))
        check("mobile.first-screen-clean",
              mp.locator("#panelChat").is_visible() and mp.locator("#panelOps").is_hidden()
              and "요금" not in mp.evaluate("() => document.body.innerText"), "")
        tabs_fixed = mp.evaluate("""() => { const t = document.getElementById('appTabs').getBoundingClientRect();
            return { bottom: Math.round(window.innerHeight - t.bottom), h: Math.round(t.height),
                     visible: t.height > 30 && window.innerHeight - t.bottom < 30 }; }""")
        check("mobile.bottom-tabs", tabs_fixed["visible"], tabs_fixed)
        shot(mp, "15-mobile-chat")
        mp.tap("#tabBtnAuto")
        mp.wait_for_timeout(500)
        cols = mp.evaluate("() => getComputedStyle(document.querySelector('.auto-presets')).gridTemplateColumns.split(' ').length")
        check("mobile.presets-2col", cols == 2, cols)
        shot(mp, "16-mobile-auto")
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
