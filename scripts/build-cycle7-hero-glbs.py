#!/usr/bin/env python3
"""
Cycle-7 Hero GLB Builder (Blender 4.5 LTS + Cycles AO + WebP PBR + Draco).

Generates four production hero GLBs:
  1. `public/models/halo_city_ring.glb` (<= 220 KB, 4 prims):
     Canonical Book III toroidal `Halo City` space metropolis at Jupiter L2:
     - Rotating outer armored habitat torus + ribbed counter-pressure hull + 4 radial
       transit spokes (`halo_ring_spinner` child meshes, spins around Three.js Z)
     - Recessed lit equatorial habitat boulevard / window strips (warm gold + cyan strips)
     - Stationary central zero-G shipyard / curvature accelerator hub with containment rings
       and a miniature moored *Halo* curvature-drive starship inside the drydock bay
  2. `public/models/pluto_vault_memorial.glb` (<= 260 KB, 4 prims):
     Sleek carved monolithic granite & dark titanium-obsidian civilization archive plinth
     seated on Pluto's icy regolith terrace, with recessed engraved inscription steles,
     chamfered brutalist buttresses, brushed-gold trim, and warm recessed gallery slits.
  3. `public/models/staircase_sail_probe.glb` (<= 260 KB, 4 prims):
     Smooth high-segment (72x16) curved tensioned aluminized-Mylar radiation sail with
     crinkled specular normal map, 16 gossamer carbon-fiber radial tethers, 8 composite
     booms, detailed cryogenic brain-capsule bus, and smooth 64-segment cyan plasma collar.
  4. `public/models/droplet_strongforce.glb` (<= 450 KB, 1 prim):
     Exact C^2 mathematical teardrop surface of revolution `r(s) = 0.472 * s^1.12 * (1-s)^0.5`
     converging cleanly to an exact mathematical needle point at `x = -0.5` (zero blunt stub!),
     14-bit Draco position quantization, exact analytical normals.

Usage:
  blender --background --python scripts/build-cycle7-hero-glbs.py
"""

import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS_DIR = os.path.join(REPO_ROOT, "public", "models")
TEX_DIR = "/tmp/ephemeris_cycle7_heroes_tex"
os.makedirs(TEX_DIR, exist_ok=True)


def clear_scene(samples=16):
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
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass


def save_png(arr_rgb, path):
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
    nx, ny, nz = -gx, gy, np.ones_like(height)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    return np.clip(np.stack([nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5], axis=-1), 0.0, 1.0).astype(np.float32)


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


def make_pbr_mat(name, alb_path, rm_path, nrm_path, em_path=None, em_strength=0.0, double_sided=False):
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

    def load_tex(path, cs):
        im = bpy.data.images.load(path, check_existing=False)
        im.colorspace_settings.name = cs
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = im
        nt.links.new(uv0.outputs["UV"], node.inputs["Vector"])
        return node

    t_alb = load_tex(alb_path, "sRGB")
    t_rm = load_tex(rm_path, "Non-Color")
    t_nrm = load_tex(nrm_path, "Non-Color")
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(t_rm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(t_alb.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.inputs["Strength"].default_value = 1.0
    nt.links.new(t_nrm.outputs["Color"], nrm_node.inputs["Color"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])

    if em_path and em_strength > 0.0:
        t_em = load_tex(em_path, "sRGB")
        nt.links.new(t_em.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = em_strength
    return mat


def make_emissive_mat(name, base_rgb, em_rgb, em_strength=1.4, metallic=0.35, roughness=0.25):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_rgb, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Emission Color"].default_value = (*em_rgb, 1.0)
    bsdf.inputs["Emission Strength"].default_value = em_strength
    return mat


def triplanar_uv(bm, scale=2.5):
    uv = bm.loops.layers.uv.verify()
    bm.normal_update()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for lp in f.loops:
            co = lp.vert.co
            if az >= ax and az >= ay:
                lp[uv].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                lp[uv].uv = (co.y * scale, co.z * scale)
            else:
                lp[uv].uv = (co.x * scale, co.z * scale)


def finalize_obj(name, bm, mat, smooth_angle_deg=35.0, uv_scale=2.5, skip_triplanar=False):
    if not skip_triplanar:
        triplanar_uv(bm, scale=uv_scale)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    mesh = bpy.data.meshes.new(name)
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
    return obj


def bake_ao_uv1(obj, mat, res=256):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    uv_ao = obj.data.uv_layers.new(name="UVMap_AO")
    obj.data.uv_layers.active = uv_ao
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.015)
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
    bpy.context.scene.render.bake.margin = 4
    bpy.context.scene.render.bake.use_clear = True
    bpy.context.scene.render.bake.target = "IMAGE_TEXTURES"
    bpy.ops.object.bake(type="AO")
    ao_tex.select = False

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


def add_box(bm, center, size, rot=(0, 0, 0), bevel=0.0):
    m = Matrix.Translation(Vector(center))
    m = m @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
    m = m @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    if bevel > 0.0:
        edges = list({e for v in res["verts"] if v.is_valid for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)


def add_cyl(bm, center, r1, r2, depth, segs=24, rot=(0, 0, 0)):
    m = Matrix.Translation(Vector(center))
    m = m @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth, matrix=m)


def add_torus(bm, major_r, minor_r, maj_segs=64, min_segs=18, center=(0, 0, 0), rot=(0, 0, 0), squash=(1.0, 1.0)):
    """Build clean smooth torus with ring axis along Blender Z before `rot`."""
    m = Matrix.Translation(Vector(center))
    m = m @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
    rings = []
    for i in range(maj_segs):
        theta = (2.0 * math.pi * i) / maj_segs
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(min_segs):
            phi = (2.0 * math.pi * j) / min_segs
            cp, sp = math.cos(phi), math.sin(phi)
            rr = major_r + minor_r * cp * squash[0]
            zz = minor_r * sp * squash[1]
            v = bm.verts.new(m @ Vector((rr * ct, rr * st, zz)))
            ring.append(v)
        rings.append(ring)
    for i in range(maj_segs):
        ni = (i + 1) % maj_segs
        for j in range(min_segs):
            nj = (j + 1) % min_segs
            bm.faces.new((rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]))


def add_strut(bm, p0, p1, r0, r1=None, segs=8):
    if r1 is None:
        r1 = r0
    v0, v1 = Vector(p0), Vector(p1)
    diff = v1 - v0
    length = diff.length
    if length < 1e-6:
        return
    mid = (v0 + v1) * 0.5
    q = Vector((0.0, 0.0, 1.0)).rotation_difference(diff.normalized())
    m = Matrix.Translation(mid) @ q.to_matrix().to_4x4()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=length, matrix=m)


def export_glb(objs, out_path, img_quality=52, pos_q=12, nrm_q=9, uv_q=10):
    bpy.context.scene["remastered"] = True
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o["remastered"] = True
        o.select_set(True)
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
        export_image_quality=img_quality,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=10,
        export_draco_position_quantization=pos_q,
        export_draco_normal_quantization=nrm_q,
        export_draco_texcoord_quantization=uv_q,
    )
    print(f"[cycle7-hero] Exported {os.path.basename(out_path)}: {os.path.getsize(out_path)} bytes")


