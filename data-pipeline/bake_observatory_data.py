#!/usr/bin/env python3
"""
Build-time astronomical data pipeline for Ephemeris Observatory (v6.0).

Fetches real public scientific datasets (zero runtime API cost, zero CORS issues):
  1. Nearby 3D star catalog from ESA Gaia DR4 (or Caltech IRSA Gaia DR3 mirror when ESA TAP is unavailable)
  2. Bright naked-eye stars for authentic 3D sky depth + curated saturated bright landmarks (Alpha Cen A/B, Sirius, etc.)
  3. Nearby confirmed exoplanets (< 15 pc / ~49 ly) from NASA Exoplanet Archive TAP
  4. Real heliocentric positions & velocities of Voyager 1, Voyager 2, and New Horizons from NASA JPL Horizons API

Outputs compact static assets into public/data/:
  - stars.bin         (Float32Array: [x_ly, y_ly, z_ly, tempK, lumScale, dist_ly] * N)
  - landmarks.json    (curated named stars + real nearby exoplanet hosts)
  - spacecraft.json   (Voyager 1/2, New Horizons real JPL Horizons vectors)
  - catalog-meta.json (provenance, release version, fetch timestamp, counts)
"""

from __future__ import annotations

import csv
import io
import json
import math
import re
import struct
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "public" / "data"
OUT_DIR.mkdir(parents=True, exist_ok=True)

PC_TO_LY = 3.261563777
AU_PER_LIGHT_HOUR = 7.2143597  # c * 3600s / 149597870.7 km

