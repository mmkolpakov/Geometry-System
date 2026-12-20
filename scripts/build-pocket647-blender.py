#!/usr/bin/env python3
"""
Ephemeris Cycle 14 — Reproducible Blender 4.5 LTS Universe 647 Sanctuary Builder.

Builds the canonical Death's End (Liu Cixin) Pocket Universe 647 pastoral sanctuary
as a 2-primitive Draco-compressed WebP PBR GLB (`public/models/pocket_universe_647.glb`, <= 420 KB):
  1. organic_landscape       — smooth-shaded 48x48 pastoral terrain with winding pebble brook,
                               tilled black-earth furrows, wheat field base, dry-stone bank
                               boulders, branching deciduous orchard trees with layered leaf-clump
                               canopies, and submerged ecosphere pebbles & Vallisneria flora.
  2. architectural_sanctuary — 35° angle-sharp whitewashed European stucco cottage with true
                               triangular gable walls, pitched slate roof, exposed oak rafters,
                               recessed shuttered glowing windows, brass-latched oak door, stone
                               chimney, arched wooden footbridge, pasture fence, carved matte-black
                               obsidian & antique-brass Gate/Door, and human-scale ecosphere plinth.

Features a per-tile clamped-Sobel 1024x1024 semantic 4x4 PBR atlas (UV0) paired with real
Blender 4.5 Cycles GPU-raytraced 512x512 Ambient Occlusion (UV1).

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
ATLAS_DIR = "/tmp/ephemeris_pocket647_atlas_c14"
os.makedirs(ATLAS_DIR, exist_ok=True)
os.makedirs(MODELS_DIR, exist_ok=True)

ATLAS_SIZE = 1024
AO_BAKE_SIZE = 512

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
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass


def set_tile_uvs(bm, faces, tile_name):
    """Per-face seam-free tile box projection (never wraps backward across 0/1 mid-triangle)."""
    col, row = TILES[tile_name]
    uv_layer = bm.loops.layers.uv.verify()
    pad = 0.016
    u0 = col * 0.25 + pad
    u1 = (col + 1) * 0.25 - pad
    v1 = 1.0 - (row * 0.25 + pad)
    v0 = 1.0 - ((row + 1) * 0.25 - pad)
    du = u1 - u0
    dv = v1 - v0

    for f in faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        # Compute raw projected coords for all loops of this face
        raw = []
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                raw.append((co.x * 0.65, co.y * 0.65))
            elif ax >= ay:
                raw.append((co.y * 1.05, co.z * 1.05))
            else:
                raw.append((co.x * 1.05, co.z * 1.05))
        if not raw:
            continue
        # Anchor entire face inside [0.02, 0.98] relative to its tile so zero faces wrap across tile border
        min_u = min(p[0] for p in raw)
        max_u = max(p[0] for p in raw)
        min_v = min(p[1] for p in raw)
        max_v = max(p[1] for p in raw)
        span_u = max_u - min_u
        span_v = max_v - min_v
        off_u = math.floor(min_u)
        off_v = math.floor(min_v)
        scale_u = 0.94 / span_u if span_u > 0.94 else 1.0
        scale_v = 0.94 / span_v if span_v > 0.94 else 1.0

        for loop, (pu, pv) in zip(f.loops, raw):
            su = (pu - off_u) * scale_u if scale_u < 1.0 else (pu - min_u) + (min_u - off_u) * (1.0 - span_u)
            sv = (pv - off_v) * scale_v if scale_v < 1.0 else (pv - min_v) + (min_v - off_v) * (1.0 - span_v)
            su = max(0.01, min(0.99, su))
            sv = max(0.01, min(0.99, sv))
            loop[uv_layer].uv = (u0 + su * du, v0 + sv * dv)


def smooth2d(arr, passes=2):
    out = arr.copy()
    for _ in range(passes):
        out = (
            out * 4.0
            + np.roll(out, 1, axis=0)
            + np.roll(out, -1, axis=0)
            + np.roll(out, 1, axis=1)
            + np.roll(out, -1, axis=1)
        ) / 8.0
    return out


def generate_atlas(size=ATLAS_SIZE):
    rng = np.random.default_rng(647202614)
    ts = size // 4
    albedo = np.zeros((size, size, 3), dtype=np.float32)
    rough = np.full((size, size), 0.80, dtype=np.float32)
    metal = np.zeros((size, size), dtype=np.float32)
    normal_rgb = np.zeros((size, size, 3), dtype=np.float32)
    normal_rgb[:, :, 0] = 0.5
    normal_rgb[:, :, 1] = 0.5
    normal_rgb[:, :, 2] = 1.0
    emissive = np.zeros((size, size, 3), dtype=np.float32)

    yy, xx = np.mgrid[0:ts, 0:ts].astype(np.float32)
    noise_lo = np.sin(xx * 0.065 + np.cos(yy * 0.055) * 2.0) * np.cos(yy * 0.075)
    noise_base = rng.normal(0.0, 1.0, (ts, ts)).astype(np.float32)
    # Multi-pass denoised organic micro-grain (eliminates high-frequency WebP normal bloat)
    noise_soft = smooth2d(noise_base, passes=3)
    noise_med = smooth2d(noise_base, passes=7)

    def place(name, rgb, r_val, m_val=0.0, h_pat=None, n_strength=0.68, em=None):
        c, r = TILES[name]
        x0, x1 = c * ts, (c + 1) * ts
        y0, y1 = r * ts, (r + 1) * ts
        albedo[y0:y1, x0:x1] = np.clip(rgb, 0.01, 0.95)
        rough[y0:y1, x0:x1] = np.clip(r_val, 0.05, 0.98)
        metal[y0:y1, x0:x1] = np.clip(m_val, 0.0, 1.0)
        if h_pat is not None:
            # Per-tile edge-clamped gradient — ZERO inter-tile Sobel bleed seams!
            h_clean = smooth2d(h_pat.astype(np.float32), passes=1)
            gy, gx = np.gradient(h_clean)
            nx = -gx * n_strength
            ny = gy * n_strength
            nz = np.ones_like(h_clean) * 0.65
            nlen = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
            normal_rgb[y0:y1, x0:x1, 0] = (nx / nlen) * 0.5 + 0.5
            normal_rgb[y0:y1, x0:x1, 1] = (ny / nlen) * 0.5 + 0.5
            normal_rgb[y0:y1, x0:x1, 2] = (nz / nlen) * 0.5 + 0.5
        if em is not None:
            emissive[y0:y1, x0:x1] = np.clip(em, 0.0, 1.0)

    # Meadow grass — natural sunlit European countryside olive-clover & wild-grass blend
    blades = np.sin(xx * 0.36 + yy * 0.10) * 0.014 + noise_med * 0.048 + noise_lo * 0.028
    clover = np.clip(noise_med * 0.5 + 0.5, 0.0, 1.0)
    place(
        "meadow",
        np.stack([
            0.22 + blades * 0.72 + clover * 0.03,
            0.39 + blades * 0.95 + clover * 0.02,
            0.13 + blades * 0.42,
        ], axis=-1),
        0.91 + noise_soft * 0.03,
        0.0,
        blades * 2.2,
        n_strength=0.45,
    )
    # Tilled dark chernozem loam furrows
    furrow = np.sin(yy * 0.28)
    s_var = noise_med * 0.028 + furrow * 0.030
    place(
        "soil",
        np.stack([0.13 + s_var * 0.8, 0.088 + s_var * 0.65, 0.056 + s_var * 0.5], axis=-1),
        0.95,
        0.0,
        furrow * 0.65 + noise_soft * 0.18,
        n_strength=0.65,
    )
    # Warm golden wheat-stubble soil bed (live 3D wheat stalks sway above this!)
    w_row = np.sin(xx * 0.22 + np.sin(yy * 0.05) * 0.7)
    w_var = noise_med * 0.045 + w_row * 0.052
    place(
        "wheat",
        np.stack([0.62 + w_var, 0.47 + w_var * 0.85, 0.18 + w_var * 0.35], axis=-1),
        0.88,
        0.0,
        w_row * 0.50 + noise_soft * 0.15,
        n_strength=0.52,
    )
    # Basaltic bedrock underside (seen in Flamm embedding mode)
    b_var = noise_lo * 0.040 + noise_med * 0.032
    place(
        "bedrock",
        np.stack([0.12 + b_var, 0.135 + b_var, 0.16 + b_var], axis=-1),
        0.92,
        0.05,
        b_var * 3.0,
        n_strength=0.55,
    )
    # Warm aged whitewashed European lime-plaster stucco
    st_var = noise_med * 0.030 + noise_lo * 0.015
    place(
        "stucco",
        np.stack([0.84 + st_var, 0.795 + st_var, 0.71 + st_var], axis=-1),
        0.88,
        0.0,
        noise_med * 0.35,
        n_strength=0.35,
    )
    # Hand-split overlapping dark-slate roof shingles
    sh_row = (yy // 22).astype(np.int32)
    sh_x = (xx + (sh_row % 2) * 18) % 36
    sh_y = yy % 22
    sh_seam = (sh_x < 2) | (sh_y < 2)
    sh_grad = (sh_y / 22.0) * 0.045
    sl_base = np.where(sh_seam, -0.075, sh_grad + noise_med * 0.025)
    place(
        "slate",
        np.stack([0.18 + sl_base, 0.215 + sl_base, 0.255 + sl_base], axis=-1),
        np.where(sh_seam, 0.88, 0.56 + noise_soft * 0.04),
        0.08,
        np.where(sh_seam, -0.55, sh_grad * 7.5),
        n_strength=0.72,
    )
    # Weathered European oak timber planks with grain & bevel seams
    plank_seam = (yy % 32) < 2
    t_grain = np.sin(yy * 0.34 + np.sin(xx * 0.05) * 1.9) * 0.036 + noise_med * 0.024
    t_base = np.where(plank_seam, -0.10, t_grain)
    place(
        "timber",
        np.stack([0.36 + t_base, 0.22 + t_base * 0.7, 0.115 + t_base * 0.45], axis=-1),
        np.where(plank_seam, 0.92, 0.76),
        0.0,
        np.where(plank_seam, -0.48, t_grain * 1.8),
        n_strength=0.60,
    )
    # Dressed masonry fieldstone with warm limestone variation
    st_row = (yy // 28).astype(np.int32)
    st_x = (xx + (st_row % 2) * 22) % 44
    st_y = yy % 28
    st_mortar = (st_x < 3) | (st_y < 3)
    stp = np.where(st_mortar, -0.11, noise_med * 0.055 + noise_lo * 0.03)
    place(
        "stone",
        np.stack([0.50 + stp, 0.47 + stp, 0.415 + stp], axis=-1),
        0.90,
        0.0,
        np.where(st_mortar, -0.58, noise_med * 0.8),
        n_strength=0.70,
    )
    # Deep botanical foliage (layered olive-emerald shaded canopy + sunlit warm olive tips)
    leaf = (
        np.sin(xx * 0.20 + noise_lo * 1.4) * np.sin(yy * 0.19 - noise_lo) * 0.065
        + noise_med * 0.055
    )
    place(
        "foliage",
        np.stack([0.14 + leaf * 0.65, 0.32 + leaf * 0.95, 0.095 + leaf * 0.38], axis=-1),
        0.82,
        0.0,
        leaf * 2.6,
        n_strength=0.58,
    )
    place(
        "foliage2",
        np.stack([0.24 + leaf * 0.85, 0.43 + leaf * 1.0, 0.12 + leaf * 0.42], axis=-1),
        0.80,
        0.0,
        leaf * 2.6,
        n_strength=0.58,
    )
    # Furrowed aged oak bark
    bk = np.sin(xx * 0.32 + np.sin(yy * 0.08) * 1.3) * 0.042 + noise_med * 0.030
    place(
        "bark",
        np.stack([0.21 + bk, 0.145 + bk * 0.7, 0.092 + bk * 0.5], axis=-1),
        0.93,
        0.0,
        bk * 2.8,
        n_strength=0.68,
    )
    # Brushed matte-black obsidian/titanium Gate monolith (canonical Trisolaran precision)
    ob_g = np.sin(yy * 0.45) * 0.005 + noise_med * 0.008
    place(
        "obsidian",
        np.stack([0.055 + ob_g, 0.065 + ob_g, 0.085 + ob_g], axis=-1),
        0.26 + noise_soft * 0.02,
        0.88,
        ob_g * 0.45,
        n_strength=0.30,
    )
    # Brushed antique bronze/brass trim
    br = np.sin(xx * 0.42) * 0.010 + noise_med * 0.012
    place(
        "brass",
        np.stack([0.78 + br, 0.58 + br * 0.8, 0.23 + br * 0.4], axis=-1),
        0.28,
        0.92,
        br * 0.4,
        n_strength=0.28,
    )
    # Warm sunlit leaded cottage window glow
    mullion = (
        (np.abs(xx - ts * 0.5) < 7)
        | (np.abs(yy - ts * 0.5) < 7)
        | (xx < 10) | (xx > ts - 10)
        | (yy < 10) | (yy > ts - 10)
    )
    win_rgb = np.where(
        mullion[..., None],
        np.array([0.17, 0.11, 0.065], dtype=np.float32),
        np.array([1.0, 0.78, 0.42], dtype=np.float32),
    )
    win_em = np.where(
        mullion[..., None],
        np.array([0.0, 0.0, 0.0], dtype=np.float32),
        np.array([0.92, 0.64, 0.26], dtype=np.float32),
    )
    place("window", win_rgb, 0.12, 0.06, np.where(mullion, 0.40, -0.12), n_strength=0.45, em=win_em)
    # Riverbed cobbles & wet sand
    peb = np.sin(xx * 0.22) * np.cos(yy * 0.20) * 0.048 + noise_med * 0.036
    place(
        "brook",
        np.stack([0.18 + peb, 0.24 + peb, 0.22 + peb], axis=-1),
        0.34,
        0.02,
        peb * 1.6,
        n_strength=0.55,
    )
    # Aquatic Vallisneria leaves
    aq = np.sin(yy * 0.24) * 0.038 + noise_med * 0.024
    place(
        "aquatic",
        np.stack([0.14 + aq * 0.55, 0.56 + aq, 0.26 + aq * 0.55], axis=-1),
        0.42,
        0.0,
        aq * 1.1,
        n_strength=0.42,
    )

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


def make_atlas_material(name, atlas_paths, backface_culling=True):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = backface_culling
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Emission Strength"].default_value = 1.35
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
    nrm_node.inputs["Strength"].default_value = 0.72
    nt.links.new(t_nrm.outputs["Color"], nrm_node.inputs["Color"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(t_em.outputs["Color"], bsdf.inputs["Emission Color"])
    return mat


def bake_cycles_ao_on_uv1(obj, mat, res=AO_BAKE_SIZE):
    """Create non-overlapping UV1 (`UVMap_AO`), bake real Cycles AO, and wire to glTF Occlusion."""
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


def add_bm_gable_prism(bm, x_center, y_center, z_base, thickness_x, width_y, peak_h, tile_name):
    """True triangular gable infill prism along X (zero stair-stepped boxes!)."""
    hx = thickness_x * 0.5
    hy = width_y * 0.5
    # Left face (-hx) and right face (+hx)
    vl0 = bm.verts.new((x_center - hx, y_center - hy, z_base))
    vl1 = bm.verts.new((x_center - hx, y_center + hy, z_base))
    vl2 = bm.verts.new((x_center - hx, y_center, z_base + peak_h))
    vr0 = bm.verts.new((x_center + hx, y_center - hy, z_base))
    vr1 = bm.verts.new((x_center + hx, y_center + hy, z_base))
    vr2 = bm.verts.new((x_center + hx, y_center, z_base + peak_h))
    faces = [
        bm.faces.new((vl0, vl1, vl2)),
        bm.faces.new((vr1, vr0, vr2)),
        bm.faces.new((vl0, vr0, vr1, vl1)),
        bm.faces.new((vl1, vr1, vr2, vl2)),
        bm.faces.new((vl2, vr2, vr0, vl0)),
    ]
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


def add_leaf_clump(bm, center, radius_xy, thickness_z, rot, tile_name, seed):
    """Organic scalloped botanical bough cushion (layered asymmetrical foliage spray, budget-safe Draco geometry)."""
    mat = Matrix.Translation(Vector(center))
    mat = mat @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
    mat = mat @ Matrix.Diagonal((radius_xy * 1.12, radius_xy * 0.78, thickness_z * 0.68, 1.0))
    res = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0, matrix=mat)
    verts = res["verts"]
    cx, cy, cz = center
    for i, v in enumerate(verts):
        dx, dy, dz = v.co.x - cx, v.co.y - cy, v.co.z - cz
        ang = math.atan2(dy, dx)
        scallop = 0.80 + 0.38 * math.sin(ang * 5.0 + seed * 1.9) * math.cos(dx * 32.0 - dy * 26.0) + 0.14 * math.sin(i * 3.1 + seed)
        v.co.x = cx + dx * scallop
        v.co.y = cy + dy * scallop
        v.co.z = cz + dz * (0.72 + 0.34 * math.sin(ang * 3.0 + i * 1.37 + seed))
    faces = list({f for v in verts for f in v.link_faces})
    bm.normal_update()
    set_tile_uvs(bm, faces, tile_name)
    return faces


def finalize_object(name, bm, mat, smooth_angle_deg=None, recalc_normals=True):
    mesh = bpy.data.meshes.new(name)
    if recalc_normals:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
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
    """Smooth-shaded pastoral terrain, branching deciduous orchard trees, brook boulders & ecosphere flora."""
    bm = bmesh.new()
    n = 46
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

    top_faces = []
    for iy in range(n):
        for ix in range(n):
            v00 = top_grid[iy][ix]
            v10 = top_grid[iy][ix + 1]
            v11 = top_grid[iy + 1][ix + 1]
            v01 = top_grid[iy + 1][ix]
            f = bm.faces.new((v00, v10, v11, v01))
            top_faces.append(f)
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

    # Sculpted rocky underside (visible in Flamm embedding mode; hidden under rolling hills in portal3d)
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
        # Outward CCW winding matching top_grid (+Z up) so the closed island shell is never inverted!
        rock_faces.append(bm.faces.new((ring_perim[i], ring_perim[j], mid_ring[j], mid_ring[i])))
        rock_faces.append(bm.faces.new((mid_ring[i], mid_ring[j], low_ring[j], low_ring[i])))
        rock_faces.append(bm.faces.new((low_ring[i], low_ring[j], bot_center)))
    bm.normal_update()
    set_tile_uvs(bm, rock_faces, "bedrock")

    # Riverbank moss-rounded boulders lining the winding brook
    for k in range(20):
        by = -0.94 + k * 0.102
        bcx = 0.18 * math.sin(by * 2.1 + 0.4) - 0.06
        side = -1 if k % 2 == 0 else 1
        bx = bcx + side * (0.145 + 0.022 * math.sin(k * 2.3))
        if abs(by + 0.02) < 0.14:
            continue
        bz = island_height(bx, by) + 0.010
        r = 0.024 + 0.011 * (k % 3)
        add_bm_sphere(bm, (bx, by, bz), (r * 1.28, r * 0.96, r * 0.65), 8, 6, "stone", jitter=0.18, seed=k)

    # Branching deciduous orchard trees with layered scalloped leaf-clump crowns (zero broccoli spheres!)
    trees = [
        (-0.88, 0.56, 0.34, "foliage"),
        (-0.74, 0.76, 0.27, "foliage2"),
        (-0.24, 0.72, 0.23, "foliage"),
        (0.72, 0.62, 0.32, "foliage2"),
        (0.88, 0.24, 0.26, "foliage"),
        (0.46, -0.14, 0.22, "foliage2"),
        (-0.94, -0.02, 0.24, "foliage2"),
    ]
    for ti, (tx, ty, h, f_tile) in enumerate(trees):
        gz = island_height(tx, ty) - 0.012
        # Flared root buttress + slight organic lean trunk
        lean_x = 0.012 * math.sin(ti * 2.1)
        lean_y = 0.010 * math.cos(ti * 1.7)
        add_bm_cyl(bm, (tx, ty, gz + h * 0.11), 0.036, 0.021, h * 0.22, 8, "bark")
        add_bm_cyl(
            bm,
            (tx + lean_x * 0.5, ty + lean_y * 0.5, gz + h * 0.38),
            0.021,
            0.011,
            h * 0.44,
            8,
            "bark",
            rot=(-lean_y * 2.8, lean_x * 2.8, 0),
        )
        # 3 spreading primary boughs
        bough_tips = []
        for bi in range(3):
            ba = ti * 1.35 + bi * (math.tau / 3.0) + 0.3 * math.sin(bi + ti)
            tilt = 0.46 + 0.08 * (bi % 2)
            blen = h * (0.30 + 0.05 * (bi % 2))
            bx = tx + lean_x + math.cos(ba) * blen * 0.50
            by = ty + lean_y + math.sin(ba) * blen * 0.50
            bz = gz + h * 0.56 + blen * 0.24
            add_bm_cyl(
                bm,
                (bx, by, bz),
                0.011,
                0.005,
                blen,
                6,
                "bark",
                rot=(tilt * math.sin(ba), -tilt * math.cos(ba), 0),
            )
            bough_tips.append((
                tx + lean_x + math.cos(ba) * blen * 0.85,
                ty + lean_y + math.sin(ba) * blen * 0.85,
                gz + h * 0.62 + blen * 0.48,
                ba,
            ))

        # Multi-tiered botanical oak/orchard crown: fuller natural volume without cartoon spheres
        alt_tile = "foliage" if f_tile == "foliage2" else "foliage2"
        cr = h * 0.38
        # Inner shadow core (dark foliage)
        add_leaf_clump(
            bm,
            (tx + lean_x, ty + lean_y, gz + h * 0.72),
            cr * 0.78,
            cr * 0.56,
            (0.08, -0.06, ti * 0.9),
            "foliage",
            ti * 31 + 1,
        )
        # 3 outer bough canopies (2 layered clumps per bough)
        for bi, (btx, bty, btz, ba) in enumerate(bough_tips):
            add_leaf_clump(
                bm,
                (btx, bty, btz),
                cr * (0.72 - 0.05 * (bi % 2)),
                cr * 0.48,
                (0.20 * math.sin(ba), -0.20 * math.cos(ba), ba),
                f_tile if bi % 2 == 0 else alt_tile,
                ti * 31 + bi * 5 + 3,
            )
            add_leaf_clump(
                bm,
                (btx + math.cos(ba + 0.55) * cr * 0.28, bty + math.sin(ba + 0.55) * cr * 0.28, btz + cr * 0.28),
                cr * 0.58,
                cr * 0.42,
                (0.14 * math.cos(ba), 0.14 * math.sin(ba), ba + 0.7),
                "foliage2",
                ti * 31 + bi * 5 + 7,
            )
        # Sunlit top crown tufts
        add_leaf_clump(
            bm,
            (tx + lean_x + cr * 0.08, ty + lean_y - cr * 0.06, gz + h * 1.02),
            cr * 0.66,
            cr * 0.46,
            (-0.10, 0.12, ti * 1.4),
            "foliage2",
            ti * 31 + 21,
        )
        add_leaf_clump(
            bm,
            (tx + lean_x - cr * 0.16, ty + lean_y + cr * 0.14, gz + h * 0.92),
            cr * 0.54,
            cr * 0.38,
            (0.14, -0.10, ti * 2.2),
            f_tile,
            ti * 31 + 25,
        )

    # Submerged river pebbles & curved Vallisneria ribbons inside the human-scale 5-kg ecosphere
    # Ecosphere center in Three.js is (px=0.44, y=pedTopY+0.094, z=-0.40), R_world = 0.0936, water meniscus = pedTopY + 0.135
    px, py = 0.44, 0.40
    ped_top_z = island_height(px, py) - 0.01 + 0.165
    pebbles = [
        (-0.024, -0.012, 0.022, 0.018, 0.011),
        (0.022, 0.015, 0.020, 0.016, 0.010),
        (0.004, -0.025, 0.018, 0.014, 0.009),
        (-0.016, 0.024, 0.019, 0.015, 0.010),
        (0.030, -0.008, 0.016, 0.013, 0.008),
    ]
    for pi, (dx, dy, sx, sy, sz) in enumerate(pebbles):
        add_bm_sphere(bm, (px + dx, py + dy, ped_top_z + 0.016 + sz * 0.45), (sx, sy, sz), 8, 6, "brook", jitter=0.10, seed=pi)

    # Submerged aquatic ribbons strictly below meniscus (max Z <= ped_top_z + 0.108 < 0.135!)
    strands = [(-0.022, -0.008, 0.082, 0.2), (0.016, 0.008, 0.074, -0.6), (0.0, -0.018, 0.068, 1.3), (-0.010, 0.018, 0.072, 2.2)]
    for dx, dy, length, ang in strands:
        ca, sa = math.cos(ang), math.sin(ang)
        segs = 6
        prev_l = prev_r = None
        faces = []
        for s in range(segs + 1):
            t = s / segs
            w = 0.0085 * (1.0 - t * 0.72)
            sway = math.sin(t * 2.5) * 0.014
            cx = px + dx + ca * sway
            cy = py + dy + sa * sway
            cz = ped_top_z + 0.022 + t * length
            vl = bm.verts.new((cx - sa * w, cy + ca * w, cz))
            vr = bm.verts.new((cx + sa * w, cy - ca * w, cz))
            if prev_l is not None:
                faces.append(bm.faces.new((prev_l, prev_r, vr, vl)))
            prev_l, prev_r = vl, vr
        bm.normal_update()
        set_tile_uvs(bm, faces, "aquatic")

    # Guarantee 100% outward/upward normals on terrain & rock underside before Cycles AO baking!
    bm.normal_update()
    for f in top_faces:
        if f.is_valid and f.normal.z < 0.0:
            f.normal_flip()
    for f in rock_faces:
        if f.is_valid:
            c = f.calc_center_median()
            if c.dot(f.normal) < 0.0:
                f.normal_flip()
    bm.normal_update()

    return finalize_object("organic_landscape", bm, mat, smooth_angle_deg=None, recalc_normals=False)


def build_architectural_sanctuary(mat):
    """35° angle-sharp European cottage (true triangular gables), footbridge, fence, Gate & plinth."""
    bm = bmesh.new()

    # Stepping stones leading from cottage porch across brook footbridge to obsidian Gate & plinth
    stone_pts = [
        (-0.46, 0.02), (-0.36, -0.02), (-0.25, -0.05),
        (0.18, 0.02), (0.14, 0.16), (0.08, 0.30), (0.04, 0.44), (0.01, 0.56),
        (0.24, 0.42), (0.34, 0.41),
    ]
    for sx, sy in stone_pts:
        sz = island_height(sx, sy) + 0.008
        add_bm_cyl(bm, (sx, sy, sz), 0.046, 0.042, 0.018, 9, "stone")

    # 1. Whitewashed European stucco cottage (Blender X=-0.52, Y=0.22)
    cx, cy = -0.52, 0.22
    gz = island_height(cx, cy) - 0.01
    # Fieldstone plinth foundation + plastered main walls
    add_bm_box(bm, (cx, cy, gz + 0.032), (0.49, 0.35, 0.084), "stone", bevel=0.008)
    add_bm_box(bm, (cx, cy, gz + 0.182), (0.44, 0.30, 0.244), "stucco", bevel=0.005)
    # Half-timbering corner quoins & horizontal timber beam tie
    for qx in (cx - 0.218, cx + 0.218):
        for qy in (cy - 0.148, cy + 0.148):
            add_bm_box(bm, (qx, qy, gz + 0.182), (0.022, 0.022, 0.244), "timber")
    add_bm_box(bm, (cx, cy - 0.150, gz + 0.296), (0.45, 0.016, 0.016), "timber")
    add_bm_box(bm, (cx, cy + 0.150, gz + 0.296), (0.45, 0.016, 0.016), "timber")
    # True triangular gable infill walls (replaces stair-stepped boxes!) + oak bargeboards
    for gx_s in (-0.20, 0.20):
        add_bm_gable_prism(bm, cx + gx_s, cy, gz + 0.302, 0.042, 0.30, 0.128, "stucco")
        # Decorative exposed gable timber truss tie
        add_bm_box(bm, (cx + gx_s, cy, gz + 0.305), (0.048, 0.304, 0.015), "timber")
        add_bm_box(bm, (cx + gx_s, cy, gz + 0.362), (0.048, 0.016, 0.115), "timber")
    # Pitched slate gable roof + stone ridge cap + exposed eave rafters
    add_bm_box(bm, (cx, cy - 0.100, gz + 0.366), (0.53, 0.240, 0.028), "slate", rot=(0.56, 0, 0), bevel=0.004)
    add_bm_box(bm, (cx, cy + 0.100, gz + 0.366), (0.53, 0.240, 0.028), "slate", rot=(-0.56, 0, 0), bevel=0.004)
    add_bm_box(bm, (cx, cy, gz + 0.435), (0.535, 0.036, 0.028), "stone", bevel=0.005)
    for rx in (-0.22, -0.11, 0.0, 0.11, 0.22):
        add_bm_box(bm, (cx + rx, cy - 0.184, gz + 0.300), (0.014, 0.058, 0.016), "timber", rot=(0.56, 0, 0))
        add_bm_box(bm, (cx + rx, cy + 0.184, gz + 0.300), (0.014, 0.058, 0.016), "timber", rot=(-0.56, 0, 0))
    # Dressed stone chimney with roof flashing collar, cornice cap & terracotta flue pot
    add_bm_box(bm, (cx - 0.13, cy + 0.07, gz + 0.442), (0.066, 0.066, 0.175), "stone", bevel=0.005)
    add_bm_box(bm, (cx - 0.13, cy + 0.07, gz + 0.536), (0.080, 0.080, 0.018), "stone", bevel=0.003)
    add_bm_cyl(bm, (cx - 0.13, cy + 0.07, gz + 0.560), 0.016, 0.013, 0.036, 10, "timber")
    # Timber porch veranda, stone doorstep, posts & railings facing front (-Y)
    add_bm_box(bm, (cx, cy - 0.195, gz + 0.034), (0.36, 0.11, 0.032), "timber", bevel=0.003)
    add_bm_box(bm, (cx, cy - 0.258, gz + 0.016), (0.14, 0.045, 0.022), "stone", bevel=0.003)
    add_bm_box(bm, (cx, cy - 0.195, gz + 0.245), (0.375, 0.128, 0.022), "slate", rot=(0.24, 0, 0), bevel=0.003)
    for px in (cx - 0.155, cx - 0.065, cx + 0.065, cx + 0.155):
        add_bm_box(bm, (px, cy - 0.232, gz + 0.140), (0.018, 0.018, 0.19), "timber")
    for side in (-1, 1):
        add_bm_box(bm, (cx + side * 0.11, cy - 0.232, gz + 0.095), (0.095, 0.014, 0.014), "timber")
    # Paneled oak door + frame + brass latch handle + recessed shuttered glowing windows
    add_bm_box(bm, (cx, cy - 0.152, gz + 0.122), (0.068, 0.018, 0.132), "timber", bevel=0.003)
    add_bm_box(bm, (cx, cy - 0.156, gz + 0.192), (0.086, 0.020, 0.014), "timber")
    add_bm_box(bm, (cx + 0.022, cy - 0.163, gz + 0.118), (0.008, 0.008, 0.014), "brass")
    for wx in (cx - 0.12, cx + 0.12):
        for wy_s in (-1, 1):
            wy = cy + wy_s * 0.152
            add_bm_box(bm, (wx, wy, gz + 0.192), (0.066, 0.014, 0.066), "window")
            add_bm_box(bm, (wx, wy + wy_s * 0.009, gz + 0.154), (0.084, 0.018, 0.011), "stone")
            add_bm_box(bm, (wx, wy + wy_s * 0.008, gz + 0.230), (0.080, 0.016, 0.010), "timber")
            for sh_s in (-1, 1):
                add_bm_box(bm, (wx + sh_s * 0.045, wy + wy_s * 0.007, gz + 0.192), (0.022, 0.010, 0.068), "timber")
    add_bm_box(bm, (cx + 0.222, cy, gz + 0.192), (0.014, 0.074, 0.066), "window")
    add_bm_box(bm, (cx + 0.229, cy, gz + 0.154), (0.018, 0.092, 0.011), "stone")
    add_bm_box(bm, (cx + 0.228, cy, gz + 0.230), (0.016, 0.088, 0.010), "timber")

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
    # Low subtle tilled garden soil ridges inset clear of the brook (replaces blocky bar logs)
    for row_i in range(5):
        ry = -0.74 + row_i * 0.105
        add_bm_box(bm, (-0.64, ry, island_height(-0.64, ry) + 0.006), (0.42, 0.038, 0.011), "soil", bevel=0.004)

    # 4. Canonical matte-black obsidian/titanium Gate/Door to the Great Universe (X=0.0, Y=0.64)
    gx, gy = 0.0, 0.64
    gz = island_height(gx, gy) - 0.01
    # Two-tier stone threshold terrace + obsidian sill
    add_bm_box(bm, (gx, gy, gz + 0.022), (0.76, 0.44, 0.054), "stone", bevel=0.008)
    add_bm_box(bm, (gx, gy, gz + 0.058), (0.62, 0.28, 0.030), "obsidian", bevel=0.005)
    # Chamfered obsidian monolith jambs + subtle geometric relief pilasters + stepped cornice lintel
    add_bm_box(bm, (gx - 0.235, gy, gz + 0.375), (0.088, 0.156, 0.635), "obsidian", bevel=0.008)
    add_bm_box(bm, (gx + 0.235, gy, gz + 0.375), (0.088, 0.156, 0.635), "obsidian", bevel=0.008)
    for sx in (-0.285, 0.285):
        add_bm_box(bm, (gx + sx, gy, gz + 0.355), (0.024, 0.112, 0.58), "obsidian", bevel=0.004)
    add_bm_box(bm, (gx, gy, gz + 0.708), (0.59, 0.176, 0.086), "obsidian", bevel=0.008)
    add_bm_box(bm, (gx, gy, gz + 0.762), (0.63, 0.198, 0.026), "obsidian", bevel=0.005)
    # Antique-brass inlay trim on both front and back aperture faces
    for fy_s in (-0.078, 0.078):
        add_bm_box(bm, (gx - 0.186, gy + fy_s, gz + 0.368), (0.014, 0.014, 0.588), "brass")
        add_bm_box(bm, (gx + 0.186, gy + fy_s, gz + 0.368), (0.014, 0.014, 0.588), "brass")
        add_bm_box(bm, (gx, gy + fy_s, gz + 0.660), (0.386, 0.014, 0.014), "brass")

    # 5. Human-tabletop-scale obsidian & brass plinth for the 5 kg Ecosphere + engraved Returner Message Tablet (Book III canon)
    px, py = 0.44, 0.40
    pz = island_height(px, py) - 0.01
    add_bm_cyl(bm, (px, py, pz + 0.016), 0.088, 0.072, 0.032, 24, "obsidian")
    add_bm_cyl(bm, (px, py, pz + 0.038), 0.068, 0.038, 0.014, 24, "brass")
    add_bm_cyl(bm, (px, py, pz + 0.074), 0.032, 0.026, 0.060, 20, "obsidian")
    add_bm_cyl(bm, (px, py, pz + 0.110), 0.052, 0.058, 0.016, 24, "brass")
    # Carved stone & brass-inlaid Returner Message-in-a-Bottle Tablet resting beside the plinth
    add_bm_box(bm, (px + 0.11, py - 0.03, pz + 0.036), (0.048, 0.016, 0.068), "obsidian", rot=(0.14, 0.0, -0.35), bevel=0.003)
    add_bm_box(bm, (px + 0.11, py - 0.038, pz + 0.038), (0.034, 0.004, 0.048), "brass", rot=(0.14, 0.0, -0.35))

    return finalize_object("architectural_sanctuary", bm, mat, smooth_angle_deg=35.0)


def main():
    clear_scene()
    bpy.context.scene["remastered"] = True
    atlas_paths = generate_atlas(ATLAS_SIZE)

    mat_org = make_atlas_material("Pocket647_Organic_PBR", atlas_paths, backface_culling=False)
    mat_arch = make_atlas_material("Pocket647_Arch_PBR", atlas_paths, backface_culling=True)

    obj_org = build_organic_landscape(mat_org)
    obj_arch = build_architectural_sanctuary(mat_arch)

    # Bake real Cycles GPU-raytraced 512x512 Ambient Occlusion onto UV1 for both consolidated meshes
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
        export_image_quality=68,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=7,
    )
    print(f"[build-pocket647] Exported {out_path} ({os.path.getsize(out_path)} bytes)")


if __name__ == "__main__":
    main()
