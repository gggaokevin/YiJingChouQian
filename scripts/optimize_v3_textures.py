"""
Visual-priority WebP texture optimizer & unused-texture stripper for YiJingChouQian V3 (Plan C).
Rewrites GLB binary buffers with 4-byte alignment and proper EXT_texture_webp metadata.
Also converts public/textures/bamboo_*.jpg -> .webp.
"""

import io
import json
import struct
from pathlib import Path
from PIL import Image

ROOT = Path(r"E:\Gemini_WorkSpace\YiJingChouQian")
MODELS_DIR = ROOT / "public" / "models"
TEX_DIR = ROOT / "public" / "textures"


def pad4(buf: bytearray):
    rem = len(buf) % 4
    if rem:
        buf.extend(b"\x00" * (4 - rem))


def parse_glb(path: Path):
    data = path.read_bytes()
    magic, version, total_len = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, f"Not a GLB: {path}"
    jlen, jtype = struct.unpack_from("<II", data, 12)
    assert jtype == 0x4E4F534A, "Missing JSON chunk"
    gltf = json.loads(data[20 : 20 + jlen].decode("utf-8"))
    bin_off = 20 + jlen
    blen, btype = struct.unpack_from("<II", data, bin_off)
    assert btype == 0x004E4942, "Missing BIN chunk"
    blob = data[bin_off + 8 : bin_off + 8 + blen]
    return gltf, blob


def write_glb(path: Path, gltf: dict, blob: bytearray):
    json_bytes = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    jpad = (4 - (len(json_bytes) % 4)) % 4
    json_bytes += b" " * jpad

    bpad = (4 - (len(blob) % 4)) % 4
    bin_bytes = bytes(blob) + (b"\x00" * bpad)

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
    out = bytearray()
    out.extend(struct.pack("<III", 0x46546C67, 2, total_len))
    out.extend(struct.pack("<II", len(json_bytes), 0x4E4F534A))
    out.extend(json_bytes)
    out.extend(struct.pack("<II", len(bin_bytes), 0x004E4942))
    out.extend(bin_bytes)
    path.write_bytes(out)


def target_spec(glb_name: str, img_name: str, w: int, h: int):
    n = (img_name or "").lower()

    if glb_name == "bagua_weight.glb":
        if "rough" in n:
            return (256, 256, 74)
        if "normal" in n:
            return (512, 512, 84)
        return (512, 512, 86)

    if glb_name == "jiaobei.glb":
        if "rough" in n:
            return (256, 256, 72)
        return (512, 512, 80)

    if glb_name == "qiantong.glb":
        if "tube_albedo" in n:
            return (1024, 512, 84)
        if "tube_normal" in n:
            return (1024, 512, 82)
        if "tube_rough" in n:
            return (512, 256, 72)
        if "plaque_rough" in n:
            return (256, 256, 72)
        if "plaque_" in n:
            return (512, 512, 84)
        if "timber_rough" in n:
            return (256, 256, 70)
        if "timber_" in n:
            return (512, 512, 78)
        if "brass_" in n:
            return (256, 256, 74)

    if glb_name == "table_env.glb":
        if "censer_albedo" in n or "censer_normal" in n:
            return (1024, 512, 84)
        if "censer_rough" in n:
            return (512, 256, 70)
        if "left_painting" in n:
            return (512, 1024, 84)
        if "desk_rough" in n or "mat_rough" in n:
            return (256, 256, 70)
        if "desk_" in n or "mat_" in n:
            return (512, 512, 80)
        if "book_yijing" in n:
            return (256, 384, 78)
        if "book_" in n or "ash_" in n or "brass_" in n:
            return (256, 256, 74 if "rough" in n else 76)
        if "rough" in n:
            return (256, 256, 70)
        # Background walls, timber, slips, celadon
        return (512, 512, 76)

    # Safe fallback: cap max dim 512
    scale = min(1.0, 512.0 / max(w, h))
    return (max(1, int(w * scale)), max(1, int(h * scale)), 78)


def strip_stick_embedded_textures():
    path = MODELS_DIR / "stick.glb"
    before_kb = path.stat().st_size / 1024
    gltf, blob = parse_glb(path)

    img_bvs = {im["bufferView"] for im in gltf.get("images", []) if "bufferView" in im}
    if not img_bvs:
        print("[SKIP] stick.glb already has no embedded images")
        return

    # Remove image references from materials & textures so GLTFLoader never tries to read stripped images
    for mat in gltf.get("materials", []):
        pbr = mat.get("pbrMetallicRoughness", {})
        pbr.pop("baseColorTexture", None)
        pbr.pop("metallicRoughnessTexture", None)
        mat.pop("normalTexture", None)
        mat.pop("occlusionTexture", None)
        mat.pop("emissiveTexture", None)
    gltf.pop("images", None)
    gltf.pop("textures", None)
    gltf.pop("samplers", None)

    # Rebuild BIN buffer without image bufferViews
    new_blob = bytearray()
    bv_remap = {}
    new_bvs = []
    for idx, bv in enumerate(gltf.get("bufferViews", [])):
        if idx in img_bvs:
            continue
        start = bv.get("byteOffset", 0)
        length = bv["byteLength"]
        pad4(new_blob)
        new_off = len(new_blob)
        new_blob.extend(blob[start : start + length])
        nbv = dict(bv)
        nbv["byteOffset"] = new_off
        bv_remap[idx] = len(new_bvs)
        new_bvs.append(nbv)

    gltf["bufferViews"] = new_bvs
    gltf["buffers"][0]["byteLength"] = len(new_blob)
    for acc in gltf.get("accessors", []):
        if "bufferView" in acc:
            acc["bufferView"] = bv_remap[acc["bufferView"]]
        if "sparse" in acc:
            sp = acc["sparse"]
            sp["indices"]["bufferView"] = bv_remap[sp["indices"]["bufferView"]]
            sp["values"]["bufferView"] = bv_remap[sp["values"]["bufferView"]]

    write_glb(path, gltf, new_blob)
    after_kb = path.stat().st_size / 1024
    print(f"[STRIP] stick.glb: {before_kb:.1f}KB -> {after_kb:.1f}KB (removed {len(img_bvs)} unused embedded textures)")


