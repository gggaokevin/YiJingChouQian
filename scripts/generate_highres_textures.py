"""
Generate high-resolution traditional Chinese craft PBR textures offline using cached Poly Haven maps + numpy/PIL.
Outputs into assets/source/textures/:
  - tube_{albedo,normal,roughness}.png       (2048x1024 solid old rosewood / zitan with carved collar & Bagua relief)
  - censer_{albedo,normal,roughness}.png     (2048x1024 Xuande bronze with key-fret, Taotie/cloud scroll & lotus petals)
  - celadon_{albedo,normal,roughness}.png    (1024x1024 Song Dynasty Longquan celadon crackle glaze)
  - timber_{albedo,normal,roughness}.png     (1024x1024 dark solid walnut/elm architectural timber)
  - book_pages_{albedo,normal}.png           (512x512 stacked aged Xuan-paper book edges)
  - bamboo_slips_high.png                    (1024x1024 aged bamboo slats w/ nodes, ink glyphs & binding cords)
  - bamboo_slips_normal.png                  (1024x1024 corresponding slat bevel & grain normal map)
"""

from __future__ import annotations

import math
import os
import random
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
PH_DIR = ROOT / "assets" / "source" / "polyhaven"
TEX_DIR = ROOT / "assets" / "source" / "textures"
TEX_DIR.mkdir(parents=True, exist_ok=True)


def load_font(size: int):
    for p in (
        r"C:\Windows\Fonts\simkai.ttf",
        r"C:\Windows\Fonts\STKAITI.TTF",
        r"C:\Windows\Fonts\simsun.ttc",
        r"C:\Windows\Fonts\msyh.ttc",
    ):
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def save_rgb(name: str, arr: np.ndarray) -> None:
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB").save(TEX_DIR / name, optimize=True)


def save_gray(name: str, arr01: np.ndarray) -> None:
    Image.fromarray(np.clip(arr01 * 255.0, 0, 255).astype(np.uint8), mode="L").save(TEX_DIR / name, optimize=True)


def height_to_normal(h: np.ndarray, strength: float = 2.8, wrap_x: bool = True) -> np.ndarray:
    if wrap_x:
        dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5 * strength
    else:
        dx = np.gradient(h, axis=1) * strength
    dy = np.gradient(h, axis=0) * strength
    nx = -dx
    ny = dy
    nz = np.ones_like(h)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    n = np.stack([nx * inv, ny * inv, nz * inv], axis=-1)
    return (n * 0.5 + 0.5) * 255.0


def blend_height_into_normal(nor_rgb: np.ndarray, h01: np.ndarray, strength: float = 2.2, wrap_x: bool = True) -> np.ndarray:
    if wrap_x:
        dx = (np.roll(h01, -1, axis=1) - np.roll(h01, 1, axis=1)) * 0.5 * strength
    else:
        dx = np.gradient(h01, axis=1) * strength
    dy = np.gradient(h01, axis=0) * strength
    n = (nor_rgb / 255.0) * 2.0 - 1.0
    n[..., 0] -= dx
    n[..., 1] += dy
    inv = 1.0 / np.sqrt(np.sum(n * n, axis=-1, keepdims=True) + 1e-8)
    return ((n * inv) * 0.5 + 0.5) * 255.0


def pick_existing(*names: str) -> Path:
    for name in names:
        p = PH_DIR / name
        if p.is_file():
            return p
    raise FileNotFoundError(f"None of {names} found in {PH_DIR}")


