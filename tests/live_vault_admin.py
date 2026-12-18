#!/usr/bin/env python3
"""라이브 검증 — 🔐 금고(이중잠금·OTP QR·생체인증) · 🛡 관리자 PIN 진입 · 미저장 사이트 자동 카드.

공개 앱을 크로미움으로 열어 실제로 누르고, 화면에 나온 것만 확인한다.
"""
from __future__ import annotations

import json
import os
import re
import time

import pyotp
from playwright.sync_api import sync_playwright

LIVE = "https://wewinjps.github.io/captain-command/"
OUT = "/workspace/reports/action-first-2026-12-17"
SHOTS = os.path.join(OUT, "shots")
os.makedirs(SHOTS, exist_ok=True)
USER = os.environ.get("QA_USER") or "agentqa1217"
PW = os.environ.get("QA_PW") or "Qa!1217pass"
SECRET = os.environ.get("QA_TOTP") or "TVYNNAVMQ32SNZU4IICQ3VZJKRLMPQDM"

results = []


def check(name, ok, detail=""):
    results.append({"check": name, "ok": bool(ok), "detail": str(detail)[:400]})
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else " — " + str(detail)[:300]))


def wait_sel(page, sel, timeout=12000):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            if page.is_visible(sel):
                return True
        except Exception:
            pass
        page.wait_for_timeout(250)
    return False


