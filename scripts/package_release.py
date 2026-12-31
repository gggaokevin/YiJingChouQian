"""Package a clean, slim, Wallpaper Engine-ready release from dist/."""

from __future__ import annotations

import json
import re
import shutil
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT / "dist"
RELEASES_DIR = ROOT / "releases"

ACTIVE_AUDIO_IDS = {"01", "07", "10", "12", "17", "19"}
REQUIRED_MODELS = ("qiantong.glb", "stick.glb", "table_env.glb", "jiaobei.glb", "bagua_weight.glb")


def strip_dev_audio_picker_link(html: str) -> str:
    """Remove the dev-only audio picker button link from the release index.html."""
    pattern = re.compile(
        r'\s*<a\s+id="btn-audio-picker"[^>]*>.*?</a>',
        re.DOTALL | re.IGNORECASE,
    )
    cleaned, count = pattern.subn("", html)
    assert count == 1, f"Expected to remove 1 btn-audio-picker link, removed {count}"
    assert "btn-audio-picker" not in cleaned, "btn-audio-picker still present in HTML"
    assert "audio-picker.html" not in cleaned, "audio-picker.html still referenced in HTML"
    return cleaned


def assert_no_external_assets(html: str) -> None:
    """Ensure release index.html has no external http:// or https:// script/link/asset references."""
    external = re.findall(
        r'(?:src|href)\s*=\s*["\']https?://[^"\']+["\']',
        html,
        flags=re.IGNORECASE,
    )
    assert not external, f"Found external asset links in index.html: {external}"


def copy_tree(src: Path, dst: Path) -> None:
    assert src.is_dir(), f"Missing directory: {src}"
    shutil.copytree(src, dst)


def package_release(version: str = "V1_release") -> tuple[Path, Path]:
    assert DIST_DIR.is_dir(), f"dist directory not found: {DIST_DIR}. Run npm run build first."

    out_dir = RELEASES_DIR / version
    zip_path = RELEASES_DIR / f"YiJingChouQian_{version}.zip"

    if out_dir.exists():
        shutil.rmtree(out_dir)
    if zip_path.exists():
        zip_path.unlink()

    out_dir.mkdir(parents=True, exist_ok=True)

    # 1. Process index.html
    html_src = DIST_DIR / "index.html"
    assert html_src.is_file(), f"Missing {html_src}"
    html_text = strip_dev_audio_picker_link(html_src.read_text(encoding="utf-8"))
    assert_no_external_assets(html_text)
    (out_dir / "index.html").write_text(html_text, encoding="utf-8")

    # 2. Copy root metadata & preview
    for fname in ("project.json", "preview.jpg"):
        src = DIST_DIR / fname
        assert src.is_file(), f"Missing {src}"
        shutil.copy2(src, out_dir / fname)

    # 3. Copy runtime asset directories (V3: include offline draco/, skip unused studio.hdr & duplicate .jpg textures)
    for dname in ("assets", "models", "draco"):
        if (DIST_DIR / dname).is_dir():
            copy_tree(DIST_DIR / dname, out_dir / dname)
    tex_src = DIST_DIR / "textures"
    tex_dst = out_dir / "textures"
    tex_dst.mkdir(parents=True, exist_ok=True)
    for tex_file in tex_src.iterdir():
        if tex_file.is_file() and tex_file.suffix.lower() == ".webp":
            shutil.copy2(tex_file, tex_dst / tex_file.name)

    # 4. Copy ONLY the 6 locked active audio tracks + filtered manifest.json
    src_audio_dir = DIST_DIR / "audio" / "audition"
    dst_audio_dir = out_dir / "audio" / "audition"
    dst_audio_dir.mkdir(parents=True, exist_ok=True)

    manifest_src = src_audio_dir / "manifest.json"
    assert manifest_src.is_file(), f"Missing {manifest_src}"
    all_tracks = json.loads(manifest_src.read_text(encoding="utf-8"))
    selected_tracks = [item for item in all_tracks if item.get("id") in ACTIVE_AUDIO_IDS]
    found_ids = {item["id"] for item in selected_tracks}
    missing_ids = ACTIVE_AUDIO_IDS - found_ids
    assert not missing_ids, f"Missing active audio IDs in manifest: {sorted(missing_ids)}"

    (dst_audio_dir / "manifest.json").write_text(
        json.dumps(selected_tracks, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    for item in selected_tracks:
        mp3_src = src_audio_dir / item["file"]
        assert mp3_src.is_file(), f"Missing audio file: {mp3_src}"
        shutil.copy2(mp3_src, dst_audio_dir / item["file"])

    # 5. Integrity assertions
    proj = json.loads((out_dir / "project.json").read_text(encoding="utf-8"))
    assert proj.get("type") == "web", f"Unexpected project.json type: {proj.get('type')}"
    assert (out_dir / proj["file"]).is_file(), f"project.json file missing: {proj['file']}"
    assert (out_dir / proj["preview"]).is_file(), f"project.json preview missing: {proj['preview']}"
    assert (out_dir / "textures" / "bamboo_stick_diff.webp").is_file(), "Missing textures/bamboo_stick_diff.webp"
    assert (out_dir / "draco" / "draco_decoder.wasm").is_file(), "Missing draco/draco_decoder.wasm"
    for model in REQUIRED_MODELS:
        assert (out_dir / "models" / model).is_file(), f"Missing models/{model}"
    assert not (out_dir / "audio-picker.html").exists(), "audio-picker.html should not be packaged"

    # 6. Create ZIP archive with <version>/ as top-level folder
    files = sorted(p for p in out_dir.rglob("*") if p.is_file())
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for file_path in files:
            arcname = f"{version}/{file_path.relative_to(out_dir).as_posix()}"
            zf.write(file_path, arcname=arcname)

    with zipfile.ZipFile(zip_path, "r") as zf:
        bad_member = zf.testzip()
        assert bad_member is None, f"ZIP integrity check failed at: {bad_member}"

    # 7. Print summary table
    total_bytes = sum(p.stat().st_size for p in files)
    zip_bytes = zip_path.stat().st_size
    print(f"Packaged release: {version}")
    print(f"Folder: {out_dir}")
    print(f"Zip:    {zip_path}")
    print("-" * 72)
    for p in files:
        rel = p.relative_to(out_dir).as_posix()
        kb = p.stat().st_size / 1024
        print(f"  {rel:<52} {kb:>10.1f} KB")
    print("-" * 72)
    print(f"Total files:    {len(files)}")
    print(f"Unpacked size:  {total_bytes / (1024 * 1024):.2f} MB")
    print(f"ZIP size:       {zip_bytes / (1024 * 1024):.2f} MB")
    print("All integrity checks PASSED.")
    return out_dir, zip_path


if __name__ == "__main__":
    ver = sys.argv[1] if len(sys.argv) > 1 else "V1_release"
    package_release(ver)
