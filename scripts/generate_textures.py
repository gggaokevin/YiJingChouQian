"""
Modern New-Chinese Elegant (现代新中式典雅) PBR Texture Generator.
Style: refined museum-gift aesthetic — satin smoked walnut, brushed champagne gold,
fine slate-grey cashmere felt mat, matte black ceramic disc incense holder, warm jade bamboo.
Outputs Albedo, Roughness, and Sobel Normal maps into assets/source/textures/.
"""

import os
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "assets", "source", "textures")
os.makedirs(OUT_DIR, exist_ok=True)


def tileable_fbm(h, w, freqs=(2, 4, 8, 16, 32), weights=(0.40, 0.28, 0.16, 0.10, 0.06), seed=42, aniso=(1.0, 1.0)):
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    yy = np.linspace(0, 1, h, endpoint=False, dtype=np.float32)
    xx = np.linspace(0, 1, w, endpoint=False, dtype=np.float32)

    for f, wt in zip(freqs, weights):
        gh = max(2, int(round(f * aniso[0])))
        gw = max(2, int(round(f * aniso[1])))
        grid = rng.random((gh, gw), dtype=np.float32)

        y = yy * gh
        x = xx * gw
        y0 = np.floor(y).astype(np.int32) % gh
        x0 = np.floor(x).astype(np.int32) % gw
        y1 = (y0 + 1) % gh
        x1 = (x0 + 1) % gw
        fy = (y - np.floor(y))[:, None]
        fx = (x - np.floor(x))[None, :]
        sy = fy * fy * (3.0 - 2.0 * fy)
        sx = fx * fx * (3.0 - 2.0 * fx)

        v00 = grid[np.ix_(y0, x0)]
        v01 = grid[np.ix_(y0, x1)]
        v10 = grid[np.ix_(y1, x0)]
        v11 = grid[np.ix_(y1, x1)]
        top = v00 * (1.0 - sx) + v01 * sx
        bot = v10 * (1.0 - sx) + v11 * sx
        acc += (top * (1.0 - sy) + bot * sy) * wt

    mn, mx = float(acc.min()), float(acc.max())
    return (acc - mn) / max(1e-6, mx - mn)


def height_to_normal(height, strength=2.6, tile=True):
    h = height.astype(np.float32)
    if tile:
        dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5 * strength
        dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5 * strength
    else:
        dx = np.gradient(h, axis=1) * strength
        dy = np.gradient(h, axis=0) * strength
    nx = -dx
    ny = dy
    nz = np.ones_like(h)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([
        (nx * inv_len * 0.5 + 0.5) * 255.0,
        (ny * inv_len * 0.5 + 0.5) * 255.0,
        (nz * inv_len * 0.5 + 0.5) * 255.0,
    ], axis=-1)
    return np.clip(rgb, 0, 255).astype(np.uint8)


def save_rgb(name, arr):
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB").save(os.path.join(OUT_DIR, name), optimize=True)


def save_gray(name, arr):
    g = np.clip(arr * 255.0 if arr.max() <= 1.01 else arr, 0, 255).astype(np.uint8)
    Image.fromarray(g, mode="L").save(os.path.join(OUT_DIR, name), optimize=True)


def find_chinese_font(size):
    candidates = [
        r"C:\Windows\Fonts\simkai.ttf",
        r"C:\Windows\Fonts\STKAITI.TTF",
        r"C:\Windows\Fonts\simfang.ttf",
        r"C:\Windows\Fonts\STSONG.TTF",
        r"C:\Windows\Fonts\simsun.ttc",
        r"C:\Windows\Fonts\msyh.ttc",
    ]
    for p in candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                continue
    return ImageFont.load_default()