def draw_key_fret_band(draw: ImageDraw.ImageDraw, x0: int, x1: int, y0: int, y1: int, cell: int, val: int = 235, width: int = 4):
    """Draw a continuous Chinese 回纹 (key-fret / meander) motif."""
    h = y1 - y0
    cy = (y0 + y1) // 2
    x = x0
    while x + cell <= x1:
        pad = max(3, int(h * 0.14))
        ix0, ix1 = x + pad, x + cell - pad
        iy0, iy1 = y0 + pad, y1 - pad
        # Outer spiral
        pts = [
            (x, iy1),
            (x, iy0),
            (x + cell - pad // 2, iy0),
            (x + cell - pad // 2, iy1),
            (ix0 + max(4, cell // 6), iy1),
            (ix0 + max(4, cell // 6), cy - max(2, h // 12)),
            (ix1 - max(4, cell // 6), cy - max(2, h // 12)),
            (ix1 - max(4, cell // 6), cy + max(2, h // 10)),
            ((ix0 + ix1) // 2, cy + max(2, h // 10)),
        ]
        draw.line(pts, fill=val, width=width, joint="curve")
        x += cell


def build_solid_wood_tube():
    print("Generating solid-wood carved antique rosewood cylinder PBR (2048x1024)...")
    W, H = 2048, 1024
    # Use genuine rich vertical-grain antique_tube_ph_* UNROTATED!
    p_d = pick_existing("antique_tube_ph_diff.jpg", "tube_ph_diff.jpg")
    p_n = pick_existing("antique_tube_ph_nor.jpg", "tube_ph_nor.jpg")
    p_r = pick_existing("antique_tube_ph_rgh.jpg", "tube_ph_rgh.jpg")

    # Tile horizontally 2x seamlessly so rich rosewood cathedral/burl grain wraps tightly with zero stretch
    tile_w = W // 2
    d_tile = Image.open(p_d).convert("RGB").resize((tile_w, H), Image.Resampling.LANCZOS)
    n_tile = Image.open(p_n).convert("RGB").resize((tile_w, H), Image.Resampling.LANCZOS)
    r_tile = Image.open(p_r).convert("L").resize((tile_w, H), Image.Resampling.LANCZOS)

    d_full = Image.new("RGB", (W, H))
    n_full = Image.new("RGB", (W, H))
    r_full = Image.new("L", (W, H))
    d_full.paste(d_tile, (0, 0))
    d_full.paste(d_tile.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (tile_w, 0))
    n_full.paste(n_tile, (0, 0))
    n_full.paste(n_tile.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (tile_w, 0))
    r_full.paste(r_tile, (0, 0))
    r_full.paste(r_tile.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (tile_w, 0))

    d = np.asarray(d_full, dtype=np.float32)
    n_base = np.asarray(n_full, dtype=np.float32)
    r_base = np.asarray(r_full, dtype=np.float32) / 255.0

    # Deep luminous 老紫檀 / 大红酸枝 rosewood grading with strong espresso-vs-amber figure contrast
    lum = (0.299 * d[..., 0] + 0.587 * d[..., 1] + 0.114 * d[..., 2]) / 255.0
    lum_c = np.clip((lum - 0.30) * 1.65 + 0.36, 0.08, 0.94)
    wood = np.zeros_like(d)
    wood[..., 0] = lum_c * 148.0 + d[..., 0] * 0.34
    wood[..., 1] = lum_c * 72.0 + d[..., 1] * 0.22
    wood[..., 2] = lum_c * 38.0 + d[..., 2] * 0.13

    # Darkened hand-wear & end-grain patina near top rim and bottom foot
    yy = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    edge_ao = 0.72 + 0.28 * (np.maximum(0.0, np.sin(np.clip(yy, 0.0, 1.0) * math.pi)) ** 0.38)
    wood *= edge_ao[..., None]

    # Subtle carved collar bands & waist Bagua medallions
    carve_im = Image.new("L", (W, H), 128)
    cd = ImageDraw.Draw(carve_im)
    for y in (122, 136, 868, 882):
        cd.line([(0, y), (W, y)], fill=34, width=8)
        cd.line([(0, y + 7), (W, y + 7)], fill=186, width=3)
    draw_key_fret_band(cd, 0, W, 148, 202, cell=48, val=64, width=5)
    draw_key_fret_band(cd, 0, W, 802, 856, cell=48, val=64, width=5)

    trigrams = [
        (1, 1, 1), (0, 1, 1), (1, 0, 1), (0, 0, 1),
        (1, 1, 0), (0, 1, 0), (1, 0, 0), (0, 0, 0),
    ]
    step = W / 8.0
    yc = H // 2
    for i, pat in enumerate(trigrams):
        cx = int((i + 0.5) * step)
        if abs((cx / W) - 0.5) < 0.07:
            continue
        cd.ellipse([cx - 56, yc - 56, cx + 56, yc + 56], outline=52, width=6)
        cd.ellipse([cx - 46, yc - 46, cx + 46, yc + 46], outline=186, width=3)
        bw, bh, gy = 54, 7, 19
        for li, yang in enumerate(pat):
            ly = yc + (li - 1) * gy
            if yang:
                cd.rectangle([cx - bw // 2, ly - bh // 2, cx + bw // 2, ly + bh // 2], fill=48)
            else:
                gx = 12
                cd.rectangle([cx - bw // 2, ly - bh // 2, cx - gx // 2, ly + bh // 2], fill=48)
                cd.rectangle([cx + gx // 2, ly - bh // 2, cx + bw // 2, ly + bh // 2], fill=48)

    carve = np.asarray(carve_im.filter(ImageFilter.GaussianBlur(radius=0.9)), dtype=np.float32) / 255.0
    groove_depth = np.clip((0.50 - carve) * 2.0, 0.0, 1.0)
    ridge_hi = np.clip((carve - 0.50) * 2.0, 0.0, 1.0)

    # Darkened AO inside carved recesses + warm burnished beeswax highlight on raised grain
    wood = wood * (1.0 - groove_depth[..., None] * 0.56) + np.array([[[182.0, 136.0, 84.0]]]) * (ridge_hi[..., None] * 0.24)
    # Hand-rubbed beeswax satin sheen: polished smooth ridges (~0.28), matte open pores (~0.70)
    grain_rough = np.clip(0.28 + (1.0 - lum_c) * 0.42 + r_base * 0.14, 0.26, 0.74)
    r = np.clip(grain_rough + groove_depth * 0.18 - ridge_hi * 0.14, 0.24, 0.86)
    n = blend_height_into_normal(n_base, carve, strength=4.5, wrap_x=True)

    save_rgb("tube_albedo.png", wood)
    save_rgb("tube_normal.png", n)
    save_gray("tube_roughness.png", r)


def build_antique_plaque():
    print("Generating antique brushed bronze-gold 靈籤 plaque PBR...")
    W, H = 512, 1024
    # Horizontal brushed metallic hairlines
    rng = np.random.default_rng(515)
    brush = rng.normal(0.0, 1.0, (H, 64)).astype(np.float32)
    brush = np.asarray(
        Image.fromarray(np.clip(brush * 18 + 128, 0, 255).astype(np.uint8)).resize((W, H), Image.Resampling.BILINEAR),
        dtype=np.float32,
    ) / 255.0 - 0.5

    yg, xg = np.mgrid[0:H, 0:W].astype(np.float32)
    nx = (xg - W * 0.5) / (W * 0.5)
    ny = (yg - H * 0.5) / (H * 0.5)
    vig = np.clip(1.0 - 0.30 * (nx * nx + ny * ny * 0.65), 0.62, 1.0)

    base = np.zeros((H, W, 3), dtype=np.float32)
    base[..., 0] = (194.0 + brush * 18.0) * vig
    base[..., 1] = (160.0 + brush * 15.0) * vig
    base[..., 2] = (96.0 + brush * 10.0) * vig

    engrave_im = Image.new("L", (W, H), 220)
    ed = ImageDraw.Draw(engrave_im)
    # Double engraved rounded border
    ed.rounded_rectangle([32, 34, W - 32, H - 34], radius=180, outline=52, width=10)
    ed.rounded_rectangle([54, 56, W - 54, H - 56], radius=160, outline=82, width=4)
    f_plaque = load_font(176)
    ed.text((W // 2, int(H * 0.35)), "靈", font=f_plaque, fill=34, anchor="mm")
    ed.text((W // 2, int(H * 0.65)), "籤", font=f_plaque, fill=34, anchor="mm")

    eng = np.asarray(engrave_im.filter(ImageFilter.GaussianBlur(radius=0.8)), dtype=np.float32) / 255.0
    depth = np.clip((0.80 - eng) * 1.45, 0.0, 1.0)
    col = base * (1.0 - depth[..., None] * 0.68) + np.array([[[42.0, 28.0, 16.0]]]) * (depth[..., None] * 0.68)
    rough = np.clip(0.32 + brush * 0.08 + depth * 0.44, 0.24, 0.84)
    nor = height_to_normal(eng * 0.90 + brush * 0.08, strength=6.2, wrap_x=False)

    save_rgb("plaque_albedo.png", col)
    save_rgb("plaque_normal.png", nor)
    save_gray("plaque_roughness.png", rough)


def build_censer_bronze():
    print("Generating Xuande antique patterned bronze censer PBR (2048x1024)...")
    W, H = 2048, 1024
    # Heightmap centered at 0.5 (128). Higher = raised bronze relief.
    hm_im = Image.new("L", (W, H), 108)
    hd = ImageDraw.Draw(hm_im)

    # Horizontal cord bands (弦纹) separating ornamental registers
    for y, w, v in [
        (132, 10, 215), (156, 8, 195),   # upper rim molding
        (294, 8, 210),  (310, 6, 190),   # below neck fret
        (696, 8, 210),  (712, 6, 190),   # below belly cloud scroll
        (864, 10, 210), (886, 8, 185),   # above foot ring
    ]:
        hd.line([(0, y), (W, y)], fill=v, width=w)

    # Register 1 (neck v ~ 0.17..0.28): continuous 回纹 (key-fret) + 连珠纹 (beads)
    draw_key_fret_band(hd, 0, W, 174, 272, cell=64, val=228, width=6)
    for bx in range(16, W, 32):
        hd.ellipse([bx - 7, 294 - 7, bx + 7, 294 + 7], fill=238)

    # Register 2 (belly v ~ 0.34..0.66): Taotie / Yunlei cloud-scroll medallions
    # Leave clean framed cartouche centered at u=0.5 (x=1024) for the recessed LED clock!
    cart_x0, cart_x1 = int(W * 0.405), int(W * 0.595)
    cart_y0, cart_y1 = 352, 650

    for i in range(10):
        cx = int((i + 0.5) * (W / 10.0))
        if cart_x0 - 48 < cx < cart_x1 + 48:
            continue
        cy = 502
        # Layered Ruyi / cloud-scroll rosette
        hd.ellipse([cx - 72, cy - 108, cx + 72, cy + 108], outline=218, width=7)
        hd.ellipse([cx - 48, cy - 76, cx + 48, cy + 76], outline=235, width=6)
        hd.ellipse([cx - 22, cy - 34, cx + 22, cy + 34], fill=232)
        # Flanking curling Yunlei (thunder-cloud) spirals
        for sx in (-1, 1):
            for sy in (-1, 1):
                px = cx + sx * 68
                py = cy + sy * 72
                hd.arc([px - 28, py - 28, px + 28, py + 28], start=0, end=275, fill=226, width=6)
                hd.arc([px - 16, py - 16, px + 16, py + 16], start=45, end=315, fill=236, width=5)

    # Top & bottom wave fret strips framing belly register
    draw_key_fret_band(hd, 0, cart_x0 - 16, 326, 366, cell=40, val=212, width=4)
    draw_key_fret_band(hd, cart_x1 + 16, W, 326, 366, cell=40, val=212, width=4)
    draw_key_fret_band(hd, 0, cart_x0 - 16, 636, 676, cell=40, val=212, width=4)
    draw_key_fret_band(hd, cart_x1 + 16, W, 636, 676, cell=40, val=212, width=4)

    # Ornate rectangular key-fret frame around front LED clock cartouche (开光)
    hd.rectangle([cart_x0, cart_y0, cart_x1, cart_y1], outline=242, width=10)
    hd.rectangle([cart_x0 + 18, cart_y0 + 18, cart_x1 - 18, cart_y1 - 18], outline=220, width=6)
    draw_key_fret_band(hd, cart_x0 + 16, cart_x1 - 16, cart_y0 - 26, cart_y0 + 2, cell=32, val=222, width=4)
    draw_key_fret_band(hd, cart_x0 + 16, cart_x1 - 16, cart_y1 - 2, cart_y1 + 26, cell=32, val=222, width=4)

    # Register 3 (lower belly v ~ 0.72..0.85): 仰莲瓣纹 (carved lotus petals)
    petals = 16
    pw = W / petals
    for i in range(petals):
        cx = int((i + 0.5) * pw)
        pts = [
            (cx - int(pw * 0.44), 856),
            (cx - int(pw * 0.36), 768),
            (cx, 728),
            (cx + int(pw * 0.36), 768),
            (cx + int(pw * 0.44), 856),
        ]
        hd.polygon(pts, outline=232, width=6)
        hd.polygon(
            [
                (cx - int(pw * 0.24), 842),
                (cx - int(pw * 0.18), 782),
                (cx, 756),
                (cx + int(pw * 0.18), 782),
                (cx + int(pw * 0.24), 842),
            ],
            fill=198,
        )

    h_arr = np.asarray(hm_im.filter(ImageFilter.GaussianBlur(radius=1.35)), dtype=np.float32) / 255.0

    # Micro bronze cast grain noise
    rng = np.random.default_rng(2026)
    noise = rng.normal(0.0, 0.025, (H, W)).astype(np.float32)
    h_noisy = np.clip(h_arr + noise * 0.6, 0.0, 1.0)

    # Patinated antique bronze albedo: dark oxidized brown-olive + faint aged verdigris in recesses, warm burnished brass on crests
    crest = np.clip((h_arr - 0.50) * 2.15, 0.0, 1.0)
    recess = np.clip((0.46 - h_arr) * 2.8, 0.0, 1.0)
    dark_bronze = np.array([46.0, 34.0, 22.0], dtype=np.float32)
    base_bronze = np.array([112.0, 82.0, 48.0], dtype=np.float32)
    gold_crest = np.array([186.0, 146.0, 84.0], dtype=np.float32)
    verdigris = np.array([56.0, 74.0, 58.0], dtype=np.float32)

    col = base_bronze * (1.0 - crest[..., None]) + gold_crest * crest[..., None]
    col = col * (1.0 - recess[..., None] * 0.65) + dark_bronze * (recess[..., None] * 0.65)
    # Subtle antique patina specks inside deep crevices
    pat_mask = recess * np.clip(rng.normal(0.35, 0.25, (H, W)).astype(np.float32), 0.0, 0.55)
    col = col * (1.0 - pat_mask[..., None]) + verdigris * pat_mask[..., None]

    rough = np.clip(0.50 - crest * 0.24 + recess * 0.16 + noise * 0.8, 0.22, 0.72)
    nor = height_to_normal(h_noisy, strength=7.5, wrap_x=True)

    save_rgb("censer_albedo.png", col)
    save_rgb("censer_normal.png", nor)
    save_gray("censer_roughness.png", rough)


def build_celadon_glaze():
    print("Generating Song Dynasty Longquan celadon crackle glaze PBR (1024x1024)...")
    W = H = 1024
    rng = np.random.default_rng(77)

    # Vertical celadon glaze pooling gradient (richer jade-teal at shoulders/foot)
    yy = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    base_r = 122.0 + 26.0 * (1.0 - yy)
    base_g = 158.0 + 24.0 * (1.0 - yy)
    base_b = 140.0 + 18.0 * (1.0 - yy)
    col = np.stack([np.broadcast_to(base_r, (H, W)), np.broadcast_to(base_g, (H, W)), np.broadcast_to(base_b, (H, W))], axis=-1).copy()

    # Soft kiln speckle variation
    speck = rng.normal(0.0, 3.0, (H // 2, W // 2)).astype(np.float32)
    speck = np.asarray(Image.fromarray(np.clip(speck + 128, 0, 255).astype(np.uint8)).resize((W, H), Image.Resampling.BILINEAR), dtype=np.float32) - 128.0
    col += speck[..., None] * 0.65

    # Fine Voronoi-like crackle lines (金丝铁线开片) computed at 512x512 then upscaled cleanly
    C = 512
    pts_n = 110
    px = rng.uniform(0, C, pts_n)
    py = rng.uniform(0, C, pts_n)
    yg, xg = np.mgrid[0:C, 0:C].astype(np.float32)
    d1 = np.full((C, C), 1e9, dtype=np.float32)
    d2 = np.full((C, C), 1e9, dtype=np.float32)
    for i in range(pts_n):
        dx = np.abs(xg - px[i])
        dx = np.minimum(dx, C - dx)
        dy = np.abs(yg - py[i])
        dy = np.minimum(dy, C - dy)
        dist = dx * dx + dy * dy
        m1 = dist < d1
        d2 = np.where(m1, d1, np.minimum(d2, dist))
        d1 = np.where(m1, dist, d1)
    edge = np.sqrt(d2) - np.sqrt(d1)
    crackle_small = np.clip(1.0 - edge / 1.45, 0.0, 1.0)
    crackle = np.asarray(
        Image.fromarray((crackle_small * 255.0).astype(np.uint8)).resize((W, H), Image.Resampling.BILINEAR),
        dtype=np.float32,
    ) / 255.0
    # Warm dark iron-gold tint inside crackle
    col = col * (1.0 - crackle[..., None] * 0.42) + np.array([[[72.0, 62.0, 48.0]]]) * (crackle[..., None] * 0.42)
    h_map = 1.0 - crackle * 0.35
    nor = height_to_normal(h_map, strength=2.6, wrap_x=True)
    rough = np.clip(0.16 + crackle * 0.22 + (speck / 128.0) * 0.02, 0.12, 0.45)

    save_rgb("celadon_albedo.png", col)
    save_rgb("celadon_normal.png", nor)
    save_gray("celadon_roughness.png", rough)


def build_architectural_timber():
    print("Generating warm Ming-Qing elm/nanmu solid architectural timber PBR (1024x1024)...")
    W = H = 1024
    p_d1 = pick_existing("antique_tube_ph_diff.jpg", "tube_ph_diff.jpg")
    p_n1 = pick_existing("antique_tube_ph_nor.jpg", "tube_ph_nor.jpg")
    p_r1 = pick_existing("antique_tube_ph_rgh.jpg", "tube_ph_rgh.jpg")
    p_d2 = pick_existing("antique_desk_ph_diff.jpg", "desk_ph_diff.jpg")
    p_n2 = pick_existing("antique_desk_ph_nor.jpg", "desk_ph_nor.jpg")

    d1 = np.asarray(Image.open(p_d1).convert("RGB").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32)
    n1 = np.asarray(Image.open(p_n1).convert("RGB").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32)
    r1 = np.asarray(Image.open(p_r1).convert("L").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    d2 = np.asarray(Image.open(p_d2).convert("RGB").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32)
    n2 = np.asarray(Image.open(p_n2).convert("RGB").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32)

    d = d1 * 0.72 + d2 * 0.28
    lum = (0.299 * d[..., 0] + 0.587 * d[..., 1] + 0.114 * d[..., 2]) / 255.0
    lum_c = np.clip((lum - 0.28) * 1.75 + 0.48, 0.14, 0.96)
    # Brighter, unmistakably warm golden-walnut / elm architectural wood (never crushes to flat brown at night!)
    wood = np.zeros_like(d)
    wood[..., 0] = np.clip(lum_c * 168.0 + d[..., 0] * 0.26, 36, 204)
    wood[..., 1] = np.clip(lum_c * 108.0 + d[..., 1] * 0.18, 22, 146)
    wood[..., 2] = np.clip(lum_c * 62.0 + d[..., 2] * 0.11, 14, 92)

    nv = ((n1 / 255.0) * 2.0 - 1.0) * 0.68 + ((n2 / 255.0) * 2.0 - 1.0) * 0.32
    inv = 1.0 / np.sqrt(np.sum(nv * nv, axis=-1, keepdims=True) + 1e-8)
    n = ((nv * inv) * 0.5 + 0.5) * 255.0
    n = blend_height_into_normal(n, lum_c, strength=2.6, wrap_x=True)
    r = np.clip(0.32 + (1.0 - lum_c) * 0.38 + r1 * 0.10, 0.30, 0.76)

    save_rgb("timber_albedo.png", wood)
    save_rgb("timber_normal.png", n)
    save_gray("timber_roughness.png", r)


def build_wainscot_panel_wood():
    print("Generating carved Chinese Ruyi corner-fret wainscoting panel wood PBR (1024x1024)...")
    W = H = 1024
    p_d = pick_existing("antique_tube_ph_diff.jpg", "tube_ph_diff.jpg")
    p_n = pick_existing("antique_tube_ph_nor.jpg", "tube_ph_nor.jpg")
    p_r = pick_existing("antique_tube_ph_rgh.jpg", "tube_ph_rgh.jpg")

    d = np.asarray(Image.open(p_d).convert("RGB").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32)
    n_base = np.asarray(Image.open(p_n).convert("RGB").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32)
    r_base = np.asarray(Image.open(p_r).convert("L").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0

    lum = (0.299 * d[..., 0] + 0.587 * d[..., 1] + 0.114 * d[..., 2]) / 255.0
    lum_c = np.clip((lum - 0.28) * 1.75 + 0.45, 0.14, 0.94)
    wood = np.zeros_like(d)
    wood[..., 0] = np.clip(lum_c * 158.0 + d[..., 0] * 0.24, 30, 192)
    wood[..., 1] = np.clip(lum_c * 98.0 + d[..., 1] * 0.16, 18, 134)
    wood[..., 2] = np.clip(lum_c * 56.0 + d[..., 2] * 0.10, 12, 84)

    # Carved double recessed fillet & traditional Chinese Ruyi corner-fret (如意回纹) border
    carve_im = Image.new("L", (W, H), 132)
    cd = ImageDraw.Draw(carve_im)
    cd.rectangle([52, 52, W - 52, H - 52], outline=42, width=18)
    cd.rectangle([76, 76, W - 76, H - 76], outline=196, width=8)
    cd.rectangle([108, 108, W - 108, H - 108], outline=58, width=10)
    # 4 delicate inset corner fret motifs
    for sx in (0, 1):
        for sy in (0, 1):
            bx = 128 if sx == 0 else W - 216
            by = 128 if sy == 0 else H - 216
            cd.rectangle([bx, by, bx + 88, by + 88], outline=62, width=8)
            cd.rectangle([bx + 20, by + 20, bx + 68, by + 68], outline=192, width=5)

    carve = np.asarray(carve_im.filter(ImageFilter.GaussianBlur(radius=1.8)), dtype=np.float32) / 255.0
    groove = np.clip((0.50 - carve) * 2.0, 0.0, 1.0)
    ridge = np.clip((carve - 0.50) * 2.0, 0.0, 1.0)

    # Darken recessed grooves & subtly burnish raised molding crests
    wood = wood * (1.0 - groove[..., None] * 0.48) + np.array([[[192.0, 146.0, 96.0]]]) * (ridge[..., None] * 0.22)
    # Soft natural panel perimeter AO
    yg, xg = np.mgrid[0:H, 0:W].astype(np.float32)
    edge = np.maximum(np.abs(xg / W - 0.5) * 2.0, np.abs(yg / H - 0.5) * 2.0)
    wood *= (1.0 - np.clip((edge - 0.80) * 1.1, 0.0, 0.25))[..., None]

    nor = blend_height_into_normal(n_base, carve, strength=5.2, wrap_x=False)
    rgh = np.clip(0.32 + (1.0 - lum_c) * 0.36 + r_base * 0.10 + groove * 0.16 - ridge * 0.12, 0.28, 0.78)

    save_rgb("panel_wood_albedo.png", wood)
    save_rgb("panel_wood_normal.png", nor)
    save_gray("panel_wood_roughness.png", rgh)


def build_lime_plaster_wall():
    print("Generating artisan aged Chinese lime-plaster wall PBR (1024x1024)...")
    W = H = 1024
    rng = np.random.default_rng(308)

    def fbm_octave(scale_div: int, weight: float):
        gh, gw = max(6, H // scale_div), max(6, W // scale_div)
        arr = rng.normal(0.0, 1.0, (gh, gw)).astype(np.float32)
        im = Image.fromarray(np.clip(arr * 46 + 128, 0, 255).astype(np.uint8)).resize((W, H), Image.Resampling.BICUBIC)
        return (np.asarray(im, dtype=np.float32) / 255.0 - 0.5) * weight

    # Organic sweeping trowel-stroke lime plaster heightfield
    plaster = (
        fbm_octave(80, 0.50)
        + fbm_octave(32, 0.34)
        + fbm_octave(12, 0.22)
        + fbm_octave(3, 0.14)
    )
    # Add sweeping hand-trowel arcs (批刀弧纹)
    arc_im = Image.new("L", (W, H), 128)
    ad = ImageDraw.Draw(arc_im)
    for _ in range(110):
        cx = int(rng.integers(-120, W + 120))
        cy = int(rng.integers(-120, H + 120))
        rr = int(rng.integers(90, 260))
        a0 = int(rng.integers(0, 300))
        ad.arc([cx - rr, cy - rr, cx + rr, cy + rr], start=a0, end=a0 + int(rng.integers(45, 115)), fill=int(rng.integers(90, 175)), width=int(rng.integers(6, 18)))
    arcs = np.asarray(arc_im.filter(ImageFilter.GaussianBlur(radius=8.0)), dtype=np.float32) / 255.0 - 0.5

    h_field = np.clip(0.5 + plaster * 1.25 + arcs * 0.55, 0.0, 1.0)

    # Warm-ivory / cool-ash aged mineral mottling (水渍与石灰肌理)
    mottle = fbm_octave(48, 1.0) + fbm_octave(16, 0.45)
    col = np.zeros((H, W, 3), dtype=np.float32)
    col[..., 0] = 166.0 + h_field * 46.0 + mottle * 18.0
    col[..., 1] = 148.0 + h_field * 42.0 + mottle * 15.0
    col[..., 2] = 120.0 + h_field * 34.0 + mottle * 10.0

    # Fine straw/hemp plaster fibers (麻筋) & delicate hairline craquelure
    detail_im = Image.new("L", (W, H), 128)
    fd = ImageDraw.Draw(detail_im)
    for _ in range(1400):
        fx = int(rng.integers(0, W))
        fy = int(rng.integers(0, H))
        flen = int(rng.integers(6, 26))
        fang = float(rng.uniform(0, math.pi * 2))
        fd.line([(fx, fy), (fx + int(math.cos(fang) * flen), fy + int(math.sin(fang) * flen))], fill=int(rng.integers(155, 222)), width=1)
    # Subtle fine hairline wall age cracks
    for _ in range(28):
        cx, cy = int(rng.integers(0, W)), int(rng.integers(0, H))
        pts = [(cx, cy)]
        ang = float(rng.uniform(0, math.pi * 2))
        for _ in range(rng.integers(5, 11)):
            ang += float(rng.uniform(-0.55, 0.55))
            step = int(rng.integers(12, 34))
            cx += int(math.cos(ang) * step)
            cy += int(math.sin(ang) * step)
            pts.append((cx, cy))
        fd.line(pts, fill=72, width=1)

    detail = np.asarray(detail_im, dtype=np.float32) / 255.0 - 0.5
    col[..., 0] += detail * 38.0
    col[..., 1] += detail * 31.0
    col[..., 2] += detail * 20.0

    speck = rng.normal(0.0, 6.5, (H, W, 1)).astype(np.float32)
    col = np.clip(col + speck, 0, 255)

    nor = height_to_normal(h_field + detail * 0.42, strength=4.8, wrap_x=True)
    rough = np.clip(0.84 + (1.0 - h_field) * 0.14 - detail * 0.08, 0.80, 0.97)

    save_rgb("wall_albedo.png", col)
    save_rgb("wall_normal.png", nor)
    save_gray("wall_roughness.png", rough)


def build_book_pages():
    print("Generating aged deckle Xuan-paper book pages PBR (512x512)...")
    W = H = 512
    rng = np.random.default_rng(123)
    stripes = rng.normal(0.0, 1.0, (H, 1)).astype(np.float32)
    stripes = np.repeat(stripes, W, axis=1)
    fine = np.sin(np.linspace(0, 190 * math.pi, H, dtype=np.float32))[:, None] * 0.72
    fox = rng.normal(0.0, 0.04, (H // 8, W // 8)).astype(np.float32)
    fox = np.asarray(Image.fromarray(np.clip(fox * 255 + 128, 0, 255).astype(np.uint8)).resize((W, H), Image.Resampling.BILINEAR), dtype=np.float32) / 255.0 - 0.5
    val = np.clip(0.80 + stripes * 0.06 + fine * 0.048 + fox * 0.18, 0.52, 0.94)
    col = np.stack([val * 234.0, val * 212.0, val * 168.0], axis=-1)
    # Darken outer borders slightly like antique book foxing
    yg, xg = np.mgrid[0:H, 0:W].astype(np.float32)
    edge = np.maximum(np.abs(xg / W - 0.5) * 2.0, np.abs(yg / H - 0.5) * 2.0)
    col *= (1.0 - np.clip((edge - 0.65) * 0.65, 0.0, 0.28))[..., None]
    nor = height_to_normal(val, strength=5.4, wrap_x=True)
    save_rgb("book_pages_albedo.png", col)
    save_rgb("book_pages_normal.png", nor)


def build_book_cloth_pbr():
    print("Generating woven silk-brocade antique book cloth PBR sets...")
    W = H = 512
    yg, xg = np.mgrid[0:H, 0:W].astype(np.float32)
    warp = np.sin(xg * (2.0 * math.pi / 4.0)) * 0.5 + 0.5
    weft = np.sin(yg * (2.0 * math.pi / 4.0)) * 0.5 + 0.5
    checker = ((xg // 2 + yg // 2) % 2)
    weave = np.where(checker == 0, warp * 0.72 + weft * 0.28, weft * 0.72 + warp * 0.28)
    # Subtle diamond damask brocade motif
    damask = 0.5 + 0.5 * np.sin((xg + yg) * 0.14) * np.sin((xg - yg) * 0.14)
    h_cloth = np.clip(weave * 0.78 + damask * 0.22, 0.0, 1.0)

    nor = height_to_normal(h_cloth, strength=4.2, wrap_x=True)
    rough = np.clip(0.68 + (1.0 - h_cloth) * 0.22, 0.66, 0.92)
    save_rgb("book_cloth_normal.png", nor)
    save_gray("book_cloth_roughness.png", rough)

    rng = np.random.default_rng(606)
    variants = {
        "book_cloth_indigo":   ((32, 48, 74),  "大学"),
        "book_cloth_jade":     ((36, 68, 58),  "中庸"),
        "book_cloth_ochre":    ((96, 66, 36),  "论语"),
        "book_cloth_cinnabar": ((92, 34, 28),  "孟子"),
    }
    f_slip = load_font(44)
    for fname, (rgb, title) in variants.items():
        base = np.zeros((H, W, 3), dtype=np.float32)
        base[..., 0] = rgb[0] * (0.80 + weave * 0.32 + damask * 0.10)
        base[..., 1] = rgb[1] * (0.80 + weave * 0.32 + damask * 0.10)
        base[..., 2] = rgb[2] * (0.80 + weave * 0.32 + damask * 0.10)
        # Subtle worn edges & dust patina
        edge = np.maximum(np.abs(xg / W - 0.5) * 2.0, np.abs(yg / H - 0.5) * 2.0)
        wear = np.clip((edge - 0.80) * 1.4, 0.0, 0.35)
        base = base * (1.0 - wear[..., None]) + np.array([[[154.0, 134.0, 102.0]]]) * (wear[..., None] * 0.45)
        base = np.clip(base + rng.normal(0.0, 3.0, (H, W, 1)).astype(np.float32), 0, 255)
        im = Image.fromarray(base.astype(np.uint8), mode="RGB")
        # Aged Xuan-paper title slip (题签) along left edge
        dr = ImageDraw.Draw(im)
        dr.rectangle([42, 48, 114, 260], fill=(232, 219, 186), outline=(146, 112, 62), width=3)
        dr.rectangle([48, 54, 108, 254], outline=(168, 136, 86), width=1)
        dr.text((78, 108), title[0], font=f_slip, fill=(32, 22, 16), anchor="mm")
        dr.text((78, 198), title[1], font=f_slip, fill=(32, 22, 16), anchor="mm")
        im.save(TEX_DIR / f"{fname}.png", optimize=True)

    # Generate matching normal map for standalone 《易经》 cover (book_yijing.png)
    yi_path = TEX_DIR / "book_yijing.png"
    if yi_path.is_file():
        yw, yh = Image.open(yi_path).size
        yc, xc = np.mgrid[0:yh, 0:yw].astype(np.float32)
        ywarp = np.sin(xc * (2.0 * math.pi / 4.0)) * 0.5 + 0.5
        yweft = np.sin(yc * (2.0 * math.pi / 4.0)) * 0.5 + 0.5
        yh_map = ywarp * 0.5 + yweft * 0.5
        yi_im = Image.fromarray(np.clip(yh_map * 140 + 60, 0, 255).astype(np.uint8), mode="L")
        yd = ImageDraw.Draw(yi_im)
        # Raised title slip border & embossed Bagua circle
        yd.rectangle([56, 54, 152, 404], outline=245, width=6)
        yd.ellipse([181, 331, 389, 539], outline=235, width=6)
        yh_arr = np.asarray(yi_im.filter(ImageFilter.GaussianBlur(radius=0.8)), dtype=np.float32) / 255.0
        save_rgb("book_yijing_normal.png", height_to_normal(yh_arr, strength=4.2, wrap_x=False))


def build_bamboo_slips_high():
    print("Generating museum-grade carbonized antique bamboo slips PBR (1024x1024)...")
    W = H = 1024
    p_d = pick_existing("bamboo_ph_diff.jpg")
    p_n = pick_existing("bamboo_ph_nor.jpg")
    p_r = pick_existing("bamboo_ph_rgh.jpg")

    b_d = np.asarray(Image.open(p_d).convert("RGB").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32)
    b_n = np.asarray(Image.open(p_n).convert("RGB").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32)
    b_r = np.asarray(Image.open(p_r).convert("L").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0

    # Grade base photo to warm aged carbonized amber bamboo
    base = np.zeros_like(b_d)
    base[..., 0] = np.clip(b_d[..., 0] * 0.88, 0, 255)
    base[..., 1] = np.clip(b_d[..., 1] * 0.78, 0, 255)
    base[..., 2] = np.clip(b_d[..., 2] * 0.56, 0, 255)

    img = Image.fromarray(base.astype(np.uint8), mode="RGB")
    h_im = Image.new("L", (W, H), 178)
    r_im = Image.fromarray(np.clip((b_r * 0.42 + 0.36) * 255, 0, 255).astype(np.uint8), mode="L")
    draw = ImageDraw.Draw(img, "RGBA")
    hdraw = ImageDraw.Draw(h_im)
    rdraw = ImageDraw.Draw(r_im)
    rng = random.Random(404)

    slats = 18
    sw = W / slats
    f_ink = load_font(31)
    glyphs = "天地玄黄宇宙洪荒日月盈昃辰宿列张寒来暑往秋收冬藏润余成岁律吕调阳云腾致雨露结为霜金生丽水玉出昆冈"

    for i in range(slats):
        x0 = int(i * sw)
        x1 = int((i + 1) * sw)
        # Individual slat-to-slat aged smoke patina variation
        tint_r = rng.randint(-18, 18)
        tint_g = rng.randint(-15, 14)
        tint_b = rng.randint(-12, 10)
        overlay = (max(0, 128 + tint_r), max(0, 128 + tint_g), max(0, 128 + tint_b), 44)
        draw.rectangle((x0 + 2, 0, x1 - 3, H), fill=overlay)

        # Dark smoke-cured rounded slat edge & gap
        draw.line((x0 + 3, 0, x0 + 3, H), fill=(242, 214, 158, 92), width=2)
        draw.line((x1 - 3, 0, x1 - 3, H), fill=(68, 46, 24, 180), width=3)
        draw.rectangle((x0, 0, x0 + 2, H), fill=(36, 24, 12, 255))
        hdraw.rectangle((x0 + 3, 0, x1 - 4, H), fill=220)
        hdraw.rectangle((x0, 0, x0 + 2, H), fill=24)
        hdraw.rectangle((x1 - 3, 0, x1, H), fill=62)

        # Occasional authentic bamboo node ridge
        ny = rng.randint(190, 820)
        draw.line((x0 + 2, ny, x1 - 3, ny), fill=(92, 62, 32, 195), width=4)
        hdraw.line((x0 + 2, ny, x1 - 3, ny), fill=250, width=5)

        cx = (x0 + x1) // 2
        for j in range(11):
            gy = 66 + j * 86
            if abs(gy - 220) < 42 or abs(gy - 804) < 42:
                continue
            ch = glyphs[(i * 7 + j * 3) % len(glyphs)]
            draw.text((cx, gy), ch, font=f_ink, fill=(28, 18, 10, 238), anchor="mm")

    # Twin woven hemp-crimson binding cords with soft cast shadows
    for cy in (220, 804):
        draw.rectangle((0, cy - 22, W, cy + 22), fill=(28, 16, 8, 95))
        draw.rectangle((0, cy - 14, W, cy + 14), fill=(112, 38, 28, 255))
        draw.line((0, cy - 10, W, cy - 10), fill=(158, 66, 48, 220), width=3)
        draw.line((0, cy + 10, W, cy + 10), fill=(68, 22, 14, 220), width=3)
        hdraw.rectangle((0, cy - 14, W, cy + 14), fill=246)
        rdraw.rectangle((0, cy - 14, W, cy + 14), fill=215)

    out_rgb = np.asarray(img.convert("RGB"), dtype=np.float32)
    h_arr = np.asarray(h_im.filter(ImageFilter.GaussianBlur(radius=0.9)), dtype=np.float32) / 255.0
    n_out = blend_height_into_normal(b_n, h_arr, strength=5.0, wrap_x=False)
    r_out = np.clip(np.asarray(r_im, dtype=np.float32) / 255.0, 0.34, 0.84)

    save_rgb("slips_albedo.png", out_rgb)
    save_rgb("slips_normal.png", n_out)
    save_gray("slips_roughness.png", r_out)
    # Keep legacy filenames synced too
    save_rgb("bamboo_slips_high.png", out_rgb)
    save_rgb("bamboo_slips_normal.png", n_out)


def build_bamboo_stick_pbr():
    print("Generating deep antique temple bamboo stick PBR + hand-brushed cinnabar tail...")
    p_d = pick_existing("bamboo_ph_diff.jpg")
    p_n = pick_existing("bamboo_ph_nor.jpg")
    p_r = pick_existing("bamboo_ph_rgh.jpg")

    W = H = 1024
    d = np.asarray(Image.open(p_d).convert("RGB").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32)
    n_base = np.asarray(Image.open(p_n).convert("RGB").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32)
    r_base = np.asarray(Image.open(p_r).convert("L").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0

    # Bold longitudinal vascular fiber bundles (深褐竹丝纤维束)
    lum = (0.299 * d[..., 0] + 0.587 * d[..., 1] + 0.114 * d[..., 2]) / 255.0
    rng = np.random.default_rng(909)
    col_streaks = rng.normal(0.0, 1.0, (1, W)).astype(np.float32)
    col_streaks = np.repeat(col_streaks, H, axis=0)
    col_fine = np.sin(np.linspace(0, 240 * math.pi, W, dtype=np.float32))[None, :] * 0.55
    fiber = np.clip(col_streaks * 0.068 + col_fine * 0.036, -0.14, 0.12)
    lum_c = np.clip((lum - 0.54) * 2.45 + 0.50 + fiber, 0.18, 0.84)

    # Deeper, richer smoked-jade aged temple bamboo (prevents washing out to pale cream plastic under key light!)
    bamb = np.zeros_like(d)
    bamb[..., 0] = lum_c * 176.0 + d[..., 0] * 0.12
    bamb[..., 1] = lum_c * 136.0 + d[..., 1] * 0.10
    bamb[..., 2] = lum_c * 80.0 + d[..., 2] * 0.07

    # Subtle aged brown patina speckles (老竹斑)
    speck_im = Image.new("L", (W, H), 0)
    sd = ImageDraw.Draw(speck_im)
    for _ in range(460):
        sx = int(rng.integers(0, W))
        sy = int(rng.integers(0, H))
        sd.ellipse([sx, sy, sx + int(rng.integers(1, 3)), sy + int(rng.integers(2, 6))], fill=int(rng.integers(75, 180)))
    speck = np.asarray(speck_im.filter(ImageFilter.GaussianBlur(radius=0.6)), dtype=np.float32) / 255.0
    bamb *= (1.0 - speck[..., None] * 0.28)

    # Authentic horizontal bamboo internode shadow bands (竹节环)
    h_node = np.full((H, W), 0.5, dtype=np.float32)
    for ny_f in (0.31, 0.67):
        yy = np.arange(H, dtype=np.float32)[:, None]
        ny = ny_f * H
        band = np.exp(-((yy - ny) ** 2) / (2.0 * (8.5 ** 2)))
        ridge = np.exp(-((yy - (ny - 2.6)) ** 2) / (2.0 * (2.6 ** 2))) - np.exp(-((yy - (ny + 3.2)) ** 2) / (2.0 * (3.4 ** 2)))
        bamb *= (1.0 - band[..., None] * 0.22)
        h_node += ridge * 0.28

    h_fiber = np.clip(0.5 + (lum_c - 0.48) * 0.96 + (h_node - 0.5), 0.0, 1.0)
    n_out = blend_height_into_normal(n_base, h_fiber, strength=5.6, wrap_x=True)
    r_out = np.clip(0.38 + (1.0 - lum_c) * 0.46 + r_base * 0.14, 0.36, 0.84)

    save_rgb("bamboo_albedo.png", bamb)
    save_rgb("bamboo_normal.png", n_out)
    save_gray("bamboo_roughness.png", r_out)

    # Hand-brushed antique mineral cinnabar lacquer tail texture (512x512)
    T = 512
    t_bamb = np.asarray(
        Image.fromarray(np.clip(bamb, 0, 255).astype(np.uint8)).resize((T, T), Image.Resampling.LANCZOS),
        dtype=np.float32,
    ) / 255.0
    brush = rng.normal(0.0, 1.0, (1, T)).astype(np.float32)
    brush = np.repeat(brush, T, axis=0) * 0.055
    red_lac = np.zeros((T, T, 3), dtype=np.float32)
    red_lac[..., 0] = np.clip((0.46 + brush + t_bamb[..., 0] * 0.22) * 255.0, 56, 152)
    red_lac[..., 1] = np.clip((0.068 + brush * 0.28 + t_bamb[..., 1] * 0.06) * 255.0, 10, 40)
    red_lac[..., 2] = np.clip((0.050 + brush * 0.18 + t_bamb[..., 2] * 0.04) * 255.0, 8, 30)

    pub_tex_dir = ROOT / "public" / "textures"
    pub_tex_dir.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.clip(bamb, 0, 255).astype(np.uint8), mode="RGB").resize((512, 1024), Image.Resampling.LANCZOS).save(
        pub_tex_dir / "bamboo_stick_diff.jpg", quality=92, optimize=True
    )
    Image.fromarray(np.clip(n_out, 0, 255).astype(np.uint8), mode="RGB").resize((512, 1024), Image.Resampling.LANCZOS).save(
        pub_tex_dir / "bamboo_stick_normal.jpg", quality=90, optimize=True
    )
    Image.fromarray(np.clip(r_out * 255.0, 0, 255).astype(np.uint8), mode="L").resize((512, 1024), Image.Resampling.LANCZOS).save(
        pub_tex_dir / "bamboo_stick_rough.jpg", quality=90, optimize=True
    )
    Image.fromarray(np.clip(red_lac, 0, 255).astype(np.uint8), mode="RGB").save(
        pub_tex_dir / "bamboo_redtail_diff.jpg", quality=92, optimize=True
    )


def build_jiaobei_pbr():
    print("Generating two-face antique wood/bamboo-root Jiaobei PBR sets (1024x1024)...")
    W = H = 1024
    # 1. Convex BACK (阴面 / 朱漆老红木沉水紫檀)
    p_d = pick_existing("antique_tube_ph_diff.jpg", "tube_ph_diff.jpg")
    p_n = pick_existing("antique_tube_ph_nor.jpg", "tube_ph_nor.jpg")
    p_r = pick_existing("antique_tube_ph_rgh.jpg", "tube_ph_rgh.jpg")
    d = np.asarray(Image.open(p_d).convert("RGB").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32)
    n = np.asarray(Image.open(p_n).convert("RGB").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32)
    r = np.asarray(Image.open(p_r).convert("L").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0

    lum = (0.299 * d[..., 0] + 0.587 * d[..., 1] + 0.114 * d[..., 2]) / 255.0
    lum_c = np.clip((lum - 0.30) * 1.65 + 0.36, 0.08, 0.92)
    back_col = np.zeros_like(d)
    back_col[..., 0] = np.clip(lum_c * 144.0 + d[..., 0] * 0.30, 24, 168)
    back_col[..., 1] = np.clip(lum_c * 52.0 + d[..., 1] * 0.14, 10, 88)
    back_col[..., 2] = np.clip(lum_c * 28.0 + d[..., 2] * 0.08, 8, 52)
    back_rgh = np.clip(0.18 + (1.0 - lum_c) * 0.26 + r * 0.08, 0.18, 0.48)
    save_rgb("jiaobei_back_albedo.png", back_col)
    save_rgb("jiaobei_back_normal.png", n)
    save_gray("jiaobei_back_roughness.png", back_rgh)

    # 2. Split FLAT inner face (阳面 / 剖开老竹根心材切面)
    p_bd = pick_existing("antique_desk_ph_diff.jpg", "desk_ph_diff.jpg")
    p_bn = pick_existing("antique_desk_ph_nor.jpg", "desk_ph_nor.jpg")
    p_br = pick_existing("antique_desk_ph_rgh.jpg", "desk_ph_rgh.jpg")
    fd = np.asarray(Image.open(p_bd).convert("RGB").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32)
    fn = np.asarray(Image.open(p_bn).convert("RGB").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32)
    fr = np.asarray(Image.open(p_br).convert("L").resize((W, H), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0

    flum = (0.299 * fd[..., 0] + 0.587 * fd[..., 1] + 0.114 * fd[..., 2]) / 255.0
    flum_c = np.clip((flum - 0.34) * 1.55 + 0.52, 0.22, 0.90)
    flat_col = np.zeros_like(fd)
    flat_col[..., 0] = np.clip(flum_c * 212.0 + fd[..., 0] * 0.18, 68, 224)
    flat_col[..., 1] = np.clip(flum_c * 168.0 + fd[..., 1] * 0.14, 48, 182)
    flat_col[..., 2] = np.clip(flum_c * 108.0 + fd[..., 2] * 0.08, 28, 122)
    # Subtle darker lacquer rind rim around the split face perimeter
    yg, xg = np.mgrid[0:H, 0:W].astype(np.float32)
    nx = (xg - W * 0.5) / (W * 0.5)
    ny = (yg - H * 0.5) / (H * 0.5)
    rim = np.clip((np.sqrt(nx * nx + ny * ny) - 0.72) * 2.2, 0.0, 0.65)
    flat_col = flat_col * (1.0 - rim[..., None] * 0.55) + np.array([[[68.0, 32.0, 18.0]]]) * (rim[..., None] * 0.55)
    flat_rgh = np.clip(0.42 + (1.0 - flum_c) * 0.28 + fr * 0.10, 0.40, 0.74)
    save_rgb("jiaobei_flat_albedo.png", flat_col)
    save_rgb("jiaobei_flat_normal.png", fn)
    save_gray("jiaobei_flat_roughness.png", flat_rgh)


def main():
    build_solid_wood_tube()
    build_antique_plaque()
    build_censer_bronze()
    build_celadon_glaze()
    build_architectural_timber()
    build_wainscot_panel_wood()
    build_lime_plaster_wall()
    build_book_pages()
    build_book_cloth_pbr()
    build_bamboo_slips_high()
    build_bamboo_stick_pbr()
    build_jiaobei_pbr()
    print("All high-resolution traditional PBR textures generated successfully!")


if __name__ == "__main__":
    main()
