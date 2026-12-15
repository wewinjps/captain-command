#!/usr/bin/env python3
"""Captain AI 커맨드센터 아이콘 생성 — 마스크 가능(maskable) 192/512 + 애플 터치 + OG 이미지.
의존성: Pillow 만 사용. 실행: python3 tools/make_icons.py
"""
from PIL import Image, ImageDraw, ImageFont
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "icons")
os.makedirs(OUT, exist_ok=True)

FONT_BOLD = "/workspace/fonts/Pretendard-Bold.otf"

NAVY_TOP = (12, 20, 44)
NAVY_BOTTOM = (7, 12, 28)
GOLD = (243, 192, 92)
GOLD_DEEP = (217, 155, 43)


def gradient(size):
    img = Image.new("RGB", (size, size), NAVY_BOTTOM)
    d = ImageDraw.Draw(img)
    for y in range(size):
        t = y / max(1, size - 1)
        r = int(NAVY_TOP[0] + (NAVY_BOTTOM[0] - NAVY_TOP[0]) * t)
        g = int(NAVY_TOP[1] + (NAVY_BOTTOM[1] - NAVY_TOP[1]) * t)
        b = int(NAVY_TOP[2] + (NAVY_BOTTOM[2] - NAVY_TOP[2]) * t)
        d.line([(0, y), (size, y)], fill=(r, g, b))
    return img


def ring(d, size, inset, width, color):
    d.ellipse([inset, inset, size - inset, size - inset], outline=color, width=width)


def draw_mark(size, maskable=False):
    """선장의 'C' + 왕관(캡틴) 형태. maskable 은 안전 영역(80%) 안에 그린다."""
    img = gradient(size)
    d = ImageDraw.Draw(img, "RGBA")

    pad = int(size * 0.14) if maskable else int(size * 0.10)
    ring(d, size, pad, max(2, int(size * 0.016)), (243, 192, 92, 90))

    # 왕관 — 세 봉우리
    cw = size * 0.40
    cx = size / 2
    top = size * (0.235 if not maskable else 0.265)
    bottom = top + size * 0.105
    left = cx - cw / 2
    right = cx + cw / 2
    pts = [
        (left, bottom),
        (left + cw * 0.10, top + (bottom - top) * 0.15),
        (left + cw * 0.30, bottom - (bottom - top) * 0.10),
        (cx, top),
        (right - cw * 0.30, bottom - (bottom - top) * 0.10),
        (right - cw * 0.10, top + (bottom - top) * 0.15),
        (right, bottom),
    ]
    d.polygon(pts, fill=GOLD)
    d.line(pts + [pts[0]], fill=GOLD_DEEP, width=max(1, int(size * 0.006)))

    # 큰 C
    font = ImageFont.truetype(FONT_BOLD, int(size * 0.44))
    text = "C"
    box = d.textbbox((0, 0), text, font=font)
    tw, th = box[2] - box[0], box[3] - box[1]
    d.text((cx - tw / 2 - box[0], size * 0.545 - th / 2 - box[1]), text, font=font, fill=(238, 242, 251))

    # 밑줄(명령선)
    d.rounded_rectangle(
        [cx - size * 0.16, size * 0.795, cx + size * 0.16, size * 0.795 + size * 0.028],
        radius=size * 0.014, fill=GOLD,
    )
    return img


def make_og(path, w=1200, h=630):
    img = Image.new("RGB", (w, h), NAVY_BOTTOM)
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / (h - 1)
        d.line([(0, y), (w, y)], fill=(
            int(10 + 4 * t), int(16 + 6 * t), int(36 + 8 * t)))
    mark = draw_mark(360).convert("RGBA")
    img.paste(mark, (70, (h - 360) // 2 - 20), mark)
    try:
        f_big = ImageFont.truetype(FONT_BOLD, 62)
        f_mid = ImageFont.truetype(FONT_BOLD, 30)
    except Exception:
        f_big = f_mid = ImageFont.load_default()
    x = 480
    d.text((x, 205), "Captain AI", font=f_big, fill=(255, 255, 255))
    d.text((x, 278), "Command Center", font=f_big, fill=GOLD)
    d.text((x, 368), "Give it any instruction — finished in one run.", font=f_mid, fill=(199, 209, 232))
    d.text((x, 412), "Business plan · Copy · Translation · Code · Research", font=f_mid, fill=(154, 167, 196))
    d.rounded_rectangle([x, 470, x + 250, 470 + 46], radius=23, fill=GOLD)
    d.text((x + 24, 477), "5 free runs · 7 languages", font=ImageFont.truetype(FONT_BOLD, 22), fill=(29, 19, 5))
    img.save(path, "PNG", optimize=True)


def main():
    for size, name in [(192, "icon-192.png"), (512, "icon-512.png"), (180, "apple-touch-icon.png")]:
        draw_mark(size).save(os.path.join(OUT, name), "PNG", optimize=True)
    draw_mark(512, maskable=True).save(os.path.join(OUT, "maskable-512.png"), "PNG", optimize=True)
    draw_mark(32).save(os.path.join(ROOT, "favicon.png"), "PNG", optimize=True)
    make_og(os.path.join(OUT, "og-1200.png"))
    print("icons written to", OUT)


if __name__ == "__main__":
    main()
