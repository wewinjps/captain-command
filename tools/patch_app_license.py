import io

P = "/workspace/donjul-api/captain-browser/app.py"
s = io.open(P, encoding="utf-8").read()

# 1) 활성키 검증용 원장 캐시 (10분)
old_hdr = '''IP_PER_HOUR = 20
IP_PER_DAY = 60
DEVICE_PER_DAY_TRIAL = 3
DEVICE_PER_DAY_HARD = 60'''
new_hdr = '''IP_PER_HOUR = 20
IP_PER_DAY = 60
DEVICE_PER_DAY_TRIAL = 3
DEVICE_PER_DAY_HARD = 60
LEDGER_URL = "https://wewinjps.github.io/captain-command/data/licenses.json"
_ledger = {"at": 0.0, "codes": set()}'''
assert old_hdr in s
s = s.replace(old_hdr, new_hdr, 1)

# 2) 유료 확인 함수 (앱이 보낸 활성키 해시를 공개 원장과 대조 — 값은 저장하지 않는다)
old_rate = '''def task_public(t: dict) -> dict:'''
new_rate = '''def paid_ok(code: str) -> bool:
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


def task_public(t: dict) -> dict:'''
assert old_rate in s
s = s.replace(old_rate, new_rate, 1)

# 3) plan 판정: 'paid' 주장은 활성키가 확인될 때만 인정
old_plan = '''    plan = "paid" if (body.get("plan") == "paid") else "trial"'''
new_plan = '''    # 'paid' 주장만으로 상한을 풀지 않는다 — 활성키가 원장에서 확인될 때만 인정한다.
    plan = "paid" if (body.get("plan") == "paid" and paid_ok(body.get("license"))) else "trial"'''
assert old_plan in s
s = s.replace(old_plan, new_plan, 1)

# 4) 작업이 끝나면 finished_at_ts 를 남긴다(임시 파일 정리 기준)
old_fin = '''                    "finished_at": result.get("finished_at") or now_iso(),
                    "_creds": None,'''
new_fin = '''                    "finished_at": result.get("finished_at") or now_iso(),
                    "finished_at_ts": time.time(),
                    "_creds": None,'''
assert old_fin in s
s = s.replace(old_fin, new_fin, 1)

# 5) 기기별 일일 카운터도 날짜가 바뀌면 정리
old_jan = '''        for k in dead:
            shutil.rmtree(os.path.join(SHOTS_ROOT, k), ignore_errors=True)'''
new_jan = '''        for k in dead:
            shutil.rmtree(os.path.join(SHOTS_ROOT, k), ignore_errors=True)
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        with _lock:
            for dev in [d for d, rec in _dev_day.items() if rec[0] != today]:
                _dev_day.pop(dev, None)'''
assert old_jan in s
s = s.replace(old_jan, new_jan, 1)

io.open(P, "w", encoding="utf-8").write(s)
print("app.py patched")
