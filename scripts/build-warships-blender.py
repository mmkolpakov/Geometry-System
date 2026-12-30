#!/usr/bin/env python3
"""
Ephemeris Cycle 11 — Reproducible Blender 4.5 LTS Hard-Sci-Fi Warship Builder.

Builds 5 silhouette-distinct hard-sci-fi spacecraft (8k–15k tris each, nose-forward +X)
with sloped armored prows, spinal railguns, open space-frame truss bays, spherical cryo
dewars, louvered thermal radiators, point-defense turrets, RCS quads, and magnetic-pinch
fusion nozzles, paired with a 1024x1024 brushed-titanium armor trim atlas (UV0) and real
Blender Cycles GPU-baked Ambient Occlusion (UV1).

Exports Draco-compressed WebP GLBs (<= 420 KB each) with a shared-material fleet LOD
for each warship, directly into public/models/.

Usage:
  blender --background --factory-startup --python scripts/build-warships-blender.py
"""

import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS_DIR = os.path.join(REPO_ROOT, "public", "models")
ATLAS_DIR = "/tmp/ephemeris_warship_atlas_c11"
os.makedirs(ATLAS_DIR, exist_ok=True)
os.makedirs(MODELS_DIR, exist_ok=True)

ATLAS_SIZE = 1024
AO_BAKE_SIZE = 384


def configure_cycles():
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
    scene.cycles.samples = 16
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass


