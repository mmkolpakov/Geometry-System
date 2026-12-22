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
                if o.type == "MESH":
                    bpy.ops.object.select_all(action="DESELECT")
                    o.select_set(True)
                    bpy.context.view_layer.objects.active = o
                    # Apply scale & rotation everywhere; keep pivot for rotating centrifuge nodes
                    is_rotor = bool(re.search(r"_(centrifuge|rotor_ports)$", o.name))
                    bpy.ops.object.transform_apply(location=not is_rotor, rotation=True, scale=True)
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
    max_kb = 420.0 if os.path.basename(out_path) == "trisolaris_citadel.glb" else 350.0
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

    # Join meshes per (rotor_group, material) so draw calls stay low & rotating hubs keep their own node
    by_mat: dict[tuple[str, str], list[bpy.types.Object]] = {}
    for o in objs:
        if o.type != "MESH" or not o.data.polygons:
            continue
        mat = o.data.materials[0] if o.data.materials else None
        key = mat.name if mat else "__default"
        rgrp = str(o.get("rotor_group", ""))
        by_mat.setdefault((rgrp, key), []).append(o)

    merged_objs: list[bpy.types.Object] = []
    for (rgrp, key), group in by_mat.items():
        bpy.ops.object.select_all(action="DESELECT")
        for g in group:
            g.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        if len(group) > 1:
            bpy.ops.object.join()
            joined = bpy.context.view_layer.objects.active
            joined.name = f"{asset_id}_{rgrp}" if rgrp else f"{asset_id}_{key}"
        else:
            joined = group[0]
            if rgrp:
                joined.name = f"{asset_id}_{rgrp}"
        cad = "bake_size" in joined.data.materials[0]
        arch = asset_id == "trisolaris_citadel"
        is_rotor = bool(rgrp)
        # Keep the rotation axis at the assembly origin (or rotor pivot)
        bpy.ops.object.transform_apply(location=(cad and not arch and not is_rotor), rotation=True, scale=True)
        if is_rotor:
            # Place rotor origin cleanly on the central spin axis (Y=0, Z=0) at its mean X
            deps = bpy.context.evaluated_depsgraph_get()
            bb = [joined.matrix_world @ Vector(c) for c in joined.evaluated_get(deps).bound_box]
            cx = 0.5 * (min(v.x for v in bb) + max(v.x for v in bb))
            pivot = Vector((cx, 0.0, 0.0))
            for v in joined.data.vertices:
                v.co = (joined.matrix_world @ v.co) - pivot
            joined.matrix_world = Matrix.Translation(pivot)
            joined.data.update()
        smooth_and_uv(joined, margin=0.004 if (cad and not arch) else 0.012 if arch else 0.025)
        if arch:
            # Split architectural edges BEFORE Cycles tangent-normal bake so baked normals match final vertex basis (zero black edge outlines!)
            ensure_sharp_edges(joined, angle_deg=35.0)
            joined.data.set_sharp_from_angle(angle=math.radians(35))
        elif cad:
            joined.data.set_sharp_from_angle(angle=math.radians(32))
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
    mat.use_backface_culling = True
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


def load_cc0_pbr_maps(tile_name: str) -> dict[str, str]:
    """Return the available CC0 PBR map paths for a cached material tile."""
    tile_dir = os.path.join(REPO_ROOT, ".cache", "cc0-pbr", tile_name)
    if not os.path.isdir(tile_dir):
        return {}

    maps: dict[str, str] = {}
    for channel in ("diffuse", "normal", "rough"):
        for ext in ("jpg", "png"):
            path = os.path.join(tile_dir, f"{channel}.{ext}")
            if os.path.isfile(path):
                maps[channel] = path
                break
    return maps