def optimize_glb_images(glb_name: str):
    path = MODELS_DIR / glb_name
    before_kb = path.stat().st_size / 1024
    gltf, blob = parse_glb(path)

    imgs = gltf.get("images", [])
    if not imgs:
        print(f"[SKIP] {glb_name}: no embedded images")
        return

    bvs = gltf.get("bufferViews", [])
    img_bv_map = {}
    for im_idx, im in enumerate(imgs):
        if "bufferView" in im:
            img_bv_map[im["bufferView"]] = (im_idx, im)

    # First pass: encode every image bufferView to WebP
    encoded_bv_bytes = {}
    total_old_img = 0
    total_new_img = 0
    for bv_idx, (im_idx, im) in img_bv_map.items():
        bv = bvs[bv_idx]
        raw = blob[bv.get("byteOffset", 0) : bv.get("byteOffset", 0) + bv["byteLength"]]
        total_old_img += len(raw)

        pil_img = Image.open(io.BytesIO(raw))
        if pil_img.mode not in ("RGB", "RGBA"):
            pil_img = pil_img.convert("RGB")
        tw, th, q = target_spec(glb_name, im.get("name", ""), pil_img.width, pil_img.height)
        if pil_img.width != tw or pil_img.height != th:
            pil_img = pil_img.resize((tw, th), Image.Resampling.LANCZOS)

        buf = io.BytesIO()
        pil_img.save(buf, format="WEBP", quality=q, method=6)
        wbytes = buf.getvalue()
        encoded_bv_bytes[bv_idx] = wbytes
        total_new_img += len(wbytes)
        im["mimeType"] = "image/webp"

    # Second pass: rebuild binary buffer cleanly with 4-byte alignment
    new_blob = bytearray()
    for idx, bv in enumerate(bvs):
        pad4(new_blob)
        new_off = len(new_blob)
        if idx in encoded_bv_bytes:
            payload = encoded_bv_bytes[idx]
        else:
            start = bv.get("byteOffset", 0)
            payload = blob[start : start + bv["byteLength"]]
        new_blob.extend(payload)
        bv["byteOffset"] = new_off
        bv["byteLength"] = len(payload)

    gltf["buffers"][0]["byteLength"] = len(new_blob)

    # Mark EXT_texture_webp on textures so Three.js r170 GLTFLoader decodes WebP cleanly
    ext_used = gltf.setdefault("extensionsUsed", [])
    if "EXT_texture_webp" not in ext_used:
        ext_used.append("EXT_texture_webp")
    for tex in gltf.get("textures", []):
        src = tex.get("source")
        if src is not None:
            tex_ext = tex.setdefault("extensions", {})
            tex_ext["EXT_texture_webp"] = {"source": src}

    write_glb(path, gltf, new_blob)
    after_kb = path.stat().st_size / 1024
    print(
        f"[WEBP] {glb_name:18s}: total {before_kb:7.1f}KB -> {after_kb:6.1f}KB | "
        f"imgs {total_old_img/1024:7.1f}KB -> {total_new_img/1024:6.1f}KB"
    )


def convert_external_bamboo_textures():
    print("\n=== Converting public/textures/bamboo_*.jpg -> .webp ===")
    for jpg_name, q in (
        ("bamboo_stick_diff.jpg", 84),
        ("bamboo_stick_normal.jpg", 82),
        ("bamboo_stick_rough.jpg", 76),
        ("bamboo_redtail_diff.jpg", 82),
    ):
        src = TEX_DIR / jpg_name
        if not src.is_file():
            continue
        dst = TEX_DIR / jpg_name.replace(".jpg", ".webp")
        im = Image.open(src).convert("RGB")
        im.save(dst, format="WEBP", quality=q, method=6)
        print(f"  {jpg_name:26s} {src.stat().st_size/1024:6.1f}KB -> {dst.name:26s} {dst.stat().st_size/1024:6.1f}KB")


def main():
    strip_stick_embedded_textures()
    for name in ("bagua_weight.glb", "jiaobei.glb", "qiantong.glb", "table_env.glb"):
        optimize_glb_images(name)
    convert_external_bamboo_textures()


if __name__ == "__main__":
    main()