def generate_hull_atlas(size=ATLAS_SIZE):
    """Synthesize crisp hard-sci-fi titanium/ceramic/MLI armor plating PBR maps via numpy."""
    rng = np.random.default_rng(20261220)
    h_idx = np.zeros((size, size), dtype=np.float32)
    rough = np.full((size, size), 0.42, dtype=np.float32)
    metal = np.full((size, size), 0.80, dtype=np.float32)
    albedo = np.zeros((size, size, 3), dtype=np.float32)
    emissive = np.zeros((size, size, 3), dtype=np.float32)

    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)

    def load_resized_tile(tile_name, channel):
        """Load a cached CC0 channel and resize it with wrap-safe numpy indexing."""
        tile_dir = os.path.join(REPO_ROOT, ".cache", "cc0-pbr", tile_name)
        if not os.path.isdir(tile_dir):
            return None
        path = None
        for ext in ("jpg", "png"):
            candidate = os.path.join(tile_dir, f"{channel}.{ext}")
            if os.path.isfile(candidate):
                path = candidate
                break
        if path is None:
            return None
        try:
            image = bpy.data.images.load(path, check_existing=True)
            width, height = int(image.size[0]), int(image.size[1])
            if width < 1 or height < 1:
                return None
            pixels = np.empty(width * height * 4, dtype=np.float32)
            image.pixels.foreach_get(pixels)
            rgba = pixels.reshape((height, width, 4))[:, :, :3]
            y_idx = (np.arange(size, dtype=np.int64) * height // size) % height
            x_idx = (np.arange(size, dtype=np.int64) * width // size) % width
            return rgba[y_idx[:, None], x_idx[None, :], :].copy()
        except Exception as exc:
            print(f"[CC0] Could not load {tile_name}/{channel}: {exc}")
            return None

    photo_tiles = {}
    for tile_name in ():
        diffuse = load_resized_tile(tile_name, "diffuse")
        roughness = load_resized_tile(tile_name, "rough")
        normal = load_resized_tile(tile_name, "normal")
        metalness = load_resized_tile(tile_name, "metal")
        if diffuse is not None or roughness is not None or normal is not None or metalness is not None:
            photo_tiles[tile_name] = {
                "diffuse": diffuse,
                "rough": roughness,
                "normal": normal,
                "metal": metalness,
            }

    photo_albedo = None
    photo_rough = None
    photo_metal = None
    photo_normal = None
    if photo_tiles:
        x_norm = xx / max(1.0, float(size - 1))
        y_norm = yy / max(1.0, float(size - 1))
        dark_weight = np.clip((y_norm - 0.30) / 0.70, 0.0, 1.0) ** 1.35
        blue_weight = (
            np.clip((0.78 - y_norm) / 0.78, 0.0, 1.0)
            * np.clip((x_norm - 0.18) / 0.82, 0.0, 1.0)
        )
        tile_weights = {
            "armor_plate": np.ones((size, size), dtype=np.float32),
            "armor_plate_dark": dark_weight.astype(np.float32),
            "armor_plate_blue": blue_weight.astype(np.float32),
        }

        def blend_photo_channel(channel):
            available = [
                (tile_weights[tile_name], photo_tiles[tile_name][channel])
                for tile_name in tile_weights
                if tile_name in photo_tiles and photo_tiles[tile_name][channel] is not None
            ]
            if not available:
                return None
            result = np.zeros((size, size, 3), dtype=np.float32)
            channel_weight = np.zeros((size, size), dtype=np.float32)
            for weight, values in available:
                result += values * weight[:, :, None]
                channel_weight += weight
            return result / np.maximum(channel_weight, 1e-5)[:, :, None]

        photo_albedo = blend_photo_channel("diffuse")
        photo_rough = blend_photo_channel("rough")
        photo_metal = blend_photo_channel("metal")
        photo_normal = blend_photo_channel("normal")

    brush_x = rng.normal(0.0, 0.014, (size, 1)).astype(np.float32)
    grain = rng.normal(0.0, 0.011, (size, size)).astype(np.float32)
    base_col = np.array([0.45, 0.49, 0.55], dtype=np.float32)
    albedo[:, :, 0] = np.clip(base_col[0] + brush_x + grain, 0.14, 0.92)
    albedo[:, :, 1] = np.clip(base_col[1] + brush_x + grain, 0.14, 0.92)
    albedo[:, :, 2] = np.clip(base_col[2] + brush_x + grain, 0.16, 0.95)
    if photo_albedo is not None:
        photo_mean = np.maximum(photo_albedo.mean(axis=(0, 1)), 1e-3)
        photo_surface = np.clip(photo_albedo * (base_col / photo_mean)[None, None, :] * 1.15, 0.08, 0.96)
        albedo = np.clip(albedo * 0.34 + photo_surface * 0.66, 0.05, 0.98)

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
                albedo[y0:y1, x0:x1, 0] = np.clip(albedo[y0:y1, x0:x1, 0] + tone - cool * 0.5, 0.10, 0.86)
                albedo[y0:y1, x0:x1, 1] = np.clip(albedo[y0:y1, x0:x1, 1] + tone, 0.10, 0.86)
                albedo[y0:y1, x0:x1, 2] = np.clip(albedo[y0:y1, x0:x1, 2] + tone + cool, 0.12, 0.89)

                h_val = rng.uniform(0.35, 0.95) * height_amp
                h_idx[y0:y1, x0:x1] += h_val
                rough[y0:y1, x0:x1] = np.clip(rng.uniform(min_r, max_r) + grain[y0:y1, x0:x1] * 2.0, 0.18, 0.92)
                metal[y0:y1, x0:x1] = np.clip(rng.uniform(min_m, max_m), 0.25, 0.96)

                s = seam_px
                h_idx[y0:min(y1, y0 + s), x0:x1] -= height_amp * 1.2
                h_idx[max(y0, y1 - s):y1, x0:x1] -= height_amp * 1.2
                h_idx[y0:y1, x0:min(x1, x0 + s)] -= height_amp * 1.2
                h_idx[y0:y1, max(x0, x1 - s):x1] -= height_amp * 1.2

                albedo[y0:min(y1, y0 + s), x0:x1] *= 0.40
                albedo[max(y0, y1 - s):y1, x0:x1] *= 0.40
                albedo[y0:y1, x0:min(x1, x0 + s)] *= 0.40
                albedo[y0:y1, max(x0, x1 - s):x1] *= 0.40

                if nx <= 12 and (x1 - x0) > 24 and (y1 - y0) > 24:
                    pad = s + 5
                    for ry in (y0 + pad, y1 - pad):
                        for rx in (x0 + pad, x1 - pad):
                            h_idx[ry - 2:ry + 2, rx - 2:rx + 2] += height_amp * 0.48
                if nx <= 10 and (x1 - x0) > 20 and (y1 - y0) > 20:
                    eb = s + 2
                    albedo[y0 + s:y0 + eb, x0 + s:x1 - s] = np.clip(albedo[y0 + s:y0 + eb, x0 + s:x1 - s] * 1.22, 0.0, 0.94)
                    rough[y0 + s:y0 + eb, x0 + s:x1 - s] = np.clip(rough[y0 + s:y0 + eb, x0 + s:x1 - s] * 0.68, 0.16, 0.92)

                roll = rng.random()
                if nx <= 10 and roll < 0.08:
                    # Subtle industrial titanium-slate structural band (no garish orange hazard confetti)
                    stripe_h = max(3, (y1 - y0) // 8)
                    sy = y0 + (y1 - y0) // 3
                    albedo[sy:sy + stripe_h, x0 + s + 2:x1 - s - 2] = np.array([0.24, 0.28, 0.34], dtype=np.float32)
                    rough[sy:sy + stripe_h, x0 + s + 2:x1 - s - 2] = 0.58
                    metal[sy:sy + stripe_h, x0 + s + 2:x1 - s - 2] = 0.62
                elif nx <= 10 and roll < 0.18:
                    stripe_h = max(3, (y1 - y0) // 7)
                    sy = y0 + (y1 - y0) // 2
                    albedo[sy:sy + stripe_h, x0 + s + 2:x1 - s - 2] = np.array([0.30, 0.39, 0.49], dtype=np.float32)
                    rough[sy:sy + stripe_h, x0 + s + 2:x1 - s - 2] = 0.54
                    metal[sy:sy + stripe_h, x0 + s + 2:x1 - s - 2] = 0.45
                elif nx <= 10 and roll < 0.30:
                    # Matte carbon-ceramic Whipple micrometeoroid armor tile
                    albedo[y0 + s:y1 - s, x0 + s:x1 - s] *= 0.64
                    rough[y0 + s:y1 - s, x0 + s:x1 - s] = 0.72
                    metal[y0 + s:y1 - s, x0 + s:x1 - s] = 0.30
                elif nx <= 10 and roll < 0.36:
                    # Restrained thermal MLI titanium-bronze insulation bay
                    albedo[y0 + s + 2:y1 - s - 2, x0 + s + 2:x1 - s - 2] = np.array([0.62, 0.52, 0.34], dtype=np.float32)
                    rough[y0 + s + 2:y1 - s - 2, x0 + s + 2:x1 - s - 2] = 0.34
                    metal[y0 + s + 2:y1 - s - 2, x0 + s + 2:x1 - s - 2] = 0.86
                    h_idx[y0 + s + 2:y1 - s - 2, x0 + s + 2:x1 - s - 2] += rng.normal(
                        0.0, 0.22, (max(1, y1 - y0 - 2 * s - 4), max(1, x1 - x0 - 2 * s - 4))
                    ).astype(np.float32)

    draw_plate_grid(8, 8, 3, 0.88, 0.08, 0.26, 0.58, 0.66, 0.90)
    draw_plate_grid(24, 24, 2, 0.38, 0.028, 0.32, 0.66, 0.58, 0.88)
    if photo_rough is not None:
        rough_photo = np.clip(photo_rough.mean(axis=2), 0.12, 0.96)
        rough = np.clip(rough * 0.72 + rough_photo * 0.28, 0.16, 0.94)
    if photo_metal is not None:
        metal_photo = np.clip(photo_metal.mean(axis=2), 0.12, 0.96)
        metal = np.clip(metal * 0.72 + metal_photo * 0.28, 0.25, 0.96)

    for y in range(size // 4, (size // 4) + 64, 8):
        h_idx[y:y + 3, :] -= 0.78

    # Restrained micro-viewport strips (18 subtle bands instead of 95 random yellow-confetti patches)
    for _ in range(18):
        wx = int(rng.integers(32, size - 72))
        wy = int(rng.integers(32, size - 32))
        count = int(rng.integers(3, 6))
        warm = rng.random() < 0.72
        wcol = np.array([0.92, 0.74, 0.44], dtype=np.float32) if warm else np.array([0.52, 0.82, 0.96], dtype=np.float32)
        for k in range(count):
            px = wx + k * 7
            if px + 3 < size:
                emissive[wy:wy + 2, px:px + 3] = wcol * rng.uniform(0.32, 0.52)
                albedo[wy:wy + 2, px:px + 3] = np.clip(wcol * 0.55, 0.14, 0.92)

    wx_n = np.sin(xx * 0.017) * np.cos(yy * 0.023) * 0.5 + 0.5
    albedo = np.clip(albedo * (0.88 + 0.12 * wx_n)[:, :, None], 0.0, 1.0)

    dx = (np.roll(h_idx, -1, axis=1) - np.roll(h_idx, 1, axis=1)) * 2.5
    dy = (np.roll(h_idx, -1, axis=0) - np.roll(h_idx, 1, axis=0)) * 2.5
    nx_n, ny_n, nz_n = -dx, dy, np.ones_like(h_idx)
    norm_len = np.sqrt(nx_n * nx_n + ny_n * ny_n + nz_n * nz_n) + 1e-6
    normal_rgb = np.stack([
        (nx_n / norm_len) * 0.5 + 0.5,
        (ny_n / norm_len) * 0.5 + 0.5,
        (nz_n / norm_len) * 0.5 + 0.5,
    ], axis=-1)
    if photo_normal is not None:
        procedural_normal = normal_rgb * 2.0 - 1.0
        photographic_normal = np.clip(photo_normal, 0.0, 1.0) * 2.0 - 1.0
        blended_normal = procedural_normal * 0.72 + photographic_normal * 0.28
        normal_len = np.linalg.norm(blended_normal, axis=-1, keepdims=True) + 1e-6
        normal_rgb = np.clip(blended_normal / normal_len * 0.5 + 0.5, 0.0, 1.0)

    rm_rgb = np.stack([
        np.ones_like(rough),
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
        "rm": save_png(rm_rgb, "rm.png", "Non-Color"),
        "normal": save_png(normal_rgb, "normal.png", "Non-Color"),
        "emissive": save_png(emissive, "emissive.png", "sRGB"),
    }


def generate_radiator_atlas(width=512, height=256):
    """Synthesize hard-sci-fi thermal radiator PBR maps with 3 explicit UV zones:
      - Zone A (u in [0.00, 0.25]): Cold dark titanium-carbon structural frame & stiffening ribs (0 emission).
      - Zone B (u in [0.27, 0.63]): 3D relief coolant tubes with Stefan-Boltzmann cherry->charcoal gradient along v.
      - Zone C (u in [0.66, 1.00]): Recessed matte carbon-ceramic fin louver substrate (cooler than tubes).
    """
    rng = np.random.default_rng(20261230)
    yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
    u = xx / max(1.0, float(width - 1))
    v = yy / max(1.0, float(height - 1))

    # Spanwise coordinate s in [0, 1]: s=0 at hot root collector manifold, s=1 at cooled outer tip
    s = np.clip((v - 0.03) / 0.94, 0.0, 1.0)

    albedo = np.zeros((height, width, 3), dtype=np.float32)
    rough = np.full((height, width), 0.78, dtype=np.float32)
    metal = np.full((height, width), 0.16, dtype=np.float32)
    h_idx = np.zeros((height, width), dtype=np.float32)
    emissive_lin = np.zeros((height, width, 3), dtype=np.float32)

    micro_grain = rng.normal(0.0, 0.008, (height, width)).astype(np.float32)
    brush_v = rng.normal(0.0, 0.012, (1, width)).astype(np.float32)

    # --- Zone A: Cold dark titanium-carbon structural perimeter frame, collector & stiffening ribs ---
    mask_a = u <= 0.26
    frame_base = np.array([0.125, 0.145, 0.178], dtype=np.float32)
    for c in range(3):
        albedo[:, :, c] = np.where(
            mask_a,
            np.clip(frame_base[c] + brush_v * 0.7 + micro_grain, 0.06, 0.28),
            albedo[:, :, c],
        )
    rough = np.where(mask_a, np.clip(0.34 + micro_grain * 3.0, 0.24, 0.46), rough)
    metal = np.where(mask_a, 0.85, metal)
    # Subtle machined structural seam grooves across the dark frame
    frame_seam = (np.abs(np.sin(v * math.pi * 10.0)) < 0.06).astype(np.float32)
    h_idx = np.where(mask_a, -0.35 * frame_seam + brush_v * 1.4, h_idx)
    albedo = np.where(mask_a[:, :, None] & (frame_seam[:, :, None] > 0.5), albedo * 0.65, albedo)

    # --- Stefan-Boltzmann radiative cooling curve T(s) = T0 * (1 + k*s)^(-1/3) ---
    # Heat rejection along liquid-metal/heat-pipe span: incandescent cherry-amber near root manifold,
    # dropping steeply via Wien's law through deep crimson to pitch-dark graphite-charcoal at tips.
    t_root = 1230.0
    t_tube = t_root * np.power(1.0 + 1.95 * s, -1.0 / 3.0)
    # Wien visible blackbody attenuation normalized at root
    wien_r = np.exp(22480.0 * (1.0 / t_root - 1.0 / t_tube))
    wien_g = np.exp(26640.0 * (1.0 / t_root - 1.0 / t_tube))
    wien_b = np.exp(31400.0 * (1.0 / t_root - 1.0 / t_tube))
    # Smooth thermal cutoff before outer tip so outer ~25% is completely cooled dark graphite
    tip_fade = np.clip((0.78 - s) / 0.26, 0.0, 1.0)
    tip_fade = tip_fade * tip_fade * (3.0 - 2.0 * tip_fade)
    # Slight thermal boundary layer right at root collar clamp (s < 0.03)
    root_ramp = np.clip(s / 0.035, 0.35, 1.0)

    # --- Zone B: 3D Relief Heat-Rejection Coolant Tubes (u in [0.26, 0.64]) ---
    mask_b = (u > 0.26) & (u <= 0.65)
    u_b = np.clip((u - 0.27) / 0.36, 0.0, 1.0)
    # Fine longitudinal capillary sub-flutes along each 3D tube
    flute_wave = 0.5 + 0.5 * np.cos(u_b * math.tau * 4.0)
    tube_ridge = 0.64 + 0.36 * np.power(flute_wave, 0.75)
    # Albedo: dark silicon-carbide / pyrolytic graphite, subtly warm-oxidized near hot root
    hot_ox = np.clip(1.0 - s * 2.2, 0.0, 1.0)
    tube_alb_r = 0.068 + 0.045 * hot_ox + micro_grain * 0.6
    tube_alb_g = 0.072 + 0.008 * hot_ox + micro_grain * 0.6
    tube_alb_b = 0.082 - 0.012 * hot_ox + micro_grain * 0.6
    albedo[:, :, 0] = np.where(mask_b, np.clip(tube_alb_r, 0.04, 0.16), albedo[:, :, 0])
    albedo[:, :, 1] = np.where(mask_b, np.clip(tube_alb_g, 0.04, 0.16), albedo[:, :, 1])
    albedo[:, :, 2] = np.where(mask_b, np.clip(tube_alb_b, 0.04, 0.16), albedo[:, :, 2])
    rough = np.where(mask_b, np.clip(0.68 - 0.08 * flute_wave + micro_grain * 2.0, 0.52, 0.84), rough)
    metal = np.where(mask_b, 0.28, metal)
    h_idx = np.where(mask_b, 0.55 * flute_wave, h_idx)

    # Tube linear emission: deep incandescent cherry-amber at root -> crimson -> dark ember -> 0 graphite
    tube_env = tip_fade * root_ramp * tube_ridge
    emissive_lin[:, :, 0] = np.where(mask_b, 1.12 * np.power(wien_r, 0.72) * tube_env, emissive_lin[:, :, 0])
    emissive_lin[:, :, 1] = np.where(mask_b, 0.105 * np.power(wien_g, 0.92) * tube_env, emissive_lin[:, :, 1])
    emissive_lin[:, :, 2] = np.where(mask_b, 0.009 * np.power(wien_b, 1.10) * tube_env, emissive_lin[:, :, 2])

    # --- Zone C: Recessed Matte Carbon-Ceramic Louver Substrate (u > 0.65) ---
    mask_c = u > 0.65
    u_c = np.clip((u - 0.66) / 0.34, 0.0, 1.0)
    # Fine horizontal heat-sink micro-louvers + vertical micro-capillary fins
    louver_h = 0.5 + 0.5 * np.sin(v * math.tau * 28.0)
    cap_u = 0.5 + 0.5 * np.sin(u_c * math.tau * 18.0)
    sub_pattern = 0.65 * louver_h + 0.35 * cap_u
    sub_shade = 0.80 + 0.20 * sub_pattern
    albedo[:, :, 0] = np.where(mask_c, np.clip(0.054 * sub_shade + micro_grain * 0.5, 0.03, 0.10), albedo[:, :, 0])
    albedo[:, :, 1] = np.where(mask_c, np.clip(0.058 * sub_shade + micro_grain * 0.5, 0.03, 0.10), albedo[:, :, 1])
    albedo[:, :, 2] = np.where(mask_c, np.clip(0.068 * sub_shade + micro_grain * 0.5, 0.03, 0.11), albedo[:, :, 2])
    rough = np.where(mask_c, np.clip(0.86 + micro_grain * 2.0, 0.76, 0.95), rough)
    metal = np.where(mask_c, 0.10, metal)
    h_idx = np.where(mask_c, 0.72 * louver_h + 0.32 * cap_u, h_idx)

    # Substrate is visibly cooler than the direct coolant tubes (soft warm thermal glow only near root)
    sub_tip_fade = np.clip((0.58 - s) / 0.28, 0.0, 1.0)
    sub_tip_fade = sub_tip_fade * sub_tip_fade * (3.0 - 2.0 * sub_tip_fade)
    sub_env = sub_tip_fade * root_ramp * (0.45 + 0.55 * cap_u)
    emissive_lin[:, :, 0] = np.where(mask_c, 0.36 * np.power(wien_r, 0.92) * sub_env, emissive_lin[:, :, 0])
    emissive_lin[:, :, 1] = np.where(mask_c, 0.032 * np.power(wien_g, 1.15) * sub_env, emissive_lin[:, :, 1])
    emissive_lin[:, :, 2] = np.where(mask_c, 0.002 * np.power(wien_b, 1.30) * sub_env, emissive_lin[:, :, 2])

    # Encode linear emission into sRGB for PNG/WebP storage (glTF decodes sRGB -> linear)
    emissive_srgb = np.power(np.clip(emissive_lin, 0.0, 1.0), 1.0 / 2.2)

    dx = (np.roll(h_idx, -1, axis=1) - np.roll(h_idx, 1, axis=1)) * 2.2
    dy = (np.roll(h_idx, -1, axis=0) - np.roll(h_idx, 1, axis=0)) * 2.2
    # Suppress cross-zone normal seam spikes along zone gutters
    for gx in (int(0.26 * width), int(0.65 * width)):
        dx[:, max(0, gx - 2):min(width, gx + 3)] = 0.0
    nx_n, ny_n, nz_n = -dx, dy, np.ones_like(h_idx)
    norm_len = np.sqrt(nx_n * nx_n + ny_n * ny_n + nz_n * nz_n) + 1e-6
    normal_rgb = np.stack([
        (nx_n / norm_len) * 0.5 + 0.5,
        (ny_n / norm_len) * 0.5 + 0.5,
        (nz_n / norm_len) * 0.5 + 0.5,
    ], axis=-1)

    rm_rgb = np.stack([
        np.ones_like(rough),
        np.clip(rough, 0.20, 0.96),
        np.clip(metal, 0.06, 0.94),
    ], axis=-1)

    def save_rad_png(arr_rgb, filename, colorspace="sRGB"):
        path = os.path.join(ATLAS_DIR, filename)
        rgba = np.ones((height, width, 4), dtype=np.float32)
        rgba[:, :, :3] = np.clip(arr_rgb, 0.0, 1.0)
        img = bpy.data.images.new(filename, width=width, height=height, alpha=False)
        img.colorspace_settings.name = colorspace
        img.pixels.foreach_set(rgba.ravel())
        img.filepath_raw = path
        img.file_format = "PNG"
        img.save()
        bpy.data.images.remove(img)
        return path

    return {
        "albedo": save_rad_png(albedo, "rad_albedo.png", "sRGB"),
        "rm": save_rad_png(rm_rgb, "rad_rm.png", "Non-Color"),
        "normal": save_rad_png(normal_rgb, "rad_normal.png", "Non-Color"),
        "emissive": save_rad_png(emissive_srgb, "rad_emissive.png", "sRGB"),
    }


def make_radiator_material(name, rad_atlas_paths, emission_strength=1.45):
    """PBR material for hard-sci-fi thermal radiators: cold dark titanium-carbon frame + glowing inner heat-pipes."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    uv0 = nt.nodes.new("ShaderNodeUVMap")
    uv0.uv_map = "UVMap"

    def load_tex(path, non_color=False):
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.extension = "EXTEND"
        img = bpy.data.images.load(path, check_existing=True)
        if non_color:
            img.colorspace_settings.name = "Non-Color"
        tex.image = img
        nt.links.new(uv0.outputs["UV"], tex.inputs["Vector"])
        return tex

    t_alb = load_tex(rad_atlas_paths["albedo"], False)
    t_rm = load_tex(rad_atlas_paths["rm"], True)
    t_nrm = load_tex(rad_atlas_paths["normal"], True)
    t_emi = load_tex(rad_atlas_paths["emissive"], False)

    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(t_rm.outputs["Color"], sep.inputs["Color"])

    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.inputs["Strength"].default_value = 0.85
    nt.links.new(t_nrm.outputs["Color"], nrm_node.inputs["Color"])

    nt.links.new(t_alb.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(t_emi.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def make_hull_material(name, atlas_paths, tint=(1.0, 1.0, 1.0)):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    uv0 = nt.nodes.new("ShaderNodeUVMap")
    uv0.uv_map = "UVMap"

    def load_tex(path, non_color=False):
        tex = nt.nodes.new("ShaderNodeTexImage")
        img = bpy.data.images.load(path, check_existing=True)
        if non_color:
            img.colorspace_settings.name = "Non-Color"
        tex.image = img
        nt.links.new(uv0.outputs["UV"], tex.inputs["Vector"])
        return tex

    t_alb = load_tex(atlas_paths["albedo"], False)
    t_rm = load_tex(atlas_paths["rm"], True)
    t_nrm = load_tex(atlas_paths["normal"], True)
    t_emi = load_tex(atlas_paths["emissive"], False)

    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(t_rm.outputs["Color"], sep.inputs["Color"])

    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.inputs["Strength"].default_value = 1.0
    nt.links.new(t_nrm.outputs["Color"], nrm_node.inputs["Color"])

    tint_node = nt.nodes.new("ShaderNodeRGB")
    tint_node.outputs["Color"].default_value = (*tint, 1.0)
    mix = nt.nodes.new("ShaderNodeMixRGB")
    mix.blend_type = "MULTIPLY"
    mix.inputs["Fac"].default_value = 1.0
    nt.links.new(t_alb.outputs["Color"], mix.inputs[1])
    nt.links.new(tint_node.outputs["Color"], mix.inputs[2])
    nt.links.new(mix.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(t_emi.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 1.35
    return mat


def make_engine_material(name, hex_rgb=(0.95, 0.28, 0.06), strength=1.5, base_rgb=(0.16, 0.035, 0.012), metallic=0.72, roughness=0.24):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (base_rgb[0], base_rgb[1], base_rgb[2], 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Emission Color"].default_value = (hex_rgb[0], hex_rgb[1], hex_rgb[2], 1.0)
    bsdf.inputs["Emission Strength"].default_value = strength
    return mat


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    configure_cycles()


def add_box(bm, loc, scale, rot=(0.0, 0.0, 0.0), bevel=0.0):
    m = Matrix.Translation(loc) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X") @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    verts = res["verts"]
    if bevel > 0.0:
        edges = list({e for v in verts if v.is_valid for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)


def add_cyl(bm, loc, r1, r2, depth, segs=12, rot=(0.0, math.pi / 2, 0.0)):
    m = Matrix.Translation(loc) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth, matrix=m)


def add_sphere(bm, loc, r, u_seg=12, v_seg=8):
    m = Matrix.Translation(loc)
    bmesh.ops.create_uvsphere(bm, u_segments=u_seg, v_segments=v_seg, radius=r, matrix=m)


def add_torus(bm, loc, major_r, minor_r, maj_seg=28, min_seg=10, rot=(0.0, math.pi / 2, 0.0)):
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


def add_strut(bm, p0, p1, radius=0.009, segs=6):
    v0, v1 = Vector(p0), Vector(p1)
    dv = v1 - v0
    length = dv.length
    if length < 1e-4:
        return
    mid = (v0 + v1) * 0.5
    rot = dv.to_track_quat("Z", "Y").to_euler("XYZ")
    add_cyl(bm, tuple(mid), radius, radius, length, segs, tuple(rot))


def add_truss_bay(bm, x0, x1, half_y, half_z, bays=4, r=0.008):
    """Open hard-sci-fi 3D triangular space-frame truss section between x0 and x1."""
    corners = [(-half_y, -half_z), (half_y, -half_z), (half_y, half_z), (-half_y, half_z)]
    for cy, cz in corners:
        add_strut(bm, (x0, cy, cz), (x1, cy, cz), r * 1.15, 6)
    for b in range(bays + 1):
        bx = x0 + (x1 - x0) * (b / bays)
        for c in range(4):
            y0, z0 = corners[c]
            y1, z1 = corners[(c + 1) % 4]
            add_strut(bm, (bx, y0, z0), (bx, y1, z1), r * 0.9, 5)
            if b < bays:
                bx_n = x0 + (x1 - x0) * ((b + 1) / bays)
                if (b + c) % 2 == 0:
                    add_strut(bm, (bx, y0, z0), (bx_n, y1, z1), r * 0.72, 5)
                else:
                    add_strut(bm, (bx, y1, z1), (bx_n, y0, z0), r * 0.72, 5)


def _beveled_rect_profile(hw, ht, ch=0.003):
    """8-vertex chamfered rectangle profile in local (width, thickness) cross-section."""
    c = min(ch, hw * 0.38, ht * 0.38)
    return [
        (-hw + c, -ht),
        (hw - c, -ht),
        (hw, -ht + c),
        (hw, ht - c),
        (hw - c, ht),
        (-hw + c, ht),
        (-hw, ht - c),
        (-hw, -ht + c),
    ]


def _hex_pipe_profile(hw, ht):
    """6-vertex flattened heat-pipe cross-section."""
    return [
        (-hw * 0.65, -ht),
        (hw * 0.65, -ht),
        (hw, 0.0),
        (hw * 0.65, ht),
        (-hw * 0.65, ht),
        (-hw, 0.0),
    ]


def _add_uv_swept_prism(bm, uv_layer, rings, u_min, u_max, v_values, cap_ends=True):
    """Create a swept multi-segment prism with explicit per-loop UV coordinates."""
    bm_rings = [[bm.verts.new(p) for p in ring] for ring in rings]
    n_sides = len(rings[0])
    half_n = max(1, n_sides / 2.0)

    def u_for_side(j):
        frac = (j / half_n) if j <= half_n else ((n_sides - j) / half_n)
        return u_min + (u_max - u_min) * max(0.0, min(1.0, frac))

    for i in range(len(bm_rings) - 1):
        r0 = bm_rings[i]
        r1 = bm_rings[i + 1]
        v0 = v_values[i]
        v1 = v_values[i + 1]
        for j in range(n_sides):
            nj = (j + 1) % n_sides
            u0 = u_for_side(j)
            u1 = u_for_side(nj)
            try:
                f = bm.faces.new((r0[j], r0[nj], r1[nj], r1[j]))
            except ValueError:
                continue
            uvs = ((u0, v0), (u1, v0), (u1, v1), (u0, v1))
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv

    if cap_ends and len(bm_rings) >= 2:
        u_mid = 0.5 * (u_min + u_max)
        for ring_verts, v_cap, rev in ((bm_rings[0], v_values[0], True), (bm_rings[-1], v_values[-1], False)):
            seq = tuple(reversed(ring_verts)) if rev else tuple(ring_verts)
            try:
                f = bm.faces.new(seq)
            except ValueError:
                continue
            for loop in f.loops:
                loop[uv_layer].uv = (u_mid, v_cap)


def add_radiator_panel(
    bm,
    x_center,
    root_len,
    r_root,
    span,
    thickness,
    axis="Y",
    sign=1,
    tubes=7,
    bays=3,
    sweep_fwd_ratio=0.38,
    sweep_aft_ratio=0.04,
):
    """Hard-sci-fi swept trapezoidal thermal radiator with cold dark titanium-carbon perimeter frame,
    longitudinal root coolant collector, transverse stiffening ribs, and 3D relief Stefan-Boltzmann heat-pipes."""
    uv_layer = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")

    if axis == "Y":
        rot_x = 0.0 if sign > 0 else math.pi
    else:
        rot_x = (math.pi * 0.5) if sign > 0 else (-math.pi * 0.5)
    m_panel = Matrix.Rotation(rot_x, 4, "X") @ Matrix.Translation((x_center, r_root, 0.0))

    def to_w(lx, lr, lt):
        return m_panel @ Vector((lx, lr, lt))

    x_fwd0 = 0.50 * root_len
    x_aft0 = -0.50 * root_len
    x_fwd1 = 0.50 * root_len - sweep_fwd_ratio * root_len
    x_aft1 = -0.50 * root_len + sweep_aft_ratio * root_len
    tip_len = max(0.08, x_fwd1 - x_aft1)

    def chord_bounds(s):
        return (
            x_aft0 + (x_aft1 - x_aft0) * s,
            x_fwd0 + (x_fwd1 - x_fwd0) * s,
        )

    def v_from_s(s):
        return 0.03 + 0.94 * max(0.0, min(1.0, s))

    # 1. Recessed swept carbon-ceramic louver substrate (Zone C: u in [0.68, 0.97])
    core_s_steps = (0.005, 0.25, 0.50, 0.75, 0.995)
    ht_core = thickness * 0.35
    core_rings = []
    core_vs = []
    for s in core_s_steps:
        xa, xf = chord_bounds(s)
        lr = s * span
        # Clean 6-vertex slab cross-section spanning chord from xa+inset to xf-inset
        x0 = xa + 0.008
        x1 = xf - 0.008
        core_rings.append([
            to_w(x0, lr, -ht_core),
            to_w(x1, lr, -ht_core),
            to_w(x1, lr, 0.0),
            to_w(x1, lr, ht_core),
            to_w(x0, lr, ht_core),
            to_w(x0, lr, 0.0),
        ])
        core_vs.append(v_from_s(s))
    _add_uv_swept_prism(bm, uv_layer, core_rings, 0.68, 0.97, core_vs, cap_ends=True)

    # 2. 3D Relief Heat-Rejection Coolant Tubes (Zone B: u in [0.29, 0.61])
    tube_s_steps = (0.0, 0.18, 0.38, 0.60, 0.80, 0.99)
    hw_tube = min(0.011, max(0.0062, 0.27 * (tip_len / max(1, tubes))))
    ht_tube = thickness * 0.66
    pipe_prof = _hex_pipe_profile(hw_tube, ht_tube)
    for k in range(tubes):
        c_frac = 0.09 + 0.82 * (k / max(1, tubes - 1)) if tubes > 1 else 0.5
        rings = []
        vs = []
        for s in tube_s_steps:
            xa, xf = chord_bounds(s)
            xc = xa + c_frac * (xf - xa)
            lr = s * span
            rings.append([to_w(xc + dx, lr, dz) for dx, dz in pipe_prof])
            vs.append(v_from_s(s))
        _add_uv_swept_prism(bm, uv_layer, rings, 0.29, 0.61, vs, cap_ends=True)

    # 3. Cold Dark Titanium-Carbon Perimeter Structural Frame (Zone A: u in [0.02, 0.22])
    def add_chord_beam(lr_center, x_start, x_end, hr, ht, ch=0.0025):
        prof = _beveled_rect_profile(hr, ht, ch)
        rings = [
            [to_w(x_start, lr_center + dr, dz) for dr, dz in prof],
            [to_w(x_end, lr_center + dr, dz) for dr, dz in prof],
        ]
        _add_uv_swept_prism(bm, uv_layer, rings, 0.02, 0.22, (0.08, 0.92), cap_ends=True)

    # Swept Leading Edge Heavy Armor Spar
    lead_prof = _beveled_rect_profile(0.0165, thickness * 1.18, 0.0035)
    lead_rings = []
    lead_vs = []
    for s in (-0.02, 0.50, 1.015):
        _, xf = chord_bounds(s)
        lead_rings.append([to_w(xf + dx, s * span, dz) for dx, dz in lead_prof])
        lead_vs.append(v_from_s(s))
    _add_uv_swept_prism(bm, uv_layer, lead_rings, 0.02, 0.22, lead_vs, cap_ends=True)

    # Swept Trailing Edge Structural Spar
    trail_prof = _beveled_rect_profile(0.0135, thickness * 1.06, 0.0030)
    trail_rings = []
    trail_vs = []
    for s in (-0.02, 0.50, 1.015):
        xa, _ = chord_bounds(s)
        trail_rings.append([to_w(xa + dx, s * span, dz) for dx, dz in trail_prof])
        trail_vs.append(v_from_s(s))
    _add_uv_swept_prism(bm, uv_layer, trail_rings, 0.02, 0.22, trail_vs, cap_ends=True)

    # Longitudinal Root Heat-Exchanger Collector Manifold (housing rail + cylindrical coolant pipe)
    add_chord_beam(0.002, x_aft0 - 0.018, x_fwd0 + 0.018, 0.014, thickness * 1.25, 0.0035)
    pipe_r = thickness * 1.32
    cyl_prof = [
        (pipe_r * math.cos(a), pipe_r * math.sin(a))
        for a in (k * math.tau / 8.0 for k in range(8))
    ]
    coll_rings = [
        [to_w(x_aft0 - 0.024, -0.008 + dr, dz) for dr, dz in cyl_prof],
        [to_w(x_fwd0 + 0.024, -0.008 + dr, dz) for dr, dz in cyl_prof],
    ]
    _add_uv_swept_prism(bm, uv_layer, coll_rings, 0.02, 0.22, (0.06, 0.94), cap_ends=True)

    # Outer Tip Closure Cap / Bumper Rail
    add_chord_beam(span, x_aft1 - 0.014, x_fwd1 + 0.017, 0.0105, thickness * 1.02, 0.0025)

    # Transverse Structural Stiffening Ribs dividing the tube array into modular thermal bays
    for b in range(1, max(2, bays)):
        s_rib = b / float(bays)
        xa, xf = chord_bounds(s_rib)
        add_chord_beam(s_rib * span, xa - 0.006, xf + 0.006, 0.0082, thickness * 0.92, 0.002)

    # Leading & trailing root corner reinforcement gussets
    gusset_prof = _beveled_rect_profile(0.007, thickness * 0.98, 0.002)
    xa_g, xf_g = chord_bounds(0.16)
    for (x0, r0, x1, r1) in (
        (x_fwd0 - 0.08, 0.0, xf_g, 0.16 * span),
        (x_aft0 + 0.06, 0.0, xa_g, 0.16 * span),
    ):
        g_rings = [
            [to_w(x0 + dx, r0, dz) for dx, dz in gusset_prof],
            [to_w(x1 + dx, r1, dz) for dx, dz in gusset_prof],
        ]
        _add_uv_swept_prism(bm, uv_layer, g_rings, 0.02, 0.22, (0.10, 0.40), cap_ends=True)


def add_fusion_bell(bm, eng_bm, x_base, y, z, r_outer, depth=0.22):
    """Magnetic-pinch D-He3 fusion engine bell with cooling rings, gimbal collar & glowing plasma throat."""
    # Gimbal mounting ring + segmented bell
    add_cyl(bm, (x_base + 0.06, y, z), r_outer * 0.68, r_outer * 0.78, 0.06, 16)
    add_cyl(bm, (x_base, y, z), r_outer, r_outer * 0.64, depth, 18)
    # 3 external magnetic-confinement torus coils wrapping the bell
    for frac, rr in ((-0.36, r_outer * 1.05), (-0.12, r_outer * 0.94), (0.14, r_outer * 0.82)):
        add_torus(bm, (x_base + frac * depth, y, z), rr, r_outer * 0.085, 18, 6)
    # 4 external nozzle stiffening struts
    for k in range(4):
        a = k * math.pi * 0.5 + 0.4
        p0 = (x_base + depth * 0.40, y + math.cos(a) * r_outer * 0.62, z + math.sin(a) * r_outer * 0.62)
        p1 = (x_base - depth * 0.42, y + math.cos(a) * r_outer * 0.98, z + math.sin(a) * r_outer * 0.98)
        add_strut(bm, p0, p1, r_outer * 0.06, 5)
    # Inner glowing magnetic plasma throat + cyan plasma exit lip & exhaust pinch cone (visible from 3/4 bow/stern)
    add_cyl(eng_bm, (x_base - depth * 0.48, y, z), r_outer * 0.80, r_outer * 0.56, 0.065, 16)
    add_torus(eng_bm, (x_base - depth * 0.50, y, z), r_outer * 0.84, r_outer * 0.16, 18, 6)
    add_cyl(eng_bm, (x_base - depth * 0.62, y, z), r_outer * 0.24, r_outer * 0.56, 0.075, 16)


def add_turret(bm, loc, scale=1.0, flip_z=1.0):
    tx, ty, tz = loc
    add_cyl(bm, (tx, ty, tz), 0.055 * scale, 0.062 * scale, 0.024 * scale, 12, (0, 0, 0))
    add_box(bm, (tx, ty, tz + flip_z * 0.024 * scale), (0.12 * scale, 0.095 * scale, 0.042 * scale), bevel=0.005 * scale)
    for by in (-0.020 * scale, 0.020 * scale):
        add_cyl(bm, (tx + 0.085 * scale, ty + by, tz + flip_z * 0.028 * scale), 0.008 * scale, 0.006 * scale, 0.16 * scale, 8)
        add_cyl(bm, (tx + 0.048 * scale, ty + by, tz + flip_z * 0.028 * scale), 0.012 * scale, 0.011 * scale, 0.05 * scale, 8)


def add_rcs_quad(bm, loc, scale=1.0):
    rx, ry, rz = loc
    add_box(bm, (rx, ry, rz), (0.036 * scale, 0.036 * scale, 0.036 * scale), bevel=0.004 * scale)
    for dx, dy, dz, rot in (
        (0.024, 0, 0, (0, math.pi / 2, 0)),
        (-0.024, 0, 0, (0, math.pi / 2, 0)),
        (0, 0.024, 0, (math.pi / 2, 0, 0)),
        (0, 0, 0.024, (0, 0, 0)),
    ):
        add_cyl(bm, (rx + dx * scale, ry + dy * scale, rz + dz * scale), 0.008 * scale, 0.004 * scale, 0.018 * scale, 6, rot)


def finalize_mesh(name, bm, mat, smooth_angle_deg=32.0, bake_ao=False, preserve_uv=False):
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
    if not preserve_uv:
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(58.0), island_margin=0.007, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode="OBJECT")
    if mesh.uv_layers:
        mesh.uv_layers[0].name = "UVMap"
        mesh.uv_layers.active = mesh.uv_layers[0]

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

    if bake_ao:
        uv_ao = mesh.uv_layers.new(name="UVMap_AO")
        mesh.uv_layers.active = uv_ao
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.008)
        bpy.ops.object.mode_set(mode="OBJECT")

        nt = mat.node_tree
        ao_img = bpy.data.images.new(f"{name}_ao", width=AO_BAKE_SIZE, height=AO_BAKE_SIZE)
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
        mesh.uv_layers.active = mesh.uv_layers["UVMap"]

        gltf_group = bpy.data.node_groups.get("glTF Material Output")
        if gltf_group is None:
            gltf_group = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
            gltf_group.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
        gltf_out = nt.nodes.new("ShaderNodeGroup")
        gltf_out.node_tree = gltf_group
        nt.links.new(ao_tex.outputs["Color"], gltf_out.inputs["Occlusion"])

    return obj


def add_radiator_mount(bm, x_center, length, r_hull, r_panel_root, axis="Y", sign=1):
    """Rigid structural pylons, heat-exchanger root fairing, and coolant feed pipes clamping a radiator to the hull."""
    r_inner = r_hull - 0.032
    # Terminate cleanly inside the dark root collector manifold (lr in [-0.023, +0.016]) so struts never poke into Bay 1
    r_outer = r_panel_root + 0.005
    half_len = length * 0.5

    def pt(x, r):
        return (x, sign * r, 0.0) if axis == "Y" else (x, 0.0, sign * r)

    fair_scale = (length * 0.88, 0.034, 0.042) if axis == "Y" else (length * 0.88, 0.042, 0.034)
    add_box(bm, pt(x_center, r_hull + 0.004), fair_scale, bevel=0.005)
    collar_rot = (math.pi * 0.5, 0.0, 0.0) if axis == "Y" else (0.0, 0.0, 0.0)
    for frac in (-0.36, 0.0, 0.36):
        rx = x_center + frac * length
        add_strut(bm, pt(rx, r_inner), pt(rx, r_outer), 0.0125, 8)
        # Flanged coolant transfer collar at hull fairing exit
        add_cyl(bm, pt(rx, r_hull + 0.018), 0.019, 0.017, 0.014, 8, rot=collar_rot)
    add_strut(bm, pt(x_center + half_len * 0.92, r_inner), pt(x_center + half_len * 0.52, r_outer), 0.0095, 6)
    add_strut(bm, pt(x_center - half_len * 0.92, r_inner), pt(x_center - half_len * 0.52, r_outer), 0.0095, 6)


def add_whipple_truss_bow(bm, x_bulkhead, r_bulkhead, layers, segs=12, brace_count=6):
    """Engineered multi-layer Whipple shield assembly on a central armored stem with inter-layer stand-off trusses.

    `layers` is a sequence of `(x_aft, x_fwd, r_aft, r_fwd, rim_r)` tuples ordered aft-to-forward.
    """
    x_tip = layers[-1][1]
    stem_len = (x_tip - x_bulkhead) + 0.06
    add_cyl(bm, ((x_bulkhead - 0.04 + x_tip + 0.02) * 0.5, 0.0, 0.0), 0.046, 0.028, stem_len, 12)
    # Forward ablative stagnation nose cap (flush with forward Whipple bumper face)
    r_last_fwd = layers[-1][3]
    add_torus(bm, (x_tip, 0.0, 0.0), r_last_fwd * 0.98, 0.008, max(18, segs * 2), 6)
    add_cyl(bm, (x_tip + 0.024, 0.0, 0.0), r_last_fwd * 0.94, max(0.024, r_last_fwd * 0.34), 0.052, segs)

    prev_x = x_bulkhead
    prev_r = r_bulkhead
    for idx, (x_aft, x_fwd, r_aft, r_fwd, rim_r) in enumerate(layers):
        depth = max(0.018, x_fwd - x_aft)
        x_mid = (x_aft + x_fwd) * 0.5
        add_cyl(bm, (x_mid, 0.0, 0.0), r_aft, r_fwd, depth, segs)
        add_torus(bm, (x_aft + 0.006, 0.0, 0.0), r_aft * 0.99, rim_r, max(18, segs * 2), 6)
        # Radial stiffening ribs tying shield perimeter into the central stem
        for k in range(brace_count):
            a = k * math.tau / brace_count
            ca, sa = math.cos(a), math.sin(a)
            add_strut(bm, (x_aft + 0.004, ca * 0.025, sa * 0.025), (x_aft + 0.004, ca * (r_aft * 0.96), sa * (r_aft * 0.96)), 0.010, 6)
            # Load-transfer struts from previous stage/bulkhead
            r_anchor = prev_r * (0.90 if idx == 0 else 0.82)
            r_target = r_aft * 0.86
            add_strut(bm, (prev_x, ca * r_anchor, sa * r_anchor), (x_aft + 0.006, ca * r_target, sa * r_target), 0.011 if idx == 0 else 0.0095, 6)
            # Diagonal shear cross-brace to next vertex
            a_next = (k + 1) * math.tau / brace_count
            add_strut(
                bm,
                (prev_x, ca * r_anchor, sa * r_anchor),
                (x_aft + 0.006, math.cos(a_next) * r_target, math.sin(a_next) * r_target),
                0.0075,
                5,
            )
        prev_x = x_fwd - 0.006
        prev_r = r_fwd


def build_dreadnought(hull_mat, eng_mat, rad_mat):
    """Axial octagonal dreadnought with engineered forward Whipple armor, pylon-mounted X-radiators, and aft fusion bells."""
    bm = bmesh.new()
    eng_bm = bmesh.new()
    rad_bm = bmesh.new()
    add_cyl(bm, (0.05, 0.0, 0.0), 0.23, 0.19, 1.42, 8)
    add_cyl(bm, (0.76, 0.0, 0.0), 0.19, 0.13, 0.22, 8)
    add_whipple_truss_bow(
        bm,
        x_bulkhead=0.72,
        r_bulkhead=0.19,
        layers=[
            (0.84, 0.90, 0.34, 0.28, 0.013),
            (0.97, 1.03, 0.26, 0.17, 0.011),
        ],
        segs=8,
        brace_count=6,
    )
    add_truss_bay(bm, -0.76, -0.40, 0.19, 0.15, bays=4, r=0.010)
    for dy in (-0.12, 0.12):
        for dz in (-0.09, 0.09):
            add_sphere(bm, (-0.54, dy, dz), 0.065, 12, 8)
    for sy in (-1, 1):
        add_radiator_panel(rad_bm, -0.46, 0.58, 0.240, 0.245, 0.013, axis="Y", sign=sy, tubes=7, bays=3)
        add_radiator_mount(bm, -0.46, 0.58, 0.20, 0.240, axis="Y", sign=sy)
    for sz in (-1, 1):
        add_radiator_panel(rad_bm, -0.46, 0.50, 0.215, 0.205, 0.012, axis="Z", sign=sz, tubes=6, bays=3)
        add_radiator_mount(bm, -0.46, 0.50, 0.175, 0.215, axis="Z", sign=sz)
    add_box(bm, (-0.85, 0.0, 0.0), (0.28, 0.38, 0.29), bevel=0.018)
    for ey in (-0.115, 0.115):
        for ez in (-0.082, 0.082):
            add_fusion_bell(bm, eng_bm, -1.06, ey, ez, 0.078, 0.22)

    hull = finalize_mesh("dreadnought_hull", bm, hull_mat, bake_ao=True)
    engines = finalize_mesh("dreadnought_throats", eng_bm, eng_mat, bake_ao=False)
    radiators = finalize_mesh("dreadnought_radiators", rad_bm, rad_mat, bake_ao=False, preserve_uv=True)
    return [hull, engines, radiators]


def build_natural_selection(hull_mat, eng_mat, rad_mat):
    """Pearl-silver monolithic Asian Fleet cruiser with braced Whipple prow, pylon radiators, and outrigger fusion cluster."""
    bm = bmesh.new()
    eng_bm = bmesh.new()
    rad_bm = bmesh.new()
    add_cyl(bm, (0.12, 0.0, 0.0), 0.19, 0.15, 1.72, 12)
    add_cyl(bm, (0.94, 0.0, 0.0), 0.15, 0.09, 0.24, 12)
    add_whipple_truss_bow(
        bm,
        x_bulkhead=0.90,
        r_bulkhead=0.15,
        layers=[
            (1.00, 1.055, 0.28, 0.22, 0.012),
            (1.11, 1.16, 0.20, 0.12, 0.010),
        ],
        segs=12,
        brace_count=6,
    )
    for sy in (-1, 1):
        add_radiator_panel(rad_bm, -0.38, 0.62, 0.220, 0.205, 0.012, axis="Y", sign=sy, tubes=7, bays=3)
        add_radiator_mount(bm, -0.38, 0.62, 0.175, 0.220, axis="Y", sign=sy)
        add_sphere(bm, (-0.44, sy * 0.19, 0.0), 0.055, 12, 8)
    for sz in (-1, 1):
        add_radiator_panel(rad_bm, -0.42, 0.50, 0.210, 0.170, 0.011, axis="Z", sign=sz, tubes=6, bays=3)
        add_radiator_mount(bm, -0.42, 0.50, 0.175, 0.210, axis="Z", sign=sz)
    add_box(bm, (-0.80, 0.0, 0.0), (0.34, 0.28, 0.22), bevel=0.016)
    add_fusion_bell(bm, eng_bm, -1.04, 0.0, 0.0, 0.082, 0.21)
    # Outrigger engine pods & swept structural pylons for port/starboard fusion bells
    for sy in (-1, 1):
        add_box(bm, (-0.87, sy * 0.25, 0.0), (0.16, 0.11, 0.11), bevel=0.012)
        add_box(bm, (-0.82, sy * 0.17, 0.0), (0.18, 0.14, 0.06), bevel=0.008)
        add_strut(bm, (-0.68, sy * 0.13, 0.0), (-0.88, sy * 0.25, 0.0), 0.014, 6)
        add_fusion_bell(bm, eng_bm, -1.02, sy * 0.25, 0.0, 0.062, 0.19)

    hull = finalize_mesh("natural_selection_hull", bm, hull_mat, bake_ao=True)
    engines = finalize_mesh("natural_selection_throats", eng_bm, eng_mat, bake_ao=False)
    radiators = finalize_mesh("natural_selection_radiators", rad_bm, rad_mat, bake_ao=False, preserve_uv=True)
    return [hull, engines, radiators]


def build_ring_carrier(hull_mat, eng_mat, rad_mat):
    """Sleek Asian Fleet carrier with continuous spin-gravity ring, braced Whipple bow, and pylon-mounted radiators."""
    bm = bmesh.new()
    eng_bm = bmesh.new()
    rad_bm = bmesh.new()

    add_box(bm, (0.02, 0.0, 0.0), (1.92, 0.24, 0.20), bevel=0.018)
    add_cyl(bm, (0.94, 0.0, 0.0), 0.14, 0.085, 0.22, 8)
    add_whipple_truss_bow(
        bm,
        x_bulkhead=0.92,
        r_bulkhead=0.14,
        layers=[
            (1.01, 1.07, 0.25, 0.18, 0.011),
        ],
        segs=12,
        brace_count=6,
    )
    add_torus(bm, (-0.18, 0.0, 0.0), 0.52, 0.052, 40, 10)
    for s in range(8):
        ang = s * math.tau / 8.0
        add_strut(bm, (-0.18, math.cos(ang) * 0.10, math.sin(ang) * 0.10), (-0.18, math.cos(ang) * 0.49, math.sin(ang) * 0.49), 0.010, 6)
    for dy in (-0.10, 0.10):
        add_sphere(bm, (-0.58, dy, 0.0), 0.065, 12, 8)
    for sz in (-1, 1):
        add_radiator_panel(rad_bm, -0.62, 0.50, 0.165, 0.200, 0.012, axis="Z", sign=sz, tubes=6, bays=3)
        add_radiator_mount(bm, -0.62, 0.50, 0.10, 0.165, axis="Z", sign=sz)
    for sy in (-1, 1):
        add_radiator_panel(rad_bm, -0.62, 0.48, 0.180, 0.190, 0.012, axis="Y", sign=sy, tubes=6, bays=3)
        add_radiator_mount(bm, -0.62, 0.48, 0.12, 0.180, axis="Y", sign=sy)
    add_box(bm, (-0.90, 0.0, 0.0), (0.30, 0.30, 0.24), bevel=0.018)
    for ey in (-0.105, 0.105):
        for ez in (-0.092, 0.092):
            add_fusion_bell(bm, eng_bm, -1.10, ey, ez, 0.072, 0.19)

    hull = finalize_mesh("ring_carrier_hull", bm, hull_mat, bake_ao=True)
    engines = finalize_mesh("ring_carrier_throats", eng_bm, eng_mat, bake_ao=False)
    radiators = finalize_mesh("ring_carrier_radiators", rad_bm, rad_mat, bake_ao=False, preserve_uv=True)
    return [hull, engines, radiators]


def build_gravity_frigate(hull_mat, eng_mat, rad_mat):
    """Capital truss frigate with structurally suspended axial GW resonator, braced Whipple bow, and pylon radiators."""
    bm = bmesh.new()
    eng_bm = bmesh.new()
    rad_bm = bmesh.new()

    add_truss_bay(bm, -0.84, 0.82, 0.26, 0.20, bays=5, r=0.010)
    add_cyl(bm, (0.0, 0.0, 0.0), 0.115, 0.115, 1.56, 16)
    for x in (-0.52, -0.18, 0.18, 0.52):
        add_torus(bm, (x, 0.0, 0.0), 0.132, 0.016, 24, 8)
        # 4 radial suspension struts locking resonator + torus coil directly to truss corners
        for sy in (-1, 1):
            for sz in (-1, 1):
                add_strut(bm, (x, sy * 0.09, sz * 0.07), (x, sy * 0.26, sz * 0.20), 0.009, 6)
    # Forward bulkhead frame at x=0.82 uniting truss bay with Whipple bow
    add_box(bm, (0.80, 0.0, 0.0), (0.08, 0.52, 0.40), bevel=0.014)
    add_whipple_truss_bow(
        bm,
        x_bulkhead=0.82,
        r_bulkhead=0.22,
        layers=[
            (0.91, 0.965, 0.28, 0.20, 0.011),
        ],
        segs=12,
        brace_count=6,
    )
    for sy in (-1, 1):
        for sz in (-1, 1):
            add_strut(bm, (-0.82, sy * 0.22, sz * 0.16), (0.80, sy * 0.22, sz * 0.16), 0.009, 6)
            for bx in (-0.52, 0.0, 0.52):
                add_strut(bm, (bx, sy * 0.22, sz * 0.16), (bx, sy * 0.26, sz * 0.20), 0.008, 5)
    for sy in (-1, 1):
        add_radiator_panel(rad_bm, -0.48, 0.50, 0.268, 0.200, 0.012, axis="Y", sign=sy, tubes=6, bays=3)
        add_radiator_mount(bm, -0.48, 0.50, 0.25, 0.268, axis="Y", sign=sy)
    for sz in (-1, 1):
        add_radiator_panel(rad_bm, -0.48, 0.44, 0.215, 0.170, 0.011, axis="Z", sign=sz, tubes=5, bays=3)
        add_radiator_mount(bm, -0.48, 0.44, 0.195, 0.215, axis="Z", sign=sz)
    add_box(bm, (-0.84, 0.0, 0.0), (0.28, 0.52, 0.40), bevel=0.018)
    add_fusion_bell(bm, eng_bm, -1.04, -0.078, 0.0, 0.064, 0.18)
    add_fusion_bell(bm, eng_bm, -1.04, 0.078, 0.0, 0.064, 0.18)

    hull = finalize_mesh("gravity_frigate_hull", bm, hull_mat, bake_ao=True)
    engines = finalize_mesh("gravity_frigate_throats", eng_bm, eng_mat, bake_ao=False)
    radiators = finalize_mesh("gravity_frigate_radiators", rad_bm, rad_mat, bake_ao=False, preserve_uv=True)
    return [hull, engines, radiators]


def build_curvature_halo(hull_mat, eng_mat, rad_mat):
    """Relativistic Halo starship: tapered titanium spindle, braced two-stage conical Whipple dust shield,
    swept-pylon annular curvature ring, swept trapezoidal thermal radiators, and quad magnetic-pinch fusion bells."""
    bm = bmesh.new()
    eng_bm = bmesh.new()
    rad_bm = bmesh.new()

    # 1. Tapered relativistic pressure spindle + hull-hugging load-bearing ring frames & spine rails
    add_cyl(bm, (-0.08, 0.0, 0.0), 0.172, 0.132, 1.58, 24)
    for cx in (-0.56, -0.26, 0.04, 0.30, 0.68):
        r_local = 0.172 - ((cx + 0.87) / 1.58) * 0.040
        add_cyl(bm, (cx, 0.0, 0.0), r_local + 0.017, r_local + 0.017, 0.042, 24)
    for sz in (-1, 1):
        add_box(bm, (-0.06, 0.0, sz * 0.152), (1.46, 0.030, 0.026), bevel=0.005)

    # 2. Forward armored thrust bulkhead + faceted instrument cone + two-stage relativistic Whipple bow
    add_cyl(bm, (0.71, 0.0, 0.0), 0.158, 0.140, 0.072, 16)
    add_cyl(bm, (0.82, 0.0, 0.0), 0.132, 0.068, 0.24, 16)
    # Continuous central titanium prow stem / forward spar (форштевень) from bulkhead to stagnation tip
    add_cyl(bm, (0.86, 0.0, 0.0), 0.046, 0.038, 0.34, 12)
    add_cyl(bm, (1.06, 0.0, 0.0), 0.038, 0.026, 0.20, 12)

    # Stage 1: Primary Rear Whipple Plasma-Capture Shield (sloped 12-faceted conical deflector)
    add_cyl(bm, (0.94, 0.0, 0.0), 0.265, 0.205, 0.074, 12)
    add_torus(bm, (0.908, 0.0, 0.0), 0.262, 0.013, 24, 8)
    add_torus(bm, (0.975, 0.0, 0.0), 0.204, 0.009, 24, 6)

    # Stage 2: Forward Sacrificial Beryllium-Carbide Bumper Shield & Faceted Ogival Nose Cap
    add_cyl(bm, (1.103, 0.0, 0.0), 0.190, 0.114, 0.064, 12)
    add_torus(bm, (1.076, 0.0, 0.0), 0.188, 0.011, 24, 6)
    add_torus(bm, (1.135, 0.0, 0.0), 0.114, 0.008, 24, 6)
    add_cyl(bm, (1.174, 0.0, 0.0), 0.108, 0.022, 0.076, 12)
    add_cyl(bm, (1.216, 0.0, 0.0), 0.022, 0.009, 0.014, 12)

    # 6-fold space-frame trusses: bulkhead -> primary shield -> stand-off hexapod -> forward bumper
    for k in range(6):
        a = k * math.tau / 6.0
        a_next = (k + 1) * math.tau / 6.0
        ca, sa = math.cos(a), math.sin(a)
        cn, sn = math.cos(a_next), math.sin(a_next)
        # Heavy diagonal braces from forward bulkhead collar to rear primary Whipple shield
        add_strut(bm, (0.71, ca * 0.138, sa * 0.138), (0.912, ca * 0.246, sa * 0.246), 0.013, 6)
        # Secondary bulkhead triangulation brace to next rib
        add_strut(bm, (0.71, ca * 0.138, sa * 0.138), (0.912, cn * 0.246, sn * 0.246), 0.008, 5)
        # Radial stiffening ribs on rear face of primary Whipple shield
        add_strut(bm, (0.910, ca * 0.036, sa * 0.036), (0.910, ca * 0.256, sa * 0.256), 0.011, 6)
        # Inter-stage open Whipple stand-off struts (primary shield -> forward bumper)
        add_strut(bm, (0.968, ca * 0.192, sa * 0.192), (1.078, ca * 0.168, sa * 0.168), 0.0105, 6)
        # Inter-stage diagonal Warren cross-braces
        add_strut(bm, (0.968, ca * 0.192, sa * 0.192), (1.078, cn * 0.168, sn * 0.168), 0.0075, 5)
        # Radial stiffening ribs inside forward bumper linking rim to central stem
        add_strut(bm, (1.078, ca * 0.025, sa * 0.025), (1.078, ca * 0.180, sa * 0.180), 0.009, 6)

    # 3. Annular Superconducting Curvature-Drive Ring (symmetric Y-pylon A-frame mount at x=0.45)
    ring_x = 0.45
    add_cyl(bm, (ring_x, 0.0, 0.0), 0.162, 0.162, 0.095, 24)
    add_torus(bm, (ring_x, 0.0, 0.0), 0.315, 0.032, 36, 10)
    for dx in (-0.022, 0.022):
        add_torus(bm, (ring_x + dx, 0.0, 0.0), 0.318, 0.009, 36, 6)
    add_torus(eng_bm, (ring_x, 0.0, 0.0), 0.282, 0.011, 36, 8)
    for ang in (math.pi / 6.0, 5.0 * math.pi / 6.0, 3.0 * math.pi / 2.0):
        ca, sa = math.cos(ang), math.sin(ang)
        # Primary radial pylon spar + forward/aft swept A-frame struts + emitter clamp pod
        add_strut(bm, (ring_x, ca * 0.130, sa * 0.130), (ring_x, ca * 0.312, sa * 0.312), 0.015, 8)
        add_strut(bm, (ring_x - 0.072, ca * 0.135, sa * 0.135), (ring_x, ca * 0.296, sa * 0.296), 0.010, 6)
        add_strut(bm, (ring_x + 0.072, ca * 0.135, sa * 0.135), (ring_x, ca * 0.296, sa * 0.296), 0.010, 6)
        add_box(bm, (ring_x, ca * 0.315, sa * 0.315), (0.088, 0.056, 0.052), rot=(ang, 0.0, 0.0), bevel=0.007)

    # 4. Swept Relativistic Thermal Radiators clamped to hull via coolant manifolds & structural pylons
    for sy in (-1, 1):
        add_radiator_panel(
            rad_bm, -0.46, 0.52, 0.190, 0.182, 0.0115,
            axis="Y", sign=sy, tubes=7, bays=3, sweep_fwd_ratio=0.40, sweep_aft_ratio=0.05,
        )
        add_radiator_mount(bm, -0.46, 0.52, 0.158, 0.190, axis="Y", sign=sy)
    for sz in (-1, 1):
        add_radiator_panel(
            rad_bm, -0.48, 0.44, 0.182, 0.145, 0.0105,
            axis="Z", sign=sz, tubes=6, bays=3, sweep_fwd_ratio=0.40, sweep_aft_ratio=0.05,
        )
        add_radiator_mount(bm, -0.48, 0.44, 0.155, 0.182, axis="Z", sign=sz)

    # 5. Aft Thrust Bulkhead & Quad Magnetic-Pinch D-He3 Fusion Engine Bells
    add_box(bm, (-0.78, 0.0, 0.0), (0.28, 0.28, 0.22), bevel=0.018)
    for ey in (-0.088, 0.088):
        for ez in (-0.070, 0.070):
            add_fusion_bell(bm, eng_bm, -0.98, ey, ez, 0.056, 0.19)

    hull = finalize_mesh("curvature_halo_hull", bm, hull_mat, bake_ao=True)
    engines = finalize_mesh("curvature_halo_coils", eng_bm, eng_mat, bake_ao=False)
    radiators = finalize_mesh("curvature_halo_radiators", rad_bm, rad_mat, bake_ao=False, preserve_uv=True)
    return [hull, engines, radiators]


def prune_lod_fittings(mesh):
    # COLLAPSE cannot merge disconnected parts. Reserve the triangle budget
    # for armor, rings and radiators rather than hundreds of tiny RCS fittings.
    bm = bmesh.new()
    bm.from_mesh(mesh)
    islands = []
    for seed in bm.verts:
        if seed.tag:
            continue
        seed.tag = True
        island = [seed]
        for vert in island:
            for edge in vert.link_edges:
                other = edge.other_vert(vert)
                if not other.tag:
                    other.tag = True
                    island.append(other)
        faces = {face for vert in island for face in vert.link_faces}
        islands.append((math.fsum(face.calc_area() for face in faces), island))
    islands.sort(key=lambda item: item[0], reverse=True)
    fittings = [vert for _, island in islands[40:] for vert in island]
    bmesh.ops.delete(bm, geom=fittings, context="VERTS")
    bm.to_mesh(mesh)
    bm.free()


def export_glb(filename, builder_fn, atlas_paths, rad_atlas_paths):
    clear_scene()
    bpy.context.scene["remastered"] = True
    tint = (0.62, 0.66, 0.72) if filename in {"dreadnought_hero.glb", "gravity_gw_frigate.glb"} else (0.92, 0.96, 1.0)
    hull_mat = make_hull_material("HullPBR_Atlas", atlas_paths, tint=tint)
    eng_mat = make_engine_material("FusionThroat", (0.04, 0.52, 1.0), strength=1.12, base_rgb=(0.02, 0.16, 0.34), metallic=0.10, roughness=0.65)
    rad_mat = make_radiator_material("WasteHeatRadiator", rad_atlas_paths, emission_strength=1.45)
    objs = builder_fn(hull_mat, eng_mat, rad_mat)
    for o in objs:
        o["remastered"] = True
    if filename in {
        "dreadnought_hero.glb", "natural_selection_cruiser.glb",
        "asian_fleet_ring_carrier.glb", "gravity_gw_frigate.glb",
    }:
        # Copy the baked UV sets, not the material or its atlas images.
        lod_obj = objs[0].copy()
        lod_obj.data = objs[0].data.copy()
        stem = os.path.splitext(filename)[0]
        lod_obj.name = lod_obj.data.name = f"{stem}_fleet_lod"
        bpy.context.collection.objects.link(lod_obj)
        bpy.context.view_layer.objects.active = lod_obj
        lod_obj.select_set(True)
        prune_lod_fittings(lod_obj.data)
        # COLLAPSE counts triangles, not the original mix of quads and n-gons.
        poly_count = len(lod_obj.data.loop_triangles)
        decimate = lod_obj.modifiers.new(name="FleetLOD", type="DECIMATE")
        decimate.decimate_type = "COLLAPSE"
        decimate.ratio = min(0.45, max(0.05, 500.0 / max(1, poly_count)))
        decimate.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=decimate.name)
        lod_obj["fleetLod"] = True
        lod_obj["remastered"] = True
        # Other acts load the entire GLB as a hero. Keep the LOD node dormant
        # there; Act 04 restores unit scale before baking its instance geometry.
        lod_obj.scale = (0, 0, 0)
        objs.append(lod_obj)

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
        export_image_quality=72,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=7,
    )
    print(f"[build-warships] Exported {out_path} ({os.path.getsize(out_path)} bytes)")


def main():
    clear_scene()
    atlas_paths = generate_hull_atlas(ATLAS_SIZE)
    rad_atlas_paths = generate_radiator_atlas(512, 256)
    specs = [
        ("dreadnought_hero.glb", build_dreadnought),
        ("natural_selection_cruiser.glb", build_natural_selection),
        ("asian_fleet_ring_carrier.glb", build_ring_carrier),
        ("gravity_gw_frigate.glb", build_gravity_frigate),
        ("curvature_halo.glb", build_curvature_halo),
    ]
    for filename, fn in specs:
        export_glb(filename, fn, atlas_paths, rad_atlas_paths)


if __name__ == "__main__":
    main()