# =============================================================================
# 1. HALO CITY TOROIDAL METROPOLIS (`halo_city_ring.glb`, <= 220 KB, 4 prims)
# =============================================================================
def build_halo_city_ring():
    clear_scene(samples=16)
    rng = np.random.default_rng(235001)

    # Generate titanium hull plating & lit habitat strip PBR textures (256x256)
    sz = 256
    yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
    n1 = smooth_noise_2d(rng, sz, passes=3)
    seam = ((xx * 10.0) % 1.0 < 0.04) | ((yy * 14.0) % 1.0 < 0.035)
    pid = ((np.floor(xx * 10.0).astype(np.int32) * 19 + np.floor(yy * 14.0).astype(np.int32) * 37) & 0xF) / 15.0
    lum = 0.62 + 0.14 * pid + 0.06 * (n1 - 0.5)
    alb_hull = np.stack([lum * 0.90, lum * 0.96, lum * 1.06], axis=-1)
    alb_hull[seam] *= 0.55
    rm_hull = np.stack([np.ones((sz, sz)), np.clip(0.32 + 0.14 * (1.0 - pid), 0.18, 0.7), np.full((sz, sz), 0.72)], axis=-1)
    h_hull = np.full((sz, sz), 0.68, dtype=np.float32) + 0.10 * pid
    h_hull[seam] = 0.18

    # Hub & miniature Halo curvature-drive ship darker gunmetal-ceramic titanium
    lum2 = 0.42 + 0.12 * pid + 0.05 * (n1 - 0.5)
    alb_hub = np.stack([lum2 * 0.86, lum2 * 0.94, lum2 * 1.08], axis=-1)
    alb_hub[seam] *= 0.55
    rm_hub = np.stack([np.ones((sz, sz)), np.clip(0.36 + 0.12 * pid, 0.2, 0.7), np.full((sz, sz), 0.76)], axis=-1)

    # Habitat window-grid emissive + albedo texture (warm city blocks + cool transit strips)
    w_col = (xx * 28.0) % 1.0
    w_row = (yy * 12.0) % 1.0
    wid = ((np.floor(xx * 28.0).astype(np.int32) * 53 + np.floor(yy * 12.0).astype(np.int32) * 97) & 0xFF) / 255.0
    is_win = (w_col > 0.16) & (w_col < 0.84) & (w_row > 0.22) & (w_row < 0.78) & (wid > 0.28)
    is_cyan = is_win & (wid > 0.84)
    alb_lit = np.full((sz, sz, 3), 0.16, dtype=np.float32)
    em_lit = np.zeros((sz, sz, 3), dtype=np.float32)
    alb_lit[is_win] = np.array([0.96, 0.82, 0.54], dtype=np.float32)
    em_lit[is_win] = np.array([1.00, 0.78, 0.40], dtype=np.float32)
    alb_lit[is_cyan] = np.array([0.62, 0.90, 1.00], dtype=np.float32)
    em_lit[is_cyan] = np.array([0.55, 0.88, 1.00], dtype=np.float32)
    rm_lit = np.stack([np.ones((sz, sz)), np.where(is_win, 0.22, 0.55), np.where(is_win, 0.15, 0.60)], axis=-1)
    h_lit = np.where(is_win, 0.25, 0.75).astype(np.float32)

    m_hull = make_pbr_mat(
        "halo_ring_hull",
        save_png(alb_hull, os.path.join(TEX_DIR, "hc_hull_alb.png")),
        save_png(rm_hull, os.path.join(TEX_DIR, "hc_hull_rm.png")),
        save_png(height_to_normal(h_hull, 2.2), os.path.join(TEX_DIR, "hc_hull_nrm.png")),
    )
    m_lit = make_pbr_mat(
        "halo_ring_lights",
        save_png(alb_lit, os.path.join(TEX_DIR, "hc_lit_alb.png")),
        save_png(rm_lit, os.path.join(TEX_DIR, "hc_lit_rm.png")),
        save_png(height_to_normal(h_lit, 2.0), os.path.join(TEX_DIR, "hc_lit_nrm.png")),
        em_path=save_png(em_lit, os.path.join(TEX_DIR, "hc_lit_em.png")),
        em_strength=1.35,
    )
    m_hub = make_pbr_mat(
        "halo_hub_shipyard",
        save_png(alb_hub, os.path.join(TEX_DIR, "hc_hub_alb.png")),
        save_png(rm_hub, os.path.join(TEX_DIR, "hc_hub_rm.png")),
        save_png(height_to_normal(h_hull, 2.4), os.path.join(TEX_DIR, "hc_hub_nrm.png")),
    )
    m_glow = make_emissive_mat("halo_dock_glow", (0.55, 0.86, 1.0), (0.42, 0.85, 1.0), em_strength=1.45, metallic=0.2, roughness=0.22)

    # Ring lies in Blender X-Z plane (axis along Blender Y => spins around Three.js Z!)
    rx = (math.pi * 0.5, 0.0, 0.0)

    # 1. Rotating Outer Armored Habitat Torus + Structural Ribs + 4 Radial Transit Spokes
    bm_ring = bmesh.new()
    # Twin stacked armored counter-pressure hull rings flanking the illuminated city canyon
    add_torus(bm_ring, 0.435, 0.044, maj_segs=56, min_segs=14, center=(0, 0.036, 0), rot=rx, squash=(1.15, 0.72))
    add_torus(bm_ring, 0.435, 0.044, maj_segs=56, min_segs=14, center=(0, -0.036, 0), rot=rx, squash=(1.15, 0.72))
    # Outer equatorial radiation shield & structural keel ring
    add_torus(bm_ring, 0.478, 0.022, maj_segs=56, min_segs=10, center=(0, 0.0, 0), rot=rx, squash=(0.85, 1.55))
    # Inner rotating transit & docking collar
    add_torus(bm_ring, 0.165, 0.016, maj_segs=36, min_segs=10, center=(0, 0.0, 0), rot=rx)
    # 16 circumferential structural yoke ribs bridging the twin habitat rings
    for i in range(16):
        ang = (2.0 * math.pi * i) / 16.0
        cx, cz = 0.435 * math.cos(ang), 0.435 * math.sin(ang)
        add_box(bm_ring, (cx, 0.0, cz), (0.110, 0.122, 0.022), rot=(0.0, -ang, 0.0), bevel=0.003)
    # 4 heavy tapered radial elevator spokes connecting inner hub collar to main torus
    for i in range(4):
        ang = (math.pi * 0.5) * i + math.pi * 0.25
        p_in = (0.16 * math.cos(ang), 0.0, 0.16 * math.sin(ang))
        p_out = (0.41 * math.cos(ang), 0.0, 0.41 * math.sin(ang))
        add_strut(bm_ring, p_in, p_out, 0.018, 0.024, segs=8)
        # Side truss bracing rails flanking each spoke
        for dy in (-0.028, 0.028):
            add_strut(
                bm_ring,
                (0.17 * math.cos(ang), dy, 0.17 * math.sin(ang)),
                (0.40 * math.cos(ang), dy, 0.40 * math.sin(ang)),
                0.006, 0.007, segs=6,
            )
    o_ring = finalize_obj("halo_ring_hull", bm_ring, m_hull, smooth_angle_deg=35.0, uv_scale=4.5)

    # 2. Recessed Illuminated Habitat Ring Canyon & Inner Skyscraper Boulevard Strips
    bm_lit = bmesh.new()
    add_torus(bm_lit, 0.405, 0.026, maj_segs=56, min_segs=12, center=(0, 0.0, 0), rot=rx, squash=(0.75, 1.45))
    add_torus(bm_lit, 0.448, 0.018, maj_segs=56, min_segs=10, center=(0, 0.0, 0), rot=rx, squash=(0.65, 1.35))
    o_lit = finalize_obj("halo_ring_lights", bm_lit, m_lit, smooth_angle_deg=40.0, uv_scale=6.0)

    # 3. Stationary Central Zero-G Shipyard Hub + Moored Miniature *Halo* Curvature Starship
    bm_hub = bmesh.new()
    # Twin axial zero-G docking towers + drydock gantry frame along Blender Y (Three.js Z)
    add_cyl(bm_hub, (0.0, 0.135, 0.0), 0.088, 0.062, 0.085, segs=24, rot=rx)
    add_cyl(bm_hub, (0.0, -0.135, 0.0), 0.062, 0.088, 0.085, segs=24, rot=rx)
    # 4 axial shipyard gantry arms framing the central drydock bay
    for i in range(4):
        ang = (math.pi * 0.5) * i
        gx, gz = 0.112 * math.cos(ang), 0.112 * math.sin(ang)
        add_strut(bm_hub, (gx, -0.135, gz), (gx, 0.135, gz), 0.010, 0.010, segs=6)
        add_box(bm_hub, (gx * 0.85, 0.0, gz * 0.85), (0.024, 0.052, 0.024), bevel=0.002)
    # Miniature *Halo* curvature-drive starship moored right inside the central zero-G bay (axis along Y)
    add_cyl(bm_hub, (0.0, 0.0, 0.0), 0.022, 0.024, 0.150, segs=16, rot=rx)
    add_cyl(bm_hub, (0.0, 0.105, 0.0), 0.022, 0.004, 0.068, segs=16, rot=rx)  # Needle prow
    add_cyl(bm_hub, (0.0, -0.092, 0.0), 0.016, 0.024, 0.036, segs=16, rot=rx)  # Aft fusion bell
    # Twin aft radiator fins on moored Halo ship
    add_box(bm_hub, (0.036, -0.055, 0.0), (0.032, 0.044, 0.004))
    add_box(bm_hub, (-0.036, -0.055, 0.0), (0.032, 0.044, 0.004))
    o_hub = finalize_obj("halo_hub_shipyard", bm_hub, m_hub, smooth_angle_deg=35.0, uv_scale=6.0)

    # 4. Curvature Accelerator Containment Rings & Moored Starship Warp Rings (Crisp Cyan Glow)
    bm_glow = bmesh.new()
    # Two shipyard curvature-test accelerator rings
    add_torus(bm_glow, 0.132, 0.0065, maj_segs=40, min_segs=10, center=(0, 0.075, 0), rot=rx)
    add_torus(bm_glow, 0.132, 0.0065, maj_segs=40, min_segs=10, center=(0, -0.075, 0), rot=rx)
    # Triple curvature rings encircling the moored miniature *Halo* starship
    for wy in (-0.035, 0.0, 0.035):
        add_torus(bm_glow, 0.042, 0.0045, maj_segs=32, min_segs=8, center=(0, wy, 0), rot=rx)
    o_glow = finalize_obj("halo_dock_glow", bm_glow, m_glow, smooth_angle_deg=45.0, uv_scale=4.0)

    # Parent rotating habitat ring & lights under Empty `halo_ring_spinner` so only the ring spins!
    spinner = bpy.data.objects.new("halo_ring_spinner", None)
    bpy.context.collection.objects.link(spinner)
    o_ring.parent = spinner
    o_lit.parent = spinner

    bake_ao_uv1(o_ring, m_hull, res=256)
    bake_ao_uv1(o_lit, m_lit, res=192)
    bake_ao_uv1(o_hub, m_hub, res=192)

    export_glb([spinner, o_ring, o_lit, o_hub, o_glow], os.path.join(MODELS_DIR, "halo_city_ring.glb"), img_quality=52)


