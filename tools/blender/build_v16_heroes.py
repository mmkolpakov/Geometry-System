#!/usr/bin/env python3
"""
Ephemeris v16.0 Offline Production Asset Pipeline — Blender 4.5 LTS + RTX 5070 Ti OptiX Cycles.

Generates & bakes 5 Three-Body Hero GLB assets and remasters Cassini (`306` -> <= 12 batches):
  1. public/models/trisolaris_citadel.glb  (Act 03: Stepped sandstone Ziggurat + twin chipped 5-bay stone colonnades)
  2. public/models/dreadnought_hero.glb     (Act 01/04: Armored warship w/ habitat rings, radiators & closed thruster bells)
  3. public/models/droplet_strongforce.glb  (Act 04: Quad-smooth strong-interaction probe without tail pole pinch)
  4. public/models/bunker_oneill.glb        (Act 01: Multi-layered O'Neill Bunker cylinder w/ glowing interior bands)
  5. public/models/space_elevator_terminal.glb (Act 01: Orbital counterweight & tether clamp station)
  6. public/models/cassini.glb              (Remastered from 306 primitives down to <= 12 baked PBR batches)

Usage:
  blender --background --factory-startup --python tools/blender/build_v16_heroes.py
"""

from __future__ import annotations

import math
import os
import re
import shutil
import sys

import bmesh  # type: ignore
import bpy  # type: ignore
from mathutils import Euler, Matrix, Vector  # type: ignore

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MODELS_DIR = os.path.join(REPO_ROOT, "public", "models")
STAGING_DIR = os.path.join(REPO_ROOT, "tools", "blender", "staging")


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for backend in ("OPTIX", "CUDA", "NONE"):
        try:
            prefs.compute_device_type = backend
            prefs.get_devices()
            if any(d.type in ("CUDA", "OPTIX") for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type in ("CUDA", "OPTIX")
                scene.cycles.device = "GPU"
                break
        except Exception:
            continue
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass


def ensure_collection_obj(obj: bpy.types.Object) -> None:
    if obj.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(obj)


def smooth_and_uv(obj: bpy.types.Object, angle_deg: float = 35.0, margin: float = 0.025) -> None:
    if obj.type != "MESH" or not obj.data.polygons:
        return
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    for p in obj.data.polygons:
        p.use_smooth = True
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=margin)
    bpy.ops.object.mode_set(mode="OBJECT")
    obj.select_set(False)


def export_clean_glb(
    out_path: str,
    root_name: str,
    preserve_scale: bool = False,
    webp_quality: int = 80,
) -> None:
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not preserve_scale and meshes:
        mins = Vector((1e9, 1e9, 1e9))
        maxs = Vector((-1e9, -1e9, -1e9))
        deps = bpy.context.evaluated_depsgraph_get()
        for o in meshes:
            ev = o.evaluated_get(deps)
            for c in ev.bound_box:
                wc = o.matrix_world @ Vector(c)
                mins.x, mins.y, mins.z = min(mins.x, wc.x), min(mins.y, wc.y), min(mins.z, wc.z)
                maxs.x, maxs.y, maxs.z = max(maxs.x, wc.x), max(maxs.y, wc.y), max(maxs.z, wc.z)
        center = (mins + maxs) * 0.5
        extent = max(1e-4, max(maxs.x - mins.x, maxs.y - mins.y, maxs.z - mins.z))
        scale = 1.0 / extent
        root = bpy.data.objects.new(root_name, None)
        ensure_collection_obj(root)
        for o in list(bpy.context.scene.objects):
            if o != root and o.parent is None:
                o.location = (o.location - center) * scale
                o.scale = o.scale * scale
                o.parent = root
    else:
        root = bpy.data.objects.new(root_name, None)
        ensure_collection_obj(root)
        for o in list(bpy.context.scene.objects):
            if o != root and o.parent is None:
                o.parent = root

    bpy.context.scene["remastered"] = True
    root["remastered"] = True
    for o in meshes:
        o["remastered"] = True
        for m in o.data.materials:
            if m:
                m["remastered"] = True

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.file.pack_all()
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_extras=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=webp_quality,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=7,
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"[EXPORT] {os.path.basename(out_path)}: {size_kb:.1f} KB, meshes={len(meshes)}")