# Curated landmark stars (essential because Gaia saturates on G < 3 bright stars like Sirius & Alpha Cen A/B).
# Coordinates: ICRS J2000 RA (deg), Dec (deg), Distance (ly), Teff (K), Spectral type, AbsMag V.
CURATED_LANDMARKS = [
    {
        "id": "alpha-cen-a",
        "name": {"ru": "Альфа Центавра A (Ригиль Кентавр)", "en": "Alpha Centauri A", "zh-CN": "半人马座α星A（南门二A）"},
        "ra": 219.9021, "dec": -60.8340, "distLy": 4.344, "tempK": 5790, "spectral": "G2V", "absMag": 4.38,
        "highlight": True,
        "note": {
            "ru": "Ближайшая солнцеподобная звезда. Кандидат газового гиганта C1/S1 по наблюдениям JWST MIRI (2025–2026).",
            "en": "Nearest Sun-like star. Hosts gas-giant candidate C1/S1 observed with JWST MIRI (2025–2026).",
            "zh-CN": "距离最近的类太阳恒星。2025–2026年 JWST MIRI 观测到气态巨行星候选体 C1/S1。"
        }
    },
    {
        "id": "alpha-cen-b",
        "name": {"ru": "Альфа Центавра B (Толиман)", "en": "Alpha Centauri B", "zh-CN": "半人马座α星B（南门二B）"},
        "ra": 219.8961, "dec": -60.8375, "distLy": 4.344, "tempK": 5260, "spectral": "K1V", "absMag": 5.71,
        "highlight": False,
        "note": {
            "ru": "Оранжевый карлик в тесной паре с Альфа Центавра A (период 79,9 года).",
            "en": "Orange dwarf in a 79.9-year binary orbit with Alpha Centauri A.",
            "zh-CN": "与半人马座α星A组成周期79.9年双星系统的橙矮星。"
        }
    },
    {
        "id": "proxima-cen",
        "name": {"ru": "Проксима Центавра", "en": "Proxima Centauri", "zh-CN": "比邻星"},
        "ra": 217.4289, "dec": -62.6795, "distLy": 4.2465, "tempK": 3042, "spectral": "M5.5Ve", "absMag": 15.60,
        "highlight": True,
        "note": {
            "ru": "Ближайшая к Солнцу звезда; третий компонент иерархической тройной системы Альфа Центавра. Подтверждены экзопланеты b и d.",
            "en": "Closest star to the Sun; third member of the hierarchical Alpha Centauri triple. Confirmed planets b and d.",
            "zh-CN": "距离太阳最近的恒星，半人马座α层级三星系统的第三颗成员，已确认存在行星 b 与 d。"
        }
    },
    {
        "id": "barnards-star",
        "name": {"ru": "Звезда Барнарда", "en": "Barnard's Star", "zh-CN": "巴纳德星"},
        "ra": 269.4521, "dec": 4.6934, "distLy": 5.963, "tempK": 3134, "spectral": "M4Ve", "absMag": 13.22,
        "highlight": True,
        "note": {
            "ru": "Рекордсмен по собственному движению на земном небе; подтверждённые субземли (VLT/ESPRESSO, 2024–2025).",
            "en": "Highest proper motion of any star; hosts confirmed sub-Earth planets (VLT/ESPRESSO, 2024–2025).",
            "zh-CN": "自行速度最快的恒星；2024–2025年由 VLT/ESPRESSO 确认存在亚地球质量行星。"
        }
    },
    {
        "id": "sirius",
        "name": {"ru": "Сириус A / B", "en": "Sirius A / B", "zh-CN": "天狼星 A / B"},
        "ra": 101.2872, "dec": -16.7161, "distLy": 8.60, "tempK": 9940, "spectral": "A1V+DA2", "absMag": 1.42,
        "highlight": True,
        "note": {
            "ru": "Ярчайшая звезда земного неба: горячая белая звезда главной последовательности (A1V) и белый карлик.",
            "en": "Brightest star in Earth's night sky: an A1V main-sequence star paired with a white dwarf.",
            "zh-CN": "地球夜空中最亮的恒星，由一颗A1V主序星与一颗白矮星构成。"
        }
    },
    {
        "id": "epsilon-eridani",
        "name": {"ru": "Эпсилон Эридана", "en": "Epsilon Eridani", "zh-CN": "波江座ε（天苑四）"},
        "ra": 53.2327, "dec": -9.4583, "distLy": 10.475, "tempK": 5084, "spectral": "K2V", "absMag": 6.19,
        "highlight": True,
        "note": {
            "ru": "Молодой оранжевый карлик с газовым гигантом и поясом обломков; одна из первых целей SETI.",
            "en": "Young K-dwarf with a confirmed gas giant and debris disk; historic target of early SETI searches.",
            "zh-CN": "拥有已确认气态巨行星与碎屑盘的年轻橙矮星，早期 SETI 搜寻的经典目标。"
        }
    },
    {
        "id": "61-cygni",
        "name": {"ru": "61 Лебедя A / B", "en": "61 Cygni A / B", "zh-CN": "天鹅座61 A / B"},
        "ra": 316.7248, "dec": 38.7494, "distLy": 11.404, "tempK": 4526, "spectral": "K5V+K7V", "absMag": 7.49,
        "highlight": False,
        "note": {
            "ru": "Первая звезда, до которой Бессель в 1838 году измерил тригонометрический параллакс.",
            "en": "First star to have its trigonometric parallax measured (Friedrich Bessel, 1838).",
            "zh-CN": "1838年贝塞尔首次通过三角视差测出距离的恒星。"
        }
    },
    {
        "id": "procyon",
        "name": {"ru": "Процион A / B", "en": "Procyon A / B", "zh-CN": "南河三 A / B"},
        "ra": 114.8255, "dec": 5.2250, "distLy": 11.46, "tempK": 6530, "spectral": "F5IV+DQZ", "absMag": 2.66,
        "highlight": False,
        "note": {
            "ru": "Двойная система из субгиганта класса F и белого карлика.",
            "en": "Binary system of an F-type subgiant and a white dwarf companion.",
            "zh-CN": "由F型亚巨星与白矮星组成的双星系统。"
        }
    },
    {
        "id": "tau-ceti",
        "name": {"ru": "Тау Кита", "en": "Tau Ceti", "zh-CN": "鲸鱼座τ（天仓五）"},
        "ra": 26.0170, "dec": -15.9375, "distLy": 11.912, "tempK": 5344, "spectral": "G8V", "absMag": 5.69,
        "highlight": True,
        "note": {
            "ru": "Ближайшая одиночная звезда класса G; классическая цель радиоастрономического поиска SETI.",
            "en": "Nearest solitary G-type star; classic benchmark target for radio SETI.",
            "zh-CN": "距离最近的孤立G型恒星，射电 SETI 搜索的经典标杆目标。"
        }
    },
    {
        "id": "vega",
        "name": {"ru": "Вега (α Лиры)", "en": "Vega", "zh-CN": "织女星"},
        "ra": 279.2347, "dec": 38.7837, "distLy": 25.04, "tempK": 9602, "spectral": "A0V", "absMag": 0.58,
        "highlight": True,
        "note": {
            "ru": "Быстро вращающаяся звезда класса A0V — точка отсчёта шкалы звёздных величин.",
            "en": "Rapidly rotating A0V star historically defining zero apparent magnitude.",
            "zh-CN": "高速自转的A0V恒星，历史上视星等零点的基准。"
        }
    },
    {
        "id": "altair",
        "name": {"ru": "Альтаир (α Орла)", "en": "Altair", "zh-CN": "牛郎星（河鼓二）"},
        "ra": 297.6958, "dec": 8.8683, "distLy": 16.73, "tempK": 7550, "spectral": "A7V", "absMag": 2.22,
        "highlight": False,
        "note": {
            "ru": "Одна из ближайших ярких звёзд; сплюснута у полюсов из-за 9-часового периода вращения.",
            "en": "One of the nearest bright stars, noticeably oblate due to its 9-hour rotation.",
            "zh-CN": "最近的亮星之一，因约9小时的高速自转而呈明显扁球形。"
        }
    },
    {
        "id": "arcturus",
        "name": {"ru": "Арктур (α Волопаса)", "en": "Arcturus", "zh-CN": "大角星"},
        "ra": 213.9153, "dec": 19.1824, "distLy": 36.7, "tempK": 4286, "spectral": "K1.5III", "absMag": -0.30,
        "highlight": False,
        "note": {
            "ru": "Оранжевый гигант из толстого диска Галактики, пролетающий сквозь плоскость Млечного Пути.",
            "en": "Orange giant from the Galactic thick disk plunging nearly perpendicularly through the Milky Way plane.",
            "zh-CN": "来自银河系厚盘的橙巨星，正几乎垂直穿过银道面。"
        }
    },
    {
        "id": "trappist-1",
        "name": {"ru": "TRAPPIST-1", "en": "TRAPPIST-1", "zh-CN": "TRAPPIST-1"},
        "ra": 346.6223, "dec": -5.0414, "distLy": 40.66, "tempK": 2566, "spectral": "M8V", "absMag": 18.4,
        "highlight": True,
        "note": {
            "ru": "Ультрахолодный красный карлик с 7 резонансными землеподобными планетами — ключевая цель JWST.",
            "en": "Ultracool red dwarf with 7 resonant Earth-sized planets — flagship JWST atmospheric laboratory.",
            "zh-CN": "拥有7颗共振类地行星的超冷红矮星，JWST 大气光谱研究的旗舰实验室。"
        }
    },
    {
        "id": "187j3x1-ref",
        "name": {"ru": "50 св. лет · ориентир «187J3X1»", "en": "50 ly · '187J3X1' Scale Marker", "zh-CN": "50光年 · “187J3X1”尺度参照"},
        "ra": 192.0, "dec": 27.0, "distLy": 49.5, "tempK": 5600, "spectral": "G-ref", "absMag": 4.9,
        "highlight": True,
        "fictionalMarker": True,
        "note": {
            "ru": "Художественный ориентир масштаба «Заклятия» Ло Цзи (~50 св. лет): реальные радиосигналы 1970-х уже пересекли эту сферу.",
            "en": "Narrative scale marker for Luo Ji's 'spell' (~50 ly): real 1970s Earth radio waves have already crossed this sphere.",
            "zh-CN": "罗辑“咒语”的约50光年尺度参照：地球1970年代发出的真实无线电波已经越过这一球面。"
        }
    },
]