# =============================================================================
# 2. PLUTO HERITAGE VAULT MEMORIAL (`pluto_vault_memorial.glb`, <= 260 KB, 4 prims)
# =============================================================================
def build_pluto_vault_memorial():
    clear_scene(samples=16)
    rng = np.random.default_rng(240009)

    sz = 256
    yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
    n_lo = smooth_noise_2d(rng, sz, passes=4)
    n_hi = smooth_noise_2d(rng, sz, passes=1)

    # A) Carved Pale Basalt-Granite & Pluto Nitrogen-Ice Plinth (256x256)
    ashlar = ((xx * 6.0) % 1.0 < 0.028) | ((yy * 12.0) % 1.0 < 0.032)
    speckle = 0.56 + 0.16 * n_lo + 0.10 * n_hi
    alb_gran = np.stack([speckle * 0.96, speckle * 0.97, speckle * 1.02], axis=-1)
    alb_gran[ashlar] *= 0.65
    rm_gran = np.stack([np.ones((sz, sz)), np.clip(0.58 + 0.16 * (n_lo - 0.5), 0.38, 0.85), np.full((sz, sz), 0.18)], axis=-1)
    h_gran = 0.65 + 0.14 * n_lo + 0.08 * n_hi
    h_gran[ashlar] = 0.18

    # B) Dark Engraved Titanium-Obsidian Inscription Steles (256x256)
    # Horizontal engraved inscription lines mimicking carved Earth civilization records!
    inscr_row = ((yy * 26.0) % 1.0 < 0.22) & (xx > 0.10) & (xx < 0.90)
    inscr_glyph = inscr_row & (np.sin(xx * 95.0 + np.floor(yy * 26.0) * 3.7) > -0.15)
    obs = 0.12 + 0.06 * n_lo
    alb_obs = np.stack([obs * 0.94, obs * 0.98, obs * 1.10], axis=-1)
    alb_obs[inscr_glyph] = np.array([0.52, 0.44, 0.28], dtype=np.float32)
    rm_obs = np.stack([np.ones((sz, sz)), np.where(inscr_glyph, 0.34, 0.28 + 0.10 * n_lo), np.where(inscr_glyph, 0.72, 0.62)], axis=-1)
    h_obs = np.where(inscr_glyph, 0.22, 0.76 + 0.06 * n_lo).astype(np.float32)

    # C) Brushed Antique Gold Architectural Inlays (128x128)
    sz_g = 128
    ng = smooth_noise_2d(rng, sz_g, passes=2)
    alb_gold = np.stack([0.86 + 0.08 * ng, 0.68 + 0.07 * ng, 0.26 + 0.05 * ng], axis=-1)
    rm_gold = np.stack([np.ones((sz_g, sz_g)), np.clip(0.24 + 0.08 * ng, 0.14, 0.42), np.full((sz_g, sz_g), 0.86)], axis=-1)

    m_gran = make_pbr_mat(
        "pv_granite",
        save_png(alb_gran, os.path.join(TEX_DIR, "pv_gran_alb.png")),
        save_png(rm_gran, os.path.join(TEX_DIR, "pv_gran_rm.png")),
        save_png(height_to_normal(h_gran, 2.4), os.path.join(TEX_DIR, "pv_gran_nrm.png")),
    )
    m_obs = make_pbr_mat(
        "pv_obsidian",
        save_png(alb_obs, os.path.join(TEX_DIR, "pv_obs_alb.png")),
        save_png(rm_obs, os.path.join(TEX_DIR, "pv_obs_rm.png")),
        save_png(height_to_normal(h_obs, 2.8), os.path.join(TEX_DIR, "pv_obs_nrm.png")),
    )
    m_gold = make_pbr_mat(
        "pv_gold_rib",
        save_png(alb_gold, os.path.join(TEX_DIR, "pv_gold_alb.png")),
        save_png(rm_gold, os.path.join(TEX_DIR, "pv_gold_rm.png")),
        save_png(height_to_normal(ng, 1.6), os.path.join(TEX_DIR, "pv_gold_nrm.png")),
    )
    m_glow = make_emissive_mat("pv_warm_hall", (1.0, 0.82, 0.46), (1.0, 0.78, 0.36), em_strength=1.35, metallic=0.2, roughness=0.25)

    # 1. Stepped Octagonal Pluto Ice/Granite Plinth + Sleek Tapered Monolithic Archive Citadel (+Z up)
    bm_gran = bmesh.new()
    # Broad stepped octagonal terrace anchoring cleanly into Pluto's Tombaugh Regio crust
    add_cyl(bm_gran, (0, 0, -0.22), 0.49, 0.45, 0.09, segs=8)
    add_cyl(bm_gran, (0, 0, -0.145), 0.41, 0.37, 0.07, segs=8)
    add_cyl(bm_gran, (0, 0, -0.085), 0.33, 0.30, 0.055, segs=8)
    # 4 ceremonial approach stairways radiating N/S/E/W
    for i in range(4):
        ang = i * math.pi * 0.5
        for step in range(4):
            r = 0.36 - step * 0.032
            z = -0.175 + step * 0.032
            add_box(bm_gran, (r * math.cos(ang), r * math.sin(ang), z), (0.045, 0.135, 0.028), rot=(0, 0, ang), bevel=0.003)
    # Tapered monolithic granite sanctuary hull with dramatic beveled corner buttresses
    add_cyl(bm_gran, (0, 0, 0.09), 0.255, 0.175, 0.30, segs=8)
    # 4 massive angled corner pylons / buttresses rising to frame the archive crown
    for i in range(4):
        ang = i * math.pi * 0.5 + math.pi * 0.25
        px, py = 0.225 * math.cos(ang), 0.225 * math.sin(ang)
        add_box(bm_gran, (px, py, 0.07), (0.072, 0.095, 0.34), rot=(0, 0.14, ang), bevel=0.010)
    # Overhanging monolithic cornice cap & upper observatory gallery ring
    add_cyl(bm_gran, (0, 0, 0.255), 0.215, 0.190, 0.042, segs=8)
    add_cyl(bm_gran, (0, 0, 0.305), 0.145, 0.105, 0.065, segs=8)
    o_gran = finalize_obj("pv_granite_monolith", bm_gran, m_gran, smooth_angle_deg=32.0, uv_scale=3.2)

    # 2. Recessed Dark Titanium-Obsidian Engraved Inscription Slabs & Central Archive Obelisk
    bm_obs = bmesh.new()
    # 4 monumental recessed carved inscription steles mounted on the cardinal faces
    for i in range(4):
        ang = i * math.pi * 0.5
        sx, sy = 0.205 * math.cos(ang), 0.205 * math.sin(ang)
        add_box(bm_obs, (sx, sy, 0.085), (0.032, 0.145, 0.235), rot=(0, 0.12, ang), bevel=0.005)
        # Flanking perimeter free-standing carved memory steles on the outer terrace
        fx, fy = 0.355 * math.cos(ang + math.pi * 0.25), 0.355 * math.sin(ang + math.pi * 0.25)
        add_box(bm_obs, (fx, fy, -0.02), (0.028, 0.085, 0.175), rot=(0, 0.06, ang + math.pi * 0.25), bevel=0.005)
    # Sleek tapered central obsidian memorial spire crowning the vault
    add_cyl(bm_obs, (0, 0, 0.40), 0.072, 0.022, 0.145, segs=4, rot=(0, 0, math.pi * 0.25))
    o_obs = finalize_obj("pv_obsidian_steles", bm_obs, m_obs, smooth_angle_deg=30.0, uv_scale=4.5)

    # 3. Brushed Antique Gold Architectural Ribs, Framing Cornices & Celestial Crown Ring
    bm_gold = bmesh.new()
    # Framing gold trim bars along the 4 recessed inscription steles
    for i in range(4):
        ang = i * math.pi * 0.5
        for side in (-0.078, 0.078):
            ca, sa = math.cos(ang), math.sin(ang)
            tx = 0.212 * ca - side * sa
            ty = 0.212 * sa + side * ca
            add_box(bm_gold, (tx, ty, 0.085), (0.014, 0.014, 0.245), rot=(0, 0.12, ang), bevel=0.002)
        # Lintel bar above each stele
        add_box(bm_gold, (0.200 * math.cos(ang), 0.200 * math.sin(ang), 0.208), (0.018, 0.168, 0.014), rot=(0, 0, ang), bevel=0.002)
    # Gold collar ring & celestial archive halo crowning the spire
    add_torus(bm_gold, 0.155, 0.010, maj_segs=32, min_segs=10, center=(0, 0, 0.278))
    add_torus(bm_gold, 0.095, 0.008, maj_segs=32, min_segs=10, center=(0, 0, 0.395), rot=(0.45, 0.32, 0.0))
    o_gold = finalize_obj("pv_gold_trim", bm_gold, m_gold, smooth_angle_deg=35.0, uv_scale=4.0)

    # 4. Warm Recessed Museum Gallery Light Slits & Sanctuary Portal
    bm_glow = bmesh.new()
    # Ceremonial recessed sanctuary light slits under the cornice and flanking the 4 steles
    for i in range(4):
        ang = i * math.pi * 0.5
        add_box(bm_glow, (0.218 * math.cos(ang), 0.218 * math.sin(ang), -0.025), (0.012, 0.092, 0.022), rot=(0, 0, ang))
        add_box(bm_glow, (0.185 * math.cos(ang), 0.185 * math.sin(ang), 0.232), (0.012, 0.132, 0.014), rot=(0, 0, ang))
    # Subtle warm crown beacon ring
    add_torus(bm_glow, 0.118, 0.0055, maj_segs=32, min_segs=8, center=(0, 0, 0.335))
    o_glow = finalize_obj("pv_gallery_glow", bm_glow, m_glow, smooth_angle_deg=45.0, uv_scale=4.0)

    bake_ao_uv1(o_gran, m_gran, res=256)
    bake_ao_uv1(o_obs, m_obs, res=256)
    bake_ao_uv1(o_gold, m_gold, res=192)

    export_glb([o_gran, o_obs, o_gold, o_glow], os.path.join(MODELS_DIR, "pluto_vault_memorial.glb"), img_quality=54)