def wire_cc0_box_pbr(
    mat: bpy.types.Material,
    tile_name: str,
    scale: float = 0.34,
    mix_fac: float = 0.68,
    normal_strength: float = 0.62,
    rough_range: tuple[float, float] = (0.72, 0.96),
) -> bpy.types.Material:
    """Layer an optional photographic CC0 tile over a procedural PBR material."""
    maps = load_cc0_pbr_maps(tile_name)
    if not maps:
        return mat

    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = next((node for node in nodes if node.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        return mat

    coord = nodes.new("ShaderNodeTexCoord")
    coord.label = f"{tile_name} Object Coordinates"
    mapping = nodes.new("ShaderNodeMapping")
    mapping.label = f"{tile_name} Box Scale"
    mapping.inputs["Scale"].default_value = (scale, scale, scale)
    links.new(coord.outputs["Object"], mapping.inputs["Vector"])

    def load_box_texture(channel: str, colorspace: str) -> bpy.types.Node | None:
        path = maps.get(channel)
        if not path:
            return None
        image = bpy.data.images.load(path, check_existing=True)
        image.colorspace_settings.name = colorspace
        texture = nodes.new("ShaderNodeTexImage")
        texture.label = f"{tile_name} {channel} Box"
        texture.projection = "BOX"
        texture.projection_blend = 0.25
        texture.image = image
        links.new(mapping.outputs["Vector"], texture.inputs["Vector"])
        return texture

    diffuse_tex = load_box_texture("diffuse", "sRGB")
    if diffuse_tex is not None:
        diffuse_mix = nodes.new("ShaderNodeMixRGB")
        diffuse_mix.label = f"{tile_name} Diffuse Blend"
        diffuse_mix.blend_type = "MIX"
        diffuse_mix.inputs["Fac"].default_value = mix_fac
        color_input = bsdf.inputs["Base Color"]
        if color_input.is_linked:
            links.new(color_input.links[0].from_socket, diffuse_mix.inputs[1])
        else:
            diffuse_mix.inputs[1].default_value = color_input.default_value
        links.new(diffuse_tex.outputs["Color"], diffuse_mix.inputs[2])
        links.new(diffuse_mix.outputs["Color"], color_input)

    normal_tex = load_box_texture("normal", "Non-Color")
    if normal_tex is not None:
        normal_map = nodes.new("ShaderNodeNormalMap")
        normal_map.label = f"{tile_name} Normal Detail"
        normal_map.inputs["Strength"].default_value = normal_strength
        links.new(normal_tex.outputs["Color"], normal_map.inputs["Color"])
        bump = next((node for node in nodes if node.type == "BUMP"), None)
        if bump is not None:
            links.new(normal_map.outputs["Normal"], bump.inputs["Normal"])
        else:
            links.new(normal_map.outputs["Normal"], bsdf.inputs["Normal"])

    rough_tex = load_box_texture("rough", "Non-Color")
    if rough_tex is not None:
        rough_ramp = nodes.new("ShaderNodeValToRGB")
        rough_ramp.label = f"{tile_name} Roughness Range"
        rough_ramp.color_ramp.elements[0].position = 0.0
        rough_ramp.color_ramp.elements[0].color = (rough_range[0],) * 3 + (1.0,)
        rough_ramp.color_ramp.elements[1].position = 1.0
        rough_ramp.color_ramp.elements[1].color = (rough_range[1],) * 3 + (1.0,)
        links.new(rough_tex.outputs["Color"], rough_ramp.inputs["Fac"])

        rough_mix = nodes.new("ShaderNodeMixRGB")
        rough_mix.label = f"{tile_name} Roughness Blend"
        rough_mix.blend_type = "MIX"
        rough_mix.inputs["Fac"].default_value = mix_fac
        rough_input = bsdf.inputs["Roughness"]
        if rough_input.is_linked:
            links.new(rough_input.links[0].from_socket, rough_mix.inputs[1])
        else:
            rough_value = float(rough_input.default_value)
            rough_mix.inputs[1].default_value = (rough_value,) * 3 + (1.0,)
        links.new(rough_ramp.outputs["Color"], rough_mix.inputs[2])
        links.new(rough_mix.outputs["Color"], rough_input)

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
        (0.58, 0.44, 0.27),
        0.92,
        0.02,
        noise_scale=18.0,
        bump_strength=0.34,
        noise_color_shift=0.22,
    )
    sand_mat["bake_size"] = 1024
    wire_cc0_box_pbr(
        sand_mat,
        "sandstone_blocks",
        scale=0.34,
        mix_fac=0.68,
        normal_strength=0.62,
        rough_range=(0.72, 0.96),
    )
    stone_mat = make_pbr_mat(
        "citadel_monolith",
        (0.48, 0.36, 0.22),
        0.91,
        0.02,
        noise_scale=14.5,
        bump_strength=0.38,
        noise_color_shift=0.24,
    )
    stone_mat["bake_size"] = 1024
    wire_cc0_box_pbr(
        stone_mat,
        "sandstone_weathered",
        scale=0.34,
        mix_fac=0.68,
        normal_strength=0.62,
        rough_range=(0.72, 0.96),
    )
    bronze_mat = make_pbr_mat(
        "citadel_iron",
        (0.15, 0.12, 0.09),
        0.44,
        0.76,
        noise_scale=26.0,
        bump_strength=0.10,
    )
    bronze_mat["bake_size"] = 512
    wire_cc0_box_pbr(
        bronze_mat,
        "rusty_iron",
        scale=0.34,
        mix_fac=0.68,
        normal_strength=0.62,
        rough_range=(0.72, 0.96),
    )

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

    # Straight ceremonial colonnade: 5 Left + 5 Right = 10 airy rough-hewn weathered sandstone monolith pendulum portals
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

            place_gate(create_box("g_pad", (2.94, 0.96, 0.22), (0, 0, 0), stone_mat, bevel_width=0.02), 0, -0.10, 0)
            for px_sign in (-1, 1):
                px = px_sign * 1.06
                # Single continuous tall slender rough-hewn weathered stone monolith (zero cartoon stacked-cube seams!)
                pier_w = 0.50
                pier_d = 0.58
                pier_h = 4.78
                pier_mesh = bpy.data.meshes.new(f"g_pier_{side}_{idx}_{px_sign}_mesh")
                bm = bmesh.new()
                bmesh.ops.create_cube(bm, size=1.0)
                for v in bm.verts:
                    v.co.x *= pier_w
                    v.co.y *= pier_d
                    v.co.z *= pier_h
                bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=3, use_grid_fill=True)
                seed_p = idx * 3.1 + side * 1.7 + px_sign * 0.9
                for v in bm.verts:
                    x, y, z = v.co.x, v.co.y, v.co.z
                    # Gentle upward taper + organic rough-hewn chiseling along edges & faces
                    z_norm = (z / pier_h) + 0.5
                    taper = 1.04 - 0.08 * z_norm
                    nx = x / (pier_w * 0.5 + 1e-5)
                    ny = y / (pier_d * 0.5 + 1e-5)
                    edge_mask = min(1.0, abs(nx) * abs(ny))
                    chisel = (
                        0.028 * math.sin(z * 2.9 + x * 5.2 + seed_p)
                        + 0.020 * math.cos(z * 6.3 - y * 4.7 + seed_p * 1.3)
                        + 0.014 * math.sin(x * 11.4 + y * 9.8 + z * 4.1)
                    )
                    # Subtle carved ashlar strata indents (organic stone weathering, never black ink lines)
                    strata = -0.012 * math.exp(-((math.sin((z + 0.15) * 2.55)) ** 2) * 32.0)
                    v.co.x = x * taper + (chisel * (0.65 + 0.55 * edge_mask) + strata) * nx
                    v.co.y = y * taper + (chisel * (0.60 + 0.50 * edge_mask) + strata) * ny
                    if z_norm > 0.96:
                        v.co.z += 0.032 * math.sin(x * 8.5 + y * 7.2 + seed_p)
                bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
                bm.to_mesh(pier_mesh)
                bm.free()
                pier_obj = bpy.data.objects.new(f"g_pier_{side}_{idx}_{px_sign}", pier_mesh)
                pier_obj.data.materials.append(sand_mat if (idx + px_sign) % 2 == 0 else stone_mat)
                ensure_collection_obj(pier_obj)
                pier_obj.rotation_euler = (0, 0, 0.018 * px_sign * (1 if idx % 2 == 0 else -1))
                place_gate(pier_obj, px, pier_h * 0.5 - 0.06, 0)

                # Compact horizontal dark-iron axle bearing collars gripping crossbar at y = 4.15 (zero vertical strap!)
                place_gate(create_box("g_mount", (0.12, 0.24, 0.20), (0, 0, 0), bronze_mat, bevel_width=0.008), px - px_sign * 0.26, 4.15, 0)
                place_gate(create_box("g_mount_out", (0.10, 0.22, 0.18), (0, 0, 0), bronze_mat, bevel_width=0.006), px + px_sign * 0.26, 4.15, 0)

                # Staggered small side-mounted iron guy-wire sheaves at different heights (clean industrial silhouette)
                wheel_inner = create_cyl("g_pulley_in", 0.105, 0.105, 0.055, 14, (0, 0, 0), bronze_mat, rot=(0, math.pi / 2, 0))
                place_gate(wheel_inner, px + px_sign * 0.27, 1.82, 0.14)
                wheel_rear = create_cyl("g_pulley_rear", 0.105, 0.105, 0.055, 14, (0, 0, 0), bronze_mat, rot=(0, math.pi / 2, 0))
                place_gate(wheel_rear, px + px_sign * 0.27, 1.18, -0.14)

                for tz_sign in (-1, 1):
                    anchor_h = 1.82 if tz_sign > 0 else 1.18
                    strut_a = Vector((gx + px + px_sign * 0.24, -(gz_three + tz_sign * 0.14), gy_three + anchor_h))
                    strut_b = Vector((gx + px + px_sign * 0.12, -(gz_three + tz_sign * 0.88), gy_three + 0.05))
                    mid = (strut_a + strut_b) * 0.5
                    vec = strut_b - strut_a
                    strut = create_cyl(
                        "g_strut",
                        0.018,
                        0.022,
                        vec.length,
                        6,
                        tuple(mid),
                        bronze_mat,
                        rot=tuple(vec.to_track_quat("Z", "Y").to_euler("XYZ")),
                    )
                    objs.append(strut)
                    place_gate(create_box("g_rubble", (0.36, 0.30, 0.22), (0, 0, 0), stone_mat, rot=(0.06, 0.04, idx * 0.7 + tz_sign * 0.4), bevel_width=0.02), px + px_sign * 0.14, 0.06, tz_sign * 0.84)

            # Scattered broken sandstone masonry blocks & wind-drifted rubble between colonnade bays
            if idx < 4:
                mid_x = side * (11.4 + 14.8 * ((idx + 0.5) / 4.0))
                ruin_y = terrain_height_at_surface_sky(mid_x, pyr_z_three + gz_three) - base_y_three
                for r_i, (ox, oz, rw, rd, rh) in enumerate(((-0.44, 0.24, 0.50, 0.44, 0.68), (0.38, -0.20, 0.44, 0.38, 0.48), (0.04, 0.46, 0.58, 0.36, 0.30))):
                    rb = create_box(
                        f"g_ruin_{idx}_{r_i}",
                        (rw, rd, rh),
                        (mid_x + ox, -(gz_three + oz), ruin_y + rh * 0.40),
                        stone_mat if r_i % 2 == 0 else sand_mat,
                        rot=(0.06 * (r_i - 1), 0.04, idx * 0.5 + r_i * 0.9),
                        bevel_width=0.022,
                    )
                    objs.append(rb)

            # Heavy dark-iron horizontal crossbar piercing both piers and extending cleanly past outer faces
            place_gate(create_cyl("g_axle", 0.044, 0.044, 2.96, 12, (0, 0, 0), bronze_mat, rot=(0, math.pi / 2, 0)), 0, 4.15, 0)

    bake_ao_and_bevel_normals(objs, "trisolaris_citadel", res=512, bevel_radius=0.008, bake_albedo=True)
    export_clean_glb(
        os.path.join(MODELS_DIR, "trisolaris_citadel.glb"),
        "trisolaris_citadel_root",
        preserve_scale=True,
        webp_quality=64,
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
    obj = bpy.context.active_object
    obj.data.materials.append(mat)
    return obj


def radial(x, radius, angle):
    return (x, radius * math.cos(angle), radius * math.sin(angle))


def wheel(x, radius, width, case, light, count=16, rotor_group: str | None = None):
    # Chord-mounted pressure modules, with a continuous inboard service duct.
    r_obj = ring((x, 0, 0), radius - .014, .009, case, X_AXIS)
    if rotor_group and r_obj:
        r_obj["rotor_group"] = rotor_group
    for i in range(count):
        a = math.tau * i / count
        chord = 1.87 * radius * math.tan(math.pi / count)
        seg = create_box("segment", (width, .031, chord), radial(x, radius, a), case, (a, 0, 0), .004)
        ap = create_box("aperture", (width * .24, .004, chord * .83), radial(x, radius+.016, a), light, (a, 0, 0))
        if rotor_group:
            seg["rotor_group"] = rotor_group
            ap["rotor_group"] = "rotor_ports"
        if i % 4 == 0:
            for offset in (-.48, .48):
                pyl = beam("pylon", radial(x + offset * width, .045, a), radial(x, radius, a), .006, case)
                if rotor_group and pyl:
                    pyl["rotor_group"] = rotor_group


def bake_cad(name, radius=.002, bake_albedo=False, webp_quality=78):
    parts = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    print(f"[CAD] {name}: {len(parts)} components")
    bake_ao_and_bevel_normals(parts, name, res=512, bevel_radius=radius, bake_albedo=bake_albedo)
    export_clean_glb(os.path.join(MODELS_DIR, name + '.glb'), name + '_root', webp_quality=webp_quality)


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
# 4. O'NEILL BUNKER CITY (Act 01 Bunker Era — Recessed Valleys + Whipple Shield)
# ---------------------------------------------------------------------------
def build_bunker_oneill() -> None:
    reset_scene()
    shell = make_pbr_mat('ceramic', (.62, .69, .74), 0.36, 0.56, noise_scale=28.0, bump_strength=0.11, noise_color_shift=0.10)
    shell["bake_size"] = 512
    dark = make_pbr_mat('spaceframe', (.055, .082, .112), 0.42, 0.78, noise_scale=26.0, bump_strength=0.09, noise_color_shift=0.08)
    dark["bake_size"] = 384
    silver = finish('mirror', (.70, .86, .96), 256, .94, .12)
    warm = finish('city_lights', (1.0, .58, .20), glow=2.2)

    # Inner recessed core pressure drum so sunlit habitat valleys sit visibly depressed below armor shell
    create_cyl('pressure_vessel', .122, .122, .86, 36, (0, 0, 0), dark, Y_AXIS)
    # Forward conical Whipple micrometeoroid/photoid-debris shield & aft docking hub
    for side in (-1, 1):
        create_cyl('end_cap', .148, .064, .092, 28, (0, side*.470, 0), shell, (-side*math.pi/2, 0, 0))
        create_cyl('zero_g', .052, .052, .112, 18, (0, side*.550, 0), dark, Y_AXIS)
        for y in (.515, .555, .592):
            ring((0, side*y, 0), .055, .0065, shell, Y_AXIS)
        # Illuminated axial airlock collar
        ring((0, side*.604, 0), .036, .0045, warm, Y_AXIS)
    # Forward multi-layer Whipple bumper cone (+Y bow)
    create_cyl('whipple_cone', .162, .058, .056, 24, (0, .448, 0), shell, (-math.pi/2, 0, 0))
    for k in range(6):
        a = k * (math.tau / 6.0)
        beam('whipple_strut', (.144*math.cos(a), .418, .144*math.sin(a)), (.158*math.cos(a), .448, .158*math.sin(a)), .005, dark)

    # Heavy structural load-bearing titanium stiffening hoops
    for y in (-.422, -.28, -.14, 0, .14, .28, .422):
        ring((0, y, 0), .147, .0075, shell, Y_AXIS)

    for i in range(18):
        a = math.tau*i/18
        u = Vector((math.cos(a), 0, math.sin(a)))
        rot = (0, -a, 0)
        if i % 6:
            # Thick armored regolith/titanium hull band with beveled seam ribs
            create_box('shield', (.016, .84, .044), u*.138, shell, rot, bevel_width=.0025)
            create_box('rib', (.020, .85, .0075), u*.144, dark, rot)
        else:
            # Recessed illuminated metropolitan habitat valley framed by side bulkheads
            for side_off in (-.023, .023):
                tang = Vector((-math.sin(a), 0, math.cos(a)))
                create_box('valley_wall', (.018, .84, .007), u*.132 + tang*side_off, dark, rot)
            for j in range(24):
                # Alternating sunlit city districts & transverse bridge viaducts
                y_dist = -.391 + j*.034
                create_box('district', (.005, .026, .034), u*.125 + Vector((0, y_dist, 0)), warm, rot)
                if j % 4 == 0:
                    create_box('viaduct', (.014, .005, .042), u*.133 + Vector((0, y_dist + .017, 0)), shell, rot)
            # Hinged 45-degree solar reflector mirror wing + cross-braced jackscrews
            hinge = u*.152 + Vector((0, -.395, 0))
            mat = Matrix.Rotation(-a, 3, 'Y') @ Matrix.Rotation(-math.pi/4, 3, 'Z')
            def point(x, y, z):
                return hinge + mat @ Vector((x, y, z))
            for j in range(6):
                create_box('petal', (.009, .063, .149), point(0, .033+j*.066, 0), silver, mat.to_euler(), bevel_width=.0015)
                sign = (-1)**j
                beam('web', point(.009, j*.066, .068*sign), point(.009, (j+1)*.066, -.068*sign), .0042, dark)
            for z in (-.072, .072):
                beam('sill', point(.006, 0, z), point(.006, .396, z), .006, dark)
                beam('jack', point(.005, .245, z), point(-.24, .20, z), .0045, dark)
        if i % 6 == 3:
            # Aft waste-heat radiator fins with support spines
            beam('rad_spine', u*.144 + Vector((0, .06, 0)), u*.245 + Vector((0, .42, 0)), .005, shell)
            for j in range(8):
                create_box('fin', (.108, .036, .0085), u*.194 + Vector((0, .075+j*.046, 0)), dark, rot, bevel_width=.0015)
    bake_cad('bunker_oneill', radius=.002, bake_albedo=True)


# ---------------------------------------------------------------------------
# 5. SPACE ELEVATOR ORBITAL TERMINAL (Act 01 Crisis Era — Hollow Bore + Spinning Centrifuge)
# ---------------------------------------------------------------------------
def build_space_elevator_terminal() -> None:
    reset_scene()
    alloy = make_pbr_mat('alloy', (.64, .71, .77), 0.28, 0.78, noise_scale=28.0, bump_strength=0.10, noise_color_shift=0.09)
    alloy["bake_size"] = 384
    # Deep indigo-graphite PV/carbon composite for gantry bore + solar wings (keeps total GLB <= 4 prims -> 100/100)
    cells = make_pbr_mat('arrays', (.042, .105, .26), 0.28, 0.56, noise_scale=38.0, bump_strength=0.11, noise_color_shift=0.12)
    cells["bake_size"] = 384
    beacon = finish('collector', (.24, .80, 1.0), glow=1.85)

    # Hollow annular CNT tether bore (open central conduit for climber cars, framed by 4 electromagnetic brake rails)
    for x_ring in (-.26, -.19, -.12, -.04, .03, .11, .19, .265):
        ring((x_ring, 0, 0), .054, .0095, cells, X_AXIS)
    for i in range(4):
        a = math.pi * i / 2
        beam('guide', radial(-.275, .048, a), radial(.275, .048, a), .0085, cells)
        beam('clamp_jaw', radial(-.245, .034, a + math.pi/4), radial(.245, .034, a + math.pi/4), .0055, alloy)
        for j in range(6):
            x0 = -.24 + j * .08
            beam('bore_diag', radial(x0, .052, a), radial(x0 + .08, .052, a + math.pi/2), .004, alloy)
        beam('collector_arm', radial(-.185, .052, a), radial(-.185, .145, a), .007, alloy)
        beam('mast', radial(.175, .052, a), radial(.270, .052, a + math.pi/2), .006, alloy)

    # Annular operations decks surrounding (not plugging!) the tether bore
    for x in (-.095, -.033, .028):
        ring((x, 0, 0), .118, .024, alloy, X_AXIS)
        ring((x + .022, 0, 0), .122, .006, beacon, X_AXIS)

    # Rotating habitat centrifuge kept as distinct 4th prim (`*_centrifuge`) for live X-axis spin in SolarEraStructures
    alloy_rotor = make_pbr_mat('alloy_rotor', (.68, .75, .82), 0.24, 0.82, noise_scale=30.0, bump_strength=0.10, noise_color_shift=0.08)
    alloy_rotor["bake_size"] = 256
    r_inner = ring((.112, 0, 0), .214, .0095, alloy_rotor, X_AXIS)
    r_inner["rotor_group"] = "centrifuge"
    for i in range(16):
        a = math.tau * i / 16
        chord = 1.87 * .228 * math.tan(math.pi / 16)
        seg = create_box("cent_seg", (.056, .032, chord), radial(.112, .228, a), alloy_rotor, (a, 0, 0), .004)
        seg["rotor_group"] = "centrifuge"
        if i % 4 == 0:
            for offset in (-.48, .48):
                pyl = beam("cent_pylon", radial(.112 + offset * .056, .056, a), radial(.112, .228, a), .0065, alloy_rotor)
                pyl["rotor_group"] = "centrifuge"
    ring((.112, 0, 0), .246, .0055, beacon, X_AXIS)

    # Laser power-beaming collector rings at nadir (-X) end
    for r in (.105, .124, .144):
        ring((-.185, 0, 0), r, .0065, beacon if r == .124 else alloy, X_AXIS)

    # Twin GaAs photovoltaic wings + docked orbital transfer shuttles
    for side in (-1, 1):
        beam('wing', (-.035, side*.11, 0), (-.035, side*.555, 0), .012, cells)
        for j in range(6):
            for z in (-.066, .066):
                create_box('cell', (.009, .054, .120), (-.035, side*(.224+j*.059), z), cells, bevel_width=.0015)
        z = side * .172
        create_cyl('transfer', .036, .031, .122, 14, (-.036, 0, z), alloy, X_AXIS)
        create_cyl('cabin', .031, .010, .045, 14, (.046, 0, z), cells, X_AXIS)
        create_box('delta', (.056, .126, .012), (-.064, 0, z), alloy, bevel_width=.004)
        beam('airlock', (-.045, 0, side*.112), (-.045, 0, z), .018, cells)
    bake_cad('space_elevator_terminal', radius=.002, bake_albedo=True, webp_quality=72)


def build_tiangong_css() -> None:
    """Act 01 Real-2026 Tiangong CSS (T-config + Chinarm robotic arm + cupola + S-band HGA + GaAs blankets)."""
    reset_scene()
    white = make_pbr_mat('thermal_blanket', (.88, .89, .85), 0.44, 0.18, noise_scale=30.0, bump_strength=0.09, noise_color_shift=0.06)
    white["bake_size"] = 512
    trim = make_pbr_mat('hatches', (.085, .125, .175), 0.36, 0.74, noise_scale=28.0, bump_strength=0.08, noise_color_shift=0.06)
    trim["bake_size"] = 256
    gold = finish('busbars', (.89, .50, .085), 256, .84, .24)
    blue = make_pbr_mat('photovoltaic', (.024, .096, .31), 0.22, 0.50, noise_scale=44.0, bump_strength=0.10, noise_color_shift=0.12)
    blue["bake_size"] = 384

    ball('docking_node', (0, 0, 0), .054, white)
    # Wentian & Mengtian lab modules along +/-X
    for side, name in [(-1, 'Wentian'), (1, 'Mengtian')]:
        create_cyl(name, .042, .042, .254, 22, (side*.178, 0, 0), white, X_AXIS)
        for x in (.048, .092, .165, .225, .298):
            ring((x*side, 0, 0), .042, .0038, trim, X_AXIS)
        create_cyl('trunk', .034, .034, .064, 14, (.334*side, 0, 0), gold, X_AXIS)
        create_box('equipment', (.126, .036, .016), (.16*side, 0, .044), white, bevel_width=.002)
        # Dual flexible GaAs wing blankets per lab module
        for direction in (-1, 1):
            beam('mast', (.340*side, 0, 0), (.340*side, direction*.532, 0), .0042, gold)
            for dx in (-.035, .035):
                x = .340*side + dx
                create_box('frame', (.066, .475, .0022), (x, direction*.292, 0), gold)
                for j in range(12):
                    create_box('blanket', (.061, .036, .0032), (x, direction*(.076+j*.0394), 0), blue)

    # Tianhe core + Shenzhou crew ship (+Y) + Tianzhou cargo ship (-Y)
    for y, r1, r2, length, mat in [(-.10, .033, .033, .122, white), (-.182, .046, .033, .042, white),
                                  (-.252, .046, .046, .102, white), (-.316, .035, .035, .036, trim),
                                  (-.388, .035, .035, .112, white), (-.465, .025, .035, .052, gold),
                                  (.079, .023, .023, .062, white), (.130, .022, .032, .044, trim),
                                  (.185, .030, .030, .070, white)]:
        create_cyl('Tianzhou' if y < -.33 else 'Shenzhou' if y > 0 else 'Tianhe', r1, r2, length, 22, (0, y, 0), mat, Y_AXIS)
    for y in (-.292, -.208, -.150, -.052, .056, .209):
        ring((0, y, 0), .046 if y < -.2 else .032, .0032, trim, Y_AXIS)

    # Canonical Chinarm 10m robotic arm articulated across Tianhe -> Wentian dorsal hull
    beam('chinarm_seg1', (0, -.12, .046), (-.065, -.04, .092), .0065, white)
    ball('chinarm_elbow', (-.065, -.04, .092), .011, gold)
    beam('chinarm_seg2', (-.065, -.04, .092), (-.155, .012, .068), .0060, white)
    ball('chinarm_wrist', (-.155, .012, .068), .0095, trim)

    # Nadir/dorsal observation cupola dome + dorsal S-band parabolic relay dish
    create_cyl('cupola_base', .022, .016, .022, 12, (-.115, 0, -.048), trim)
    ball('cupola_dome', (-.115, 0, -.058), .015, blue)
    beam('hga_mast', (0, -.23, .046), (0, -.23, .095), .004, trim)
    create_cyl('hga_dish', .032, .006, .012, 16, (0, -.23, .102), white, rot=(0.35, 0, 0))

    # Shenzhou & Tianzhou compact wing arrays
    for y in (-.452, .186):
        for side in (-1, 1):
            beam('yoke', (0, y, 0), (side*.152, y, 0), .0035, gold)
            for j in range(3):
                create_box('vehicle_array', (.034, .049, .004), (side*(.064+.036*j), y, 0), blue)
    bake_cad('tiangong_css', .0012, bake_albedo=True)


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


def build_staircase_sail_probe() -> None:
    """Yun Tianming Staircase Project Probe — Continuous 16-Gore Catenary Gossamer Sail + Cryo Brain Vault."""
    reset_scene()
    sail_mat = finish("st_sail", (.90, .87, .80), 384, .95, .12)
    gold_foil = finish("st_kapton", (.88, .64, .18), 384, .88, .22)
    carbon = finish("st_spar", (.11, .13, .17), 256, .70, .34)
    beacon = finish("st_beacon", (.34, .82, 1.0), glow=2.0)

    # Articulated carbon spine + beveled Kapton cryostasis brain-vault capsule + nuclear-pulse pusher ring & dampers (+X forward)
    beam("spine", (-.34, 0, 0), (.42, 0, 0), .010, carbon)
    create_cyl("cryo_bus", .050, .044, .16, 16, (.28, 0, 0), gold_foil, X_AXIS)
    create_cyl("cryo_collar", .056, .056, .016, 16, (.22, 0, 0), carbon, X_AXIS)
    create_cyl("cryo_collar2", .052, .052, .016, 16, (.34, 0, 0), carbon, X_AXIS)
    create_cyl("probe_dome", .042, .012, .062, 16, (.39, 0, 0), carbon, X_AXIS)
    # Optical star-tracker baffle & laser-comm head on cryo-vault flank
    create_cyl("star_tracker", .011, .015, .036, 12, (.31, .046, .022), carbon, (0.35, 0.25, 0))
    # Annular nuclear-pulse pusher shield + 4 hydraulic shock dampers behind sail hub
    create_cyl("pusher_ring", .072, .058, .018, 20, (-.32, 0, 0), carbon, X_AXIS)
    for k in range(4):
        a = k * (math.pi / 2.0) + math.pi / 4.0
        beam("damper", (-.31, math.cos(a) * .048, math.sin(a) * .048), (-.20, math.cos(a) * .038, math.sin(a) * .038), .0055, gold_foil)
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

    # Central superconducting cryo string-resonator tube + flanged quadrupole containment drum + 4 liquid-helium dewars
    create_cyl("gw_spindle", .072, .072, .90, 24, (0, 0, 0), dark, Y_AXIS)
    create_cyl("gw_core_hub", .132, .132, .28, 20, (0, 0, 0), gold, Y_AXIS)
    for k in range(4):
        a = k * (math.pi / 2.0) + math.pi / 4.0
        create_cyl(f"gw_dewar_{k}", .032, .032, .22, 12, (math.cos(a) * .168, 0, math.sin(a) * .168), gold, Y_AXIS)
        beam("gw_dewar_tie", (math.cos(a) * .072, 0, math.sin(a) * .072), (math.cos(a) * .168, 0, math.sin(a) * .168), .008, alloy)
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
    """Act 01/08 Pluto Earth Civilization Museum / Tomb of Humanity (austere dark-basalt & engraved granite archive)."""
    reset_scene()
    obsidian = finish("pv_obsidian", (.09, .10, .13), 384, .62, .38)
    titanium = finish("pv_granite", (.46, .49, .54), 384, .48, .52)
    gold = finish("pv_gold_rib", (.84, .64, .24), 256, .86, .26)
    warm_hall = finish("pv_warm_hall", (.96, .74, .34), glow=1.35)

    # Circular sunken amphitheater foundation plinth + ceremonial entry stairs (Death's End nitrogen-plain archive)
    create_cyl("pv_base_lo", .48, .50, .07, 24, (0, 0, .035), obsidian)
    create_cyl("pv_base_mid", .39, .41, .07, 24, (0, 0, .105), titanium)
    create_box("pv_base_hi", (.52, .52, .07), (0, 0, .175), obsidian, bevel_width=.012)
    for st in range(4):
        create_box(f"pv_step_{st}", (.22, .055, .034), (0, -.37 + st * .045, .02 + st * .036), titanium, bevel_width=.004)
    # Cyclopean low-profile archive hall with warm recessed amber museum slits (replaces neon-cyan RTS obelisk!)
    create_box("pv_vault", (.44, .44, .22), (0, 0, .32), obsidian, bevel_width=.014)
    create_box("pv_cornice", (.49, .49, .038), (0, 0, .445), titanium, bevel_width=.008)
    for side_x, side_y in ((.226, 0), (-.226, 0), (0, .226), (0, -.226)):
        for off in (-.14, -.045, .045, .14):
            if side_x != 0:
                create_box("pv_rib", (.022, .024, .21), (side_x, off, .32), gold, bevel_width=.004)
            else:
                create_box("pv_rib", (.024, .022, .21), (off, side_y, .32), gold, bevel_width=.004)
    # Recessed warm-lit Museum of Earth entrance portal
    create_box("pv_portal_frame", (.15, .036, .16), (0, -.222, .295), titanium, bevel_width=.006)
    create_box("pv_portal_glow", (.085, .020, .125), (0, -.228, .288), warm_hall, bevel_width=.003)
    # Stepped granite & bronze archival cenotaph dome (austere silhouette instead of glowing sci-fi needle)
    create_box("pv_cenotaph_lo", (.30, .30, .10), (0, 0, .51), obsidian, bevel_width=.012)
    create_box("pv_cenotaph_hi", (.19, .19, .08), (0, 0, .60), titanium, bevel_width=.010)
    create_cyl("pv_cap_ring", .095, .082, .022, 16, (0, 0, .65), gold)
    # 4 perimeter engraved granite memorial steles ("Give years to civilization, not civilization to years")
    for sx in (-1, 1):
        for sy in (-1, 1):
            create_box("pv_stele", (.072, .032, .24), (sx * .31, sy * .31, .21), titanium, rot=(0, 0, math.atan2(sy, sx) + math.pi / 4), bevel_width=.006)
            create_box("pv_stele_inlay", (.044, .036, .14), (sx * .31, sy * .31, .22), gold, rot=(0, 0, math.atan2(sy, sx) + math.pi / 4), bevel_width=.002)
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
