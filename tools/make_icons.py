#!/usr/bin/env python3
"""Captain AI 커맨드센터 아이콘 생성 — 자체 창작 '메탈릭 방패 엠블럼'
assets/shield-bg.svg 와 같은 기하 구조(방패 + 붉은 셰브론 + 실버 테두리)를 써서 통일감을 준다.
의존성: Pillow. 실행: python3 tools/make_icons.py
"""
from PIL import Image, ImageDraw, ImageFilter
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "icons")
os.makedirs(OUT, exist_ok=True)

NAVY_TOP = (16, 26, 52)
NAVY_BOTTOM = (5, 9, 20)
SILVER = (206, 214, 228)
SILVER_DIM = (140, 150, 168)
RED = (170, 38, 50)
RED_DARK = (72, 12, 20)
GOLD = (243, 192, 92)


def gradient(size):
    img = Image.new("RGB", (size, size), NAVY_BOTTOM)
    d = ImageDraw.Draw(img)
    for y in range(size):
        t = y / max(1, size - 1)
        d.line([(0, y), (size, y)], fill=(
            int(NAVY_TOP[0] + (NAVY_BOTTOM[0] - NAVY_TOP[0]) * t),
            int(NAVY_TOP[1] + (NAVY_BOTTOM[1] - NAVY_TOP[1]) * t),
            int(NAVY_TOP[2] + (NAVY_BOTTOM[2] - NAVY_TOP[2]) * t)))
    return img


def ring(d, cx, cy, r, color, width):
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=color, width=width)


def shield(size, maskable=False):
    img = gradient(size)
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer, "RGBA")
    cx, cy = size / 2, size / 2
    S = size * (0.70 if maskable else 0.78)
    k = S / 520.0     # SVG 좌표(약 -196..206) 기준 스케일

    # 동심원(메탈릭)
    for r, w, a in [(0.47, 0.008, 46), (0.42, 0.004, 60), (0.365, 0.010, 40), (0.30, 0.005, 70)]:
        ring(d, cx, cy, size * r, (*SILVER_DIM, a), max(1, int(size * w)))

    # 붉은 후광
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([cx - size * 0.30, cy - size * 0.30, cx + size * 0.30, cy + size * 0.30], fill=(190, 50, 62, 70))
    glow = glow.filter(ImageFilter.GaussianBlur(size * 0.06))
    img = Image.alpha_composite(img.convert("RGBA"), glow)
    img.alpha_composite(layer)

    # 방패 실루엣
    pts = [(0, -196), (150, -128), (150, 34), (112, 120), (0, 206), (-112, 120), (-150, 34), (-150, -128)]
    xy = [(cx + x * k, cy + y * k) for x, y in pts]
    body = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    bd = ImageDraw.Draw(body)
    bd.polygon(xy, fill=(12, 20, 40, 255))
    bd.line(xy + [xy[0]], fill=(*SILVER, 255), width=max(2, int(size * 0.016)), joint="curve")

    # 내부 라인
    inner = [(0, -158), (118, -104), (118, 30), (86, 96), (0, 172), (-86, 96), (-118, 30), (-118, -104)]
    ixy = [(cx + x * k, cy + y * k) for x, y in inner]
    bd.line(ixy + [ixy[0]], fill=(*SILVER_DIM, 200), width=max(1, int(size * 0.006)), joint="curve")

    # 붉은 셰브론 밴드
    band = [(-118, 6), (0, -62), (118, 6), (118, 58), (0, -10), (-118, 58)]
    bxy = [(cx + x * k, cy + y * k) for x, y in band]
    bd.polygon(bxy, fill=(*RED, 255))
    bd.line([bxy[1], bxy[2]], fill=(*RED_DARK, 255), width=max(2, int(size * 0.008)))
    bd.line([bxy[3], bxy[4]], fill=(*RED_DARK, 200), width=max(1, int(size * 0.005)))

    # 세로 능선 + 하단 바
    bd.polygon([(cx - 7 * k, cy - 150 * k), (cx + 7 * k, cy - 150 * k),
                (cx + 7 * k, cy + 120 * k), (cx, cy + 150 * k), (cx - 7 * k, cy + 120 * k)],
               fill=(*SILVER_DIM, 55))
    bd.line([(cx - 46 * k, cy + 128 * k), (cx + 46 * k, cy + 128 * k)],
            fill=(*GOLD, 230), width=max(2, int(size * 0.012)))

    img.alpha_composite(body)
    return img.convert("RGB")


def make_og(path, w=1200, h=630):
    from PIL import ImageFont
    font = "/workspace/fonts/Pretendard-Bold.otf"
    img = Image.new("RGB", (w, h), NAVY_BOTTOM)
    bg = Image.open(os.path.join(ROOT, "assets", "shield-bg.svg.png")) if os.path.exists(
        os.path.join(ROOT, "assets", "shield-bg.svg.png")) else None
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / (h - 1)
        d.line([(0, y), (w, y)], fill=(int(10 + 5 * t), int(16 + 7 * t), int(34 + 9 * t)))
    if bg:
        bg = bg.resize((w, h))
        img = Image.blend(img, bg, 0.55)

    mark = shield(360).convert("RGBA")
    img.paste(mark, (60, (h - 360) // 2 - 10), mark)
    f_big = ImageFont.truetype(font, 60)
    f_mid = ImageFont.truetype(font, 29)
    f_chip = ImageFont.truetype(font, 22)
    x = 470
    d = ImageDraw.Draw(img)
    d.text((x, 196), "Captain AI", font=f_big, fill=(255, 255, 255))
    d.text((x, 268), "Command Center", font=f_big, fill=GOLD)
    d.text((x, 356), "Give it any instruction — finished in one run.", font=f_mid, fill=(205, 214, 232))
    d.text((x, 400), "Plan · Copy · Translation · Code · Research · Workflow", font=f_mid, fill=(150, 162, 190))
    d.rounded_rectangle([x, 462, x + 300, 462 + 46], radius=23, fill=GOLD)
    d.text((x + 22, 470), "5 free runs · 7 languages", font=f_chip, fill=(29, 19, 5))
    img.save(path, "PNG", optimize=True)


def main():
    for size, name in [(192, "icon-192.png"), (512, "icon-512.png"), (180, "apple-touch-icon.png")]:
        shield(size).save(os.path.join(OUT, name), "PNG", optimize=True)
    shield(512, maskable=True).save(os.path.join(OUT, "maskable-512.png"), "PNG", optimize=True)
    shield(32).save(os.path.join(ROOT, "favicon.png"), "PNG", optimize=True)
    make_og(os.path.join(OUT, "og-1200.png"))
    print("shield icons written to", OUT)


if __name__ == "__main__":
    main()