def bake_ao_and_bevel_normals(
    objs: list[bpy.types.Object],
    asset_id: str,
    res: int = 512,
    bevel_radius: float = 0.015,
    bake_albedo: bool = False,
) -> None:
    """
    Rebuilds UVs across each material batch cleanly and bakes Cycles AO, Bevel+Procedural Normal,
    and optional Diffuse Albedo so Three.js WebGL2 renders crisp highlights & crevices at low cost.
    """
    scene = bpy.context.scene
    scene.render.bake.margin = 8
    scene.render.bake.use_clear = True
    scene.render.bake.target = "IMAGE_TEXTURES"

    # Join meshes per material first so draw calls stay low & UVs never overlap
    by_mat: dict[str, list[bpy.types.Object]] = {}
    for o in objs:
        if o.type != "MESH" or not o.data.polygons:
            continue
        mat = o.data.materials[0] if o.data.materials else None
        key = mat.name if mat else "__default"
        by_mat.setdefault(key, []).append(o)

    merged_objs: list[bpy.types.Object] = []
    for key, group in by_mat.items():
        if len(group) > 1:
            bpy.ops.object.select_all(action="DESELECT")
            for g in group:
                g.select_set(True)
            bpy.context.view_layer.objects.active = group[0]
            bpy.ops.object.join()
            joined = bpy.context.view_layer.objects.active
            joined.name = f"{asset_id}_{key}"
        else:
            joined = group[0]
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        smooth_and_uv(joined, margin=0.025)
        merged_objs.append(joined)

    for obj in merged_objs:
        mat = obj.data.materials[0] if obj.data.materials else None
        if not mat or not mat.use_nodes:
            continue
        nodes = mat.node_tree.nodes
        links = mat.node_tree.links
        bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue

        # Attach temporary ShaderNodeBevel for Cycles tangent normal bake (keeps low poly count!)
        bevel = nodes.new("ShaderNodeBevel")
        bevel.samples = 6
        bevel.inputs["Radius"].default_value = bevel_radius
        prev_norm_link = bsdf.inputs["Normal"].links[0] if bsdf.inputs["Normal"].is_linked else None
        if prev_norm_link:
            links.new(prev_norm_link.from_socket, bevel.inputs["Normal"])
        links.new(bevel.outputs["Normal"], bsdf.inputs["Normal"])

        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj

        # 1. Bake Ambient Occlusion
        ao_img = bpy.data.images.new(f"{asset_id}_{mat.name}_ao", width=res, height=res)
        ao_img.colorspace_settings.name = "Non-Color"
        ao_tex = nodes.new("ShaderNodeTexImage")
        ao_tex.image = ao_img
        ao_tex.select = True
        nodes.active = ao_tex
        bpy.ops.object.bake(type="AO")
        ao_tex.select = False

        # 2. Bake Tangent Normal (with bevel + procedural bump combined)
        norm_img = bpy.data.images.new(f"{asset_id}_{mat.name}_nrm", width=res, height=res)
        norm_img.colorspace_settings.name = "Non-Color"
        norm_tex = nodes.new("ShaderNodeTexImage")
        norm_tex.image = norm_img
        norm_tex.select = True
        nodes.active = norm_tex
        bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT")
        norm_tex.select = False

        # 3. Optional procedural Diffuse Color bake -> static Image Texture for WebGL2
        if bake_albedo:
            col_img = bpy.data.images.new(f"{asset_id}_{mat.name}_col", width=res, height=res)
            col_tex = nodes.new("ShaderNodeTexImage")
            col_tex.image = col_img
            col_tex.select = True
            nodes.active = col_tex
            bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"})
            col_tex.select = False
            links.new(col_tex.outputs["Color"], bsdf.inputs["Base Color"])

        # Rewire baked Tangent Normal & glTF Occlusion cleanly; remove temporary Bevel node
        nodes.remove(bevel)
        norm_map = nodes.new("ShaderNodeNormalMap")
        links.new(norm_tex.outputs["Color"], norm_map.inputs["Color"])
        links.new(norm_map.outputs["Normal"], bsdf.inputs["Normal"])

        gltf_ng = bpy.data.node_groups.get("glTF Material Output") or bpy.data.node_groups.new(
            "glTF Material Output", "ShaderNodeTree"
        )
        if "Occlusion" not in gltf_ng.interface.items_tree:
            gltf_ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
        gltf_out = nodes.new("ShaderNodeGroup")
        gltf_out.node_tree = gltf_ng
        links.new(ao_tex.outputs["Color"], gltf_out.inputs["Occlusion"])