def radec_dist_to_xyz(ra_deg: float, dec_deg: float, dist_ly: float) -> tuple[float, float, float]:
    """Convert ICRS (RA, Dec, distance_ly) to right-handed 3D Cartesian coordinates (Y-up in Three.js)."""
    ra = math.radians(ra_deg)
    dec = math.radians(dec_deg)
    # Astronomical equatorial x, y, z -> Three.js (x, z, -y) so +Y is North Celestial Pole
    cos_d = math.cos(dec)
    x_eq = dist_ly * cos_d * math.cos(ra)
    y_eq = dist_ly * cos_d * math.sin(ra)
    z_eq = dist_ly * math.sin(dec)
    return (x_eq, z_eq, -y_eq)


def bprp_to_temp_k(bp_rp: float | None) -> float:
    """Empirical Gaia BP-RP color index to effective temperature K (clamped 2600..30000 K)."""
    if bp_rp is None or not math.isfinite(bp_rp):
        return 5500.0
    c = max(-0.4, min(4.2, bp_rp))
    # Smooth Mucciarelli+ / Casagrande polynomial fit approximation
    t = 5040.0 / (0.4929 + 0.5092 * c - 0.0353 * c * c + 0.004 * c * c * c)
    return max(2600.0, min(30000.0, t))


