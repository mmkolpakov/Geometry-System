#!/usr/bin/env python3
"""
Cycle-7 Remaster for NASA `iss.glb` and `jwst.glb` (Blender 4.5 LTS + Cycles AO + WebP + Draco).

Fixes:
  1. `iss.glb`:
     - Corrects the material inversion between the 8 outer Solar Array Wings (`|Y| >= 0.25`
       currently assigned to `iss_white`) and the inboard/outboard white thermal radiators
       (`|Y| >= 0.08` currently assigned to `iss_solar`).
     - Projects clean wing-aligned planar UVs onto the 8 outer Solar Array Wings and assigns
       rich copper-gold Kapton photovoltaic PBR (`baseColorTexture`, `metallicRoughnessTexture`,
       crisp solar-cell grid `normalTexture`, Cycles AO on UV1).
     - Upgrades `iss_white` (radiators & pressurized modules), `iss_truss` (brushed aerospace
       titanium/aluminum), and `iss_carbon` with crisp PBR albedo, normal, MR, and Cycles AO.
  2. `jwst.glb`:
     - Projects clean X-Z planar UVs onto the 18-hex primary mirror (`jwst_gold_mirror`) and
       applies a real 18-hexagon 24k gold beryllium PBR texture set (rich warm gold `#e6b23e`
       with dark inter-segment seams, beveled hexagonal normal map, `metallic ~0.68`,
       `roughness ~0.18`, plus subtle warm gold bounce emission masked to hex faces so the
       mirror gleams golden at L2 even facing away from the Sun without triggering bloom).
     - Replaces the blown-out flat white sunshield (`jwst_silver_shield`) with a realistic
       5-layer Kapton metallic silver/subtle-rose-lavender PBR membrane with tension ribs and
       micro-crinkle normal map (`metallic ~0.62`, `roughness ~0.36`).
     - Upgrades `jwst_gold_kapton` and `jwst_carbon` with crinkled gold MLI and carbon-weave PBR.

Usage:
  blender --background --python scripts/remaster-iss-jwst-blender.py
"""

import math
import os
import shutil
import bpy
import bmesh
import numpy as np
from mathutils import Vector

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS_DIR = os.path.join(REPO_ROOT, "public", "models")
TEX_DIR = "/tmp/ephemeris_cycle7_iss_jwst_tex"
os.makedirs(TEX_DIR, exist_ok=True)


def setup_cycles(samples=16):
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
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass


def save_png(arr_rgb, path):
    """Save top-down float32 [0..1] (H, W, 3) array as PNG via Blender image API."""
    h, w, _ = arr_rgb.shape
    flipped = np.flipud(np.clip(arr_rgb, 0.0, 1.0))
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = flipped
    img = bpy.data.images.new(os.path.basename(path), width=w, height=h, alpha=False)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    return path


def height_to_normal(height, strength=2.2):
    """Tileable Sobel tangent-space normal map from float32 (H, W) heightfield."""
    gx = (
        np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)
        + 0.5 * (np.roll(np.roll(height, -1, axis=0), -1, axis=1) - np.roll(np.roll(height, -1, axis=0), 1, axis=1))
        + 0.5 * (np.roll(np.roll(height, 1, axis=0), -1, axis=1) - np.roll(np.roll(height, 1, axis=0), 1, axis=1))
    ) * strength
    gy = (
        np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
        + 0.5 * (np.roll(np.roll(height, -1, axis=0), -1, axis=1) - np.roll(np.roll(height, 1, axis=0), -1, axis=1))
        + 0.5 * (np.roll(np.roll(height, -1, axis=0), 1, axis=1) - np.roll(np.roll(height, 1, axis=0), 1, axis=1))
    ) * strength
    nx = -gx
    ny = gy
    nz = np.ones_like(height)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nrm = np.stack([nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5], axis=-1)
    return np.clip(nrm, 0.0, 1.0).astype(np.float32)


def smooth_noise_2d(rng, size, passes=4):
    arr = rng.normal(0.0, 1.0, (size, size)).astype(np.float32)
    for _ in range(passes):
        arr = (
            arr * 4.0
            + np.roll(arr, 1, axis=0) + np.roll(arr, -1, axis=0)
            + np.roll(arr, 1, axis=1) + np.roll(arr, -1, axis=1)
        ) / 8.0
    mn, mx = arr.min(), arr.max()
    return (arr - mn) / max(mx - mn, 1e-6)