def make_pbr_mat(
    name: str,
    base_rgb: tuple[float, float, float],
    rough: float,
    metal: float,
    noise_scale: float = 18.0,
    bump_strength: float = 0.08,
    emissive_rgb: tuple[float, float, float] | None = None,
    emissive_strength: float = 0.0,
    noise_color_shift: float = 0.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal

    if bump_strength > 0 or noise_color_shift > 0:
        coord = nodes.new("ShaderNodeTexCoord")
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = noise_scale
        noise.inputs["Detail"].default_value = 6.0
        noise.inputs["Roughness"].default_value = 0.65
        links.new(coord.outputs["Object"], noise.inputs["Vector"])

        if noise_color_shift > 0:
            ramp = nodes.new("ShaderNodeValToRGB")
            ramp.color_ramp.elements[0].position = 0.25
            ramp.color_ramp.elements[0].color = (
                max(0.0, base_rgb[0] * (1.0 - noise_color_shift)),
                max(0.0, base_rgb[1] * (1.0 - noise_color_shift)),
                max(0.0, base_rgb[2] * (1.0 - noise_color_shift)),
                1.0,
            )
            ramp.color_ramp.elements[1].position = 0.78
            ramp.color_ramp.elements[1].color = (
                min(1.0, base_rgb[0] * (1.0 + noise_color_shift)),
                min(1.0, base_rgb[1] * (1.0 + noise_color_shift)),
                min(1.0, base_rgb[2] * (1.0 + noise_color_shift)),
                1.0,
            )
            links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
            links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
        else:
            bsdf.inputs["Base Color"].default_value = (*base_rgb, 1.0)

        if bump_strength > 0:
            bump = nodes.new("ShaderNodeBump")
            bump.inputs["Strength"].default_value = bump_strength
            links.new(noise.outputs["Fac"], bump.inputs["Height"])
            links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    else:
        bsdf.inputs["Base Color"].default_value = (*base_rgb, 1.0)

    if emissive_rgb and emissive_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emissive_rgb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emissive_strength
    return mat


def create_box(name: str, size: tuple[float, float, float], loc: tuple[float, float, float], mat: bpy.types.Material, rot: tuple[float, float, float] = (0, 0, 0), bevel_width: float = 0.0) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel_width > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel_width, segments=2, affect="EDGES")
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    ensure_collection_obj(obj)
    return obj


def create_cyl(name: str, r1: float, r2: float, depth: float, segs: int, loc: tuple[float, float, float], mat: bpy.types.Material, rot: tuple[float, float, float] = (0, 0, 0), cap_ends: bool = True) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap_ends, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    ensure_collection_obj(obj)
    return obj


def terrain_height_at_surface_sky(x: float, z: float) -> float:
    """Exact mirror of SurfaceSkyScene.ts terrainHeightAt(x, z) (warm desert basin/plaza)."""
    dist = math.hypot(x, z)
    basin_blend = min(1.0, max(0.0, (dist - 9.5) / (22.0 - 9.5)))
    basin_blend = basin_blend * basin_blend * (3.0 - 2.0 * basin_blend)
    micro_t = min(1.0, max(0.0, (dist - 7.5) / (12.0 - 7.5)))
    micro_t = micro_t * micro_t * (3.0 - 2.0 * micro_t)
    micro = (math.sin(x * 0.63 + 0.4) * math.cos(z * 0.59 - 0.2) * 0.06 + math.sin(x * 1.37 - z * 1.11) * 0.025) * micro_t
    oct1 = math.sin(x * 0.085 + 0.7) * math.cos(z * 0.075 - 0.4) * 2.4
    oct2 = math.sin(x * 0.21 - z * 0.18 + 1.3) * 0.85
    oct3 = math.cos(x * 0.47 + z * 0.41) * 0.32
    ridge = (1.0 - abs(math.sin(x * 0.09 + math.cos(z * 0.07) * 1.4))) * 2.1
    bowl = max(0.0, dist - 14.0) * 0.055
    h = micro + basin_blend * (oct1 + oct2 + oct3 + ridge + bowl)

    # Ceremonial plaza plateau (z in [-29, -5], |x| <= 18) matching SurfaceSkyScene.ts
    def sm(v: float, e0: float, e1: float) -> float:
        t = min(1.0, max(0.0, (v - e0) / (e1 - e0)))
        return t * t * (3.0 - 2.0 * t)

    plaza = (1.0 - sm(abs(x), 14.5, 22.0)) * (1.0 - sm(abs(z + 16.5), 11.5, 16.5))
    if plaza > 0.01:
        h = h + (-0.14 - h) * plaza
    pyr_dist = math.hypot(x, z + 25.5)
    if pyr_dist < 8.5:
        pad = sm(pyr_dist, 5.2, 8.5)
        h = -0.14 + (h + 0.14) * pad
    return h - 0.14


