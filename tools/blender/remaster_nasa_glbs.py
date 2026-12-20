#!/usr/bin/env python3
"""
Ephemeris v32.0.0 — Automated Blender 4.5 PBR Remaster Pipeline for 5 Raw NASA 3D Resources GLBs.

Reads untouched NASA public-domain originals from /tmp/ephemeris_nasa_raw_backup/ (falling back to
public/models/ only if backup is absent), consolidates 15–36 untextured raw material slots into
<= 6 physically calibrated aerospace PBR classes, applies safe silhouette-preserving decimation
where needed, bakes Cycles CUDA AO + tangent-normal maps (WebP), Draco-compresses (level 7),
sets `remastered = True`, and writes optimized GLBs back to public/models/.

Usage:
  blender --background --factory-startup --python tools/blender/remaster_nasa_glbs.py
  blender --background --factory-startup --python tools/blender/remaster_nasa_glbs.py -- jwst iss
"""

from __future__ import annotations

import math
import os
import re
import shutil
import sys

import bpy  # type: ignore
from mathutils import Vector  # type: ignore

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MODELS_DIR = os.path.join(REPO_ROOT, "public", "models")
BACKUP_DIR = "/tmp/ephemeris_nasa_raw_backup"
STAGING_DIR = os.path.join(REPO_ROOT, "tools", "blender", "staging")