# 1. Satin Smoked Walnut Desk (2048x2048 seamless, calm low-saturation modern wood)
def build_desk():
    print("Generating satin smoked walnut desk (2048x2048)...")
    H, W = 2048, 2048
    n_warp = tileable_fbm(H, W, freqs=(2, 4, 8), weights=(0.55, 0.30, 0.15), seed=13, aniso=(2.0, 1.0))
    n_streak = tileable_fbm(H, W, freqs=(8, 20, 48), weights=(0.35, 0.35, 0.30), seed=21, aniso=(12.0, 1.0))
    n_pore = tileable_fbm(H, W, freqs=(24, 64), weights=(0.5, 0.5), seed=29, aniso=(20.0, 2.0))

    yy = np.linspace(0, 1, H, endpoint=False, dtype=np.float32)[:, None]
    # Elegant straight-grained architectural walnut (no busy wavy knots)
    grain = 0.5 + 0.5 * np.sin((yy * 18.0 + n_warp * 0.95) * math.pi * 2.0)
    grain = np.power(grain, 0.85)
    pores = np.clip((0.26 - n_pore) * 3.0, 0.0, 1.0) * 0.45

    tone = grain * 0.45 + n_streak * 0.40 + n_warp * 0.15
    # Calm desaturated smoked walnut brown-charcoal
    r = 46.0 + tone * 40.0 - pores * 16.0
    g = 38.0 + tone * 31.0 - pores * 13.0
    b = 32.0 + tone * 24.0 - pores * 11.0
    albedo = np.stack([r, g, b], axis=-1)

    # Soft matte-satin wax finish (0.58..0.76) so no harsh mirror glare
    rough = np.clip(0.60 + (1.0 - tone) * 0.12 + pores * 0.16, 0.54, 0.86)
    height = np.clip(0.62 + grain * 0.10 + n_streak * 0.08 - pores * 0.25, 0.0, 1.0)
    normal = height_to_normal(height, strength=2.2, tile=True)

    save_rgb("desk_albedo.png", albedo)
    save_gray("desk_roughness.png", rough)
    save_rgb("desk_normal.png", normal)


