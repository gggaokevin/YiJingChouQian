"""
Smart Blender decimation + Draco compression for YiJingChouQian V3 (Plan C).
Preserves:
  - Flat display/painting planes (WindowSkyPlane, Censer_LEDScreen, Paperweight_DateScreen, LeftPainting)
  - Small meshes (< 120 faces)
  - All object names, material names, and UV seams
"""

import os
import sys
from pathlib import Path
import bpy

ROOT = Path(r"E:\Gemini_WorkSpace\YiJingChouQian")
MODELS_DIR = ROOT / "public" / "models"

PROTECTED_KEYWORDS = (
    "WindowSkyPlane",
    "Censer_LEDScreen",
    "Paperweight_DateScreen",
    "LeftPainting",
    "Painting",
    "Screen",
    "Plane",
)

HERO_KEYWORDS = (
    "Censer",
    "Tube",
    "Plaque",
    "Rim",
    "Ring",
    "Paperweight",
    "Vase",
    "Jiaobei",
)

TARGETS = [
    ("table_env.glb", 0.65, 0.45),
    ("qiantong.glb",  0.65, 0.50),
    ("jiaobei.glb",   0.65, 0.65),
]


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def decimate_object(obj, ratio):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new(name="V3Decimate", type="DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)


def process_glb(filename, hero_ratio, bg_ratio):
    path = MODELS_DIR / filename
    if not path.is_file():
        print(f"[SKIP] Missing {path}")
        return

    before_kb = path.stat().st_size / 1024
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=str(path))

    total_before = 0
    total_after = 0
    for obj in list(bpy.data.objects):
        if obj.type != "MESH" or not obj.data:
            continue
        faces = len(obj.data.polygons)
        total_before += faces
        name = obj.name

        if faces < 120 or any(k.lower() in name.lower() for k in PROTECTED_KEYWORDS):
            total_after += faces
            print(f"  [KEEP] {name:32s} faces={faces}")
            continue

        is_hero = any(k.lower() in name.lower() for k in HERO_KEYWORDS)
        ratio = hero_ratio if is_hero else bg_ratio
        decimate_object(obj, ratio)
        new_faces = len(obj.data.polygons)
        total_after += new_faces
        print(f"  [DEC ] {name:32s} {faces:5d} -> {new_faces:5d} (ratio={ratio})")

    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
        export_draco_color_quantization=10,
        export_draco_generic_quantization=12,
    )

    after_kb = path.stat().st_size / 1024
    print(f"[DONE] {filename}: faces {total_before} -> {total_after} | size {before_kb:.1f}KB -> {after_kb:.1f}KB")


def main():
    for fname, hr, br in TARGETS:
        print(f"\n=== Processing {fname} ===")
        process_glb(fname, hr, br)


if __name__ == "__main__":
    main()
