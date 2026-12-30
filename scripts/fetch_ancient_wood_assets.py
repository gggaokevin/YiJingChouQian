"""
Download genuine warm antique solid wood & lime-plaster wall PBR sets from Poly Haven CC0 API
and generate a serene Chinese ink-wash landscape hanging scroll painting (scroll_painting.png).
Reuses existing cached bamboo_veneer, rough_linen, brass, ceramic, and studio.hdr.
"""

import json
import math
import os
import time
import urllib.request
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(ROOT, "assets", "source", "polyhaven")
TEX_DIR = os.path.join(ROOT, "assets", "source", "textures")
os.makedirs(RAW_DIR, exist_ok=True)
os.makedirs(TEX_DIR, exist_ok=True)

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


def pick_map_url(files_json, map_keys, res_order=("1k", "2k")):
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


def download_pbr_set(candidates, local_prefix, res_order=("2k", "1k")):
    for asset_id in candidates:
        try:
            print(f"Querying Poly Haven: {asset_id}")
            fj = fetch_json(f"https://api.polyhaven.com/files/{asset_id}")
            u_diff, ext_d = pick_map_url(fj, ("Diffuse", "diff", "col"), res_order)
            u_nor, ext_n = pick_map_url(fj, ("nor_gl", "Normal", "nor_dx"), res_order)
            u_rgh, ext_r = pick_map_url(fj, ("Rough", "rough", "rough_ao"), res_order)
            if not (u_diff and u_nor and u_rgh):
                print(f"  [skip] missing maps for {asset_id}")
                continue
            p_diff = download_file(u_diff, os.path.join(RAW_DIR, f"{local_prefix}_diff.{ext_d}"))
            p_nor = download_file(u_nor, os.path.join(RAW_DIR, f"{local_prefix}_nor.{ext_n}"))
            p_rgh = download_file(u_rgh, os.path.join(RAW_DIR, f"{local_prefix}_rgh.{ext_r}"))
            return p_diff, p_nor, p_rgh, asset_id
        except Exception as e:
            print(f"  [err] {asset_id}: {e}")
    raise RuntimeError(f"Could not download {local_prefix}")


def load_rgb(path, size):
    return np.asarray(Image.open(path).convert("RGB").resize(size, Image.Resampling.LANCZOS), dtype=np.float32)


def load_gray(path, size):
    return np.asarray(Image.open(path).convert("L").resize(size, Image.Resampling.LANCZOS), dtype=np.float32) / 255.0


def save_rgb(name, arr):
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB").save(os.path.join(TEX_DIR, name), optimize=True)


def save_gray(name, arr):
    Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), mode="L").save(os.path.join(TEX_DIR, name), optimize=True)


def blend_groove_into_normal(nor_rgb, groove_mask, strength=0.42):
    gx = np.gradient(groove_mask, axis=1) * strength
    gy = np.gradient(groove_mask, axis=0) * strength
    n = (nor_rgb / 255.0) * 2.0 - 1.0
    n[..., 0] -= gx
    n[..., 1] += gy
    inv = 1.0 / np.sqrt(np.sum(n * n, axis=-1, keepdims=True) + 1e-8)
    return ((n * inv) * 0.5 + 0.5) * 255.0


def find_font(size):
    for p in (r"C:\Windows\Fonts\simkai.ttf", r"C:\Windows\Fonts\STKAITI.TTF", r"C:\Windows\Fonts\simfang.ttf", r"C:\Windows\Fonts\simsun.ttc"):
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                continue
    return ImageFont.load_default()


def process_desk(paths):
    print("Processing antique warm solid wood desk...")
    W = H = 1024  # crisp 1K keep GLB nimble & fast loading
    d = load_rgb(paths[0], (W, H))
    n = load_rgb(paths[1], (W, H))
    r = load_gray(paths[2], (W, H))
    # Deep matte antique weathered elm/walnut desk (zero glossy glare)
    d[..., 0] *= 0.86
    d[..., 1] *= 0.64
    d[..., 2] *= 0.44
    r = np.clip(r * 0.48 + 0.56, 0.56, 0.88)
    save_rgb("desk_albedo.png", d)
    save_rgb("desk_normal.png", n)
    save_gray("desk_roughness.png", r)


