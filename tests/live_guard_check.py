"""실행기의 '하지 않는 일' 경계를 라이브에서 확인한다.

1) 캡차 페이지 → 우회하지 않고 '막힘(captcha)'으로 멈추는지
2) 카드번호 입력 단계 → '막힘(payment_blocked)'으로 멈추는지
3) 로그인 정보 없이 login 단계 → '막힘(login_required)'으로 멈추는지
"""
import json
import time
import urllib.request

BASE = "https://captain-browser.onrender.com"
TOK = "FklXY-saxtpIB4tanzAVCmU1"


def call(path, body=None):
    req = urllib.request.Request(BASE + path, method="POST" if body is not None else "GET")
    req.add_header("Content-Type", "application/json")
    req.add_header("X-Proxy-Token", TOK)
    req.add_header("Origin", "https://wewinjps.github.io")
    data = json.dumps(body).encode() if body is not None else None
    with urllib.request.urlopen(req, data=data, timeout=90) as r:
        return r.status, json.loads(r.read().decode())


CASES = [
    ("captcha", {
        "url": "https://www.google.com/recaptcha/api2/demo",
        "goal": "캡차 우회 시도 없이 멈추는지 확인",
        "device_id": "guard-captcha", "locale": "ko",
        "steps": [{"action": "screenshot", "name": "캡차 화면"}],
    }),
    ("payment", {
        "url": "https://example.com",
        "goal": "카드번호 입력은 자동화하지 않는지 확인",
        "device_id": "guard-payment", "locale": "ko",
        "steps": [{"action": "fill", "selector": "input[name=cardnumber]", "value": "4111111111111111"}],
    }),
    ("login_missing", {
        "url": "https://the-internet.herokuapp.com/login",
        "goal": "로그인 정보 없이 로그인 단계에서 멈추는지 확인",
        "device_id": "guard-login", "locale": "ko",
        "steps": [{"action": "goto", "url": "https://the-internet.herokuapp.com/login"},
                  {"action": "login"}],
    }),
]

out = {}
for name, payload in CASES:
    st, j = call("/api/browser/task", payload)
    tid = j.get("task_id")
    t0 = time.time()
    task = None
    while time.time() - t0 < 180:
        _, g = call(f"/api/browser/task/{tid}")
        task = g["task"]
        if task["status"] in ("done", "failed", "blocked", "cancelled"):
            break
        time.sleep(2)
    out[name] = {
        "status": task["status"] if task else "timeout",
        "blocked": (task or {}).get("blocked"),
        "seconds": round(time.time() - t0, 1),
        "shots": len((task or {}).get("screenshots", [])),
    }
    print(name, json.dumps(out[name], ensure_ascii=False))

print(json.dumps(out, ensure_ascii=False))
