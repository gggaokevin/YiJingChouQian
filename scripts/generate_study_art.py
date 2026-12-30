"""Generate procedural antique Chinese study textures for QianTongWallpaper."""

from __future__ import annotations

import math
import os
import random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT_DIR = Path(__file__).resolve().parent.parent
TEX_DIR = ROOT_DIR / "assets" / "source" / "textures"
TEX_DIR.mkdir(parents=True, exist_ok=True)


def load_font(size: int, preferred: tuple[str, ...] = ("simkai.ttf", "STKAITI.TTF", "simsun.ttc", "msyh.ttc")):
    fonts_dir = Path(r"C:\Windows\Fonts")
    for name in preferred:
        p = fonts_dir / name
        if p.is_file():
            try:
                return ImageFont.truetype(str(p), size)
            except Exception:
                pass
    return ImageFont.load_default()


def add_paper_grain(img: Image.Image, strength: int = 8, seed: int = 42) -> Image.Image:
    rng = random.Random(seed)
    px = img.load()
    w, h = img.size
    step = 2
    for y in range(0, h, step):
        for x in range(0, w, step):
            d = rng.randint(-strength, strength)
            r, g, b = px[x, y]
            nr = max(0, min(255, r + d))
            ng = max(0, min(255, g + d))
            nb = max(0, min(255, b + d))
            for dy in range(step):
                for dx in range(step):
                    if x + dx < w and y + dy < h:
                        px[x + dx, y + dy] = (nr, ng, nb)
    return img


def draw_vertical_text(draw: ImageDraw.ImageDraw, text: str, x: int, y_start: int, step_y: int, font, fill):
    y = y_start
    for ch in text:
        draw.text((x, y), ch, font=font, fill=fill, anchor="mm")
        y += step_y


def gen_left_painting() -> Path:
    """Vertical Chinese ink-wash landscape famous painting (山居清韵) with silk brocade mounting."""
    w, h = 640, 1280
    img = Image.new("RGB", (w, h), (208, 194, 162))
    draw = ImageDraw.Draw(img)

    # Silk brocade outer mounting
    draw.rectangle((0, 0, w - 1, h - 1), fill=(196, 180, 146))
    for i in range(0, w, 16):
        draw.line((i, 0, i, h), fill=(188, 172, 138), width=1)
    # Inner dark-gold silk trim
    pad_x, pad_top, pad_bot = 54, 96, 108
    draw.rectangle((pad_x - 10, pad_top - 10, w - pad_x + 10, h - pad_bot + 10), fill=(138, 112, 74))
    draw.rectangle((pad_x - 6, pad_top - 6, w - pad_x + 6, h - pad_bot + 6), fill=(224, 212, 182))

    # Xuan paper painting core
    x0, y0, x1, y1 = pad_x, pad_top, w - pad_x, h - pad_bot
    cw, ch = x1 - x0, y1 - y0
    for yy in range(y0, y1):
        t = (yy - y0) / max(1, ch)
        r = int(238 - 18 * t)
        g = int(229 - 22 * t)
        b = int(204 - 28 * t)
        draw.line((x0, yy, x1, yy), fill=(r, g, b))

    # Distant misty mountain layers (top -> mid -> foreground)
    def paint_ridge(points, color):
        poly = [(x0, y1)] + points + [(x1, y1)]
        draw.polygon(poly, fill=color)

    # Far pale ink peaks
    far = [
        (x0, y0 + 410), (x0 + 95, y0 + 280), (x0 + 185, y0 + 345),
        (x0 + 290, y0 + 175), (x0 + 365, y0 + 265), (x0 + 445, y0 + 215), (x1, y0 + 350),
    ]
    paint_ridge(far, (176, 174, 158))

    # Soft mist band
    for dy in range(70):
        alpha_t = math.sin((dy / 70) * math.pi)
        c = (
            int(176 + (234 - 176) * alpha_t * 0.72),
            int(174 + (226 - 174) * alpha_t * 0.72),
            int(158 + (202 - 158) * alpha_t * 0.72),
        )
        draw.line((x0, y0 + 350 + dy, x1, y0 + 350 + dy), fill=c)

    # Mid mountain massif with waterfall crease
    mid = [
        (x0, y0 + 530), (x0 + 120, y0 + 390), (x0 + 225, y0 + 465),
        (x0 + 335, y0 + 355), (x0 + 430, y0 + 455), (x1, y0 + 420),
    ]
    paint_ridge(mid, (124, 126, 114))

    # Misty waterfall ribbon
    wf_x = x0 + 322
    draw.polygon(
        [(wf_x - 8, y0 + 392), (wf_x + 12, y0 + 392), (wf_x + 18, y0 + 700), (wf_x - 14, y0 + 700)],
        fill=(228, 224, 206),
    )

    # Pale lake mist at lower third
    for dy in range(110):
        t = dy / 110
        col = (
            int(218 - 10 * t),
            int(212 - 10 * t),
            int(192 - 12 * t),
        )
        draw.line((x0, y0 + 680 + dy, x1, y0 + 680 + dy), fill=col)

    # Foreground dark rocky promontory (left lower)
    fg = [
        (x0, y0 + 700), (x0 + 120, y0 + 690), (x0 + 210, y0 + 755),
        (x0 + 150, y0 + 835), (x0 + 305, y0 + 915), (x1, y0 + 960),
    ]
    paint_ridge(fg, (76, 78, 68))

    # Small foreground ink pavilion on left cliff
    px, py = x0 + 115, y0 + 686
    draw.rectangle((px - 18, py - 24, px + 18, py + 4), fill=(198, 184, 154), outline=(52, 46, 38), width=2)
    draw.polygon([(px - 34, py - 22), (px, py - 46), (px + 34, py - 22)], fill=(54, 52, 46))
    draw.line((px - 14, py - 24, px - 14, py + 4), fill=(52, 46, 38), width=2)
    draw.line((px + 14, py - 24, px + 14, py + 4), fill=(52, 46, 38), width=2)

    # Gnarled pine tree on lower right rock
    tx, ty = x0 + 410, y0 + 905
    draw.line((tx, ty, tx - 28, ty - 110, tx - 62, ty - 175), fill=(46, 38, 30), width=8)
    draw.line((tx - 24, ty - 95, tx + 22, ty - 145), fill=(46, 38, 30), width=5)
    for cx, cy, rx, ry in [
        (tx - 68, ty - 180, 48, 16),
        (tx - 22, ty - 155, 44, 14),
        (tx + 24, ty - 148, 42, 13),
        (tx - 48, ty - 130, 36, 12),
    ]:
        draw.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=(58, 72, 54))

    # Faint sun / moon halo high in upper left sky
    draw.ellipse((x0 + 82, y0 + 88, x0 + 138, y0 + 144), fill=(182, 58, 44))

    # Vertical calligraphy title & vermilion seals (upper right)
    f_title = load_font(44)
    f_sub = load_font(22)
    draw_vertical_text(draw, "山居清韵", x1 - 74, y0 + 92, 54, f_title, (42, 34, 26))
    draw_vertical_text(draw, "丙午岁写", x1 - 122, y0 + 142, 28, f_sub, (78, 66, 52))
    # Vermilion seal stamps
    draw.rectangle((x1 - 134, y0 + 258, x1 - 108, y0 + 284), fill=(154, 42, 32))
    draw.rectangle((x1 - 88, y0 + 298, x1 - 60, y0 + 326), outline=(154, 42, 32), width=3)

    img = add_paper_grain(img, strength=6, seed=101)
    out = TEX_DIR / "left_painting.png"
    img.save(out, "PNG")
    return out