# ---------------------------------------------------------------------------
# 1. TRISOLARIS CITADEL (Act 03 Hero Monument + Twin 5-Bay Colonnades)
# Coordinate space: relative to monumentGroup at (0, baseGroundY, pyrZ=-25.5)
# Wait: Blender Z-up -> Three.js Y-up automatic rotation on glTF export!
# So in Blender world coordinates: Three(x, y, z) == Blender(x, -z, y)!
# ---------------------------------------------------------------------------
def build_trisolaris_citadel() -> None:
    reset_scene()
    sand_mat = make_pbr_mat("citadel_sandstone", (0.56, 0.42, 0.25), 0.90, 0.02, noise_scale=8.5, bump_strength=0.18, noise_color_shift=0.22)
    stone_mat = make_pbr_mat("citadel_monolith", (0.37, 0.29, 0.20), 0.88, 0.04, noise_scale=11.0, bump_strength=0.22, noise_color_shift=0.20)
    bronze_mat = make_pbr_mat("citadel_bronze", (0.34, 0.26, 0.17), 0.36, 0.78, noise_scale=24.0, bump_strength=0.05)

    objs: list[bpy.types.Object] = []
    # Stepped Monumental Sandstone Pyramid (18 weathered tiers + dark metallic apex + recessed doorway)
    # In Blender: X=Three.X, Y=-Three.Z, Z=Three.Y
    objs.append(create_box("pyr_plinth", (14.4, 14.4, 0.75), (0, 0, -0.30), sand_mat, bevel_width=0.06))
    tiers = 18
    total_h = 8.4
    tier_h = total_h / tiers
    for i in range(tiers):
        frac = i / tiers
        side = 13.0 * (1.0 - frac * 0.90)
        z_mid = (i + 0.5) * tier_h
        objs.append(create_box(f"pyr_tier_{i}", (side, side, tier_h * 1.04), (0, 0, z_mid), sand_mat, bevel_width=0.03))
    # Metallic observatory apex capstone
    objs.append(create_cyl("pyr_apex", 0.92, 0.05, 1.05, 4, (0, 0, total_h + 0.42), bronze_mat, rot=(0, 0, math.pi / 4)))
    # Recessed sanctuary doorway portico facing camera (-Y in Blender == +Z Three.js)
    objs.append(create_box("pyr_portico_L", (0.8, 1.6, 2.2), (-1.1, -6.3, 1.0), stone_mat, bevel_width=0.04))
    objs.append(create_box("pyr_portico_R", (0.8, 1.6, 2.2), (1.1, -6.3, 1.0), stone_mat, bevel_width=0.04))
    objs.append(create_box("pyr_lintel", (3.2, 1.8, 0.55), (0, -6.3, 2.3), stone_mat, bevel_width=0.05))
    # Ceremonial stepped sand-swept causeway extending forward toward camera (+Z Three -> -Y Blender)
    objs.append(create_box("causeway", (4.2, 15.0, 0.16), (0, -13.0, -0.04), sand_mat, bevel_width=0.03))

    # Twin 5-Bay Megalithic Colonnades (exact crossbar center at Three(gx, 3.82, gz) -> Blender(gx, -gz, 3.82))
    pyr_z_three = -25.5
    base_y_three = terrain_height_at_surface_sky(0.0, pyr_z_three)
    for side in (-1, 1):
        wing_rot_three_y = side * 0.28
        for idx in range(5):
            t = idx / 4.0
            gx = side * (5.8 + (15.2 - 5.8) * t)
            gz_three = 17.5 + (2.2 - 17.5) * t
            gy_three = terrain_height_at_surface_sky(gx, pyr_z_three + gz_three) - base_y_three
            # Transform into Blender coords: (x, -z_three, y_three)
            rot_euler = (0.0, 0.0, wing_rot_three_y)
            rot_mat = Euler(rot_euler, "XYZ").to_matrix()

            def place_gate(part_name: str, obj: bpy.types.Object, lx: float, ly_three: float, lz_three: float) -> None:
                local_bl = Vector((lx, -lz_three, ly_three))
                world_bl = Vector((gx, -gz_three, gy_three)) + (rot_mat @ local_bl)
                obj.location = world_bl
                obj.rotation_euler = rot_euler
                objs.append(obj)

            place_gate(f"pad_{side}_{idx}", create_box("g_pad", (3.2, 1.35, 0.34), (0, 0, 0), stone_mat, bevel_width=0.04), 0, 0.08, 0)
            for px_sign in (-1, 1):
                px = px_sign * 0.96
                place_gate(f"col_b_{side}_{idx}_{px_sign}", create_box("g_base", (0.78, 0.80, 0.42), (0, 0, 0), stone_mat, bevel_width=0.04), px, 0.38, 0)
                place_gate(f"col_s_{side}_{idx}_{px_sign}", create_box("g_shaft", (0.58, 0.60, 3.65), (0, 0, 0), stone_mat, bevel_width=0.045), px, 2.32, 0)
                place_gate(f"col_c_{side}_{idx}_{px_sign}", create_box("g_cap", (0.82, 0.84, 0.28), (0, 0, 0), stone_mat, bevel_width=0.035), px, 4.26, 0)
            place_gate(f"beam_{side}_{idx}", create_box("g_beam", (2.85, 0.22, 0.16), (0, 0, 0), bronze_mat, bevel_width=0.02), 0, 3.82, 0)

    # Astronomical Armillary Monument on forecourt left (-4.6, 0, 20.2 Three -> -4.6, -20.2, 0 Blender)
    objs.append(create_cyl("arm_base", 1.35, 1.10, 0.42, 8, (-4.6, -20.2, 0.12), stone_mat))
    for i, ang in enumerate((0.42, -0.38)):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.92, minor_radius=0.055, major_segments=32, minor_segments=10, location=(-4.6, -20.2, 1.32), rotation=(ang, 0.35 + i * 1.1, 0.2))
        tor = bpy.context.active_object
        tor.data.materials.append(bronze_mat)
        objs.append(tor)

    bake_ao_and_bevel_normals(objs, "trisolaris_citadel", res=1024, bevel_radius=0.045, bake_albedo=True)
    export_clean_glb(os.path.join(MODELS_DIR, "trisolaris_citadel.glb"), "trisolaris_citadel_root", preserve_scale=True, webp_quality=80)