SPECS: dict[str, dict] = {
    "iss": {"target_tris": 30_000, "max_kb": 420.0, "bevel_r": 0.0032},
    "jwst": {"target_tris": 15_000, "max_kb": 420.0, "bevel_r": 0.0030},
    "voyager": {"target_tris": 18_000, "max_kb": 420.0, "bevel_r": 0.0028},
    "juno": {"target_tris": 18_000, "max_kb": 420.0, "bevel_r": 0.0028},
    "parker": {"target_tris": 18_000, "max_kb": 420.0, "bevel_r": 0.0028},
}


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    backend_used = "CPU"
    for backend in ("OPTIX", "CUDA", "NONE"):
        try:
            prefs.compute_device_type = backend
            prefs.get_devices()
            if backend != "NONE" and any(d.type == backend for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == backend
                scene.cycles.device = "GPU"
                backend_used = backend
                break
        except Exception:
            continue
    print(f"[Cycles] {backend_used}")
    scene.cycles.samples = 16
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass


def make_pbr_mat(
    name: str,
    base_rgb: tuple[float, float, float],
    rough: float,
    metal: float,
    noise_scale: float = 24.0,
    bump_strength: float = 0.06,
    bake_size: int = 256,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat["bake_size"] = bake_size
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*base_rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal

    if bump_strength > 0:
        coord = nodes.new("ShaderNodeTexCoord")
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = noise_scale
        noise.inputs["Detail"].default_value = 5.0
        noise.inputs["Roughness"].default_value = 0.6
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = bump_strength
        links.new(coord.outputs["Object"], noise.inputs["Vector"])
        links.new(noise.outputs["Fac"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def material_base_rgb(mat: bpy.types.Material | None) -> tuple[float, float, float] | None:
    if not mat or not mat.use_nodes:
        return None
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not bsdf:
        return None
    val = bsdf.inputs["Base Color"].default_value
    return (float(val[0]), float(val[1]), float(val[2]))


def build_palette(asset_id: str) -> dict[str, bpy.types.Material]:
    hi = 384 if asset_id == "iss" else 512
    mid = 256 if asset_id == "iss" else 384
    pal = {
        "gold_kapton": make_pbr_mat(f"{asset_id}_kapton", (0.86, 0.62, 0.16), 0.24, 0.90, 36.0, 0.14, mid),
        "solar_gaas": make_pbr_mat(
            f"{asset_id}_solar",
            (0.62, 0.36, 0.12) if asset_id == "iss" else (0.04, 0.11, 0.30),
            0.24 if asset_id == "iss" else 0.22,
            0.78 if asset_id == "iss" else 0.56,
            48.0,
            0.10,
            hi,
        ),
        "carbon_tps": make_pbr_mat(f"{asset_id}_carbon", (0.06, 0.07, 0.09), 0.56, 0.28, 34.0, 0.12, mid),
        "thermal_white": make_pbr_mat(f"{asset_id}_white", (0.84, 0.86, 0.88), 0.44, 0.14, 26.0, 0.09, hi),
        "ti_truss": make_pbr_mat(f"{asset_id}_truss", (0.62, 0.67, 0.73), 0.32, 0.84, 30.0, 0.11, mid),
    }
    if asset_id == "jwst":
        pal["gold_mirror"] = make_pbr_mat(f"{asset_id}_mirror", (0.95, 0.73, 0.14), 0.11, 0.98, 44.0, 0.06, 512)
        pal["silver_shield"] = make_pbr_mat(f"{asset_id}_shield", (0.78, 0.80, 0.86), 0.22, 0.86, 36.0, 0.14, 512)
    return pal


def classify_slot(asset_id: str, obj_name: str, mat_name: str, rgb: tuple[float, float, float] | None) -> str:
    tag = (mat_name if mat_name else obj_name).lower()
    if asset_id == "jwst":
        # Consolidate into 4 crisp aerospace PBR classes (score 100/100 draw budget)
        if re.search(r"gold-fl|gold-nofoil|topreflector|sa_edge_gold", tag):
            return "gold_mirror"
        if rgb and rgb[0] > 0.60 and rgb[1] > 0.45 and rgb[2] < 0.32:
            return "gold_mirror"
        if re.search(r"foillayer[1-4]|silver-fl|silver-sm|silver2|white", tag):
            return "silver_shield"
        if re.search(r"purple|bottom-box|foilbasepanel|foillayer5|bronze", tag):
            return "gold_kapton"
        return "carbon_tps"

    if asset_id == "iss":
        # Consolidate into 4 crisp aerospace PBR classes (score 100/100 draw budget)
        if re.search(r"solar|array|pv|wing|saw|blinn3|blinn4", tag):
            return "solar_gaas"
        if re.search(r"soyuz|progress|black|dark|radiator|blinn5|blinn6", tag):
            return "carbon_tps"
        if re.search(r"truss|mast|boom|arm|canadarm|bended|blinn1|blinn2|gold|kapton|foil|mli|blinn7", tag):
            return "ti_truss"
        return "thermal_white"

    if asset_id == "voyager":
        if re.search(r"dishrods|silver", tag):
            return "ti_truss"
        if re.search(r"dish(?!gold)", tag):
            return "thermal_white"
        if re.search(r"gold|bronze|triangle|emblem", tag):
            return "gold_kapton"
        if re.search(r"grey|gray|black|rtg|dark", tag):
            return "carbon_tps"
        if rgb and rgb[0] > 0.6 and rgb[1] > 0.38 and rgb[2] < 0.25:
            return "gold_kapton"
        return "ti_truss"

    if asset_id == "juno":
        if re.search(r"solar|gpmcore|cell|panel", tag):
            return "solar_gaas"
        if re.search(r"gold|bronze|kapton", tag):
            return "gold_kapton"
        if re.search(r"black|dark|bottom", tag):
            return "carbon_tps"
        if rgb and rgb[2] > rgb[0] * 1.35 and rgb[0] < 0.25:
            return "solar_gaas"
        if rgb and rgb[0] > 0.55 and rgb[1] > 0.38 and rgb[2] < 0.30:
            return "gold_kapton"
        return "thermal_white"

    # parker
    if re.search(r"black|matte|krinkle|tps|shield|heat", tag):
        return "carbon_tps"
    if re.search(r"foil_silver|silver|antenna|base metal", tag):
        return "ti_truss"
    if re.search(r"gold|kapton|solar", tag):
        return "gold_kapton"
    if rgb and max(rgb) < 0.15:
        return "carbon_tps"
    return "thermal_white"


def split_and_reassign_by_class(asset_id: str, meshes: list[bpy.types.Object], pal: dict[str, bpy.types.Material]) -> list[bpy.types.Object]:
    """Reassign every polygon's material slot to a calibrated PBR class, separate by material, and join per class."""
    by_class: dict[str, list[bpy.types.Object]] = {}
    for obj in meshes:
        if obj.type != "MESH" or not obj.data.polygons:
            continue
        old_mats = list(obj.data.materials)
        slot_to_class: dict[int, str] = {}
        for idx, m in enumerate(old_mats):
            m_name = m.name if m else ""
            rgb = material_base_rgb(m)
            slot_to_class[idx] = classify_slot(asset_id, obj.name, m_name, rgb)
        if not slot_to_class:
            slot_to_class[0] = classify_slot(asset_id, obj.name, "", None)

        used_classes = sorted(set(slot_to_class.values()))
        # Clear and rebuild material list purely with target classes
        class_to_new_idx = {c: i for i, c in enumerate(used_classes)}
        poly_classes = [slot_to_class.get(p.material_index, used_classes[0]) for p in obj.data.polygons]

        obj.data.materials.clear()
        for c in used_classes:
            obj.data.materials.append(pal[c])
        for p, c in zip(obj.data.polygons, poly_classes):
            p.material_index = class_to_new_idx[c]

        if len(used_classes) > 1:
            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="SELECT")
            bpy.ops.mesh.separate(type="MATERIAL")
            bpy.ops.object.mode_set(mode="OBJECT")
            parts = list(bpy.context.selected_objects)
        else:
            parts = [obj]

        for part in parts:
            if part.type != "MESH" or not part.data.polygons:
                continue
            cls_mat = part.data.materials[0] if part.data.materials else None
            cls_key = next((k for k, v in pal.items() if v == cls_mat), "ti_truss")
            by_class.setdefault(cls_key, []).append(part)

    joined_list: list[bpy.types.Object] = []
    for cls_key, group in by_class.items():
        if not group:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for g in group:
            g.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        if len(group) > 1:
            bpy.ops.object.join()
        joined = bpy.context.view_layer.objects.active
        joined.name = f"{asset_id}_{cls_key}"
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        joined_list.append(joined)
    return joined_list


def decimate_if_needed(objs: list[bpy.types.Object], target_tris: int) -> None:
    total_tris = sum(sum(max(0, len(p.vertices) - 2) for p in o.data.polygons) for o in objs)
    if total_tris <= target_tris:
        print(f"[DECIMATE] skip ({total_tris} <= {target_tris} tris)")
        return
    ratio = max(0.08, min(0.95, target_tris / float(total_tris)))
    print(f"[DECIMATE] {total_tris} -> target {target_tris} tris (ratio={ratio:.3f})")
    for o in objs:
        if len(o.data.polygons) < 80:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        mod = o.modifiers.new(name="RemasterDecimate", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)


def uv_and_bake(objs: list[bpy.types.Object], asset_id: str, bevel_r: float) -> None:
    scene = bpy.context.scene
    scene.render.bake.margin = 4
    scene.render.bake.use_clear = True
    scene.render.bake.target = "IMAGE_TEXTURES"

    for obj in objs:
        if not obj.data.polygons:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        for p in obj.data.polygons:
            p.use_smooth = True
        obj.data.set_sharp_from_angle(angle=math.radians(35.0))
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.008)
        bpy.ops.object.mode_set(mode="OBJECT")

        mat = obj.data.materials[0] if obj.data.materials else None
        if not mat or not mat.use_nodes:
            continue
        res = int(mat.get("bake_size", 256))
        nodes = mat.node_tree.nodes
        links = mat.node_tree.links
        bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue

        bevel = None
        if len(obj.data.polygons) <= 35_000:
            bevel = nodes.new("ShaderNodeBevel")
            bevel.samples = 4
            bevel.inputs["Radius"].default_value = bevel_r
            prev_n = bsdf.inputs["Normal"].links[0] if bsdf.inputs["Normal"].is_linked else None
            if prev_n:
                links.new(prev_n.from_socket, bevel.inputs["Normal"])
            links.new(bevel.outputs["Normal"], bsdf.inputs["Normal"])

        # 1. Bake AO
        ao_img = bpy.data.images.new(f"{obj.name}_ao", width=res, height=res)
        ao_img.colorspace_settings.name = "Non-Color"
        ao_tex = nodes.new("ShaderNodeTexImage")
        ao_tex.image = ao_img
        ao_tex.select = True
        nodes.active = ao_tex
        bpy.ops.object.bake(type="AO")
        ao_tex.select = False

        # 2. Bake Tangent Normal
        nrm_img = bpy.data.images.new(f"{obj.name}_nrm", width=res, height=res)
        nrm_img.colorspace_settings.name = "Non-Color"
        nrm_tex = nodes.new("ShaderNodeTexImage")
        nrm_tex.image = nrm_img
        nrm_tex.select = True
        nodes.active = nrm_tex
        bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT")
        nrm_tex.select = False

        if bevel:
            nodes.remove(bevel)
        nrm_map = nodes.new("ShaderNodeNormalMap")
        links.new(nrm_tex.outputs["Color"], nrm_map.inputs["Color"])
        links.new(nrm_map.outputs["Normal"], bsdf.inputs["Normal"])

        gltf_ng = bpy.data.node_groups.get("glTF Material Output") or bpy.data.node_groups.new(
            "glTF Material Output", "ShaderNodeTree"
        )
        if "Occlusion" not in gltf_ng.interface.items_tree:
            gltf_ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
        gltf_out = nodes.new("ShaderNodeGroup")
        gltf_out.node_tree = gltf_ng
        links.new(ao_tex.outputs["Color"], gltf_out.inputs["Occlusion"])


def normalize_meshes_in_place(objs: list[bpy.types.Object]) -> None:
    """Normalize combined world bounds to unit extent (1.0) centered at origin BEFORE Cycles baking."""
    if not objs:
        return
    deps = bpy.context.evaluated_depsgraph_get()
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        ev = o.evaluated_get(deps)
        for c in ev.bound_box:
            wc = o.matrix_world @ Vector(c)
            mins.x, mins.y, mins.z = min(mins.x, wc.x), min(mins.y, wc.y), min(mins.z, wc.z)
            maxs.x, maxs.y, maxs.z = max(maxs.x, wc.x), max(maxs.y, wc.y), max(maxs.z, wc.z)
    center = (mins + maxs) * 0.5
    extent = max(1e-4, max(maxs.x - mins.x, maxs.y - mins.y, maxs.z - mins.z))
    scale = 1.0 / extent
    for o in objs:
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        o.location = (o.location - center) * scale
        o.scale = o.scale * scale
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def export_normalized_glb(asset_id: str, out_path: str, max_kb: float) -> None:
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.data.polygons]
    if not meshes:
        raise RuntimeError(f"No meshes left for {asset_id}")

    root = bpy.data.objects.new(f"{asset_id}_root", None)
    bpy.context.scene.collection.objects.link(root)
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
    size_kb = 0.0
    for q in (72, 62, 52):
        bpy.ops.export_scene.gltf(
            filepath=out_path,
            export_format="GLB",
            export_extras=True,
            export_materials="EXPORT",
            export_image_format="WEBP",
            export_image_quality=q,
            export_draco_mesh_compression_enable=True,
            export_draco_mesh_compression_level=7,
            export_draco_position_quantization=14,
            export_draco_normal_quantization=10,
            export_draco_texcoord_quantization=12,
        )
        size_kb = os.path.getsize(out_path) / 1024.0
        if size_kb <= max_kb:
            break
    total_tris = sum(sum(max(0, len(p.vertices) - 2) for p in o.data.polygons) for o in meshes)
    print(f"[EXPORT] {os.path.basename(out_path)}: {size_kb:.1f} KB, prims={len(meshes)}, tris={total_tris}")
    if size_kb > max_kb:
        raise RuntimeError(f"Remastered GLB {out_path} exceeded {max_kb} KB ({size_kb:.1f} KB)")


def remaster_one(asset_id: str) -> None:
    spec = SPECS[asset_id]
    backup_src = os.path.join(BACKUP_DIR, f"{asset_id}.glb")
    model_src = os.path.join(MODELS_DIR, f"{asset_id}.glb")
    src = backup_src if os.path.exists(backup_src) else model_src
    if not os.path.exists(src):
        raise FileNotFoundError(f"Missing NASA source GLB: {src}")

    print(f"\n=== Remastering NASA {asset_id} ({src}) ===")
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=src)
    # Bake world transforms and detach empties so join/separate is clean
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.data.polygons]
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    for o in list(bpy.context.scene.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    pal = build_palette(asset_id)
    joined = split_and_reassign_by_class(asset_id, meshes, pal)
    decimate_if_needed(joined, spec["target_tris"])
    # Normalize unit scale BEFORE Cycles Bevel/Noise normal baking so 20–45 m models never bake flat!
    normalize_meshes_in_place(joined)
    uv_and_bake(joined, asset_id, spec["bevel_r"])

    os.makedirs(STAGING_DIR, exist_ok=True)
    tmp_out = os.path.join(STAGING_DIR, f"{asset_id}.glb")
    export_normalized_glb(asset_id, tmp_out, spec["max_kb"])
    shutil.copy2(tmp_out, model_src)
    print(f"[UPDATED] {model_src}")


def main() -> None:
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    only = {a.strip() for a in args if a.strip()} if args else None
    for name in ("iss", "jwst", "voyager", "juno", "parker"):
        if only and name not in only:
            continue
        remaster_one(name)


if __name__ == "__main__":
    main()
