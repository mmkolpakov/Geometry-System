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

Features a per-tile clamped-Sobel 1280x1280 semantic 4x4 PBR atlas (UV0) paired with real
Blender 4.5 Cycles GPU-raytraced compact Ambient Occlusion (UV1).

Usage:
  blender --background --python scripts/build-pocket647-blender.py
"""

import math
import json
import os
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS_DIR = os.path.join(REPO_ROOT, "public", "models")
LAYOUT_SSOT_PATH = os.path.join(REPO_ROOT, "src", "data", "layouts", "pocket-647.v1.json")
with open(LAYOUT_SSOT_PATH, "r", encoding="utf-8") as _layout_fh:
    POCKET647_LAYOUT = json.load(_layout_fh)


def compute_pocket647_layout_hash(layout):
    def fmt(v):
        return f"{0.0 if abs(v) < 5e-5 else v:.4f}"

    cot = layout["cottage"]
    chm = layout["chimney"]
    rows = [
        f"{cot['id']}|cottage|{fmt(cot['x'])}|{fmt(cot['y'])}|{fmt(cot['groundInset'])}",
        f"{chm['id']}|chimney|{fmt(cot['x'] + chm['offsetX'])}|{fmt(cot['y'] + chm['offsetY'])}|{fmt(chm['rimHeightAboveGround'])}",
        f"{layout['bridge']['id']}|bridge|{fmt(layout['bridge']['x'])}|{fmt(layout['bridge']['y'])}|{fmt(0.0)}",
        f"{layout['garden']['id']}|garden|{fmt(layout['garden']['x'])}|{fmt(layout['garden']['y'])}|{fmt(0.0)}",
        f"{layout['gate']['id']}|gate|{fmt(layout['gate']['x'])}|{fmt(layout['gate']['y'])}|{fmt(layout['gate']['groundInset'])}",
        f"{layout['pedestal']['id']}|pedestal|{fmt(layout['pedestal']['x'])}|{fmt(layout['pedestal']['y'])}|{fmt(layout['pedestal']['topOffset'])}",
    ]
    for pot in chm["pots"]:
        rows.append(
            f"{pot['id']}|chimney-pot|{fmt(cot['x'] + pot['dx'])}|{fmt(cot['y'] + pot['dy'])}|{fmt(pot['zCenter'] + pot['depth'] * 0.5)}"
        )
    for oak in layout["oaks"]:
        rows.append(f"{oak['id']}|oak|{fmt(oak['x'])}|{fmt(oak['y'])}|{fmt(oak['height'])}")
    rows.sort()
    h = 0x811C9DC5
    for ch in "\n".join(rows):
        h ^= ord(ch)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return f"{h:08x}"


POCKET647_LAYOUT_HASH = compute_pocket647_layout_hash(POCKET647_LAYOUT)
ATLAS_DIR = "/tmp/ephemeris_pocket647_atlas_c14"
os.makedirs(ATLAS_DIR, exist_ok=True)
os.makedirs(MODELS_DIR, exist_ok=True)

ATLAS_SIZE = 1280
AO_BAKE_SIZE = 512
CC0_PBR_CACHE_DIR = os.path.join(REPO_ROOT, ".cache/cc0-pbr")
CC0_PBR_TILES = ("slate", "stucco", "stone", "timber", "bark", "meadow", "soil", "brook")

# Gentle photographic balancing keeps the scans cohesive with the warm pastoral grade while
# preserving the real material response. Values are per-channel gain, saturation, and contrast.
CC0_COLOR_GRADE = {
    "slate": ((0.94, 0.98, 1.04), 0.90, 1.00),
    "stucco": ((1.04, 1.01, 0.94), 0.86, 1.02),
    "stone": ((1.02, 1.02, 0.97), 0.88, 1.00),
    "timber": ((1.05, 1.00, 0.91), 0.92, 1.02),
    "bark": ((1.02, 0.96, 0.88), 0.90, 1.00),
    "meadow": ((0.86, 1.00, 0.76), 0.84, 0.96),
    "soil": ((1.04, 0.94, 0.82), 0.88, 1.00),
    "brook": ((0.94, 1.00, 1.02), 0.84, 0.98),
}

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


def set_tile_uvs(bm, faces, tile_name, fit_tile=False, uv_scale=1.0):
    """Per-face seam-free tile projection (fit_tile=True maps 100% of the tile onto windows/roofs/walls!)."""
    col, row = TILES[tile_name]
    uv_layer = bm.loops.layers.uv.verify()
    pad = 0.012
    u0 = col * 0.25 + pad
    u1 = (col + 1) * 0.25 - pad
    v1 = 1.0 - (row * 0.25 + pad)
    v0 = 1.0 - ((row + 1) * 0.25 - pad)
    du = u1 - u0
    dv = v1 - v0

    for f in faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        raw = []
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                raw.append((co.x * 1.45 * uv_scale, co.y * 1.45 * uv_scale))
            elif ax >= ay:
                raw.append((co.y * 2.1 * uv_scale, co.z * 2.1 * uv_scale))
            else:
                raw.append((co.x * 2.1 * uv_scale, co.z * 2.1 * uv_scale))
        if not raw:
            continue
        min_u = min(p[0] for p in raw)
        max_u = max(p[0] for p in raw)
        min_v = min(p[1] for p in raw)
        max_v = max(p[1] for p in raw)
        span_u = max(1e-5, max_u - min_u)
        span_v = max(1e-5, max_v - min_v)
        if fit_tile:
            for loop, (pu, pv) in zip(f.loops, raw):
                su = 0.02 + 0.96 * ((pu - min_u) / span_u)
                sv = 0.02 + 0.96 * ((pv - min_v) / span_v)
                loop[uv_layer].uv = (u0 + su * du, v0 + sv * dv)
            continue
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


def _cc0_map_path(tile_name, channel):
    for ext in ("jpg", "png"):
        path = os.path.join(CC0_PBR_CACHE_DIR, tile_name, f"{channel}.{ext}")
        if os.path.isfile(path):
            return path
    return None


def _load_cc0_image(path, tile_px, colorspace):
    """Load and downscale a cached map using Blender's embedded image loader only."""
    image = None
    try:
        image = bpy.data.images.load(path, check_existing=False)
        image.colorspace_settings.name = colorspace
        image.scale(tile_px, tile_px)
        rgba = np.array(image.pixels[:], dtype=np.float32).reshape(tile_px, tile_px, 4)
        # Blender stores image pixels bottom-up. Keep the atlas working buffer top-down.
        return np.flipud(rgba[:, :, :3]).copy()
    except Exception as exc:
        print(f"[build-pocket647] CC0 map skipped ({path}): {exc}")
        return None
    finally:
        if image is not None:
            bpy.data.images.remove(image)