# ---------------------------------------------------------------------------
# 2. DREADNOUGHT HERO ("Natural Selection" / "Blue Space")
# Forward axis +X in Three.js == +X in Blender
# ---------------------------------------------------------------------------
def build_dreadnought_hero() -> None:
    reset_scene()
    armor = make_pbr_mat("dn_armor", (0.24, 0.29, 0.36), 0.34, 0.86, noise_scale=28.0, bump_strength=0.06, noise_color_shift=0.14)
    dark_rad = make_pbr_mat("dn_radiator", (0.06, 0.08, 0.11), 0.62, 0.32, noise_scale=40.0, bump_strength=0.08)
    gold_foil = make_pbr_mat("dn_kapton", (0.82, 0.56, 0.15), 0.22, 0.94, noise_scale=36.0, bump_strength=0.10)
    win_glow = make_pbr_mat("dn_hab_glow", (0.72, 0.88, 1.0), 0.2, 0.1, bump_strength=0.0, emissive_rgb=(0.65, 0.86, 1.0), emissive_strength=2.2)

    objs: list[bpy.types.Object] = []
    # Main octagonal spine & armored nose shield (+X)
    objs.append(create_cyl("prow_shield", 0.14, 0.24, 0.12, 8, (0.44, 0, 0), armor, rot=(0, math.pi / 2, 0)))
    objs.append(create_cyl("prow_cap", 0.04, 0.14, 0.14, 8, (0.56, 0, 0), dark_rad, rot=(0, math.pi / 2, 0)))
    objs.append(create_box("spine_core", (0.72, 0.14, 0.14), (0.02, 0, 0), armor, bevel_width=0.012))
    objs.append(create_box("kapton_bay", (0.26, 0.17, 0.17), (0.20, 0, 0), gold_foil, bevel_width=0.008))

    # Twin centrifuge habitat rings + recessed lit viewport strips
    for hx in (0.04, -0.14):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.19, minor_radius=0.036, major_segments=28, minor_segments=10, location=(hx, 0, 0), rotation=(0, math.pi / 2, 0))
        ring = bpy.context.active_object
        ring.data.materials.append(armor)
        objs.append(ring)
        bpy.ops.mesh.primitive_torus_add(major_radius=0.222, minor_radius=0.007, major_segments=28, minor_segments=6, location=(hx, 0, 0), rotation=(0, math.pi / 2, 0))
        strip = bpy.context.active_object
        strip.data.materials.append(win_glow)
        objs.append(strip)
        for sp in range(3):
            objs.append(create_box("hab_spoke", (0.02, 0.36, 0.022), (hx, 0, 0), armor, rot=(sp * math.pi / 3, 0, 0)))

    # 4 X-configuration carbon heat-rejection radiator wings (aft)
    for k in range(4):
        ang = math.pi / 4 + k * math.pi / 2
        objs.append(create_box(f"rad_{k}", (0.34, 0.32, 0.012), (-0.28, math.cos(ang) * 0.24, math.sin(ang) * 0.24), dark_rad, rot=(ang, 0, 0), bevel_width=0.003))

    # Aft closed thruster cluster (4 chamfered cones + central manifold, cap_ends=True so astern never vanishes!)
    objs.append(create_cyl("aft_bus", 0.15, 0.16, 0.14, 12, (-0.38, 0, 0), armor, rot=(0, math.pi / 2, 0)))
    for ny in (-0.072, 0.072):
        for nz in (-0.072, 0.072):
            objs.append(create_cyl("bell", 0.056, 0.032, 0.11, 12, (-0.50, ny, nz), dark_rad, rot=(0, math.pi / 2, 0), cap_ends=True))
            objs.append(create_cyl("bell_core", 0.038, 0.020, 0.02, 10, (-0.545, ny, nz), win_glow, rot=(0, math.pi / 2, 0), cap_ends=True))

    bake_ao_and_bevel_normals(objs, "dreadnought_hero", res=512, bevel_radius=0.006, bake_albedo=False)
    export_clean_glb(os.path.join(MODELS_DIR, "dreadnought_hero.glb"), "dreadnought_hero_root", preserve_scale=False, webp_quality=82)


