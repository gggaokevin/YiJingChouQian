"""
Blender 5.3.1 asset builder for QianTongWallpaper (v6: High-Poly Traditional Craft Upgrade).
Features:
  - Solid-wood carved rosewood cylinder (128x64 lathe, collar grooves, 须弥座 stepped base,
    ridged brass hoops w/ 16 studs each, double-beaded curved brass plaque).
  - Xuande patterned antique bronze tripod censer (96x44 cauldron w/ key-fret, cloud-scroll &
    lotus-petal PBR relief, cabriole S-curve legs, ribbed bridge ears, rippled ash mound, LED bezel).
  - High-poly Ancient Chinese Study Cottage interior:
      * Paneled solid-timber wainscoting, chamfered pillars w/ plinths & 雀替 brackets
      * Open mitered 套方锦 lattice window w/ corner fretwork & live exterior sky plane
      * Mounted hanging landscape scroll (天杆/地轴, jade knobs, V-shaped crimson hanging cord)
      * Ming-Qing bookcase (beveled posts, 角牙 brackets, plank back, lower cabinet w/ brass pulls)
      * Upright thread-bound 《周易·易经》 on sculpted rosewood easel stand
      * Multi-part stitched 《四书五经》 classics + indigo brocade 函套 w/ ivory clasps
      * Song Longquan crackle-glaze celadon 贯耳 vase + 3D gnarled winter plum twig & blossoms
      * 18 individual beveled 3D bamboo slips woven w/ sinusoidal cords + fluted slip rolls + scroll jar
      * Palace lantern w/ curved pagoda eaves, glowing core & crimson silk tassel
      * Beveled rosewood paperweight w/ brass end-caps & brocade-edged linen mat
"""

import math
import os
import random
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEX_DIR = os.path.join(ROOT_DIR, "assets", "source", "textures")
HDRI_PATH = os.path.join(ROOT_DIR, "assets", "source", "polyhaven", "studio.hdr")
SOURCE_BLEND = os.path.join(ROOT_DIR, "assets", "source", "qiantong_scene.blend")
MODELS_DIR = os.path.join(ROOT_DIR, "public", "models")
PREVIEW_PATH = os.path.join(ROOT_DIR, "public", "preview.jpg")

