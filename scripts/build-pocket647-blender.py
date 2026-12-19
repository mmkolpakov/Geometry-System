#!/usr/bin/env python3
"""
Ephemeris Cycle 3 — Reproducible Blender 4.5 LTS Universe 647 Diorama Builder.

Builds the canonical Death's End (Liu Cixin) Pocket Universe 647 pastoral sanctuary
as a Draco-compressed WebP PBR GLB (`public/models/pocket_universe_647.glb`, <= 380 KB):
  1. pastoral_terrain   — beveled floating 1 km² pastoral island with rolling meadow,
                          winding brook channel, tilled black-earth furrows, golden wheat
                          patch, stepping-stone path, and dark faceted rocky underside.
  2. cottage_and_timber — whitewashed European stucco cottage, pitched dark-slate roof,
                          chimney, timber porch veranda, warm amber emissive windows,
                          arched wooden footbridge over the brook, low pasture fence.
  3. foliage_orchard    — organic deciduous trees (branching trunks + layered rounded
                          crowns, zero raw cones) framing the cottage and meadow.
  4. monolith_gate      — tall sleek matte-black obsidian/titanium open Gate/Door frame
                          connecting to the great universe + brushed pedestal for the
                          5-kg sealed crystal ecosphere.
  5. ecosphere_contents — sculpted river pebbles & curved Vallisneria aquatic leaf
                          ribbons resting inside the pedestal socket.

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
ATLAS_DIR = "/tmp/ephemeris_pocket647_atlas"
os.makedirs(ATLAS_DIR, exist_ok=True)
os.makedirs(MODELS_DIR, exist_ok=True)

ATLAS_SIZE = 768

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


def set_tile_uvs(bm, faces, tile_name):
    col, row = TILES[tile_name]
    uv_layer = bm.loops.layers.uv.verify()
    pad = 0.015
    u0 = col * 0.25 + pad
    u1 = (col + 1) * 0.25 - pad
    # Image Y=0 is top in numpy, Blender V=1 is top
    v1 = 1.0 - (row * 0.25 + pad)
    v0 = 1.0 - ((row + 1) * 0.25 - pad)
    for f in faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                su, sv = (co.x * 0.45 + 0.5) % 1.0, (co.y * 0.45 + 0.5) % 1.0
            elif ax >= ay:
                su, sv = (co.y * 0.8 + 0.5) % 1.0, (co.z * 0.8 + 0.5) % 1.0
            else:
                su, sv = (co.x * 0.8 + 0.5) % 1.0, (co.z * 0.8 + 0.5) % 1.0
            loop[uv_layer].uv = (u0 + su * (u1 - u0), v0 + sv * (v1 - v0))


def generate_atlas(size=ATLAS_SIZE):
    rng = np.random.default_rng(6472026)
    ts = size // 4
    albedo = np.zeros((size, size, 3), dtype=np.float32)
    rough = np.full((size, size), 0.78, dtype=np.float32)
    metal = np.zeros((size, size), dtype=np.float32)
    ao = np.ones((size, size), dtype=np.float32)
    height = np.zeros((size, size), dtype=np.float32)
    emissive = np.zeros((size, size, 3), dtype=np.float32)

    yy, xx = np.mgrid[0:ts, 0:ts].astype(np.float32)
    noise_base = rng.normal(0.0, 1.0, (ts, ts)).astype(np.float32)

    def place(name, rgb, r_val, m_val=0.0, h_pat=None, em=None, ao_pat=None):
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
        if ao_pat is not None:
            ao[y0:y1, x0:x1] = np.clip(ao_pat, 0.25, 1.0)

    # Meadow grass — lush pastoral olive-emerald variation
    g_var = np.sin(xx * 0.08) * np.cos(yy * 0.07) * 0.045 + noise_base * 0.032
    place(
        "meadow",
        np.stack([0.23 + g_var * 0.7, 0.44 + g_var, 0.16 + g_var * 0.45], axis=-1),
        0.88 + noise_base * 0.04,
        0.0,
        g_var * 2.5,
    )
    # Tilled dark earth furrows
    furrow = np.sin(yy * 0.34)
    s_var = noise_base * 0.025 + furrow * 0.03
    place(
        "soil",
        np.stack([0.16 + s_var * 0.8, 0.11 + s_var * 0.65, 0.075 + s_var * 0.5], axis=-1),
        0.95,
        0.0,
        furrow * 0.65,
        ao_pat=0.82 + 0.18 * (furrow * 0.5 + 0.5),
    )
    # Golden wheat rows
    w_row = np.sin(xx * 0.30)
    w_var = noise_base * 0.035 + w_row * 0.055
    place(
        "wheat",
        np.stack([0.74 + w_var, 0.58 + w_var * 0.85, 0.22 + w_var * 0.4], axis=-1),
        0.84,
        0.0,
        w_row * 0.55,
    )
    # Dark faceted bedrock underside
    b_var = np.sin(xx * 0.05 + yy * 0.03) * 0.035 + noise_base * 0.028
    place(
        "bedrock",
        np.stack([0.12 + b_var, 0.14 + b_var, 0.17 + b_var], axis=-1),
        0.92,
        0.08,
        b_var * 3.0,
    )
    # Whitewashed European stucco
    st_var = noise_base * 0.022 + np.sin(xx * 0.06) * 0.014
    place(
        "stucco",
        np.stack([0.84 + st_var, 0.80 + st_var, 0.72 + st_var], axis=-1),
        0.86,
        0.0,
        noise_base * 0.25,
    )
    # Pitched dark-slate shingles
    sh_row = (yy // 18).astype(np.int32)
    sh_x = (xx + (sh_row % 2) * 14) % 28
    sh_y = yy % 18
    sh_seam = (sh_x < 2) | (sh_y < 2)
    sl_base = np.where(sh_seam, -0.06, rng.uniform(-0.02, 0.025, (ts, ts)))
    place(
        "slate",
        np.stack([0.19 + sl_base, 0.23 + sl_base, 0.28 + sl_base], axis=-1),
        0.64,
        0.12,
        np.where(sh_seam, -0.5, 0.25),
        ao_pat=np.where(sh_seam, 0.52, 1.0),
    )
    # Warm weathered timber planks
    t_grain = np.sin(yy * 0.22 + np.sin(xx * 0.06) * 1.6) * 0.045 + noise_base * 0.02
    place(
        "timber",
        np.stack([0.42 + t_grain, 0.26 + t_grain * 0.7, 0.14 + t_grain * 0.45], axis=-1),
        0.78,
        0.0,
        t_grain * 1.8,
    )
    # Stepping stone
    stp = noise_base * 0.04
    place(
        "stone",
        np.stack([0.52 + stp, 0.50 + stp, 0.46 + stp], axis=-1),
        0.90,
        0.0,
        stp * 2.0,
    )
    # Foliage crowns (warm olive-green & sunlit chartreuse)
    f_var = np.sin(xx * 0.16) * np.sin(yy * 0.15) * 0.06 + noise_base * 0.04
    place(
        "foliage",
        np.stack([0.17 + f_var * 0.7, 0.39 + f_var, 0.12 + f_var * 0.4], axis=-1),
        0.86,
        0.0,
        f_var * 2.2,
    )
    place(
        "foliage2",
        np.stack([0.27 + f_var * 0.8, 0.47 + f_var, 0.14 + f_var * 0.45], axis=-1),
        0.84,
        0.0,
        f_var * 2.2,
    )
    # Tree bark
    bk = np.sin(xx * 0.42) * 0.04 + noise_base * 0.03
    place(
        "bark",
        np.stack([0.24 + bk, 0.16 + bk * 0.7, 0.10 + bk * 0.5], axis=-1),
        0.92,
        0.0,
        bk * 2.5,
    )
    # Matte-black obsidian titanium Gate/Door
    ob_g = noise_base * 0.012
    place(
        "obsidian",
        np.stack([0.07 + ob_g, 0.085 + ob_g, 0.11 + ob_g], axis=-1),
        0.26,
        0.88,
        ob_g * 0.4,
    )
    # Brushed antique brass collar
    br = noise_base * 0.015
    place(
        "brass",
        np.stack([0.78 + br, 0.58 + br * 0.8, 0.24 + br * 0.4], axis=-1),
        0.28,
        0.92,
        br * 0.5,
    )
    # Warm sunlit cottage window glow
    mullion = (np.abs(xx - ts * 0.5) < 6) | (np.abs(yy - ts * 0.5) < 6)
    win_rgb = np.where(
        mullion[..., None],
        np.array([0.22, 0.15, 0.10], dtype=np.float32),
        np.array([1.0, 0.76, 0.36], dtype=np.float32),
    )
    win_em = np.where(
        mullion[..., None],
        np.array([0.0, 0.0, 0.0], dtype=np.float32),
        np.array([1.0, 0.72, 0.30], dtype=np.float32),
    )
    place("window", win_rgb, 0.15, 0.05, em=win_em)
    # River bed pebbles
    peb = np.sin(xx * 0.28) * np.cos(yy * 0.26) * 0.05 + noise_base * 0.03
    place(
        "brook",
        np.stack([0.16 + peb, 0.30 + peb, 0.34 + peb], axis=-1),
        0.42,
        0.04,
        peb * 1.4,
    )
    # Aquatic leaves & vibrant goldfish accent
    aq = np.sin(yy * 0.22) * 0.04 + noise_base * 0.025
    place(
        "aquatic",
        np.stack([0.18 + aq * 0.6, 0.62 + aq, 0.32 + aq * 0.6], axis=-1),
        0.48,
        0.0,
        aq * 1.2,
    )

    # Tangent-space normal map from height field
    dx = np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)
    dy = np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
    nz = np.ones_like(height) * 0.55
    nx, ny = -dx * 0.85, dy * 0.85
    norm_len = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    normal_rgb = np.stack([
        (nx / norm_len) * 0.5 + 0.5,
        (ny / norm_len) * 0.5 + 0.5,
        (nz / norm_len) * 0.5 + 0.5,
    ], axis=-1)

    orm_rgb = np.stack([ao, rough, metal], axis=-1)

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
        "orm": save_png(orm_rgb, os.path.join(ATLAS_DIR, "orm.png")),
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
    bsdf.inputs["Emission Strength"].default_value = 1.6
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    def load_img(path, colorspace):
        im = bpy.data.images.load(path, check_existing=True)
        im.colorspace_settings.name = colorspace
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = im
        return node

    t_alb = load_img(atlas_paths["albedo"], "sRGB")
    t_orm = load_img(atlas_paths["orm"], "Non-Color")
    t_nrm = load_img(atlas_paths["normal"], "Non-Color")
    t_em = load_img(atlas_paths["emissive"], "sRGB")

    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(t_orm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(t_alb.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.inputs["Strength"].default_value = 0.72
    nt.links.new(t_nrm.outputs["Color"], nrm_node.inputs["Color"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(t_em.outputs["Color"], bsdf.inputs["Emission Color"])

    # glTF AO wiring
    if "glTF Material Output" not in bpy.data.node_groups:
        ng = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        ng.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    ao_node = nt.nodes.new("ShaderNodeGroup")
    ao_node.node_tree = bpy.data.node_groups["glTF Material Output"]
    nt.links.new(sep.outputs["Red"], ao_node.inputs["Occlusion"])
    return mat


def island_height(x, y):
    """Smooth terrain elevation in Blender Z-up space (exports to Three.js Y-up: (x, z, -y))."""
    r = math.hypot(x, y)
    # Gentle rolling meadow rise behind cottage
    hill = 0.11 * math.exp(-((x + 0.52) ** 2 + (y - 0.52) ** 2) / 0.65)
    hill += 0.06 * math.exp(-((x - 0.62) ** 2 + (y - 0.48) ** 2) / 0.55)
    # Flatten cottage yard (-0.48, 0.25) and Gate plaza (0.0, 0.65)
    yard_flat = math.exp(-((x + 0.45) ** 2 + (y - 0.22) ** 2) / 0.22)
    gate_flat = math.exp(-((x) ** 2 + (y - 0.65) ** 2) / 0.18)
    h = hill * (1.0 - 0.75 * yard_flat) * (1.0 - 0.85 * gate_flat)
    # Winding brook running roughly along x = 0.18 * sin(y * 2.1) - 0.06
    brook_cx = 0.18 * math.sin(y * 2.1 + 0.4) - 0.06
    dist_b = abs(x - brook_cx)
    if dist_b < 0.20:
        t = dist_b / 0.20
        h -= 0.082 * (1.0 - t * t)
    # Soft beveled rim drop
    edge = max(abs(x), abs(y))
    if edge > 1.05:
        h -= (edge - 1.05) * 0.22
    return h


def add_bm_box(bm, center, size, tile_name, rot=(0, 0, 0)):
    mat = Matrix.Translation(Vector(center))
    mat = mat @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
    mat = mat @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    verts = res["verts"]
    faces = list({f for v in verts for f in v.link_faces})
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


def add_bm_sphere(bm, center, scale_xyz, segs, rings, tile_name):
    mat = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((scale_xyz[0], scale_xyz[1], scale_xyz[2], 1.0))
    res = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0, matrix=mat)
    verts = res["verts"]
    faces = list({f for v in verts for f in v.link_faces})
    bm.normal_update()
    set_tile_uvs(bm, faces, tile_name)
    return faces


def finalize(name, bm, mat):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = False
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    return obj


def build_terrain(mat):
    bm = bmesh.new()
    n = 30
    half = 1.22
    top_grid = []
    for iy in range(n + 1):
        row = []
        y = -half + (2.0 * half) * (iy / n)
        for ix in range(n + 1):
            x = -half + (2.0 * half) * (ix / n)
            # Round outer corners softly into a floating pastoral slab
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

    # Faceted dark underside bedrock tapering gently downward
    ring_perim = (
        [top_grid[0][ix] for ix in range(n)]
        + [top_grid[iy][n] for iy in range(n)]
        + [top_grid[n][ix] for ix in range(n, 0, -1)]
        + [top_grid[iy][0] for iy in range(n, 0, -1)]
    )
    mid_ring = []
    for v in ring_perim:
        depth = 0.16 + 0.05 * math.sin(v.co.x * 4.5 + v.co.y * 3.8)
        mid_ring.append(bm.verts.new((v.co.x * 0.88, v.co.y * 0.88, -depth)))
    bot_center = bm.verts.new((0.0, 0.0, -0.44))

    plen = len(ring_perim)
    rock_faces = []
    for i in range(plen):
        j = (i + 1) % plen
        rock_faces.append(bm.faces.new((ring_perim[i], mid_ring[i], mid_ring[j], ring_perim[j])))
        rock_faces.append(bm.faces.new((mid_ring[i], bot_center, mid_ring[j])))
    bm.normal_update()
    set_tile_uvs(bm, rock_faces, "bedrock")

    # Stepping stones leading from cottage porch to brook footbridge & Gate
    stone_pts = [
        (-0.46, 0.02), (-0.36, -0.02), (-0.25, -0.05),
        (0.18, 0.02), (0.14, 0.16), (0.08, 0.30), (0.04, 0.44), (0.01, 0.56),
    ]
    for sx, sy in stone_pts:
        sz = island_height(sx, sy) + 0.008
        add_bm_cyl(bm, (sx, sy, sz), 0.048, 0.045, 0.02, 7, "stone")

    return finalize("pastoral_terrain", bm, mat)


def build_cottage_and_timber(mat):
    bm = bmesh.new()
    # Canonical whitewashed European stucco cottage on left-rear terrace (Blender X=-0.52, Y=0.22)
    cx, cy = -0.52, 0.22
    gz = island_height(cx, cy) - 0.01
    # Stone foundation plinth
    add_bm_box(bm, (cx, cy, gz + 0.03), (0.48, 0.34, 0.08), "stone")
    # Main stucco walls
    add_bm_box(bm, (cx, cy, gz + 0.18), (0.44, 0.30, 0.24), "stucco")
    # Pitched dark-slate gable roof (two tilted slabs)
    add_bm_box(bm, (cx, cy - 0.095, gz + 0.36), (0.50, 0.22, 0.032), "slate", rot=(0.56, 0, 0))
    add_bm_box(bm, (cx, cy + 0.095, gz + 0.36), (0.50, 0.22, 0.032), "slate", rot=(-0.56, 0, 0))
    # Gable triangles as tapered prism boxes
    add_bm_box(bm, (cx - 0.20, cy, gz + 0.33), (0.04, 0.20, 0.10), "stucco")
    add_bm_box(bm, (cx + 0.20, cy, gz + 0.33), (0.04, 0.20, 0.10), "stucco")
    # Stone chimney
    add_bm_box(bm, (cx - 0.13, cy + 0.07, gz + 0.45), (0.06, 0.06, 0.18), "stone")
    # Timber porch veranda & posts facing front (-Y)
    add_bm_box(bm, (cx, cy - 0.19, gz + 0.035), (0.34, 0.10, 0.03), "timber")
    add_bm_box(bm, (cx, cy - 0.19, gz + 0.24), (0.34, 0.11, 0.02), "slate", rot=(0.24, 0, 0))
    for px in (cx - 0.14, cx + 0.14):
        add_bm_box(bm, (px, cy - 0.22, gz + 0.14), (0.02, 0.02, 0.18), "timber")
    # Timber door + warm glowing windows
    add_bm_box(bm, (cx, cy - 0.152, gz + 0.125), (0.065, 0.015, 0.13), "timber")
    for wx in (cx - 0.12, cx + 0.12):
        add_bm_box(bm, (wx, cy - 0.152, gz + 0.19), (0.068, 0.016, 0.068), "window")
        add_bm_box(bm, (wx, cy + 0.152, gz + 0.19), (0.068, 0.016, 0.068), "window")
    add_bm_box(bm, (cx + 0.222, cy, gz + 0.19), (0.016, 0.075, 0.068), "window")

    # Arched wooden footbridge spanning the brook around y = -0.02
    bx, by = -0.06, -0.02
    for step in range(-3, 4):
        sx = bx + step * 0.068
        arch = 0.055 * (1.0 - (step / 3.2) ** 2)
        add_bm_box(bm, (sx, by, 0.018 + arch), (0.064, 0.18, 0.018), "timber")
    for ry in (by - 0.085, by + 0.085):
        for px in (bx - 0.18, bx, bx + 0.18):
            add_bm_box(bm, (px, ry, 0.085), (0.018, 0.018, 0.11), "timber")
        add_bm_box(bm, (bx, ry, 0.135), (0.40, 0.018, 0.016), "timber")

    # Low wooden pasture fence bordering tilled soil plot
    for i in range(6):
        fx = -0.92 + i * 0.13
        fy = -0.20
        fz = island_height(fx, fy)
        add_bm_box(bm, (fx, fy, fz + 0.045), (0.018, 0.018, 0.095), "timber")
    add_bm_box(bm, (-0.59, -0.20, island_height(-0.59, -0.20) + 0.072), (0.68, 0.014, 0.014), "timber")
    add_bm_box(bm, (-0.59, -0.20, island_height(-0.59, -0.20) + 0.036), (0.68, 0.014, 0.014), "timber")

    # Raised farm furrow strips inside dark-soil garden plot
    for row_i in range(5):
        ry = -0.76 + row_i * 0.11
        add_bm_box(bm, (-0.60, ry, island_height(-0.60, ry) + 0.015), (0.56, 0.055, 0.028), "soil")

    return finalize("cottage_and_timber", bm, mat)


def build_foliage_orchard(mat):
    bm = bmesh.new()
    trees = [
        (-0.88, 0.56, 0.28, "foliage"),
        (-0.74, 0.72, 0.22, "foliage2"),
        (-0.18, 0.62, 0.20, "foliage"),
        (0.68, 0.56, 0.26, "foliage2"),
        (0.84, 0.22, 0.21, "foliage"),
        (0.42, -0.18, 0.18, "foliage2"),
        (-0.92, -0.02, 0.19, "foliage2"),
    ]
    for tx, ty, h, f_tile in trees:
        gz = island_height(tx, ty) - 0.01
        add_bm_cyl(bm, (tx, ty, gz + h * 0.36), 0.028, 0.018, h * 0.72, 7, "bark")
        # Multi-lobe organic crown (no raw cones!)
        cr = h * 0.42
        add_bm_sphere(bm, (tx, ty, gz + h * 0.80), (cr, cr * 0.94, cr * 0.78), 10, 7, f_tile)
        add_bm_sphere(bm, (tx + cr * 0.52, ty + cr * 0.22, gz + h * 0.70), (cr * 0.68, cr * 0.64, cr * 0.56), 8, 6, "foliage" if f_tile == "foliage2" else "foliage2")
        add_bm_sphere(bm, (tx - cr * 0.48, ty - cr * 0.20, gz + h * 0.68), (cr * 0.62, cr * 0.60, cr * 0.52), 8, 6, f_tile)
    return finalize("foliage_orchard", bm, mat)


def build_monolith_gate(mat):
    bm = bmesh.new()
    # Sleek matte-black obsidian/titanium Gate/Door upright at (0.0, 0.64) — open aperture facing -Y (front in Three.js +Z)
    gx, gy = 0.0, 0.64
    gz = island_height(gx, gy) - 0.01
    add_bm_box(bm, (gx, gy, gz + 0.025), (0.64, 0.34, 0.06), "stone")
    add_bm_box(bm, (gx, gy, gz + 0.06), (0.56, 0.24, 0.03), "obsidian")
    # Left & right Gate pillars + top lintel (aperture = 0.38 wide x 0.58 tall)
    add_bm_box(bm, (gx - 0.23, gy, gz + 0.37), (0.08, 0.14, 0.62), "obsidian")
    add_bm_box(bm, (gx + 0.23, gy, gz + 0.37), (0.08, 0.14, 0.62), "obsidian")
    add_bm_box(bm, (gx, gy, gz + 0.70), (0.54, 0.16, 0.08), "obsidian")
    # Subtle antique-brass bevel trim flanking the doorway threshold
    add_bm_box(bm, (gx - 0.185, gy - 0.072, gz + 0.365), (0.014, 0.014, 0.58), "brass")
    add_bm_box(bm, (gx + 0.185, gy - 0.072, gz + 0.365), (0.014, 0.014, 0.58), "brass")
    add_bm_box(bm, (gx, gy - 0.072, gz + 0.655), (0.38, 0.014, 0.014), "brass")

    # Sleek obsidian + brass pedestal beside the Gate holding the 5-kg crystal ecosphere (Blender X=0.58, Y=0.34 -> Three.js X=0.58, Z=-0.34)
    px, py = 0.58, 0.34
    pz = island_height(px, py) - 0.01
    add_bm_cyl(bm, (px, py, pz + 0.04), 0.14, 0.12, 0.08, 16, "obsidian")
    add_bm_cyl(bm, (px, py, pz + 0.13), 0.055, 0.045, 0.14, 14, "obsidian")
    add_bm_cyl(bm, (px, py, pz + 0.205), 0.105, 0.115, 0.028, 18, "brass")
    return finalize("monolith_gate", bm, mat)


def build_ecosphere_contents(mat):
    """Sculpted river pebbles & curved multi-segment Vallisneria leaf ribbons sitting at pedestal top."""
    bm = bmesh.new()
    px, py = 0.58, 0.34
    base_z = island_height(px, py) - 0.01 + 0.22 + 0.06  # right inside bottom of glass sphere
    pebbles = [
        (-0.04, -0.02, 0.036, 0.028, 0.018),
        (0.035, 0.025, 0.032, 0.026, 0.016),
        (0.005, -0.04, 0.028, 0.022, 0.015),
        (-0.025, 0.042, 0.030, 0.025, 0.016),
        (0.055, -0.015, 0.026, 0.020, 0.014),
    ]
    for dx, dy, sx, sy, sz in pebbles:
        add_bm_sphere(bm, (px + dx, py + dy, base_z + sz * 0.4), (sx, sy, sz), 7, 5, "brook")

    # Curved multi-segment aquatic leaf ribbons (no raw cones!)
    strands = [(-0.035, -0.01, 0.18, 0.2), (0.025, 0.01, 0.16, -0.6), (0.0, -0.03, 0.14, 1.3), (-0.015, 0.03, 0.15, 2.2)]
    for dx, dy, length, ang in strands:
        ca, sa = math.cos(ang), math.sin(ang)
        segs = 5
        prev_l = prev_r = None
        faces = []
        for s in range(segs + 1):
            t = s / segs
            w = 0.014 * (1.0 - t * 0.72)
            sway = math.sin(t * 2.4) * 0.026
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

    return finalize("ecosphere_contents", bm, mat)


def main():
    clear_scene()
    bpy.context.scene["remastered"] = True
    atlas_paths = generate_atlas(ATLAS_SIZE)
    mat = make_atlas_material("Pocket647_PBR", atlas_paths)
    objs = [
        build_terrain(mat),
        build_cottage_and_timber(mat),
        build_foliage_orchard(mat),
        build_monolith_gate(mat),
        build_ecosphere_contents(mat),
    ]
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
        export_image_quality=76,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"[build-pocket647] Exported {out_path} ({os.path.getsize(out_path)} bytes)")


if __name__ == "__main__":
    main()
