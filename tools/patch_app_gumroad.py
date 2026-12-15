import io

P = "/workspace/donjul-api/captain-browser/app.py"
s = io.open(P, encoding="utf-8").read()

old = '''def paid_ok(code: str) -> bool:
    """앱이 기기에 보관한 활성키가 실제 원장에 있는지 확인한다(해시만 비교, 값은 저장 안 함)."""
    code = (code or "").strip()
    if not code:
        return False
    now = time.time()
    with _lock:
        if now - _ledger["at"] > 600:
            try:
                import requests

                r = requests.get(LEDGER_URL, timeout=8, headers={"Cache-Control": "no-cache"})
                codes = {c.get("h") for c in (r.json().get("codes") or []) if isinstance(c, dict)}
                _ledger.update(at=now, codes=codes)
            except Exception:
                _ledger["at"] = now          # 실패해도 재시도 폭주를 막는다
        known = set(_ledger["codes"])
    if not known:
        return False
    import hashlib

    return hashlib.sha256(code.upper().encode()).hexdigest() in known
'''

new = '''def ledger_ok(code: str) -> bool:
    """자체 활성키 원장(Payhip·크티) 대조 — 해시만 비교하고 값은 저장하지 않는다."""
    import hashlib

    now = time.time()
    with _lock:
        if now - _ledger["at"] > 600:
            try:
                import requests

                r = requests.get(LEDGER_URL, timeout=8, headers={"Cache-Control": "no-cache"})
                codes = {c.get("h") for c in (r.json().get("codes") or []) if isinstance(c, dict)}
                _ledger.update(at=now, codes=codes)
            except Exception:
                _ledger["at"] = now          # 실패해도 재시도 폭주를 막는다
        known = set(_ledger["codes"])
    if not known:
        return False
    return hashlib.sha256(code.upper().encode()).hexdigest() in known


def gumroad_ok(code: str) -> bool:
    """Gumroad 라이선스 확인 — 앱이 쓰는 것과 같은 공개 검증 API(비밀키 불필요)."""
    now = time.time()
    with _lock:
        hit = _gum["res"].get(code)
        if hit and now - hit[0] < 600:
            return hit[1]
    import requests

    ok = False
    for pid in GUMROAD_PRODUCTS:
        try:
            r = requests.post("https://api.gumroad.com/v2/licenses/verify",
                              data={"product_id": pid, "license_key": code,
                                    "increment_uses_count": "false"},
                              timeout=5)
            if r.status_code == 200 and (r.json() or {}).get("success"):
                ok = True
                break
        except Exception:
            continue
    with _lock:
        _gum["res"][code] = (now, ok)
        if len(_gum["res"]) > 500:
            _gum["res"].clear()
    return ok


def paid_ok(code: str) -> bool:
    """유료 여부 — 자체 원장 또는 Gumroad 라이선스로 확인한다."""
    code = (code or "").strip()
    if not code:
        return False
    return ledger_ok(code) or gumroad_ok(code)
'''

assert old in s, "paid_ok block not found"
s = s.replace(old, new, 1)

old2 = '''LEDGER_URL = "https://wewinjps.github.io/captain-command/data/licenses.json"
_ledger = {"at": 0.0, "codes": set()}'''
new2 = '''LEDGER_URL = "https://wewinjps.github.io/captain-command/data/licenses.json"
_ledger = {"at": 0.0, "codes": set()}
# config.js 에 공개된 Gumroad 상품 ID — 라이선스 검증은 비밀키 없이 된다.
GUMROAD_PRODUCTS = (
    "9_I_OrE9JwHEk6VZFl60OA==", "50oHJ9kTb6FiovRQ06aplA==", "0-PlbNyjG-vsiAHkufTcZg==",
    "Whk_hUl2iwYOQDgEulXreQ==", "a9d9-BhcVKA6SgTR0z22GQ==",
)
_gum = {"res": {}}'''
assert old2 in s
s = s.replace(old2, new2, 1)

io.open(P, "w", encoding="utf-8").write(s)
print("paid_ok split into ledger+gumroad")