os.makedirs(os.path.dirname(SOURCE_BLEND), exist_ok=True)
os.makedirs(MODELS_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def configure_cycles(samples=40):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 92
    try:
        scene.view_settings.view_transform = "AgX"
    except Exception:
        scene.view_settings.view_transform = "Filmic"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.08


def set_smooth(obj):
    if obj.type == "MESH":
        for p in obj.data.polygons:
            p.use_smooth = True


def make_collection(name):
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def link_only(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def apply_box_uv(bm, uv_scale=1.5):
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for lp in f.loops:
            co = lp.vert.co
            if az >= ax and az >= ay:
                lp[uv_layer].uv = (co.x * uv_scale, co.y * uv_scale)
            elif ax >= ay:
                lp[uv_layer].uv = (co.y * uv_scale, co.z * uv_scale)
            else:
                lp[uv_layer].uv = (co.x * uv_scale, co.z * uv_scale)


def make_pbr_mat(name, prefix, metallic=0.0, normal_strength=1.0, coat_weight=0.0, coat_rough=0.35, has_rough=True, has_normal=True):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    t_col = nt.nodes.new("ShaderNodeTexImage")
    t_col.image = bpy.data.images.load(os.path.join(TEX_DIR, f"{prefix}_albedo.png"), check_existing=True)
    nt.links.new(t_col.outputs["Color"], bsdf.inputs["Base Color"])

    if has_rough:
        r_path = os.path.join(TEX_DIR, f"{prefix}_roughness.png")
        if os.path.exists(r_path):
            t_r = nt.nodes.new("ShaderNodeTexImage")
            t_r.image = bpy.data.images.load(r_path, check_existing=True)
            t_r.image.colorspace_settings.name = "Non-Color"
            nt.links.new(t_r.outputs["Color"], bsdf.inputs["Roughness"])

    if has_normal:
        n_path = os.path.join(TEX_DIR, f"{prefix}_normal.png")
        if os.path.exists(n_path):
            t_n = nt.nodes.new("ShaderNodeTexImage")
            t_n.image = bpy.data.images.load(n_path, check_existing=True)
            t_n.image.colorspace_settings.name = "Non-Color"
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = normal_strength
            nt.links.new(t_n.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Coat Weight"].default_value = coat_weight
    bsdf.inputs["Coat Roughness"].default_value = coat_rough
    return mat


def make_image_mat(name, image_path, roughness=0.80, normal_path=None, normal_strength=1.0, coat_weight=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(image_path, check_existing=True)
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Coat Weight"].default_value = coat_weight
    if normal_path and os.path.exists(normal_path):
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = bpy.data.images.load(normal_path, check_existing=True)
        tn.image.colorspace_settings.name = "Non-Color"
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(tn.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def create_simple_mat(name, color, roughness=0.65, metallic=0.0, coat=0.0, emission_color=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Coat Weight"].default_value = coat
    if emission_color is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission_color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def add_beveled_box(col, name, center, size, mat, bevel_w=0.0028, segs=2, uv_scale=2.2, rot=(0.0, 0.0, 0.0)):
    bm = bmesh.new()
    sx, sy, sz = size
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((sx, sy, sz, 1.0)))
    max_bw = min(sx, sy, sz) * 0.24
    bw = min(bevel_w, max_bw)
    if bw > 1e-5 and segs > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bw, segments=segs, affect="EDGES", clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # Orient UVs along longest dimension so wood grain flows naturally along beams/posts/shelves
    uv_layer = bm.loops.layers.uv.verify()
    horiz = max(sx, sy) >= sz
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for lp in f.loops:
            co = lp.vert.co
            if az >= ax and az >= ay:
                u, v = (co.x * uv_scale, co.y * uv_scale) if sx >= sy else (co.y * uv_scale, co.x * uv_scale)
            elif ax >= ay:
                u, v = (co.y * uv_scale, co.z * uv_scale) if not horiz else (co.z * uv_scale, co.y * uv_scale)
            else:
                u, v = (co.x * uv_scale, co.z * uv_scale) if not horiz else (co.z * uv_scale, co.x * uv_scale)
            lp[uv_layer].uv = (u, v)
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = center
    obj.rotation_euler = rot
    link_only(obj, col)
    # CRITICAL: Keep the 6 large flat panel faces FLAT-shaded so beveled wood panels never look pillowy/plastic!
    polys = list(mesh.polygons)
    if len(polys) > 6:
        top6 = {p.index for p in sorted(polys, key=lambda p: p.area, reverse=True)[:6]}
        for p in polys:
            p.use_smooth = p.index not in top6
    else:
        for p in polys:
            p.use_smooth = False
    obj.data.materials.append(mat)
    return obj


def add_lathe_mesh(col, name, center, profile_rz, segs, mat, cap_bot=True, cap_top=False, u_offset=0.5, v_flip=False):
    """Build a smooth UV-mapped lathe mesh. u=0.5 faces -Y when u_offset=0.5."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    rings = []
    n_prof = len(profile_rz)
    for r, z in profile_rz:
        ring = []
        for j in range(segs + 1):
            # theta = -pi/2 (-Y front) corresponds to u = 0.5
            th = -math.pi * 0.5 + (2.0 * math.pi * (j / segs - u_offset))
            ring.append(bm.verts.new((r * math.cos(th), r * math.sin(th), z)))
        rings.append(ring)

    z_min = min(p[1] for p in profile_rz)
    z_max = max(p[1] for p in profile_rz)
    z_span = max(1e-5, z_max - z_min)

    for i in range(n_prof - 1):
        v0 = (profile_rz[i][1] - z_min) / z_span
        v1 = (profile_rz[i + 1][1] - z_min) / z_span
        if v_flip:
            v0, v1 = 1.0 - v0, 1.0 - v1
        for j in range(segs):
            u0 = j / segs
            u1 = (j + 1) / segs
            f = bm.faces.new((rings[i][j], rings[i][j + 1], rings[i + 1][j + 1], rings[i + 1][j]))
            for lp, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                lp[uv_layer].uv = uv

    if cap_bot and profile_rz[0][0] > 1e-4:
        c = bm.verts.new((0.0, 0.0, profile_rz[0][1]))
        for j in range(segs):
            f = bm.faces.new((rings[0][j + 1], rings[0][j], c))
            for lp in f.loops:
                lp[uv_layer].uv = (0.5, 0.05)

    if cap_top and profile_rz[-1][0] > 1e-4:
        c = bm.verts.new((0.0, 0.0, profile_rz[-1][1]))
        for j in range(segs):
            f = bm.faces.new((rings[-1][j], rings[-1][j + 1], c))
            for lp in f.loops:
                lp[uv_layer].uv = (0.5, 0.95)

    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = center
    link_only(obj, col)
    set_smooth(obj)
    obj.data.materials.append(mat)
    return obj


def add_swept_tube(col, name, points_and_radii, cross_segs, mat, cap_ends=True, flat_scale=1.0, uv_scale=6.0):
    """Loft a smooth circular/elliptical tube along a 3D polyline [(Vector, radius), ...]."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    rings = []
    n_pts = len(points_and_radii)
    dist_acc = 0.0
    dists = [0.0]
    for i in range(1, n_pts):
        dist_acc += (points_and_radii[i][0] - points_and_radii[i - 1][0]).length
        dists.append(dist_acc)

    prev_up = Vector((0.0, 0.0, 1.0))
    for i, (pt, rad) in enumerate(points_and_radii):
        if i == 0:
            tan = (points_and_radii[1][0] - pt).normalized()
        elif i == n_pts - 1:
            tan = (pt - points_and_radii[i - 1][0]).normalized()
        else:
            tan = (points_and_radii[i + 1][0] - points_and_radii[i - 1][0]).normalized()
        if abs(tan.dot(prev_up)) > 0.94:
            prev_up = Vector((0.0, 1.0, 0.0))
        side = tan.cross(prev_up).normalized()
        up = side.cross(tan).normalized()
        prev_up = up

        ring = []
        for s in range(cross_segs):
            ang = (2.0 * math.pi * s) / cross_segs
            off = side * (math.cos(ang) * rad) + up * (math.sin(ang) * rad * flat_scale)
            ring.append(bm.verts.new(pt + off))
        rings.append(ring)

    for i in range(n_pts - 1):
        v0 = dists[i] * uv_scale
        v1 = dists[i + 1] * uv_scale
        for s in range(cross_segs):
            sn = (s + 1) % cross_segs
            u0 = s / cross_segs
            u1 = (s + 1) / cross_segs
            f = bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
            for lp, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                lp[uv_layer].uv = uv

    if cap_ends:
        c0 = bm.verts.new(points_and_radii[0][0])
        c1 = bm.verts.new(points_and_radii[-1][0])
        for s in range(cross_segs):
            sn = (s + 1) % cross_segs
            bm.faces.new((rings[0][sn], rings[0][s], c0))
            bm.faces.new((rings[-1][s], rings[-1][sn], c1))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    link_only(obj, col)
    set_smooth(obj)
    obj.data.materials.append(mat)
    return obj


def add_facing_quad(col, name, center, width, height, mat, tilt_x_rad=0.0, rot_z_rad=0.0):
    """Create a UV-mapped quad facing -Y (camera) with bottom-left (0,0) -> top-left (0,1)."""
    bm = bmesh.new()
    hw, hh = width * 0.5, height * 0.5
    verts = [
        bm.verts.new((-hw, 0.0, -hh)),
        bm.verts.new((hw, 0.0, -hh)),
        bm.verts.new((hw, 0.0, hh)),
        bm.verts.new((-hw, 0.0, hh)),
    ]
    uv_layer = bm.loops.layers.uv.new("UVMap")
    face = bm.faces.new(verts)
    for lp, uv in zip(face.loops, [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]):
        lp[uv_layer].uv = uv
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = center
    obj.rotation_euler = (tilt_x_rad, 0.0, rot_z_rad)
    link_only(obj, col)
    obj.data.materials.append(mat)
    return obj


def add_thread_bound_book(col, name, pos, rot, size, cover_mat, page_mat, thread_mat, front_cover_mat=None):
    """Multi-part stitched Chinese classic with overhanging beveled covers, recessed pages & 4 silk stitch loops."""
    w, d, h = size
    parent = bpy.data.objects.new(name, None)
    parent.location = pos
    parent.rotation_euler = rot
    link_only(parent, col)

    # Inner recessed page block
    pages = add_beveled_box(col, f"{name}_Pages", (0, 0, 0), (w * 0.94, d * 0.88, h * 0.95), page_mat, bevel_w=0.0012, segs=1, uv_scale=8.0)
    pages.parent = parent

    # Front & back brocade cover boards (slightly wider & taller overhang)
    board_t = max(0.0022, d * 0.14)
    fb_mat = front_cover_mat if front_cover_mat else cover_mat
    front = add_beveled_box(col, f"{name}_Front", (0, -d * 0.44, 0), (w, board_t, h), cover_mat, bevel_w=0.001, segs=1, uv_scale=4.5)
    front.parent = parent
    back = add_beveled_box(col, f"{name}_Back", (0, d * 0.44, 0), (w, board_t, h), cover_mat, bevel_w=0.001, segs=1, uv_scale=4.5)
    back.parent = parent

    if front_cover_mat is not None:
        cov_q = add_facing_quad(col, f"{name}_CoverArt", (0, -d * 0.44 - board_t * 0.5 - 0.0005, 0), w * 0.98, h * 0.98, fb_mat)
        cov_q.parent = parent

    # Rounded binding spine edge (+X side) + 4 white silk thread stitch bars
    spine = add_beveled_box(col, f"{name}_Spine", (w * 0.48, 0, 0), (board_t * 1.4, d * 0.98, h), cover_mat, bevel_w=0.0012, segs=1, uv_scale=4.5)
    spine.parent = parent
    for si, frac in enumerate((-0.34, -0.11, 0.11, 0.34)):
        st = add_beveled_box(col, f"{name}_Stitch_{si}", (w * 0.455, -d * 0.02, h * frac), (w * 0.11, d * 0.96, 0.0024), thread_mat, bevel_w=0.0006, segs=1)
        st.parent = parent

    return parent


def build_qiantong(col):
    """High-poly solid-wood carved rosewood cylinder (128x64 rings + 须弥座 stepped base + ridged brass hoops)."""
    bm = bmesh.new()
    segs = 128
    rings = 64
    height = 0.242
    inner_floor_z = 0.017
    outer_base = 0.056
    inner_r = 0.046

    def outer_radius(z):
        t = z / height
        waist = -0.0020 * math.sin(t * math.pi)
        flare = 0.0016 * (t ** 2.6)
        foot_taper = -0.0018 * ((1.0 - t) ** 4.0)
        # Subtle lathe-turned collar grooves (弦纹凹槽) near top and bottom
        groove = 0.0
        for gz in (0.032, 0.037, 0.205, 0.210):
            dist = abs(z - gz)
            if dist < 0.0022:
                groove -= 0.00095 * math.cos((dist / 0.0022) * math.pi * 0.5)
        return outer_base + waist + flare + foot_taper + groove

    uv_layer = bm.loops.layers.uv.new("UVMap")
    outer_rings = []
    for i in range(rings + 1):
        z = inner_floor_z * 0.6 + (height - inner_floor_z * 0.6) * (i / rings)
        r = outer_radius(z)
        rv = []
        for j in range(segs + 1):
            # j=segs/2 (u=0.5) faces -Y (front camera)
            th = -math.pi * 0.5 + (2.0 * math.pi * (j / segs - 0.5))
            rv.append(bm.verts.new((r * math.cos(th), r * math.sin(th), z)))
        outer_rings.append(rv)

    for i in range(rings):
        v0 = i / rings
        v1 = (i + 1) / rings
        for j in range(segs):
            u0 = j / segs
            u1 = (j + 1) / segs
            f = bm.faces.new((outer_rings[i][j], outer_rings[i][j + 1], outer_rings[i + 1][j + 1], outer_rings[i + 1][j]))
            f.material_index = 0
            for lp, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                lp[uv_layer].uv = uv

    # Thick 8-step rounded lip rim
    lip_steps = 8
    lip_rings = []
    for s in range(lip_steps + 1):
        ang = (s / lip_steps) * math.pi
        rv = []
        ro = outer_radius(height)
        rmid = 0.5 * (ro + inner_r)
        hw = 0.5 * (ro - inner_r)
        r = rmid + hw * math.cos(ang)
        z = height + 0.0038 * math.sin(ang)
        for j in range(segs):
            th = -math.pi * 0.5 + (2.0 * math.pi * (j / segs - 0.5))
            rv.append(bm.verts.new((r * math.cos(th), r * math.sin(th), z)))
        lip_rings.append(rv)

    for s in range(lip_steps):
        for j in range(segs):
            jn = (j + 1) % segs
            f = bm.faces.new((lip_rings[s][j], lip_rings[s][jn], lip_rings[s + 1][jn], lip_rings[s + 1][j]))
            f.material_index = 1
            for lp in f.loops:
                lp[uv_layer].uv = (j / segs, 0.96)

    # Inner cylinder cavity
    inner_rings = [lip_rings[-1]]
    in_steps = 12
    for i in range(1, in_steps + 1):
        z = height - (height - inner_floor_z) * (i / in_steps)
        rv = []
        for j in range(segs):
            th = -math.pi * 0.5 + (2.0 * math.pi * (j / segs - 0.5))
            rv.append(bm.verts.new((inner_r * math.cos(th), inner_r * math.sin(th), z)))
        inner_rings.append(rv)

    for i in range(in_steps):
        for j in range(segs):
            jn = (j + 1) % segs
            f = bm.faces.new((inner_rings[i][j], inner_rings[i][jn], inner_rings[i + 1][jn], inner_rings[i + 1][j]))
            f.material_index = 1
            for lp in f.loops:
                lp[uv_layer].uv = (j / segs, 0.5)

    c_in = bm.verts.new((0.0, 0.0, inner_floor_z))
    for j in range(segs):
        jn = (j + 1) % segs
        f = bm.faces.new((inner_rings[-1][j], inner_rings[-1][jn], c_in))
        f.material_index = 1
        for lp in f.loops:
            lp[uv_layer].uv = (0.5, 0.5)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("QianTong_Body_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    body = bpy.data.objects.new("QianTong_Body", mesh)
    link_only(body, col)
    set_smooth(body)
    body.data.materials.append(
        make_pbr_mat("Mat_AntiqueRosewood", "tube", metallic=0.0, normal_strength=1.75, coat_weight=0.22, coat_rough=0.28)
    )
    body.data.materials.append(
        make_pbr_mat("Mat_InnerRosewood", "timber", metallic=0.0, normal_strength=1.25, coat_weight=0.08, coat_rough=0.52)
    )

    # 须弥座三层叠雕实木底座 (128-seg stepped carved solid-wood plinth)
    base_profile = [
        (0.056, 0.000),
        (0.0625, 0.000),
        (0.0635, 0.0022),
        (0.0628, 0.0052),
        (0.0608, 0.0068),
        (0.0582, 0.0085),
        (0.0574, 0.0110),
        (0.0582, 0.0132),
        (0.0608, 0.0148),
        (0.0612, 0.0168),
        (0.0596, 0.0182),
        (0.0558, 0.0186),
    ]
    base_mat = make_pbr_mat("Mat_BaseRosewood", "timber", metallic=0.0, normal_strength=1.35, coat_weight=0.18, coat_rough=0.34)
    base = add_lathe_mesh(col, "QianTong_Base", (0, 0, 0), base_profile, segs=128, mat=base_mat, cap_bot=True, cap_top=True)

    # 起棱双线古铜箍 + 16 颗铸铜泡钉 per hoop
    gold_mat = make_pbr_mat("Mat_ChampagneGold", "brass", metallic=0.86, normal_strength=0.65, coat_weight=0.10, coat_rough=0.38)
    hoops = []
    for idx, zc in enumerate((0.0225, 0.2145)):
        r_base = outer_radius(zc)
        hp_prof = [
            (r_base - 0.0004, zc - 0.0034),
            (r_base + 0.0011, zc - 0.0028),
            (r_base + 0.0017, zc - 0.0014),
            (r_base + 0.0013, zc),
            (r_base + 0.0017, zc + 0.0014),
            (r_base + 0.0011, zc + 0.0028),
            (r_base - 0.0004, zc + 0.0034),
        ]
        hp = add_lathe_mesh(col, f"QianTong_GoldHoop_{idx}", (0, 0, 0), hp_prof, segs=128, mat=gold_mat, cap_bot=False, cap_top=False)
        hoops.append(hp)

        # 16 cast-brass studs around each hoop
        stud_bm = bmesh.new()
        for k in range(16):
            th = (2.0 * math.pi * k) / 16.0
            sx = (r_base + 0.00175) * math.cos(th)
            sy = (r_base + 0.00175) * math.sin(th)
            bmesh.ops.create_uvsphere(stud_bm, u_segments=8, v_segments=6, radius=0.00115, matrix=Matrix.Translation((sx, sy, zc)))
        bmesh.ops.recalc_face_normals(stud_bm, faces=stud_bm.faces)
        sm = bpy.data.meshes.new(f"QianTong_Studs_{idx}_Mesh")
        stud_bm.to_mesh(sm)
        stud_bm.free()
        studs = bpy.data.objects.new(f"QianTong_Studs_{idx}", sm)
        link_only(studs, col)
        set_smooth(studs)
        studs.data.materials.append(gold_mat)
        hoops.append(studs)

    # 海棠如意椭圆浮雕铜牌 (72-vert curved plaque + sculpted raised double-beaded rim)
    plaque_bm = bmesh.new()
    pv = 72
    rx, rz, thick, curve_r = 0.0160, 0.0335, 0.0028, 0.0554
    front_ring, back_ring, rim_outer, rim_inner = [], [], [], []
    for i in range(pv):
        ang = (2.0 * math.pi * i) / pv
        # Subtle Begonia/Ruyi contour pinch
        lob = 1.0 + 0.03 * math.cos(ang * 4.0)
        x = rx * math.cos(ang) * lob
        z = 0.128 + rz * math.sin(ang) * lob
        y_cyl = -math.sqrt(max(0.0001, curve_r * curve_r - x * x))
        front_ring.append(plaque_bm.verts.new((x, y_cyl - thick, z)))
        back_ring.append(plaque_bm.verts.new((x, y_cyl + 0.0015, z)))
        rim_outer.append(plaque_bm.verts.new((x * 1.07, y_cyl - thick - 0.0006, 0.128 + (z - 0.128) * 1.05)))
        rim_inner.append(plaque_bm.verts.new((x * 0.94, y_cyl - thick - 0.0008, 0.128 + (z - 0.128) * 0.95)))

    p_uv = plaque_bm.loops.layers.uv.new("UVMap")
    f_front = plaque_bm.faces.new(front_ring)
    f_front.material_index = 0
    for lp in f_front.loops:
        co = lp.vert.co
        lp[p_uv].uv = (max(0.0, min(1.0, (co.x / (rx * 2.0)) + 0.5)), max(0.0, min(1.0, ((co.z - 0.128) / (rz * 2.0)) + 0.5)))
    f_back = plaque_bm.faces.new(back_ring[::-1])
    f_back.material_index = 1
    for lp in f_back.loops:
        lp[p_uv].uv = (0.5, 0.5)
    for i in range(pv):
        inext = (i + 1) % pv
        sf = plaque_bm.faces.new((front_ring[i], back_ring[i], back_ring[inext], front_ring[inext]))
        sf.material_index = 1
        rf1 = plaque_bm.faces.new((rim_outer[i], rim_inner[i], rim_inner[inext], rim_outer[inext]))
        rf1.material_index = 1
        rf2 = plaque_bm.faces.new((front_ring[i], rim_outer[i], rim_outer[inext], front_ring[inext]))
        rf2.material_index = 1
        for f in (sf, rf1, rf2):
            for lp in f.loops:
                lp[p_uv].uv = (0.12, 0.12)

    bmesh.ops.recalc_face_normals(plaque_bm, faces=plaque_bm.faces)
    pmesh = bpy.data.meshes.new("QianTong_Plaque_Mesh")
    plaque_bm.to_mesh(pmesh)
    plaque_bm.free()
    plaque = bpy.data.objects.new("QianTong_Plaque", pmesh)
    link_only(plaque, col)
    set_smooth(plaque)
    plaque.data.materials.append(make_pbr_mat("Mat_ChampagnePlaque", "plaque", metallic=0.88, normal_strength=1.65, coat_weight=0.18, coat_rough=0.24))
    plaque.data.materials.append(gold_mat)

    return [body, base, plaque] + hoops


def build_stick(col):
    """Light-wood bamboo fortune stick: triangle tip (-Z) + bold cinnabar square tail (+Z)."""
    bm = bmesh.new()
    length, width, thick = 0.255, 0.0152, 0.0033
    half_l, half_w, half_t = length * 0.5, width * 0.5, thick * 0.5
    tail_z = half_l - length * 0.13

    stations = [
        (-half_l, 0.09, 0.62),
        (-half_l + 0.018, 0.54, 0.85),
        (-half_l + 0.036, 1.00, 1.00),
        (0.0, 1.00, 1.00),
        (tail_z, 1.00, 1.00),
        (half_l - 0.002, 1.00, 1.00),
        (half_l, 0.985, 0.90),
    ]
    rings = []
    for zl, ws, ts in stations:
        hw, ht = half_w * ws, half_t * ts
        ch = min(0.00055, hw * 0.18, ht * 0.25)
        crown = 0.00035 * ws  # subtle natural split-bamboo front arch
        pts = [
            (-hw + ch, -ht - crown * 0.15, zl),
            (0.0, -ht - crown, zl),
            (hw - ch, -ht - crown * 0.15, zl),
            (hw, -ht + ch, zl),
            (hw, ht - ch, zl),
            (hw - ch, ht, zl),
            (0.0, ht - crown * 0.35, zl),
            (-hw + ch, ht, zl),
            (-hw, ht - ch, zl),
            (-hw, -ht + ch, zl),
        ]
        rings.append([bm.verts.new(p) for p in pts])

    for i in range(len(rings) - 1):
        is_red_tail = i >= 4
        for j in range(10):
            jn = (j + 1) % 10
            f = bm.faces.new((rings[i][j], rings[i][jn], rings[i + 1][jn], rings[i + 1][j]))
            f.material_index = 0 if j in (0, 1) else (2 if is_red_tail else 1)

    bm.faces.new(rings[0][::-1]).material_index = 1
    bm.faces.new(rings[-1]).material_index = 2

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for lp in f.loops:
            co = lp.vert.co
            if f.material_index == 0:
                lp[uv_layer].uv = (max(0.0, min(1.0, (co.x / width) + 0.5)), max(0.0, min(1.0, (co.z / length) + 0.5)))
            else:
                lp[uv_layer].uv = ((co.x + co.y) * 14.0 + 0.5, (co.z / length) + 0.5)

    mesh = bpy.data.meshes.new("Stick_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    stick = bpy.data.objects.new("FortuneStick", mesh)
    link_only(stick, col)
    set_smooth(stick)
    stick.data.materials.append(make_pbr_mat("StickFront", "bamboo", metallic=0.0, normal_strength=0.65, coat_weight=0.08, coat_rough=0.45))
    stick.data.materials.append(make_pbr_mat("StickBody", "bamboo", metallic=0.0, normal_strength=0.80, coat_weight=0.08, coat_rough=0.45))
    stick.data.materials.append(create_simple_mat("StickRedTail", (0.56, 0.11, 0.085), roughness=0.42, coat=0.15))
    return stick


def build_bamboo_slip_bundle(col, name, center, rot, radius, length, mat_slips, mat_cord):
    """36-fluted sculpted rolled bamboo slip cylinder w/ twin crimson silk binding bands."""
    bm = bmesh.new()
    segs = 36
    uv_l = bm.loops.layers.uv.new("UVMap")
    r_top, r_bot = [], []
    for j in range(segs + 1):
        th = (2.0 * math.pi * j) / segs
        flute = 0.0014 * abs(math.sin(th * 9.0))
        r = radius + flute
        r_bot.append(bm.verts.new((r * math.cos(th), r * math.sin(th), -length * 0.5)))
        r_top.append(bm.verts.new((r * math.cos(th), r * math.sin(th), length * 0.5)))
    for j in range(segs):
        u0, u1 = j / segs, (j + 1) / segs
        f = bm.faces.new((r_bot[j], r_bot[j + 1], r_top[j + 1], r_top[j]))
        for lp, uv in zip(f.loops, [(u0, 0.0), (u1, 0.0), (u1, 1.0), (u0, 1.0)]):
            lp[uv_l].uv = uv
    c_bot = bm.verts.new((0, 0, -length * 0.48))
    c_top = bm.verts.new((0, 0, length * 0.48))
    for j in range(segs):
        bm.faces.new((r_bot[j + 1], r_bot[j], c_bot))
        bm.faces.new((r_top[j], r_top[j + 1], c_top))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = center
    obj.rotation_euler = rot
    link_only(obj, col)
    set_smooth(obj)
    obj.data.materials.append(mat_slips)

    created = [obj]
    for ci, cz in enumerate((-length * 0.28, length * 0.28)):
        prof = [
            (radius + 0.0018, cz - 0.0045),
            (radius + 0.0028, cz - 0.0025),
            (radius + 0.0028, cz + 0.0025),
            (radius + 0.0018, cz + 0.0045),
        ]
        band = add_lathe_mesh(col, f"{name}_Band_{ci}", (0, 0, 0), prof, segs=36, mat=mat_cord, cap_bot=False, cap_top=False)
        band.parent = obj
        created.append(band)
    return created


def build_unfurled_bamboo_slips(col, objs, cx, cy, cz, mat_slips, mat_cord):
    """18 individual beveled 3D carbonized bamboo slats w/ organic height/pitch variation + thick woven cords."""
    slat_count = 18
    slat_w = 0.0074
    slat_h = 0.132
    slat_t = 0.0025
    arc_span = math.radians(38)
    arc_r = 0.21
    rng_s = random.Random(321)
    parent = bpy.data.objects.new("BambooSlipUnfurled", None)
    parent.location = (cx, cy, cz)
    parent.rotation_euler = (math.radians(-18), 0.0, math.radians(-10))
    link_only(parent, col)

    cord_pts_top = []
    cord_pts_bot = []
    for i in range(slat_count):
        t = (i / (slat_count - 1)) - 0.5
        ang = t * arc_span
        sx = math.sin(ang) * arc_r
        sy = (math.cos(ang) - 1.0) * arc_r * -0.45
        dh = rng_s.uniform(-0.0015, 0.0015)
        dpitch = rng_s.uniform(-0.025, 0.025)
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((slat_w, slat_t, slat_h, 1.0)))
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.00065, segments=1, affect="EDGES", clamp_overlap=True)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        uv_l = bm.loops.layers.uv.new("UVMap")
        u0 = i / slat_count
        u1 = (i + 1) / slat_count
        for f in bm.faces:
            for lp in f.loops:
                co = lp.vert.co
                uu = u0 + ((co.x / slat_w) + 0.5) * (u1 - u0)
                vv = (co.z / slat_h) + 0.5
                lp[uv_l].uv = (max(0.0, min(1.0, uu)), max(0.0, min(1.0, vv)))
        mesh = bpy.data.meshes.new(f"BambooSlat_{i}_Mesh")
        bm.to_mesh(mesh)
        bm.free()
        slat = bpy.data.objects.new(f"BambooSlat_{i}", mesh)
        slat.location = (sx, sy, dh)
        slat.rotation_euler = (dpitch, 0.0, -ang * 0.55)
        slat.parent = parent
        link_only(slat, col)
        set_smooth(slat)
        slat.data.materials.append(mat_slips)
        objs.append(slat)

        weave_off = 0.0022 * (1.0 if i % 2 == 0 else -1.0)
        cord_pts_top.append((Vector((sx, sy + weave_off, slat_h * 0.285 + dh * 0.4)), 0.00180))
        cord_pts_bot.append((Vector((sx, sy - weave_off, -slat_h * 0.285 + dh * 0.4)), 0.00180))

    c_top = add_swept_tube(col, "BambooSlipCord_Top", cord_pts_top, cross_segs=10, mat=mat_cord)
    c_top.parent = parent
    c_bot = add_swept_tube(col, "BambooSlipCord_Bot", cord_pts_bot, cross_segs=10, mat=mat_cord)
    c_bot.parent = parent
    objs.extend([c_top, c_bot])


def make_book_cloth_mat(name, albedo_name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    t_col = nt.nodes.new("ShaderNodeTexImage")
    t_col.image = bpy.data.images.load(os.path.join(TEX_DIR, f"{albedo_name}.png"), check_existing=True)
    nt.links.new(t_col.outputs["Color"], bsdf.inputs["Base Color"])

    t_r = nt.nodes.new("ShaderNodeTexImage")
    t_r.image = bpy.data.images.load(os.path.join(TEX_DIR, "book_cloth_roughness.png"), check_existing=True)
    t_r.image.colorspace_settings.name = "Non-Color"
    nt.links.new(t_r.outputs["Color"], bsdf.inputs["Roughness"])

    t_n = nt.nodes.new("ShaderNodeTexImage")
    t_n.image = bpy.data.images.load(os.path.join(TEX_DIR, "book_cloth_normal.png"), check_existing=True)
    t_n.image.colorspace_settings.name = "Non-Color"
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 1.45
    nt.links.new(t_n.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def build_ancient_cottage_room(col, objs):
    """High-poly Ancient Chinese Wooden Study Cottage interior with solid-timber craft."""
    wall_mat = make_pbr_mat("Mat_AncientWall", "wall", metallic=0.0, normal_strength=1.85)
    timber_mat = make_pbr_mat("Mat_CottageTimber", "timber", metallic=0.0, normal_strength=2.10, coat_weight=0.18, coat_rough=0.36)
    dark_timber_mat = make_pbr_mat("Mat_DarkWoodTrim", "timber", metallic=0.0, normal_strength=2.20, coat_weight=0.22, coat_rough=0.32)
    panel_wood_mat = make_pbr_mat("Mat_WainscotPanelWood", "panel_wood", metallic=0.0, normal_strength=2.20, coat_weight=0.18, coat_rough=0.36)
    brass_mat = make_pbr_mat("Mat_AntiqueBrass", "brass", metallic=0.88, normal_strength=0.55, coat_weight=0.10, coat_rough=0.36)
    celadon_mat = make_pbr_mat("Mat_Celadon", "celadon", metallic=0.0, normal_strength=0.85, coat_weight=0.78, coat_rough=0.15)
    iron_foot_mat = create_simple_mat("Mat_CeladonIronFoot", (0.19, 0.16, 0.14), roughness=0.82)
    twig_mat = create_simple_mat("Mat_PlumBark", (0.16, 0.11, 0.08), roughness=0.88)
    blossom_mat = create_simple_mat("Mat_PlumBlossom", (0.94, 0.72, 0.74), roughness=0.62)
    blossom_core_mat = create_simple_mat("Mat_PlumCore", (0.86, 0.56, 0.18), roughness=0.55)
    book_pages_mat = make_pbr_mat("Mat_OldBookPages", "book_pages", metallic=0.0, normal_strength=1.35, has_rough=False)
    book_indigo_mat = make_book_cloth_mat("Mat_OldBookIndigo", "book_cloth_indigo")
    book_jade_mat = make_book_cloth_mat("Mat_OldBookJade", "book_cloth_jade")
    book_ochre_mat = make_book_cloth_mat("Mat_OldBookOchre", "book_cloth_ochre")
    book_cinnabar_mat = make_book_cloth_mat("Mat_OldBookCinnabar", "book_cloth_cinnabar")
    thread_mat = create_simple_mat("Mat_BookThread", (0.90, 0.85, 0.74), roughness=0.85)
    jade_mat = create_simple_mat("Mat_JadeKnob", (0.64, 0.76, 0.68), roughness=0.22, coat=0.55)
    ivory_mat = create_simple_mat("Mat_IvoryClasp", (0.92, 0.88, 0.76), roughness=0.35)
    cord_red_mat = create_simple_mat("Mat_CordCrimson", (0.48, 0.12, 0.09), roughness=0.68)
    silk_scroll_mat = create_simple_mat("Mat_SilkScroll", (0.84, 0.76, 0.58), roughness=0.78)
    lantern_paper_mat = create_simple_mat(
        "Mat_LanternGlow", (0.98, 0.84, 0.54), roughness=0.85,
        emission_color=(1.0, 0.72, 0.32), emission_strength=1.45
    )

    back_y = 2.05
    win_cx, win_cz, win_w, win_h = -0.02, 0.67, 0.84, 0.64
    wx_lo, wx_hi = -3.2, 3.2
    wz_lo, wz_hi = -0.5, 2.2
    w_left, w_right = win_cx - win_w * 0.5, win_cx + win_w * 0.5
    w_bot, w_top = win_cz - win_h * 0.5, win_cz + win_h * 0.5

    # Back lime-plaster wall framing a real open window cutout
    def add_wall_panel(name, x0, x1, z0, z1):
        wbm = bmesh.new()
        wv = [
            wbm.verts.new((x0, back_y, z0)),
            wbm.verts.new((x1, back_y, z0)),
            wbm.verts.new((x1, back_y, z1)),
            wbm.verts.new((x0, back_y, z1)),
        ]
        w_uv = wbm.loops.layers.uv.new("UVMap")
        wf = wbm.faces.new(wv)
        for lp in wf.loops:
            co = lp.vert.co
            lp[w_uv].uv = ((co.x - wx_lo) * 0.72, (co.z - wz_lo) * 0.72)
        wmesh = bpy.data.meshes.new(f"{name}_Mesh")
        wbm.to_mesh(wmesh)
        wbm.free()
        obj = bpy.data.objects.new(name, wmesh)
        link_only(obj, col)
        obj.data.materials.append(wall_mat)
        objs.append(obj)

    add_wall_panel("CottageWall_L", wx_lo, w_left, wz_lo, wz_hi)
    add_wall_panel("CottageWall_R", w_right, wx_hi, wz_lo, wz_hi)
    add_wall_panel("CottageWall_Bot", w_left, w_right, wz_lo, w_bot)
    add_wall_panel("CottageWall_Top", w_left, w_right, w_top, wz_hi)

    # Exterior sky backdrop plane driven live by StudyDisplays.js
    sky_mat = create_simple_mat("Mat_WindowSky", (0.58, 0.72, 0.88), roughness=1.0, emission_color=(0.62, 0.76, 0.92), emission_strength=0.9)
    objs.append(add_facing_quad(col, "WindowSkyPlane", (win_cx, back_y + 0.33, win_cz - 0.02), 1.18, 0.92, sky_mat))

    # 双层起线框心护墙板 (beveled baseboard + raised molding frames + recessed plank panels + stepped chair rail)
    objs.append(add_beveled_box(col, "CottageWainscotBack", (0.0, back_y - 0.014, 0.04), (6.2, 0.028, 0.42), timber_mat, bevel_w=0.002, segs=1))
    objs.append(add_beveled_box(col, "CottageBaseboard", (0.0, back_y - 0.042, -0.14), (6.2, 0.055, 0.075), dark_timber_mat, bevel_w=0.005, segs=2))
    objs.append(add_beveled_box(col, "CottageRailMid", (0.0, back_y - 0.040, 0.25), (6.2, 0.068, 0.042), dark_timber_mat, bevel_w=0.005, segs=2))
    objs.append(add_beveled_box(col, "CottageRailLip", (0.0, back_y - 0.048, 0.226), (6.2, 0.052, 0.016), timber_mat, bevel_w=0.0025, segs=1))
    for px in (-1.44, -0.96, -0.48, 0.0, 0.48, 0.96, 1.44):
        objs.append(add_beveled_box(col, f"WainscotStile_{px:.2f}", (px, back_y - 0.032, 0.045), (0.046, 0.036, 0.36), timber_mat, bevel_w=0.003, segs=1))
        if px < 1.4:
            cx_p = px + 0.24
            # Carved Chinese Ruyi corner-fret wainscoting panel mapped cleanly [0..1] on its front face!
            wp = add_beveled_box(col, f"WainscotPanel_{px:.2f}", (cx_p, back_y - 0.026, 0.045), (0.37, 0.016, 0.24), panel_wood_mat, bevel_w=0.003, segs=1)
            w_uv = wp.data.uv_layers.active
            for poly in wp.data.polygons:
                for li in poly.loop_indices:
                    vi = wp.data.loops[li].vertex_index
                    co = wp.data.vertices[vi].co
                    w_uv.data[li].uv = (max(0.0, min(1.0, (co.x / 0.37) + 0.5)), max(0.0, min(1.0, (co.z / 0.24) + 0.5)))
            objs.append(wp)
            # 4 raised mitered molding frame strips around each recessed panel
            objs.append(add_beveled_box(col, f"WainMoldTop_{px:.2f}", (cx_p, back_y - 0.036, 0.165), (0.388, 0.014, 0.016), timber_mat, bevel_w=0.002, segs=1))
            objs.append(add_beveled_box(col, f"WainMoldBot_{px:.2f}", (cx_p, back_y - 0.036, -0.075), (0.388, 0.014, 0.016), timber_mat, bevel_w=0.002, segs=1))
            objs.append(add_beveled_box(col, f"WainMoldL_{px:.2f}", (cx_p - 0.186, back_y - 0.036, 0.045), (0.016, 0.014, 0.224), timber_mat, bevel_w=0.002, segs=1))
            objs.append(add_beveled_box(col, f"WainMoldR_{px:.2f}", (cx_p + 0.186, back_y - 0.036, 0.045), (0.016, 0.014, 0.224), timber_mat, bevel_w=0.002, segs=1))

    # Ceiling beams + decorative 雕花挂落 frieze + chamfered pillars (shifted cleanly clear of window!)
    objs.append(add_beveled_box(col, "CottageCeilingBeam", (0.0, back_y - 0.10, 1.28), (6.2, 0.16, 0.14), dark_timber_mat, bevel_w=0.006, segs=2))
    objs.append(add_beveled_box(col, "CottageFriezeRail", (0.0, back_y - 0.068, 1.155), (6.2, 0.042, 0.020), timber_mat, bevel_w=0.003, segs=1))
    objs.append(add_beveled_box(col, "CottageFrontBeam", (0.0, 1.35, 1.38), (6.2, 0.14, 0.12), timber_mat, bevel_w=0.006, segs=2))
    for px in (-1.26, -0.58, 0.54, 1.44):
        objs.append(add_beveled_box(col, f"CottagePillar_{px:.2f}", (px, back_y - 0.055, 0.56), (0.082, 0.088, 2.0), timber_mat, bevel_w=0.006, segs=2))
        # Subtle antique brass corner brackets (铜包角) at pillar plinth joints
        objs.append(add_beveled_box(col, f"PillarBrassTrim_{px:.2f}", (px, back_y - 0.098, 0.262), (0.096, 0.010, 0.012), brass_mat, bevel_w=0.001, segs=1))
        for sx in (-1, 1):
            objs.append(add_beveled_box(col, f"PillarBracket_{px:.2f}_{sx}", (px + sx * 0.078, back_y - 0.066, 1.19), (0.098, 0.048, 0.054), dark_timber_mat, bevel_w=0.004, segs=2))

    # 高精套方锦花窗 (ZERO pillar clipping, ZERO Z-fighting between V/H mullions, closed inset corner fretwork!)
    objs.append(add_beveled_box(col, "WinFrameTop", (win_cx, back_y - 0.048, w_top + 0.016), (win_w + 0.10, 0.074, 0.046), dark_timber_mat, bevel_w=0.005, segs=2))
    objs.append(add_beveled_box(col, "WinFrameBot", (win_cx, back_y - 0.058, w_bot - 0.015), (win_w + 0.13, 0.108, 0.040), dark_timber_mat, bevel_w=0.006, segs=2))
    objs.append(add_beveled_box(col, "WinFrameL", (w_left - 0.012, back_y - 0.048, win_cz), (0.048, 0.074, win_h + 0.02), dark_timber_mat, bevel_w=0.005, segs=2))
    objs.append(add_beveled_box(col, "WinFrameR", (w_right + 0.012, back_y - 0.048, win_cz), (0.048, 0.074, win_h + 0.02), dark_timber_mat, bevel_w=0.005, segs=2))
    objs.append(add_beveled_box(col, "WinInnerTop", (win_cx, back_y - 0.036, w_top - 0.018), (win_w, 0.032, 0.020), timber_mat, bevel_w=0.0025, segs=1))
    objs.append(add_beveled_box(col, "WinInnerBot", (win_cx, back_y - 0.036, w_bot + 0.018), (win_w, 0.032, 0.020), timber_mat, bevel_w=0.0025, segs=1))
    # Offset V vs H mullion Y/depth by 2.5mm so zero coplanar Z-fighting occurs!
    for k in range(-2, 3):
        objs.append(add_beveled_box(col, f"WinMullionV_{k}", (win_cx + k * 0.14, back_y - 0.036, win_cz), (0.015, 0.022, win_h - 0.02), timber_mat, bevel_w=0.002, segs=1))
    for rz in (-0.16, 0.0, 0.16):
        objs.append(add_beveled_box(col, f"WinMullionH_{rz:.2f}", (win_cx, back_y - 0.0385, win_cz + rz), (win_w - 0.01, 0.017, 0.015), timber_mat, bevel_w=0.002, segs=1))
    # Closed inset corner fretwork squares strictly inside each of the 4 corner sub-panes
    for sx in (-1, 1):
        for sz in (-1, 1):
            px_c = win_cx + sx * 0.35
            pz_c = win_cz + sz * 0.24
            sw, sh_p = 0.088, 0.088
            objs.append(add_beveled_box(col, f"WinFretT_{sx}_{sz}", (px_c, back_y - 0.0385, pz_c + sh_p * 0.5), (sw, 0.015, 0.010), dark_timber_mat, bevel_w=0.0015, segs=1))
            objs.append(add_beveled_box(col, f"WinFretB_{sx}_{sz}", (px_c, back_y - 0.0385, pz_c - sh_p * 0.5), (sw, 0.015, 0.010), dark_timber_mat, bevel_w=0.0015, segs=1))
            objs.append(add_beveled_box(col, f"WinFretL_{sx}_{sz}", (px_c - sw * 0.5, back_y - 0.0385, pz_c), (0.010, 0.015, sh_p + 0.010), dark_timber_mat, bevel_w=0.0015, segs=1))
            objs.append(add_beveled_box(col, f"WinFretR_{sx}_{sz}", (px_c + sw * 0.5, back_y - 0.0385, pz_c), (0.010, 0.015, sh_p + 0.010), dark_timber_mat, bevel_w=0.0015, segs=1))

    # Left vertical hanging scroll painting (authentic splashed-ink landscape!) lifted cleanly above wainscoting rail
    lp_x, lp_y, lp_z, lp_w, lp_h = -0.82, back_y - 0.074, 0.64, 0.27, 0.54
    left_paint_mat = make_image_mat("Mat_LeftPainting", os.path.join(TEX_DIR, "left_painting.png"), roughness=0.84)
    objs.append(add_facing_quad(col, "LeftScrollPainting", (lp_x, lp_y, lp_z), lp_w, lp_h, left_paint_mat))
    # Subtle brocade mounting backing board behind painting
    objs.append(add_beveled_box(col, "LeftScrollMount", (lp_x, lp_y + 0.004, lp_z), (lp_w + 0.018, 0.006, lp_h + 0.018), silk_scroll_mat, bevel_w=0.001, segs=1))
    # Turned cylindrical top 天杆 & bottom 地轴 rollers (32 segs) + jade end knobs
    for rname, rz, rrad, rlen in [
        ("LeftScrollRollerTop", lp_z + lp_h * 0.5 + 0.012, 0.0105, lp_w + 0.056),
        ("LeftScrollRollerBot", lp_z - lp_h * 0.5 - 0.013, 0.0135, lp_w + 0.068),
    ]:
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=rrad, depth=rlen, location=(lp_x, lp_y - 0.006, rz))
        rol = bpy.context.active_object
        rol.name = rname
        rol.rotation_euler = (0.0, math.radians(90), 0.0)
        link_only(rol, col)
        set_smooth(rol)
        rol.data.materials.append(dark_timber_mat)
        objs.append(rol)
        for sx in (-1, 1):
            bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=rrad * 1.12, depth=0.018, location=(lp_x + sx * (rlen * 0.5 + 0.008), lp_y - 0.006, rz))
            knob = bpy.context.active_object
            knob.name = f"{rname}_Jade_{sx}"
            knob.rotation_euler = (0.0, math.radians(90), 0.0)
            link_only(knob, col)
            set_smooth(knob)
            knob.data.materials.append(jade_mat)
            objs.append(knob)
    # V-shaped crimson hanging silk cord + brass nail
    top_nail = Vector((lp_x, lp_y + 0.002, lp_z + lp_h * 0.5 + 0.125))
    objs.append(add_swept_tube(col, "LeftScrollCordL", [(Vector((lp_x - 0.105, lp_y - 0.002, lp_z + lp_h * 0.5 + 0.016)), 0.0032), (top_nail, 0.0032)], 8, cord_red_mat))
    objs.append(add_swept_tube(col, "LeftScrollCordR", [(Vector((lp_x + 0.105, lp_y - 0.002, lp_z + lp_h * 0.5 + 0.016)), 0.0032), (top_nail, 0.0032)], 8, cord_red_mat))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.008, location=top_nail)
    nail = bpy.context.active_object
    nail.name = "LeftScrollNail"
    link_only(nail, col)
    set_smooth(nail)
    nail.data.materials.append(brass_mat)
    objs.append(nail)

    # High-poly Ming-Qing Antique Bookcase (generous collision-free headroom on every tier!)
    sh_x, sh_y = 0.88, 1.66
    sh_w, sh_d = 0.78, 0.18
    for sx in (-1, 1):
        for sy in (-1, 1):
            px_p = sh_x + sx * (sh_w * 0.5 - 0.012)
            py_p = sh_y + sy * (sh_d * 0.5 - 0.022)
            objs.append(add_beveled_box(col, f"ShelfPost_{sx}_{sy}", (px_p, py_p, 0.36), (0.036, 0.038, 1.04), dark_timber_mat, bevel_w=0.0035, segs=2))
            objs.append(add_beveled_box(col, f"ShelfFinial_{sx}_{sy}", (px_p, py_p, 0.892), (0.046, 0.048, 0.024), dark_timber_mat, bevel_w=0.004, segs=2))
        # Openwork side lattice bars (镂空侧栏格栅) between front and back posts
        sx_side = sh_x + sx * (sh_w * 0.5 - 0.012)
        for sz_l in (0.26, 0.51, 0.75):
            objs.append(add_beveled_box(col, f"ShelfSideBar_{sx}_{sz_l:.2f}", (sx_side, sh_y, sz_l), (0.016, sh_d - 0.056, 0.016), timber_mat, bevel_w=0.002, segs=1))
    # Shelves: lower top=0.152, mid bottom=0.378 (apron bottom=0.364, top=0.402), upper bottom=0.628 (top=0.652), cornice bottom=0.857
    for sz in (0.14, 0.39, 0.64, 0.87):
        thick = 0.026 if sz == 0.87 else 0.024
        objs.append(add_beveled_box(col, f"ShelfBoard_{sz:.2f}", (sh_x, sh_y, sz), (sh_w + 0.048, sh_d + 0.018, thick), dark_timber_mat, bevel_w=0.0035, segs=2))
        objs.append(add_beveled_box(col, f"ShelfApron_{sz:.2f}", (sh_x, sh_y - sh_d * 0.42, sz - 0.017), (sh_w - 0.04, 0.014, 0.010), timber_mat, bevel_w=0.002, segs=1))
        for sx in (-1, 1):
            objs.append(add_beveled_box(col, f"ShelfBracket_{sz:.2f}_{sx}", (sh_x + sx * (sh_w * 0.5 - 0.056), sh_y - sh_d * 0.38, sz - 0.032), (0.048, 0.020, 0.038), timber_mat, bevel_w=0.003, segs=1))
    # Vertical tongue-and-groove plank backboards
    plank_n = 7
    pw = sh_w / plank_n
    for pi in range(plank_n):
        p_cx = sh_x - sh_w * 0.5 + (pi + 0.5) * pw
        objs.append(add_beveled_box(col, f"ShelfBackPlank_{pi}", (p_cx, sh_y + sh_d * 0.46, 0.50), (pw - 0.003, 0.014, 0.72), timber_mat, bevel_w=0.002, segs=1))
    # Lower twin framed cabinet doors w/ carved Ruyi fret panel wood, moldings, brass escutcheons & pulls
    for sx in (-1, 1):
        dx_c = sh_x + sx * 0.185
        sd = add_beveled_box(col, f"ShelfDoor_{sx}", (dx_c, sh_y - sh_d * 0.44, 0.045), (0.35, 0.018, 0.155), panel_wood_mat, bevel_w=0.003, segs=2)
        s_uv = sd.data.uv_layers.active
        for poly in sd.data.polygons:
            for li in poly.loop_indices:
                vi = sd.data.loops[li].vertex_index
                co = sd.data.vertices[vi].co
                s_uv.data[li].uv = (max(0.0, min(1.0, (co.x / 0.35) + 0.5)), max(0.0, min(1.0, (co.z / 0.155) + 0.5)))
        objs.append(sd)
        objs.append(add_beveled_box(col, f"ShelfDoorMoldT_{sx}", (dx_c, sh_y - sh_d * 0.44 - 0.010, 0.105), (0.31, 0.008, 0.012), timber_mat, bevel_w=0.0015, segs=1))
        objs.append(add_beveled_box(col, f"ShelfDoorMoldB_{sx}", (dx_c, sh_y - sh_d * 0.44 - 0.010, -0.015), (0.31, 0.008, 0.012), timber_mat, bevel_w=0.0015, segs=1))
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.018, depth=0.004, location=(sh_x + sx * 0.045, sh_y - sh_d * 0.44 - 0.010, 0.055))
        esch = bpy.context.active_object
        esch.name = f"ShelfEscutcheon_{sx}"
        esch.rotation_euler = (math.radians(90), 0.0, 0.0)
        link_only(esch, col)
        set_smooth(esch)
        esch.data.materials.append(brass_mat)
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.009, depth=0.009, location=(sh_x + sx * 0.045, sh_y - sh_d * 0.44 - 0.014, 0.055))
        pull = bpy.context.active_object
        pull.name = f"ShelfPull_{sx}"
        pull.rotation_euler = (math.radians(90), 0.0, 0.0)
        link_only(pull, col)
        set_smooth(pull)
        pull.data.materials.append(brass_mat)
        objs.extend([esch, pull])

    # Middle shelf (top z=0.402, ceiling z=0.628): Upright 《周易·易经》 on sculpted rosewood easel stand
    yijing_mat = make_image_mat(
        "Mat_BookYiJing",
        os.path.join(TEX_DIR, "book_yijing.png"),
        roughness=0.78,
        normal_path=os.path.join(TEX_DIR, "book_yijing_normal.png"),
        normal_strength=1.50,
    )
    yj_x, yj_y, yj_z = sh_x - 0.19, sh_y - 0.02, 0.498
    yj_tilt, yj_yaw = math.radians(-12), math.radians(16)
    yj_book = add_thread_bound_book(
        col, "Book_YiJing", (yj_x, yj_y, yj_z), (yj_tilt, 0.0, yj_yaw),
        (0.132, 0.024, 0.184), book_indigo_mat, book_pages_mat, thread_mat, front_cover_mat=yijing_mat
    )
    objs.append(yj_book)
    easel_root = bpy.data.objects.new("YiJingEasel", None)
    easel_root.location = (yj_x, yj_y, 0.403)
    easel_root.rotation_euler = (0.0, 0.0, yj_yaw)
    link_only(easel_root, col)
    lip = add_beveled_box(col, "Easel_Lip", (0, -0.022, 0.009), (0.132, 0.036, 0.016), dark_timber_mat, bevel_w=0.003, segs=2)
    lip.parent = easel_root
    objs.append(lip)
    for sx in (-1, 1):
        stop = add_beveled_box(col, f"Easel_Stop_{sx}", (sx * 0.056, -0.036, 0.021), (0.014, 0.014, 0.022), dark_timber_mat, bevel_w=0.0025, segs=1)
        stop.parent = easel_root
        leg = add_beveled_box(col, f"Easel_Leg_{sx}", (sx * 0.044, 0.022, 0.032), (0.014, 0.072, 0.016), dark_timber_mat, bevel_w=0.0025, segs=1, rot=(math.radians(-38), 0, 0))
        leg.parent = easel_root
        objs.extend([stop, leg])

    # Middle shelf RIGHT: 4 upright 四书 in woven-brocade antique cloths w/ Xuan-paper spine slips + stacked 五经 inside brocade 函套
    classics_mat = make_image_mat(
        "Mat_BookClassics",
        os.path.join(TEX_DIR, "book_classics.png"),
        roughness=0.80,
        normal_path=os.path.join(TEX_DIR, "book_cloth_normal.png"),
        normal_strength=1.40,
    )
    sishu_mats = [book_indigo_mat, book_jade_mat, book_ochre_mat, book_cinnabar_mat]
    for idx in range(4):
        bx = sh_x + 0.01 + idx * 0.031
        bk = add_thread_bound_book(
            col, f"Classic_Sishu_{idx}", (bx, sh_y - 0.01, 0.488), (0.0, math.radians(-2 if idx == 3 else 0), math.radians(90)),
            (0.125, 0.025, 0.168), sishu_mats[idx], book_pages_mat, thread_mat
        )
        # Cream Xuan-paper vertical spine title slip facing camera
        slip = add_beveled_box(col, f"Classic_SishuSlip_{idx}", (0.0, -0.002, 0.034), (0.012, 0.016, 0.056), ivory_mat, bevel_w=0.0005, segs=1)
        slip.location = (bx, sh_y - 0.072, 0.518)
        objs.append(slip)
        objs.append(bk)
    objs.append(add_beveled_box(col, "SishuBookend", (sh_x + 0.130, sh_y - 0.01, 0.460), (0.018, 0.115, 0.112), dark_timber_mat, bevel_w=0.003, segs=2))
    objs.append(add_beveled_box(col, "WujingCase_Back", (sh_x + 0.245, sh_y + 0.045, 0.462), (0.176, 0.010, 0.120), book_indigo_mat, bevel_w=0.002, segs=1))
    objs.append(add_beveled_box(col, "WujingCase_SideL", (sh_x + 0.160, sh_y - 0.01, 0.462), (0.010, 0.120, 0.120), book_indigo_mat, bevel_w=0.002, segs=1))
    for bi in range(4):
        bx = sh_x + 0.245
        bz = 0.418 + bi * 0.028
        wbk = add_thread_bound_book(
            col, f"Classic_Wujing_{bi}", (bx, sh_y - 0.01, bz), (math.radians(90), 0.0, 0.0),
            (0.158, 0.023, 0.112), book_indigo_mat if bi % 2 == 0 else classics_mat, book_pages_mat, thread_mat
        )
        objs.append(wbk)
    for ci, cz_c in enumerate((0.444, 0.484)):
        objs.append(add_beveled_box(col, f"WujingClasp_{ci}", (sh_x + 0.162, sh_y - 0.070, cz_c), (0.010, 0.008, 0.026), ivory_mat, bevel_w=0.0018, segs=1))

    # Lower shelf LEFT (floor=0.152, apron bottom=0.364 -> 21.2cm headroom!):
    # Properly scaled Song Longquan celadon 贯耳 vase (0.152..0.302) + graceful sideways winter plum twig (max z=0.352 < 0.364)!
    vx, vy, vz_base = sh_x - 0.24, sh_y - 0.01, 0.152
    vase_prof = [
        (0.020, 0.000), (0.028, 0.000), (0.029, 0.005), (0.026, 0.009),
        (0.036, 0.022), (0.044, 0.042), (0.046, 0.060), (0.041, 0.078),
        (0.029, 0.094), (0.019, 0.106), (0.015, 0.120), (0.016, 0.134),
        (0.021, 0.145), (0.023, 0.149), (0.020, 0.151), (0.014, 0.148),
        (0.013, 0.130),
    ]
    objs.append(add_lathe_mesh(col, "CeladonVase", (vx, vy, vz_base), vase_prof, segs=72, mat=celadon_mat, cap_bot=True, cap_top=False))
    foot_prof = [(0.021, 0.000), (0.0286, 0.000), (0.0286, 0.0045), (0.021, 0.0045)]
    objs.append(add_lathe_mesh(col, "CeladonVase_Foot", (vx, vy, vz_base), foot_prof, segs=48, mat=iron_foot_mat, cap_bot=False, cap_top=False))
    for ei, sx in enumerate((-1, 1)):
        pts = [
            (Vector((vx + sx * 0.018, vy, vz_base + 0.128)), 0.0046),
            (Vector((vx + sx * 0.028, vy, vz_base + 0.126)), 0.0044),
            (Vector((vx + sx * 0.030, vy, vz_base + 0.114)), 0.0044),
            (Vector((vx + sx * 0.021, vy, vz_base + 0.104)), 0.0046),
        ]
        objs.append(add_swept_tube(col, f"CeladonVase_Ear_{ei}", pts, cross_segs=12, mat=celadon_mat))
    # Graceful sideways winter plum branch strictly below shelf apron (max z = 0.352 < 0.364!)
    main_branch = [
        (Vector((vx, vy, vz_base + 0.136)), 0.0038),
        (Vector((vx + 0.008, vy - 0.004, vz_base + 0.162)), 0.0033),
        (Vector((vx + 0.034, vy - 0.008, vz_base + 0.180)), 0.0026),
        (Vector((vx + 0.064, vy - 0.012, vz_base + 0.192)), 0.0019),
        (Vector((vx + 0.088, vy - 0.014, vz_base + 0.198)), 0.0012),
    ]
    twig_l = [
        (Vector((vx + 0.008, vy - 0.004, vz_base + 0.162)), 0.0024),
        (Vector((vx - 0.028, vy - 0.010, vz_base + 0.178)), 0.0018),
        (Vector((vx - 0.052, vy - 0.014, vz_base + 0.186)), 0.0011),
    ]
    twig_r = [
        (Vector((vx + 0.034, vy - 0.008, vz_base + 0.180)), 0.0020),
        (Vector((vx + 0.056, vy - 0.015, vz_base + 0.168)), 0.0014),
    ]
    objs.append(add_swept_tube(col, "PlumBranch_Main", main_branch, 8, twig_mat))
    objs.append(add_swept_tube(col, "PlumBranch_L", twig_l, 8, twig_mat))
    objs.append(add_swept_tube(col, "PlumBranch_R", twig_r, 8, twig_mat))
    blossom_pts = [
        Vector((vx - 0.026, vy - 0.012, vz_base + 0.180)),
        Vector((vx - 0.050, vy - 0.016, vz_base + 0.188)),
        Vector((vx + 0.034, vy - 0.012, vz_base + 0.183)),
        Vector((vx + 0.062, vy - 0.014, vz_base + 0.193)),
        Vector((vx + 0.086, vy - 0.016, vz_base + 0.199)),
        Vector((vx + 0.055, vy - 0.017, vz_base + 0.170)),
    ]
    bl_bm = bmesh.new()
    bc_bm = bmesh.new()
    for bp in blossom_pts:
        for p_idx in range(5):
            pa = (2.0 * math.pi * p_idx) / 5.0
            off = Vector((math.cos(pa) * 0.0062, -0.0015, math.sin(pa) * 0.0062))
            bmesh.ops.create_uvsphere(bl_bm, u_segments=7, v_segments=5, radius=0.0052, matrix=Matrix.Translation(bp + off))
        bmesh.ops.create_uvsphere(bc_bm, u_segments=6, v_segments=4, radius=0.0032, matrix=Matrix.Translation(bp + Vector((0, -0.0028, 0))))
    for nm, b_m, mat_b in [("PlumBlossoms", bl_bm, blossom_mat), ("PlumCores", bc_bm, blossom_core_mat)]:
        m_b = bpy.data.meshes.new(f"{nm}_Mesh")
        b_m.to_mesh(m_b)
        b_m.free()
        o_b = bpy.data.objects.new(nm, m_b)
        link_only(o_b, col)
        set_smooth(o_b)
        o_b.data.materials.append(mat_b)
        objs.append(o_b)

    # Lower shelf CENTER: Museum-grade carbonized individual-slat bamboo slips + fluted rolls (full PBR!)
    slips_mat = make_pbr_mat("Mat_BambooSlips", "slips", metallic=0.0, normal_strength=1.65, coat_weight=0.14, coat_rough=0.38)
    objs.extend(build_bamboo_slip_bundle(col, "BambooSlipRoll_0", (sh_x - 0.065, sh_y - 0.015, 0.178), (math.radians(90), 0.0, math.radians(12)), 0.023, 0.148, slips_mat, cord_red_mat))
    objs.extend(build_bamboo_slip_bundle(col, "BambooSlipRoll_1", (sh_x - 0.005, sh_y - 0.015, 0.174), (math.radians(90), 0.0, math.radians(-8)), 0.020, 0.148, slips_mat, cord_red_mat))
    build_unfurled_bamboo_slips(col, objs, sh_x + 0.048, sh_y - 0.056, 0.222, slips_mat, cord_red_mat)

    # Lower shelf RIGHT: Lathe-turned rosewood scroll jar w/ beaded rim + 3 silk scrolls w/ jade knobs
    jar_prof = [
        (0.032, 0.000), (0.044, 0.000), (0.048, 0.010), (0.049, 0.096),
        (0.052, 0.104), (0.050, 0.112), (0.044, 0.112), (0.042, 0.096), (0.042, 0.016),
    ]
    objs.append(add_lathe_mesh(col, "ScrollJar", (sh_x + 0.23, sh_y - 0.01, 0.153), jar_prof, segs=48, mat=dark_timber_mat, cap_bot=True, cap_top=False))
    for si, (ox, oy, rot_x, rot_y) in enumerate([(-0.015, -0.008, 6, -8), (0.014, 0.006, -5, 10), (0.0, 0.012, 8, 2)]):
        sc_pos = (sh_x + 0.23 + ox, sh_y - 0.01 + oy, 0.270)
        sc_rot = (math.radians(rot_x), math.radians(rot_y), 0.0)
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.014, depth=0.168, location=sc_pos)
        sc = bpy.context.active_object
        sc.name = f"SilkScroll_{si}"
        sc.rotation_euler = sc_rot
        link_only(sc, col)
        set_smooth(sc)
        sc.data.materials.append(silk_scroll_mat)
        objs.append(sc)
        # Jade top finial knob + crimson tie band
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.009, depth=0.016, location=(0, 0, 0.088))
        jk = bpy.context.active_object
        jk.name = f"SilkScrollKnob_{si}"
        jk.parent = sc
        link_only(jk, col)
        set_smooth(jk)
        jk.data.materials.append(jade_mat)
        bpy.ops.mesh.primitive_torus_add(major_segments=20, minor_segments=8, major_radius=0.0145, minor_radius=0.0022, location=(0, 0, 0.025))
        rb = bpy.context.active_object
        rb.name = f"SilkScrollRibbon_{si}"
        rb.parent = sc
        link_only(rb, col)
        set_smooth(rb)
        rb.data.materials.append(cord_red_mat)
        objs.extend([jk, rb])

    # Upper shelf (floor=0.652, ceiling=0.857): horizontal stack of 3 thread-bound classics + 1 fluted bamboo roll
    for bi in range(3):
        ubk = add_thread_bound_book(
            col, f"UpperBook_{bi}", (sh_x - 0.18, sh_y - 0.01, 0.665 + bi * 0.025), (math.radians(90), 0.0, 0.0),
            (0.160, 0.021, 0.114), book_indigo_mat if bi % 2 == 0 else classics_mat, book_pages_mat, thread_mat
        )
        objs.append(ubk)
    objs.extend(build_bamboo_slip_bundle(col, "UpperBambooRoll", (sh_x + 0.14, sh_y - 0.01, 0.674), (0.0, math.radians(90), math.radians(14)), 0.022, 0.155, slips_mat, cord_red_mat))

    # High-poly Palace Lantern (雕花宫灯: 4 beveled posts, curved pagoda eave cap, warm gauze, crimson tassel)
    lx, ly, lz = 0.72, 1.42, 0.90
    objs.append(add_beveled_box(col, "LanternCord", (lx, ly, 1.15), (0.008, 0.008, 0.46), cord_red_mat, bevel_w=0.001, segs=1))
    objs.append(add_beveled_box(col, "LanternBody", (lx, ly, lz), (0.132, 0.132, 0.192), lantern_paper_mat, bevel_w=0.004, segs=1))
    for sx in (-1, 1):
        for sy in (-1, 1):
            objs.append(add_beveled_box(col, f"LanternPost_{sx}_{sy}", (lx + sx * 0.068, ly + sy * 0.068, lz), (0.014, 0.014, 0.212), dark_timber_mat, bevel_w=0.002, segs=1))
    # Stepped pagoda eave caps
    objs.append(add_beveled_box(col, "LanternEaveTop1", (lx, ly, lz + 0.106), (0.184, 0.184, 0.018), dark_timber_mat, bevel_w=0.004, segs=2))
    objs.append(add_beveled_box(col, "LanternEaveTop2", (lx, ly, lz + 0.122), (0.136, 0.136, 0.018), dark_timber_mat, bevel_w=0.004, segs=2))
    objs.append(add_beveled_box(col, "LanternCapBot", (lx, ly, lz - 0.106), (0.166, 0.166, 0.020), dark_timber_mat, bevel_w=0.004, segs=2))
    # Crimson silk tassel hanging from bottom center
    bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=0.016, radius2=0.005, depth=0.088, location=(lx, ly, lz - 0.162))
    tassel = bpy.context.active_object
    tassel.name = "LanternTassel"
    link_only(tassel, col)
    set_smooth(tassel)
    tassel.data.materials.append(cord_red_mat)
    objs.append(tassel)