def gen_book_yijing() -> Path:
    """Indigo thread-bound standalone upright 《易经》 cover."""
    w, h = 512, 720
    img = Image.new("RGB", (w, h), (36, 50, 74))
    draw = ImageDraw.Draw(img)

    # Woven indigo linen vertical/horizontal subtle texture
    for y in range(0, h, 4):
        c = 34 + (y // 4) % 5
        draw.line((0, y, w, y), fill=(c, c + 15, c + 38))
    for x in range(0, w, 6):
        if x % 12 == 0:
            draw.line((x, 0, x, h), fill=(32, 46, 68), width=1)

    # Right-side traditional white thread binding
    bind_x = w - 42
    draw.line((bind_x, 0, bind_x, h), fill=(26, 36, 56), width=3)
    for sy in (95, 235, 360, 485, 625):
        draw.line((bind_x, sy, w, sy), fill=(228, 218, 194), width=4)
        draw.ellipse((bind_x - 3, sy - 3, bind_x + 3, sy + 3), fill=(228, 218, 194))
    draw.line((w - 18, 95, w - 18, 625), fill=(228, 218, 194), width=3)

    # Cream title slip (签条) upper-left
    sx0, sy0, sx1, sy1 = 56, 54, 152, 404
    draw.rectangle((sx0, sy0, sx1, sy1), fill=(238, 227, 198), outline=(146, 114, 64), width=4)
    draw.rectangle((sx0 + 6, sy0 + 6, sx1 - 6, sy1 - 6), outline=(168, 138, 86), width=2)
    f_big = load_font(62)
    f_sm = load_font(34)
    draw_vertical_text(draw, "易经", (sx0 + sx1) // 2, sy0 + 82, 82, f_big, (34, 24, 18))
    draw.line((sx0 + 24, sy0 + 216, sx1 - 24, sy0 + 216), fill=(154, 48, 36), width=2)
    draw_vertical_text(draw, "周易", (sx0 + sx1) // 2, sy0 + 258, 46, f_sm, (132, 38, 28))

    # Subtle antique gold Taiji / Bagua emblem centered on lower right cover
    cx, cy = 285, 435
    r_out = 104
    gold = (196, 162, 96)
    draw.ellipse((cx - r_out, cy - r_out, cx + r_out, cy + r_out), outline=gold, width=4)
    draw.ellipse((cx - r_out + 18, cy - r_out + 18, cx + r_out - 18, cy + r_out - 18), outline=gold, width=2)
    # 8 small trigrams around circle
    for i in range(8):
        ang = (i / 8) * math.pi * 2
        tx = cx + math.cos(ang) * (r_out - 50)
        ty = cy + math.sin(ang) * (r_out - 50)
        for bi in range(3):
            ox = tx + math.cos(ang) * (bi * 8 - 8)
            oy = ty + math.sin(ang) * (bi * 8 - 8)
            dx = -math.sin(ang) * 14
            dy = math.cos(ang) * 14
            if (i >> bi) & 1:
                draw.line((ox - dx, oy - dy, ox + dx, oy + dy), fill=gold, width=3)
            else:
                draw.line((ox - dx, oy - dy, ox - dx * 0.28, oy - dy * 0.28), fill=gold, width=3)
                draw.line((ox + dx * 0.28, oy + dy * 0.28, ox + dx, oy + dy), fill=gold, width=3)

    img = add_paper_grain(img, strength=5, seed=202)
    out = TEX_DIR / "book_yijing.png"
    img.save(out, "PNG")
    return out


def gen_book_classics() -> Path:
    """Thread-bound 四书五经 cloth cover atlas texture."""
    w, h = 512, 512
    img = Image.new("RGB", (w, h), (44, 58, 82))
    draw = ImageDraw.Draw(img)
    for y in range(0, h, 3):
        d = (y // 3) % 4
        draw.line((0, y, w, y), fill=(42 + d, 56 + d, 78 + d))

    # Subtle cream paper spine strip
    draw.rectangle((42, 42, 118, 286), fill=(232, 220, 192), outline=(146, 116, 70), width=3)
    f_t = load_font(38)
    draw_vertical_text(draw, "四书五经", 80, 78, 52, f_t, (38, 26, 18))

    # Binding stitch lines on right
    for sy in (70, 175, 280, 385, 455):
        draw.line((w - 34, sy, w, sy), fill=(224, 212, 186), width=3)
    draw.line((w - 34, 0, w - 34, h), fill=(28, 38, 58), width=2)

    img = add_paper_grain(img, strength=5, seed=303)
    out = TEX_DIR / "book_classics.png"
    img.save(out, "PNG")
    return out


def gen_bamboo_slips() -> Path:
    """Antique bamboo slips (竹简卷宗) with vertical ink script & dual crimson-brown cords."""
    w, h = 512, 512
    img = Image.new("RGB", (w, h), (196, 166, 114))
    draw = ImageDraw.Draw(img)
    rng = random.Random(404)

    slats = 16
    sw = w / slats
    f_ink = load_font(18)
    glyphs = "天地玄黄宇宙洪荒日月盈昃辰宿列张寒来暑往秋收冬藏润余成岁律吕调阳云腾致雨露结为霜"

    for i in range(slats):
        x0 = int(i * sw)
        x1 = int((i + 1) * sw)
        tone = rng.randint(-12, 12)
        draw.rectangle((x0, 0, x1 - 2, h), fill=(198 + tone, 168 + tone, 114 + tone))
        draw.line((x1 - 1, 0, x1 - 1, h), fill=(104, 80, 48), width=2)
        # Subtle ink glyphs on each bamboo slat
        cx = (x0 + x1) // 2
        for j in range(10):
            gy = 52 + j * 42
            if abs(gy - 118) < 20 or abs(gy - 394) < 20:
                continue
            ch = glyphs[(i * 7 + j * 3) % len(glyphs)]
            draw.text((cx, gy), ch, font=f_ink, fill=(46, 36, 26), anchor="mm")

    # Dual crimson-brown silk binding cords
    for cy in (118, 394):
        draw.rectangle((0, cy - 8, w, cy + 8), fill=(116, 46, 34))
        draw.line((0, cy - 5, w, cy - 5), fill=(148, 66, 48), width=2)
        draw.line((0, cy + 5, w, cy + 5), fill=(82, 30, 22), width=2)

    img = add_paper_grain(img, strength=5, seed=404)
    out = TEX_DIR / "bamboo_slips.png"
    img.save(out, "PNG")
    return out


def main() -> None:
    paths = [
        gen_left_painting(),
        gen_book_yijing(),
        gen_book_classics(),
        gen_bamboo_slips(),
    ]
    for p in paths:
        print(f"Generated {p} ({p.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
