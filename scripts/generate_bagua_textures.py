"""Generate crisp 1024x1024 Taiji-Bagua medallion PBR textures (albedo, roughness, normal)."""

from __future__ import annotations

import math
import os
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
TEX_DIR = ROOT / "assets" / "source" / "textures"
SIZE = 1024
CX = CY = SIZE // 2

# Classic Fuxi (先天八卦) trigrams ordered clockwise starting at Top (乾):
# 1 = Yang (solid bar), 0 = Yin (split bar), ordered from INNER to OUTER
TRIGRAMS = [
    (0,   (1, 1, 1)),  # Top: 乾 ☰
    (45,  (0, 1, 1)),  # NE:  巽 ☴
    (90,  (0, 1, 0)),  # R:   坎 ☵
    (135, (0, 0, 1)),  # SE:  艮 ☶
    (180, (0, 0, 0)),  # Bot: 坤 ☷
    (225, (1, 0, 0)),  # SW:  震 ☳
    (270, (1, 0, 1)),  # L:   离 ☲
    (315, (1, 1, 0)),  # NW:  兑 ☱
]


def draw_rotated_bar(draw: ImageDraw.ImageDraw, angle_deg: float, radius: float, length: float, thickness: float, fill, split: bool = False):
    rad = math.radians(angle_deg - 90.0)
    dx, dy = math.cos(rad), math.sin(rad)
    tx, ty = -dy, dx

    def rect_poly(t0: float, t1: float):
        cx = CX + dx * radius
        cy = CY + dy * radius
        hw = thickness * 0.5
        pts = [
            (cx + tx * t0 - dx * hw, cy + ty * t0 - dy * hw),
            (cx + tx * t1 - dx * hw, cy + ty * t1 - dy * hw),
            (cx + tx * t1 + dx * hw, cy + ty * t1 + dy * hw),
            (cx + tx * t0 + dx * hw, cy + ty * t0 + dy * hw),
        ]
        return pts

    hl = length * 0.5
    if not split:
        draw.polygon(rect_poly(-hl, hl), fill=fill)
    else:
        gap = length * 0.12
        draw.polygon(rect_poly(-hl, -gap), fill=fill)
        draw.polygon(rect_poly(gap, hl), fill=fill)


def build_normal_from_height(h_norm: np.ndarray, strength: float = 4.2) -> np.ndarray:
    gy, gx = np.gradient(h_norm)
    nx = -gx * strength
    ny = -gy * strength
    nz = np.ones_like(h_norm)
    mag = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    out = np.stack([(nx / mag) * 0.5 + 0.5, (ny / mag) * 0.5 + 0.5, (nz / mag) * 0.5 + 0.5], axis=-1)
    return np.clip(out * 255.0, 0, 255).astype(np.uint8)


def main():
    TEX_DIR.mkdir(parents=True, exist_ok=True)

    # Height mask (0 = recessed dark bronze, 255 = raised antique gold relief)
    mask = Image.new("L", (SIZE, SIZE), 0)
    md = ImageDraw.Draw(mask)

    # Outer concentric brass rings & octagonal rim guide
    md.ellipse((CX - 486, CY - 486, CX + 486, CY + 486), outline=235, width=22)
    md.ellipse((CX - 448, CY - 448, CX + 448, CY + 448), outline=210, width=10)
    md.ellipse((CX - 420, CY - 420, CX + 420, CY + 420), outline=195, width=6)

    # Inner ring framing the center Taiji
    md.ellipse((CX - 208, CY - 208, CX + 208, CY + 208), outline=240, width=14)
    md.ellipse((CX - 182, CY - 182, CX + 182, CY + 182), outline=210, width=6)

    # Exact Taiji Yin-Yang S-curve (gold Yang half vs dark Yin half)
    r_taiji = 166
    md.pieslice((CX - r_taiji, CY - r_taiji, CX + r_taiji, CY + r_taiji), start=-90, end=90, fill=245)
    md.pieslice((CX - r_taiji, CY - r_taiji, CX + r_taiji, CY + r_taiji), start=90, end=270, fill=12)
    hr = r_taiji // 2
    md.ellipse((CX - hr, CY - r_taiji, CX + hr, CY), fill=245)
    md.ellipse((CX - hr, CY, CX + hr, CY + r_taiji), fill=12)
    # Yin & Yang eyes
    er = 26
    md.ellipse((CX - er, CY - hr - er, CX + er, CY - hr + er), fill=12)
    md.ellipse((CX - er, CY + hr - er, CX + er, CY + hr + er), fill=245)

    # All 8 Trigrams (bold crisp relief bars unmistakably readable from overhead!)
    radii = (258, 314, 370)
    for deg, bars in TRIGRAMS:
        for idx, is_yang in enumerate(bars):
            draw_rotated_bar(md, deg, radii[idx], length=138, thickness=28, fill=250, split=(not is_yang))
        # Subtle divider tick between adjacent trigrams
        tick_deg = deg + 22.5
        draw_rotated_bar(md, tick_deg, 314, length=16, thickness=155, fill=140, split=False)

    # Small recessed ring dots inside outer bezel band
    for i in range(24):
        ang = math.radians(i * 15.0)
        dx = CX + math.cos(ang) * 468
        dy = CY + math.sin(ang) * 468
        md.ellipse((dx - 6, dy - 6, dx + 6, dy + 6), fill=220)

    h_arr = np.asarray(mask, dtype=np.float32) / 255.0
    # Subtle micro patina grain
    rng = np.random.default_rng(2026)
    grain = rng.normal(0.0, 0.025, size=(SIZE, SIZE)).astype(np.float32)

    # Albedo: dark espresso-brown bronze (#23150d) recessed -> antique brushed gold (#dfb766) raised
    bg = np.array([36.0, 21.0, 13.0], dtype=np.float32)
    fg = np.array([224.0, 182.0, 102.0], dtype=np.float32)
    t = np.clip(h_arr[..., None], 0.0, 1.0)
    albedo = bg * (1.0 - t) + fg * t
    albedo += grain[..., None] * 95.0
    albedo = np.clip(albedo, 0, 255).astype(np.uint8)
    Image.fromarray(albedo, mode="RGB").save(TEX_DIR / "bagua_dial_albedo.png")

    # Roughness: matte recessed bronze (0.58) vs satin antique gold (0.24)
    rough = 0.58 * (1.0 - h_arr) + 0.24 * h_arr + grain * 0.4
    rough_u8 = np.clip(rough * 255.0, 45, 220).astype(np.uint8)
    Image.fromarray(rough_u8, mode="L").save(TEX_DIR / "bagua_dial_rough.png")

    # Normal map for gleaming 3D relief catching overhead study light
    normal_u8 = build_normal_from_height(h_arr + grain * 0.08, strength=6.5)
    Image.fromarray(normal_u8, mode="RGB").save(TEX_DIR / "bagua_dial_normal.png")

    print("Generated bagua_dial_{albedo,rough,normal}.png in", TEX_DIR)


if __name__ == "__main__":
    main()