def build_table_env(col):
    objs = []

    # Warm antique solid wood desk (top surface z = 0)
    desk_bm = bmesh.new()
    dx, dy, dz = 1.9, 1.15, 0.055
    v_top = [
        desk_bm.verts.new((-dx, -dy, 0.0)),
        desk_bm.verts.new((dx, -dy, 0.0)),
        desk_bm.verts.new((dx, dy, 0.0)),
        desk_bm.verts.new((-dx, dy, 0.0)),
    ]
    v_bot = [
        desk_bm.verts.new((-dx, -dy, -dz)),
        desk_bm.verts.new((dx, -dy, -dz)),
        desk_bm.verts.new((dx, dy, -dz)),
        desk_bm.verts.new((-dx, dy, -dz)),
    ]
    uv_l = desk_bm.loops.layers.uv.new("UVMap")
    f_top = desk_bm.faces.new(v_top)
    for lp in f_top.loops:
        co = lp.vert.co
        lp[uv_l].uv = ((co.x + dx) * 0.72, (co.y + dy) * 0.72)
    for i in range(4):
        inext = (i + 1) % 4
        sf = desk_bm.faces.new((v_bot[i], v_bot[inext], v_top[inext], v_top[i]))
        for lp in sf.loops:
            lp[uv_l].uv = (lp.vert.co.x * 0.6, lp.vert.co.z * 2.0)
    desk_bm.faces.new(v_bot[::-1])
    bmesh.ops.recalc_face_normals(desk_bm, faces=desk_bm.faces)
    dmesh = bpy.data.meshes.new("AntiqueDesk_Mesh")
    desk_bm.to_mesh(dmesh)
    desk_bm.free()
    table = bpy.data.objects.new("AntiqueDesk", dmesh)
    link_only(table, col)
    set_smooth(table)
    table.data.materials.append(make_pbr_mat("Mat_AntiqueSolidWoodDesk", "desk", metallic=0.0, normal_strength=1.45, coat_weight=0.04, coat_rough=0.64))
    objs.append(table)

    # Woven slate-grey linen mat with subtle beveled edge
    mat_bm = bmesh.new()
    mx, my, mz = 0.28, 0.21, 0.0024
    cx, cy = 0.02, 0.05
    bmesh.ops.create_cube(mat_bm, size=1.0, matrix=Matrix.Translation((cx, cy, mz * 0.5)) @ Matrix.Diagonal((mx * 2, my * 2, mz, 1.0)))
    bmesh.ops.bevel(mat_bm, geom=[e for e in mat_bm.edges if any(v.co.z > mz * 0.5 for v in e.verts)], offset=0.0012, segments=2, affect="EDGES", clamp_overlap=True)
    bmesh.ops.recalc_face_normals(mat_bm, faces=mat_bm.faces)
    m_uv = mat_bm.loops.layers.uv.new("UVMap")
    for f in mat_bm.faces:
        for lp in f.loops:
            co = lp.vert.co
            lp[m_uv].uv = (max(0.0, min(1.0, (co.x - (cx - mx)) / (mx * 2))), max(0.0, min(1.0, (co.y - (cy - my)) / (my * 2))))
    mmesh = bpy.data.meshes.new("LinenMat_Mesh")
    mat_bm.to_mesh(mmesh)
    mat_bm.free()
    mat_obj = bpy.data.objects.new("LinenMat", mmesh)
    link_only(mat_obj, col)
    set_smooth(mat_obj)
    mat_obj.data.materials.append(make_pbr_mat("Mat_RoughLinen", "mat", metallic=0.04, normal_strength=1.15))
    objs.append(mat_obj)

    # High-poly Patterned Xuande Bronze Tripod Censer (宣德式纹饰三足铜香炉)
    censer_mat = make_pbr_mat("Mat_PatternedBronze", "censer", metallic=0.82, normal_strength=1.65, coat_weight=0.14, coat_rough=0.34)
    bronze_trim_mat = make_pbr_mat("Mat_AntiqueBronzeTrim", "brass", metallic=0.84, normal_strength=0.65, coat_weight=0.12, coat_rough=0.36)
    bezel_mat = create_simple_mat("Mat_LEDBezel", (0.04, 0.032, 0.026), roughness=0.26, coat=0.45)
    ash_mat = make_pbr_mat("Mat_IncenseAsh", "ash", metallic=0.0, normal_strength=1.15)
    screen_mat = create_simple_mat("Mat_LEDScreen", (0.03, 0.02, 0.015), roughness=0.18, emission_color=(1.0, 0.72, 0.28), emission_strength=1.2)
    hx, hy = 0.225, 0.145

    # 3 sculpted S-curve cabriole bronze tripod legs (乳足) resting firmly on z = 0
    for li in range(3):
        ang = math.radians(li * 120 + 90)
        ca, sa = math.cos(ang), math.sin(ang)
        leg_pts = [
            (Vector((hx + ca * 0.033, hy + sa * 0.033, 0.029)), 0.0112),
            (Vector((hx + ca * 0.039, hy + sa * 0.039, 0.021)), 0.0094),
            (Vector((hx + ca * 0.042, hy + sa * 0.042, 0.012)), 0.0076),
            (Vector((hx + ca * 0.039, hy + sa * 0.039, 0.004)), 0.0070),
            (Vector((hx + ca * 0.038, hy + sa * 0.038, 0.0005)), 0.0078),
        ]
        objs.append(add_swept_tube(col, f"Censer_Foot_{li}", leg_pts, cross_segs=18, mat=bronze_trim_mat))

    # 96x44 smooth Xuande cauldron profile mapped to censer_* carved relief PBR (u=0.5 faces -Y front!)
    profile = [
        (0.012, 0.019), (0.030, 0.020), (0.043, 0.023), (0.052, 0.030),
        (0.057, 0.040), (0.0585, 0.050), (0.0572, 0.060), (0.052, 0.068),
        (0.046, 0.074), (0.0445, 0.078), (0.049, 0.083), (0.0535, 0.087),
        (0.0518, 0.0905), (0.047, 0.0905), (0.043, 0.0885), (0.041, 0.084),
        (0.040, 0.074), (0.012, 0.072),
    ]
    objs.append(add_lathe_mesh(col, "Censer_Body", (hx, hy, 0.0), profile, segs=96, mat=censer_mat, cap_bot=True, cap_top=False, u_offset=0.5, v_flip=False))

    # 2 sculpted ribbed arched bridge ears (冲天桥耳)
    for ei, sx in enumerate((-1, 1)):
        ear_pts = []
        for s in range(17):
            t = s / 16.0
            ang = math.radians(-18 + t * 216)
            ex = hx + sx * (0.046 + 0.0115 * math.sin(ang * 0.85))
            ez = 0.0835 + 0.021 * math.sin(t * math.pi)
            ear_pts.append((Vector((ex, hy, ez)), 0.0046 if 0.15 < t < 0.85 else 0.0058))
        objs.append(add_swept_tube(col, f"Censer_Ear_{ei}", ear_pts, cross_segs=14, mat=bronze_trim_mat, flat_scale=1.35))

    # Molded concentrically rippled pale-grey incense ash mound
    ash_prof = []
    for ai in range(18):
        t = ai / 17.0
        r = 0.0405 * (1.0 - t)
        ripple = 0.0008 * math.sin(t * 14.0 * math.pi) * (1.0 - t)
        z = 0.0715 + 0.0075 * math.cos(t * math.pi * 0.5) + ripple
        ash_prof.append((max(0.0005, r), z))
    objs.append(add_lathe_mesh(col, "Censer_Ash", (hx, hy, 0.0), ash_prof, segs=48, mat=ash_mat, cap_bot=False, cap_top=True))

    # Beveled bronze LED bezel + live LED digital clock screen (exact name Censer_LEDScreen)
    bezel = add_beveled_box(col, "Censer_LEDBezel", (hx, hy - 0.057, 0.050), (0.062, 0.010, 0.028), bezel_mat, bevel_w=0.0020, segs=2, rot=(math.radians(-6), 0.0, 0.0))
    objs.append(bezel)
    led_screen = add_facing_quad(col, "Censer_LEDScreen", (hx, hy - 0.0628, 0.0505), 0.055, 0.023, screen_mat, tilt_x_rad=math.radians(-6))
    objs.append(led_screen)

    # Front beveled rosewood Date Paperweight (镇纸) w/ inlaid brass end-caps
    px, py = 0.225, 0.028
    pw_w, pw_d, pw_h = 0.168, 0.038, 0.020
    pw_wood = make_pbr_mat("Mat_PaperweightWood", "timber", metallic=0.0, normal_strength=1.0, coat_weight=0.14, coat_rough=0.42)
    pw_brass = make_pbr_mat("Mat_PaperweightBrass", "brass", metallic=0.88, normal_strength=0.40)
    objs.append(add_beveled_box(col, "Paperweight_Body", (px, py, 0.010), (pw_w, pw_d, pw_h), pw_wood, bevel_w=0.0025, segs=2))
    for sx in (-1, 1):
        objs.append(add_beveled_box(col, f"Paperweight_Cap_{sx}", (px + sx * (pw_w * 0.5 + 0.001), py, 0.010), (0.005, pw_d + 0.001, pw_h + 0.001), pw_brass, bevel_w=0.0012, segs=1))
    pw_screen_mat = create_simple_mat("Mat_PaperweightDate", (0.14, 0.08, 0.05), roughness=0.55)
    pw_screen = add_facing_quad(col, "Paperweight_DateScreen", (px, py - 0.006, 0.022), 0.158, 0.036, pw_screen_mat, tilt_x_rad=math.radians(-64))
    objs.append(pw_screen)

    build_ancient_cottage_room(col, objs)
    return objs