def http_get_text(url: str, timeout: int = 35) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "Ephemeris-Observatory-Pipeline/6.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def fetch_gaia_stars() -> tuple[list[tuple[float, float, float, float, float, float]], str]:
    """
    Fetch real 3D star catalog:
      - First tries ESA Gaia DR4 TAP; falls back cleanly to Caltech IRSA Gaia DR3 mirror.
      - Combines nearby volume-limited stars (d < 130 ly, parallax > 25 mas) + bright sky stars (G < 6.5).
    """
    stars: list[tuple[float, float, float, float, float, float]] = []
    source_used = "unknown"

    endpoints = [
        (
            "ESA Gaia DR4 TAP (gaiadr4.gaia_source)",
            "https://gea.esac.esa.int/tap-server/tap/sync",
            "gaiadr4.gaia_source",
            {"REQUEST": "doQuery", "LANG": "ADQL", "FORMAT": "csv"},
        ),
        (
            "Caltech IRSA Gaia DR3 TAP (gaia_dr3_source)",
            "https://irsa.ipac.caltech.edu/TAP/sync",
            "gaia_dr3_source",
            {"FORMAT": "csv"},
        ),
    ]

    for label, base_url, table, extra in endpoints:
        try:
            # Query 1: Nearby stars within ~130 light-years (parallax > 25 mas, high S/N)
            q_near = (
                f"SELECT TOP 12000 ra, dec, parallax, phot_g_mean_mag, bp_rp "
                f"FROM {table} "
                f"WHERE parallax > 25.0 AND parallax_over_error > 8.0 AND phot_g_mean_mag IS NOT NULL"
            )
            params1 = {**extra, "QUERY": q_near}
            url1 = f"{base_url}?{urllib.parse.urlencode(params1)}"
            print(f"[Gaia] Querying nearby stars from {label}...", flush=True)
            txt1 = http_get_text(url1, timeout=40)
            if txt1.lstrip().startswith("<"):
                raise RuntimeError("HTML/XML response instead of CSV (service unavailable)")

            rows1 = list(csv.DictReader(io.StringIO(txt1)))
            if len(rows1) < 100:
                raise RuntimeError(f"Too few nearby rows returned ({len(rows1)})")

            # Query 2: Bright naked-eye stars (G < 6.4, parallax > 0.4) for realistic 3D constellations & deep sky
            q_bright = (
                f"SELECT TOP 8000 ra, dec, parallax, phot_g_mean_mag, bp_rp "
                f"FROM {table} "
                f"WHERE phot_g_mean_mag < 6.4 AND parallax > 0.4 AND parallax_over_error > 5.0"
            )
            params2 = {**extra, "QUERY": q_bright}
            url2 = f"{base_url}?{urllib.parse.urlencode(params2)}"
            print(f"[Gaia] Querying bright stars from {label}...", flush=True)
            txt2 = http_get_text(url2, timeout=40)
            rows2 = list(csv.DictReader(io.StringIO(txt2))) if not txt2.lstrip().startswith("<") else []

            seen: set[tuple[int, int]] = set()
            for r in rows1 + rows2:
                try:
                    ra = float(r["ra"])
                    dec = float(r["dec"])
                    plx = float(r["parallax"])
                    gmag = float(r["phot_g_mean_mag"])
                    bprp = float(r["bp_rp"]) if r.get("bp_rp") not in (None, "", "null", "NaN") else None
                except (ValueError, KeyError, TypeError):
                    continue
                if not (math.isfinite(ra) and math.isfinite(dec) and plx > 0.2 and math.isfinite(gmag)):
                    continue
                key = (round(ra * 20), round(dec * 20))
                if key in seen:
                    continue
                seen.add(key)

                dist_pc = 1000.0 / plx
                dist_ly = dist_pc * PC_TO_LY
                # Clamp ultra-distant bright stars to 2500 ly shell for floating-origin depth clarity
                render_dist = min(dist_ly, 2500.0)
                x, y, z = radec_dist_to_xyz(ra, dec, render_dist)
                temp_k = bprp_to_temp_k(bprp)
                abs_mag = gmag - 5.0 * (math.log10(dist_pc) - 1.0)
                # Visual luminosity weight (0.25 .. 2.8) derived from absolute magnitude
                lum_scale = max(0.28, min(2.8, (14.5 - abs_mag) / 5.2))
                stars.append((x, y, z, temp_k, lum_scale, dist_ly))

            source_used = label
            print(f"[Gaia] Loaded {len(stars)} real stars from {label}", flush=True)
            break
        except Exception as exc:
            print(f"[Gaia] {label} failed: {exc}", file=sys.stderr, flush=True)

    if not stars:
        raise RuntimeError("Failed to fetch Gaia star catalog from all TAP mirrors.")
    return stars, source_used


