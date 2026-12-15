import io

P = "/workspace/donjul-api/captain-browser/engine.py"
s = io.open(P, encoding="utf-8").read()

old = '''    def detect_block(self):
        try:
            html = (self.page.content() or "").lower()
            text = (self.page.inner_text("body") or "")[:4000].lower()
        except Exception:
            return None
        for hint in CAPTCHA_HINTS:
            if hint in html:
                return {"code": "captcha",
                        "message": "자동입력 방지(캡차) 화면이 나와 멈췄습니다. 사람이 한 번 넘겨야 합니다."}
        for hint in TWO_FACTOR_HINTS:
            if hint in text:
                return {"code": "two_factor",
                        "message": "2차 인증(인증번호) 화면이 나와 멈췄습니다. 사람이 한 번 넘겨야 합니다."}
        return None
'''

new = '''    def detect_block(self):
        """캡차·2차인증 화면을 만났는지 본다.

        구글 리캡차 배지처럼 모든 페이지에 깔리는 요소는 오판이므로, 실제로 화면에 보이는
        도전(challenge) 요소나 안내 문구가 있을 때만 막힘으로 본다.
        """
        try:
            text = (self.page.inner_text("body") or "")[:5000].lower()
            url = (self.page.url or "").lower()
        except Exception:
            return None
        for sel in ('iframe[src*="recaptcha/api2/bframe"]', 'iframe[src*="recaptcha/enterprise/bframe"]',
                    'iframe[src*="hcaptcha.com"]', 'iframe[src*="challenges.cloudflare.com"]',
                    '.g-recaptcha', '.h-captcha', '#cf-turnstile', 'img[src*="captcha"]'):
            try:
                loc = self.page.locator(sel)
                if loc.count() > 0 and loc.first.is_visible():
                    return {"code": "captcha",
                            "message": "자동입력 방지(캡차) 화면이 나와 멈췄습니다. 사람이 한 번 넘겨야 합니다."}
            except Exception:
                continue
        for hint in ("보안문자", "자동입력 방지", "로봇이 아닙니다", "i'm not a robot",
                     "verify you are human", "인증문자를 입력"):
            if hint in text:
                return {"code": "captcha",
                        "message": "자동입력 방지(캡차) 화면이 나와 멈췄습니다. 사람이 한 번 넘겨야 합니다."}
        for hint in ("인증번호", "2단계 인증", "2-step verification", "two-factor",
                     "verification code", "one-time code", "일회용 비밀번호"):
            if hint in text:
                return {"code": "two_factor",
                        "message": "2차 인증(인증번호) 화면이 나와 멈췄습니다. 사람이 한 번 넘겨야 합니다."}
        return None
'''

assert old in s, "detect_block block not found"
s = s.replace(old, new, 1)

# run_step 끝의 자동 감지를 제거하고, 루프에서 매 단계마다 점검한다
old_tail = '''            self.log(i, action, target, True, int((time.time() - t) * 1000))
        except Exception as e:                                   # noqa: BLE001
            self.log(i, action, target, False, int((time.time() - t) * 1000), f"{type(e).__name__}: {e}")
            if self.blocked:
                raise
        if action not in ("screenshot", "pdf"):
            b = self.detect_block()
            if b:
                self.blocked = b
                raise RuntimeError(b["code"])
'''
new_tail = '''            self.log(i, action, target, True, int((time.time() - t) * 1000))
        except Exception as e:                                   # noqa: BLE001
            self.log(i, action, target, False, int((time.time() - t) * 1000), f"{type(e).__name__}: {e}")
            if self.blocked:
                raise
'''
assert old_tail in s, "run_step tail not found"
s = s.replace(old_tail, new_tail, 1)

old_loop = '''                    try:
                        run.run_step(idx, st, creds)
                    except Exception as e:                   # 막힘은 여기서 멈춘다'''
new_loop = '''                    try:
                        run.run_step(idx, st, creds)
                        b = run.detect_block()               # 단계 뒤엔 항상 화면을 점검한다
                        if b:
                            run.blocked = b
                            raise RuntimeError(b["code"])
                    except Exception as e:                   # 막힘은 여기서 멈춘다'''
assert old_loop in s, "loop block not found"
s = s.replace(old_loop, new_loop, 1)

io.open(P, "w", encoding="utf-8").write(s)
print("engine patched")