def build_jiaobei(col):
    """High-poly two-face traditional temple Jiaobei (博杯):
      - Material 0 (Mat_JiaobeiBack): curved convex dome (deep lacquered mahogany / zitan)
      - Material 1 (Mat_JiaobeiFlat): flat split inner face (warm honey bamboo-root cross-section)
    """
    bm = bmesh.new()
    segs = 48
    arc_steps = 16
    half_len = 0.036
    dome_rings = []
    flat_left = []
    flat_right = []

    for i in range(segs + 1):
        u = (i / segs) * 2.0 - 1.0
        x = u * half_len
        arc_y = 0.0125 * (1.0 - u * u)
        taper = math.sqrt(max(0.0, 1.0 - u * u))
        w = max(0.0022, 0.0135 * taper)
        h = max(0.0022, 0.0155 * taper)
        ring = []
        # Convex dome arc from front edge (ang=0) over top crest (ang=pi/2) to back edge (ang=pi)
        for p in range(arc_steps + 1):
            ang = (p / arc_steps) * math.pi
            py = arc_y + w * math.cos(ang) * 0.90
            pz = h * math.sin(ang)
            # Subtle lip chamfer right at the split base
            if p == 0 or p == arc_steps:
                pz = 0.0004
            ring.append(bm.verts.new((x, py, pz)))
        dome_rings.append(ring)
        flat_left.append(ring[0])
        flat_right.append(ring[-1])

    uv_l = bm.loops.layers.uv.new("UVMap")
    # Convex dome faces (material 0: deep lacquered mahogany)
    for i in range(segs):
        u0 = i / segs
        u1 = (i + 1) / segs
        for p in range(arc_steps):
            v0 = p / arc_steps
            v1 = (p + 1) / arc_steps
            f = bm.faces.new((dome_rings[i][p], dome_rings[i + 1][p], dome_rings[i + 1][p + 1], dome_rings[i][p + 1]))
            f.material_index = 0
            for lp, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                lp[uv_l].uv = uv

    # Flat split inner face quads (material 1: warm honey bamboo-root cross-section, facing -Z)
    for i in range(segs):
        f = bm.faces.new((flat_left[i + 1], flat_left[i], flat_right[i], flat_right[i + 1]))
        f.material_index = 1
        for lp in f.loops:
            co = lp.vert.co
            lp[uv_l].uv = (max(0.0, min(1.0, (co.x / (half_len * 2.1)) + 0.5)), max(0.0, min(1.0, (co.y / 0.036) + 0.35)))

    # End caps (material 0)
    f0 = bm.faces.new(dome_rings[0][::-1])
    f0.material_index = 0
    for lp in f0.loops:
        lp[uv_l].uv = (0.05, 0.5)
    f1 = bm.faces.new(dome_rings[-1])
    f1.material_index = 0
    for lp in f1.loops:
        lp[uv_l].uv = (0.95, 0.5)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("Jiaobei_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    jb = bpy.data.objects.new("Jiaobei", mesh)
    link_only(jb, col)
    for poly in mesh.polygons:
        poly.use_smooth = poly.material_index == 0
    jb.data.materials.append(make_pbr_mat("Mat_JiaobeiBack", "jiaobei_back", metallic=0.0, normal_strength=1.45, coat_weight=0.32, coat_rough=0.22))
    jb.data.materials.append(make_pbr_mat("Mat_JiaobeiFlat", "jiaobei_flat", metallic=0.0, normal_strength=1.35, coat_weight=0.06, coat_rough=0.52))
    return jb


def _collect_hierarchy(objs):
    seen = set()
    out = []
    def visit(o):
        if o.name in seen:
            return
        seen.add(o.name)
        out.append(o)
        for ch in o.children:
            visit(ch)
    for obj in objs:
        visit(obj)
    return out


def export_glb(objs, filepath):
    bpy.ops.object.select_all(action="DESELECT")
    full = _collect_hierarchy(objs)
    for o in full:
        if o.type in ("MESH", "EMPTY"):
            o.select_set(True)
    bpy.context.view_layer.objects.active = [o for o in full if o.type == "MESH"][0]
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        use_selection=True,
        export_format="GLB",
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_image_quality=88,
        export_apply=True,
    )


