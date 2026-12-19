#!/usr/bin/env python3
"""
Ephemeris v16.0 Offline Production Asset Pipeline — Blender 4.5 LTS + RTX 5070 Ti OptiX Cycles.

Generates & bakes 7 hero GLBs and remasters Cassini (`306` -> <= 12 batches):
  1. public/models/trisolaris_citadel.glb  (Act 03: Stepped sandstone Ziggurat + twin chipped 5-bay stone colonnades)
  2. public/models/dreadnought_hero.glb     (Act 01/04: Armored warship w/ habitat rings, radiators & closed thruster bells)
  3. public/models/droplet_strongforce.glb  (Act 04: Quad-smooth strong-interaction probe without tail pole pinch)
  4. public/models/bunker_oneill.glb        (Act 01: Multi-layered O'Neill Bunker cylinder w/ glowing interior bands)
  5. public/models/space_elevator_terminal.glb (Act 01: Orbital counterweight & tether clamp station)
  6. public/models/cassini.glb              (Remastered from 306 primitives down to <= 12 baked PBR batches)
  7. public/models/tiangong_css.glb         (Act 01: T configuration)
  8. public/models/curvature_halo.glb       (Acts 07/08: curvature drive)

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
            if backend != "NONE" and any(d.type == backend for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == backend
                scene.cycles.device = "GPU"
                break
        except Exception:
            continue
    print("[Cycles]", backend if scene.cycles.device == "GPU" else "CPU")
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass


def ensure_collection_obj(obj: bpy.types.Object) -> None:
    if obj.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(obj)


def ensure_sharp_edges(obj: bpy.types.Object, angle_deg: float = 35.0) -> None:
    if obj.type != "MESH" or not obj.data.polygons:
        return
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    thresh = math.radians(angle_deg)
    sharp_edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > thresh]
    if sharp_edges:
        bmesh.ops.split_edges(bm, edges=sharp_edges)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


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
    max_kb = 480.0 if os.path.basename(out_path) == "trisolaris_citadel.glb" else 350.0
    if size_kb > max_kb:
        raise RuntimeError(f"GLB {out_path} exceeded budget: {size_kb:.1f} KB > {max_kb:.1f} KB")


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
        bpy.ops.object.select_all(action="DESELECT")
        for g in group:
            g.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        if len(group) > 1:
            bpy.ops.object.join()
            joined = bpy.context.view_layer.objects.active
            joined.name = f"{asset_id}_{key}"
        else:
            joined = group[0]
        cad = "bake_size" in joined.data.materials[0]
        arch = asset_id == "trisolaris_citadel"
        # Keep the rotation axis at the assembly origin, not the first spoke.
        bpy.ops.object.transform_apply(location=cad and not arch, rotation=True, scale=True)
        if arch:
            ensure_sharp_edges(joined, angle_deg=35.0)
        smooth_and_uv(joined, margin=0.004 if (cad and not arch) else 0.012 if arch else 0.025)
        if cad and not arch:
            joined.data.set_sharp_from_angle(angle=math.radians(32))
        elif arch:
            joined.data.set_sharp_from_angle(angle=math.radians(35))
        merged_objs.append(joined)

    default_res = res
    for obj in merged_objs:
        mat = obj.data.materials[0] if obj.data.materials else None
        if not mat or not mat.use_nodes:
            continue
        res = mat.get("bake_size", default_res)
        if not res:
            continue  # Self-lit strips need no texture map.
        if "bake_size" in mat:
            scene.render.bake.margin = 2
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
    """Exact mirror of SurfaceSkyScene.ts terrainHeightAt(x, z) (warm desert dunes + narrow sanctuary strip)."""
    def sm(v: float, e0: float, e1: float) -> float:
        t = min(1.0, max(0.0, (v - e0) / (e1 - e0)))
        return t * t * (3.0 - 2.0 * t)

    dist = math.hypot(x, z)
    basin_blend = sm(dist, 9.5, 22.0)
    micro_t = sm(dist, 7.5, 12.0)
    micro = (math.sin(x * 0.63 + 0.4) * math.cos(z * 0.59 - 0.2) * 0.06 + math.sin(x * 1.37 - z * 1.11) * 0.025) * micro_t
    oct1 = math.sin(x * 0.085 + 0.7) * math.cos(z * 0.075 - 0.4) * 2.4
    oct2 = math.sin(x * 0.21 - z * 0.18 + 1.3) * 0.85
    oct3 = math.cos(x * 0.47 + z * 0.41) * 0.32
    sand_ripple = (math.sin(x * 1.15 + z * 0.42) * 0.045 + math.sin(x * 2.65 - z * 0.72 + 0.8) * 0.018) * (1.0 - sm(dist, 20.0, 48.0))
    ridge = (1.0 - abs(math.sin(x * 0.09 + math.cos(z * 0.07) * 1.4))) * 2.1
    bowl = max(0.0, dist - 14.0) * 0.055
    # Wind-sculpted foreground desert sand dunes & shadow-catching ridges (gentle amplitude keeps pyramid base & bobs clear)
    fg_dune_mask = (1.0 - sm(abs(z + 1.5), 11.5, 17.0)) * sm(dist, 1.5, 5.5)
    fg_ridge_1 = (1.0 - abs(math.sin(x * 0.14 + z * 0.26 + 0.6))) * 0.24
    fg_ridge_2 = (1.0 - abs(math.sin(x * 0.21 - z * 0.19 - 0.4))) * 0.16
    fg_dunes = (
        math.sin(x * 0.24 + z * 0.14 + 0.5) * 0.14
        + math.cos(x * 0.11 - z * 0.34 - 0.3) * 0.11
        + math.sin(z * 0.58 + x * 0.18) * 0.06
        + fg_ridge_1
        + fg_ridge_2
    ) * fg_dune_mask
    h = micro + sand_ripple + fg_dunes + basin_blend * (oct1 + oct2 + oct3 + ridge + bowl)

    craters = (
        (-16.0, -24.0, 5.2, 0.85),
        (22.0, -28.0, 6.5, 1.05),
        (-28.0, 12.0, 5.8, 0.9),
        (18.0, 19.0, 4.4, 0.7),
        (34.0, -10.0, 7.2, 1.15),
        (-8.0, -38.0, 6.0, 0.95),
    )
    for cx, cz, cr, depth in craters:
        dc = math.hypot(x - cx, z - cz) / cr
        if dc < 1.45:
            if dc < 0.82:
                bowl_t = dc / 0.82
                h -= depth * (1.0 - bowl_t * bowl_t)
            else:
                rim_t = (dc - 0.82) / 0.63
                h += depth * 0.38 * math.sin(rim_t * math.pi)

    # Narrow flattened sanctuary plaza strictly around the pyramid & straight colonnade (z in [-31, -17.5])
    plaza = (1.0 - sm(abs(x), 27.5, 31.0)) * (1.0 - sm(abs(z + 24.0), 6.0, 9.5))
    if plaza > 0.01:
        h = h + (-0.14 - h) * plaza
    pyr_dist = math.hypot(x, z + 25.5)
    if pyr_dist < 13.8:
        pad = sm(pyr_dist, 10.5, 13.8)
        h = -0.14 + (h + 0.14) * pad
    return h - 0.14


# ---------------------------------------------------------------------------
# 1. TRISOLARIS CITADEL (Act 03 Hero Great Pyramid + 10 Twin-Pillar Pendulum Gates)
# In Blender: X=Three.X, Y=-Three.Z, Z=Three.Y
# ---------------------------------------------------------------------------
def build_trisolaris_citadel() -> None:
    reset_scene()
    sand_mat = make_pbr_mat(
        "citadel_sandstone",
        (0.48, 0.35, 0.21),
        0.94,
        0.02,
        noise_scale=18.0,
        bump_strength=0.28,
        noise_color_shift=0.24,
    )
    sand_mat["bake_size"] = 1024
    stone_mat = make_pbr_mat(
        "citadel_monolith",
        (0.37, 0.26, 0.16),
        0.93,
        0.02,
        noise_scale=14.5,
        bump_strength=0.32,
        noise_color_shift=0.26,
    )
    stone_mat["bake_size"] = 1024
    bronze_mat = make_pbr_mat(
        "citadel_iron",
        (0.14, 0.11, 0.08),
        0.42,
        0.78,
        noise_scale=28.0,
        bump_strength=0.08,
    )
    bronze_mat["bake_size"] = 512

    objs: list[bpy.types.Object] = []
    # Monumental smooth-sloped Great Pyramid of Khufu with 36 weathered desert ashlar courses
    tiers = 36
    pyr_base_r = 13.8
    pyr_top_r = 0.16
    pyr_total_h = 12.2
    tier_h = pyr_total_h / tiers
    objs.append(
        create_cyl(
            "pyr_core",
            pyr_base_r * 0.992,
            pyr_top_r * 0.96,
            pyr_total_h - 0.04,
            4,
            (0, 0, pyr_total_h * 0.5 - 0.10),
            stone_mat,
            rot=(0, 0, math.pi / 4),
        )
    )
    for k in range(tiers):
        t0 = k / tiers
        t1 = (k + 1) / tiers
        r0 = pyr_base_r * (1.0 - t0) + pyr_top_r * t0
        r1 = pyr_base_r * (1.0 - t1) + pyr_top_r * t1
        cz = k * tier_h + tier_h * 0.5 - 0.10
        micro_setback = 0.015 + 0.014 * (0.5 + 0.5 * math.sin(k * 2.31))
        mat_tier = sand_mat if k % 3 != 1 else stone_mat
        objs.append(
            create_cyl(
                f"pyr_tier_{k}",
                r0 + micro_setback,
                r1 + micro_setback * 0.65,
                tier_h * 0.89,
                4,
                (0.012 * math.sin(k * 1.9), 0.012 * math.cos(k * 2.7), cz),
                mat_tier,
                rot=(0, 0, math.pi / 4),
            )
        )
    objs.append(create_box("pyr_plinth", (19.6, 19.6, 0.28), (0, 0, -0.22), stone_mat, bevel_width=0.02))

    # Straight ceremonial colonnade: 5 Left + 5 Right = 10 massive rough-hewn stone monolith pendulum portals
    pyr_z_three = -25.5
    base_y_three = terrain_height_at_surface_sky(0.0, pyr_z_three)
    for side in (-1, 1):
        for idx in range(5):
            t = idx / 4.0
            gx = side * (11.4 + 14.8 * t)
            gz_three = 5.5
            gy_three = terrain_height_at_surface_sky(gx, pyr_z_three + gz_three) - base_y_three

            def place_gate(obj: bpy.types.Object, lx: float, ly_three: float, lz_three: float) -> None:
                obj.location = Vector((gx + lx, -(gz_three + lz_three), gy_three + ly_three))
                objs.append(obj)

            place_gate(create_box("g_pad", (2.82, 1.05, 0.24), (0, 0, 0), stone_mat, bevel_width=0.02), 0, -0.10, 0)
            for px_sign in (-1, 1):
                px = px_sign * 0.98
                # 4 chunky, rough-hewn weathered stone monolith blocks (Tencent Three-Body silhouette)
                courses = (
                    (0.68, 0.76, 1.22, 0.54, stone_mat),
                    (0.66, 0.74, 1.24, 1.74, sand_mat),
                    (0.64, 0.72, 1.18, 2.94, stone_mat if (idx + px_sign) % 2 == 0 else sand_mat),
                    (0.62, 0.70, 1.18, 4.10, sand_mat if (idx + px_sign) % 2 == 0 else stone_mat),
                )
                for c_idx, (bw, bd, bh, cy, cmat) in enumerate(courses):
                    j_x = 0.020 * math.sin(idx * 2.3 + px_sign * 1.4 + c_idx * 1.7)
                    j_z = 0.018 * math.cos(idx * 1.9 + c_idx * 2.1)
                    j_yaw = 0.022 * px_sign * ((c_idx % 2) * 2 - 1)
                    blk = create_box(
                        f"g_blk_{c_idx}",
                        (bw, bd, bh),
                        (0, 0, 0),
                        cmat,
                        rot=(0, 0, j_yaw),
                        bevel_width=0.026,
                    )
                    bm = bmesh.new()
                    bm.from_mesh(blk.data)
                    for v in bm.verts:
                        n_chip = 0.032 * math.sin(v.co.x * 11.3 + v.co.z * 7.1 + idx + c_idx * 2.0) * math.cos(v.co.y * 9.7 - px_sign)
                        v.co.x += n_chip
                        v.co.y += n_chip * 0.85
                    bm.to_mesh(blk.data)
                    bm.free()
                    blk.data.update()
                    place_gate(blk, px + j_x, cy, j_z)

                # Heavy dark-iron collar clamp + riveted vertical strap plates on pier flanks
                place_gate(create_box("g_mount", (0.14, 0.28, 0.24), (0, 0, 0), bronze_mat, bevel_width=0.008), px - px_sign * 0.33, 4.15, 0)
                place_gate(create_box("g_mount_out", (0.10, 0.24, 0.20), (0, 0, 0), bronze_mat, bevel_width=0.006), px + px_sign * 0.34, 4.15, 0)
                place_gate(create_box("g_strap", (0.04, 0.16, 1.85), (0, 0, 0), bronze_mat, bevel_width=0.004), px - px_sign * 0.34, 2.55, 0)

                # Twin mechanical iron pulley/winch wheels mounted on inner pier face (y = 1.65)
                wheel_inner = create_cyl("g_pulley_in", 0.16, 0.16, 0.07, 14, (0, 0, 0), bronze_mat, rot=(0, math.pi / 2, 0))
                place_gate(wheel_inner, px - px_sign * 0.35, 1.65, 0.18)
                wheel_rear = create_cyl("g_pulley_rear", 0.16, 0.16, 0.07, 14, (0, 0, 0), bronze_mat, rot=(0, math.pi / 2, 0))
                place_gate(wheel_rear, px - px_sign * 0.35, 1.65, -0.18)

                for tz_sign in (-1, 1):
                    strut_a = Vector((gx + px - px_sign * 0.30, -(gz_three + tz_sign * 0.20), gy_three + 1.55))
                    strut_b = Vector((gx + px + px_sign * 0.06, -(gz_three + tz_sign * 0.84), gy_three + 0.06))
                    mid = (strut_a + strut_b) * 0.5
                    vec = strut_b - strut_a
                    strut = create_cyl(
                        "g_strut",
                        0.024,
                        0.028,
                        vec.length,
                        6,
                        tuple(mid),
                        bronze_mat,
                        rot=tuple(vec.to_track_quat("Z", "Y").to_euler("XYZ")),
                    )
                    objs.append(strut)
                    place_gate(create_box("g_rubble", (0.34, 0.28, 0.20), (0, 0, 0), stone_mat, rot=(0, 0, idx * 0.7 + tz_sign * 0.4), bevel_width=0.02), px + px_sign * 0.06, 0.06, tz_sign * 0.84)

            # Scattered broken masonry ruin blocks between colonnade bays (matches reference horizon line)
            if idx < 4:
                mid_x = side * (11.4 + 14.8 * ((idx + 0.5) / 4.0))
                ruin_y = terrain_height_at_surface_sky(mid_x, pyr_z_three + gz_three) - base_y_three
                for r_i, (ox, oz, rw, rd, rh) in enumerate(((-0.42, 0.22, 0.48, 0.44, 0.72), (0.36, -0.18, 0.42, 0.38, 0.54), (0.04, 0.48, 0.55, 0.36, 0.34))):
                    rb = create_box(
                        f"g_ruin_{idx}_{r_i}",
                        (rw, rd, rh),
                        (mid_x + ox, -(gz_three + oz), ruin_y + rh * 0.42),
                        stone_mat if r_i % 2 == 0 else sand_mat,
                        rot=(0.06 * (r_i - 1), 0.04, idx * 0.5 + r_i * 0.9),
                        bevel_width=0.024,
                    )
                    objs.append(rb)

            # Heavy dark-iron horizontal crossbar piercing both piers and extending past outer faces
            place_gate(create_cyl("g_axle", 0.048, 0.048, 2.82, 12, (0, 0, 0), bronze_mat, rot=(0, math.pi / 2, 0)), 0, 4.15, 0)

    bake_ao_and_bevel_normals(objs, "trisolaris_citadel", res=512, bevel_radius=0.010, bake_albedo=True)
    export_clean_glb(
        os.path.join(MODELS_DIR, "trisolaris_citadel.glb"),
        "trisolaris_citadel_root",
        preserve_scale=True,
        webp_quality=76,
    )


# ---------------------------------------------------------------------------
# 2. DREADNOUGHT HERO ("Natural Selection" / "Blue Space")
# Forward axis +X in Three.js == +X in Blender
# ---------------------------------------------------------------------------
X_AXIS = (0, math.pi / 2, 0)
Y_AXIS = (-math.pi / 2, 0, 0)


def finish(name, color, size=256, metal=.74, rough=.32, glow=0):
    mat = make_pbr_mat(name, color, rough, metal, bump_strength=0.0 if glow else 0.09,
                       emissive_rgb=color, emissive_strength=glow)
    mat["bake_size"] = 0 if glow else size
    return mat


def beam(name, start, end, radius, mat):
    a, b = Vector(start), Vector(end)
    return create_cyl(name, radius, radius, (b-a).length, 6, (a+b)/2, mat,
                      (b-a).to_track_quat('Z', 'Y').to_euler())


def ball(name, center, radius, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=radius, location=center)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)


def ring(center, radius, tube, mat, rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=radius, minor_radius=tube, major_segments=36,
                                     minor_segments=6, location=center, rotation=rotation)
    bpy.context.active_object.data.materials.append(mat)


def radial(x, radius, angle):
    return (x, radius * math.cos(angle), radius * math.sin(angle))


def wheel(x, radius, width, case, light, count=16):
    # Chord-mounted pressure modules, with a continuous inboard service duct.
    ring((x, 0, 0), radius - .014, .009, case, X_AXIS)
    for i in range(count):
        a = math.tau * i / count
        chord = 1.87 * radius * math.tan(math.pi / count)
        create_box("segment", (width, .031, chord), radial(x, radius, a), case, (a, 0, 0), .004)
        create_box("aperture", (width * .24, .004, chord * .83), radial(x, radius+.016, a), light, (a, 0, 0))
        if i % 4 == 0:
            for offset in (-.48, .48):
                beam("pylon", radial(x + offset * width, .045, a), radial(x, radius, a), .006, case)


def bake_cad(name, radius=.002):
    parts = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    print(f"[CAD] {name}: {len(parts)} components")
    bake_ao_and_bevel_normals(parts, name, res=512, bevel_radius=radius)
    export_clean_glb(os.path.join(MODELS_DIR, name + '.glb'), name + '_root', webp_quality=84)


def build_dreadnought_hero() -> None:
    reset_scene()
    armor = finish('titanium', (.51, .60, .68), 512)
    gunmetal = finish('gunmetal', (.085, .12, .16), 512)
    graphite = finish('graphite', (.025, .034, .045), 256, .4, .54)
    tanks = finish('cryo', (.78, .53, .24), 256, .83, .23)
    deck = finish('deck_windows', (1, .56, .19), glow=2.2)
    hot = finish('coolant', (1, .115, .018), glow=1.6)
    ion = finish('throat', (.28, .72, 1), glow=2.5)

    # Overlapping octagonal skirts leave dark seams between the blast shields.
    create_cyl('bulkhead', .125, .072, .32, 8, (.361, 0, 0), gunmetal, X_AXIS)
    for x, r, tip, length in [(.285, .139, .122, .08), (.395, .154, .127, .10),
                              (.476, .129, .066, .056), (.532, .068, .016, .055)]:
        create_cyl('shield', r, tip, length, 8, (x, 0, 0), armor, X_AXIS)
    for i in range(8):
        a = (i+.5) * math.pi/4
        create_box('cheek', (.105, .018, .085), radial(.348, .133, a), gunmetal, (a, 0, 0), .005)
        create_box('pauldron', (.076, .016, .069), radial(.345, .146, a), armor, (a, 0, 0), .004)
    create_box('citadel', (.14, .117, .072), (.266, 0, .13), gunmetal, bevel_width=.012)
    create_box('visor', (.15, .131, .018), (.269, 0, .17), armor, bevel_width=.005)
    for side in (-1, 1):
        for j in range(5):
            create_box('bridge', (.018, .004, .007), (.216+.024*j, side*.059, .151), deck)
        for x in (.27, .409):
            create_cyl('turret', .028, .021, .031, 8, (x, side*.101, .117), gunmetal)
            for dy in (-.009, .009):
                create_box('rail', (.082, .006, .008), (x+.027, side*.101+dy, .134), armor, (0, -.14, 0))

    create_cyl('keel', .03, .03, .62, 8, (-.05, 0, 0), gunmetal, X_AXIS)
    for i in range(4):
        a = i*math.pi/2 + math.pi/4
        beam('spar', radial(-.36, .078, a), radial(.25, .078, a), .008, armor)
        for j in range(6):
            x = -.36 + .1*j
            beam('diagonal', radial(x, .078, a), radial(x+.1, .078, a+math.pi/2), .0045, gunmetal)
        for x in (.103, .19):
            ball('dewar', radial(x, .075, a+math.pi/4), .041, tanks)
        for j in range(11):
            create_box('radiator', (.015, .246, .009), radial(-.395+j*.018, .231, a), graphite,
                       (a, 0, 0), .0015)
        for r in (.12, .34):
            create_box('header', (.207, .009, .013), radial(-.305, r, a), hot, (a, 0, 0))
        beam('supply', radial(-.405, .09, a), radial(-.405, .354, a), .007, armor)
    for x in (-.129, .005):
        wheel(x, .178, .059, armor, deck)
    create_cyl('manifold', .113, .127, .107, 12, (-.387, 0, 0), gunmetal, X_AXIS)
    for y in (-.055, .055):
        for z in (-.055, .055):
            create_cyl('nozzle', .048, .028, .114, 16, (-.495, y, z), graphite, X_AXIS, False)
            for x, r in [(-.55, .046), (-.52, .043), (-.482, .036)]:
                ring((x, y, z), r, .006, armor, X_AXIS)
            create_cyl('pinch', .037, .028, .025, 16, (-.522, y, z), ion, X_AXIS)
    bake_cad('dreadnought_hero')


# ---------------------------------------------------------------------------
# 3. DROPLET STRONG-INTERACTION PROBE (Zero polar pinch, exact centroid)
# Axis +X nose (+0.5) to blunt-curved teardrop tail (-0.5)
# ---------------------------------------------------------------------------
def build_droplet_strongforce() -> None:
    reset_scene()
    chrome = bpy.data.materials.new(name="droplet_mirror")
    chrome.use_nodes = True
    chrome.use_backface_culling = True
    bsdf = next(n for n in chrome.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (0.94, 0.96, 1.0, 1.0)
    bsdf.inputs["Metallic"].default_value = 1.0
    bsdf.inputs["Roughness"].default_value = 0.036
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.55
        bsdf.inputs["Coat Roughness"].default_value = 0.045

    # C^2-smooth ogive teardrop revolution mesh (72 axial rings x 64 radial segments)
    # Using s = 0.5 * (1 - cos(theta)), r = 0.236 * sin(theta) * s**0.62 with micro-cap radius >= 0.002
    # eliminates infinite-slope pole pinch & starburst shading creases from all 360-degree angles.
    axial_rings = 72
    radial_segs = 64
    bm = bmesh.new()
    tail_pole = bm.verts.new((-0.5, 0.0, 0.0))
    nose_pole = bm.verts.new((0.5, 0.0, 0.0))
    rings: list[list[bmesh.types.BMVert]] = []
    for i in range(1, axial_rings):
        t = i / axial_rings
        theta = t * math.pi
        x_pos = -0.5 * math.cos(theta)
        s = max(0.0, 0.5 * (1.0 - math.cos(theta)))
        r = max(0.002, 0.236 * math.sin(theta) * math.pow(s, 0.62))
        ring_verts: list[bmesh.types.BMVert] = []
        for j in range(radial_segs):
            phi = (j / radial_segs) * math.tau
            ring_verts.append(bm.verts.new((x_pos, r * math.cos(phi), r * math.sin(phi))))
        rings.append(ring_verts)

    for j in range(radial_segs):
        j_next = (j + 1) % radial_segs
        bm.faces.new((tail_pole, rings[0][j_next], rings[0][j]))
        bm.faces.new((nose_pole, rings[-1][j], rings[-1][j_next]))

    for r_idx in range(len(rings) - 1):
        cur_ring = rings[r_idx]
        nxt_ring = rings[r_idx + 1]
        for j in range(radial_segs):
            j_next = (j + 1) % radial_segs
            bm.faces.new((cur_ring[j], cur_ring[j_next], nxt_ring[j_next], nxt_ring[j]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("droplet_mesh")
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new("droplet_strongforce", mesh)
    obj.data.materials.append(chrome)
    ensure_collection_obj(obj)
    export_clean_glb(
        os.path.join(MODELS_DIR, "droplet_strongforce.glb"),
        "droplet_strongforce_root",
        preserve_scale=False,
        webp_quality=85,
    )


# ---------------------------------------------------------------------------
# 4. O'NEILL BUNKER CITY (Act 01 Bunker Era)
# ---------------------------------------------------------------------------
def build_bunker_oneill() -> None:
    reset_scene()
    shell = finish('ceramic', (.62, .69, .73), 512, .56)
    dark = finish('spaceframe', (.046, .071, .098))
    silver = finish('mirror', (.66, .84, .95), 256, .93, .14)
    warm = finish('city_lights', (1, .52, .17), glow=2.1)
    create_cyl('pressure_vessel', .131, .131, .86, 36, (0, 0, 0), dark, Y_AXIS)
    for side in (-1, 1):
        create_cyl('end_cap', .144, .067, .082, 24, (0, side*.465, 0), shell, (-side*math.pi/2, 0, 0))
        create_cyl('zero_g', .055, .055, .098, 16, (0, side*.54, 0), dark, Y_AXIS)
        for y in (.52, .555, .586):
            ring((0, side*y, 0), .054, .006, shell, Y_AXIS)
    for y in (-.419, -.21, 0, .21, .419):
        ring((0, y, 0), .144, .007, shell, Y_AXIS)
    for i in range(18):
        a = math.tau*i/18
        u = Vector((math.cos(a), 0, math.sin(a)))
        rot = (0, -a, 0)
        if i % 6:
            create_box('shield', (.009, .84, .043), u*.134, shell, rot)
            create_box('rib', (.016, .85, .007), u*.14, dark, rot)
        else:
            for j in range(24):
                create_box('district', (.004, .028, .032), u*.132+Vector((0, -.391+j*.034, 0)), warm, rot)
            # Local Y runs up the mirror; the X-negative face looks into the valley.
            hinge = u*.151 + Vector((0, -.395, 0))
            mat = Matrix.Rotation(-a, 3, 'Y') @ Matrix.Rotation(-math.pi/4, 3, 'Z')
            def point(x, y, z):
                return hinge + mat @ Vector((x, y, z))
            for j in range(6):
                create_box('petal', (.009, .063, .147), point(0, .033+j*.066, 0), silver, mat.to_euler())
                sign = (-1)**j
                beam('web', point(.009, j*.066, .068*sign), point(.009, (j+1)*.066, -.068*sign), .004, dark)
            for z in (-.071, .071):
                beam('sill', point(.006, 0, z), point(.006, .396, z), .006, dark)
                beam('jack', point(.005, .245, z), point(-.24, .20, z), .004, dark)
        if i % 6 == 3:
            for j in range(7):
                create_box('fin', (.102, .037, .009), u*.19+Vector((0, .09+j*.049, 0)), dark, rot)
    bake_cad('bunker_oneill')


# ---------------------------------------------------------------------------
# 5. SPACE ELEVATOR ORBITAL TERMINAL (Act 01 Crisis Era)
# ---------------------------------------------------------------------------
def build_space_elevator_terminal() -> None:
    reset_scene()
    # Consolidated to 4 crisp PBR material classes (score 100/100 draw budget)
    alloy = finish('alloy', (.63, .7, .76), 512)
    carbon = finish('gantry', (.06, .1, .13), 256)
    cells = finish('arrays', (.035, .105, .32), 256, .42, .25)
    beacon = finish('collector', (.2, .77, 1), glow=1.7)
    create_cyl('spindle', .056, .056, .42, 16, (0, 0, 0), carbon, X_AXIS)
    for x in (-.091, -.033, .025):
        create_cyl('deck', .12, .132, .041, 12, (x, 0, 0), alloy, X_AXIS)
        create_cyl('strip', .113, .113, .009, 12, (x+.025, 0, 0), beacon, X_AXIS)
    wheel(.101, .223, .055, alloy, beacon)
    for x in (-.24, -.185, .202, .268):
        create_cyl('clamp', .047, .047, .019, 12, (x, 0, 0), alloy, X_AXIS)
    for r in (.105, .121, .137):
        ring((-.18, 0, 0), r, .006, beacon if r == .121 else alloy, X_AXIS)
    for i in range(4):
        a = math.pi*i/2
        beam('guide', radial(-.267, .036, a), radial(.268, .036, a), .008, carbon)
        beam('collector_arm', radial(-.18, .036, a), radial(-.18, .14, a), .007, alloy)
        beam('mast', radial(.17, .038, a), radial(.268, .038, a+math.pi/2), .006, alloy)
    for side in (-1, 1):
        beam('wing', (-.035, 0, 0), (-.035, side*.542, 0), .012, carbon)
        for j in range(6):
            for z in (-.065, .065):
                create_box('cell', (.009, .054, .118), (-.035, side*(.224+j*.059), z), cells)
        z = side*.169
        create_cyl('transfer', .036, .031, .12, 14, (-.036, 0, z), alloy, X_AXIS)
        create_cyl('cabin', .031, .01, .043, 14, (.045, 0, z), carbon, X_AXIS)
        create_box('delta', (.055, .123, .012), (-.064, 0, z), alloy, bevel_width=.005)
        beam('airlock', (-.045, 0, side*.11), (-.045, 0, z), .02, carbon)
    bake_cad('space_elevator_terminal')


def build_tiangong_css() -> None:
    reset_scene()
    white = finish('thermal_blanket', (.87, .88, .84), 512, .19, .46)
    trim = finish('hatches', (.08, .12, .17))
    gold = finish('busbars', (.89, .48, .075), 256, .82, .26)
    blue = finish('photovoltaic', (.026, .091, .28), 256, .5, .24)
    ball('docking_node', (0, 0, 0), .052, white)
    # Lab axes run across the node, Tianhe and the two visitors run fore/aft.
    for side, name in [(-1, 'Wentian'), (1, 'Mengtian')]:
        create_cyl(name, .041, .041, .252, 20, (side*.176, 0, 0), white, X_AXIS)
        for x in (.048, .088, .219, .295):
            ring((x*side, 0, 0), .04, .0037, trim, X_AXIS)
        create_cyl('trunk', .033, .033, .062, 12, (.331*side, 0, 0), gold, X_AXIS)
        create_box('equipment', (.124, .034, .014), (.16*side, 0, .042), white)
        for direction in (-1, 1):
            # Two flexible blankets per wing, divided by a common deployment mast.
            beam('mast', (.338*side, 0, 0), (.338*side, direction*.529, 0), .004, gold)
            for dx in (-.035, .035):
                x = .338*side+dx
                create_box('frame', (.065, .473, .002), (x, direction*.291, 0), gold)
                for j in range(12):
                    create_box('blanket', (.061, .036, .003), (x, direction*(.075+j*.0393), 0), blue)
    for y, r1, r2, length, mat in [(-.1, .032, .032, .12, white), (-.18, .045, .032, .04, white),
                                  (-.249, .045, .045, .1, white), (-.314, .034, .034, .036, trim),
                                  (-.385, .034, .034, .11, white), (-.462, .024, .034, .05, gold),
                                  (.078, .022, .022, .06, white), (.128, .021, .031, .043, trim),
                                  (.182, .029, .029, .069, white)]:
        create_cyl('Tianzhou' if y < -.33 else 'Shenzhou' if y > 0 else 'Tianhe', r1, r2, length, 20, (0, y, 0), mat, Y_AXIS)
    for y in (-.29, -.206, -.15, -.052, .056, .207):
        ring((0, y, 0), .045 if y < -.2 else .031, .003, trim, Y_AXIS)
    for y in (-.45, .184):
        for side in (-1, 1):
            beam('yoke', (0, y, 0), (side*.149, y, 0), .003, gold)
            for j in range(3):
                create_box('vehicle_array', (.034, .048, .004), (side*(.063+.036*j), y, 0), blue)
    bake_cad('tiangong_css', .001)


def build_curvature_halo() -> None:
    reset_scene()
    white = finish('whipple', (.78, .86, .9), 512, .58, .24)
    black = finish('carbon', (.038, .061, .09))
    silver = finish('stator', (.27, .43, .56), 256, .8, .23)
    field = finish('flux', (.11, .69, 1), glow=2.3)
    sensor = finish('sensor', (1, .59, .18), glow=1.6)
    profile = [(-.54, .058), (-.41, .085), (-.24, .099), (.045, .106),
               (.226, .087), (.359, .066), (.487, .037), (.58, .007)]
    for (x, r), (end, tip) in zip(profile, profile[1:]):
        create_cyl('shell', r, tip, end-x, 24, ((x+end)/2, 0, 0), white, X_AXIS)
        ring((x, 0, 0), r, .005, black, X_AXIS)
    for x, r in [(-.239, .245), (-.04, .222), (.164, .194)]:
        wheel(x, r, .043, silver, field, 12)
        ring((x, 0, 0), r-.028, .005, field, X_AXIS)
    for a in (.62, -.62, math.pi+.62, math.pi-.62):
        for j in range(6):
            create_box('vane', (.027, .157-j*.009, .008), radial(-.488+j*.032, .147, a), black, (a, 0, 0))
    create_box('bridge', (.139, .071, .047), (.288, 0, .078), black, (0, .19, 0), .009)
    for y in (-.035, .035):
        create_box('scanner', (.098, .004, .009), (.29, y, .084), sensor, (0, .19, 0))
    beam('dorsal', (.257, 0, .084), (.217, 0, .164), .006, white)
    create_box('radar', (.018, .084, .02), (.217, 0, .164), silver, bevel_width=.003)
    for r, mat in [(.068, field), (.091, black), (.109, field)]:
        ring((-.542, 0, 0), r, .012, mat, X_AXIS)
    bake_cad('curvature_halo')


# ---------------------------------------------------------------------------
# 6. REMASTER CASSINI (306 primitives -> <= 6 clean baked PBR material batches)
# ---------------------------------------------------------------------------
def remaster_cassini() -> None:
    """Restore 4 distinct aerospace PBR materials on Cassini by geometric loose-part separation & pre-bake normalization."""
    src = os.path.join(MODELS_DIR, "cassini.glb")
    if not os.path.exists(src):
        print("[SKIP] cassini.glb not found")
        return
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=src)
    orig_meshes = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.data.polygons]
    for o in orig_meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    for o in list(bpy.context.scene.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    # Normalize combined bounds to unit extent BEFORE separating & Cycles baking
    deps = bpy.context.evaluated_depsgraph_get()
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for o in orig_meshes:
        for c in o.evaluated_get(deps).bound_box:
            wc = o.matrix_world @ Vector(c)
            mins.x, mins.y, mins.z = min(mins.x, wc.x), min(mins.y, wc.y), min(mins.z, wc.z)
            maxs.x, maxs.y, maxs.z = max(maxs.x, wc.x), max(maxs.y, wc.y), max(maxs.z, wc.z)
    center = (mins + maxs) * 0.5
    scale = 1.0 / max(1e-4, max(maxs.x - mins.x, maxs.y - mins.y, maxs.z - mins.z))
    for o in orig_meshes:
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        o.location = (o.location - center) * scale
        o.scale = o.scale * scale
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Separate loose islands so HGA dish, Huygens/MLI bus, RTGs, and magnetometer boom get distinct PBR materials
    parts: list[bpy.types.Object] = []
    for o in orig_meshes:
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.separate(type="LOOSE")
        bpy.ops.object.mode_set(mode="OBJECT")
        parts.extend([p for p in bpy.context.selected_objects if p.type == "MESH" and p.data.polygons])

    class_mats = {
        "gold_kapton": make_pbr_mat("cas_gold", (0.86, 0.62, 0.16), 0.24, 0.92, noise_scale=34.0, bump_strength=0.14),
        "carbon_rad": make_pbr_mat("cas_carbon", (0.07, 0.08, 0.10), 0.56, 0.28, noise_scale=30.0, bump_strength=0.10),
        "thermal_white": make_pbr_mat("cas_white", (0.85, 0.87, 0.89), 0.42, 0.12, noise_scale=24.0, bump_strength=0.07),
        "ti_truss": make_pbr_mat("cas_truss", (0.62, 0.67, 0.74), 0.32, 0.84, noise_scale=26.0, bump_strength=0.09),
    }
    for m in class_mats.values():
        m["bake_size"] = 384

    deps = bpy.context.evaluated_depsgraph_get()
    for obj in parts:
        bb = [obj.matrix_world @ Vector(c) for c in obj.evaluated_get(deps).bound_box]
        bmin = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
        bmax = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
        bc = (bmin + bmax) * 0.5
        bs = bmax - bmin
        max_dim = max(bs.x, bs.y, bs.z)
        min_dim = min(bs.x, bs.y, bs.z)
        # Geometric sub-assembly classification (Cassini-Huygens anatomy)
        if bc.y > 0.10 or (bc.z > 0.12 and max_dim > 0.14):
            cls = "thermal_white"  # 4-meter High-Gain Antenna dish & feed
        elif max_dim > 0.32 or (max_dim / max(1e-4, min_dim) > 6.5):
            cls = "ti_truss"       # Magnetometer boom, RPWS whips & support struts
        elif bc.z < -0.10 or bc.y < -0.16:
            cls = "carbon_rad"     # Lower RTG canisters, main engine shields & dark baffles
        else:
            cls = "gold_kapton"    # Central octagonal bus & Huygens golden MLI thermal blankets
        obj.data.materials.clear()
        obj.data.materials.append(class_mats[cls])

    bake_ao_and_bevel_normals(parts, "cassini", res=384, bevel_radius=0.003, bake_albedo=False)
    os.makedirs(STAGING_DIR, exist_ok=True)
    tmp_out = os.path.join(STAGING_DIR, "cassini.glb")
    export_clean_glb(tmp_out, "cassini_root", preserve_scale=True, webp_quality=76)
    if os.path.exists(tmp_out) and os.path.getsize(tmp_out) > 10_000:
        shutil.copy2(tmp_out, src)
        print(f"[REMASTERED] Updated {src}")


def build_natural_selection_cruiser() -> None:
    """Stellar-Class Fleet Cruiser (Natural Selection / Blue Space) — long razor wedge keel & 3-wing delta radiators."""
    reset_scene()
    hull = finish("ns_titanium", (.46, .57, .67), 512, .78, .30)
    dark = finish("ns_steel", (.11, .15, .20), 256, .72, .38)
    rad = finish("ns_graphite", (.03, .04, .055), 256, .35, .52)
    amber = finish("ns_slits", (1.0, .64, .22), glow=2.0)
    ion = finish("ns_throat", (.30, .78, 1.0), glow=2.8)
    hot = finish("ns_coolant", (1.0, .18, .04), glow=1.6)

    # Sharp faceted wedge bow + armored spine
    create_cyl("prow_spear", .085, .009, .54, 6, (.30, 0, 0), hull, X_AXIS)
    create_box("keel_wedge", (.58, .095, .062), (.12, 0, -.018), dark, bevel_width=.006)
    create_box("spine_dorsal", (.46, .044, .048), (.06, 0, .054), hull, bevel_width=.004)
    # Offset command blister & amber sensor strip
    create_box("cmd_blister", (.12, .058, .042), (.16, .034, .072), hull, bevel_width=.006)
    create_box("cmd_win", (.068, .006, .010), (.18, .064, .076), amber)
    # Ventral spinal railgun rails
    for dy in (-.016, .016):
        beam("rail_tube", (.12, dy, -.058), (.58, dy, -.040), .0055, hull)
    # Midbody compact centrifuge collar
    wheel(-.04, .112, .038, hull, amber, count=12)
    # 3 swept Y-configuration low-observable thermal radiator wings (120 deg spacing)
    for k in range(3):
        a = k * (math.tau / 3.0) + math.pi / 6.0
        beam("wing_spar", radial(-.22, .062, a), radial(-.30, .275, a), .0065, dark)
        for j in range(5):
            r = .115 + j * .034
            create_box("fin_vane", (.105 - j * .011, .008, .028), radial(-.255 - j * .012, r, a), rad, (a + math.pi * 0.5, 0, -.18), .0015)
        create_box("fin_edge", (.088, .006, .009), radial(-.25, .282, a), hot, (a + math.pi * 0.5, 0, 0))
    # Asymmetric 3-nozzle fusion cluster
    create_cyl("eng_block", .078, .088, .12, 8, (-.34, 0, 0), dark, X_AXIS)
    for k in range(3):
        a = k * (math.tau / 3.0) + math.pi / 2.0
        cy, cz = .044 * math.cos(a), .044 * math.sin(a)
        create_cyl("bell", .034, .020, .092, 14, (-.43, cy, cz), rad, X_AXIS, False)
        ring((-.475, cy, cz), .033, .0045, hull, X_AXIS)
        create_cyl("throat", .024, .018, .022, 14, (-.455, cy, cz), ion, X_AXIS)
    bake_cad("natural_selection_cruiser")


def build_gravity_gw_frigate() -> None:
    """Gravity GW-Broadcast Frigate — Twin Superconducting Torus Accelerator Coils + Asymmetric Dipole Booms."""
    reset_scene()
    hull = finish("gv_ceramic", (.56, .63, .70), 512, .68, .28)
    dark = finish("gv_titanium", (.12, .16, .22), 256, .78, .35)
    cryo = finish("gv_cryo", (.76, .52, .22), 256, .84, .24)
    gw = finish("gv_supercond", (.20, .86, 1.0), glow=2.8)
    deck = finish("gv_amber", (1.0, .62, .20), glow=1.9)

    # Compact cylindrical pressure hull & armored conical cap
    create_cyl("core_hull", .074, .074, .56, 12, (.02, 0, 0), hull, X_AXIS)
    create_cyl("bow_cap", .076, .022, .11, 12, (.35, 0, 0), dark, X_AXIS)
    create_box("bridge_hub", (.095, .062, .054), (.21, 0, .068), hull, bevel_width=.006)
    create_box("bridge_lit", (.055, .066, .008), (.21, 0, .078), deck)
    # Twin concentric superconducting GW emission rings around waist
    for x, r in ((.08, .215), (-.06, .185)):
        ring((x, 0, 0), r, .019, dark, X_AXIS)
        ring((x, 0, 0), r - .016, .009, gw, X_AXIS)
        for k in range(6):
            a = k * (math.tau / 6.0)
            beam("coil_strut", radial(x, .068, a), radial(x, r - .006, a), .0065, hull)
    # Asymmetric dorsal + ventral gravitational-wave dipole antenna booms
    beam("gw_mast_up", (.08, 0, .07), (.24, 0, .34), .007, dark)
    beam("gw_mast_dn", (-.06, 0, -.07), (-.20, 0, -.29), .007, dark)
    for tip in ((.24, 0, .34), (-.20, 0, -.29)):
        ball("gw_node", tip, .022, gw)
        beam("dipole_bar", (tip[0], -.11, tip[2]), (tip[0], .11, tip[2]), .0045, hull)
    # Cryogenic petal radiators & gold foil tanks
    for k in range(4):
        a = k * math.pi * 0.5 + math.pi * 0.25
        ball("cryo_tank", radial(-.16, .076, a), .028, cryo)
        create_box("petal_rad", (.12, .006, .062), radial(-.22, .13, a), dark, (a, 0, 0), .002)
    # Twin inline engine bells
    for dy in (-.038, .038):
        create_cyl("nozzle", .036, .022, .095, 14, (-.31, dy, 0), dark, X_AXIS, False)
        create_cyl("thruster", .026, .020, .022, 14, (-.34, dy, 0), gw, X_AXIS)
    bake_cad("gravity_gw_frigate")


def build_asian_fleet_ring_carrier() -> None:
    """Asian Fleet Annular Command Carrier — Heavy Recessed Ring Hangar & Quad Fusion Array."""
    reset_scene()
    hull = finish("af_armor", (.44, .50, .58), 512, .74, .34)
    dark = finish("af_frame", (.09, .12, .16), 256, .76, .40)
    rad = finish("af_panel", (.03, .038, .048), 256, .36, .54)
    hangar = finish("af_hangar", (1.0, .62, .22), glow=2.4)
    ion = finish("af_drive", (.32, .76, 1.0), glow=2.5)
    hot = finish("af_header", (1.0, .15, .03), glow=1.5)

    # Wide twin annular launch & hangar rings
    for rx, rr, rw, segs in ((.08, .285, .054, 20), (-.09, .235, .046, 16)):
        wheel(rx, rr, rw, hull, hangar, count=segs)
        ring((rx + rw * 0.42, 0, 0), rr + .012, .008, dark, X_AXIS)
    # Stocky central octagonal command spine + bow launch ramp
    create_cyl("core_spine", .088, .078, .66, 8, (.02, 0, 0), dark, X_AXIS)
    create_cyl("bow_shield", .112, .062, .13, 8, (.38, 0, 0), hull, X_AXIS)
    create_box("flight_deck", (.34, .092, .024), (.18, 0, .085), hull, bevel_width=.006)
    create_box("deck_beacon", (.26, .012, .005), (.18, 0, .098), hangar)
    # 6 heavy box radiators aft
    for k in range(6):
        a = k * (math.tau / 6.0)
        create_box("carrier_rad", (.18, .008, .105), radial(-.24, .185, a), rad, (a, 0, 0), .002)
        beam("coolant_pipe", radial(-.16, .24, a), radial(-.33, .24, a), .0045, hot)
    # Quad heavy fusion nozzles
    for dy in (-.048, .048):
        for dz in (-.048, .048):
            create_cyl("bell", .040, .024, .096, 14, (-.37, dy, dz), rad, X_AXIS, False)
            create_cyl("ion", .030, .022, .024, 14, (-.395, dy, dz), ion, X_AXIS)
    bake_cad("asian_fleet_ring_carrier")


def build_staircase_sail_probe() -> None:
    """Yun Tianming Staircase Project Probe — Continuous 16-Gore Catenary Gossamer Sail + Cryo Brain Vault."""
    reset_scene()
    sail_mat = finish("st_sail", (.90, .87, .80), 384, .95, .12)
    gold_foil = finish("st_kapton", (.88, .64, .18), 384, .88, .22)
    carbon = finish("st_spar", (.11, .13, .17), 256, .70, .34)
    beacon = finish("st_beacon", (.34, .82, 1.0), glow=2.0)

    # Articulated carbon spine + beveled Kapton cryostasis brain-vault capsule (+X forward)
    beam("spine", (-.34, 0, 0), (.42, 0, 0), .010, carbon)
    create_cyl("cryo_bus", .050, .044, .16, 16, (.28, 0, 0), gold_foil, X_AXIS)
    create_cyl("cryo_collar", .056, .056, .016, 16, (.22, 0, 0), carbon, X_AXIS)
    create_cyl("cryo_collar2", .052, .052, .016, 16, (.34, 0, 0), carbon, X_AXIS)
    create_cyl("probe_dome", .042, .012, .062, 16, (.39, 0, 0), carbon, X_AXIS)
    ring((.22, 0, 0), .058, .006, beacon, X_AXIS)
    ring((-.20, 0, 0), .044, .009, gold_foil, X_AXIS)

    # Continuous 16-gore billowing paraboloid gossamer radiation sail mesh
    sail_x = -.20
    sail_r = .45
    gores = 16
    rad_rings = 8
    bm = bmesh.new()
    hub_v = bm.verts.new((sail_x + .032, 0.0, 0.0))
    grid: list[list[bmesh.types.BMVert]] = []
    for ri in range(1, rad_rings + 1):
        u = ri / rad_rings
        r = u * sail_r
        ring_vs = []
        for gi in range(gores):
            a = gi * (math.tau / gores)
            # Paraboloid dish + subtle radial billow between carbon ribs
            x_dish = sail_x + .032 - (u * u) * .085
            ring_vs.append(bm.verts.new((x_dish, r * math.cos(a), r * math.sin(a))))
            # Mid-gore billowing seam vertex
            am = a + (math.pi / gores)
            billow = .012 * math.sin(u * math.pi)
            ring_vs.append(bm.verts.new((x_dish - billow, r * .985 * math.cos(am), r * .985 * math.sin(am))))
        grid.append(ring_vs)
    cols = gores * 2
    for c in range(cols):
        cn = (c + 1) % cols
        bm.faces.new((hub_v, grid[0][c], grid[0][cn]))
    for ri in range(len(grid) - 1):
        for c in range(cols):
            cn = (c + 1) % cols
            bm.faces.new((grid[ri][c], grid[ri + 1][c], grid[ri + 1][cn], grid[ri][cn]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    sail_mesh = bpy.data.meshes.new("gossamer_sail_mesh")
    bm.to_mesh(sail_mesh)
    bm.free()
    for p in sail_mesh.polygons:
        p.use_smooth = True
    sail_obj = bpy.data.objects.new("gossamer_sail", sail_mesh)
    sail_obj.data.materials.append(sail_mat)
    # Give gossamer sail physical thickness via Solidify modifier so both faces shade cleanly
    sol = sail_obj.modifiers.new(name="SailThickness", type="SOLIDIFY")
    sol.thickness = 0.003
    ensure_collection_obj(sail_obj)
    bpy.ops.object.select_all(action="DESELECT")
    sail_obj.select_set(True)
    bpy.context.view_layer.objects.active = sail_obj
    bpy.ops.object.modifier_apply(modifier=sol.name)

    # 16 carbon-fiber deployable radial ribs, tension perimeter rim & shroud suspension cables
    for k in range(gores):
        a0 = k * (math.tau / gores)
        a1 = (k + 1) * (math.tau / gores)
        p_rim0 = radial(sail_x - .053, sail_r, a0)
        p_rim1 = radial(sail_x - .053, sail_r, a1)
        beam("rib", (sail_x + .032, 0, 0), p_rim0, .0038, carbon)
        beam("rim_chord", p_rim0, p_rim1, .0032, gold_foil)
        if k % 2 == 0:
            beam("shroud_wire", (.22, 0, 0), p_rim0, .0022, carbon)
    bake_cad("staircase_sail_probe")


def build_gw_relay_antenna() -> None:
    """Act 04 Swordholder Orbital Gravitational-Wave Antenna Array (4-prim trussed resonator, zero floating nodes)."""
    reset_scene()
    # Consolidated to 4 PBR classes (score 100/100 draw budget)
    alloy = finish("gw_alloy", (.58, .66, .74), 384, .82, .26)
    dark = finish("gw_cryo", (.07, .10, .14), 256, .66, .38)
    gold = finish("gw_kapton", (.88, .62, .16), 384, .88, .22)
    cyan = finish("gw_laser", (.28, .82, 1.0), glow=2.1)

    # Central superconducting cryo spindle + flanged quadrupole containment drum
    create_cyl("gw_spindle", .054, .054, .88, 20, (0, 0, 0), dark, Y_AXIS)
    create_cyl("gw_core_hub", .118, .118, .25, 16, (0, 0, 0), gold, Y_AXIS)
    for y_pos, r_maj in ((-.28, .26), (0.0, .35), (.28, .26)):
        ring((0, y_pos, 0), r_maj, .017, alloy, Y_AXIS)
        ring((0, y_pos, 0), r_maj - .030, .0075, gold, Y_AXIS)
    # 8-fold cross-braced space-frame truss pylons + outer resonator cage
    for k in range(8):
        a = k * (math.tau / 8.0) + math.pi / 8.0
        ca, sa = math.cos(a), math.sin(a)
        for y_pos, r_maj in ((-.28, .26), (0.0, .35), (.28, .26)):
            beam("gw_strut", (0, y_pos, 0), (r_maj * ca, y_pos, r_maj * sa), .007, alloy)
        if k % 2 == 0:
            beam("gw_longeron", (.26 * ca, -.36, .26 * sa), (.26 * ca, .36, .26 * sa), .009, dark)
            # Diagonal truss cross-braces between upper and equatorial rings
            a_next = a + math.tau / 4.0
            beam("gw_diag_up", (.26 * ca, .28, .26 * sa), (.35 * math.cos(a_next), 0.0, .35 * math.sin(a_next)), .0055, alloy)
            beam("gw_diag_dn", (.26 * ca, -.28, .26 * sa), (.35 * math.cos(a_next), 0.0, .35 * math.sin(a_next)), .0055, alloy)
    # Twin opposing ribbed Kapton thermal shields & axial laser/GW emitter lenses
    for side in (-1, 1):
        create_cyl("gw_shield", .155, .092, .085, 16, (0, side * .45, 0), gold, Y_AXIS)
        ring((0, side * .42, 0), .135, .009, alloy, Y_AXIS)
        create_cyl("gw_emitter", .068, .036, .065, 16, (0, side * .515, 0), cyan, Y_AXIS)
    # Outer equatorial telemetry ring solidly strut-mounted to core (zero detached cubes!)
    ring((0, 0, 0), .45, .009, dark, Y_AXIS)
    for k in range(4):
        a = k * (math.pi / 2.0)
        ca, sa = math.cos(a), math.sin(a)
        beam("gw_ring_arm", (.35 * ca, 0, .35 * sa), (.45 * ca, 0, .45 * sa), .008, alloy)
        create_box("gw_pod", (.044, .038, .044), (.45 * ca, 0, .45 * sa), gold, bevel_width=.006)
        create_cyl("gw_pod_lens", .016, .016, .048, 10, (.45 * ca, 0, .45 * sa), cyan, Y_AXIS)
    bake_cad("gw_relay_antenna")


def build_pluto_vault_memorial() -> None:
    """Act 01 Pluto Earth Civilization Museum / Memorial Vault (monumental stepped basalt & titanium archive)."""
    reset_scene()
    obsidian = finish("pv_obsidian", (.08, .10, .14), 384, .68, .32)
    titanium = finish("pv_titanium", (.54, .60, .66), 384, .78, .30)
    gold = finish("pv_gold_rib", (.88, .66, .20), 256, .88, .22)
    beacon = finish("pv_beacon", (.34, .82, 1.0), glow=1.9)

    # 3-tier monumental stepped ziggurat foundation plinth + ceremonial entry stairs
    create_box("pv_base_lo", (.80, .80, .08), (0, 0, .04), obsidian, bevel_width=.012)
    create_box("pv_base_mid", (.66, .66, .09), (0, 0, .115), titanium, bevel_width=.012)
    create_box("pv_base_hi", (.54, .54, .08), (0, 0, .19), obsidian, bevel_width=.012)
    for st in range(4):
        create_box(f"pv_step_{st}", (.22, .055, .036), (0, -.37 + st * .045, .02 + st * .038), titanium, bevel_width=.004)
    # Main archive sarcophagus hall with 16 fluted gold-trimmed colonnade pilasters
    create_box("pv_vault", (.44, .44, .24), (0, 0, .34), obsidian, bevel_width=.014)
    create_box("pv_cornice", (.48, .48, .036), (0, 0, .465), titanium, bevel_width=.008)
    for side_x, side_y in ((.228, 0), (-.228, 0), (0, .228), (0, -.228)):
        for off in (-.15, -.05, .05, .15):
            if side_x != 0:
                create_box("pv_rib", (.024, .026, .23), (side_x, off, .34), gold, bevel_width=.004)
            else:
                create_box("pv_rib", (.026, .024, .23), (off, side_y, .34), gold, bevel_width=.004)
    # Recessed illuminated vault entrance portal
    create_box("pv_portal_frame", (.14, .035, .17), (0, -.222, .31), titanium, bevel_width=.006)
    create_box("pv_portal_glow", (.08, .022, .13), (0, -.228, .30), beacon, bevel_width=.003)
    # Monumental tapered obelisk spire with carved inscription collars & beacon pyramidion
    create_cyl("pv_spire", .128, .042, .48, 4, (0, 0, .70), obsidian, rot=(0, 0, math.pi / 4))
    for cz, cr in ((.50, .128), (.64, .100), (.78, .072)):
        create_cyl("pv_collar", cr * 1.05, cr * 0.96, .026, 4, (0, 0, cz), gold, rot=(0, 0, math.pi / 4))
    create_cyl("pv_beacon_cap", .038, .010, .062, 4, (0, 0, .96), beacon, rot=(0, 0, math.pi / 4))
    # 4 corner memorial beacon pylons anchored into the terrace
    for sx in (-1, 1):
        for sy in (-1, 1):
            create_box("pv_pylon", (.060, .060, .34), (sx * .29, sy * .29, .26), titanium, bevel_width=.008)
            create_box("pv_pylon_tip", (.044, .044, .048), (sx * .29, sy * .29, .45), beacon, bevel_width=.005)
    bake_cad("pluto_vault_memorial")


def main() -> None:
    only = {a.strip() for a in sys.argv[sys.argv.index("--") + 1 :] if a.strip()} if "--" in sys.argv else None
    # Canonical ownership: scripts/build-warships-blender.py builds the 5 warships;
    # this script builds the non-warship heroes + remastered Cassini.
    tasks = {
        "trisolaris_citadel": build_trisolaris_citadel,
        "staircase_sail_probe": build_staircase_sail_probe,
        "droplet_strongforce": build_droplet_strongforce,
        "bunker_oneill": build_bunker_oneill,
        "space_elevator_terminal": build_space_elevator_terminal,
        "tiangong_css": build_tiangong_css,
        "gw_relay_antenna": build_gw_relay_antenna,
        "pluto_vault_memorial": build_pluto_vault_memorial,
        "cassini": remaster_cassini,
    }
    for name, fn in tasks.items():
        if only and name not in only:
            continue
        # Cassini's source is also its output: never re-encode a remastered GLB.
        if not only and name == "cassini" and os.path.exists(os.path.join(MODELS_DIR, name + ".glb")):
            continue
        print(f"\n=== Building {name} ===")
        fn()


if __name__ == "__main__":
    main()
