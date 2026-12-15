#!/usr/bin/env python3
"""활성키(Unlock Code) 발급기 — Paddle·직접 판매 등 라이선스 키를 발급하지 않는 판매 경로용.

사용법
  python3 tools/issue_key.py --credits 50 --product pack50
  python3 tools/issue_key.py --credits 300 --product starter --plan --exp 2027-12-31 --count 5

동작
  1) 사람이 읽고 입력할 수 있는 코드(CPT-XXXX-XXXX-XXXX)를 만든다.
  2) 코드의 SHA-256 해시만 data/licenses.json 에 추가한다(원문은 저장하지 않는다).
  3) 화면에 코드를 출력한다 → 구매자에게 메일로 전달한다.

주의
  · 코드는 한 번만 쓰도록 앱이 기기에서 기억한다(재등록 차단).
  · 하나의 코드를 여러 사람에게 재사용하지 말 것. --count 로 인원수만큼 발급한다.
"""
import argparse
import hashlib
import json
import os
import secrets
from datetime import date, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEDGER = os.path.join(ROOT, "data", "licenses.json")
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # 헷갈리는 0/O/1/I 제외


def new_code():
    parts = ["CPT"]
    for _ in range(3):
        parts.append("".join(secrets.choice(ALPHABET) for _ in range(4)))
    return "-".join(parts)


def sha256(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def load():
    if not os.path.exists(LEDGER):
        return {"version": 1, "codes": []}
    with open(LEDGER, "r", encoding="utf-8") as f:
        return json.load(f)


def save(data):
    data["updated"] = date.today().isoformat()
    os.makedirs(os.path.dirname(LEDGER), exist_ok=True)
    with open(LEDGER, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--credits", type=int, required=True, help="이 코드가 지급하는 크레딧")
    ap.add_argument("--product", default="pack", help="상품 ID(예: pack50, starter, pro)")
    ap.add_argument("--count", type=int, default=1, help="발급 수량")
    ap.add_argument("--exp", default="", help="만료일 YYYY-MM-DD (비우면 무기한)")
    ap.add_argument("--note", default="", help="메모(구매자 식별용, 원장에 남음)")
    args = ap.parse_args()

    if args.credits <= 0:
        raise SystemExit("credits 는 1 이상이어야 합니다.")
    if args.exp:
        datetime.strptime(args.exp, "%Y-%m-%d")

    data = load()
    codes = data.setdefault("codes", [])
    issued = []
    for _ in range(max(1, args.count)):
        code = new_code()
        entry = {
            "h": sha256(code),
            "c": args.credits,
            "p": args.product,
            "exp": args.exp or None,
            "note": args.note,
            "at": date.today().isoformat(),
        }
        codes.append(entry)
        issued.append(code)
    save(data)

    print(f"발급 완료: {len(issued)}개 · {args.credits} 크레딧 · 상품 {args.product}")
    for c in issued:
        print("  ", c)
    print("→ 이 코드를 구매자에게 전달하세요. 원장:", LEDGER)


if __name__ == "__main__":
    main()
