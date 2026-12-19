#!/usr/bin/env python3
"""
Ephemeris v27.0.0 — Reproducible Blender 4.5 LTS Hard-Sci-Fi Warship Builder.

Generates a shared 1024x1024 procedural PBR hull-plating atlas (Albedo, ORM,
tangent-space Normal, Emissive) using numpy, builds 4 silhouette-distinct
hard-sci-fi warships aligned nose-forward along +X, Smart-UV projects them
onto the PBR atlas, wires Principled BSDF + glTF Material Output (Occlusion),
and exports Draco-compressed WebP GLBs directly into public/models/.

Usage:
  blender --background --python scripts/build-warships-blender.py
"""

import math
import os
import random
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS_DIR = os.path.join(REPO_ROOT, "public", "models")
ATLAS_DIR = "/tmp/ephemeris_warship_atlas_v27"
os.makedirs(ATLAS_DIR, exist_ok=True)
os.makedirs(MODELS_DIR, exist_ok=True)

ATLAS_SIZE = 1024


def generate_hull_atlas(size=ATLAS_SIZE):
    """Synthesize crisp hard-sci-fi armor plating PBR maps via numpy."""
    rng = np.random.default_rng(20261219)
    h_idx = np.zeros((size, size), dtype=np.float32)
    ao = np.ones((size, size), dtype=np.float32)
    rough = np.full((size, size), 0.44, dtype=np.float32)
    metal = np.full((size, size), 0.78, dtype=np.float32)
    albedo = np.zeros((size, size, 3), dtype=np.float32)
    emissive = np.zeros((size, size, 3), dtype=np.float32)

    # Base gunmetal titanium gradient + brushed anisotropic grain
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    brush_x = rng.normal(0.0, 0.014, (size, 1)).astype(np.float32)
    grain = rng.normal(0.0, 0.012, (size, size)).astype(np.float32)
    base_col = np.array([0.28, 0.32, 0.38], dtype=np.float32)
    albedo[:, :, 0] = np.clip(base_col[0] + brush_x + grain, 0.08, 0.92)
    albedo[:, :, 1] = np.clip(base_col[1] + brush_x + grain, 0.08, 0.92)
    albedo[:, :, 2] = np.clip(base_col[2] + brush_x + grain, 0.10, 0.95)

    # Macro & micro beveled hull plates
    def draw_plate_grid(nx, ny, seam_px, height_amp, tone_jitter, min_r, max_r, min_m, max_m):
        pw = size // nx
        ph = size // ny
        for gy in range(ny):
            y0 = gy * ph
            y1 = size if gy == ny - 1 else (gy + 1) * ph
            for gx in range(nx):
                x0 = gx * pw
                x1 = size if gx == nx - 1 else (gx + 1) * pw
                tone = rng.uniform(-tone_jitter, tone_jitter)
                cool = rng.uniform(-0.025, 0.03)
                albedo[y0:y1, x0:x1, 0] = np.clip(albedo[y0:y1, x0:x1, 0] + tone - cool * 0.5, 0.10, 0.85)
                albedo[y0:y1, x0:x1, 1] = np.clip(albedo[y0:y1, x0:x1, 1] + tone, 0.10, 0.85)
                albedo[y0:y1, x0:x1, 2] = np.clip(albedo[y0:y1, x0:x1, 2] + tone + cool, 0.12, 0.88)

                h_val = rng.uniform(0.35, 0.95) * height_amp
                h_idx[y0:y1, x0:x1] += h_val
                rough[y0:y1, x0:x1] = np.clip(rng.uniform(min_r, max_r) + grain[y0:y1, x0:x1] * 2.0, 0.18, 0.92)
                metal[y0:y1, x0:x1] = np.clip(rng.uniform(min_m, max_m), 0.25, 0.96)

                # Recessed dark expansion seams & AO crevices
                s = seam_px
                h_idx[y0:min(y1, y0 + s), x0:x1] -= height_amp * 1.15
                h_idx[max(y0, y1 - s):y1, x0:x1] -= height_amp * 1.15
                h_idx[y0:y1, x0:min(x1, x0 + s)] -= height_amp * 1.15
                h_idx[y0:y1, max(x0, x1 - s):x1] -= height_amp * 1.15

                ao[y0:min(y1, y0 + s * 2), x0:x1] *= 0.48
                ao[max(y0, y1 - s * 2):y1, x0:x1] *= 0.48
                ao[y0:y1, x0:min(x1, x0 + s * 2)] *= 0.48
                ao[y0:y1, max(x0, x1 - s * 2):x1] *= 0.48

                albedo[y0:min(y1, y0 + s), x0:x1] *= 0.42
                albedo[max(y0, y1 - s):y1, x0:x1] *= 0.42
                albedo[y0:y1, x0:min(x1, x0 + s)] *= 0.42
                albedo[y0:y1, max(x0, x1 - s):x1] *= 0.42

                # Corner fastener rivets on larger plates
                if nx <= 12 and (x1 - x0) > 24 and (y1 - y0) > 24:
                    pad = s + 5
                    for ry in (y0 + pad, y1 - pad):
                        for rx in (x0 + pad, x1 - pad):
                            h_idx[ry - 2:ry + 2, rx - 2:rx + 2] += height_amp * 0.45
                            ao[ry - 3:ry + 3, rx - 3:rx + 3] *= 0.85

                # Subtle bevel edge-wear specular highlight along plate borders
                if nx <= 10 and (x1 - x0) > 20 and (y1 - y0) > 20:
                    eb = s + 2
                    albedo[y0 + s:y0 + eb, x0 + s:x1 - s] = np.clip(albedo[y0 + s:y0 + eb, x0 + s:x1 - s] * 1.18, 0.0, 0.92)
                    rough[y0 + s:y0 + eb, x0 + s:x1 - s] = np.clip(rough[y0 + s:y0 + eb, x0 + s:x1 - s] * 0.72, 0.16, 0.92)

                # Occasional matte thermal-ceramic, copper MLI foil, or tactical squadron stripe
                roll = rng.random()
                if nx <= 10 and roll < 0.14:
                    # Tactical ochre-gold squadron stripe (Expanse / Homeworld industrial cue)
                    stripe_h = max(4, (y1 - y0) // 6)
                    sy = y0 + (y1 - y0) // 3
                    albedo[sy:sy + stripe_h, x0 + s + 2:x1 - s - 2] = np.array([0.74, 0.50, 0.16], dtype=np.float32)
                    rough[sy:sy + stripe_h, x0 + s + 2:x1 - s - 2] = 0.68
                    metal[sy:sy + stripe_h, x0 + s + 2:x1 - s - 2] = 0.18
                elif nx <= 10 and roll < 0.25:
                    # Slate-blue hull numbering band
                    stripe_h = max(4, (y1 - y0) // 5)
                    sy = y0 + (y1 - y0) // 2
                    albedo[sy:sy + stripe_h, x0 + s + 2:x1 - s - 2] = np.array([0.20, 0.34, 0.50], dtype=np.float32)
                    rough[sy:sy + stripe_h, x0 + s + 2:x1 - s - 2] = 0.62
                    metal[sy:sy + stripe_h, x0 + s + 2:x1 - s - 2] = 0.28
                elif nx <= 10 and roll < 0.34:
                    # Dark ceramic thermal heat-shield tile
                    albedo[y0 + s:y1 - s, x0 + s:x1 - s] *= 0.56
                    rough[y0 + s:y1 - s, x0 + s:x1 - s] = 0.82
                    metal[y0 + s:y1 - s, x0 + s:x1 - s] = 0.22
                elif nx <= 10 and roll < 0.41:
                    # Crinkled gold/amber Kapton MLI thermal blanket bay
                    albedo[y0 + s + 2:y1 - s - 2, x0 + s + 2:x1 - s - 2] = np.array([0.72, 0.51, 0.18], dtype=np.float32)
                    rough[y0 + s + 2:y1 - s - 2, x0 + s + 2:x1 - s - 2] = 0.30
                    metal[y0 + s + 2:y1 - s - 2, x0 + s + 2:x1 - s - 2] = 0.92
                    h_idx[y0 + s + 2:y1 - s - 2, x0 + s + 2:x1 - s - 2] += rng.normal(0.0, 0.22, (max(1, y1 - y0 - 2 * s - 4), max(1, x1 - x0 - 2 * s - 4))).astype(np.float32)

    draw_plate_grid(8, 8, 3, 0.85, 0.085, 0.34, 0.62, 0.64, 0.90)
    draw_plate_grid(24, 24, 2, 0.36, 0.032, 0.36, 0.72, 0.58, 0.88)

    # Subtle recessed louver/rib bands along mid-strip of atlas
    for y in range(size // 4, (size // 4) + 64, 8):
        h_idx[y:y + 3, :] -= 0.72
        ao[y:y + 4, :] *= 0.55

    # Sparse crisp deck viewport strips & tiny amber/cyan marker windows (no neon bars)
    for _ in range(95):
        wx = int(rng.integers(24, size - 64))
        wy = int(rng.integers(24, size - 24))
        count = int(rng.integers(3, 8))
        warm = rng.random() < 0.68
        wcol = np.array([1.0, 0.74, 0.36], dtype=np.float32) if warm else np.array([0.48, 0.86, 1.0], dtype=np.float32)
        for k in range(count):
            px = wx + k * 7
            if px + 4 < size:
                emissive[wy:wy + 3, px:px + 4] = wcol * rng.uniform(0.65, 1.0)
                albedo[wy:wy + 3, px:px + 4] = np.clip(wcol * 0.65, 0.1, 1.0)

    # Subtle soft RCS soot / micrometeorite weathering
    wx_n = np.sin(xx * 0.017) * np.cos(yy * 0.023) * 0.5 + 0.5
    weath = 0.88 + 0.12 * wx_n
    albedo = np.clip(albedo * weath[:, :, None], 0.0, 1.0)

    # Tangent-space OpenGL normal map from heightfield Sobel derivatives
    dx = (np.roll(h_idx, -1, axis=1) - np.roll(h_idx, 1, axis=1)) * 2.4
    dy = (np.roll(h_idx, -1, axis=0) - np.roll(h_idx, 1, axis=0)) * 2.4
    nx_n = -dx
    ny_n = dy
    nz_n = np.ones_like(h_idx)
    norm_len = np.sqrt(nx_n * nx_n + ny_n * ny_n + nz_n * nz_n) + 1e-6
    normal_rgb = np.stack([
        (nx_n / norm_len) * 0.5 + 0.5,
        (ny_n / norm_len) * 0.5 + 0.5,
        (nz_n / norm_len) * 0.5 + 0.5,
    ], axis=-1)

    orm_rgb = np.stack([
        np.clip(ao, 0.25, 1.0),
        np.clip(rough, 0.18, 0.94),
        np.clip(metal, 0.12, 0.96),
    ], axis=-1)

    def save_png(arr_rgb, filename, colorspace="sRGB"):
        path = os.path.join(ATLAS_DIR, filename)
        rgba = np.ones((size, size, 4), dtype=np.float32)
        rgba[:, :, :3] = np.clip(arr_rgb, 0.0, 1.0)
        img = bpy.data.images.new(filename, width=size, height=size, alpha=False)
        img.colorspace_settings.name = colorspace
        img.pixels.foreach_set(rgba.ravel())
        img.filepath_raw = path
        img.file_format = "PNG"
        img.save()
        bpy.data.images.remove(img)
        return path

    return {
        "albedo": save_png(albedo, "albedo.png", "sRGB"),
        "orm": save_png(orm_rgb, "orm.png", "Non-Color"),
        "normal": save_png(normal_rgb, "normal.png", "Non-Color"),
        "emissive": save_png(emissive, "emissive.png", "sRGB"),
    }


def make_hull_material(name, atlas_paths):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (600, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (260, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    def load_tex(path, non_color=False, loc=(-400, 0)):
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.location = loc
        img = bpy.data.images.load(path, check_existing=True)
        if non_color:
            img.colorspace_settings.name = "Non-Color"
        tex.image = img
        return tex

    t_alb = load_tex(atlas_paths["albedo"], False, (-420, 320))
    t_orm = load_tex(atlas_paths["orm"], True, (-420, 40))
    t_nrm = load_tex(atlas_paths["normal"], True, (-420, -240))
    t_emi = load_tex(atlas_paths["emissive"], False, (-420, -520))

    sep = nt.nodes.new("ShaderNodeSeparateColor")
    sep.location = (-120, 40)
    nt.links.new(t_orm.outputs["Color"], sep.inputs["Color"])

    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.location = (-100, -240)
    nrm_node.inputs["Strength"].default_value = 1.0
    nt.links.new(t_nrm.outputs["Color"], nrm_node.inputs["Color"])

    # Dedicated glTF Settings node so Occlusion (R channel of ORM) exports into glTF JSON
    gltf_group = bpy.data.node_groups.get("glTF Material Output")
    if gltf_group is None:
        gltf_group = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        gltf_group.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    gltf_out = nt.nodes.new("ShaderNodeGroup")
    gltf_out.node_tree = gltf_group
    gltf_out.location = (300, -320)
    nt.links.new(sep.outputs["Red"], gltf_out.inputs["Occlusion"])

    nt.links.new(t_alb.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(t_emi.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 1.45
    return mat


def make_engine_material(name, hex_rgb=(0.42, 0.84, 1.0), strength=2.6):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.08, 0.14, 0.22, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.65
    bsdf.inputs["Roughness"].default_value = 0.28
    bsdf.inputs["Emission Color"].default_value = (hex_rgb[0], hex_rgb[1], hex_rgb[2], 1.0)
    bsdf.inputs["Emission Strength"].default_value = strength
    return mat


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def add_box(bm, loc, scale, rot=(0.0, 0.0, 0.0), bevel=0.0):
    m = Matrix.Translation(loc) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X") @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    verts = res["verts"]
    if bevel > 0.0:
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)


def add_cyl(bm, loc, r1, r2, depth, segs=12, rot=(0.0, math.pi / 2, 0.0)):
    m = Matrix.Translation(loc) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth, matrix=m)


def add_torus(bm, loc, major_r, minor_r, maj_seg=24, min_seg=8, rot=(0.0, math.pi / 2, 0.0)):
    m = Matrix.Translation(loc) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
    ring_verts = []
    for i in range(maj_seg):
        a = (i / maj_seg) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        sub = []
        for j in range(min_seg):
            b = (j / min_seg) * math.tau
            cb, sb = math.cos(b), math.sin(b)
            rr = major_r + minor_r * cb
            p = m @ Vector((rr * ca, rr * sa, minor_r * sb))
            sub.append(bm.verts.new(p))
        ring_verts.append(sub)
    for i in range(maj_seg):
        ni = (i + 1) % maj_seg
        for j in range(min_seg):
            nj = (j + 1) % min_seg
            bm.faces.new((ring_verts[i][j], ring_verts[ni][j], ring_verts[ni][nj], ring_verts[i][nj]))


def finalize_mesh(name, bm, mat, smooth_angle_deg=32.0):
    mesh = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(58.0), island_margin=0.008, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")

    # Angle-based smooth shading + weighted normals for crisp studio specular flow on curved armor/nozzles
    for poly in obj.data.polygons:
        poly.use_smooth = True
    try:
        obj.data.set_sharp_from_angle(angle=math.radians(smooth_angle_deg))
    except Exception:
        pass
    try:
        wn = obj.modifiers.new(name="WeightedNormal", type="WEIGHTED_NORMAL")
        wn.keep_sharp = True
        bpy.ops.object.modifier_apply(modifier=wn.name)
    except Exception:
        pass
    return obj


def build_dreadnought(hull_mat, eng_mat):
    """Constantinople / Ultimate Law Stellar-Class Dreadnought (nose +X)."""
    bm = bmesh.new()
    # Continuous sloped wedge armored hull & dorsal spine
    add_box(bm, (0.12, 0.0, 0.0), (1.42, 0.34, 0.24), bevel=0.025)
    add_box(bm, (0.68, 0.0, -0.01), (0.68, 0.22, 0.16), rot=(0.0, 0.08, 0.0), bevel=0.02)
    add_box(bm, (1.02, 0.0, -0.025), (0.34, 0.10, 0.09), bevel=0.012)
    # Recessed spinal railgun trench shoulders
    for sy in (-0.11, 0.11):
        add_box(bm, (0.76, sy, 0.045), (0.72, 0.065, 0.055), bevel=0.008)
    # Armored dorsal command citadel + sensor mast
    add_box(bm, (-0.14, 0.0, 0.19), (0.48, 0.20, 0.14), bevel=0.018)
    add_box(bm, (-0.18, 0.0, 0.29), (0.24, 0.13, 0.09), bevel=0.01)
    add_cyl(bm, (-0.12, 0.0, 0.42), 0.012, 0.005, 0.24, 8, (0.0, 0.0, 0.0))
    add_cyl(bm, (-0.12, 0.0, 0.46), 0.065, 0.018, 0.028, 12, (0.0, 0.0, 0.0))
    # Dorsal & ventral turret batteries + VLS missile pods
    for tx in (0.34, 0.08):
        add_box(bm, (tx, 0.0, 0.155), (0.14, 0.12, 0.05), bevel=0.006)
        add_cyl(bm, (tx + 0.08, -0.022, 0.16), 0.007, 0.007, 0.16, 6)
        add_cyl(bm, (tx + 0.08, 0.022, 0.16), 0.007, 0.007, 0.16, 6)
    for sy in (-0.23, 0.23):
        for sx in (0.22, -0.22):
            add_box(bm, (sx, sy, 0.0), (0.34, 0.14, 0.18), bevel=0.015)
        add_box(bm, (0.0, sy * 1.15, 0.0), (0.86, 0.075, 0.095), bevel=0.008)
    # 4 heavy beveled heat-sink radiator fins (angled X-wing pattern)
    for sy in (-1, 1):
        for sz in (-1, 1):
            ang = sy * sz * 0.62
            add_box(bm, (-0.64, sy * 0.34, sz * 0.24), (0.52, 0.32, 0.022), rot=(ang, 0.0, 0.0), bevel=0.004)
            add_box(bm, (-0.64, sy * 0.20, sz * 0.14), (0.48, 0.04, 0.04), rot=(ang, 0.0, 0.0))
    # Armored aft reactor block & 4 magnetic-nozzle fusion engine bells
    add_box(bm, (-0.78, 0.0, 0.0), (0.46, 0.40, 0.30), bevel=0.022)
    eng_bm = bmesh.new()
    for ey in (-0.11, 0.11):
        for ez in (-0.08, 0.08):
            add_cyl(bm, (-1.04, ey, ez), 0.076, 0.052, 0.22, 14)
            add_torus(bm, (-1.09, ey, ez), 0.068, 0.009, 14, 6)
            add_cyl(eng_bm, (-1.13, ey, ez), 0.054, 0.042, 0.04, 12)
    # Greeble armor ribs along main hull flanks
    for gx in (-0.42, -0.18, 0.08, 0.36, 0.62):
        add_box(bm, (gx, 0.0, 0.0), (0.045, 0.37, 0.26), bevel=0.004)
    hull = finalize_mesh("dreadnought_hull", bm, hull_mat)
    engines = finalize_mesh("dreadnought_throats", eng_bm, eng_mat)
    return [hull, engines]


def build_natural_selection(hull_mat, eng_mat):
    """Natural Selection Fast Destroyer (solid continuous keel spine, zero gaps, nose +X)."""
    bm = bmesh.new()
    # Solid continuous tapered wedge hull
    add_box(bm, (0.14, 0.0, 0.0), (1.72, 0.22, 0.18), bevel=0.02)
    add_box(bm, (0.82, 0.0, -0.01), (0.72, 0.13, 0.11), bevel=0.014)
    add_box(bm, (1.16, 0.0, -0.018), (0.38, 0.065, 0.06), bevel=0.008)
    # Heavy ventral armored keel connecting prow directly to aft drive block (zero floating gap!)
    add_box(bm, (-0.18, 0.0, -0.10), (1.42, 0.14, 0.09), bevel=0.012)
    add_box(bm, (-0.28, 0.0, 0.10), (1.18, 0.12, 0.075), bevel=0.01)
    # Forward sensor ring collar & bridge tower
    add_torus(bm, (0.36, 0.0, 0.0), 0.175, 0.022, 20, 6)
    add_box(bm, (0.05, 0.0, 0.17), (0.36, 0.13, 0.10), bevel=0.012)
    add_cyl(bm, (0.10, 0.0, 0.30), 0.009, 0.004, 0.22, 8, (0.0, 0.0, 0.0))
    # Twin flanking armored drive nacelles fused to hull via heavy struts
    for sy in (-0.24, 0.24):
        add_box(bm, (-0.42, sy * 0.55, 0.0), (0.62, 0.16, 0.08), bevel=0.008)
        add_box(bm, (-0.58, sy, 0.0), (0.72, 0.14, 0.16), bevel=0.016)
        add_box(bm, (-0.34, sy * 1.48, 0.0), (0.48, 0.20, 0.018), bevel=0.004)
    # Aft engine housing + 3 fusion nozzles
    add_box(bm, (-0.82, 0.0, 0.0), (0.38, 0.30, 0.24), bevel=0.02)
    eng_bm = bmesh.new()
    for ey, ez, rr in ((0.0, 0.0, 0.078), (-0.24, 0.0, 0.058), (0.24, 0.0, 0.058)):
        add_cyl(bm, (-1.04, ey, ez), rr, rr * 0.68, 0.20, 14)
        add_cyl(eng_bm, (-1.12, ey, ez), rr * 0.72, rr * 0.52, 0.035, 12)
    hull = finalize_mesh("natural_selection_hull", bm, hull_mat)
    engines = finalize_mesh("natural_selection_throats", eng_bm, eng_mat)
    return [hull, engines]


def build_ring_carrier(hull_mat, eng_mat):
    """Asian Fleet Centrifuge Carrier (solid axial spine + twin armored habitat rings, nose +X)."""
    bm = bmesh.new()
    # Solid heavy axial hangar/command spine running full ship length
    add_box(bm, (0.05, 0.0, 0.0), (1.92, 0.28, 0.24), bevel=0.022)
    add_box(bm, (0.86, 0.0, 0.0), (0.46, 0.20, 0.17), bevel=0.018)
    add_box(bm, (0.38, 0.0, 0.17), (0.42, 0.16, 0.10), bevel=0.012)
    # Twin armored centrifuge rings with 6 gusseted radial spokes each
    for rx in (-0.18, 0.24):
        add_torus(bm, (rx, 0.0, 0.0), 0.54, 0.058, 28, 10)
        for s in range(6):
            ang = (s / 6.0) * math.tau
            cy = math.cos(ang) * 0.27
            cz = math.sin(ang) * 0.27
            add_box(bm, (rx, cy, cz), (0.065, 0.48, 0.048), rot=(ang, 0.0, 0.0), bevel=0.005)
        # External docked shuttle bay pods on ring rim
        for s in range(0, 6, 2):
            ang = (s / 6.0) * math.tau + 0.52
            add_box(bm, (rx, math.cos(ang) * 0.58, math.sin(ang) * 0.58), (0.18, 0.10, 0.10), rot=(ang, 0.0, 0.0), bevel=0.008)
    # Dorsal & ventral radiator wings aft
    for sz in (-0.28, 0.28):
        add_box(bm, (-0.72, 0.0, sz), (0.56, 0.024, 0.26), bevel=0.004)
    # Aft heavy engine block + 4 nozzles
    add_box(bm, (-0.88, 0.0, 0.0), (0.36, 0.36, 0.32), bevel=0.02)
    eng_bm = bmesh.new()
    for ey in (-0.10, 0.10):
        for ez in (-0.09, 0.09):
            add_cyl(bm, (-1.10, ey, ez), 0.072, 0.048, 0.18, 14)
            add_cyl(eng_bm, (-1.17, ey, ez), 0.050, 0.038, 0.035, 12)
    hull = finalize_mesh("ring_carrier_hull", bm, hull_mat)
    engines = finalize_mesh("ring_carrier_throats", eng_bm, eng_mat)
    return [hull, engines]


def build_gravity_frigate(hull_mat, eng_mat):
    """Gravity GW-Antenna Frigate (slender armored hull + forward helical GW rings, nose +X)."""
    bm = bmesh.new()
    add_box(bm, (-0.02, 0.0, 0.0), (1.76, 0.20, 0.16), bevel=0.018)
    add_box(bm, (0.76, 0.0, 0.0), (0.42, 0.12, 0.11), bevel=0.012)
    # Forward helical GW resonance emitter rings supported on 4 longitudinal rails
    for rx in (0.44, 0.62, 0.80):
        add_torus(bm, (rx, 0.0, 0.0), 0.24, 0.024, 24, 8)
    for ang in (0.0, math.pi / 2, math.pi, 1.5 * math.pi):
        add_box(bm, (0.62, math.cos(ang) * 0.22, math.sin(ang) * 0.22), (0.58, 0.03, 0.03), bevel=0.004)
    # Shielded reactor core + comms dish + compact heat-sink vanes
    add_cyl(bm, (-0.20, 0.0, 0.0), 0.16, 0.16, 0.34, 16)
    add_cyl(bm, (-0.18, 0.0, 0.26), 0.095, 0.015, 0.05, 14, (0.0, 0.0, 0.0))
    for sy in (-0.28, 0.28):
        add_box(bm, (-0.54, sy, 0.0), (0.44, 0.32, 0.018), bevel=0.004)
    add_box(bm, (-0.82, 0.0, 0.0), (0.34, 0.26, 0.20), bevel=0.018)
    eng_bm = bmesh.new()
    for ey in (-0.075, 0.075):
        add_cyl(bm, (-1.04, ey, 0.0), 0.062, 0.044, 0.18, 14)
        add_cyl(eng_bm, (-1.11, ey, 0.0), 0.044, 0.034, 0.032, 12)
    hull = finalize_mesh("gravity_frigate_hull", bm, hull_mat)
    engines = finalize_mesh("gravity_frigate_throats", eng_bm, eng_mat)
    return [hull, engines]


def build_curvature_halo(hull_mat, eng_mat):
    """Halo Relativistic Curvature-Drive Starship — sleek wide manta-wedge with 3 heavy field coils (+X)."""
    bm = bmesh.new()
    # Wide sculpted manta-wedge armored body (no skinny pencil cylinder)
    add_box(bm, (0.04, 0.0, 0.0), (1.36, 0.44, 0.16), bevel=0.024)
    add_box(bm, (0.58, 0.0, -0.008), (0.68, 0.28, 0.12), rot=(0.0, 0.06, 0.0), bevel=0.018)
    add_box(bm, (0.96, 0.0, -0.018), (0.38, 0.12, 0.07), bevel=0.01)
    # Swept manta-wing armored shoulders & dorsal/ventral stabilizer fins
    for sy in (-1, 1):
        add_box(bm, (-0.18, sy * 0.36, 0.0), (0.92, 0.34, 0.055), rot=(0.0, 0.0, -sy * 0.28), bevel=0.01)
        add_box(bm, (-0.42, sy * 0.56, 0.0), (0.54, 0.22, 0.028), rot=(0.0, 0.0, -sy * 0.42), bevel=0.005)
    for sz in (-1, 1):
        add_box(bm, (-0.36, 0.0, sz * 0.19), (0.64, 0.028, 0.18), rot=(0.0, sz * 0.18, 0.0), bevel=0.005)
    # Armored bridge fairing + recessed forward sensor mast
    add_box(bm, (0.28, 0.0, 0.115), (0.42, 0.18, 0.08), bevel=0.012)
    add_cyl(bm, (1.14, 0.0, -0.015), 0.009, 0.004, 0.26, 8)
    # 3 heavy beveled Alcubierre/Fuchs curvature-drive field coils with glowing inner cyan tracks
    eng_bm = bmesh.new()
    for rx, rr in ((0.22, 0.29), (-0.08, 0.35), (-0.38, 0.32)):
        add_torus(bm, (rx, 0.0, 0.0), rr, 0.036, 28, 10)
        add_torus(eng_bm, (rx, 0.0, 0.0), rr - 0.028, 0.009, 28, 6)
        for ang in (0.35, -0.35, math.pi - 0.35, math.pi + 0.35):
            add_box(bm, (rx, math.cos(ang) * (rr * 0.72), math.sin(ang) * (rr * 0.72)), (0.045, 0.16, 0.032), rot=(ang, 0.0, 0.0))
    # Aft vector-thrust engine housing + twin shielded nozzles
    add_box(bm, (-0.72, 0.0, 0.0), (0.42, 0.36, 0.20), bevel=0.018)
    for ey in (-0.095, 0.095):
        add_cyl(bm, (-0.98, ey, 0.0), 0.072, 0.048, 0.18, 14)
        add_cyl(eng_bm, (-1.06, ey, 0.0), 0.052, 0.038, 0.035, 12)
    hull = finalize_mesh("curvature_halo_hull", bm, hull_mat)
    engines = finalize_mesh("curvature_halo_coils", eng_bm, eng_mat)
    return [hull, engines]


def export_glb(filename, builder_fn, atlas_paths):
    clear_scene()
    bpy.context.scene["remastered"] = True
    hull_mat = make_hull_material("HullPBR_Atlas", atlas_paths)
    eng_mat = make_engine_material("FusionThroat", (0.42, 0.84, 1.0), 2.2)
    objs = builder_fn(hull_mat, eng_mat)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    out_path = os.path.join(MODELS_DIR, filename)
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
        export_image_quality=82,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"[build-warships] Exported {out_path} ({os.path.getsize(out_path)} bytes)")


def main():
    clear_scene()
    atlas_paths = generate_hull_atlas(ATLAS_SIZE)
    specs = [
        ("dreadnought_hero.glb", build_dreadnought),
        ("natural_selection_cruiser.glb", build_natural_selection),
        ("asian_fleet_ring_carrier.glb", build_ring_carrier),
        ("gravity_gw_frigate.glb", build_gravity_frigate),
        ("curvature_halo.glb", build_curvature_halo),
    ]
    for filename, fn in specs:
        export_glb(filename, fn, atlas_paths)


if __name__ == "__main__":
    main()