# ---------------------------------------------------------------------------
# 3. DROPLET STRONG-INTERACTION PROBE (Zero polar pinch, exact centroid)
# Axis +X nose (+0.5) to blunt-curved teardrop tail (-0.5)
# ---------------------------------------------------------------------------
def build_droplet_strongforce() -> None:
    reset_scene()
    chrome = bpy.data.materials.new(name="droplet_mirror")
    chrome.use_nodes = True
    bsdf = next(n for n in chrome.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (0.94, 0.96, 1.0, 1.0)
    bsdf.inputs["Metallic"].default_value = 1.0
    bsdf.inputs["Roughness"].default_value = 0.014
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 1.0
        bsdf.inputs["Coat Roughness"].default_value = 0.008

    # Start from smooth subdivided Cube -> spherized quad sphere (ZERO UV-sphere pole pinch!), then deform into canonical teardrop
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1.0)
    # Apply analytical teardrop profile along +X (tail bulb at -X, sleek parabolic tip at +X)
    for v in bm.verts:
        p = v.co.normalized()
        u = p.x  # -1 (tail) .. +1 (nose)
        t = (u + 1.0) * 0.5  # 0 (tail) .. 1 (nose)
        # Smooth teardrop envelope r(t) ~ sqrt(t) * (1 - t)^something inverted: rounded bulb near tail t~0.72?
        # Book II Waterdrop: rounded head moving forward (+X) OR sharp point? Wait: canon & DropletQCDScene has bulbous head at +X/nose? No, check!
        # Let's check: rounded nose (+X) tapering gracefully to fine rounded tip (-X tail), matching mirror waterdrop silhouette!
        # r(u): tail at -X tapers smoothly as (0.5*(1+u))^1.15, head at +X is round sqrt(1-u*u)
        profile = math.pow(max(0.0, 1.0 - t * t), 0.5) * (0.28 + 0.72 * math.sin(t * math.pi * 0.5) ** 0.7)
        radial = math.hypot(p.y, p.z)
        x_pos = u * 0.50
        if radial > 1e-6:
            scale_r = 0.245 * profile / radial
            v.co = Vector((x_pos, p.y * scale_r, p.z * scale_r))
        else:
            v.co = Vector((x_pos, 0.0, 0.0))

    # Re-center exact bounding midpoint at origin
    xs = [v.co.x for v in bm.verts]
    cx = 0.5 * (min(xs) + max(xs))
    for v in bm.verts:
        v.co.x -= cx

    mesh = bpy.data.meshes.new("droplet_mesh")
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new("droplet_strongforce", mesh)
    obj.data.materials.append(chrome)
    ensure_collection_obj(obj)
    export_clean_glb(os.path.join(MODELS_DIR, "droplet_strongforce.glb"), "droplet_strongforce_root", preserve_scale=False, webp_quality=85)