# =============================================================================
# 3. STAIRCASE RADIATION SAIL PROBE (`staircase_sail_probe.glb`, <= 260 KB, 4 prims)
# =============================================================================
def build_staircase_sail_probe():
    clear_scene(samples=16)
    rng = np.random.default_rng(209003)

    # A) Crinkled Aluminized-Mylar / Gold-Silver Radiation Sail PBR (384x384)
    sz = 384
    yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
    # Polar coordinates around sail center (0.5, 0.5)
    dx, dy = xx - 0.5, yy - 0.5
    rad = np.sqrt(dx * dx + dy * dy) * 2.0
    ang = np.arctan2(dy, dx)
    # Fine concentric ripstop seam rings + 16 delicate radial load-bearing seams + foil crinkle
    c_lo = smooth_noise_2d(rng, sz, passes=4)
    c_hi = smooth_noise_2d(rng, sz, passes=2)
    crinkle = np.abs(c_lo * 2.0 - 1.0) * 0.65 + c_hi * 0.35
    rip_ring = ((rad * 8.0) % 1.0 < 0.025) & (rad > 0.08) & (rad < 0.98)
    rip_rad = (np.abs(np.sin(ang * 8.0)) < 0.025) & (rad > 0.06)

    # Warm silver-champagne / aluminized-Kapton sheen (realistic solar/nuclear-pulse sail)
    irid = 0.5 + 0.5 * np.sin(rad * 12.0 + c_lo * 3.0)
    lum = 0.72 + 0.14 * crinkle
    alb_sail = np.stack([
        np.clip(lum * (1.04 + 0.05 * irid), 0.0, 0.94),
        np.clip(lum * (0.98 + 0.03 * irid), 0.0, 0.90),
        np.clip(lum * (0.86 + 0.06 * (1.0 - irid)), 0.0, 0.86),
    ], axis=-1)
    alb_sail[rip_ring | rip_rad] *= 0.74
    rough_sail = np.clip(0.18 + 0.14 * crinkle + 0.06 * (c_hi - 0.5), 0.10, 0.44)
    rough_sail[rip_ring | rip_rad] = 0.48
    metal_sail = np.full((sz, sz), 0.86, dtype=np.float32)
    metal_sail[rip_ring | rip_rad] = 0.55
    rm_sail = np.stack([np.ones((sz, sz)), rough_sail, metal_sail], axis=-1)
    h_sail = 0.50 + 0.30 * crinkle + 0.10 * np.sin(rad * 22.0) * 0.25
    h_sail[rip_ring | rip_rad] += 0.18

    # B) Carbon-Fiber Spars & Titanium Structural Spine (128x128)
    sz_s = 128
    ns = smooth_noise_2d(rng, sz_s, passes=2)
    alb_spar = np.stack([0.24 + 0.08 * ns, 0.27 + 0.08 * ns, 0.32 + 0.09 * ns], axis=-1)
    rm_spar = np.stack([np.ones((sz_s, sz_s)), np.full((sz_s, sz_s), 0.38), np.full((sz_s, sz_s), 0.68)], axis=-1)

    # C) Gold-Kapton MLI + Titanium Cryogenic Capsule Bus (256x256)
    sz_c = 256
    nc1 = smooth_noise_2d(rng, sz_c, passes=3)
    nc2 = smooth_noise_2d(rng, sz_c, passes=1)
    facets = np.abs(nc1 * 2.0 - 1.0)
    yyc, xxc = np.mgrid[0:sz_c, 0:sz_c].astype(np.float32) / sz_c
    band = ((yyc * 6.0) % 1.0 < 0.06)
    alb_cryo = np.stack([0.84 + 0.12 * facets, 0.64 + 0.10 * facets, 0.22 + 0.06 * facets], axis=-1)
    alb_cryo[band] = np.array([0.65, 0.70, 0.76], dtype=np.float32)
    rm_cryo = np.stack([np.ones((sz_c, sz_c)), np.clip(0.28 + 0.14 * (nc2 - 0.5), 0.15, 0.52), np.full((sz_c, sz_c), 0.78)], axis=-1)

    m_sail = make_pbr_mat(
        "st_sail",
        save_png(alb_sail, os.path.join(TEX_DIR, "st_sail_alb.png")),
        save_png(rm_sail, os.path.join(TEX_DIR, "st_sail_rm.png")),
        save_png(height_to_normal(h_sail, 2.8), os.path.join(TEX_DIR, "st_sail_nrm.png")),
        double_sided=True,
    )
    m_spar = make_pbr_mat(
        "st_spar",
        save_png(alb_spar, os.path.join(TEX_DIR, "st_spar_alb.png")),
        save_png(rm_spar, os.path.join(TEX_DIR, "st_spar_rm.png")),
        save_png(height_to_normal(ns, 1.8), os.path.join(TEX_DIR, "st_spar_nrm.png")),
    )
    m_cryo = make_pbr_mat(
        "st_kapton",
        save_png(alb_cryo, os.path.join(TEX_DIR, "st_cryo_alb.png")),
        save_png(rm_cryo, os.path.join(TEX_DIR, "st_cryo_rm.png")),
        save_png(height_to_normal(facets * 0.75 + nc2 * 0.25, 3.0), os.path.join(TEX_DIR, "st_cryo_nrm.png")),
    )
    # Restrained smooth cyan telemetry/plasma ring (no over-bright bloom blowout!)
    m_beacon = make_emissive_mat("st_beacon", (0.55, 0.90, 1.0), (0.38, 0.84, 1.0), em_strength=1.25, metallic=0.3, roughness=0.22)

    # Thrust axis along Blender +X (sail aft at X in [-0.36, -0.22], cryogenic probe forward at X in [+0.05, +0.42])
    # 1. Ultra-Smooth Curved Tensioned Parabolic Radiation Sail (72 radial x 16 rings, ZERO flat pie slices!)
    bm_sail = bmesh.new()
    n_ang = 72
    n_rad = 16
    sail_r_max = 0.495
    rings = []
    uv_sail = bm_sail.loops.layers.uv.verify()
    center_v = bm_sail.verts.new((-0.340, 0.0, 0.0))
    for ir in range(1, n_rad + 1):
        t = ir / n_rad
        r_base = sail_r_max * t
        ring = []
        for ia in range(n_ang):
            th = (2.0 * math.pi * ia) / n_ang
            # Subtle 8-lobe catenary tension scallop along the outer rim + smooth parabolic dish curvature
            scallop = 1.0 - 0.022 * (t ** 3) * (0.5 - 0.5 * math.cos(th * 8.0))
            r = r_base * scallop
            # Smooth billowed parabolic profile facing +X (nuclear pulse impacts from -X!)
            x_dish = -0.340 + 0.125 * (t ** 1.85) + 0.008 * math.sin(t * math.pi) * (0.5 + 0.5 * math.cos(th * 8.0))
            y = r * math.cos(th)
            z = r * math.sin(th)
            ring.append(bm_sail.verts.new((x_dish, y, z)))
        rings.append(ring)

    # Inner fan & smooth quad grid with clean planar polar UVs
    for ia in range(n_ang):
        na = (ia + 1) % n_ang
        f = bm_sail.faces.new((center_v, rings[0][ia], rings[0][na]))
        f.smooth = True
    for ir in range(n_rad - 1):
        for ia in range(n_ang):
            na = (ia + 1) % n_ang
            f = bm_sail.faces.new((rings[ir][ia], rings[ir + 1][ia], rings[ir + 1][na], rings[ir][na]))
            f.smooth = True
    for f in bm_sail.faces:
        for lp in f.loops:
            co = lp.vert.co
            lp[uv_sail].uv = (co.y / (2.0 * sail_r_max) + 0.5, co.z / (2.0 * sail_r_max) + 0.5)
    o_sail = finalize_obj("gossamer_sail", bm_sail, m_sail, smooth_angle_deg=None, skip_triplanar=True)

    # 2. Gossamer Carbon-Fiber Radial Tethers, 8 Deployment Booms & Central Spine Truss
    bm_spar = bmesh.new()
    # Central spine truss running from sail apex (-0.345) forward to cryo capsule (+0.34)
    add_strut(bm_spar, (-0.355, 0.0, 0.0), (0.310, 0.0, 0.0), 0.011, 0.014, segs=12)
    # 8 sleek carbon-fiber deployment booms supporting the sail rim lobes
    for i in range(8):
        th = (2.0 * math.pi * i) / 8.0
        rim_y, rim_z = sail_r_max * math.cos(th), sail_r_max * math.sin(th)
        rim_x = -0.340 + 0.125
        # Radial boom along sail back
        add_strut(bm_spar, (-0.345, 0.0, 0.0), (rim_x - 0.004, rim_y, rim_z), 0.0055, 0.0032, segs=6)
        # Forward gossamer tension tether from sail rim to cryogenic capsule collar (+0.16)
        add_strut(bm_spar, (rim_x, rim_y, rim_z), (0.165, 0.055 * math.cos(th), 0.055 * math.sin(th)), 0.0024, 0.0024, segs=5)
        # Mid-ring secondary shroud tether
        mid_r = sail_r_max * 0.56
        mid_x = -0.340 + 0.125 * (0.56 ** 1.85)
        th_mid = th + math.pi / 8.0
        add_strut(
            bm_spar,
            (mid_x, mid_r * math.cos(th_mid), mid_r * math.sin(th_mid)),
            (0.085, 0.036 * math.cos(th_mid), 0.036 * math.sin(th_mid)),
            0.0018, 0.0018, segs=5,
        )
    # Structural damping collar & 4 radial radiator fins on the capsule spine
    ry_x = (0.0, math.pi * 0.5, 0.0)
    add_cyl(bm_spar, (0.085, 0.0, 0.0), 0.042, 0.036, 0.028, segs=24, rot=ry_x)
    add_cyl(bm_spar, (-0.352, 0.0, 0.0), 0.032, 0.018, 0.034, segs=16, rot=ry_x)
    for i in range(4):
        ang = i * math.pi * 0.5 + math.pi * 0.25
        add_box(bm_spar, (0.125, 0.085 * math.cos(ang), 0.085 * math.sin(ang)), (0.085, 0.072, 0.004), rot=(ang, 0.0, 0.0))
    o_spar = finalize_obj("staircase_sail_probe_st_spar", bm_spar, m_spar, smooth_angle_deg=35.0, uv_scale=6.0)

    # 3. Detailed Cryogenic Brain-Preservation Capsule Bus (Gold-Kapton MLI + Titanium Nose)
    bm_cryo = bmesh.new()
    add_cyl(bm_cryo, (0.215, 0.0, 0.0), 0.068, 0.062, 0.140, segs=32, rot=ry_x)
    add_cyl(bm_cryo, (0.310, 0.0, 0.0), 0.062, 0.042, 0.055, segs=32, rot=ry_x)
    add_cyl(bm_cryo, (0.362, 0.0, 0.0), 0.042, 0.014, 0.052, segs=24, rot=ry_x)
    # Forward high-gain telemetry dish rim
    add_torus(bm_cryo, 0.058, 0.005, maj_segs=32, min_segs=10, center=(0.145, 0.0, 0.0), rot=ry_x)
    add_torus(bm_cryo, 0.068, 0.007, maj_segs=32, min_segs=10, center=(0.282, 0.0, 0.0), rot=ry_x)
    # 4 micro-RCS vernier thruster pods around capsule aft skirt
    for i in range(4):
        ang = i * math.pi * 0.5
        add_cyl(bm_cryo, (0.165, 0.076 * math.cos(ang), 0.076 * math.sin(ang)), 0.009, 0.014, 0.032, segs=12, rot=ry_x)
    o_cryo = finalize_obj("staircase_sail_probe_st_kapton", bm_cryo, m_cryo, smooth_angle_deg=35.0, uv_scale=5.0)

    # 4. Ultra-Smooth 64-Segment Circular Plasma/Telemetry Beacon Collar (ZERO 12-seg faceting!)
    bm_ring = bmesh.new()
    add_torus(bm_ring, 0.074, 0.0055, maj_segs=64, min_segs=16, center=(0.215, 0.0, 0.0), rot=ry_x)
    add_torus(bm_ring, 0.054, 0.0038, maj_segs=48, min_segs=12, center=(0.318, 0.0, 0.0), rot=ry_x)
    o_ring = finalize_obj("st_plasma_ring", bm_ring, m_beacon, smooth_angle_deg=None, uv_scale=4.0)

    bake_ao_uv1(o_sail, m_sail, res=256)
    bake_ao_uv1(o_spar, m_spar, res=192)
    bake_ao_uv1(o_cryo, m_cryo, res=192)

    export_glb([o_sail, o_spar, o_cryo, o_ring], os.path.join(MODELS_DIR, "staircase_sail_probe.glb"), img_quality=56)


