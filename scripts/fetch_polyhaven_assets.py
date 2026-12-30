"""
Fetch genuine CC0 photogrammetry 2K PBR textures & studio HDRI from Poly Haven API,
then craft refined modern New-Chinese textures preserving real wood/bamboo/linen pores.
Outputs:
  - public/env/studio.hdr
  - assets/source/polyhaven/studio.hdr
  - public/textures/bamboo_stick_diff.jpg
  - assets/source/textures/{desk,tube,mat,bamboo}_{albedo,roughness,normal}.png
"""

import json
import os
import shutil
import time
import urllib.request
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(ROOT, "assets", "source", "polyhaven")
TEX_DIR = os.path.join(ROOT, "assets", "source", "textures")
ENV_DIR = os.path.join(ROOT, "public", "env")
PUB_TEX_DIR = os.path.join(ROOT, "public", "textures")

for d in (RAW_DIR, TEX_DIR, ENV_DIR, PUB_TEX_DIR):
    os.makedirs(d, exist_ok=True)

HEADERS = {"User-Agent": "QianTongWallpaper/1.0 (https://github.com/local-dev)"}


def fetch_json(url):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=25) as r:
        return json.loads(r.read().decode("utf-8"))


def download_file(url, dst):
    if os.path.exists(dst) and os.path.getsize(dst) > 10000:
        print(f"  [cached] {os.path.basename(dst)}")
        return dst
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=45) as r:
        data = r.read()
    with open(dst, "wb") as f:
        f.write(data)
    print(f"  [downloaded] {os.path.basename(dst)} ({len(data)//1024} KB)")
    time.sleep(0.15)
    return dst


def pick_map_url(files_json, map_keys, res_order=("2k", "1k")):
    for mk in map_keys:
        if mk not in files_json:
            continue
        node = files_json[mk]
        for res in res_order:
            if res not in node:
                continue
            rnode = node[res]
            for fmt in ("jpg", "png"):
                if fmt in rnode and "url" in rnode[fmt]:
                    return rnode[fmt]["url"], fmt
    return None, None


def download_pbr_set(candidates, local_prefix):
    for asset_id in candidates:
        try:
            print(f"Querying Poly Haven texture: {asset_id}")
            fj = fetch_json(f"https://api.polyhaven.com/files/{asset_id}")
            u_diff, ext_d = pick_map_url(fj, ("Diffuse", "diff", "col"))
            u_nor, ext_n = pick_map_url(fj, ("nor_gl", "Normal", "nor_dx"))
            u_rgh, ext_r = pick_map_url(fj, ("Rough", "rough", "rough_ao"))
            if not (u_diff and u_nor and u_rgh):
                print(f"  [skip] missing maps for {asset_id}")
                continue
            p_diff = download_file(u_diff, os.path.join(RAW_DIR, f"{local_prefix}_diff.{ext_d}"))
            p_nor = download_file(u_nor, os.path.join(RAW_DIR, f"{local_prefix}_nor.{ext_n}"))
            p_rgh = download_file(u_rgh, os.path.join(RAW_DIR, f"{local_prefix}_rgh.{ext_r}"))
            return p_diff, p_nor, p_rgh, asset_id
        except Exception as e:
            print(f"  [err] {asset_id}: {e}")
    raise RuntimeError(f"Could not download any candidate for {local_prefix}: {candidates}")


def download_hdri(candidates):
    for asset_id in candidates:
        try:
            print(f"Querying Poly Haven HDRI: {asset_id}")
            fj = fetch_json(f"https://api.polyhaven.com/files/{asset_id}")
            hdri = fj.get("hdri", {})
            for res in ("1k", "2k"):
                if res in hdri and "hdr" in hdri[res]:
                    url = hdri[res]["hdr"]["url"]
                    raw_path = download_file(url, os.path.join(RAW_DIR, "studio.hdr"))
                    pub_path = os.path.join(ENV_DIR, "studio.hdr")
                    shutil.copy2(raw_path, pub_path)
                    print(f"  [ok] HDRI -> {pub_path}")
                    return raw_path
        except Exception as e:
            print(f"  [err] HDRI {asset_id}: {e}")
    raise RuntimeError("Failed to download HDRI")


def load_rgb(path, size=None):
    im = Image.open(path).convert("RGB")
    if size and im.size != size:
        im = im.resize(size, Image.Resampling.LANCZOS)
    return np.asarray(im, dtype=np.float32)


def load_gray(path, size=None):
    im = Image.open(path).convert("L")
    if size and im.size != size:
        im = im.resize(size, Image.Resampling.LANCZOS)
    return np.asarray(im, dtype=np.float32) / 255.0


def save_rgb(path, arr):
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB").save(path, optimize=True)


