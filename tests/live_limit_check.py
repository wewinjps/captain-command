"""남용 방지 상한 확인 — 같은 기기에서 체험(trial)은 하루 3회까지만 허용되는지.

4번째 요청이 429(device_day)로 거절되면 정상. 유료(plan=paid)는 상한이 더 높다.
"""
import json
import time
import urllib.error
import urllib.request

BASE = "https://captain-browser.onrender.com"
TOK = "FklXY-saxtpIB4tanzAVCmU1"
DEVICE = "limit-check-" + time.strftime("%H%M%S")


def post(body):
    req = urllib.request.Request(BASE + "/api/browser/task", method="POST")
    req.add_header("Content-Type", "application/json")
    req.add_header("X-Proxy-Token", TOK)
    req.add_header("Origin", "https://wewinjps.github.io")
    try:
        with urllib.request.urlopen(req, data=json.dumps(body).encode(), timeout=60) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode() or "{}")


plan = {"url": "https://example.com", "goal": "제목만 확인", "device_id": DEVICE, "locale": "ko",
        "steps": [{"action": "goto", "url": "https://example.com"}, {"action": "screenshot", "name": "화면"}]}

out = []
for i in range(4):
    st, j = post(plan)
    out.append({"try": i + 1, "status": st, "task_id": j.get("task_id"), "error": j.get("error")})
    time.sleep(1)

paid = dict(plan)
paid["plan"] = "paid"
paid["device_id"] = DEVICE
st, j = post(paid)
out.append({"try": "paid", "status": st, "task_id": j.get("task_id"), "error": j.get("error")})

print(json.dumps(out, ensure_ascii=False, indent=1))