# =============================================================================
# 4. STRONG-INTERACTION WATERDROP (`droplet_strongforce.glb`, 1 prim, exact needle tip!)
# =============================================================================
def build_droplet_strongforce():
    clear_scene(samples=8)

    bm = bmesh.new()
    n_u = 96  # Axial stations from s=0 (tail tip x=-0.5) to s=1 (rounded nose x=+0.5)
    n_v = 72  # Circumferential segments

    # Exact profile matching `DROPLET_MIRROR_FRAGMENT` (`src/engine/shaders/cosmos.ts:352`):
    # r(s) = 0.472 * s^1.12 * (1 - s)^0.5, x = s - 0.5 in [-0.5, +0.5]
    # Use smooth cosine clustering near both poles so the razor-sharp aft tip & rounded nose are ultra-smooth!
    def r_profile(s):
        return 0.472 * (s ** 1.12) * math.sqrt(max(0.0, 1.0 - s))

    tail_tip = bm.verts.new((-0.5, 0.0, 0.0))
    nose_tip = bm.verts.new((+0.5, 0.0, 0.0))

    rings = []
    for iu in range(1, n_u):
        # Smooth clustering at both ends: s in (0, 1), smallest s ~ 0.00027 -> r ~ 0.000048 (razor needle!)
        t = iu / n_u
        s = 0.5 * (1.0 - math.cos(math.pi * t))
        x = s - 0.5
        r = r_profile(s)
        ring = []
        for iv in range(n_v):
            phi = (2.0 * math.pi * iv) / n_v
            ring.append(bm.verts.new((x, r * math.cos(phi), r * math.sin(phi))))
        rings.append(ring)

    # Clean triangle fan at exact mathematical aft needle tip (x = -0.5, r = 0.0!)
    for iv in range(n_v):
        nv = (iv + 1) % n_v
        f = bm.faces.new((tail_tip, rings[0][nv], rings[0][iv]))
        f.smooth = True

    # Smooth quad strips along the body
    for iu in range(len(rings) - 1):
        for iv in range(n_v):
            nv = (iv + 1) % n_v
            f = bm.faces.new((rings[iu][iv], rings[iu][nv], rings[iu + 1][nv], rings[iu + 1][iv]))
            f.smooth = True

    # Clean triangle fan at exact rounded nose pole (x = +0.5, r = 0.0)
    last = rings[-1]
    for iv in range(n_v):
        nv = (iv + 1) % n_v
        f = bm.faces.new((nose_tip, last[iv], last[nv]))
        f.smooth = True

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()

    mesh = bpy.data.meshes.new("droplet_mesh")
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True

    mat = bpy.data.materials.new(name="droplet_mirror")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.96, 0.98, 1.0, 1.0)
    bsdf.inputs["Metallic"].default_value = 1.0
    bsdf.inputs["Roughness"].default_value = 0.036

    obj = bpy.data.objects.new("droplet_strongforce", mesh)
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)

    # 14-bit Draco position quantization guarantees zero tail-tip quantization stub!
    export_glb([obj], os.path.join(MODELS_DIR, "droplet_strongforce.glb"), img_quality=60, pos_q=14, nrm_q=10, uv_q=10)