def save_gray(path, arr):
    Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), mode="L").save(path, optimize=True)


def desaturate(rgb, amount=0.15):
    lum = (rgb[..., 0:1] * 0.299 + rgb[..., 1:2] * 0.587 + rgb[..., 2:3] * 0.114)
    return rgb * (1.0 - amount) + lum * amount


def blend_groove_into_normal(nor_rgb, groove_mask, strength=0.45):
    """Subtly blend engraved groove slope into an existing real photogrammetry normal map."""
    gx = np.gradient(groove_mask, axis=1) * strength
    gy = np.gradient(groove_mask, axis=0) * strength
    n = (nor_rgb / 255.0) * 2.0 - 1.0
    n[..., 0] -= gx
    n[..., 1] += gy
    inv = 1.0 / np.sqrt(np.sum(n * n, axis=-1, keepdims=True) + 1e-8)
    return ((n * inv) * 0.5 + 0.5) * 255.0


def process_desk(paths):
    print("Processing desk (mocha_oak_veneer 2K)...")
    d = load_rgb(paths[0], (2048, 2048))
    n = load_rgb(paths[1], (2048, 2048))
    r = load_gray(paths[2], (2048, 2048))
    # Slightly calmer, richer matte satin oak desk so icons on left 1/4 pop cleanly
    d = desaturate(d, 0.16) * 0.80
    r = np.clip(r * 0.72 + 0.26, 0.42, 0.84)
    save_rgb(os.path.join(TEX_DIR, "desk_albedo.png"), d)
    save_rgb(os.path.join(TEX_DIR, "desk_normal.png"), n)
    save_gray(os.path.join(TEX_DIR, "desk_roughness.png"), r)