def make_pbr_material(name, albedo_path, rm_path, normal_path, emissive_path=None, emissive_strength=0.0, double_sided=True):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    uv0 = nt.nodes.new("ShaderNodeUVMap")
    uv0.uv_map = "UVMap"

    def load_tex(path, colorspace):
        im = bpy.data.images.load(path, check_existing=False)
        im.colorspace_settings.name = colorspace
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = im
        nt.links.new(uv0.outputs["UV"], node.inputs["Vector"])
        return node

    t_alb = load_tex(albedo_path, "sRGB")
    t_rm = load_tex(rm_path, "Non-Color")
    t_nrm = load_tex(normal_path, "Non-Color")

    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(t_rm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(t_alb.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.inputs["Strength"].default_value = 1.0
    nt.links.new(t_nrm.outputs["Color"], nrm_node.inputs["Color"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])

    if emissive_path and emissive_strength > 0.0:
        t_em = load_tex(emissive_path, "sRGB")
        nt.links.new(t_em.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emissive_strength

    return mat


def bake_ao_uv1(obj, mat, res=256):
    """Ensure clean non-overlapping UV1 (`UVMap_AO`) and bake real Cycles AO."""
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    if "UVMap_AO" in obj.data.uv_layers:
        uv_ao = obj.data.uv_layers["UVMap_AO"]
    else:
        uv_ao = obj.data.uv_layers.new(name="UVMap_AO")
    obj.data.uv_layers.active = uv_ao
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.014)
    bpy.ops.object.mode_set(mode="OBJECT")

    nt = mat.node_tree
    ao_img = bpy.data.images.new(f"{obj.name}_ao", width=res, height=res)
    ao_img.colorspace_settings.name = "Non-Color"
    uv1 = nt.nodes.new("ShaderNodeUVMap")
    uv1.uv_map = "UVMap_AO"
    ao_tex = nt.nodes.new("ShaderNodeTexImage")
    ao_tex.image = ao_img
    nt.links.new(uv1.outputs["UV"], ao_tex.inputs["Vector"])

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

    # Soften AO minimum slightly so shadowed crevices stay rich, never pitch black
    px = np.array(ao_img.pixels[:], dtype=np.float32).reshape(res, res, 4)
    px[:, :, :3] = 0.28 + 0.72 * px[:, :, :3]
    ao_img.pixels.foreach_set(px.ravel())
    ao_img.pack()

    obj.data.uv_layers.active = obj.data.uv_layers["UVMap"]

    if "glTF Material Output" not in bpy.data.node_groups:
        ng = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        ng.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    ao_node = nt.nodes.new("ShaderNodeGroup")
    ao_node.node_tree = bpy.data.node_groups["glTF Material Output"]
    nt.links.new(ao_tex.outputs["Color"], ao_node.inputs["Occlusion"])


# =============================================================================
# 1. ISS TEXTURE SYNTHESIS & REMASTER
# =============================================================================
def synth_iss_textures():
    rng = np.random.default_rng(19981120)
    paths = {}

    # A) Copper-Gold Kapton Photovoltaic Solar Array Wings (512x512)
    sz = 512
    yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
    # 16 columns x 40 rows of solar cells per tile, with major structural battens every 8 rows
    cols, rows = 16.0, 40.0
    cx = (xx * cols) % 1.0
    cy = (yy * rows) % 1.0
    cid_x = np.floor(xx * cols).astype(np.int32)
    cid_y = np.floor(yy * rows).astype(np.int32)
    cell_hash = (((cid_x * 73856093) ^ (cid_y * 19349663)) & 0xFFFF) / 65535.0

    # Fine silver collector fingers inside each cell
    finger = ((xx * cols * 4.0) % 1.0 < 0.08) & (cx > 0.06) & (cx < 0.94)
    # Cell gap borders + central deployment hinge/batten bar
    seam_x = (cx < 0.055) | (cx > 0.945)
    seam_y = (cy < 0.085) | (cy > 0.915)
    batten = ((yy * 5.0) % 1.0 < 0.032) | ((xx * 2.0) % 1.0 < 0.022)
    busbar = (np.abs(cx - 0.5) < 0.024) & (~seam_y)
    micro = smooth_noise_2d(rng, sz, passes=2)

    # Rich NASA ISS copper-amber / burnished-gold Kapton solar cells
    base_r = 0.72 + 0.14 * cell_hash + 0.05 * micro
    base_g = 0.44 + 0.11 * cell_hash + 0.04 * micro
    base_b = 0.14 + 0.05 * cell_hash + 0.02 * micro
    albedo = np.stack([base_r, base_g, base_b], axis=-1)
    # Subtle warm amber-gold busbars & bright silver-gold micro fingers
    albedo[finger] = albedo[finger] * 0.75 + np.array([0.24, 0.19, 0.10], dtype=np.float32)
    albedo[busbar] = np.array([0.88, 0.76, 0.46], dtype=np.float32)
    albedo[seam_x | seam_y] = np.array([0.22, 0.14, 0.06], dtype=np.float32)
    albedo[batten] = np.array([0.42, 0.36, 0.28], dtype=np.float32)

    rough = np.full((sz, sz), 0.24, dtype=np.float32) + (cell_hash - 0.5) * 0.08
    rough[seam_x | seam_y] = 0.62
    rough[batten] = 0.48
    rough[busbar] = 0.18
    metal = np.full((sz, sz), 0.60, dtype=np.float32)
    metal[busbar] = 0.88
    metal[seam_x | seam_y] = 0.22
    metal[batten] = 0.72

    height = np.full((sz, sz), 0.62, dtype=np.float32) + (cell_hash - 0.5) * 0.06 + (micro - 0.5) * 0.04
    height[busbar] = 0.72
    height[seam_x | seam_y] = 0.18
    height[batten] = 0.88

    rm = np.stack([np.ones_like(rough), np.clip(rough, 0.08, 0.95), np.clip(metal, 0.0, 1.0)], axis=-1)
    paths["solar"] = (
        save_png(albedo, os.path.join(TEX_DIR, "iss_solar_alb.png")),
        save_png(rm, os.path.join(TEX_DIR, "iss_solar_rm.png")),
        save_png(height_to_normal(height, 2.4), os.path.join(TEX_DIR, "iss_solar_nrm.png")),
    )

    # B) Crisp White Aerospace Thermal Radiators & Pressurized Modules (256x256)
    sz = 256
    yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
    n1 = smooth_noise_2d(rng, sz, passes=3)
    rib = ((xx * 24.0) % 1.0 < 0.09) | ((yy * 8.0) % 1.0 < 0.04)
    tile_id = (np.floor(xx * 8.0).astype(np.int32) * 31 + np.floor(yy * 8.0).astype(np.int32) * 17) % 7
    shade = 0.89 + 0.04 * (tile_id / 6.0) + 0.04 * (n1 - 0.5)
    albedo = np.stack([shade * 0.98, shade * 0.99, shade * 1.00], axis=-1)
    albedo[rib] *= 0.80
    rough = np.full((sz, sz), 0.44, dtype=np.float32) + (n1 - 0.5) * 0.10
    rough[rib] = 0.62
    metal = np.full((sz, sz), 0.12, dtype=np.float32)
    height = np.full((sz, sz), 0.65, dtype=np.float32) + (n1 - 0.5) * 0.08
    height[rib] = 0.25
    rm = np.stack([np.ones_like(rough), np.clip(rough, 0.1, 0.95), metal], axis=-1)
    paths["white"] = (
        save_png(albedo, os.path.join(TEX_DIR, "iss_white_alb.png")),
        save_png(rm, os.path.join(TEX_DIR, "iss_white_rm.png")),
        save_png(height_to_normal(height, 2.0), os.path.join(TEX_DIR, "iss_white_nrm.png")),
    )

    # C) Brushed Aerospace Titanium/Aluminum Integrated Truss (256x256)
    n2 = smooth_noise_2d(rng, sz, passes=2)
    streak = smooth_noise_2d(rng, sz, passes=1)
    seam = ((xx * 10.0) % 1.0 < 0.04) | ((yy * 10.0) % 1.0 < 0.04)
    s = 0.66 + 0.12 * n2 + 0.05 * streak
    albedo = np.stack([s * 0.95, s * 0.98, s * 1.04], axis=-1)
    albedo[seam] *= 0.62
    rough = np.full((sz, sz), 0.34, dtype=np.float32) + (n2 - 0.5) * 0.12
    metal = np.full((sz, sz), 0.78, dtype=np.float32)
    height = np.full((sz, sz), 0.6, dtype=np.float32) + (n2 - 0.5) * 0.1
    height[seam] = 0.2
    rm = np.stack([np.ones_like(rough), np.clip(rough, 0.1, 0.95), metal], axis=-1)
    paths["truss"] = (
        save_png(albedo, os.path.join(TEX_DIR, "iss_truss_alb.png")),
        save_png(rm, os.path.join(TEX_DIR, "iss_truss_rm.png")),
        save_png(height_to_normal(height, 2.2), os.path.join(TEX_DIR, "iss_truss_nrm.png")),
    )

    # D) Dark Carbon-Composite Docking / TPS Hardware (128x128)
    sz = 128
    yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
    weave = 0.5 + 0.5 * np.sin(xx * 64.0 * math.pi) * np.cos(yy * 64.0 * math.pi)
    c = 0.18 + 0.07 * weave
    albedo = np.stack([c * 0.96, c * 0.99, c * 1.06], axis=-1)
    rough = np.full((sz, sz), 0.52, dtype=np.float32) - 0.08 * weave
    metal = np.full((sz, sz), 0.30, dtype=np.float32)
    rm = np.stack([np.ones_like(rough), np.clip(rough, 0.15, 0.9), metal], axis=-1)
    paths["carbon"] = (
        save_png(albedo, os.path.join(TEX_DIR, "iss_carbon_alb.png")),
        save_png(rm, os.path.join(TEX_DIR, "iss_carbon_rm.png")),
        save_png(height_to_normal(weave, 1.5), os.path.join(TEX_DIR, "iss_carbon_nrm.png")),
    )
    return paths


def remaster_iss():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_cycles(samples=16)
    src = os.path.join(MODELS_DIR, "iss.glb")
    bpy.ops.import_scene.gltf(filepath=src)

    o_white = bpy.data.objects["iss_thermal_white"]
    o_solar = bpy.data.objects["iss_solar_gaas"]
    o_truss = bpy.data.objects["iss_ti_truss"]
    o_carbon = bpy.data.objects["iss_carbon_tps"]

    # Extract polygons from both meshes cleanly in bmesh and swap the misassigned wings/radiators
    bm_white_src = bmesh.new()
    bm_white_src.from_mesh(o_white.data)
    bm_solar_src = bmesh.new()
    bm_solar_src.from_mesh(o_solar.data)

    bm_new_white = bmesh.new()
    bm_new_solar = bmesh.new()

    def copy_faces_by_pred(bm_src, bm_dst, pred):
        vmap = {}
        uv_src = bm_src.loops.layers.uv.active
        uv_dst = bm_dst.loops.layers.uv.verify()
        copied = 0
        for f in bm_src.faces:
            c = f.calc_center_median()
            if not pred(c, f):
                continue
            new_verts = []
            for v in f.verts:
                if v.index not in vmap:
                    vmap[v.index] = bm_dst.verts.new(v.co)
                new_verts.append(vmap[v.index])
            try:
                nf = bm_dst.faces.new(new_verts)
                nf.smooth = f.smooth
                if uv_src:
                    for ls, ld in zip(f.loops, nf.loops):
                        ld[uv_dst].uv = ls[uv_src].uv.copy()
                copied += 1
            except ValueError:
                pass
        return copied

    # In iss_thermal_white: |Y| >= 0.25 are the 8 giant outer Solar Array Wings!
    moved_wings = copy_faces_by_pred(bm_white_src, bm_new_solar, lambda c, f: abs(c.y) >= 0.25)
    kept_white = copy_faces_by_pred(bm_white_src, bm_new_white, lambda c, f: abs(c.y) < 0.25)

    # In iss_solar_gaas: |Y| >= 0.08 are the 2 big inboard accordion Thermal Radiators + 4 outboard PVR radiators!
    moved_rads = copy_faces_by_pred(bm_solar_src, bm_new_white, lambda c, f: abs(c.y) >= 0.08)
    kept_solar = copy_faces_by_pred(bm_solar_src, bm_new_solar, lambda c, f: abs(c.y) < 0.08)
    print(f"[remaster-iss] moved_wings={moved_wings} -> solar, moved_rads={moved_rads} -> white, kept_white={kept_white}, kept_solar={kept_solar}")

    # Project crisp orthogonal solar-cell UVs onto the 8 outer Solar Array Wings (Y = width, Z = length)
    uv_solar = bm_new_solar.loops.layers.uv.verify()
    for f in bm_new_solar.faces:
        c = f.calc_center_median()
        if abs(c.y) >= 0.25:
            # Each wing spans ~0.07 in Y and ~0.32 in Z
            for lp in f.loops:
                co = lp.vert.co
                lp[uv_solar].uv = (co.y * 16.0, co.z * 6.0)
        else:
            for lp in f.loops:
                co = lp.vert.co
                lp[uv_solar].uv = (co.y * 12.0 + co.x * 8.0, co.z * 8.0)

    # Project clean triplanar UVs onto white radiators/modules so panel ribs render cleanly
    uv_white = bm_new_white.loops.layers.uv.verify()
    bm_new_white.normal_update()
    for f in bm_new_white.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for lp in f.loops:
            co = lp.vert.co
            if ax >= ay and ax >= az:
                lp[uv_white].uv = (co.y * 10.0, co.z * 10.0)
            elif ay >= az:
                lp[uv_white].uv = (co.x * 10.0, co.z * 10.0)
            else:
                lp[uv_white].uv = (co.x * 10.0, co.y * 10.0)

    bm_new_white.normal_update()
    bm_new_solar.normal_update()
    bm_new_white.to_mesh(o_white.data)
    bm_new_solar.to_mesh(o_solar.data)
    bm_white_src.free()
    bm_solar_src.free()
    bm_new_white.free()
    bm_new_solar.free()

    # Ensure UVMap naming on all 4 objects
    for obj in (o_white, o_solar, o_truss, o_carbon):
        if not obj.data.uv_layers:
            obj.data.uv_layers.new(name="UVMap")
        else:
            obj.data.uv_layers[0].name = "UVMap"
            while len(obj.data.uv_layers) > 1:
                obj.data.uv_layers.remove(obj.data.uv_layers[-1])

    tex = synth_iss_textures()
    m_solar = make_pbr_material("iss_solar", *tex["solar"], double_sided=True)
    m_white = make_pbr_material("iss_white", *tex["white"], double_sided=True)
    m_truss = make_pbr_material("iss_truss", *tex["truss"], double_sided=True)
    m_carbon = make_pbr_material("iss_carbon", *tex["carbon"], double_sided=True)

    for obj, mat, ao_res in [
        (o_solar, m_solar, 256),
        (o_white, m_white, 256),
        (o_truss, m_truss, 256),
        (o_carbon, m_carbon, 128),
    ]:
        obj.data.materials.clear()
        obj.data.materials.append(mat)
        bake_ao_uv1(obj, mat, res=ao_res)
        obj["remastered"] = True

    bpy.context.scene["remastered"] = True
    bpy.ops.object.select_all(action="DESELECT")
    for obj in (o_solar, o_white, o_truss, o_carbon):
        obj.select_set(True)

    out = os.path.join(MODELS_DIR, "iss.glb")
    bpy.ops.export_scene.gltf(
        filepath=out,
        use_selection=True,
        export_format="GLB",
        export_extras=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=58,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=10,
        export_draco_position_quantization=12,
        export_draco_normal_quantization=9,
        export_draco_texcoord_quantization=10,
    )
    print(f"[remaster-iss] Exported {out} ({os.path.getsize(out)} bytes)")


# =============================================================================
# 2. JWST TEXTURE SYNTHESIS & REMASTER
# =============================================================================
def synth_jwst_textures():
    rng = np.random.default_rng(20211225)
    paths = {}

    # A) 18-Hexagon 24k Gold Beryllium Primary Mirror (384x384)
    sz = 384
    yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
    # JWST primary mirror has 5 flat-to-flat hexagonal rows across its diameter (~0.275 width / 0.315 height)
    # Use axial hex coordinates centered at (0.5, 0.5)
    px = (xx - 0.5) * 5.2
    py = (yy - 0.5) * 5.2
    # Pointy-top or flat-top hex grid (JWST hexes have vertical side edges: pointy-top vertically -> flat top/bottom)
    # Distance to nearest hex center in 2D hexagonal lattice:
    s3 = math.sqrt(3.0)
    # Lattice basis: a1 = (1, 0), a2 = (0.5, sqrt(3)/2)
    q = px - py / s3
    r = py * (2.0 / s3)
    s_ax = -q - r
    rq = np.round(q)
    rr = np.round(r)
    rs = np.round(s_ax)
    dq = np.abs(rq - q)
    dr = np.abs(rr - r)
    ds = np.abs(rs - s_ax)
    mask_q = (dq > dr) & (dq > ds)
    mask_r = (~mask_q) & (dr > ds)
    rq = np.where(mask_q, -rr - rs, rq)
    rr = np.where(mask_r, -rq - rs, rr)
    # Back to Cartesian local offset from hex center
    cx = rq + 0.5 * rr
    cy = rr * (s3 * 0.5)
    lx = px - cx
    ly = py - cy
    # Exact hexagonal Chebyshev distance (inradius = 0.5)
    ax_l = np.abs(lx)
    ay_l = np.abs(ly)
    hex_dist = np.maximum(ax_l, 0.5 * ax_l + (s3 * 0.5) * ay_l)

    # Inter-segment gap + beveled rim
    gap = hex_dist > 0.468
    bevel = (hex_dist > 0.435) & (~gap)
    # Slight realistic per-hexagon micro-tip/tilt gold tonal variation
    h_id = (((rq.astype(np.int32) + 16) * 37 + (rr.astype(np.int32) + 16) * 71) & 0xFF) / 255.0
    micro = smooth_noise_2d(rng, sz, passes=3)
    # Radial micro-sheen across each mirror facet
    facet_grad = 0.94 + 0.12 * (lx * np.cos(h_id * 6.28) + ly * np.sin(h_id * 6.28))

    # Rich 24k NASA JWST warm gold (#e8b238 / #d99f2c)
    albedo = np.stack([
        np.clip((0.91 + 0.06 * h_id) * facet_grad + 0.03 * (micro - 0.5), 0.0, 1.0),
        np.clip((0.68 + 0.07 * h_id) * facet_grad + 0.02 * (micro - 0.5), 0.0, 1.0),
        np.clip((0.20 + 0.04 * h_id) * facet_grad + 0.01 * (micro - 0.5), 0.0, 1.0),
    ], axis=-1)
    albedo[bevel] *= 0.84
    albedo[gap] = np.array([0.10, 0.07, 0.03], dtype=np.float32)

    # Balanced metallic (~0.68) + low roughness (~0.18) so mirror gleams 24k gold at L2
    rough = np.full((sz, sz), 0.17, dtype=np.float32) + 0.04 * h_id + 0.03 * (micro - 0.5)
    rough[bevel] = 0.28
    rough[gap] = 0.72
    metal = np.full((sz, sz), 0.68, dtype=np.float32)
    metal[bevel] = 0.78
    metal[gap] = 0.15

    # Strong beveled hexagon heightfield for crisp specular facet normal relief!
    height = np.full((sz, sz), 0.85, dtype=np.float32) + 0.04 * (lx * 0.5 + ly * 0.3) + 0.02 * micro
    height[bevel] = 0.85 - ((hex_dist[bevel] - 0.435) / 0.033) * 0.45
    height[gap] = 0.12

    # Warm subtle gold sunshield-bounce emission (masked cleanly to hex faces; dark in gaps!)
    emissive = np.stack([
        albedo[:, :, 0] * 0.95,
        albedo[:, :, 1] * 0.82,
        albedo[:, :, 2] * 0.45,
    ], axis=-1)
    emissive[gap] = 0.0

    rm = np.stack([np.ones_like(rough), np.clip(rough, 0.08, 0.95), np.clip(metal, 0.0, 1.0)], axis=-1)
    paths["mirror"] = (
        save_png(albedo, os.path.join(TEX_DIR, "jwst_mirror_alb.png")),
        save_png(rm, os.path.join(TEX_DIR, "jwst_mirror_rm.png")),
        save_png(height_to_normal(height, 3.6), os.path.join(TEX_DIR, "jwst_mirror_nrm.png")),
        save_png(emissive, os.path.join(TEX_DIR, "jwst_mirror_em.png")),
    )

    # B) 5-Layer Kapton Metallic Silver / Subtle Rose-Lavender Sunshield (384x384)
    # Real JWST Layer-1/2 silicon-doped Kapton has a signature metallic silver-lavender/pinkish sheen!
    sz = 384
    yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
    crinkle_lo = smooth_noise_2d(rng, sz, passes=5)
    crinkle_hi = smooth_noise_2d(rng, sz, passes=2)
    # Ripstop seam lines & catenary membrane ribs
    rip_u = ((xx * 18.0) % 1.0 < 0.028)
    rip_v = ((yy * 28.0) % 1.0 < 0.024)
    tension_wave = 0.5 + 0.5 * np.sin((xx * 9.0 + crinkle_lo * 1.6) * math.pi * 2.0) * np.cos((yy * 5.0 - crinkle_lo * 1.2) * math.pi * 2.0)
    # Subtle rose-lavender / cool metallic silver iridescence across the kite
    irid = np.clip(0.5 + 0.5 * np.sin((xx * 2.5 + yy * 3.5 + crinkle_lo * 1.8) * math.pi), 0.0, 1.0)
    base_lum = 0.60 + 0.14 * crinkle_lo + 0.06 * tension_wave
    albedo = np.stack([
        np.clip(base_lum * (1.03 + 0.08 * irid), 0.0, 0.86),
        np.clip(base_lum * (0.95 + 0.03 * (1.0 - irid)), 0.0, 0.82),
        np.clip(base_lum * (1.04 + 0.10 * irid), 0.0, 0.88),
    ], axis=-1)
    albedo[rip_u | rip_v] *= 0.82

    rough = np.full((sz, sz), 0.38, dtype=np.float32) + 0.10 * (crinkle_lo - 0.5) + 0.05 * (crinkle_hi - 0.5)
    rough[rip_u | rip_v] = 0.56
    metal = np.full((sz, sz), 0.60, dtype=np.float32) + 0.08 * (1.0 - crinkle_lo)
    height = 0.50 + 0.24 * crinkle_lo + 0.12 * tension_wave + 0.08 * crinkle_hi
    height[rip_u | rip_v] += 0.16
    rm = np.stack([np.ones_like(rough), np.clip(rough, 0.22, 0.85), np.clip(metal, 0.2, 0.85)], axis=-1)
    paths["shield"] = (
        save_png(albedo, os.path.join(TEX_DIR, "jwst_shield_alb.png")),
        save_png(rm, os.path.join(TEX_DIR, "jwst_shield_rm.png")),
        save_png(height_to_normal(height, 2.8), os.path.join(TEX_DIR, "jwst_shield_nrm.png")),
    )

    # C) Crinkled Gold Kapton MLI Blanket (256x256)
    sz = 256
    c1 = smooth_noise_2d(rng, sz, passes=3)
    c2 = smooth_noise_2d(rng, sz, passes=1)
    facets = np.abs(c1 * 2.0 - 1.0)
    albedo = np.stack([
        np.clip(0.84 + 0.12 * facets, 0.0, 1.0),
        np.clip(0.62 + 0.10 * facets, 0.0, 1.0),
        np.clip(0.20 + 0.06 * facets, 0.0, 1.0),
    ], axis=-1)
    rough = np.clip(0.32 + 0.16 * (c2 - 0.5), 0.18, 0.55)
    metal = np.full((sz, sz), 0.72, dtype=np.float32)
    rm = np.stack([np.ones_like(rough), rough, metal], axis=-1)
    paths["kapton"] = (
        save_png(albedo, os.path.join(TEX_DIR, "jwst_kapton_alb.png")),
        save_png(rm, os.path.join(TEX_DIR, "jwst_kapton_rm.png")),
        save_png(height_to_normal(facets * 0.7 + c2 * 0.3, 3.2), os.path.join(TEX_DIR, "jwst_kapton_nrm.png")),
    )

    # D) Dark Carbon-Composite Optical Backplane & Struts (128x128)
    sz = 128
    yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
    weave = 0.5 + 0.5 * np.sin(xx * 48.0 * math.pi) * np.cos(yy * 48.0 * math.pi)
    c = 0.16 + 0.06 * weave
    albedo = np.stack([c * 0.95, c * 0.98, c * 1.06], axis=-1)
    rough = np.full((sz, sz), 0.50, dtype=np.float32) - 0.08 * weave
    metal = np.full((sz, sz), 0.28, dtype=np.float32)
    rm = np.stack([np.ones_like(rough), rough, metal], axis=-1)
    paths["carbon"] = (
        save_png(albedo, os.path.join(TEX_DIR, "jwst_carbon_alb.png")),
        save_png(rm, os.path.join(TEX_DIR, "jwst_carbon_rm.png")),
        save_png(height_to_normal(weave, 1.8), os.path.join(TEX_DIR, "jwst_carbon_nrm.png")),
    )
    return paths


def remaster_jwst():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_cycles(samples=16)
    src = os.path.join(MODELS_DIR, "jwst.glb")
    bpy.ops.import_scene.gltf(filepath=src)

    o_mirror = bpy.data.objects["jwst_gold_mirror"]
    o_shield = bpy.data.objects["jwst_silver_shield"]
    o_kapton = bpy.data.objects["jwst_gold_kapton"]
    o_carbon = bpy.data.objects["jwst_carbon_tps"]

    # Clean planar X-Z projection onto the 18-hex primary mirror (centered on its exact X-Z bounds)
    bm = bmesh.new()
    bm.from_mesh(o_mirror.data)
    uv = bm.loops.layers.uv.verify()
    xs = [v.co.x for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    cx = 0.5 * (min(xs) + max(xs))
    cz = 0.5 * (min(zs) + max(zs))
    span = max(max(xs) - min(xs), max(zs) - min(zs), 1e-4)
    for f in bm.faces:
        for lp in f.loops:
            u = (lp.vert.co.x - cx) / span + 0.5
            v = (lp.vert.co.z - cz) / span + 0.5
            lp[uv].uv = (u, v)
    bm.to_mesh(o_mirror.data)
    bm.free()

    # Clean planar X-Y projection onto the 5-layer Kapton sunshield kite
    for o_kite in (o_shield, o_kapton):
        bm = bmesh.new()
        bm.from_mesh(o_kite.data)
        uv = bm.loops.layers.uv.verify()
        xs = [v.co.x for v in bm.verts]
        ys = [v.co.y for v in bm.verts]
        cx = 0.5 * (min(xs) + max(xs))
        cy = 0.5 * (min(ys) + max(ys))
        sx = max(max(xs) - min(xs), 1e-4)
        sy = max(max(ys) - min(ys), 1e-4)
        for f in bm.faces:
            for lp in f.loops:
                lp[uv].uv = ((lp.vert.co.x - cx) / sx + 0.5, (lp.vert.co.y - cy) / sy + 0.5)
        bm.to_mesh(o_kite.data)
        bm.free()

    for obj in (o_mirror, o_shield, o_kapton, o_carbon):
        if not obj.data.uv_layers:
            obj.data.uv_layers.new(name="UVMap")
        else:
            obj.data.uv_layers[0].name = "UVMap"
            while len(obj.data.uv_layers) > 1:
                obj.data.uv_layers.remove(obj.data.uv_layers[-1])

    tex = synth_jwst_textures()
    m_mirror = make_pbr_material(
        "jwst_mirror",
        tex["mirror"][0],
        tex["mirror"][1],
        tex["mirror"][2],
        emissive_path=tex["mirror"][3],
        emissive_strength=0.34,
        double_sided=True,
    )
    m_shield = make_pbr_material("jwst_shield", *tex["shield"], double_sided=True)
    m_kapton = make_pbr_material("jwst_kapton", *tex["kapton"], double_sided=True)
    m_carbon = make_pbr_material("jwst_carbon", *tex["carbon"], double_sided=True)

    for obj, mat, ao_res in [
        (o_mirror, m_mirror, 256),
        (o_shield, m_shield, 256),
        (o_kapton, m_kapton, 192),
        (o_carbon, m_carbon, 128),
    ]:
        obj.data.materials.clear()
        obj.data.materials.append(mat)
        bake_ao_uv1(obj, mat, res=ao_res)
        obj["remastered"] = True

    bpy.context.scene["remastered"] = True
    bpy.ops.object.select_all(action="DESELECT")
    for obj in (o_mirror, o_shield, o_kapton, o_carbon):
        obj.select_set(True)

    out = os.path.join(MODELS_DIR, "jwst.glb")
    bpy.ops.export_scene.gltf(
        filepath=out,
        use_selection=True,
        export_format="GLB",
        export_extras=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=46,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=10,
        export_draco_position_quantization=11,
        export_draco_normal_quantization=8,
        export_draco_texcoord_quantization=9,
    )
    print(f"[remaster-jwst] Exported {out} ({os.path.getsize(out)} bytes)")


if __name__ == "__main__":
    remaster_iss()
    remaster_jwst()