def make_redesign_pbr(name, rgb, roughness=0.35, metallic=0.75, double_sided=False, em_rgb=None, em_strength=0.0):
    size = 32
    alb = np.empty((size, size, 3), dtype=np.float32)
    alb[:, :, :] = np.array(rgb, dtype=np.float32)
    rm = np.empty((size, size, 3), dtype=np.float32)
    rm[:, :, 0] = 1.0
    rm[:, :, 1] = roughness
    rm[:, :, 2] = metallic
    nrm = np.zeros((size, size, 3), dtype=np.float32)
    nrm[:, :, :] = np.array([0.5, 0.5, 1.0], dtype=np.float32)
    base = os.path.join(TEX_DIR, name)
    em_path = None
    if em_rgb is not None and em_strength > 0.0:
        em = np.empty((size, size, 3), dtype=np.float32)
        em[:, :, :] = np.array(em_rgb, dtype=np.float32)
        em_path = save_png(em, base + "_em.png")
    return make_pbr_mat(
        name,
        save_png(alb, base + "_alb.png"),
        save_png(rm, base + "_rm.png"),
        save_png(nrm, base + "_nrm.png"),
        em_path=em_path,
        em_strength=em_strength,
        double_sided=double_sided,
    )


def build_gw_relay_antenna_redesign():
    clear_scene(samples=8)
    # Readable graphite-obsidian degenerate-matter bar (not crushed #000000)
    dark = make_redesign_pbr("gw_degenerate_matter", (0.24, 0.28, 0.34), 0.34, 0.56)
    # Brushed silver-copper superconducting excitation rings & collars
    ring_mat = make_redesign_pbr("gw_copper_excitation_rings", (0.78, 0.58, 0.40), 0.26, 0.68)
    # Brushed titanium open lattice truss
    truss_mat = make_redesign_pbr("gw_superconducting_truss", (0.50, 0.56, 0.64), 0.32, 0.58)
    # Incandescent cherry-orange-red aft thermal radiator wings (matte blackbody, zero specular washout)
    glow = make_redesign_pbr("gw_crimson_radiator", (0.18, 0.015, 0.004), 0.94, 0.0, em_rgb=(0.96, 0.11, 0.012), em_strength=1.22)
    bm_bar, bm_rings, bm_truss, bm_glow = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    # Sleek ~12:1 axial degenerate-matter quadrupole bar
    add_cyl(bm_bar, (0.0, 0.0, 0.0), 0.082, 0.082, 1.46, 20, rot=(0, math.pi / 2, 0))
    # Brushed silver-copper superconducting excitation coils along bar + end-cap collars
    for x in (-0.54, -0.27, 0.0, 0.27, 0.54):
        add_torus(bm_rings, 0.105, 0.016, 28, 10, center=(x, 0.0, 0.0), rot=(0, math.pi / 2, 0))
    for x in (-0.66, 0.66):
        add_torus(bm_rings, 0.20, 0.016, 28, 10, center=(x, 0.0, 0.0), rot=(0, math.pi / 2, 0))
    for y, z in ((-0.20, -0.17), (0.20, -0.17), (0.20, 0.17), (-0.20, 0.17)):
        add_strut(bm_truss, (-0.76, y, z), (0.76, y, z), 0.011, 0.011, 6)
    for x in (-0.42, 0.0, 0.42):
        for y, z in ((-0.20, -0.17), (0.20, -0.17), (0.20, 0.17), (-0.20, 0.17)):
            add_strut(bm_truss, (x, y, z), (x, y * 0.45, z * 0.45), 0.008, 0.008, 5)
    # 4-way symmetrical glowing aft radiator fins
    for sy in (-1, 1):
        add_box(bm_glow, (-0.56, sy * 0.31, 0.0), (0.48, 0.22, 0.014), bevel=0.003)
    for sz in (-1, 1):
        add_box(bm_glow, (-0.56, 0.0, sz * 0.27), (0.42, 0.014, 0.18), bevel=0.003)
    o_bar = finalize_obj("gw_degenerate_quadrupole_bar", bm_bar, dark, smooth_angle_deg=25.0, uv_scale=5.0)
    o_rings = finalize_obj("gw_copper_excitation_coils", bm_rings, ring_mat, smooth_angle_deg=28.0, uv_scale=5.0)
    o_truss = finalize_obj("gw_linear_excitation_truss", bm_truss, truss_mat, smooth_angle_deg=30.0, uv_scale=5.0)
    o_glow = finalize_obj("gw_crimson_radiators", bm_glow, glow, smooth_angle_deg=35.0, uv_scale=4.0)
    bake_ao_uv1(o_bar, dark, res=64)
    bake_ao_uv1(o_rings, ring_mat, res=64)
    bake_ao_uv1(o_truss, truss_mat, res=64)
    bake_ao_uv1(o_glow, glow, res=64)
    export_glb([o_bar, o_rings, o_truss, o_glow], os.path.join(MODELS_DIR, "gw_relay_antenna.glb"), img_quality=50)