def fetch_nearby_exoplanets() -> list[dict]:
    """Fetch confirmed exoplanets within 15 pc (~49 ly) from NASA Exoplanet Archive TAP."""
    query = (
        "select pl_name,hostname,ra,dec,sy_dist,pl_orbper,pl_rade,pl_bmasse,pl_eqt,disc_year,discoverymethod "
        "from ps where default_flag=1 and sy_dist is not null and sy_dist < 15.0 "
        "order by sy_dist asc"
    )
    url = "https://exoplanetarchive.ipac.caltech.edu/TAP/sync?" + urllib.parse.urlencode(
        {"query": query, "format": "json"}
    )
    print("[NASA Exoplanet Archive] Querying confirmed exoplanets < 15 pc...", flush=True)
    raw = json.loads(http_get_text(url, timeout=30))
    grouped: dict[str, dict] = {}
    for row in raw:
        host = row.get("hostname")
        dist_pc = row.get("sy_dist")
        ra = row.get("ra")
        dec = row.get("dec")
        if not host or dist_pc is None or ra is None or dec is None:
            continue
        dist_ly = float(dist_pc) * PC_TO_LY
        if host not in grouped:
            x, y, z = radec_dist_to_xyz(float(ra), float(dec), dist_ly)
            grouped[host] = {
                "hostname": host,
                "distLy": round(dist_ly, 3),
                "ra": round(float(ra), 4),
                "dec": round(float(dec), 4),
                "position": [round(x, 4), round(y, 4), round(z, 4)],
                "planets": [],
            }
        grouped[host]["planets"].append(
            {
                "name": row.get("pl_name"),
                "periodDays": round(float(row["pl_orbper"]), 3) if row.get("pl_orbper") is not None else None,
                "radiusEarth": round(float(row["pl_rade"]), 2) if row.get("pl_rade") is not None else None,
                "massEarth": round(float(row["pl_bmasse"]), 2) if row.get("pl_bmasse") is not None else None,
                "eqTempK": round(float(row["pl_eqt"])) if row.get("pl_eqt") is not None else None,
                "discYear": int(row["disc_year"]) if row.get("disc_year") is not None else None,
                "method": row.get("discoverymethod"),
            }
        )
    hosts = sorted(grouped.values(), key=lambda h: h["distLy"])
    print(f"[NASA Exoplanet Archive] Loaded {len(raw)} planets across {len(hosts)} nearby systems", flush=True)
    return hosts


def fetch_jpl_spacecraft(epoch_date: str = "2026-12-14") -> list[dict]:
    """Fetch real heliocentric ecliptic J2000 state vectors for Voyager 1, Voyager 2, and New Horizons."""
    targets = [
        ("voyager-1", "-31", {"ru": "Вояджер-1", "en": "Voyager 1", "zh-CN": "旅行者1号"}, 1977),
        ("voyager-2", "-32", {"ru": "Вояджер-2", "en": "Voyager 2", "zh-CN": "旅行者2号"}, 1977),
        ("new-horizons", "-98", {"ru": "Новые горизонты", "en": "New Horizons", "zh-CN": "新视野号"}, 2006),
    ]
    results = []
    # Next day stop time so Horizons returns 1 vector cleanly
    stop_date = "2026-12-15"
    vec_re = re.compile(
        r"X\s*=\s*([+-]?\d+\.\d+E[+-]\d+)\s+Y\s*=\s*([+-]?\d+\.\d+E[+-]\d+)\s+Z\s*=\s*([+-]?\d+\.\d+E[+-]\d+)\s+"
        r"VX\s*=\s*([+-]?\d+\.\d+E[+-]\d+)\s+VY\s*=\s*([+-]?\d+\.\d+E[+-]\d+)\s+VZ\s*=\s*([+-]?\d+\.\d+E[+-]\d+)"
    )
    for sid, cmd, name, launch_year in targets:
        params = {
            "format": "json",
            "COMMAND": f"'{cmd}'",
            "EPHEM_TYPE": "'VECTORS'",
            "CENTER": "'500@10'",
            "REF_PLANE": "'ECLIPTIC'",
            "REF_SYSTEM": "'ICRF'",
            "START_TIME": f"'{epoch_date}'",
            "STOP_TIME": f"'{stop_date}'",
            "STEP_SIZE": "'1d'",
            "VEC_TABLE": "'2'",
            "OUT_UNITS": "'AU-D'",
        }
        url = "https://ssd.jpl.nasa.gov/api/horizons.api?" + urllib.parse.urlencode(params)
        print(f"[JPL Horizons] Fetching {sid} ({epoch_date})...", flush=True)
        payload = json.loads(http_get_text(url, timeout=30))
        text = payload.get("result", "")
        m = vec_re.search(text)
        if not m:
            raise RuntimeError(f"Could not parse Horizons vector for {sid}")
        x, y, z, vx, vy, vz = (float(v) for v in m.groups())
        dist_au = math.sqrt(x * x + y * y + z * z)
        speed_kms = math.sqrt(vx * vx + vy * vy + vz * vz) * 149597870.7 / 86400.0
        light_hours = dist_au / AU_PER_LIGHT_HOUR
        results.append(
            {
                "id": sid,
                "name": name,
                "launchYear": launch_year,
                "epoch": f"{epoch_date}T00:00:00Z",
                "positionAu": {"x": round(x, 6), "y": round(y, 6), "z": round(z, 6)},
                "velocityAuDay": {"x": round(vx, 8), "y": round(vy, 8), "z": round(vz, 8)},
                "distanceAu": round(dist_au, 3),
                "speedKmS": round(speed_kms, 2),
                "oneWayLightHours": round(light_hours, 2),
            }
        )
        print(f"  -> {sid}: {dist_au:.2f} AU ({light_hours:.2f} light-hours, {speed_kms:.2f} km/s)", flush=True)
    return results


