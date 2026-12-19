#!/usr/bin/env python3
"""
Ephemeris Cycle 11 — Reproducible Blender 4.5 LTS Universe 647 Diorama Builder.

Builds the canonical Death's End (Liu Cixin) Pocket Universe 647 pastoral sanctuary
as a 2-primitive Draco-compressed WebP PBR GLB (`public/models/pocket_universe_647.glb`, <= 420 KB):
  1. organic_landscape       — smooth-shaded 44x44 floating 1 km² pastoral island with
                               winding pebble brook, tilled black-earth furrows, golden
                               wheat field, stepping stones, multi-lobe branching deciduous
                               orchard trees, and ecosphere aquatic pebbles/ribbons.
  2. architectural_sanctuary — 35° angle-sharp whitewashed European stucco cottage with
                               pitched slate gable roof, ridge cap, exposed timber rafters,
                               recessed shuttered glowing windows, stone chimney, timber
                               veranda, arched wooden footbridge with balustrade, pasture
                               fence, carved matte-obsidian & antique-brass Gate/Door, and
                               turned pedestal for the 5-kg sealed crystal ecosphere.

Features a 1024x1024 semantic 4x4 PBR atlas (UV0) paired with real Blender Cycles baked
Ambient Occlusion (UV1) for crisp contact shadows under eaves, trees, bridge, and Gate.

Usage:
  blender --background --python scripts/build-pocket647-blender.py
"""

import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS_DIR = os.path.join(REPO_ROOT, "public", "models")
ATLAS_DIR = "/tmp/ephemeris_pocket647_atlas_c11"
os.makedirs(ATLAS_DIR, exist_ok=True)
os.makedirs(MODELS_DIR, exist_ok=True)

ATLAS_SIZE = 1024
AO_BAKE_SIZE = 384

