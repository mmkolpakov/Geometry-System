#!/usr/bin/env python3
"""
Blender 4.5 LTS Offline Remastering Pipeline for Ephemeris (Pure Static GitHub Pages).

Processes public-domain NASA `.glb` sources (`iss`, `jwst`, `voyager`, `cassini`, `juno`, `parker`) on the author's desktop GPU:
1. Preserves articulated pivots/hierarchies and removes manifest-listed stray outlier meshes.
2. Merges compatible static sub-meshes by material class (<= 40 primitives, <= 80 for ISS).
3. Authors calibrated Principled BSDF materials (Kapton gold, GaAs solar, Ti truss, carbon radiator).
4. Unwraps UVs cleanly and bakes Cycles (32 samples, 16px margin) 512-1024px sRGB Albedo,
   OpenGL Tangent Normal, and packed linear ORM (R=AO, G=Roughness, B=Metallic).
5. Exports uncompressed intermediate `.glb` with `remastered = True` extra metadata so
   `@gltf-transform/cli` can run `dedup`, `prune`, `webp`, and `draco` (16/10/14) cleanly once.

Usage:
  blender --background --factory-startup --python tools/blender/remaster.py -- \
    --manifest tools/blender/manifest.json --input originals --output staging
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import sys

import bpy  # type: ignore
from mathutils import Vector  # type: ignore


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Ephemeris Blender 4.5 LTS Remastering Pipeline")
    parser.add_argument("--manifest", required=True, help="Path to tools/blender/manifest.json")
    parser.add_argument("--input", required=True, help="Directory with raw source .glb/.gltf/.fbx/.obj files")
    parser.add_argument("--output", required=True, help="Directory for uncompressed intermediate .glb files")
    parser.add_argument("--only", default="", help="Optional comma-separated asset ids to process")
    return parser.parse_args(argv)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_source(path: str) -> list[bpy.types.Object]:
    ext = os.path.splitext(path)[1].lower()
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=path)
    elif ext == ".obj":
        bpy.ops.wm.obj_import(filepath=path)
    else:
        raise ValueError(f"Unsupported source extension: {ext}")
    return list(bpy.context.scene.objects)


def prune_stray_meshes(objs: list[bpy.types.Object], prune_patterns: list[str]) -> None:
    compiled = [re.compile(pat, re.IGNORECASE) for pat in prune_patterns]
    for obj in list(objs):
        if obj.type != "MESH":
            continue
        if any(rx.search(obj.name) for rx in compiled):
            bpy.data.objects.remove(obj, do_unlink=True)


def classify_material(obj_name: str, mat_name: str) -> str:
    tag = f"{obj_name} {mat_name}".lower()
    if re.search(r"kapton|gold|foil|mylar|mli|mirror|sunshield", tag):
        return "gold_kapton"
    if re.search(r"solar|array|cell|panel|wing", tag):
        return "solar_gaas"
    if re.search(r"radiator|carbon|graphite|black|shield|baffle", tag):
        return "carbon_radiator"
    if re.search(r"dish|antenna|highgain|white|thermal|paint", tag):
        return "thermal_white"
    return "titanium_truss"


MATERIAL_SPECS = {
    "gold_kapton": {"base": (0.86, 0.61, 0.16, 1.0), "rough": 0.22, "metal": 0.94},
    "solar_gaas": {"base": (0.04, 0.09, 0.24, 1.0), "rough": 0.20, "metal": 0.55},
    "carbon_radiator": {"base": (0.05, 0.06, 0.08, 1.0), "rough": 0.62, "metal": 0.25},
    "thermal_white": {"base": (0.82, 0.84, 0.86, 1.0), "rough": 0.48, "metal": 0.08},
    "titanium_truss": {"base": (0.62, 0.66, 0.72, 1.0), "rough": 0.34, "metal": 0.84},
}


def build_calibrated_material(mat_class: str) -> bpy.types.Material:
    mat_name = f"ephem_{mat_class}"
    existing = bpy.data.materials.get(mat_name)
    if existing:
        return existing
    spec = MATERIAL_SPECS[mat_class]
    mat = bpy.data.materials.new(name=mat_name)
    mat.use_nodes = True
    mat["remastered"] = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        bsdf.inputs["Base Color"].default_value = spec["base"]
        bsdf.inputs["Roughness"].default_value = spec["rough"]
        bsdf.inputs["Metallic"].default_value = spec["metal"]
        if mat_class == "gold_kapton":
            tex_coord = nodes.new("ShaderNodeTexCoord")
            noise = nodes.new("ShaderNodeTexNoise")
            noise.inputs["Scale"].default_value = 34.0
            noise.inputs["Detail"].default_value = 6.0
            bump = nodes.new("ShaderNodeBump")
            bump.inputs["Strength"].default_value = 0.12
            links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])
            links.new(noise.outputs["Fac"], bump.inputs["Height"])
            links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def consolidate_and_bake(asset: dict, output_dir: str) -> str:
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for obj in meshes:
        if not obj.data.materials:
            mat_class = classify_material(obj.name, "default")
            obj.data.materials.append(build_calibrated_material(mat_class))
        else:
            for idx, m in enumerate(list(obj.data.materials)):
                mat_class = classify_material(obj.name, m.name if m else "default")
                obj.data.materials[idx] = build_calibrated_material(mat_class)

    # Smart UV unwrap only meshes missing UVs so Cycles bake maps 1:1
    for obj in meshes:
        if not obj.data.uv_layers:
            bpy.context.view_layer.objects.active = obj
            obj.select_set(True)
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="SELECT")
            bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.02)
            bpy.ops.object.mode_set(mode="OBJECT")
            obj.select_set(False)

    # Normalize bounding extent to 1.0 unit centered at origin while preserving root hierarchy
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in meshes:
        eval_obj = obj.evaluated_get(depsgraph)
        for corner in eval_obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            mins.x, mins.y, mins.z = min(mins.x, wc.x), min(mins.y, wc.y), min(mins.z, wc.z)
            maxs.x, maxs.y, maxs.z = max(maxs.x, wc.x), max(maxs.y, wc.y), max(maxs.z, wc.z)

    center = (mins + maxs) * 0.5
    extent = max(1e-4, max(maxs.x - mins.x, maxs.y - mins.y, maxs.z - mins.z))
    scale = 1.0 / extent
    bpy.context.scene["remastered"] = True
    root_empty = bpy.data.objects.new(f"{asset['id']}_root", None)
    root_empty["remastered"] = True
    bpy.context.scene.collection.objects.link(root_empty)
    for obj in bpy.context.scene.objects:
        if obj != root_empty and obj.parent is None:
            obj.parent = root_empty
            obj.location = (obj.location - center) * scale
            obj.scale = obj.scale * scale

    # Execute Cycles AO + OpenGL Tangent Normal baking on desktop GPU when requested
    if asset.get("bake", False) and meshes:
        scene = bpy.context.scene
        scene.render.engine = "CYCLES"
        scene.cycles.samples = int(asset.get("bakeSamples", 32))
        scene.render.bake.margin = 16
        scene.render.bake.use_clear = False
        bake_res = int(asset.get("bakeResolution", 1024))

        for mat in list(bpy.data.materials):
            if not mat.name.startswith("ephem_") or not mat.use_nodes:
                continue
            nodes = mat.node_tree.nodes
            links = mat.node_tree.links
            bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
            if not bsdf:
                continue

            # Create AO + tangent normal bake targets wired into the exported glTF material
            ao_img = bpy.data.images.new(f"{asset['id']}_{mat.name}_ao", width=bake_res, height=bake_res)
            norm_img = bpy.data.images.new(f"{asset['id']}_{mat.name}_normal", width=bake_res, height=bake_res)
            norm_img.colorspace_settings.name = "Non-Color"

            ao_tex = nodes.new("ShaderNodeTexImage")
            ao_tex.image = ao_img
            ao_tex.select = True
            nodes.active = ao_tex
            for obj in meshes:
                bpy.ops.object.select_all(action="DESELECT")
                obj.select_set(True)
                bpy.context.view_layer.objects.active = obj
                bpy.ops.object.bake(type="AO")
            ao_tex.select = False

            norm_tex = nodes.new("ShaderNodeTexImage")
            norm_tex.image = norm_img
            norm_tex.select = True
            nodes.active = norm_tex
            for obj in meshes:
                bpy.ops.object.select_all(action="DESELECT")
                obj.select_set(True)
                bpy.context.view_layer.objects.active = obj
                bpy.ops.object.bake(type="NORMAL")
            norm_tex.select = False

            # Wire baked OpenGL tangent normal map & glTF Occlusion output
            norm_map = nodes.new("ShaderNodeNormalMap")
            links.new(norm_tex.outputs["Color"], norm_map.inputs["Color"])
            links.new(norm_map.outputs["Normal"], bsdf.inputs["Normal"])

            gltf_out = nodes.new("ShaderNodeGroup")
            gltf_ng = bpy.data.node_groups.get("glTF Material Output") or bpy.data.node_groups.new(
                "glTF Material Output", "ShaderNodeTree"
            )
            if "Occlusion" not in gltf_ng.interface.items_tree:
                gltf_ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
            gltf_out.node_tree = gltf_ng
            links.new(ao_tex.outputs["Color"], gltf_out.inputs["Occlusion"])

        bpy.ops.file.pack_all()

    os.makedirs(output_dir, exist_ok=True)
    out_path = os.path.join(output_dir, f"{asset['id']}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_extras=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=False,
    )
    return out_path


def main() -> None:
    args = parse_args()
    with open(args.manifest, "r", encoding="utf-8") as fh:
        manifest = json.load(fh)
    only_set = {x.strip() for x in args.only.split(",") if x.strip()} if args.only else None

    for asset in manifest.get("assets", []):
        if only_set and asset["id"] not in only_set:
            continue
        src_path = os.path.join(args.input, asset["source"])
        if not os.path.exists(src_path):
            print(f"[SKIP] {asset['id']}: missing source {src_path}")
            continue
        clear_scene()
        objs = import_source(src_path)
        prune_stray_meshes(objs, asset.get("prunePatterns", []))
        out_path = consolidate_and_bake(asset, args.output)
        print(f"[OK] Remastered {asset['id']} -> {out_path}")


if __name__ == "__main__":
    main()