# 2. Refined Dark Walnut Fortune-Stick Cylinder (2048x1024 exact cylindrical wrap)
def build_tube():
    print("Generating refined dark walnut tube (2048x1024)...")
    H, W = 1024, 2048
    n_grain = tileable_fbm(H, W, freqs=(4, 12, 32, 64), weights=(0.30, 0.30, 0.25, 0.15), seed=41, aniso=(1.0, 16.0))
    n_tone = tileable_fbm(H, W, freqs=(2, 5, 11), weights=(0.55, 0.30, 0.15), seed=47, aniso=(1.5, 2.0))

    # Minimalist fine engraved grooves + delicate muted-gold inlaid Bagua line motifs
    gold_img = Image.new("L", (W, H), 0)
    gd = ImageDraw.Draw(gold_img)
    groove_img = Image.new("L", (W, H), 0)
    cd = ImageDraw.Draw(groove_img)

    # Fine twin horizontal line inlays top & bottom
    for y in (132, 146, 868, 882):
        gd.line([(0, y), (W, y)], fill=185, width=3)
        cd.line([(0, y), (W, y)], fill=170, width=4)

    # Minimalist understated 8 Bagua trigrams inlaid in delicate muted champagne gold
    trigrams = [
        (1, 1, 1), (0, 1, 1), (1, 0, 1), (0, 0, 1),
        (1, 1, 0), (0, 1, 0), (1, 0, 0), (0, 0, 0),
    ]
    step = W / 8.0
    yc = 510
    bw = step * 0.24
    bh = 6
    gap_y = 18
    for i, pat in enumerate(trigrams):
        cx = (i + 0.5) * step
        # Ultra-clean thin circular ring
        rad = 46
        gd.ellipse([cx - rad, yc - rad, cx + rad, yc + rad], outline=140, width=2)
        cd.ellipse([cx - rad, yc - rad, cx + rad, yc + rad], outline=140, width=3)
        for li, is_yang in enumerate(pat):
            ly = yc + (li - 1) * gap_y
            x0, x1 = cx - bw * 0.5, cx + bw * 0.5
            if is_yang:
                gd.rectangle([x0, ly - bh // 2, x1, ly + bh // 2], fill=165)
                cd.rectangle([x0, ly - bh // 2, x1, ly + bh // 2], fill=155)
            else:
                gx = bw * 0.20
                gd.rectangle([x0, ly - bh // 2, cx - gx * 0.5, ly + bh // 2], fill=165)
                gd.rectangle([cx + gx * 0.5, ly - bh // 2, x1, ly + bh // 2], fill=165)
                cd.rectangle([x0, ly - bh // 2, cx - gx * 0.5, ly + bh // 2], fill=155)
                cd.rectangle([cx + gx * 0.5, ly - bh // 2, x1, ly + bh // 2], fill=155)

    gold = np.asarray(gold_img.filter(ImageFilter.GaussianBlur(radius=0.5)), dtype=np.float32) / 255.0
    groove = np.asarray(groove_img.filter(ImageFilter.GaussianBlur(radius=0.8)), dtype=np.float32) / 255.0

    yy = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    edge_soft = 0.14 * np.exp(-(yy / 0.08) ** 2) + 0.18 * np.exp(-((1.0 - yy) / 0.09) ** 2)

    base = np.clip(0.55 * n_grain + 0.45 * n_tone - edge_soft, 0.05, 1.0)
    # Contemporary rich dark walnut (warm dark espresso-brown, zero cracked red patina)
    r = 56.0 + base * 54.0
    g = 38.0 + base * 38.0
    b = 28.0 + base * 27.0

    # Blend subtle champagne-gold inlay
    r = r * (1.0 - gold * 0.72) + 194.0 * (gold * 0.72)
    g = g * (1.0 - gold * 0.72) + 168.0 * (gold * 0.72)
    b = b * (1.0 - gold * 0.72) + 120.0 * (gold * 0.72)
    albedo = np.stack([r, g, b], axis=-1)

    rough = np.clip(0.46 + (1.0 - base) * 0.14 - gold * 0.22 + groove * 0.12, 0.24, 0.72)
    height = np.clip(0.75 + n_grain * 0.05 - groove * 0.32, 0.0, 1.0)
    normal = height_to_normal(height, strength=3.4, tile=True)

    save_rgb("tube_albedo.png", albedo)
    save_gray("tube_roughness.png", rough)
    save_rgb("tube_normal.png", normal)


# 3. Brushed Champagne-Gold Engraved Plaque 「靈籤」 (512x1024)
def build_plaque():
    print("Generating brushed champagne-gold plaque (512x1024)...")
    H, W = 1024, 512
    # Fine horizontal brushed metal streaks
    n_brush = tileable_fbm(H, W, freqs=(24, 64, 128), weights=(0.35, 0.35, 0.30), seed=59, aniso=(8.0, 0.5))

    mask = Image.new("L", (W, H), 255)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([32, 36, W - 32, H - 36], radius=160, outline=0, width=10)
    d.rounded_rectangle([58, 64, W - 58, H - 64], radius=140, outline=35, width=4)

    font = find_chinese_font(205)
    d.text((W // 2, 365), "靈", font=font, fill=0, anchor="mm")
    d.text((W // 2, 655), "籤", font=font, fill=0, anchor="mm")

    raised = np.asarray(mask.filter(ImageFilter.GaussianBlur(radius=0.9)), dtype=np.float32) / 255.0
    groove = 1.0 - raised

    # Soft satin champagne gold (elegant warm muted gold, not harsh brass)
    r = (206.0 + n_brush * 28.0) * (1.0 - groove * 0.72) + 46.0 * (groove * 0.72)
    g = (182.0 + n_brush * 24.0) * (1.0 - groove * 0.72) + 36.0 * (groove * 0.72)
    b = (132.0 + n_brush * 20.0) * (1.0 - groove * 0.72) + 26.0 * (groove * 0.72)
    albedo = np.stack([r, g, b], axis=-1)

    rough = np.clip(0.26 + (1.0 - n_brush) * 0.12 + groove * 0.42, 0.20, 0.78)
    height = np.clip(0.82 + n_brush * 0.03 - groove * 0.65, 0.0, 1.0)
    normal = height_to_normal(height, strength=4.8, tile=False)

    save_rgb("plaque_albedo.png", albedo)
    save_gray("plaque_roughness.png", rough)
    save_rgb("plaque_normal.png", normal)


# 4. Refined Slate-Grey Cashmere Felt Mat with Thin Champagne-Gold Trim (1024x1024)
def build_mat():
    print("Generating slate-grey cashmere felt mat (1024x1024)...")
    H, W = 1024, 1024
    n_felt = tileable_fbm(H, W, freqs=(12, 32, 80, 160), weights=(0.30, 0.30, 0.25, 0.15), seed=67)
    n_soft = tileable_fbm(H, W, freqs=(3, 7), weights=(0.6, 0.4), seed=73)

    # Single crisp ultra-fine champagne-gold stitched border line
    border_img = Image.new("L", (W, H), 0)
    bd = ImageDraw.Draw(border_img)
    bd.rectangle([30, 30, W - 30, H - 30], outline=215, width=4)
    bd.rectangle([42, 42, W - 42, H - 42], outline=125, width=2)
    border = np.asarray(border_img.filter(ImageFilter.GaussianBlur(radius=0.5)), dtype=np.float32) / 255.0

    yy = np.linspace(-1, 1, H, dtype=np.float32)[:, None]
    xx = np.linspace(-1, 1, W, dtype=np.float32)[None, :]
    vig = np.clip(1.0 - 0.18 * (xx * xx + yy * yy), 0.78, 1.0)

    tone = (0.76 + 0.18 * n_felt + 0.10 * (n_soft - 0.5)) * vig
    # Calm modern deep warm slate-grey felt
    r = 62.0 * tone * (1.0 - border * 0.85) + 190.0 * (border * 0.85)
    g = 62.0 * tone * (1.0 - border * 0.85) + 168.0 * (border * 0.85)
    b = 60.0 * tone * (1.0 - border * 0.85) + 122.0 * (border * 0.85)
    albedo = np.stack([r, g, b], axis=-1)

    rough = np.clip(0.92 - border * 0.42 + (n_felt - 0.5) * 0.06, 0.42, 0.98)
    height = np.clip(0.45 + n_felt * 0.25 + border * 0.14, 0.0, 1.0)
    normal = height_to_normal(height, strength=1.8, tile=True)

    save_rgb("mat_albedo.png", albedo)
    save_gray("mat_roughness.png", rough)
    save_rgb("mat_normal.png", normal)


# 5. Supporting: Brushed Champagne Gold, Matte Black Ceramic, Dark Walnut Base
def build_supporting():
    print("Generating brushed champagne gold, matte black ceramic, and rosewood...")
    H = W = 512
    nb = tileable_fbm(H, W, freqs=(12, 32, 80), weights=(0.35, 0.35, 0.30), seed=81, aniso=(0.5, 10.0))
    save_rgb("brass_albedo.png", np.stack([204 + nb * 26, 180 + nb * 22, 130 + nb * 18], axis=-1))
    save_gray("brass_roughness.png", np.clip(0.24 + (1.0 - nb) * 0.14, 0.20, 0.45))
    save_rgb("brass_normal.png", height_to_normal(0.5 + nb * 0.12, strength=1.4, tile=True))

    # Matte black ceramic stoneware for minimalist incense disc
    nc = tileable_fbm(H, W, freqs=(16, 40, 96), weights=(0.40, 0.35, 0.25), seed=89)
    rng = np.random.default_rng(404)
    speck = (rng.random((H, W), dtype=np.float32) > 0.985).astype(np.float32) * 28.0
    cv = 30.0 + nc * 18.0 + speck
    save_rgb("ceramic_albedo.png", np.stack([cv, cv, cv + 2.0], axis=-1))
    save_gray("ceramic_roughness.png", np.clip(0.76 + (1.0 - nc) * 0.12, 0.65, 0.92))
    save_rgb("ceramic_normal.png", height_to_normal(0.5 + nc * 0.22, strength=2.0, tile=True))

    # Smooth dark espresso walnut for base & jiaobei
    nw = tileable_fbm(H, W, freqs=(3, 8, 20), weights=(0.50, 0.30, 0.20), seed=93, aniso=(4.0, 1.0))
    save_rgb("rosewood_albedo.png", np.stack([38 + nw * 26, 26 + nw * 19, 20 + nw * 14], axis=-1))
    save_gray("rosewood_roughness.png", np.clip(0.42 + (1.0 - nw) * 0.14, 0.34, 0.64))
    save_rgb("rosewood_normal.png", height_to_normal(0.5 + nw * 0.18, strength=1.6, tile=True))


def main():
    build_desk()
    build_tube()
    build_plaque()
    build_mat()
    build_supporting()
    print(f"Generated modern New-Chinese PBR textures in {OUT_DIR}")


if __name__ == "__main__":
    main()