def main() -> None:
    gaia_stars, gaia_source = fetch_gaia_stars()
    exoplanet_hosts = fetch_nearby_exoplanets()
    spacecraft = fetch_jpl_spacecraft("2026-12-14")

    # Add curated bright landmarks into the star buffer too (excluding fictional scale marker)
    landmarks_out = []
    curated_stars: list[tuple[float, float, float, float, float, float]] = []
    for lm in CURATED_LANDMARKS:
        x, y, z = radec_dist_to_xyz(lm["ra"], lm["dec"], lm["distLy"])
        lum_scale = max(0.55, min(3.0, (13.0 - lm["absMag"]) / 4.2))
        entry = {
            **lm,
            "position": [round(x, 4), round(y, 4), round(z, 4)],
        }
        landmarks_out.append(entry)
        if not lm.get("fictionalMarker"):
            curated_stars.append((x, y, z, float(lm["tempK"]), lum_scale, float(lm["distLy"])))

    all_stars = curated_stars + gaia_stars
    # Write packed Float32 binary: [x, y, z, tempK, lumScale, distLy] * N
    bin_path = OUT_DIR / "stars.bin"
    with bin_path.open("wb") as f:
        for row in all_stars:
            f.write(struct.pack("<6f", *row))

    landmarks_path = OUT_DIR / "landmarks.json"
    landmarks_path.write_text(
        json.dumps({"landmarks": landmarks_out, "exoplanetHosts": exoplanet_hosts}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    spacecraft_path = OUT_DIR / "spacecraft.json"
    spacecraft_path.write_text(json.dumps({"spacecraft": spacecraft}, ensure_ascii=False, indent=2), encoding="utf-8")

    meta = {
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "starCatalogSource": gaia_source,
        "starCount": len(all_stars),
        "nearbyStarsUnder130Ly": sum(1 for s in all_stars if s[5] <= 130.0),
        "exoplanetSource": "NASA Exoplanet Archive TAP (ps, default_flag=1, sy_dist < 15 pc)",
        "exoplanetSystemCount": len(exoplanet_hosts),
        "exoplanetCount": sum(len(h["planets"]) for h in exoplanet_hosts),
        "spacecraftSource": "NASA/JPL Horizons API (ICRF Ecliptic, 2026-12-14)",
        "binaryFormat": "Float32LE stride=6 [x_ly, y_ly, z_ly, temp_K, lum_scale, dist_ly]",
        "notes": "Gaia saturates on brightest naked-eye stars (G<3); Alpha Cen A/B, Sirius, Procyon, Vega, Altair, Arcturus are supplemented from Hipparcos/SIMBAD ICRS astrometry.",
    }
    (OUT_DIR / "catalog-meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[DONE] Wrote {bin_path.name} ({bin_path.stat().st_size / 1024:.1f} KB), {len(all_stars)} stars.", flush=True)


if __name__ == "__main__":
    main()