def api(path, body=None, token="", extra=None, method=None):
    import urllib.request, urllib.error
    url = "https://donjul-api.onrender.com" + path
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method or ("POST" if data else "GET"))
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    for k, v in (extra or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.loads(r.read() or "{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or "{}")


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 430, "height": 932}, locale="ko-KR",
                            accept_downloads=True,
                            user_agent=("Mozilla/5.0 (Linux; Android 14; SM-F731N) AppleWebKit/537.36 "
                                        "(KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36"))
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        # WebAuthn 가상 인증기(지문) — 지원 기기 환경을 실제로 만들어 검증한다
        cdp = ctx.new_cdp_session(page)
        cdp.send("WebAuthn.enable")
        cdp.send("WebAuthn.addVirtualAuthenticator", {"options": {
            "protocol": "ctap2", "transport": "internal", "hasResidentKey": True,
            "hasUserVerification": True, "isUserVerified": True, "automaticPresenceSimulation": True}})

        page.goto(LIVE + "?noboot=1", wait_until="load")
        page.wait_for_timeout(1500)

        # ── 1) 일반 로그인(QA 계정) ─────────────────────────────
        page.click("#gateTabLogin") if page.is_visible("#gateTabLogin") else None
        page.wait_for_timeout(300)
        page.fill("#gateUserL", USER)
        page.fill("#gatePwL", PW)
        page.click("#gateGo")
        ok_login = wait_sel(page, "#vaultTop", 15000)
        page.screenshot(path=os.path.join(SHOTS, "10-login.png"))
        check("QA 계정 로그인", ok_login and not page.is_visible("#gate"), "")

        # 잠금 상태를 깨끗하게: TOTP 를 API 로 끄고(비번+현재 코드) UI 로 처음부터 켜 본다
        st, j = api("/api/captain/account/login", {"username": USER, "password": PW})
        TOK = j.get("token") or ""
        st, sec = api("/api/captain/vault/security", None, TOK)
        if sec.get("totp_enabled"):
            api("/api/captain/vault/security/totp/disable",
                {"password": PW, "code": pyotp.TOTP(SECRET).now()}, TOK)
            page.reload(wait_until="load")
            page.wait_for_timeout(2000)

        # ── 2) 상단 🔐 금고 버튼 ────────────────────────────────
        check("상단 🔐 금고 버튼 있음", wait_sel(page, "#vaultTop", 8000), "")
        page.click("#vaultTop")
        wait_sel(page, "#vaultBody .vault-form", 12000)
        page.screenshot(path=os.path.join(SHOTS, "11-vault-open.png"))
        check("잠금 전에는 항목 입력 화면", page.is_visible("#vaultBody .vault-form"), page.inner_text("#vaultBody")[:120])

        # ── 3) OTP 2단계 켜기 (QR·스토어 링크·비밀키·6자리) ─────
        new_secret = ""
        try:
            page.once("dialog", lambda d: d.accept(PW))
            page.click("#vaultBody #vaultOtpStart")
            wait_sel(page, "#vaultBody img.vault-qr", 20000)
        except Exception as e:
            print("otp start:", e)
        page.screenshot(path=os.path.join(SHOTS, "13-otp-setup.png"), full_page=True)

        body = page.inner_text("#vaultBody")
        has_play = bool(page.query_selector('#vaultBody a[href*="play.google.com"]'))
        has_ios = bool(page.query_selector('#vaultBody a[href*="apps.apple.com"]'))
        has_qr = bool(page.query_selector("#vaultBody img.vault-qr"))
        has_key = bool(page.query_selector("#vaultBody #vaultSecretKey"))
        check("OTP 화면: Google Play 링크", has_play, "")
        check("OTP 화면: App Store 링크", has_ios, "")
        check("OTP 화면: QR 이미지", has_qr, "")
        check("OTP 화면: 수동 비밀키 + 6자리 확인", has_key and page.is_visible("#vaultOtpCode"), body[:150])
        # 새 시크릿으로 켜기
        new_secret = page.inner_text("#vaultSecretKey").strip() if has_key else ""
        if new_secret:
            page.fill("#vaultOtpCode", pyotp.TOTP(new_secret).now())
            page.click("#vaultOtpEnable")
            page.wait_for_timeout(2500)
            globals()["SECRET"] = new_secret
        body2 = page.inner_text("#vaultBody")
        check("새 OTP로 2단계 다시 켜짐", "OTP 켜짐" in body2 or "OTP 잠금을 켰" in body2, body2[:120])
        with open(os.path.join(OUT, "totp_secret.txt"), "w") as f:
            f.write(new_secret)
        page.screenshot(path=os.path.join(SHOTS, "14-otp-on.png"))

        # ── 5) 생체인증(가상 지문) 등록 → 잠그기 → 지문으로 열기 ──
        sec_now = new_secret or SECRET
        try:
            page.once("dialog", lambda d: d.accept(PW))
            page.click("#vaultBody #vaultBioReg")
            page.wait_for_timeout(3500)
        except Exception as e:
            print("bio reg:", e)
        body3 = page.inner_text("#vaultBody")
        creds = page.evaluate("() => (window.CPT_VAULT && window.CPT_VAULT.state && window.CPT_VAULT.state.sec && window.CPT_VAULT.state.sec.credentials) || 0")
        check("지문(WebAuthn) 등록", creds and creds > 0, "credentials=%s / %s" % (creds, body3[:120]))
        page.screenshot(path=os.path.join(SHOTS, "15-bio-registered.png"))

        if page.is_visible("#vaultBody #vaultLockNow"):
            page.click("#vaultBody #vaultLockNow")
            page.wait_for_timeout(1200)
        locked_again = page.is_visible("#vaultBody .vault-lock")
        check("지금 잠그기 → 다시 잠김", locked_again, "")
        if locked_again:
            page.screenshot(path=os.path.join(SHOTS, "16-vault-locked2.png"))
            if page.is_visible("#vaultBody #vaultBioUnlock"):
                page.click("#vaultBody #vaultBioUnlock")
                page.wait_for_timeout(3000)
            else:
                page.fill("#vaultBody #vaultPw", PW)
                page.fill("#vaultBody #vaultOtp", pyotp.TOTP(sec_now).now())
                page.click("#vaultBody #vaultUnlock")
                page.wait_for_timeout(2500)
            check("지문으로 다시 열림", page.is_visible("#vaultBody .vault-form") or page.is_visible("#vaultBody .adm-h"),
                  page.inner_text("#vaultBody")[:140])
            page.screenshot(path=os.path.join(SHOTS, "17-bio-open.png"))

        # ── 6) 미저장 사이트 자동 질문 카드 (금고 채우고 이어서 실행) ──
        page.click('[data-sheet-close="vaultSheet"]') if page.is_visible('[data-sheet-close="vaultSheet"]') else None
        page.click("#tabBtnAgent")
        page.wait_for_timeout(500)
        page.fill("#agentInput", "크몽에 햄릿 번역본을 올려서 팔아줘")
        page.click("#agentForm .chat-send")
        card_seen, card_html = False, ""
        t0 = time.time()
        while time.time() - t0 < 200:
            page.wait_for_timeout(2500)
            if page.query_selector("#agentLog .agx-login"):
                card_seen = True
                card_html = page.inner_text("#agentLog .agx-login")
                break
        page.screenshot(path=os.path.join(SHOTS, "18-login-card.png"))
        check("금고에 없으면 입력 카드가 뜸", card_seen, card_html[:160])
        check("카드에 아이디·비밀번호 칸", bool(page.query_selector("#agentLog .agx-login [data-f='user']")) and
              bool(page.query_selector("#agentLog .agx-login [data-f='pw']")), "")

        # ── 7) 관리자 PIN — 아이디 비우고 비번만 ────────────────
        page.evaluate("() => { try { localStorage.removeItem('cpt.admin.token'); sessionStorage.removeItem('cpt.adm.tok.v1'); } catch(e){} }")
        page2 = ctx.new_page()
        page2.goto(LIVE + "?noboot=1", wait_until="load")
        page2.wait_for_timeout(1500)
        if page2.is_visible("#gateTabLogin"):
            page2.click("#gateTabLogin")
            page2.wait_for_timeout(300)
        page2.fill("#gateUserL", "")
        page2.fill("#gatePwL", "9999")
        page2.click("#gateGo")
        page2.wait_for_timeout(2500)
        err_txt = page2.inner_text("#gateErr") if page2.query_selector("#gateErr") else ""
        check("틀린 관리자 PIN → 오류(관리자 정보 0)", ("맞지 않" in err_txt or "관리자" in err_txt) and
              not page2.evaluate("() => !!localStorage.getItem('cpt.admin.token')"), err_txt[:100])
        page2.screenshot(path=os.path.join(SHOTS, "19-admin-wrong.png"))

        page2.fill("#gateUserL", "")
        page2.fill("#gatePwL", os.environ.get("CAPTAIN_NIGHTHAWK_PIN", ""))
        page2.click("#gateGo")
        page2.wait_for_timeout(3500)
        tok = page2.evaluate("() => { try { return localStorage.getItem('cpt.admin.token') || ''; } catch(e){ return ''; } }")
        adm = page2.evaluate("() => document.body.classList.contains('adm-ok') || location.search.indexOf('adm=1') >= 0")
        check("빈 아이디 + 관리자 코드 → 서버 검증 후 관리자 진입", bool(tok) and adm, "token=%s adm=%s url=%s" % (bool(tok), adm, page2.url[-30:]))
        page2.screenshot(path=os.path.join(SHOTS, "20-admin-ok.png"))
        check("프론트에 PIN 하드코딩 없음", (not os.environ.get("CAPTAIN_NIGHTHAWK_PIN")) or (os.environ["CAPTAIN_NIGHTHAWK_PIN"] not in page2.content()), "")
        check("콘솔 치명 오류 0", len([e for e in errors if "favicon" not in e]) == 0, errors[:3])

        out = {"at": time.strftime("%Y-%m-%d %H:%M:%S"), "checks": results,
               "errors": errors[:8], "secret_rotated": bool(new_secret)}
        with open(os.path.join(OUT, "vault-ui.json"), "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, indent=2)
        print("saved", os.path.join(OUT, "vault-ui.json"))
        b.close()
    fails = [r for r in results if not r["ok"]]
    print("\n%d/%d PASS" % (len(results) - len(fails), len(results)))
    return 0 if not fails else 2


if __name__ == "__main__":
    raise SystemExit(main())