def process_tube(paths):
    print("Processing antique rosewood fortune-stick cylinder...")
    W, H = 1536, 768
    d_im = Image.open(paths[0]).convert("RGB").rotate(90, expand=True).resize((W, H), Image.Resampling.LANCZOS)
    n_im = Image.open(paths[1]).convert("RGB").rotate(90, expand=True).resize((W, H), Image.Resampling.LANCZOS)
    r_im = Image.open(paths[2]).convert("L").rotate(90, expand=True).resize((W, H), Image.Resampling.LANCZOS)

    d = np.asarray(d_im, dtype=np.float32)
    n = np.asarray(n_im, dtype=np.float32)
    r = np.asarray(r_im, dtype=np.float32) / 255.0

    # Deep weathered low-saturation old sandalwood/walnut patina (matte dry wood, not shiny red lacquer!)
    d[..., 0] *= 0.68
    d[..., 1] *= 0.49
    d[..., 2] *= 0.36
    r = np.clip(r * 0.42 + 0.64, 0.66, 0.92)

    # Subtle antique champagne-gold twin lines & minimal Bagua line inlay
    gold_img = Image.new("L", (W, H), 0)
    gd = ImageDraw.Draw(gold_img)
    for y in (98, 108, 650, 660):
        gd.line([(0, y), (W, y)], fill=180, width=2)

    trigrams = [
        (1, 1, 1), (0, 1, 1), (1, 0, 1), (0, 0, 1),
        (1, 1, 0), (0, 1, 0), (1, 0, 0), (0, 0, 0),
    ]
    step = W / 8.0
    yc, bw, bh, gy = 382, step * 0.22, 5, 14
    for i, pat in enumerate(trigrams):
        cx = (i + 0.5) * step
        gd.ellipse([cx - 34, yc - 34, cx + 34, yc + 34], outline=140, width=2)
        for li, yang in enumerate(pat):
            ly = yc + (li - 1) * gy
            x0, x1 = cx - bw * 0.5, cx + bw * 0.5
            if yang:
                gd.rectangle([x0, ly - bh // 2, x1, ly + bh // 2], fill=160)
            else:
                gx = bw * 0.20
                gd.rectangle([x0, ly - bh // 2, cx - gx * 0.5, ly + bh // 2], fill=160)
                gd.rectangle([cx + gx * 0.5, ly - bh // 2, x1, ly + bh // 2], fill=160)

    gold = np.asarray(gold_img.filter(ImageFilter.GaussianBlur(radius=0.5)), dtype=np.float32) / 255.0
    d = d * (1.0 - gold[..., None] * 0.72) + np.array([[[204.0, 174.0, 118.0]]]) * (gold[..., None] * 0.72)
    r = np.clip(r * (1.0 - gold * 0.55) + 0.24 * (gold * 0.55), 0.22, 0.72)
    n = blend_groove_into_normal(n, 1.0 - gold, strength=0.35)

    save_rgb("tube_albedo.png", d)
    save_rgb("tube_normal.png", n)
    save_gray("tube_roughness.png", r)


def process_wall(paths):
    print("Processing ancient study lime-plaster wall...")
    W = H = 1024
    d = load_rgb(paths[0], (W, H))
    n = load_rgb(paths[1], (W, H))
    r = load_gray(paths[2], (W, H))
    # Warm aged rice-paper plaster tint
    d[..., 0] = np.clip(d[..., 0] * 0.96 + 10, 0, 255)
    d[..., 1] = np.clip(d[..., 1] * 0.91 + 6, 0, 255)
    d[..., 2] = np.clip(d[..., 2] * 0.80, 0, 255)
    r = np.clip(r * 0.45 + 0.55, 0.72, 0.98)
    save_rgb("wall_albedo.png", d)
    save_rgb("wall_normal.png", n)
    save_gray("wall_roughness.png", r)


def generate_scroll_painting():
    print("Generating Chinese ink-wash landscape scroll painting...")
    W, H = 512, 1024
    rng = np.random.default_rng(88)
    # Warm aged Xuan-paper backing with subtle silk-brocade outer border
    paper = np.zeros((H, W, 3), dtype=np.float32)
    noise = rng.normal(0, 4.5, (H, W, 1)).astype(np.float32)
    paper[..., 0] = 228.0
    paper[..., 1] = 214.0
    paper[..., 2] = 186.0
    paper = np.clip(paper + noise, 0, 255)
    img = Image.fromarray(paper.astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img, "RGBA")

    # Outer muted olive-gold brocade mounting border
    draw.rectangle([0, 0, W, H], outline=(146, 128, 96, 255), width=26)
    draw.rectangle([30, 62, W - 30, H - 62], outline=(98, 84, 62, 220), width=3)

    # Layered misty distant ink mountains
    xx = np.arange(W)
    layers = [
        (420, 95, 0.006, 0.4, (132, 134, 128, 120)),
        (540, 118, 0.0085, 1.9, (92, 92, 86, 160)),
        (690, 105, 0.011, 3.3, (56, 54, 48, 200)),
        (835, 65, 0.014, 0.8, (36, 33, 28, 225)),
    ]
    for base_y, amp, freq, phase, col in layers:
        pts = [(0, H - 68)]
        for x in range(34, W - 34, 4):
            y = base_y - abs(math.sin(x * freq + phase)) * amp - math.sin(x * freq * 2.3 + phase) * (amp * 0.22)
            pts.append((x, y))
        pts.append((W - 34, H - 68))
        draw.polygon(pts, fill=col)

        # Soft drifting mist wash at mountain base
        mist = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        md = ImageDraw.Draw(mist)
        md.rectangle([34, int(base_y - 25), W - 34, int(base_y + 42)], fill=(230, 218, 192, 95))
        mist = mist.filter(ImageFilter.GaussianBlur(radius=20))
        img = Image.alpha_composite(img.convert("RGBA"), mist).convert("RGB")
        draw = ImageDraw.Draw(img, "RGBA")

    # Pale warm sun/moon orb
    draw.ellipse([128, 196, 192, 260], fill=(176, 86, 62, 150))

    # Vertical calligraphy inscription 「清風明月」 + tiny cinnabar seal
    font = find_font(42)
    cy = 148
    for ch in "清風明月":
        draw.text((385, cy), ch, font=font, fill=(44, 34, 26, 230), anchor="mm")
        cy += 50
    draw.rectangle([372, cy + 4, 398, cy + 30], fill=(154, 42, 30, 220))

    img.save(os.path.join(TEX_DIR, "scroll_painting.png"), optimize=True)


def main():
    desk_paths = download_pbr_set(["wood_table_worn", "wood_table_001", "dark_wood"], "antique_desk_ph", ("1k", "2k"))
    tube_paths = desk_paths # Use genuine weathered matte wood grain for the cylinder too!
    wall_paths = download_pbr_set(["beige_wall_001", "clay_plaster", "white_plaster_02"], "ancient_wall_ph", ("1k", "2k"))

    process_desk(desk_paths)
    process_tube(tube_paths)
    process_wall(wall_paths)
    generate_scroll_painting()
    print("Antique solid wood, plaster wall, and scroll painting textures ready!")


if __name__ == "__main__":
    main()