def _grade_cc0_diffuse(rgb, tile_name):
    gains, saturation, contrast = CC0_COLOR_GRADE[tile_name]
    graded = rgb * np.asarray(gains, dtype=np.float32)
    luminance = np.sum(graded * np.asarray((0.2126, 0.7152, 0.0722), dtype=np.float32), axis=-1, keepdims=True)
    graded = luminance + (graded - luminance) * saturation
    graded = 0.5 + (graded - 0.5) * contrast
    return np.clip(graded, 0.01, 0.98)


def load_cc0_pbr_tiles(tile_px):
    """Return complete cached photographic PBR triplets, leaving missing tiles procedural."""
    if not os.path.isdir(CC0_PBR_CACHE_DIR):
        print("[build-pocket647] CC0 cache absent, using procedural PBR fallback for all tiles")
        return {}

    manifest = {}
    manifest_path = os.path.join(CC0_PBR_CACHE_DIR, "MANIFEST.json")
    if os.path.isfile(manifest_path):
        try:
            with open(manifest_path, "r", encoding="utf-8") as handle:
                manifest = json.load(handle).get("materials", {})
        except Exception as exc:
            print(f"[build-pocket647] CC0 manifest unreadable, inferring map channels: {exc}")

    loaded = {}
    for tile_name in CC0_PBR_TILES:
        diffuse_path = _cc0_map_path(tile_name, "diffuse")
        normal_path = _cc0_map_path(tile_name, "normal")
        rough_path = _cc0_map_path(tile_name, "rough")
        if not all((diffuse_path, normal_path, rough_path)):
            print(f"[build-pocket647] CC0 {tile_name}: incomplete cache, using procedural fallback")
            continue

        diffuse = _load_cc0_image(diffuse_path, tile_px, "sRGB")
        normal = _load_cc0_image(normal_path, tile_px, "Non-Color")
        rough = _load_cc0_image(rough_path, tile_px, "Non-Color")
        if diffuse is None or normal is None or rough is None:
            print(f"[build-pocket647] CC0 {tile_name}: image load failed, using procedural fallback")
            continue

        normal_channel = (
            manifest.get(tile_name, {}).get("maps", {}).get("normal", {}).get("channel", "nor_gl")
        )
        if normal_channel == "nor_dx":
            normal[:, :, 1] = 1.0 - normal[:, :, 1]

        roughness = np.clip(rough.mean(axis=-1), 0.05, 0.98)
        if tile_name == "brook":
            # A damp creek-bed sheen keeps the photographic pebbles between 0.35 and 0.50.
            roughness = 0.35 + roughness * 0.15

        loaded[tile_name] = {
            "diffuse": _grade_cc0_diffuse(diffuse, tile_name),
            "normal": np.clip(normal, 0.0, 1.0),
            "rough": roughness,
        }
        print(f"[build-pocket647] CC0 {tile_name}: photographic Diffuse + {normal_channel} Normal + Rough")
    return loaded