def render_preview(stick_proto):
    col_prev = make_collection("PreviewSticks")
    rng = random.Random(77)
    temp_sticks = []
    for i in range(44):
        dup = stick_proto.copy()
        dup.data = stick_proto.data
        dup.hide_render = False
        link_only(dup, col_prev)
        ang = rng.uniform(0, 2 * math.pi)
        rad = rng.uniform(0.005, 0.034)
        dup.location = (rad * math.cos(ang), rad * math.sin(ang), 0.165 + rng.uniform(-0.006, 0.015))
        tilt = rng.uniform(0.03, 0.13)
        dup.rotation_euler = (tilt * math.sin(ang), -tilt * math.cos(ang), rng.uniform(0, 2 * math.pi))
        temp_sticks.append(dup)

    world = bpy.data.worlds.new("StudyWorld")
    bpy.context.scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    if os.path.exists(HDRI_PATH):
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(HDRI_PATH, check_existing=True)
        nt.links.new(env.outputs["Color"], bg.inputs["Color"])
        bg.inputs["Strength"].default_value = 0.65
    else:
        bg.inputs["Color"].default_value = (0.068, 0.052, 0.038, 1.0)
        bg.inputs["Strength"].default_value = 1.0
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    key_data = bpy.data.lights.new("KeyLight", type="AREA")
    key_data.energy = 28.0
    key_data.color = (1.0, 0.88, 0.72)
    key_data.size = 0.68
    key = bpy.data.objects.new("KeyLight", key_data)
    key.location = (0.62, -0.52, 0.70)
    bpy.context.scene.collection.objects.link(key)
    key.rotation_euler = (Vector((0.0, 0.0, 0.12)) - key.location).to_track_quat("-Z", "Y").to_euler()

    d = 0.74
    ang10 = math.radians(10.0)
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 42.0
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    cam.location = (0.0, -d * math.cos(ang10), 0.140 + d * math.sin(ang10))
    target = Vector((0.0, 0.0, 0.140))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam

    scene = bpy.context.scene
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.filepath = PREVIEW_PATH
    scene.cycles.samples = 36
    bpy.ops.render.render(write_still=True)

    bpy.ops.wm.save_as_mainfile(filepath=SOURCE_BLEND)
    for d_obj in temp_sticks:
        bpy.data.objects.remove(d_obj, do_unlink=True)