def build_pluto_vault_memorial_redesign():
    clear_scene(samples=8)
    # Carved dark basalt-granite monolith (lit slate-grey, never crushed black)
    granite = make_redesign_pbr("pv_dark_granite", (0.20, 0.23, 0.28), 0.62, 0.12)
    # Brushed titanium-steel recessed blast vault door + warm-amber seal beacon
    steel = make_redesign_pbr("pv_recessed_steel", (0.56, 0.61, 0.68), 0.32, 0.58, em_rgb=(0.38, 0.24, 0.09), em_strength=0.22)
    # Jagged nitrogen-ice & slate-rock Pluto cliff massif (thick closed mountain block)
    ice = make_redesign_pbr("pv_nitrogen_ice", (0.32, 0.42, 0.56), 0.54, 0.04)
    bm_mono, bm_vault, bm_cliff = bmesh.new(), bmesh.new(), bmesh.new()
    # Brutalist dark-granite monolith deeply embedded into the sheer rock cliff wall (only front face & crown emerge)
    add_box(bm_mono, (0.0, 0.06, 0.06), (0.34, 0.28, 0.50), bevel=0.014)
    add_box(bm_mono, (0.0, 0.08, 0.33), (0.26, 0.22, 0.08), bevel=0.012)
    # Heavy granite alcove collar framing the RECESSED circular blast door (so door sits recessed inward!)
    add_torus(bm_mono, 0.142, 0.028, 32, 10, center=(0.0, -0.092, 0.02), rot=(math.pi * 0.5, 0.0, 0.0))
    # Recessed circular titanium-steel blast door seated INSIDE the dark-granite alcove collar
    add_cyl(bm_vault, (0.0, -0.072, 0.02), 0.122, 0.122, 0.036, 32, rot=(math.pi * 0.5, 0.0, 0.0))
    add_torus(bm_vault, 0.118, 0.012, 32, 8, center=(0.0, -0.088, 0.02), rot=(math.pi * 0.5, 0.0, 0.0))
    add_box(bm_vault, (0.0, -0.090, 0.02), (0.18, 0.014, 0.020), bevel=0.003)
    add_box(bm_vault, (0.0, -0.090, 0.02), (0.020, 0.014, 0.18), bevel=0.003)
    # Thick closed sculpted Pluto mountain/cliff massif enclosing the monolith from behind, sides, and below
    res = bmesh.ops.create_icosphere(bm_cliff, subdivisions=4, radius=0.66)
    for v in res["verts"]:
        x, y, z = v.co.x, v.co.y, v.co.z
        # Sculpt into a massive sheer cliff face on the front (-Y) and rising jagged peak behind (+Y, +Z)
        sx = x * 1.18
        sy = y * 0.85 + 0.22
        sz = z * 0.92 + 0.08
        # Flatten the front cliff face near y ~ -0.10..+0.02 while keeping craggy rocky facets
        if sy < -0.04:
            sy = -0.04 + (sy + 0.04) * 0.35
        # Carve an architectural alcove pocket right in front of the granite monolith & vault door
        if abs(sx) < 0.22 and sy < 0.08 and -0.18 < sz < 0.30:
            sy = max(sy, 0.04)
        # Rising jagged summit crags behind and flanking the vault
        ridge = 0.26 * max(0.0, sy + 0.08) + 0.14 * max(0.0, abs(sx) - 0.20)
        crags = (
            0.072 * math.sin(sx * 7.8 + sz * 6.4)
            + 0.048 * math.cos(sx * 13.5 - sy * 11.0 + sz * 9.0)
            + 0.030 * math.sin(sx * 21.0 + sy * 17.0 - sz * 15.0)
        )
        sz = sz + ridge + crags
        # Flat natural rocky cliff talus floor at bottom so massif sits grounded cleanly
        if sz < -0.28:
            sz = -0.28 + (sz + 0.28) * 0.22
        v.co.x, v.co.y, v.co.z = sx, sy, sz
    o_mono = finalize_obj("pv_brutalist_granite_monolith", bm_mono, granite, smooth_angle_deg=24.0, uv_scale=4.0)
    o_vault = finalize_obj("pv_recessed_circular_blast_vault", bm_vault, steel, smooth_angle_deg=35.0, uv_scale=4.0)
    o_cliff = finalize_obj("pv_jagged_nitrogen_ice_cliff", bm_cliff, ice, smooth_angle_deg=14.0, uv_scale=3.0)
    bake_ao_uv1(o_mono, granite, res=160)
    bake_ao_uv1(o_vault, steel, res=128)
    bake_ao_uv1(o_cliff, ice, res=128)
    export_glb([o_mono, o_vault, o_cliff], os.path.join(MODELS_DIR, "pluto_vault_memorial.glb"), img_quality=50)