# ---------------------------------------------------------------------------
# 4. O'NEILL BUNKER CITY (Act 01 Bunker Era)
# ---------------------------------------------------------------------------
def build_bunker_oneill() -> None:
    reset_scene()
    hull = make_pbr_mat("bunker_hull", (0.34, 0.38, 0.44), 0.38, 0.82, noise_scale=22.0, bump_strength=0.07, noise_color_shift=0.15)
    shield = make_pbr_mat("bunker_shield", (0.14, 0.16, 0.20), 0.56, 0.45, noise_scale=30.0, bump_strength=0.09)
    valley_glow = make_pbr_mat("bunker_city_lights", (1.0, 0.82, 0.48), 0.25, 0.05, bump_strength=0.0, emissive_rgb=(1.0, 0.80, 0.42), emissive_strength=2.6)

    objs: list[bpy.types.Object] = []
    # Main rotating cylinder drum along Y
    objs.append(create_cyl("drum_core", 0.21, 0.21, 0.72, 24, (0, 0, 0), hull, rot=(math.pi / 2, 0, 0)))
    objs.append(create_cyl("fore_shield", 0.25, 0.12, 0.11, 18, (0, 0.42, 0), shield, rot=(math.pi / 2, 0, 0)))
    objs.append(create_cyl("aft_dock", 0.18, 0.09, 0.14, 16, (0, -0.43, 0), shield, rot=(-math.pi / 2, 0, 0)))
    objs.append(create_cyl("dock_spire", 0.018, 0.018, 0.28, 8, (0, 0.55, 0), hull, rot=(math.pi / 2, 0, 0)))

    # 3 structural counter-rotating containment rings + 3 illuminated longitudinal city valleys
    for ry in (-0.22, 0.0, 0.22):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.235, minor_radius=0.022, major_segments=28, minor_segments=8, location=(0, ry, 0), rotation=(math.pi / 2, 0, 0))
        r = bpy.context.active_object
        r.data.materials.append(hull)
        objs.append(r)

    for k in range(3):
        ang = k * (2.0 * math.pi / 3.0)
        vx = math.cos(ang) * 0.212
        vz = math.sin(ang) * 0.212
        objs.append(create_box(f"valley_{k}", (0.048, 0.54, 0.016), (vx, 0, vz), valley_glow, rot=(0, ang + math.pi / 2, 0)))
        # Radiator fin between valleys
        ang_r = ang + math.pi / 3.0
        objs.append(create_box(f"fin_{k}", (0.012, 0.48, 0.11), (math.cos(ang_r) * 0.26, 0, math.sin(ang_r) * 0.26), shield, rot=(0, ang_r + math.pi / 2, 0)))

    bake_ao_and_bevel_normals(objs, "bunker_oneill", res=512, bevel_radius=0.008, bake_albedo=False)
    export_clean_glb(os.path.join(MODELS_DIR, "bunker_oneill.glb"), "bunker_oneill_root", preserve_scale=False, webp_quality=82)