# Semantic 4x4 tile UV lookup (col, row) where row 0 is top of image (v near 1 in Blender)
TILES = {
    "meadow":   (0, 0),
    "soil":     (1, 0),
    "wheat":    (2, 0),
    "bedrock":  (3, 0),
    "stucco":   (0, 1),
    "slate":    (1, 1),
    "timber":   (2, 1),
    "stone":    (3, 1),
    "foliage":  (0, 2),
    "foliage2": (1, 2),
    "bark":     (2, 2),
    "obsidian": (3, 2),
    "brass":    (0, 3),
    "window":   (1, 3),
    "brook":    (2, 3),
    "aquatic":  (3, 3),
}


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for backend in ("OPTIX", "CUDA", "NONE"):
        try:
            prefs.compute_device_type = backend
            prefs.get_devices()
            if backend != "NONE" and any(d.type == backend for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == backend
                scene.cycles.device = "GPU"
                break
        except Exception:
            continue
    scene.cycles.samples = 16
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass


def set_tile_uvs(bm, faces, tile_name):
    col, row = TILES[tile_name]
    uv_layer = bm.loops.layers.uv.verify()
    pad = 0.014
    u0 = col * 0.25 + pad
    u1 = (col + 1) * 0.25 - pad
    v1 = 1.0 - (row * 0.25 + pad)
    v0 = 1.0 - ((row + 1) * 0.25 - pad)
    for f in faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                su, sv = (co.x * 0.48 + 0.5) % 1.0, (co.y * 0.48 + 0.5) % 1.0
            elif ax >= ay:
                su, sv = (co.y * 0.85 + 0.5) % 1.0, (co.z * 0.85 + 0.5) % 1.0
            else:
                su, sv = (co.x * 0.85 + 0.5) % 1.0, (co.z * 0.85 + 0.5) % 1.0
            loop[uv_layer].uv = (u0 + su * (u1 - u0), v0 + sv * (v1 - v0))


def generate_atlas(size=ATLAS_SIZE):
    rng = np.random.default_rng(647202611)
    ts = size // 4
    albedo = np.zeros((size, size, 3), dtype=np.float32)
    rough = np.full((size, size), 0.78, dtype=np.float32)
    metal = np.zeros((size, size), dtype=np.float32)
    height = np.zeros((size, size), dtype=np.float32)
    emissive = np.zeros((size, size, 3), dtype=np.float32)

    yy, xx = np.mgrid[0:ts, 0:ts].astype(np.float32)
    noise_lo = np.sin(xx * 0.07 + np.cos(yy * 0.06) * 2.1) * np.cos(yy * 0.08)
    noise_base = rng.normal(0.0, 1.0, (ts, ts)).astype(np.float32)
    # Mild box-blur for organic micro-clumping
    noise_soft = (
        noise_base
        + np.roll(noise_base, 1, axis=0)
        + np.roll(noise_base, -1, axis=0)
        + np.roll(noise_base, 1, axis=1)
        + np.roll(noise_base, -1, axis=1)
    ) / 5.0

    def place(name, rgb, r_val, m_val=0.0, h_pat=None, em=None):
        c, r = TILES[name]
        x0, x1 = c * ts, (c + 1) * ts
        y0, y1 = r * ts, (r + 1) * ts
        albedo[y0:y1, x0:x1] = np.clip(rgb, 0.01, 0.96)
        rough[y0:y1, x0:x1] = np.clip(r_val, 0.05, 0.98)
        metal[y0:y1, x0:x1] = np.clip(m_val, 0.0, 1.0)
        if h_pat is not None:
            height[y0:y1, x0:x1] = h_pat
        if em is not None:
            emissive[y0:y1, x0:x1] = np.clip(em, 0.0, 1.0)

    # Meadow grass — lush pastoral olive-emerald clover variation + fine grass blades
    blades = np.sin(xx * 0.45 + yy * 0.12) * 0.018 + noise_soft * 0.036 + noise_lo * 0.032
    place(
        "meadow",
        np.stack([0.21 + blades * 0.72, 0.43 + blades, 0.14 + blades * 0.42], axis=-1),
        0.90 + noise_soft * 0.04,
        0.0,
        blades * 3.0,
    )
    # Tilled dark loam earth furrows
    furrow = np.sin(yy * 0.28)
    s_var = noise_soft * 0.028 + furrow * 0.034
    place(
        "soil",
        np.stack([0.14 + s_var * 0.8, 0.095 + s_var * 0.65, 0.062 + s_var * 0.5], axis=-1),
        0.95,
        0.0,
        furrow * 0.75 + noise_soft * 0.25,
    )
    # Golden ripening wheat rows
    w_row = np.sin(xx * 0.24 + np.sin(yy * 0.05) * 0.8)
    w_var = noise_soft * 0.042 + w_row * 0.062
    place(
        "wheat",
        np.stack([0.76 + w_var, 0.59 + w_var * 0.85, 0.20 + w_var * 0.35], axis=-1),
        0.84,
        0.0,
        w_row * 0.65 + noise_soft * 0.22,
    )
    # Dark basaltic floating-island bedrock underside
    b_var = noise_lo * 0.045 + noise_soft * 0.035
    place(
        "bedrock",
        np.stack([0.11 + b_var, 0.125 + b_var, 0.155 + b_var], axis=-1),
        0.92,
        0.06,
        b_var * 4.0,
    )
    # Warm whitewashed European lime-plaster stucco
    st_var = noise_soft * 0.024 + noise_lo * 0.016
    place(
        "stucco",
        np.stack([0.85 + st_var, 0.81 + st_var, 0.73 + st_var], axis=-1),
        0.87,
        0.0,
        noise_soft * 0.45,
    )
    # Overlapping dark-slate roof shingles
    sh_row = (yy // 22).astype(np.int32)
    sh_x = (xx + (sh_row % 2) * 18) % 36
    sh_y = yy % 22
    sh_seam = (sh_x < 2) | (sh_y < 2)
    sh_grad = (sh_y / 22.0) * 0.04
    sl_base = np.where(sh_seam, -0.075, sh_grad + noise_soft * 0.024)
    place(
        "slate",
        np.stack([0.17 + sl_base, 0.21 + sl_base, 0.26 + sl_base], axis=-1),
        np.where(sh_seam, 0.86, 0.60 + noise_soft * 0.05),
        0.10,
        np.where(sh_seam, -0.65, sh_grad * 8.0),
    )
    # Warm weathered oak timber planks with plank seams
    plank_seam = (yy % 32) < 2
    t_grain = np.sin(yy * 0.38 + np.sin(xx * 0.05) * 2.1) * 0.042 + noise_soft * 0.025
    t_base = np.where(plank_seam, -0.10, t_grain)
    place(
        "timber",
        np.stack([0.40 + t_base, 0.24 + t_base * 0.7, 0.12 + t_base * 0.45], axis=-1),
        np.where(plank_seam, 0.92, 0.78),
        0.0,
        np.where(plank_seam, -0.55, t_grain * 2.2),
    )
    # Dressed masonry fieldstone
    st_row = (yy // 28).astype(np.int32)
    st_x = (xx + (st_row % 2) * 22) % 44
    st_y = yy % 28
    st_mortar = (st_x < 3) | (st_y < 3)
    stp = np.where(st_mortar, -0.12, noise_soft * 0.05 + noise_lo * 0.03)
    place(
        "stone",
        np.stack([0.52 + stp, 0.49 + stp, 0.44 + stp], axis=-1),
        0.91,
        0.0,
        np.where(st_mortar, -0.65, noise_soft * 0.9),
    )
    # Layered leafy orchard foliage (deep olive & sunlit golden-green)
    leaf = np.sin(xx * 0.22 + noise_lo) * np.sin(yy * 0.20) * 0.055 + noise_soft * 0.045
    place(
        "foliage",
        np.stack([0.15 + leaf * 0.7, 0.38 + leaf, 0.11 + leaf * 0.4], axis=-1),
        0.86,
        0.0,
        leaf * 3.0,
    )
    place(
        "foliage2",
        np.stack([0.26 + leaf * 0.85, 0.48 + leaf, 0.13 + leaf * 0.45], axis=-1),
        0.84,
        0.0,
        leaf * 3.0,
    )
    # Furrowed oak bark
    bk = np.sin(xx * 0.34 + np.sin(yy * 0.08) * 1.4) * 0.045 + noise_soft * 0.032
    place(
        "bark",
        np.stack([0.22 + bk, 0.145 + bk * 0.7, 0.09 + bk * 0.5], axis=-1),
        0.93,
        0.0,
        bk * 3.2,
    )
    # Brushed matte-black obsidian/titanium Gate monolith
    ob_g = np.sin(yy * 0.65) * 0.006 + noise_soft * 0.010
    place(
        "obsidian",
        np.stack([0.065 + ob_g, 0.08 + ob_g, 0.105 + ob_g], axis=-1),
        0.24 + noise_soft * 0.03,
        0.90,
        ob_g * 0.6,
    )
    # Brushed antique brass trim
    br = np.sin(xx * 0.55) * 0.012 + noise_soft * 0.014
    place(
        "brass",
        np.stack([0.80 + br, 0.60 + br * 0.8, 0.24 + br * 0.4], axis=-1),
        0.26,
        0.92,
        br * 0.5,
    )
    # Warm sunlit leaded cottage window glow
    mullion = (np.abs(xx - ts * 0.5) < 7) | (np.abs(yy - ts * 0.5) < 7) | (xx < 9) | (xx > ts - 9) | (yy < 9) | (yy > ts - 9)
    win_rgb = np.where(
        mullion[..., None],
        np.array([0.20, 0.13, 0.08], dtype=np.float32),
        np.array([1.0, 0.78, 0.38], dtype=np.float32),
    )
    win_em = np.where(
        mullion[..., None],
        np.array([0.0, 0.0, 0.0], dtype=np.float32),
        np.array([1.0, 0.72, 0.30], dtype=np.float32),
    )
    place("window", win_rgb, 0.14, 0.06, np.where(mullion, 0.45, -0.15), em=win_em)
    # Riverbed cobbles & wet sand
    peb = np.sin(xx * 0.24) * np.cos(yy * 0.22) * 0.05 + noise_soft * 0.035
    place(
        "brook",
        np.stack([0.15 + peb, 0.28 + peb, 0.32 + peb], axis=-1),
        0.38,
        0.04,
        peb * 1.8,
    )
    # Aquatic Vallisneria leaves
    aq = np.sin(yy * 0.24) * 0.04 + noise_soft * 0.025
    place(
        "aquatic",
        np.stack([0.17 + aq * 0.6, 0.62 + aq, 0.30 + aq * 0.6], axis=-1),
        0.46,
        0.0,
        aq * 1.4,
    )

    dx = np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)
    dy = np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
    nz = np.ones_like(height) * 0.52
    nx, ny = -dx * 0.92, dy * 0.92
    norm_len = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    normal_rgb = np.stack([
        (nx / norm_len) * 0.5 + 0.5,
        (ny / norm_len) * 0.5 + 0.5,
        (nz / norm_len) * 0.5 + 0.5,
    ], axis=-1)

    rm_rgb = np.stack([np.ones_like(rough), rough, metal], axis=-1)

    def save_png(arr, path):
        h, w = arr.shape[:2]
        img = bpy.data.images.new(os.path.basename(path), width=w, height=h, alpha=False)
        rgba = np.ones((h, w, 4), dtype=np.float32)
        rgba[:, :, :3] = np.clip(np.flipud(arr), 0.0, 1.0)
        img.pixels.foreach_set(rgba.ravel())
        img.filepath_raw = path
        img.file_format = "PNG"
        img.save()
        bpy.data.images.remove(img)
        return path

    return {
        "albedo": save_png(albedo, os.path.join(ATLAS_DIR, "albedo.png")),
        "rm": save_png(rm_rgb, os.path.join(ATLAS_DIR, "rm.png")),
        "normal": save_png(normal_rgb, os.path.join(ATLAS_DIR, "normal.png")),
        "emissive": save_png(emissive, os.path.join(ATLAS_DIR, "emissive.png")),
    }


def make_atlas_material(name, atlas_paths):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Emission Strength"].default_value = 1.55
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    uv0 = nt.nodes.new("ShaderNodeUVMap")
    uv0.uv_map = "UVMap"

    def load_img(path, colorspace):
        im = bpy.data.images.load(path, check_existing=True)
        im.colorspace_settings.name = colorspace
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = im
        nt.links.new(uv0.outputs["UV"], node.inputs["Vector"])
        return node

    t_alb = load_img(atlas_paths["albedo"], "sRGB")
    t_rm = load_img(atlas_paths["rm"], "Non-Color")
    t_nrm = load_img(atlas_paths["normal"], "Non-Color")
    t_em = load_img(atlas_paths["emissive"], "sRGB")

    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(t_rm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(t_alb.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.inputs["Strength"].default_value = 0.78
    nt.links.new(t_nrm.outputs["Color"], nrm_node.inputs["Color"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(t_em.outputs["Color"], bsdf.inputs["Emission Color"])
    return mat


def bake_cycles_ao_on_uv1(obj, mat, res=AO_BAKE_SIZE):
    """Create non-overlapping UV1 (`UVMap_AO`), bake real Cycles Ambient Occlusion, and wire to glTF Occlusion."""
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    uv_ao = obj.data.uv_layers.new(name="UVMap_AO")
    obj.data.uv_layers.active = uv_ao
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.008)
    bpy.ops.object.mode_set(mode="OBJECT")

    nt = mat.node_tree
    ao_img = bpy.data.images.new(f"{obj.name}_cycles_ao", width=res, height=res)
    ao_img.colorspace_settings.name = "Non-Color"
    uv1_node = nt.nodes.new("ShaderNodeUVMap")
    uv1_node.uv_map = "UVMap_AO"
    ao_tex = nt.nodes.new("ShaderNodeTexImage")
    ao_tex.image = ao_img
    nt.links.new(uv1_node.outputs["UV"], ao_tex.inputs["Vector"])

    # Make AO texture active target for Cycles bake
    for n in nt.nodes:
        n.select = False
    ao_tex.select = True
    nt.nodes.active = ao_tex

    scene = bpy.context.scene
    scene.render.bake.margin = 4
    scene.render.bake.use_clear = True
    scene.render.bake.target = "IMAGE_TEXTURES"
    bpy.ops.object.bake(type="AO")
    ao_tex.select = False

    # Restore primary UV layer as render/default UV0 while keeping UV1 bound to AO
    obj.data.uv_layers.active = obj.data.uv_layers["UVMap"]

    if "glTF Material Output" not in bpy.data.node_groups:
        ng = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        ng.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    ao_node = nt.nodes.new("ShaderNodeGroup")
    ao_node.node_tree = bpy.data.node_groups["glTF Material Output"]
    nt.links.new(ao_tex.outputs["Color"], ao_node.inputs["Occlusion"])


def island_height(x, y):
    """Smooth terrain elevation in Blender Z-up space (exports to Three.js Y-up: (x, z, -y))."""
    hill = 0.11 * math.exp(-((x + 0.52) ** 2 + (y - 0.52) ** 2) / 0.65)
    hill += 0.06 * math.exp(-((x - 0.62) ** 2 + (y - 0.48) ** 2) / 0.55)
    yard_flat = math.exp(-((x + 0.45) ** 2 + (y - 0.22) ** 2) / 0.22)
    gate_flat = math.exp(-(x ** 2 + (y - 0.65) ** 2) / 0.18)
    h = hill * (1.0 - 0.75 * yard_flat) * (1.0 - 0.85 * gate_flat)
    brook_cx = 0.18 * math.sin(y * 2.1 + 0.4) - 0.06
    dist_b = abs(x - brook_cx)
    if dist_b < 0.20:
        t = dist_b / 0.20
        h -= 0.082 * (1.0 - t * t)
    edge = max(abs(x), abs(y))
    if edge > 1.05:
        h -= (edge - 1.05) * 0.22
    return h


def add_bm_box(bm, center, size, tile_name, rot=(0, 0, 0), bevel=0.0):
    mat = Matrix.Translation(Vector(center))
    mat = mat @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
    mat = mat @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    verts = res["verts"]
    if bevel > 0.0:
        edges = list({e for v in verts if v.is_valid for e in v.link_edges})
        bv = bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)
        verts = [v for v in (list(verts) + list(bv.get("verts", []))) if v.is_valid]
    faces = list({f for v in verts if v.is_valid for f in v.link_faces if f.is_valid})
    bm.normal_update()
    set_tile_uvs(bm, faces, tile_name)
    return faces


def add_bm_cyl(bm, center, r1, r2, depth, segs, tile_name, rot=(0, 0, 0)):
    mat = Matrix.Translation(Vector(center))
    mat = mat @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
    res = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth, matrix=mat
    )
    verts = res["verts"]
    faces = list({f for v in verts for f in v.link_faces})
    bm.normal_update()
    set_tile_uvs(bm, faces, tile_name)
    return faces


def add_bm_sphere(bm, center, scale_xyz, segs, rings, tile_name, jitter=0.0, seed=0):
    mat = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((scale_xyz[0], scale_xyz[1], scale_xyz[2], 1.0))
    res = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0, matrix=mat)
    verts = res["verts"]
    if jitter > 0.0:
        cx, cy, cz = center
        for v in verts:
            dx, dy, dz = v.co.x - cx, v.co.y - cy, v.co.z - cz
            w = 1.0 + jitter * math.sin(dx * 36.0 + seed * 1.7) * math.cos(dy * 31.0 - dz * 29.0 + seed)
            v.co.x = cx + dx * w
            v.co.y = cy + dy * w
            v.co.z = cz + dz * w
    faces = list({f for v in verts for f in v.link_faces})
    bm.normal_update()
    set_tile_uvs(bm, faces, tile_name)
    return faces


def finalize_object(name, bm, mat, smooth_angle_deg=None):
    mesh = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    # Rename default UV to UVMap explicitly
    if mesh.uv_layers:
        mesh.uv_layers[0].name = "UVMap"
    for p in mesh.polygons:
        p.use_smooth = True
    if smooth_angle_deg is not None:
        mesh.set_sharp_from_angle(angle=math.radians(smooth_angle_deg))
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    if smooth_angle_deg is not None:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        try:
            wn = obj.modifiers.new(name="WeightedNormal", type="WEIGHTED_NORMAL")
            wn.keep_sharp = True
            bpy.ops.object.modifier_apply(modifier=wn.name)
        except Exception:
            pass
    return obj


def build_organic_landscape(mat):
    """Combined smooth-shaded floating pastoral terrain, orchard trees, brook rocks, & ecosphere flora."""
    bm = bmesh.new()
    n = 44
    half = 1.22
    top_grid = []
    for iy in range(n + 1):
        row = []
        y = -half + (2.0 * half) * (iy / n)
        for ix in range(n + 1):
            x = -half + (2.0 * half) * (ix / n)
            cx = max(abs(x) - 0.92, 0.0)
            cy = max(abs(y) - 0.92, 0.0)
            corner_pull = math.hypot(cx, cy)
            px, py = x, y
            if corner_pull > 0.30:
                s = 0.30 / corner_pull
                px = math.copysign(0.92 + cx * s, x)
                py = math.copysign(0.92 + cy * s, y)
            z = island_height(px, py)
            row.append(bm.verts.new((px, py, z)))
        top_grid.append(row)

    for iy in range(n):
        for ix in range(n):
            v00 = top_grid[iy][ix]
            v10 = top_grid[iy][ix + 1]
            v11 = top_grid[iy + 1][ix + 1]
            v01 = top_grid[iy + 1][ix]
            f = bm.faces.new((v00, v10, v11, v01))
            cx = (v00.co.x + v11.co.x) * 0.5
            cy = (v00.co.y + v11.co.y) * 0.5
            brook_cx = 0.18 * math.sin(cy * 2.1 + 0.4) - 0.06
            if abs(cx - brook_cx) < 0.155:
                tile = "brook"
            elif 0.28 < cx < 0.92 and -0.82 < cy < -0.18:
                tile = "wheat"
            elif -0.94 < cx < -0.26 and -0.84 < cy < -0.20:
                tile = "soil"
            else:
                tile = "meadow"
            bm.normal_update()
            set_tile_uvs(bm, [f], tile)

    # Sculpted rocky underside tapering into floating-island crags
    ring_perim = (
        [top_grid[0][ix] for ix in range(n)]
        + [top_grid[iy][n] for iy in range(n)]
        + [top_grid[n][ix] for ix in range(n, 0, -1)]
        + [top_grid[iy][0] for iy in range(n, 0, -1)]
    )
    mid_ring = []
    low_ring = []
    for v in ring_perim:
        depth = 0.15 + 0.045 * math.sin(v.co.x * 4.5 + v.co.y * 3.8)
        mid_ring.append(bm.verts.new((v.co.x * 0.90, v.co.y * 0.90, -depth)))
        low_ring.append(bm.verts.new((v.co.x * 0.52, v.co.y * 0.52, -depth * 2.1 - 0.06)))
    bot_center = bm.verts.new((0.0, 0.0, -0.48))

    plen = len(ring_perim)
    rock_faces = []
    for i in range(plen):
        j = (i + 1) % plen
        rock_faces.append(bm.faces.new((ring_perim[i], mid_ring[i], mid_ring[j], ring_perim[j])))
        rock_faces.append(bm.faces.new((mid_ring[i], low_ring[i], low_ring[j], mid_ring[j])))
        rock_faces.append(bm.faces.new((low_ring[i], bot_center, low_ring[j])))
    bm.normal_update()
    set_tile_uvs(bm, rock_faces, "bedrock")

    # Riverbank moss-rounded boulders lining the winding brook
    for k in range(16):
        by = -0.92 + k * 0.125
        bcx = 0.18 * math.sin(by * 2.1 + 0.4) - 0.06
        side = -1 if k % 2 == 0 else 1
        bx = bcx + side * (0.145 + 0.025 * math.sin(k * 2.3))
        if abs(by + 0.02) < 0.14:
            continue
        bz = island_height(bx, by) + 0.012
        r = 0.026 + 0.012 * (k % 3)
        add_bm_sphere(bm, (bx, by, bz), (r * 1.25, r * 0.95, r * 0.68), 8, 6, "stone", jitter=0.16, seed=k)

    # Organic branching deciduous orchard trees (6–7 clustered bumpy foliage crowns per tree)
    trees = [
        (-0.88, 0.56, 0.30, "foliage"),
        (-0.74, 0.72, 0.24, "foliage2"),
        (-0.18, 0.62, 0.21, "foliage"),
        (0.68, 0.56, 0.28, "foliage2"),
        (0.84, 0.22, 0.23, "foliage"),
        (0.42, -0.18, 0.20, "foliage2"),
        (-0.92, -0.02, 0.21, "foliage2"),
    ]
    for ti, (tx, ty, h, f_tile) in enumerate(trees):
        gz = island_height(tx, ty) - 0.012
        # Flared root base + tapered trunk + 2 angled primary boughs
        add_bm_cyl(bm, (tx, ty, gz + h * 0.12), 0.038, 0.024, h * 0.24, 8, "bark")
        add_bm_cyl(bm, (tx, ty, gz + h * 0.42), 0.024, 0.014, h * 0.52, 8, "bark")
        for bi, (ba, tilt) in enumerate(((ti * 1.3, 0.42), (ti * 1.3 + 2.5, 0.38))):
            bx = tx + math.cos(ba) * h * 0.14
            by = ty + math.sin(ba) * h * 0.14
            add_bm_cyl(bm, (bx, by, gz + h * 0.60), 0.013, 0.007, h * 0.28, 6, "bark", rot=(tilt * math.sin(ba), -tilt * math.cos(ba), 0))
        # Clustered multi-lobe canopy with organic jitter
        cr = h * 0.38
        alt_tile = "foliage" if f_tile == "foliage2" else "foliage2"
        lobes = [
            (0.0, 0.0, 0.86, 1.0, 0.94, 0.78, f_tile),
            (0.50, 0.20, 0.72, 0.72, 0.68, 0.58, alt_tile),
            (-0.46, -0.22, 0.70, 0.66, 0.64, 0.55, f_tile),
            (-0.22, 0.44, 0.76, 0.64, 0.60, 0.54, alt_tile),
            (0.24, -0.40, 0.74, 0.60, 0.58, 0.52, f_tile),
            (0.06, 0.05, 1.04, 0.58, 0.54, 0.48, alt_tile),
        ]
        for li, (ox, oy, oz, sx, sy, sz, lt) in enumerate(lobes):
            add_bm_sphere(
                bm,
                (tx + ox * cr, ty + oy * cr, gz + h * oz),
                (cr * sx, cr * sy, cr * sz),
                10,
                7,
                lt,
                jitter=0.14,
                seed=ti * 13 + li,
            )

    # Sculpted river pebbles & curved Vallisneria leaf ribbons inside the 5-kg crystal ecosphere
    px, py = 0.58, 0.34
    base_z = island_height(px, py) - 0.01 + 0.22 + 0.06
    pebbles = [
        (-0.04, -0.02, 0.036, 0.028, 0.018),
        (0.035, 0.025, 0.032, 0.026, 0.016),
        (0.005, -0.04, 0.028, 0.022, 0.015),
        (-0.025, 0.042, 0.030, 0.025, 0.016),
        (0.055, -0.015, 0.026, 0.020, 0.014),
    ]
    for pi, (dx, dy, sx, sy, sz) in enumerate(pebbles):
        add_bm_sphere(bm, (px + dx, py + dy, base_z + sz * 0.4), (sx, sy, sz), 8, 6, "brook", jitter=0.10, seed=pi)

    strands = [(-0.035, -0.01, 0.18, 0.2), (0.025, 0.01, 0.16, -0.6), (0.0, -0.03, 0.14, 1.3), (-0.015, 0.03, 0.15, 2.2)]
    for dx, dy, length, ang in strands:
        ca, sa = math.cos(ang), math.sin(ang)
        segs = 6
        prev_l = prev_r = None
        faces = []
        for s in range(segs + 1):
            t = s / segs
            w = 0.014 * (1.0 - t * 0.72)
            sway = math.sin(t * 2.5) * 0.028
            cx = px + dx + ca * sway
            cy = py + dy + sa * sway
            cz = base_z + 0.015 + t * length
            vl = bm.verts.new((cx - sa * w, cy + ca * w, cz))
            vr = bm.verts.new((cx + sa * w, cy - ca * w, cz))
            if prev_l is not None:
                faces.append(bm.faces.new((prev_l, prev_r, vr, vl)))
            prev_l, prev_r = vl, vr
        bm.normal_update()
        set_tile_uvs(bm, faces, "aquatic")

    return finalize_object("organic_landscape", bm, mat, smooth_angle_deg=None)


def build_architectural_sanctuary(mat):
    """Combined 35° angle-sharp European cottage, arched footbridge, fence, obsidian Gate & pedestal."""
    bm = bmesh.new()

    # Stepping stones leading from cottage porch to brook footbridge & Gate
    stone_pts = [
        (-0.46, 0.02), (-0.36, -0.02), (-0.25, -0.05),
        (0.18, 0.02), (0.14, 0.16), (0.08, 0.30), (0.04, 0.44), (0.01, 0.56),
    ]
    for sx, sy in stone_pts:
        sz = island_height(sx, sy) + 0.008
        add_bm_cyl(bm, (sx, sy, sz), 0.048, 0.044, 0.020, 9, "stone")

    # 1. Whitewashed European stucco cottage (Blender X=-0.52, Y=0.22)
    cx, cy = -0.52, 0.22
    gz = island_height(cx, cy) - 0.01
    add_bm_box(bm, (cx, cy, gz + 0.032), (0.49, 0.35, 0.084), "stone", bevel=0.008)
    add_bm_box(bm, (cx, cy, gz + 0.18), (0.44, 0.30, 0.24), "stucco", bevel=0.005)
    # Corner timber half-timbering quoins
    for qx in (cx - 0.218, cx + 0.218):
        for qy in (cy - 0.148, cy + 0.148):
            add_bm_box(bm, (qx, qy, gz + 0.18), (0.022, 0.022, 0.24), "timber")
    # True pitched slate gable roof + ridge beam + exposed eave rafters
    add_bm_box(bm, (cx, cy - 0.098, gz + 0.365), (0.52, 0.235, 0.030), "slate", rot=(0.56, 0, 0), bevel=0.004)
    add_bm_box(bm, (cx, cy + 0.098, gz + 0.365), (0.52, 0.235, 0.030), "slate", rot=(-0.56, 0, 0), bevel=0.004)
    add_bm_box(bm, (cx, cy, gz + 0.432), (0.525, 0.034, 0.028), "stone", bevel=0.005)
    for rx in (-0.22, -0.11, 0.0, 0.11, 0.22):
        add_bm_box(bm, (cx + rx, cy - 0.18, gz + 0.302), (0.014, 0.055, 0.016), "timber", rot=(0.56, 0, 0))
        add_bm_box(bm, (cx + rx, cy + 0.18, gz + 0.302), (0.014, 0.055, 0.016), "timber", rot=(-0.56, 0, 0))
    # Stepped gable wall infill
    for gx_s in (-0.20, 0.20):
        add_bm_box(bm, (cx + gx_s, cy, gz + 0.325), (0.038, 0.24, 0.075), "stucco")
        add_bm_box(bm, (cx + gx_s, cy, gz + 0.378), (0.038, 0.14, 0.055), "stucco")
        add_bm_box(bm, (cx + gx_s, cy, gz + 0.412), (0.038, 0.06, 0.032), "stucco")
    # Dressed stone chimney with cap & terracotta flue pot
    add_bm_box(bm, (cx - 0.13, cy + 0.07, gz + 0.44), (0.064, 0.064, 0.17), "stone", bevel=0.005)
    add_bm_box(bm, (cx - 0.13, cy + 0.07, gz + 0.532), (0.078, 0.078, 0.018), "stone", bevel=0.003)
    add_bm_cyl(bm, (cx - 0.13, cy + 0.07, gz + 0.556), 0.016, 0.013, 0.036, 10, "timber")
    # Timber porch veranda, stone doorstep, posts & railings facing front (-Y)
    add_bm_box(bm, (cx, cy - 0.195, gz + 0.034), (0.36, 0.11, 0.032), "timber", bevel=0.003)
    add_bm_box(bm, (cx, cy - 0.258, gz + 0.016), (0.14, 0.045, 0.022), "stone", bevel=0.003)
    add_bm_box(bm, (cx, cy - 0.195, gz + 0.245), (0.37, 0.125, 0.022), "slate", rot=(0.24, 0, 0), bevel=0.003)
    for px in (cx - 0.155, cx - 0.065, cx + 0.065, cx + 0.155):
        add_bm_box(bm, (px, cy - 0.232, gz + 0.140), (0.018, 0.018, 0.19), "timber")
    for side in (-1, 1):
        add_bm_box(bm, (cx + side * 0.11, cy - 0.232, gz + 0.095), (0.095, 0.014, 0.014), "timber")
    # Paneled oak door + recessed glowing windows with timber shutters & sills
    add_bm_box(bm, (cx, cy - 0.152, gz + 0.122), (0.068, 0.018, 0.132), "timber", bevel=0.003)
    add_bm_box(bm, (cx, cy - 0.155, gz + 0.192), (0.084, 0.020, 0.014), "timber")
    for wx in (cx - 0.12, cx + 0.12):
        for wy_s in (-1, 1):
            wy = cy + wy_s * 0.152
            add_bm_box(bm, (wx, wy, gz + 0.192), (0.068, 0.016, 0.068), "window")
            add_bm_box(bm, (wx, wy + wy_s * 0.008, gz + 0.154), (0.082, 0.016, 0.010), "stone")
            for sh_s in (-1, 1):
                add_bm_box(bm, (wx + sh_s * 0.044, wy + wy_s * 0.006, gz + 0.192), (0.022, 0.009, 0.068), "timber")
    add_bm_box(bm, (cx + 0.222, cy, gz + 0.192), (0.016, 0.075, 0.068), "window")
    add_bm_box(bm, (cx + 0.228, cy, gz + 0.154), (0.016, 0.090, 0.010), "stone")

    # 2. Arched wooden footbridge spanning brook with curved stringers & balusters
    bx, by = -0.06, -0.02
    for step in range(-4, 5):
        sx = bx + step * 0.056
        arch = 0.062 * (1.0 - (step / 4.2) ** 2)
        tilt = -0.14 * (step / 4.2)
        add_bm_box(bm, (sx, by, 0.016 + arch), (0.052, 0.19, 0.016), "timber", rot=(0, tilt, 0))
    for ry in (by - 0.088, by + 0.088):
        for step in (-4, -2, 0, 2, 4):
            sx = bx + step * 0.056
            arch = 0.062 * (1.0 - (step / 4.2) ** 2)
            add_bm_box(bm, (sx, ry, 0.068 + arch), (0.016, 0.016, 0.105), "timber")
        for seg in range(-4, 4):
            sx0 = bx + seg * 0.056
            sx1 = bx + (seg + 1) * 0.056
            az0 = 0.120 + 0.062 * (1.0 - (seg / 4.2) ** 2)
            az1 = 0.120 + 0.062 * (1.0 - ((seg + 1) / 4.2) ** 2)
            mid_x = 0.5 * (sx0 + sx1)
            mid_z = 0.5 * (az0 + az1)
            ang_y = -math.atan2(az1 - az0, sx1 - sx0)
            seg_len = math.hypot(sx1 - sx0, az1 - az0) + 0.008
            add_bm_box(bm, (mid_x, ry, mid_z), (seg_len, 0.018, 0.016), "timber", rot=(0, ang_y, 0))

    # 3. Low wooden pasture fence bordering tilled soil plot + raised garden furrows
    for i in range(6):
        fx = -0.92 + i * 0.13
        fy = -0.20
        fz = island_height(fx, fy)
        add_bm_box(bm, (fx, fy, fz + 0.048), (0.018, 0.018, 0.098), "timber")
    add_bm_box(bm, (-0.59, -0.20, island_height(-0.59, -0.20) + 0.075), (0.68, 0.014, 0.014), "timber")
    add_bm_box(bm, (-0.59, -0.20, island_height(-0.59, -0.20) + 0.038), (0.68, 0.014, 0.014), "timber")
    for row_i in range(5):
        ry = -0.76 + row_i * 0.11
        add_bm_box(bm, (-0.60, ry, island_height(-0.60, ry) + 0.015), (0.56, 0.056, 0.028), "soil", bevel=0.006)

    # 4. Canonical matte-black obsidian/titanium Gate/Door to the Great Universe (X=0.0, Y=0.64)
    gx, gy = 0.0, 0.64
    gz = island_height(gx, gy) - 0.01
    add_bm_box(bm, (gx, gy, gz + 0.026), (0.68, 0.38, 0.062), "stone", bevel=0.008)
    add_bm_box(bm, (gx, gy, gz + 0.064), (0.58, 0.26, 0.032), "obsidian", bevel=0.005)
    # Beveled obsidian jambs + stepped cornice lintel (aperture = 0.38 wide x 0.58 tall)
    add_bm_box(bm, (gx - 0.235, gy, gz + 0.375), (0.088, 0.152, 0.63), "obsidian", bevel=0.008)
    add_bm_box(bm, (gx + 0.235, gy, gz + 0.375), (0.088, 0.152, 0.63), "obsidian", bevel=0.008)
    add_bm_box(bm, (gx, gy, gz + 0.705), (0.56, 0.172, 0.086), "obsidian", bevel=0.008)
    add_bm_box(bm, (gx, gy, gz + 0.758), (0.60, 0.192, 0.026), "obsidian", bevel=0.005)
    # Antique-brass inlay trim on both front and back aperture faces
    for fy_s in (-0.075, 0.075):
        add_bm_box(bm, (gx - 0.186, gy + fy_s, gz + 0.368), (0.014, 0.014, 0.585), "brass")
        add_bm_box(bm, (gx + 0.186, gy + fy_s, gz + 0.368), (0.014, 0.014, 0.585), "brass")
        add_bm_box(bm, (gx, gy + fy_s, gz + 0.658), (0.385, 0.014, 0.014), "brass")

    # 5. Turned obsidian & antique-brass pedestal holding the 5-kg crystal ecosphere (X=0.58, Y=0.34)
    px, py = 0.58, 0.34
    pz = island_height(px, py) - 0.01
    add_bm_cyl(bm, (px, py, pz + 0.032), 0.148, 0.126, 0.064, 24, "obsidian")
    add_bm_cyl(bm, (px, py, pz + 0.072), 0.122, 0.064, 0.024, 24, "brass")
    add_bm_cyl(bm, (px, py, pz + 0.138), 0.056, 0.044, 0.122, 20, "obsidian")
    add_bm_cyl(bm, (px, py, pz + 0.205), 0.106, 0.118, 0.028, 24, "brass")

    return finalize_object("architectural_sanctuary", bm, mat, smooth_angle_deg=35.0)


def main():
    clear_scene()
    bpy.context.scene["remastered"] = True
    atlas_paths = generate_atlas(ATLAS_SIZE)

    mat_org = make_atlas_material("Pocket647_Organic_PBR", atlas_paths)
    mat_arch = make_atlas_material("Pocket647_Arch_PBR", atlas_paths)

    obj_org = build_organic_landscape(mat_org)
    obj_arch = build_architectural_sanctuary(mat_arch)

    # Bake real Cycles raytraced Ambient Occlusion onto UV1 for both consolidated meshes
    bake_cycles_ao_on_uv1(obj_org, mat_org, AO_BAKE_SIZE)
    bake_cycles_ao_on_uv1(obj_arch, mat_arch, AO_BAKE_SIZE)

    objs = [obj_org, obj_arch]
    for o in objs:
        o["remastered"] = True
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    out_path = os.path.join(MODELS_DIR, "pocket_universe_647.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        use_selection=True,
        export_format="GLB",
        export_extras=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=66,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=7,
    )
    print(f"[build-pocket647] Exported {out_path} ({os.path.getsize(out_path)} bytes)")


if __name__ == "__main__":
    main()