def main():
    clear_scene()
    configure_cycles(samples=36)

    if "--stick-only" in sys.argv:
        col_stick = make_collection("StickProto")
        stick_obj = build_stick(col_stick)
        stick_obj.data.calc_loop_triangles()
        print(f"  [Stick-only] triangles={len(stick_obj.data.loop_triangles):,}")
        export_glb([stick_obj], os.path.join(MODELS_DIR, "stick.glb"))
        print("Exported upgraded stick.glb cleanly.")
        return

    col_qt = make_collection("QianTong")
    col_stick = make_collection("StickProto")
    col_env = make_collection("TableEnv")
    col_jb = make_collection("Jiaobei")

    qt_objs = build_qiantong(col_qt)
    stick_obj = build_stick(col_stick)
    env_objs = build_table_env(col_env)
    jb_obj = build_jiaobei(col_jb)

    total_tris = 0
    for grp_name, grp in [("QianTong", qt_objs), ("Stick", [stick_obj]), ("TableEnv", env_objs), ("Jiaobei", [jb_obj])]:
        full = _collect_hierarchy(grp)
        tris = 0
        for o in full:
            if o.type == "MESH":
                o.data.calc_loop_triangles()
                tris += len(o.data.loop_triangles)
        total_tris += tris
        print(f"  [{grp_name}] meshes={sum(1 for o in full if o.type=='MESH')} triangles={tris:,}")
    print(f"Total scene triangles: {total_tris:,}")

    export_glb(qt_objs, os.path.join(MODELS_DIR, "qiantong.glb"))
    export_glb([stick_obj], os.path.join(MODELS_DIR, "stick.glb"))
    export_glb(env_objs, os.path.join(MODELS_DIR, "table_env.glb"))
    export_glb([jb_obj], os.path.join(MODELS_DIR, "jiaobei.glb"))

    stick_obj.hide_render = True
    render_preview(stick_obj)
    print("Blender v6 high-poly traditional craft assets built successfully.")


if __name__ == "__main__":
    main()