def generate_atlas(size=ATLAS_SIZE):
    rng = np.random.default_rng(647202614)
    ts = size // 4
    cc0_tiles = load_cc0_pbr_tiles(ts)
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
            0.16 + blades * 0.48 + clover * 0.02,
            0.29 + blades * 0.62 + clover * 0.018,
            0.105 + blades * 0.30,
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
    # Warm aged hand-troweled lime plaster with rain weathering & damp stone-plinth patina
    st_var = noise_med * 0.042 + noise_soft * 0.020 + noise_lo * 0.018
    rain_streak = np.sin(xx * 0.14 + noise_med * 2.5) * 0.016 * (yy / ts)
    damp_base = np.clip((yy / ts - 0.72) * 3.5, 0.0, 1.0) * 0.11
    place(
        "stucco",
        np.stack([
            0.80 + st_var - rain_streak - damp_base,
            0.75 + st_var - rain_streak - damp_base * 0.92,
            0.66 + st_var * 0.9 - rain_streak - damp_base * 0.85,
        ], axis=-1),
        0.86 + noise_soft * 0.04,
        0.0,
        noise_med * 0.52 + noise_soft * 0.22,
        n_strength=0.48,
    )
    # Photorealistic hand-split weathered charcoal/warm-grey slate roof shingles (22 fine staggered courses + moss patina)
    sh_h = max(16, ts // 22)
    sh_w = max(24, ts // 14)
    sh_row = (yy // sh_h).astype(np.int32)
    sh_col = ((xx + (sh_row % 2) * (sh_w // 2)) // sh_w).astype(np.int32)
    sh_x = (xx + (sh_row % 2) * (sh_w // 2)) % sh_w
    sh_y = yy % sh_h
    sh_id_hash = np.sin(sh_row * 12.9898 + sh_col * 78.233) * 43758.5453
    sh_jitter = (sh_id_hash - np.floor(sh_id_hash)) - 0.5
    sh_seam = (sh_x < 2) | (sh_y < 2)
    sh_shadow = np.exp(-sh_y * 0.28) * 0.085
    moss_patch = np.clip(noise_med * 0.65 + noise_lo * 0.35 - 0.36, 0.0, 0.42)
    sl_r = np.where(sh_seam, 0.07, 0.165 + sh_jitter * 0.055 - sh_shadow + noise_soft * 0.022 - moss_patch * 0.05)
    sl_g = np.where(sh_seam, 0.075, 0.178 + sh_jitter * 0.050 - sh_shadow + noise_soft * 0.022 + moss_patch * 0.12)
    sl_b = np.where(sh_seam, 0.08, 0.192 + sh_jitter * 0.048 - sh_shadow + noise_soft * 0.020 - moss_patch * 0.04)
    place(
        "slate",
        np.stack([sl_r, sl_g, sl_b], axis=-1),
        np.where(sh_seam, 0.94, 0.64 + sh_jitter * 0.12 + moss_patch * 0.35),
        0.04,
        np.where(sh_seam, -0.75, (sh_y / float(sh_h)) * 0.65 + sh_jitter * 0.16 + noise_soft * 0.14),
        n_strength=0.92,
    )
    # Aged hand-hewn oak & cedar timber beams/planks with rich longitudinal grain & knots
    pl_h = max(24, ts // 12)
    pl_id = (yy // pl_h).astype(np.int32)
    pl_hash = np.sin(pl_id * 19.7 + 3.1) * 43758.5453
    pl_jit = (pl_hash - np.floor(pl_hash)) - 0.5
    plank_seam = (yy % pl_h) < 2
    t_grain = np.sin(yy * 0.55 + np.sin(xx * 0.045 + pl_id) * 2.4) * 0.032 + noise_soft * 0.026
    t_base = np.where(plank_seam, -0.11, t_grain + pl_jit * 0.045)
    place(
        "timber",
        np.stack([0.27 + t_base, 0.175 + t_base * 0.72, 0.105 + t_base * 0.48], axis=-1),
        np.where(plank_seam, 0.95, 0.80 + noise_soft * 0.05),
        0.0,
        np.where(plank_seam, -0.58, t_grain * 2.2 + noise_soft * 0.25),
        n_strength=0.72,
    )
    # Hand-laid dry-stone fieldstone masonry (irregular staggered warm granite/limestone + recessed mortar + moss)
    st_h = max(22, ts // 14)
    st_w = max(36, ts // 9)
    st_row = (yy // st_h).astype(np.int32)
    st_col = ((xx + (st_row % 2) * (st_w // 2)) // st_w).astype(np.int32)
    st_x = (xx + (st_row % 2) * (st_w // 2)) % st_w
    st_y = yy % st_h
    st_hsh = np.sin(st_row * 31.1 + st_col * 17.3) * 43758.5453
    st_jit = (st_hsh - np.floor(st_hsh)) - 0.5
    st_mortar = (st_x < 3) | (st_y < 3)
    st_moss = np.clip(noise_med * 0.5 + 0.2, 0.0, 0.5) * np.where(st_mortar, 0.5, 0.15)
    stp = np.where(st_mortar, -0.16, st_jit * 0.095 + noise_med * 0.055 + noise_soft * 0.030)
    place(
        "stone",
        np.stack([0.46 + stp - st_moss * 0.08, 0.43 + stp + st_moss * 0.08, 0.375 + stp - st_moss * 0.06], axis=-1),
        np.where(st_mortar, 0.96, 0.88 + noise_soft * 0.05),
        0.0,
        np.where(st_mortar, -0.78, noise_med * 0.95 + noise_soft * 0.35),
        n_strength=0.88,
    )
    # Rich dappled botanical orchard foliage (individual micro-leaf stippling, sunlit sage/emerald/forest-oak shadow)
    leaf = (
        np.sin(xx * 0.42 + noise_lo * 2.2) * np.sin(yy * 0.39 - noise_lo * 1.8) * 0.068
        + np.cos((xx + yy) * 0.24 + noise_med * 2.0) * 0.042
        + noise_soft * 0.045
    )
    place(
        "foliage",
        np.stack([0.11 + leaf * 0.58, 0.26 + leaf * 0.92, 0.075 + leaf * 0.32], axis=-1),
        0.78 + noise_soft * 0.08,
        0.0,
        leaf * 3.4,
        n_strength=0.78,
    )
    place(
        "foliage2",
        np.stack([0.21 + leaf * 0.85, 0.38 + leaf * 0.98, 0.105 + leaf * 0.38], axis=-1),
        0.74 + noise_soft * 0.08,
        0.0,
        leaf * 3.4,
        n_strength=0.78,
    )
    # Deeply furrowed aged oak bark
    bk = np.sin(xx * 0.48 + np.sin(yy * 0.08) * 1.8) * 0.048 + noise_soft * 0.032
    place(
        "bark",
        np.stack([0.19 + bk, 0.135 + bk * 0.72, 0.088 + bk * 0.52], axis=-1),
        0.94,
        0.0,
        bk * 3.4,
        n_strength=0.82,
    )
    # Deep matte-anodized obsidian/basalt Gate monolith
    ob_g = np.sin(yy * 0.55) * 0.005 + noise_soft * 0.009
    place(
        "obsidian",
        np.stack([0.045 + ob_g, 0.048 + ob_g, 0.056 + ob_g], axis=-1),
        0.32 + noise_soft * 0.04,
        0.0,
        ob_g * 0.55,
        n_strength=0.36,
    )
    # Brushed antique bronze/brass trim
    br = np.sin(xx * 0.52) * 0.012 + noise_soft * 0.014
    place(
        "brass",
        np.stack([0.74 + br, 0.55 + br * 0.8, 0.24 + br * 0.45], axis=-1),
        0.28,
        0.90,
        br * 0.45,
        n_strength=0.32,
    )
    # Realistic sunlit dark-reflective multi-pane farmhouse window with soft interior hearth warmth (NO neon orange sticker!)
    mull_w = max(8, ts // 36)
    frame_w = max(14, ts // 22)
    mullion = (
        (np.abs(xx - ts * 0.5) < mull_w)
        | (np.abs(yy - ts * 0.5) < mull_w)
        | (xx < frame_w) | (xx > ts - frame_w)
        | (yy < frame_w) | (yy > ts - frame_w)
    )
    rad_c = np.sqrt(((xx - ts * 0.5) / (ts * 0.48)) ** 2 + ((yy - ts * 0.54) / (ts * 0.48)) ** 2)
    hearth = np.clip(1.0 - rad_c * 1.12, 0.0, 1.0) ** 1.6
    sky_ref = np.clip(1.0 - (yy / float(ts)) * 1.35, 0.0, 1.0) * 0.16
    pane_rgb = np.stack([
        0.065 + sky_ref * 0.72 + hearth * 0.34,
        0.082 + sky_ref * 0.86 + hearth * 0.21,
        0.098 + sky_ref * 1.05 + hearth * 0.08,
    ], axis=-1)
    win_rgb = np.where(
        mullion[..., None],
        np.array([0.16, 0.11, 0.07], dtype=np.float32),
        pane_rgb,
    )
    win_em = np.where(
        mullion[..., None],
        np.array([0.0, 0.0, 0.0], dtype=np.float32),
        np.stack([hearth * 0.36, hearth * 0.20, hearth * 0.065], axis=-1),
    )
    place(
        "window",
        win_rgb,
        np.where(mullion, 0.82, 0.07),
        np.where(mullion, 0.0, 0.14),
        np.where(mullion, 0.55, -0.18),
        n_strength=0.55,
        em=win_em,
    )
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

    # Replace only the eight curated tiles when all three real maps are available. Every other
    # tile, and every missing or incomplete CC0 tile, remains on the deterministic fallback.
    for tile_name, maps in cc0_tiles.items():
        c, r = TILES[tile_name]
        x0, x1 = c * ts, (c + 1) * ts
        y0, y1 = r * ts, (r + 1) * ts
        albedo[y0:y1, x0:x1] = maps["diffuse"]
        normal_rgb[y0:y1, x0:x1] = maps["normal"]
        rough[y0:y1, x0:x1] = maps["rough"]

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
    bsdf.inputs["Emission Strength"].default_value = 0.72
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
    nrm_node.inputs["Strength"].default_value = 1.05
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
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.015)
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
    scene.render.bake.margin = 5
    scene.render.bake.use_clear = True
    scene.render.bake.target = "IMAGE_TEXTURES"
    bpy.ops.object.bake(type="AO")
    ao_tex.select = False

    # Gently lift AO floor so sunlit timber joints & fence rails never crush to jet-black
    ao_px = np.array(ao_img.pixels[:], dtype=np.float32).reshape(res, res, 4)
    ao_px[:, :, :3] = 0.18 + 0.82 * ao_px[:, :, :3]
    ao_img.pixels.foreach_set(ao_px.ravel())
    ao_img.pack()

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


def add_bm_box(bm, center, size, tile_name, rot=(0, 0, 0), bevel=0.0, fit_tile=False, uv_scale=1.0):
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
    set_tile_uvs(bm, faces, tile_name, fit_tile=fit_tile, uv_scale=uv_scale)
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


def add_bm_limb(bm, p0, p1, r0, r1, segs, tile_name):
    """Exact quaternion-aligned tapered limb strictly connecting 3D points p0 -> p1."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    diff = v1 - v0
    length = diff.length
    if length < 1e-5:
        return []
    mid = (v0 + v1) * 0.5
    quat = Vector((0.0, 0.0, 1.0)).rotation_difference(diff.normalized())
    mat = Matrix.Translation(mid) @ quat.to_matrix().to_4x4()
    res = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=length, matrix=mat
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
    """Sculpted botanical bough cushion (smooth 10x7 irregular dappled foliage mass, Draco-optimal)."""
    mat = Matrix.Translation(Vector(center))
    mat = mat @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
    mat = mat @ Matrix.Diagonal((radius_xy * 1.15, radius_xy * 0.88, thickness_z * 0.72, 1.0))
    res = bmesh.ops.create_uvsphere(bm, u_segments=6, v_segments=4, radius=1.0, matrix=mat)
    verts = res["verts"]
    cx, cy, cz = center
    for i, v in enumerate(verts):
        dx, dy, dz = v.co.x - cx, v.co.y - cy, v.co.z - cz
        ang = math.atan2(dy, dx)
        scallop = (
            0.84
            + 0.26 * math.sin(ang * 5.0 + seed * 1.9) * math.cos(dx * 24.0 - dy * 22.0)
            + 0.14 * math.cos(ang * 3.0 - dz * 32.0 + seed)
            + 0.08 * math.sin(i * 2.7 + seed)
        )
        v.co.x = cx + dx * scallop
        v.co.y = cy + dy * scallop
        v.co.z = cz + dz * (0.78 + 0.24 * math.sin(ang * 4.0 + i * 1.13 + seed))
    faces = list({f for v in verts for f in v.link_faces})
    bm.normal_update()
    set_tile_uvs(bm, faces, tile_name, uv_scale=1.6)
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
    n = 36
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
            if abs(cx - brook_cx) < 0.088:
                tile = "brook"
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

    # Full-scale deciduous orchard & oak trees loaded from cross-toolchain SSOT (`src/data/layouts/pocket-647.v1.json`)
    trees = [
        (o["x"], o["y"], o["height"], o["foliageTile"])
        for o in POCKET647_LAYOUT["oaks"]
    ]
    for ti, (tx, ty, h, f_tile) in enumerate(trees):
        gz = island_height(tx, ty) - 0.015
        lean_x = 0.024 * math.sin(ti * 2.1)
        lean_y = 0.020 * math.cos(ti * 1.7)
        p_root = (tx, ty, gz)
        p_mid = (tx + lean_x * 0.45, ty + lean_y * 0.45, gz + h * 0.24)
        p_fork = (tx + lean_x, ty + lean_y, gz + h * 0.54)
        # Flared root buttress + continuous curved 10-sided tapering oak trunk
        add_bm_limb(bm, p_root, p_mid, 0.044, 0.025, 10, "bark")
        add_bm_limb(bm, p_mid, p_fork, 0.025, 0.015, 10, "bark")
        # Central leader rising into crown apex
        p_apex = (tx + lean_x * 1.2, ty + lean_y * 1.2, gz + h * 0.80)
        add_bm_limb(bm, p_fork, p_apex, 0.013, 0.005, 7, "bark")

        # 4 strictly connected primary boughs + 8 secondary fork twigs (zero floating sticks!)
        for bi in range(4):
            ba = ti * 1.35 + bi * (math.tau / 4.0) + 0.28 * math.sin(bi + ti)
            blen = h * (0.34 + 0.06 * (bi % 2))
            p_tip = (
                p_fork[0] + math.cos(ba) * blen * 0.86,
                p_fork[1] + math.sin(ba) * blen * 0.86,
                p_fork[2] + blen * 0.54,
            )
            add_bm_limb(bm, p_fork, p_tip, 0.014, 0.006, 7, "bark")
            for sub_s in (-1, 1):
                sba = ba + sub_s * 0.54
                slen = h * 0.16
                p_twig = (
                    p_tip[0] + math.cos(sba) * slen * 0.85,
                    p_tip[1] + math.sin(sba) * slen * 0.85,
                    p_tip[2] + slen * 0.52,
                )
                add_bm_limb(bm, p_tip, p_twig, 0.006, 0.0028, 6, "bark")

    # Submerged river pebbles & curved Vallisneria ribbons strictly inside the 5-kg sealed crystal ecosphere
    ped_spec = POCKET647_LAYOUT["pedestal"]
    px, py = ped_spec["x"], ped_spec["y"]
    ped_top_z = island_height(px, py) - ped_spec["groundInset"] + ped_spec["topOffset"]
    pebbles = [
        (-0.015, -0.008, 0.013, 0.010, 0.006),
        (0.014, 0.009, 0.012, 0.009, 0.006),
        (0.003, -0.015, 0.011, 0.008, 0.005),
        (-0.010, 0.014, 0.011, 0.009, 0.005),
        (0.018, -0.005, 0.010, 0.008, 0.005),
    ]
    for pi, (dx, dy, sx, sy, sz) in enumerate(pebbles):
        add_bm_sphere(bm, (px + dx, py + dy, ped_top_z + 0.012 + sz * 0.45), (sx, sy, sz), 8, 6, "brook", jitter=0.10, seed=pi)

    # Submerged aquatic ribbons strictly below meniscus (max Z <= ped_top_z + 0.072 < meniscus 0.083 < glass top 0.115!)
    strands = [(-0.013, -0.005, 0.048, 0.2), (0.010, 0.005, 0.044, -0.6), (0.0, -0.011, 0.040, 1.3), (-0.006, 0.011, 0.042, 2.2)]
    for dx, dy, length, ang in strands:
        ca, sa = math.cos(ang), math.sin(ang)
        segs = 6
        prev_l = prev_r = None
        faces = []
        for s in range(segs + 1):
            t = s / segs
            w = 0.0055 * (1.0 - t * 0.72)
            sway = math.sin(t * 2.5) * 0.008
            cx = px + dx + ca * sway
            cy = py + dy + sa * sway
            cz = ped_top_z + 0.016 + t * length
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

    # 1. Architectural Stone-and-Timber Rural Farmhouse (coordinates from pocket-647.v1.json SSOT)
    cot_spec = POCKET647_LAYOUT["cottage"]
    cx, cy = cot_spec["x"], cot_spec["y"]
    gz = island_height(cx, cy) - cot_spec["groundInset"]
    # Stepped dry-stone foundation plinth + weathered lime-plaster main walls (fit_tile for crisp weathering!)
    add_bm_box(bm, (cx, cy, gz + 0.036), (0.58, 0.38, 0.092), "stone", bevel=0.008, fit_tile=True)
    add_bm_box(bm, (cx, cy, gz + 0.194), (0.52, 0.32, 0.252), "stucco", bevel=0.005, fit_tile=True)
    # Stone corner quoins & exposed half-timber oak posts + tie beams
    for qx in (cx - 0.258, cx + 0.258):
        for qy in (cy - 0.158, cy + 0.158):
            add_bm_box(bm, (qx, qy, gz + 0.194), (0.026, 0.026, 0.254), "timber")
    for qx in (cx - 0.085, cx + 0.085):
        add_bm_box(bm, (qx, cy - 0.159, gz + 0.194), (0.016, 0.014, 0.250), "timber")
        add_bm_box(bm, (qx, cy + 0.159, gz + 0.194), (0.016, 0.014, 0.250), "timber")
    add_bm_box(bm, (cx, cy - 0.160, gz + 0.312), (0.535, 0.018, 0.018), "timber")
    add_bm_box(bm, (cx, cy + 0.160, gz + 0.312), (0.535, 0.018, 0.018), "timber")
    # True triangular gable infill walls + oak king-post & diagonal braces
    for gx_s in (-0.238, 0.238):
        add_bm_gable_prism(bm, cx + gx_s, cy, gz + 0.318, 0.044, 0.32, 0.146, "stucco")
        add_bm_box(bm, (cx + gx_s, cy, gz + 0.320), (0.050, 0.324, 0.016), "timber")
        add_bm_box(bm, (cx + gx_s, cy, gz + 0.388), (0.050, 0.016, 0.132), "timber")
        for diag_s in (-1, 1):
            add_bm_box(
                bm,
                (cx + gx_s, cy + diag_s * 0.058, gz + 0.365),
                (0.048, 0.095, 0.013),
                "timber",
                rot=(diag_s * 0.65, 0, 0),
            )
    # Deep overhanging pitched hand-split slate roof (fit_tile=True -> 22 crisp shingle courses!) + ridge cap + copper gutters + exposed rafters
    add_bm_box(bm, (cx, cy - 0.114, gz + 0.388), (0.64, 0.285, 0.026), "slate", rot=(0.58, 0, 0), bevel=0.004, fit_tile=True)
    add_bm_box(bm, (cx, cy + 0.114, gz + 0.388), (0.64, 0.285, 0.026), "slate", rot=(-0.58, 0, 0), bevel=0.004, fit_tile=True)
    add_bm_box(bm, (cx, cy, gz + 0.470), (0.646, 0.036, 0.028), "stone", bevel=0.005, fit_tile=True)
    # Copper/bronze eaves rain gutters + corner downspout
    add_bm_cyl(bm, (cx, cy - 0.236, gz + 0.308), 0.009, 0.009, 0.64, 8, "brass", rot=(0, math.pi * 0.5, 0))
    add_bm_cyl(bm, (cx, cy + 0.236, gz + 0.308), 0.009, 0.009, 0.64, 8, "brass", rot=(0, math.pi * 0.5, 0))
    add_bm_cyl(bm, (cx + 0.268, cy - 0.172, gz + 0.175), 0.006, 0.006, 0.27, 8, "brass")
    for rx in (-0.28, -0.19, -0.10, 0.0, 0.10, 0.19, 0.28):
        add_bm_box(bm, (cx + rx, cy - 0.205, gz + 0.320), (0.014, 0.072, 0.016), "timber", rot=(0.58, 0, 0))
        add_bm_box(bm, (cx + rx, cy + 0.205, gz + 0.320), (0.014, 0.072, 0.016), "timber", rot=(-0.58, 0, 0))
    # Stepped dressed fieldstone chimney with flashing collar, stone crown & twin flue pots (SSOT)
    chm_spec = POCKET647_LAYOUT["chimney"]
    add_bm_box(bm, (cx + chm_spec["offsetX"], cy + chm_spec["offsetY"], gz + 0.478), (0.078, 0.078, 0.195), "stone", bevel=0.005, fit_tile=True)
    add_bm_box(bm, (cx + chm_spec["offsetX"], cy + chm_spec["offsetY"], gz + 0.582), (0.094, 0.094, 0.020), "stone", bevel=0.003, fit_tile=True)
    for pot in chm_spec["pots"]:
        add_bm_cyl(bm, (cx + pot["dx"], cy + pot["dy"], gz + pot["zCenter"]), 0.014, 0.011, pot["depth"], 10, "timber")
    # Covered timber veranda, stone entry steps, chamfered oak posts with knee braces & hanging porch lantern
    add_bm_box(bm, (cx, cy - 0.215, gz + 0.036), (0.44, 0.125, 0.032), "timber", bevel=0.003, fit_tile=True)
    add_bm_box(bm, (cx, cy - 0.292, gz + 0.018), (0.16, 0.052, 0.026), "stone", bevel=0.004, fit_tile=True)
    add_bm_box(bm, (cx, cy - 0.215, gz + 0.258), (0.46, 0.148, 0.022), "slate", rot=(0.26, 0, 0), bevel=0.003, fit_tile=True)
    for px in (cx - 0.195, cx - 0.078, cx + 0.078, cx + 0.195):
        add_bm_box(bm, (px, cy - 0.260, gz + 0.148), (0.018, 0.018, 0.200), "timber")
        add_bm_box(bm, (px, cy - 0.244, gz + 0.232), (0.014, 0.040, 0.012), "timber", rot=(0.65, 0, 0))
    for side in (-1, 1):
        add_bm_box(bm, (cx + side * 0.136, cy - 0.260, gz + 0.104), (0.125, 0.015, 0.014), "timber")
        add_bm_box(bm, (cx + side * 0.136, cy - 0.260, gz + 0.068), (0.125, 0.012, 0.012), "timber")
    # Neatly stacked firewood logs tucked under the west gable eave
    for row_l in range(3):
        for col_l in range(4):
            add_bm_cyl(
                bm,
                (cx - 0.285, cy - 0.06 + col_l * 0.038, gz + 0.032 + row_l * 0.024),
                0.012,
                0.012,
                0.058,
                7,
                "bark",
                rot=(0, math.pi * 0.5, 0),
            )
    # Recessed paneled oak door + stone threshold + lintel + brass handle + warm lantern
    add_bm_box(bm, (cx, cy - 0.162, gz + 0.128), (0.074, 0.020, 0.142), "timber", bevel=0.003, fit_tile=True)
    add_bm_box(bm, (cx, cy - 0.168, gz + 0.204), (0.094, 0.022, 0.016), "timber")
    add_bm_box(bm, (cx + 0.024, cy - 0.175, gz + 0.124), (0.008, 0.008, 0.015), "brass")
    add_bm_box(bm, (cx - 0.060, cy - 0.178, gz + 0.194), (0.014, 0.014, 0.022), "brass")
    # Recessed 3D multi-pane windows (fit_tile=True + actual 3D timber muntin crossbars + angled wooden shutters!)
    for wx in (cx - 0.155, cx + 0.155):
        for wy_s in (-1, 1):
            wy = cy + wy_s * 0.161
            add_bm_box(bm, (wx, wy, gz + 0.202), (0.074, 0.014, 0.078), "window", fit_tile=True)
            # True 3D perimeter frame + crossed 3D muntin bars
            add_bm_box(bm, (wx, wy + wy_s * 0.009, gz + 0.202), (0.008, 0.008, 0.076), "timber")
            add_bm_box(bm, (wx, wy + wy_s * 0.009, gz + 0.202), (0.072, 0.008, 0.008), "timber")
            add_bm_box(bm, (wx, wy + wy_s * 0.011, gz + 0.160), (0.092, 0.022, 0.013), "stone", bevel=0.002)
            add_bm_box(bm, (wx, wy + wy_s * 0.010, gz + 0.244), (0.088, 0.020, 0.012), "timber", bevel=0.002)
            for sh_s in (-1, 1):
                add_bm_box(
                    bm,
                    (wx + sh_s * 0.049, wy + wy_s * 0.012, gz + 0.202),
                    (0.026, 0.010, 0.078),
                    "timber",
                    rot=(0, 0, -sh_s * wy_s * 0.22),
                    bevel=0.002,
                )
    # East gable recessed 3D multi-pane window facing the brook & bridge
    add_bm_box(bm, (cx + 0.261, cy, gz + 0.202), (0.014, 0.084, 0.078), "window", fit_tile=True)
    add_bm_box(bm, (cx + 0.270, cy, gz + 0.202), (0.008, 0.008, 0.076), "timber")
    add_bm_box(bm, (cx + 0.270, cy, gz + 0.202), (0.008, 0.082, 0.008), "timber")
    add_bm_box(bm, (cx + 0.271, cy, gz + 0.160), (0.022, 0.102, 0.013), "stone", bevel=0.002)
    add_bm_box(bm, (cx + 0.270, cy, gz + 0.244), (0.020, 0.098, 0.012), "timber", bevel=0.002)
    for sh_s in (-1, 1):
        add_bm_box(
            bm,
            (cx + 0.272, cy + sh_s * 0.056, gz + 0.202),
            (0.010, 0.026, 0.078),
            "timber",
            rot=(0, 0, sh_s * 0.24),
            bevel=0.002,
        )

    # 2. Arched Stone-and-Oak Footbridge spanning brook with dry-stone abutments & beveled planks
    br_spec = POCKET647_LAYOUT["bridge"]
    bx, by = br_spec["x"], br_spec["y"]
    for end_s in (-1, 1):
        add_bm_box(bm, (bx + end_s * 0.245, by, -0.005), (0.085, 0.225, 0.062), "stone", bevel=0.008, fit_tile=True)
    for step in range(-4, 5):
        sx = bx + step * 0.056
        arch = 0.064 * (1.0 - (step / 4.2) ** 2)
        tilt = -0.14 * (step / 4.2)
        add_bm_box(bm, (sx, by, 0.018 + arch), (0.050, 0.195, 0.016), "timber", rot=(0, tilt, 0), bevel=0.002)
    for ry in (by - 0.090, by + 0.090):
        for step in (-4, -2, 0, 2, 4):
            sx = bx + step * 0.056
            arch = 0.064 * (1.0 - (step / 4.2) ** 2)
            add_bm_box(bm, (sx, ry, 0.072 + arch), (0.016, 0.016, 0.108), "timber", bevel=0.002)
        for seg in range(-4, 4):
            sx0 = bx + seg * 0.056
            sx1 = bx + (seg + 1) * 0.056
            az0 = 0.124 + 0.064 * (1.0 - (seg / 4.2) ** 2)
            az1 = 0.124 + 0.064 * (1.0 - ((seg + 1) / 4.2) ** 2)
            mid_x = 0.5 * (sx0 + sx1)
            mid_z = 0.5 * (az0 + az1)
            ang_y = -math.atan2(az1 - az0, sx1 - sx0)
            seg_len = math.hypot(sx1 - sx0, az1 - az0) + 0.008
            add_bm_box(bm, (mid_x, ry, mid_z), (seg_len, 0.018, 0.016), "timber", rot=(0, ang_y, 0), bevel=0.002)

    # 3. Low wooden pasture fence bordering tilled soil plot + raised garden furrows
    for i in range(6):
        fx = -0.92 + i * 0.13
        fy = -0.20
        fz = island_height(fx, fy)
        add_bm_box(bm, (fx, fy, fz + 0.048), (0.018, 0.018, 0.098), "timber")
    add_bm_box(bm, (-0.59, -0.20, island_height(-0.59, -0.20) + 0.075), (0.68, 0.014, 0.014), "timber")
    add_bm_box(bm, (-0.59, -0.20, island_height(-0.59, -0.20) + 0.038), (0.68, 0.014, 0.014), "timber")
    # Raised timber-bordered kitchen garden bed with deep stone/timber foundation skirt so downslope edge stays grounded
    gard_spec = POCKET647_LAYOUT["garden"]
    gx_bed, gy_bed = gard_spec["x"], gard_spec["y"]
    gbz = island_height(gx_bed, gy_bed) + 0.012
    add_bm_box(bm, (gx_bed, gy_bed, gbz - 0.036), (0.436, 0.416, 0.088), "stone", bevel=0.003)
    add_bm_box(bm, (gx_bed, gy_bed, gbz + 0.008), (0.44, 0.42, 0.022), "soil", bevel=0.004, fit_tile=True)
    for bside in (-0.218, 0.218):
        add_bm_box(bm, (gx_bed + bside, gy_bed, gbz - 0.008), (0.020, 0.444, 0.084), "timber", bevel=0.002)
        add_bm_box(bm, (gx_bed, gy_bed + bside * 0.95, gbz - 0.008), (0.452, 0.020, 0.084), "timber", bevel=0.002)
    for row_i in range(4):
        ry = gy_bed - 0.135 + row_i * 0.090
        add_bm_box(bm, (gx_bed, ry, gbz + 0.020), (0.38, 0.042, 0.014), "soil", bevel=0.005)

    # 4. Canonical matte-black obsidian/titanium Gate/Door to the Great Universe (SSOT coordinates)
    gate_spec = POCKET647_LAYOUT["gate"]
    gx, gy = gate_spec["x"], gate_spec["y"]
    gz = island_height(gx, gy) - gate_spec["groundInset"]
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

    # 5. Human-tabletop-scale obsidian & brass plinth for the 5 kg Ecosphere + engraved Returner Message Tablet (SSOT)
    ped_spec = POCKET647_LAYOUT["pedestal"]
    px, py = ped_spec["x"], ped_spec["y"]
    pz = island_height(px, py) - ped_spec["groundInset"]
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
    bpy.context.scene["layoutHash"] = POCKET647_LAYOUT_HASH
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
        export_image_quality=42,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=10,
        export_draco_position_quantization=12,
        export_draco_normal_quantization=9,
        export_draco_texcoord_quantization=10,
    )
    print(f"[build-pocket647] Exported {out_path} ({os.path.getsize(out_path)} bytes, layoutHash={POCKET647_LAYOUT_HASH})")


if __name__ == "__main__":
    main()