def process_tube(paths):
    print("Processing fortune cylinder (american_walnut_veneer + delicate gold inlay)...")
    W, H = 2048, 1024
    # Crop horizontal strip preserving real walnut grain detail cleanly oriented vertically along tube
    d_full = Image.open(paths[0]).convert("RGB").rotate(90, expand=True).resize((W, H), Image.Resampling.LANCZOS)
    n_full = Image.open(paths[1]).convert("RGB").rotate(90, expand=True).resize((W, H), Image.Resampling.LANCZOS)
    r_full = Image.open(paths[2]).convert("L").rotate(90, expand=True).resize((W, H), Image.Resampling.LANCZOS)

    d = np.asarray(d_full, dtype=np.float32) * 0.88
    n = np.asarray(n_full, dtype=np.float32)
    r = np.asarray(r_full, dtype=np.float32) / 255.0
    r = np.clip(r * 0.65 + 0.20, 0.26, 0.68)

    # Subtle modern champagne-gold inlaid twin lines & minimal Bagua line symbols
    gold_img = Image.new("L", (W, H), 0)
    gd = ImageDraw.Draw(gold_img)
    for y in (130, 144, 868, 882):
        gd.line([(0, y), (W, y)], fill=175, width=3)

    trigrams = [
        (1, 1, 1), (0, 1, 1), (1, 0, 1), (0, 0, 1),
        (1, 1, 0), (0, 1, 0), (1, 0, 0), (0, 0, 0),
    ]
    step = W / 8.0
    yc, bw, bh, gy = 510, step * 0.22, 6, 18
    for i, pat in enumerate(trigrams):
        cx = (i + 0.5) * step
        gd.ellipse([cx - 44, yc - 44, cx + 44, yc + 44], outline=135, width=2)
        for li, yang in enumerate(pat):
            ly = yc + (li - 1) * gy
            x0, x1 = cx - bw * 0.5, cx + bw * 0.5
            if yang:
                gd.rectangle([x0, ly - bh // 2, x1, ly + bh // 2], fill=155)
            else:
                gx = bw * 0.20
                gd.rectangle([x0, ly - bh // 2, cx - gx * 0.5, ly + bh // 2], fill=155)
                gd.rectangle([cx + gx * 0.5, ly - bh // 2, x1, ly + bh // 2], fill=155)

    gold = np.asarray(gold_img.filter(ImageFilter.GaussianBlur(radius=0.5)), dtype=np.float32) / 255.0
    d = d * (1.0 - gold[..., None] * 0.72) + np.array([[[202.0, 176.0, 128.0]]]) * (gold[..., None] * 0.72)
    r = np.clip(r * (1.0 - gold * 0.55) + 0.24 * (gold * 0.55), 0.22, 0.74)
    n = blend_groove_into_normal(n, 1.0 - gold, strength=0.35)

    save_rgb(os.path.join(TEX_DIR, "tube_albedo.png"), d)
    save_rgb(os.path.join(TEX_DIR, "tube_normal.png"), n)
    save_gray(os.path.join(TEX_DIR, "tube_roughness.png"), r)


def process_mat(paths):
    print("Processing slate-grey rough_linen mat...")
    W, H = 1024, 1024
    d = load_rgb(paths[0], (W, H))
    n = load_rgb(paths[1], (W, H))
    r = load_gray(paths[2], (W, H))

    # Tint real linen weave into calm slate charcoal-grey with delicate woven texture preserved
    lum = (d[..., 0:1] * 0.299 + d[..., 1:2] * 0.587 + d[..., 2:3] * 0.114) / 255.0
    lum = np.clip((lum - 0.5) * 1.15 + 0.5, 0.12, 0.95)
    d_tinted = np.concatenate([lum * 76.0, lum * 78.0, lum * 80.0], axis=-1)

    # Ultra-fine champagne-gold stitched double border
    border_img = Image.new("L", (W, H), 0)
    bd = ImageDraw.Draw(border_img)
    bd.rectangle([28, 28, W - 28, H - 28], outline=215, width=4)
    bd.rectangle([40, 40, W - 40, H - 40], outline=125, width=2)
    border = np.asarray(border_img.filter(ImageFilter.GaussianBlur(radius=0.4)), dtype=np.float32) / 255.0

    d_out = d_tinted * (1.0 - border[..., None] * 0.86) + np.array([[[194.0, 172.0, 126.0]]]) * (border[..., None] * 0.86)
    r_out = np.clip(r * 0.45 + 0.52 - border * 0.36, 0.38, 0.96)

    save_rgb(os.path.join(TEX_DIR, "mat_albedo.png"), d_out)
    save_rgb(os.path.join(TEX_DIR, "mat_normal.png"), n)
    save_gray(os.path.join(TEX_DIR, "mat_roughness.png"), r_out)


def process_bamboo(paths):
    print("Processing real light-wood bamboo_veneer for fortune sticks...")
    # Ensure vertical grain running along height (H > W) for vertical fortune sticks
    d_im = Image.open(paths[0]).convert("RGB")
    n_im = Image.open(paths[1]).convert("RGB")
    r_im = Image.open(paths[2]).convert("L")

    # Rotate 90 degrees so bamboo veneer fibers run vertically along stick length
    d_arr = np.asarray(d_im.rotate(90, expand=True).resize((1024, 1024), Image.Resampling.LANCZOS), dtype=np.float32)
    n_arr = np.asarray(n_im.rotate(90, expand=True).resize((1024, 1024), Image.Resampling.LANCZOS), dtype=np.float32)
    r_arr = np.asarray(r_im.rotate(90, expand=True).resize((1024, 1024), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0

    # Keep natural warm light bamboo tone (brighten gently for refined pale-wood look)
    d_arr = np.clip(d_arr * 1.06 + np.array([[[6.0, 4.0, 0.0]]]), 0, 255)
    r_arr = np.clip(r_arr * 0.65 + 0.28, 0.34, 0.72)

    save_rgb(os.path.join(TEX_DIR, "bamboo_albedo.png"), d_arr)
    save_rgb(os.path.join(TEX_DIR, "bamboo_normal.png"), n_arr)
    save_gray(os.path.join(TEX_DIR, "bamboo_roughness.png"), r_arr)

    # Also export a crisp JPEG strip for Three.js Canvas stick front textures
    strip = Image.fromarray(d_arr.astype(np.uint8), mode="RGB").resize((512, 1024), Image.Resampling.LANCZOS)
    strip_path = os.path.join(PUB_TEX_DIR, "bamboo_stick_diff.jpg")
    strip.save(strip_path, "JPEG", quality=92)
    print(f"  [ok] Front bamboo photo strip -> {strip_path}")


def main():
    desk_paths = download_pbr_set(["mocha_oak_veneer", "black_oak_veneer", "grey_oak_veneer_01"], "desk_ph")
    tube_paths = download_pbr_set(["american_walnut_veneer", "natural_walnut_veneer", "black_walnut_veneer_01"], "tube_ph")
    mat_paths = download_pbr_set(["rough_linen", "wool_boucle", "poly_wool_herringbone"], "mat_ph")
    bamboo_paths = download_pbr_set(["bamboo_veneer", "ash_veneer", "fine_grained_wood"], "bamboo_ph")
    download_hdri(["brown_photostudio_02", "brown_photostudio_01", "studio_small_03"])

    process_desk(desk_paths)
    process_tube(tube_paths)
    process_mat(mat_paths)
    process_bamboo(bamboo_paths)
    print("All Poly Haven CC0 2K PBR assets and studio HDRI processed successfully!")


if __name__ == "__main__":
    main()
