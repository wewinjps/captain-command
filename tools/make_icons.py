#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Captain AI(캡틴 AI) 커맨드센터 아이콘 생성 — 자체 창작 '골드 방패 + C' 엠블럼.

2026-12-15 대표님 확정:
  "골드방패에 c를 중간에 크게 그리고 캡틴ai글자 바로밑에 같이 에이전트 커맨드센터라고"
  → 다크 네이비(#070c1c) 배경 + 은은한 골드 글로우
  → 입체 골드 테두리 방패 + 가운데 큰 골드 C
  → 방패 바로 아래 「캡틴 AI」, 그 바로 밑에 작은 「에이전트 커맨드센터」

도안은 전부 자체 창작(타사 마크 무관). 광고영상 v3(deliverables/captain-command-promo-v3-2026-12-15/
tools/make_video_v3.py)의 방패 기하·금속 그라디언트를 같은 값으로 이식해 톤을 통일했다.

의존성: Pillow, numpy.  실행: python3 tools/make_icons.py
"""
from __future__ import annotations

import os
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "icons")
os.makedirs(OUT, exist_ok=True)

# ── 색 ──────────────────────────────────────────────────────────────────────
INK = (7, 12, 28)              # #070c1c
GOLD = (243, 192, 92)

GOLD_STOPS = [(0.00, (255, 247, 216)), (0.07, (251, 225, 152)), (0.20, (234, 186, 96)),
              (0.42, (191, 136, 50)), (0.50, (228, 179, 94)), (0.64, (160, 108, 38)),
              (0.82, (238, 194, 108)), (1.00, (122, 82, 26))]
GOLD_TEXT_STOPS = [(0.00, (255, 252, 238)), (0.32, (252, 229, 170)), (0.60, (238, 198, 120)),
                   (0.80, (211, 160, 82)), (1.00, (255, 245, 208))]
# 브랜드 글자 전용 금색 (흰색으로 뜨지 않게)
BRAND_STOPS = [(0.00, (255, 236, 186)), (0.22, (247, 206, 126)), (0.48, (221, 168, 88)),
               (0.70, (246, 208, 134)), (1.00, (255, 240, 200))]
PLATE_STOPS = [(0.00, (23, 35, 70)), (0.42, (14, 23, 50)), (1.00, (8, 13, 32))]

# ── 폰트 ────────────────────────────────────────────────────────────────────
_PRE_DIRS = ["/workspace/.fonts", "/workspace/fonts"]
_SORA = ["/workspace/deliverables/captain-command-promo-v3-2026-12-15/fonts/Sora.ttf",
         "/workspace/fonts/Sora.ttf"]


def _font_file(name):
    for d in _PRE_DIRS:
        p = os.path.join(d, name)
        if os.path.exists(p):
            return p
    raise SystemExit("font not found: " + name)


PRE = {
    "regular": _font_file("Pretendard-Regular.otf"),
    "medium": _font_file("Pretendard-Medium.otf"),
    "semibold": _font_file("Pretendard-SemiBold.otf"),
    "bold": _font_file("Pretendard-Bold.otf"),
    "extrabold": _font_file("Pretendard-ExtraBold.otf"),
    "black": _font_file("Pretendard-Black.otf"),
}
SORA = next((p for p in _SORA if os.path.exists(p)), None)

_CACHE: dict = {}


def _ttf(path, size, variation=None):
    key = (path, size, variation)
    if key not in _CACHE:
        f = ImageFont.truetype(path, size)
        if variation:
            try:
                f.set_variation_by_name(variation)
            except Exception:
                pass
        _CACHE[key] = f
    return _CACHE[key]


def latin(size, weight="ExtraBold"):
    if SORA:
        return _ttf(SORA, size, weight)
    return _ttf(PRE["extrabold"], size)


def kr(size, weight="extrabold"):
    return _ttf(PRE[weight], size)


# ── 공통 유틸 (광고영상 v3과 동일) ───────────────────────────────────────────
def grad_img(w, h, stops):
    pos = np.array([s[0] for s in stops], np.float32)
    cols = np.array([s[1] for s in stops], np.float32)
    ys = np.linspace(0.0, 1.0, h, dtype=np.float32)
    prof = np.stack([np.interp(ys, pos, cols[:, i]) for i in range(3)], axis=1)
    arr = np.repeat(prof[:, None, :], w, axis=1)
    return Image.fromarray(arr.clip(0, 255).astype(np.uint8))


def solid(size, color, mask=None, alpha=255):
    im = Image.new("RGBA", size, tuple(color) + (alpha,))
    if mask is not None:
        im.putalpha(mask.point(lambda v: int(v * alpha / 255)))
    return im


def shift_img(m, dx, dy):
    out = Image.new(m.mode, m.size, 0)
    out.paste(m, (int(dx), int(dy)))
    return out


def qbez(p0, p1, p2, n=36):
    out = []
    for i in range(n + 1):
        t = i / n
        out.append(((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0],
                    (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]))
    return out


def cbez(p0, p1, p2, p3, n=56):
    out = []
    for i in range(n + 1):
        t = i / n
        mt = 1 - t
        out.append((mt ** 3 * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t ** 3 * p3[0],
                    mt ** 3 * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t ** 3 * p3[1]))
    return out


def _shield_path(k=1.0, cy=0.5):
    A, B, C = (0.105, 0.112), (0.895, 0.112), (0.5, 0.988)
    pts = (qbez(A, (0.5, 0.008), B) + cbez(B, (0.895, 0.50), (0.735, 0.79), C)
           + cbez(C, (0.265, 0.79), (0.105, 0.50), A))
    if k != 1.0:
        pts = [(0.5 + (x - 0.5) * k, cy + (y - cy) * k) for x, y in pts]
    return pts


def shield(size, detail=True, ss=4, c_scale=0.42, c_cy=0.548):
    """골드·네이비 방패 엠블럼 (자체 도안). 가운데 큰 「C」 모노그램."""
    S = int(size * ss)
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    poly = [(x * S, y * S) for x, y in _shield_path()]
    m = Image.new("L", (S, S), 0)
    ImageDraw.Draw(m).polygon(poly, fill=255)
    im.paste(grad_img(S, S, GOLD_STOPS), (0, 0), m)
    d = ImageDraw.Draw(im, "RGBA")
    d.line(poly + [poly[0]], fill=(66, 40, 8, 235), width=max(1, int(S * 0.006)), joint="curve")

    bw = max(2, int(S * 0.020))
    tl = ImageChops.subtract(m, shift_img(m, bw, bw)).filter(ImageFilter.GaussianBlur(bw * 0.45))
    br = ImageChops.subtract(m, shift_img(m, -bw, -bw)).filter(ImageFilter.GaussianBlur(bw * 0.45))
    im.alpha_composite(solid((S, S), (255, 253, 238), tl, 170))
    im.alpha_composite(solid((S, S), (72, 44, 10), br, 180))

    # 안쪽 네이비 판
    inner = [(x * S, y * S) for x, y in _shield_path(0.78, 0.49)]
    mi = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mi).polygon(inner, fill=255)
    im.paste(grad_img(S, S, PLATE_STOPS), (0, 0), mi)
    bw2 = max(1, int(S * 0.012))
    tp = ImageChops.subtract(mi, shift_img(mi, 0, bw2)).filter(ImageFilter.GaussianBlur(bw2 * 0.7))
    bt = ImageChops.subtract(mi, shift_img(mi, 0, -bw2)).filter(ImageFilter.GaussianBlur(bw2 * 0.7))
    im.alpha_composite(solid((S, S), (0, 0, 0), tp, 165))
    im.alpha_composite(solid((S, S), (255, 236, 190), bt, 95))
    d.line(inner + [inner[0]], fill=(255, 238, 196, 210), width=max(1, int(S * 0.008)), joint="curve")

    # C 모노그램 — 작은 크기에서도 크게 읽히도록 기본 0.46
    f = latin(int(S * c_scale), "ExtraBold")  # C 모노그램
    bb = f.getbbox("C")
    ox = (S - (bb[2] - bb[0])) / 2 - bb[0]
    oy = S * c_cy - (bb[3] - bb[1]) / 2 - bb[1]
    tm = Image.new("L", (S, S), 0)
    ImageDraw.Draw(tm).text((ox, oy), "C", font=f, fill=255)
    sh = ImageChops.offset(tm.filter(ImageFilter.GaussianBlur(S * 0.013)), 0, int(S * 0.016))
    im.alpha_composite(solid((S, S), (0, 0, 0), sh, 195))
    im.paste(grad_img(S, S, GOLD_TEXT_STOPS), (0, 0), tm)

    if detail:
        cy0, cx = S * 0.255, S * 0.5
        d.line([(cx - S * 0.085, cy0 + S * 0.038), (cx, cy0 - S * 0.022), (cx + S * 0.085, cy0 + S * 0.038)],
               fill=(255, 242, 205, 235), width=max(2, int(S * 0.014)), joint="curve")

    # 금속 프레임 광택 (대각 스펙큘러)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    u = xx / S * 0.72 + yy / S * 0.28
    band = np.clip(1 - np.abs(u - 0.30) / 0.19, 0, 1) ** 1.6 * 88
    band = Image.fromarray(band.clip(0, 255).astype(np.uint8))
    frame = ImageChops.subtract(m, mi)
    im.alpha_composite(solid((S, S), (255, 252, 240), ImageChops.multiply(frame, band), 255))
    return im.resize((int(size), int(size)), Image.LANCZOS)


# ── 배경 ────────────────────────────────────────────────────────────────────
def background(w, h=None, glow=0.20, cx=0.5, cy=0.42, radius=0.62):
    """#070c1c 베이스 + 은은한 골드 글로우(방패 뒤) + 살짝 밝은 네이비 받침 + 비네트."""
    h = h or w
    yy = np.linspace(0.0, 1.0, h, dtype=np.float32)
    top = np.array([10, 17, 38], np.float32)
    bot = np.array([5, 8, 16], np.float32)
    prof = np.stack([top[i] + (bot[i] - top[i]) * yy for i in range(3)], axis=1)
    arr = np.repeat(prof[:, None, :], w, axis=1).astype(np.float32)

    gy, gx = np.mgrid[0:h, 0:w].astype(np.float32)
    R = min(w, h)
    px, py = w * cx, h * cy
    r = np.sqrt(((gx - px) / (R * radius)) ** 2 + ((gy - py) / (R * radius)) ** 2)
    halo = np.clip(1.0 - r, 0, 1) ** 2.4
    arr += halo[:, :, None] * (np.array([243, 192, 92], np.float32) * glow)
    plt = np.clip(1.0 - np.sqrt(((gx - px) / (R * radius * 0.58)) ** 2 +
                                ((gy - py) / (R * radius * 0.58)) ** 2), 0, 1) ** 1.6
    arr += plt[:, :, None] * np.array([18, 26, 48], np.float32) * 0.55

    vr = np.sqrt(((gx - w / 2) / (w * 0.78)) ** 2 + ((gy - h / 2) / (h * 0.78)) ** 2)
    vig = np.clip((vr - 0.62) / 0.55, 0, 1) ** 1.5 * 0.5
    arr *= (1.0 - vig)[:, :, None]

    return Image.fromarray(arr.clip(0, 255).astype(np.uint8)).convert("RGBA")


# ── 텍스트 ──────────────────────────────────────────────────────────────────
def measure(text, font, tracking=0.0):
    d = ImageDraw.Draw(Image.new("L", (4, 4)))
    if not text:
        return 0.0
    return sum(d.textlength(ch, font=font) for ch in text) + tracking * (len(text) - 1)


def fit_font(text, weight, size, max_w, tracking_em=0.0):
    """주어진 폭에 들어오도록 폰트 크기를 줄여가며 맞춘다."""
    while size > 6:
        f = kr(size, weight)
        if measure(text, f, tracking_em * size) <= max_w:
            return f, tracking_em * size
        size -= max(1, int(size * 0.03))
    f = kr(size, weight)
    return f, tracking_em * size


def gradient_text(layer, text, font, center, tracking, stops, shadow=True, ss=1.0, shadow_alpha=190):
    """center=(cx, cy) 기준 가운데 정렬, 세로 금속 그라디언트 글자."""
    S = layer.size[0]
    d0 = ImageDraw.Draw(Image.new("L", (4, 4)))
    w = measure(text, font, tracking)
    bbox = d0.textbbox((0, 0), "Hg캡", font=font)
    asc, desc = bbox[1], bbox[3]
    h = desc - asc
    x0 = center[0] - w / 2
    y0 = center[1] - h / 2 - asc

    mask = Image.new("L", (S, S), 0)
    dm = ImageDraw.Draw(mask)
    x = x0
    for ch in text:
        dm.text((x, y0), ch, font=font, fill=255)
        x += d0.textlength(ch, font=font) + tracking
    if shadow:
        sc = ImageChops.offset(mask.filter(ImageFilter.GaussianBlur(max(1, int(S * 0.006)))),
                               0, int(S * 0.007))
        layer.alpha_composite(solid((S, S), (0, 0, 0), sc, shadow_alpha))
    layer.paste(grad_img(S, S, stops), (0, 0), mask)
    return w


def flat_text(layer, text, font, center, color, tracking=0.0, alpha=255, shadow=True):
    S = layer.size[0]
    d0 = ImageDraw.Draw(Image.new("L", (4, 4)))
    w = measure(text, font, tracking)
    bbox = d0.textbbox((0, 0), "Hg캡", font=font)
    asc, desc = bbox[1], bbox[3]
    h = desc - asc
    x = center[0] - w / 2
    y0 = center[1] - h / 2 - asc
    mask = Image.new("L", (S, S), 0)
    dm = ImageDraw.Draw(mask)
    for ch in text:
        dm.text((x, y0), ch, font=font, fill=255)
        x += d0.textlength(ch, font=font) + tracking
    if shadow:
        sc = ImageChops.offset(mask.filter(ImageFilter.GaussianBlur(max(1, int(S * 0.005)))),
                               0, int(S * 0.006))
        layer.alpha_composite(solid((S, S), (0, 0, 0), sc, 170))
    layer.alpha_composite(solid((S, S), color, mask, alpha))
    return w


# ── 아이콘 ──────────────────────────────────────────────────────────────────
NAME_KO = "캡틴 AI"
SUB_KO = "에이전트 커맨드센터"


def lockup(S, shield_h=0.548, top=0.058, name_ratio=0.136, sub_ratio=0.048,
           name_color="gold", text=True, c_scale=0.46):
    """방패 + 「캡틴 AI」 + 「에이전트 커맨드센터」 세로 잠금. 투명 캔버스 반환."""
    layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sh = int(S * shield_h)
    mark = shield(sh, detail=True, ss=3, c_scale=c_scale)
    y = int(S * top)
    layer.alpha_composite(mark, ((S - sh) // 2, y))

    if not text:
        return layer

    # 「캡틴 AI」 — 방패 바로 아래, 금색
    y_cursor = y + sh + int(S * 0.008)
    f_name, trk = fit_font(NAME_KO, "extrabold", int(S * name_ratio), S * 0.86, tracking_em=0.01)
    nb = ImageDraw.Draw(Image.new("L", (4, 4))).textbbox((0, 0), NAME_KO, font=f_name)
    name_h = nb[3] - nb[1]
    name_cy = y_cursor + name_h / 2
    if name_color == "gold":
        gradient_text(layer, NAME_KO, f_name, (S / 2, name_cy), trk, BRAND_STOPS, shadow_alpha=130)
    else:
        flat_text(layer, NAME_KO, f_name, (S / 2, name_cy), (244, 248, 255), trk)

    # 「에이전트 커맨드센터」 — 바로 밑, 작게
    y_cursor = y_cursor + name_h + int(S * 0.012)
    f_sub, trk2 = fit_font(SUB_KO, "bold", int(S * sub_ratio), S * 0.80, tracking_em=0.045)
    sb = ImageDraw.Draw(Image.new("L", (4, 4))).textbbox((0, 0), SUB_KO, font=f_sub)
    sub_h = sb[3] - sb[1]
    sub_cy = y_cursor + sub_h / 2
    flat_text(layer, SUB_KO, f_sub, (S / 2, sub_cy), (255, 240, 208), trk2, alpha=240)
    return layer


def _safe_scale(layer, safe_r=0.40, margin=0.965):
    """안드로이드 maskable 안전원(지름 80%) 안에 내용 전체가 들어오는 배율을 실측으로 구한다."""
    al = layer.split()[3].resize((256, 256), Image.BILINEAR)
    arr = np.asarray(al, np.float32) / 255.0
    ys, xs = np.nonzero(arr > 0.35)
    if len(xs) == 0:
        return 1.0
    cx = cy = 127.5
    r = np.sqrt((xs - cx) ** 2 + (ys - cy) ** 2) / 256.0
    return min(1.0, safe_r * margin / float(r.max()))


def icon(size, maskable=False, text=True, ss=4, c_scale=0.46):
    S = int(size * ss)
    im = background(S, glow=0.5 if not maskable else 0.42)
    if maskable:
        # 안드로이드 원형 크롭: 지름 80% 원 안에 전부 들어오게 실측 배율로 축소
        layer = lockup(S, text=text, c_scale=c_scale)
        k = _safe_scale(layer)
        ls = layer.resize((int(S * k), int(S * k)), Image.LANCZOS)
        layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        layer.alpha_composite(ls, ((S - ls.width) // 2, (S - ls.height) // 2))
    else:
        layer = lockup(S, text=text, c_scale=c_scale)
    im.alpha_composite(layer)
    return im.convert("RGB").resize((size, size), Image.LANCZOS)


# ── 공유 미리보기 (1200×630) ────────────────────────────────────────────────
def make_og(path, w=1200, h=630):
    im = background(w, h, glow=0.30, cx=0.30, cy=0.50, radius=0.78)
    sh = 400
    mark = shield(sh, detail=True, ss=3, c_scale=0.46)
    my = (h - sh) // 2 - 6
    im.alpha_composite(mark, (72, my))

    x = 72 + sh + 56
    max_w = w - x - 60
    d0 = ImageDraw.Draw(Image.new("L", (4, 4)))

    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    f_en, t1 = fit_font("Captain AI", "black", 66, max_w, tracking_em=0.0)
    f_ko, t2 = fit_font(NAME_KO, "extrabold", 52, max_w, tracking_em=0.01)
    f_sub, t3 = fit_font("Agent Command Center · " + SUB_KO, "semibold", 25, max_w, tracking_em=0.03)
    heights = []
    for f in (f_en, f_ko, f_sub):
        bb = d0.textbbox((0, 0), "Hg캡", font=f)
        heights.append(bb[3] - bb[1])

    gap1, gap2 = 14, 22
    total = sum(heights) + gap1 + gap2
    y = (h - total) / 2

    flat_text(layer, "Captain AI", f_en, (x + measure("Captain AI", f_en, t1) / 2, y + heights[0] / 2),
              (244, 248, 255), t1, shadow=False)
    y += heights[0] + gap1
    gradient_text(layer, NAME_KO, f_ko, (x + measure(NAME_KO, f_ko, t2) / 2, y + heights[1] / 2), t2,
                  BRAND_STOPS, shadow=False)
    y += heights[1] + gap2
    flat_text(layer, "Agent Command Center · " + SUB_KO, f_sub,
              (x + measure("Agent Command Center · " + SUB_KO, f_sub, t3) / 2, y + heights[2] / 2),
              (206, 216, 236), t3, alpha=240, shadow=False)

    # 하단 골드 라인
    d = ImageDraw.Draw(layer)
    d.line([(x, y + heights[2] + 34), (x + max_w * 0.62, y + heights[2] + 34)], fill=(243, 192, 92, 150), width=2)
    f_url, _ = fit_font("wewinjps.github.io/captain-command", "medium", 22, max_w)
    flat_text(layer, "wewinjps.github.io/captain-command", f_url,
              (x + measure("wewinjps.github.io/captain-command", f_url) / 2, y + heights[2] + 68),
              (243, 192, 92), 0.0, alpha=230, shadow=False)

    im.alpha_composite(layer)
    im.convert("RGB").save(path, "PNG", optimize=True)


def main():
    jobs = [(192, "icon-192.png", False, True),
            (512, "icon-512.png", False, True),
            (512, "maskable-512.png", True, True),
            (180, "apple-touch-icon.png", False, True)]
    for size, name, maskable, text in jobs:
        icon(size, maskable=maskable, text=text).save(os.path.join(OUT, name), "PNG", optimize=True)

    # 헤더·파비콘용 마크 (방패 + C만, 투명 배경) — 30px 배지에서도 C가 읽히게
    mark = shield(256, detail=True, ss=3, c_scale=0.46)
    mark.save(os.path.join(OUT, "mark-256.png"), "PNG", optimize=True)
    fav = Image.new("RGB", (64, 64), INK)
    fav.paste(shield(64, detail=True, ss=6, c_scale=0.46).convert("RGBA"), (0, 0),
              shield(64, detail=True, ss=6, c_scale=0.46))
    fav.save(os.path.join(ROOT, "favicon.png"), "PNG", optimize=True)

    make_og(os.path.join(OUT, "og-1200.png"))
    print("gold shield icons written to", OUT)


if __name__ == "__main__":
    main()