# ---------------------------------------------------------------------------
# 5. SPACE ELEVATOR ORBITAL TERMINAL (Act 01 Crisis Era)
# ---------------------------------------------------------------------------
def build_space_elevator_terminal() -> None:
    reset_scene()
    truss = make_pbr_mat("elev_truss", (0.58, 0.62, 0.68), 0.36, 0.84, noise_scale=26.0, bump_strength=0.06)
    solar = make_pbr_mat("elev_solar", (0.05, 0.12, 0.32), 0.20, 0.55, noise_scale=40.0, bump_strength=0.04)
    beacon = make_pbr_mat("elev_beacon", (0.45, 0.90, 1.0), 0.2, 0.1, bump_strength=0.0, emissive_rgb=(0.45, 0.90, 1.0), emissive_strength=2.5)

    objs: list[bpy.types.Object] = []
    # Hexagonal counterweight dock hub + tether clamp core
    objs.append(create_cyl("hub", 0.18, 0.18, 0.12, 6, (0, 0, 0), truss))
    objs.append(create_cyl("clamp", 0.08, 0.10, 0.28, 8, (0, 0, 0), truss))
    objs.append(create_cyl("beacon_ring", 0.195, 0.195, 0.025, 16, (0, 0, 0.04), beacon))
    # 4 Solar radiator truss booms
    for k in range(4):
        ang = k * math.pi / 2
        objs.append(create_box(f"arm_{k}", (0.32, 0.03, 0.03), (math.cos(ang) * 0.28, math.sin(ang) * 0.28, 0), truss, rot=(0, 0, ang)))
        objs.append(create_box(f"panel_{k}", (0.28, 0.16, 0.012), (math.cos(ang) * 0.44, math.sin(ang) * 0.44, 0), solar, rot=(0, 0, ang), bevel_width=0.002))

    bake_ao_and_bevel_normals(objs, "space_elevator_terminal", res=512, bevel_radius=0.005, bake_albedo=False)
    export_clean_glb(os.path.join(MODELS_DIR, "space_elevator_terminal.glb"), "space_elevator_terminal_root", preserve_scale=False, webp_quality=82)


# ---------------------------------------------------------------------------
# 6. REMASTER CASSINI (306 primitives -> <= 6 clean baked PBR material batches)
# ---------------------------------------------------------------------------
def remaster_cassini() -> None:
    src = os.path.join(MODELS_DIR, "cassini.glb")
    if not os.path.exists(src):
        print("[SKIP] cassini.glb not found")
        return
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=src)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    # Classify & swap all raw untextured materials into 5 calibrated classes
    class_mats = {
        "gold_kapton": make_pbr_mat("cas_gold", (0.85, 0.60, 0.16), 0.22, 0.94, noise_scale=30.0, bump_strength=0.10),
        "solar_gaas": make_pbr_mat("cas_solar", (0.04, 0.09, 0.24), 0.20, 0.55, noise_scale=36.0, bump_strength=0.04),
        "carbon_rad": make_pbr_mat("cas_carbon", (0.07, 0.08, 0.10), 0.58, 0.28, noise_scale=28.0, bump_strength=0.06),
        "thermal_white": make_pbr_mat("cas_white", (0.82, 0.84, 0.86), 0.46, 0.10, noise_scale=20.0, bump_strength=0.04),
        "ti_truss": make_pbr_mat("cas_truss", (0.62, 0.66, 0.72), 0.34, 0.84, noise_scale=22.0, bump_strength=0.05),
    }
    for obj in meshes:
        tag = f"{obj.name} {' '.join(m.name for m in obj.data.materials if m)}".lower()
        if re.search(r"kapton|gold|foil|mylar|mli|blanket", tag):
            cls = "gold_kapton"
        elif re.search(r"solar|array|cell|panel|wing", tag):
            cls = "solar_gaas"
        elif re.search(r"black|carbon|rtg|shield|dark|baffle", tag):
            cls = "carbon_rad"
        elif re.search(r"dish|antenna|hga|white|thermal|paint", tag):
            cls = "thermal_white"
        else:
            cls = "ti_truss"
        obj.data.materials.clear()
        obj.data.materials.append(class_mats[cls])

    bake_ao_and_bevel_normals(meshes, "cassini", res=512, bevel_radius=0.004, bake_albedo=False)
    os.makedirs(STAGING_DIR, exist_ok=True)
    tmp_out = os.path.join(STAGING_DIR, "cassini.glb")
    export_clean_glb(tmp_out, "cassini_root", preserve_scale=False, webp_quality=82)
    if os.path.exists(tmp_out) and os.path.getsize(tmp_out) > 10_000:
        shutil.copy2(tmp_out, src)
        print(f"[REMASTERED] Updated {src}")


def main() -> None:
    only = {a.strip() for a in sys.argv[sys.argv.index("--") + 1 :] if a.strip()} if "--" in sys.argv else None
    tasks = {
        "trisolaris_citadel": build_trisolaris_citadel,
        "dreadnought_hero": build_dreadnought_hero,
        "droplet_strongforce": build_droplet_strongforce,
        "bunker_oneill": build_bunker_oneill,
        "space_elevator_terminal": build_space_elevator_terminal,
        "cassini": remaster_cassini,
    }
    for name, fn in tasks.items():
        if only and name not in only:
            continue
        print(f"\n=== Building {name} ===")
        fn()


if __name__ == "__main__":
    main()
