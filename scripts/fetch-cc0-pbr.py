#!/usr/bin/env python3
"""Fetch curated 1K CC0 photographic PBR material maps from Poly Haven into .cache/cc0-pbr/."""

import hashlib
import json
import os
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE_DIR = ROOT / ".cache" / "cc0-pbr"
UA = {"User-Agent": "EphemerisObservatory/33.17 (CC0-PBR-Pipeline)"}

# Curated CC0 1.0 Public Domain photographic scans:
# - Act 09 (Pocket Universe 647): slate, stucco, stone, timber, bark, meadow, soil, brook
# - Act 03 (Trisolaris Citadel): sandstone_blocks, sandstone_weathered, desert_sand, rusty_iron
# - Act 04 (Doomsday Warships): armor_plate, armor_plate_dark, armor_plate_blue
MATERIALS = {
    "slate": "roof_slates_02",
    "stucco": "clay_plaster",
    "stone": "mossy_stone_wall",
    "timber": "oak_wood_planks",
    "bark": "bark_brown_01",
    "meadow": "leafy_grass",
    "soil": "farm_soil",
    "brook": "dry_river_pebbles",
    "sandstone_blocks": "large_sandstone_blocks",
    "sandstone_weathered": "old_sandstone_02",
    "desert_sand": "coast_sand_04",
    "rusty_iron": "rusty_metal_02",
    "armor_plate": "metal_plate",
    "armor_plate_dark": "metal_plate_02",
    "armor_plate_blue": "blue_metal_plate",
}

CHANNEL_KEYS = {
    "diffuse": ("Diffuse",),
    "normal": ("nor_gl", "nor_dx"),
    "rough": ("Rough", "arm"),
    "metal": ("Metal",),
}


def fetch_json(url: str) -> dict:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_file(url: str, dst: Path) -> str:
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.exists() and dst.stat().st_size > 1024:
        return hashlib.sha256(dst.read_bytes()).hexdigest()
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read()
    dst.write_bytes(data)
    return hashlib.sha256(data).hexdigest()


def pick_url(files_meta: dict, candidates: tuple[str, ...]):
    for key in candidates:
        block = files_meta.get(key)
        if not isinstance(block, dict):
            continue
        res = block.get("1k") or block.get("2k")
        if not isinstance(res, dict):
            continue
        for fmt in ("jpg", "png"):
            if fmt in res and isinstance(res[fmt], dict) and "url" in res[fmt]:
                return key, fmt, res[fmt]["url"]
    return None, None, None


def main():
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    manifest = {"license": "CC0 1.0 Universal (Public Domain)", "source": "https://polyhaven.com", "materials": {}}
    for tile, asset_id in MATERIALS.items():
        meta = fetch_json(f"https://api.polyhaven.com/files/{asset_id}")
        entry = {"asset_id": asset_id, "url": f"https://polyhaven.com/a/{asset_id}", "license": "CC0-1.0", "maps": {}}
        for ch, keys in CHANNEL_KEYS.items():
            matched_key, fmt, url = pick_url(meta, keys)
            if not url:
                print(f"[warn] {tile} ({asset_id}): missing {ch}")
                continue
            dst = CACHE_DIR / tile / f"{ch}.{fmt}"
            sha = download_file(url, dst)
            entry["maps"][ch] = {
                "file": str(dst.relative_to(CACHE_DIR)),
                "channel": matched_key,
                "sha256": sha[:16],
                "bytes": dst.stat().st_size,
            }
        manifest["materials"][tile] = entry
        print(f"[cc0-pbr] {tile:8s} <- {asset_id:20s} ({len(entry['maps'])}/3 maps)")
    (CACHE_DIR / "MANIFEST.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"[cc0-pbr] Wrote {CACHE_DIR / 'MANIFEST.json'}")


if __name__ == "__main__":
    main()
