"""
Standalone Blender 5.3.1 builder for the Octagonal Antique Bronze Bagua-Taiji Paperweight (八卦太极镇纸).
Loads 1024x1024 bagua_dial_{albedo,rough,normal}.png from assets/source/textures/ and packs them
directly into E:/Gemini_WorkSpace/YiJingChouQian/public/models/bagua_weight.glb.
"""

import math
import os
import bpy
import bmesh
from mathutils import Matrix

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEX_DIR = os.path.join(ROOT, "assets", "source", "textures")
OUT_GLB = os.path.join(ROOT, "public", "models", "bagua_weight.glb")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_bronze_body_mat():
    mat = bpy.data.materials.new("Mat_BaguaBronze")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.082, 0.046, 0.028, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.88
    bsdf.inputs["Roughness"].default_value = 0.34
    bsdf.inputs["Coat Weight"].default_value = 0.16
    bsdf.inputs["Coat Roughness"].default_value = 0.28
    return mat


def make_dial_mat():
    mat = bpy.data.materials.new("Mat_BaguaDial")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = 0.90
    bsdf.inputs["Coat Weight"].default_value = 0.20
    bsdf.inputs["Coat Roughness"].default_value = 0.24

    t_col = nt.nodes.new("ShaderNodeTexImage")
    t_col.image = bpy.data.images.load(os.path.join(TEX_DIR, "bagua_dial_albedo.png"))
    t_col.image.pack()
    nt.links.new(t_col.outputs["Color"], bsdf.inputs["Base Color"])

    t_rgh = nt.nodes.new("ShaderNodeTexImage")
    t_rgh.image = bpy.data.images.load(os.path.join(TEX_DIR, "bagua_dial_rough.png"))
    t_rgh.image.colorspace_settings.name = "Non-Color"
    t_rgh.image.pack()
    nt.links.new(t_rgh.outputs["Color"], bsdf.inputs["Roughness"])

    t_nor = nt.nodes.new("ShaderNodeTexImage")
    t_nor.image = bpy.data.images.load(os.path.join(TEX_DIR, "bagua_dial_normal.png"))
    t_nor.image.colorspace_settings.name = "Non-Color"
    t_nor.image.pack()
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 1.65
    nt.links.new(t_nor.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def build_bagua_weight():
    clear_scene()
    mat_body = make_bronze_body_mat()
    mat_dial = make_dial_mat()

    # 1. Stepped chamfered octagonal bronze body (flat base at z = 0, height = 0.0068m, radius = 0.0205m)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=8,
        radius1=0.0205,
        radius2=0.0196,
        depth=0.0068,
        matrix=Matrix.Translation((0.0, 0.0, 0.0034)) @ Matrix.Rotation(math.radians(22.5), 4, "Z"),
    )
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.0010, segments=2, affect="EDGES", clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    body_mesh = bpy.data.meshes.new("BaguaWeight_Body_Mesh")
    bm.to_mesh(body_mesh)
    bm.free()
    body = bpy.data.objects.new("BaguaWeight_Body", body_mesh)
    bpy.context.collection.objects.link(body)
    body.data.materials.append(mat_body)
    for p in body.data.polygons:
        p.use_smooth = False

    # 2. Raised circular antique-gold & bronze Taiji-Bagua top medallion (64 segs, planar top UV [0..1])
    dbm = bmesh.new()
    segs = 64
    rad = 0.0172
    z_top = 0.00725
    verts_top = []
    verts_bot = []
    for i in range(segs):
        ang = (2.0 * math.pi * i) / segs
        x = math.cos(ang) * rad
        y = math.sin(ang) * rad
        verts_top.append(dbm.verts.new((x, y, z_top)))
        verts_bot.append(dbm.verts.new((x * 1.03, y * 1.03, 0.0062)))

    uv_l = dbm.loops.layers.uv.new("UVMap")
    f_top = dbm.faces.new(verts_top)
    for lp in f_top.loops:
        co = lp.vert.co
        u = 0.5 + co.x / (rad * 2.0)
        v = 0.5 + co.y / (rad * 2.0)
        lp[uv_l].uv = (u, v)

    for i in range(segs):
        inext = (i + 1) % segs
        sf = dbm.faces.new((verts_bot[i], verts_bot[inext], verts_top[inext], verts_top[i]))
        for lp in sf.loops:
            lp[uv_l].uv = (0.04, 0.5)

    bmesh.ops.recalc_face_normals(dbm, faces=dbm.faces)
    dial_mesh = bpy.data.meshes.new("BaguaWeight_Dial_Mesh")
    dbm.to_mesh(dial_mesh)
    dbm.free()
    dial = bpy.data.objects.new("BaguaWeight_Dial", dial_mesh)
    bpy.context.collection.objects.link(dial)
    dial.data.materials.append(mat_dial)
    for p in dial.data.polygons:
        p.use_smooth = True

    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    dial.select_set(True)
    bpy.context.view_layer.objects.active = body

    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_materials="EXPORT",
    )
    print(f"Exported Bagua Paperweight GLB: {OUT_GLB} ({os.path.getsize(OUT_GLB) / 1024:.1f} KB)")


if __name__ == "__main__":
    build_bagua_weight()