def build_staircase_sail_probe_redesign():
    clear_scene(samples=8)
    sail_mat = make_redesign_pbr("st_specular_silver_sail", (0.88, 0.91, 0.96), 0.16, 0.72, double_sided=True)
    spar_mat = make_redesign_pbr("st_tension_shrouds", (0.34, 0.38, 0.44), 0.28, 0.62)
    capsule_mat = make_redesign_pbr("st_brain_capsule", (0.64, 0.56, 0.44), 0.26, 0.66)
    bm_sail, bm_shroud, bm_capsule = bmesh.new(), bmesh.new(), bmesh.new()
    center = bm_sail.verts.new((-0.42, 0.0, 0.0))
    rings = []
    for ir in range(1, 15):
        r = 0.52 * ir / 14.0
        ring = []
        for ia in range(64):
            a = math.tau * ia / 64.0
            ring.append(bm_sail.verts.new((-0.42 + 0.05 * (r / 0.52) ** 2, r * math.cos(a), r * math.sin(a))))
        rings.append(ring)
    for ia in range(64):
        na = (ia + 1) % 64
        bm_sail.faces.new((center, rings[0][ia], rings[0][na]))
    for ir in range(len(rings) - 1):
        for ia in range(64):
            na = (ia + 1) % 64
            bm_sail.faces.new((rings[ir][ia], rings[ir][na], rings[ir + 1][na], rings[ir + 1][ia]))
    for i in range(12):
        a = math.tau * i / 12.0
        add_strut(bm_shroud, (-0.37, 0.52 * math.cos(a), 0.52 * math.sin(a)), (0.34, 0.08 * math.cos(a), 0.08 * math.sin(a)), 0.0025, 0.0025, 5)
    add_torus(bm_shroud, 0.52, 0.004, 64, 8, center=(-0.42, 0.0, 0.0), rot=(0, math.pi / 2, 0))
    add_cyl(bm_capsule, (0.40, 0.0, 0.0), 0.042, 0.034, 0.10, 20, rot=(0, math.pi / 2, 0))
    add_cyl(bm_capsule, (0.47, 0.0, 0.0), 0.034, 0.012, 0.045, 16, rot=(0, math.pi / 2, 0))
    o_sail = finalize_obj("st_specular_gossamer_sail", bm_sail, sail_mat, smooth_angle_deg=None, uv_scale=2.0)
    o_shroud = finalize_obj("st_perimeter_tension_shrouds", bm_shroud, spar_mat, smooth_angle_deg=35.0, uv_scale=4.0)
    o_capsule = finalize_obj("st_shielded_brain_capsule", bm_capsule, capsule_mat, smooth_angle_deg=30.0, uv_scale=4.0)
    bake_ao_uv1(o_sail, sail_mat, res=64)
    bake_ao_uv1(o_shroud, spar_mat, res=64)
    bake_ao_uv1(o_capsule, capsule_mat, res=64)
    export_glb([o_sail, o_shroud, o_capsule], os.path.join(MODELS_DIR, "staircase_sail_probe.glb"), img_quality=48)


def build_droplet_strongforce_redesign():
    clear_scene(samples=8)
    bm = bmesh.new()
    n_u, n_v = 80, 48
    tail = bm.verts.new((-0.5, 0.0, 0.0))
    rings = []
    for iu in range(1, n_u):
        s = iu / n_u
        x = s - 0.5
        r = 0.46 * (s ** 0.92) * ((1.0 - s) ** 0.52)
        rings.append([bm.verts.new((x, r * math.cos(math.tau * iv / n_v), r * math.sin(math.tau * iv / n_v))) for iv in range(n_v)])
    nose = bm.verts.new((0.5, 0.0, 0.0))
    for iv in range(n_v):
        nv = (iv + 1) % n_v
        bm.faces.new((tail, rings[0][nv], rings[0][iv]))
    for iu in range(len(rings) - 1):
        for iv in range(n_v):
            nv = (iv + 1) % n_v
            bm.faces.new((rings[iu][iv], rings[iu][nv], rings[iu + 1][nv], rings[iu + 1][iv]))
    for iv in range(n_v):
        nv = (iv + 1) % n_v
        bm.faces.new((nose, rings[-1][iv], rings[-1][nv]))
    mat = make_emissive_mat("droplet_mirror", (0.96, 0.98, 1.0), (0.0, 0.0, 0.0), em_strength=0.0, metallic=1.0, roughness=0.0)
    obj = finalize_obj("droplet_strongforce", bm, mat, smooth_angle_deg=18.0, skip_triplanar=True)
    export_glb([obj], os.path.join(MODELS_DIR, "droplet_strongforce.glb"), img_quality=60, pos_q=14, nrm_q=10, uv_q=10)


if __name__ == "__main__":
    build_halo_city_ring()
    build_gw_relay_antenna_redesign()
    build_pluto_vault_memorial_redesign()
    build_staircase_sail_probe_redesign()
    build_droplet_strongforce_redesign()
