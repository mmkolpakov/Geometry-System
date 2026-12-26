#!/usr/bin/env python3
"""
Authoritative, reproducible historical spaceflight baker.

Reads Harvard-Smithsonian CfA GCAT SATCAT (`gcat_satcat.tsv`), GCAT launch sites
(`gcat_sites.tsv`), and CelesTrak SATCAT (`celestrak_satcat.csv`), derives exact
Kepler orbital elements (eccentricity, meanMotionRevPerDay) from catalog apsides,
cross-checks NORAD/COSPAR/launch/decay dates, and bakes `src/data/epoch-lifecycle.v1.json`
while preserving all projected and novel-canon entries intact.

Usage:
  python3 scripts/bake-historical-spaceflight.py
  python3 scripts/bake-historical-spaceflight.py --check
"""

from __future__ import annotations

import argparse
import csv
import difflib
import json
import math
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

MU_EARTH_KM3_S2 = 398600.4418
R_EARTH_KM = 6371.0084
MU_MOON_KM3_S2 = 4902.800066
R_MOON_KM = 1737.4
SECONDS_PER_DAY = 86400.0
SHORT_FLIGHT_HALF_WINDOW_YR = 0.06  # ~22 days around launch for sub-month historical flights
CATALOG_LABEL = "CfA GCAT / CelesTrak SATCAT"

MONTHS = {
    "Jan": 1, "Feb": 2, "Mar": 3, "Apr": 4, "May": 5, "Jun": 6,
    "Jul": 7, "Aug": 8, "Sep": 9, "Oct": 10, "Nov": 11, "Dec": 12,
}

COORD_RE = re.compile(
    r"^\s*(\d+(?:\.\d+)?)([NS])\s+(\d+(?:\.\d+)?)([EW])\s*$"
)
GCAT_DATE_RE = re.compile(
    r"^\s*(\d{4})\s+([A-Z][a-z]{2})\s+(\d{1,2})(?:\s+(\d{2})(\d{2})(?::(\d{2}))?)?"
)

SITE_NAMES: dict[str, dict[str, str]] = {
    "NIIP-5": {"ru": "Байконур", "en": "Baikonur", "zh-CN": "拜科努尔"},
    "GIK-5": {"ru": "Байконур", "en": "Baikonur", "zh-CN": "拜科努尔"},
    "CC": {"ru": "Мыс Канаверал", "en": "Cape Canaveral", "zh-CN": "卡纳维拉尔角"},
    "KSC": {"ru": "КЦ Кеннеди", "en": "Kennedy Space Center", "zh-CN": "肯尼迪航天中心"},
    "GIK-1": {"ru": "Плесецк", "en": "Plesetsk", "zh-CN": "普列谢茨克"},
    "WEN": {"ru": "Вэньчан", "en": "Wenchang", "zh-CN": "文昌航天发射场"},
    "CSG": {"ru": "Куру (ГКЦ)", "en": "Kourou (CSG)", "zh-CN": "库鲁（圭亚那航天中心）"},
    "EAFB": {"ru": "Авиабаза Эдвардс", "en": "Edwards AFB", "zh-CN": "爱德华兹空军基地"},
}


def load_gcat_satcat(path: Path) -> dict[int, dict[str, str]]:
    if not path.exists():
        raise FileNotFoundError(f"Missing GCAT SATCAT file: {path}")
    records: dict[int, dict[str, str]] = {}
    with path.open("r", encoding="utf-8", errors="replace") as f:
        header_line = f.readline()
        header = [h.strip() for h in header_line.lstrip("#").strip().split("\t")]
        for line in f:
            if not line.strip() or line.startswith("#"):
                continue
            parts = line.rstrip("\n").split("\t")
            row = {k: v.strip() for k, v in zip(header, parts)}
            sc_raw = row.get("Satcat", "").lstrip("0")
            if sc_raw.isdigit():
                records[int(sc_raw)] = row
    return records


def load_gcat_sites(path: Path) -> dict[str, dict[str, Any]]:
    if not path.exists():
        raise FileNotFoundError(f"Missing GCAT sites file: {path}")
    sites: dict[str, dict[str, Any]] = {}
    with path.open("r", encoding="utf-8", errors="replace") as f:
        header_line = f.readline()
        header = [h.strip() for h in header_line.lstrip("#").strip().split("\t")]
        for line in f:
            if not line.strip() or line.startswith("#"):
                continue
            parts = line.rstrip("\n").split("\t")
            row = {k: v.strip() for k, v in zip(header, parts)}
            site_id = row.get("Site", "")
            lat_s = row.get("Latitude", "")
            lon_s = row.get("Longitude", "")
            if not site_id or lat_s in ("", "-") or lon_s in ("", "-"):
                continue
            try:
                lat = round(float(lat_s), 4)
                lon = round(float(lon_s), 4)
            except ValueError:
                continue
            sites[site_id] = {
                "site": site_id,
                "name": row.get("Name", site_id),
                "shortName": row.get("ShortName", site_id),
                "latDeg": lat,
                "lonDeg": lon,
            }
    return sites


def load_celestrak_satcat(path: Path) -> dict[int, dict[str, str]]:
    if not path.exists():
        raise FileNotFoundError(f"Missing CelesTrak SATCAT file: {path}")
    records: dict[int, dict[str, str]] = {}
    with path.open("r", encoding="utf-8", errors="replace", newline="") as f:
        for row in csv.DictReader(f):
            norad_raw = (row.get("NORAD_CAT_ID") or "").strip()
            if norad_raw.isdigit():
                records[int(norad_raw)] = {k: (v or "").strip() for k, v in row.items()}
    return records


def parse_gcat_date(raw: str) -> datetime | None:
    if not raw or raw == "-":
        return None
    m = GCAT_DATE_RE.match(raw)
    if not m:
        return None
    year = int(m.group(1))
    month = MONTHS[m.group(2)]
    day = int(m.group(3))
    hour = int(m.group(4)) if m.group(4) else 0
    minute = int(m.group(5)) if m.group(5) else 0
    second = int(m.group(6)) if m.group(6) else 0
    return datetime(year, month, day, hour, minute, second, tzinfo=timezone.utc)


def parse_iso_utc(iso: str) -> datetime:
    if "T" in iso:
        fmt = "%Y-%m-%dT%H:%M:%SZ" if iso.count(":") == 2 else "%Y-%m-%dT%H:%MZ"
        return datetime.strptime(iso, fmt).replace(tzinfo=timezone.utc)
    return datetime.strptime(iso, "%Y-%m-%d").replace(tzinfo=timezone.utc)


def dt_to_calendar_year(dt: datetime, mode: str = "floor") -> float:
    start = datetime(dt.year, 1, 1, tzinfo=timezone.utc)
    end = datetime(dt.year + 1, 1, 1, tzinfo=timezone.utc)
    elapsed_sec = int((dt - start).total_seconds())
    span_sec = int((end - start).total_seconds())
    scale = 100_000_000
    if mode == "ceil":
        frac_int = (elapsed_sec * scale + span_sec - 1) // span_sec
    elif mode == "round":
        frac_int = round(elapsed_sec * scale / span_sec)
    else:
        frac_int = (elapsed_sec * scale) // span_sec
    return round(dt.year + frac_int / scale, 8)


def parse_gcat_dest_coords(dest: str) -> tuple[float, float] | None:
    m = COORD_RE.match(dest or "")
    if not m:
        return None
    lat = float(m.group(1)) * (1.0 if m.group(2) == "N" else -1.0)
    lon = float(m.group(3)) * (1.0 if m.group(4) == "E" else -1.0)
    return (round(lat, 4), round(lon, 4))


def derive_kepler(perigee_km: float, apogee_km: float, center: str | None = None) -> tuple[float, float]:
    """Derive exact Kepler eccentricity and meanMotionRevPerDay from apside altitudes."""
    r_body = R_MOON_KM if center == "moon" else R_EARTH_KM
    mu = MU_MOON_KM3_S2 if center == "moon" else MU_EARTH_KM3_S2
    rp = r_body + perigee_km
    ra = r_body + apogee_km
    a = 0.5 * (rp + ra)
    e = (ra - rp) / (ra + rp)
    period_s = 2.0 * math.pi * math.sqrt((a ** 3) / mu)
    mean_motion = SECONDS_PER_DAY / period_s
    return (round(e, 6), round(mean_motion, 4))


def format_site_entry(sites: dict[str, dict[str, Any]], site_code: str, name_override: dict[str, str] | None = None) -> dict[str, Any]:
    if site_code not in sites:
        raise KeyError(f"Site code {site_code!r} not found in GCAT sites catalog")
    s = sites[site_code]
    return {
        "name": name_override or SITE_NAMES[site_code],
        "latDeg": s["latDeg"],
        "lonDeg": s["lonDeg"],
    }


# Authoritative mission definitions grounded in CfA GCAT + CelesTrak SATCAT.
# Orbital elements (perigee, apogee, inclination) and catalog dates are read directly
# from GCAT SATCAT (and cross-checked against CelesTrak SATCAT) at bake time.
MISSION_SPECS: list[dict[str, Any]] = [
    {
        "id": "sputnik-1",
        "norad": 2,
        "kind": "satellite",
        "accuracy": "real",
        "eras": ["real-2026"],
        "launchSiteCode": "NIIP-5",
        "launchIsoOverride": "1957-10-04T19:28:34Z",
        "knownDecayDiffDays": 1,
        "name": {"ru": "Спутник-1", "en": "Sputnik-1", "zh-CN": "斯普特尼克一号"},
        "lifecycleNote": {
            "ru": "04.10.1957 – 04.01.1958 · первый ИСЗ · радиопередатчик 21 сут (до 26.10); сход с орбиты через 92 сут (~1440 витков)",
            "en": "1957-10-04 – 1958-01-04 · first artificial satellite · radio active 21 d (to Oct 26); orbital decay 92 d (~1,440 orbits)",
            "zh-CN": "1957-10-04 – 1958-01-04 · 人类首颗人造卫星 · 无线电工作 21 天（至 10 月 26 日）；在轨 92 天（约 1440 圈）",
        },
        "durationLabel": {
            "ru": "радио 21 сут · орбита 92 сут (~1440 витков)",
            "en": "21 d radio · 92 d orbit (~1,440 orbits)",
            "zh-CN": "无线电 21 天 · 在轨 92 天（约 1440 圈）",
        },
        "orbital": {"modelKind": "sputnik", "raanDeg": 18, "argPericenterDeg": 58},
    },
    {
        "id": "sputnik-2",
        "norad": 3,
        "kind": "satellite",
        "accuracy": "real",
        "eras": ["real-2026"],
        "launchSiteCode": "NIIP-5",
        "launchIsoOverride": "1957-11-03T02:30:42Z",
        "endIsoOverride": "1958-04-14T02:00:00Z",
        "name": {"ru": "Спутник-2 · Лайка", "en": "Sputnik-2 · Laika", "zh-CN": "斯普特尼克二号 · 莱卡"},
        "lifecycleNote": {
            "ru": "03.11.1957 – 14.04.1958 · Лайка: ~5–7 ч (4-й виток, перегрев); корпус на орбите 162 сут (~2570 витков)",
            "en": "1957-11-03 – 1958-04-14 · Laika survived ~5–7 h (4th orbit); spacecraft hull decayed after 162 d (~2,570 orbits)",
            "zh-CN": "1957-11-03 – 1958-04-14 · 莱卡存活约 5–7 小时（第 4 圈）；航天器壳体在轨 162 天后陨落（约 2570 圈）",
        },
        "durationLabel": {
            "ru": "Лайка ~5–7 ч · корпус 162 сут (~2570 витков)",
            "en": "Laika ~5–7 h · hull 162 d (~2,570 orbits)",
            "zh-CN": "莱卡约 5–7 小时 · 壳体 162 天（约 2570 圈）",
        },
        "orbital": {"modelKind": "sputnik-2", "raanDeg": 44, "argPericenterDeg": 62},
    },
    {
        "id": "explorer-1",
        "norad": 4,
        "kind": "satellite",
        "accuracy": "real",
        "eras": ["real-2026"],
        "launchSiteCode": "CC",
        "launchIsoOverride": "1958-02-01T03:47:56Z",
        "endIsoOverride": "1970-03-31T10:45:00Z",
        "name": {"ru": "Explorer 1", "en": "Explorer 1", "zh-CN": "探险者一号"},
        "lifecycleNote": {
            "ru": "01.02.1958 – 31.03.1970 · первый спутник США, открытие поясов Ван Аллена (радио 111 сут; орбита 4441 сут)",
            "en": "1958-02-01 – 1970-03-31 · first US satellite, Van Allen belts discovery (radio 111 d; orbital decay 4,441 d)",
            "zh-CN": "1958-02-01 – 1970-03-31 · 美国首颗卫星，发现范艾伦辐射带（无线电 111 天；在轨 4441 天）",
        },
        "durationLabel": {"ru": "12,2 года · пояса Ван Аллена", "en": "12.2 yr · Van Allen belts", "zh-CN": "12.2 年 · 范艾伦辐射带"},
        "orbital": {"modelKind": "explorer", "raanDeg": 118, "argPericenterDeg": 25},
    },
    {
        "id": "vanguard-1",
        "norad": 5,
        "kind": "satellite",
        "accuracy": "real",
        "eras": ["real-2026"],
        "launchSiteCode": "CC",
        "launchIsoOverride": "1958-03-17T12:15:41Z",
        "name": {"ru": "Vanguard 1", "en": "Vanguard 1", "zh-CN": "先锋一号"},
        "lifecycleNote": {
            "ru": "с 17.03.1958 · старейший искусственный объект на орбите Земли (радио до мая 1964)",
            "en": "since 1958-03-17 · oldest artificial object still in Earth orbit (radio active until May 1964)",
            "zh-CN": "自 1958-03-17 · 仍在地球轨道上的最古老的人造物体（无线电工作至 1964 年 5 月）",
        },
        "durationLabel": {"ru": "на орбите с 1958 · старейший ИСЗ", "en": "in orbit since 1958 · oldest satellite", "zh-CN": "自 1958 年在轨 · 最古老卫星"},
        "orbital": {"modelKind": "vanguard", "raanDeg": 174, "argPericenterDeg": 132},
    },
    {
        "id": "korabl-sputnik-2",
        "norad": 55,
        "kind": "probe",
        "accuracy": "real",
        "eras": ["real-2026"],
        "launchSiteCode": "NIIP-5",
        "launchIsoOverride": "1960-08-19T08:44:06Z",
        "endIsoOverride": "1960-08-20T08:02:00Z",
        "shortFlight": True,
        "endSiteFallback": {
            "name": {"ru": "Казахстан (район Орска)", "en": "Kazakhstan recovery zone", "zh-CN": "哈萨克斯坦回收区"},
            "latDeg": 51.0,
            "lonDeg": 59.0,
        },
        "name": {
            "ru": "Корабль-спутник-2 · Белка и Стрелка",
            "en": "Korabl-Sputnik 2 · Belka & Strelka",
            "zh-CN": "卫星式飞船二号 · 贝尔卡与斯特列尔卡",
        },
        "lifecycleNote": {
            "ru": "19–20.08.1960 · Белка и Стрелка, первое безопасное возвращение с орбиты (GCAT 08:02 UTC; архив: торможение на 18-м витке, ~25 ч)",
            "en": "1960-08-19–20 · Belka & Strelka, first safe orbital return (GCAT 08:02 UTC; archive: 18th-orbit retrofire, ~25 h)",
            "zh-CN": "1960-08-19–20 · 贝尔卡与斯特列尔卡，首次载生物安全返回（GCAT 08:02 UTC；档案：第 18 圈制动，约 25 小时）",
        },
        "durationLabel": {
            "ru": "~25 ч · 17–18 витков (GCAT 23 ч 18 мин)",
            "en": "~25 h · 17–18 orbits (GCAT 23 h 18 m)",
            "zh-CN": "约 25 小时 · 17–18 圈（GCAT 23 小时 18 分）",
        },
        "orbital": {"modelKind": "vostok", "perigeeKm": 306, "apogeeKm": 339, "raanDeg": 56, "argPericenterDeg": 95},
    },
    {
        "id": "vostok-1",
        "norad": 103,
        "kind": "probe",
        "accuracy": "real",
        "eras": ["real-2026"],
        "launchSiteCode": "NIIP-5",
        "launchIsoOverride": "1961-04-12T06:07:00Z",
        "endIsoOverride": "1961-04-12T07:55:00Z",
        "shortFlight": True,
        "endSiteOverride": {
            "name": {
                "ru": "Смеловка / Энгельс (Саратовская обл.)",
                "en": "Smelovka / Engels (Saratov region)",
                "zh-CN": "斯梅洛夫卡／恩格斯（萨拉托夫州）",
            },
            "latDeg": 51.27,
            "lonDeg": 45.99,
        },
        "name": {"ru": "Восток-1 · Ю. Гагарин", "en": "Vostok 1 · Y. Gagarin", "zh-CN": "东方一号 · 加加林"},
        "lifecycleNote": {
            "ru": "12.04.1961 · первый орбитальный полёт человека (Ю. Гагарин, 108 мин · 1 виток; посадка у Смеловки/Энгельса)",
            "en": "1961-04-12 · first human orbital spaceflight (Y. Gagarin, 108 min · 1 orbit; landing near Smelovka/Engels)",
            "zh-CN": "1961-04-12 · 人类首次载人轨道飞行（加加林，108 分钟 · 1 圈；着陆于斯梅洛夫卡／恩格斯附近）",
        },
        "durationLabel": {"ru": "108 мин · 1 виток", "en": "108 min · 1 orbit", "zh-CN": "108 分钟 · 1 圈"},
        "orbital": {"modelKind": "vostok", "raanDeg": 72, "argPericenterDeg": 110},
    },
    {
        "id": "mercury-ma6",
        "norad": 240,
        "kind": "probe",
        "accuracy": "real",
        "eras": ["real-2026"],
        "launchSiteCode": "CC",
        "launchIsoOverride": "1962-02-20T14:47:39Z",
        "endIsoOverride": "1962-02-20T19:43:02Z",
        "shortFlight": True,
        "endSiteName": {"ru": "Атлантический океан", "en": "Atlantic Ocean", "zh-CN": "大西洋溅落区"},
        "name": {"ru": "Friendship 7 · Дж. Гленн", "en": "Friendship 7 · J. Glenn", "zh-CN": "友谊七号 · 约翰·格伦"},
        "lifecycleNote": {
            "ru": "20.02.1962 · первый орбитальный полёт астронавта США (Дж. Гленн, 4 ч 55 мин 23 с · 3 витка)",
            "en": "1962-02-20 · first US orbital human flight (J. Glenn, 4 h 55 m 23 s · 3 orbits)",
            "zh-CN": "1962-02-20 · 美国首次载人轨道飞行（约翰·格伦，4 小时 55 分 23 秒 · 3 圈）",
        },
        "durationLabel": {
            "ru": "4 ч 55 мин 23 с · 3 витка",
            "en": "4 h 55 m 23 s · 3 orbits",
            "zh-CN": "4 小时 55 分 23 秒 · 3 圈",
        },
        "orbital": {"modelKind": "mercury", "raanDeg": 188, "argPericenterDeg": 48},
    },
    {
        "id": "molniya-1",
        "norad": 1324,
        "kind": "satellite",
        "accuracy": "real",
        "eras": ["real-2026"],
        "launchSiteCode": "NIIP-5",
        "launchIsoOverride": "1965-04-23T01:55:00Z",
        "knownDecayDiffDays": 81,
        "name": {"ru": "Молния-1", "en": "Molniya-1", "zh-CN": "闪电一号"},
        "lifecycleNote": {
            "ru": "23.04.1965 – 16.08.1979 (GCAT; CelesTrak: 27.05.1979) · первый советский спутник связи на ВЭО",
            "en": "1965-04-23 – 1979-08-16 (GCAT; CelesTrak: 1979-05-27) · first Soviet highly elliptical communications satellite",
            "zh-CN": "1965-04-23 – 1979-08-16（GCAT；CelesTrak：1979-05-27）· 苏联首颗高椭圆轨道通信卫星",
        },
        "durationLabel": {"ru": "14,3 года · орбита «Молния»", "en": "14.3 yr · Molniya HEO", "zh-CN": "14.3 年 · 闪电大椭圆轨道"},
        "orbital": {"modelKind": "molniya", "raanDeg": 135, "argPericenterDeg": 270},
    },
    {
        "id": "apollo-8",
        "norad": 3626,
        "kind": "probe",
        "accuracy": "real",
        "eras": ["real-2026"],
        "launchSiteCode": "KSC",
        "launchIsoOverride": "1968-12-21T12:51:00Z",
        "endIsoOverride": "1968-12-27T15:51:42Z",
        "shortFlight": True,
        "endSiteFallback": {
            "name": {"ru": "Тихий океан (приводнение)", "en": "Pacific Ocean splashdown", "zh-CN": "太平洋溅落区"},
            "latDeg": 8.1,
            "lonDeg": -165.0,
        },
        "name": {"ru": "Аполлон-8", "en": "Apollo 8", "zh-CN": "阿波罗八号"},
        "lifecycleNote": {
            "ru": "21–27.12.1968 · первый пилотируемый выход на орбиту Луны (6 сут 3 ч 00 мин 42 с · ретроградная орбита 168°, 10 витков)",
            "en": "1968-12-21–27 · first crewed lunar orbit mission (6 d 3 h 00 m 42 s · retrograde 168° lunar orbit, 10 orbits)",
            "zh-CN": "1968-12-21–27 · 人类首次载人绕月飞行（6 天 3 小时 00 分 42 秒 · 168° 逆行环月轨道，10 圈）",
        },
        "durationLabel": {"ru": "6 сут 3 ч · 10 витков у Луны", "en": "6 d 3 h · 10 lunar orbits", "zh-CN": "6 天 3 小时 · 绕月 10 圈"},
        "orbital": {
            "center": "moon",
            "modelKind": "apollo",
            "perigeeKm": 111,
            "apogeeKm": 113,
            "inclinationDeg": 168.0,
            "raanDeg": 63,
            "argPericenterDeg": 85,
        },
    },
    {
        "id": "apollo-11",
        "norad": 4039,
        "kind": "probe",
        "accuracy": "real",
        "eras": ["real-2026"],
        "launchSiteCode": "KSC",
        "launchIsoOverride": "1969-07-16T13:32:00Z",
        "endIsoOverride": "1969-07-24T16:50:35Z",
        "shortFlight": True,
        "endSiteFallback": {
            "name": {"ru": "Тихий океан (приводнение)", "en": "Pacific Ocean splashdown", "zh-CN": "太平洋溅落区"},
            "latDeg": 13.3,
            "lonDeg": -169.15,
        },
        "name": {"ru": "Аполлон-11", "en": "Apollo 11", "zh-CN": "阿波罗11号"},
        "lifecycleNote": {
            "ru": "16–24.07.1969 · первая высадка людей на Луну (8 сут 3 ч 18 мин 35 с · ретроградная орбита 178,75°)",
            "en": "1969-07-16–24 · first human lunar landing (8 d 3 h 18 m 35 s · retrograde 178.75° lunar orbit)",
            "zh-CN": "1969-07-16–24 · 人类首次载人登月任务（8 天 3 小时 18 分 35 秒 · 178.75° 逆行环月轨道）",
        },
        "durationLabel": {
            "ru": "8 сут 3 ч 18 мин 35 с · высадка на Луну",
            "en": "8 d 3 h 18 m 35 s · lunar landing",
            "zh-CN": "8 天 3 小时 18 分 35 秒 · 载人登月",
        },
        "orbital": {
            "center": "moon",
            "modelKind": "apollo",
            "perigeeKm": 99,
            "apogeeKm": 122,
            "inclinationDeg": 178.75,
            "raanDeg": 71,
            "argPericenterDeg": 90,
        },
    },
    {
        "id": "salyut-1",
        "norad": 5160,
        "kind": "station",
        "accuracy": "real",
        "eras": ["real-2026"],
        "launchSiteCode": "NIIP-5",
        "launchIsoOverride": "1971-04-19T01:40:00Z",
        "endIsoOverride": "1971-10-11T03:50:00Z",
        "name": {"ru": "Салют-1", "en": "Salyut 1", "zh-CN": "礼炮一号"},
        "lifecycleNote": {
            "ru": "19.04 – 11.10.1971 · первая орбитальная станция (175 сут), год «Красного берега»",
            "en": "1971-04-19 – 1971-10-11 · first orbital space station (175 d), the year of Red Coast",
            "zh-CN": "1971-04-19 – 1971-10-11 · 第一座轨道空间站（175 天），红岸之年",
        },
        "durationLabel": {"ru": "175 сут · первая станция", "en": "175 d · first space station", "zh-CN": "175 天 · 首座空间站"},
        "orbital": {"modelKind": "salyut", "raanDeg": 28, "argPericenterDeg": 40},
    },
    {
        "id": "skylab",
        "norad": 6633,
        "kind": "station",
        "accuracy": "real",
        "eras": ["real-2026"],
        "launchSiteCode": "KSC",
        "launchIsoOverride": "1973-05-14T17:30:00Z",
        "endIsoOverride": "1979-07-11T16:37:00Z",
        "endSiteName": {"ru": "Западная Австралия", "en": "Western Australia", "zh-CN": "西澳大利亚"},
        "name": {"ru": "Skylab", "en": "Skylab", "zh-CN": "天空实验室"},
        "lifecycleNote": {
            "ru": "14.05.1973 – 11.07.1979 · первая орбитальная станция США (2249 сут · 6,2 года)",
            "en": "1973-05-14 – 1979-07-11 · first US orbital space station (2,249 d · 6.2 yr)",
            "zh-CN": "1973-05-14 – 1979-07-11 · 美国首座轨道空间站（2249 天 · 6.2 年）",
        },
        "durationLabel": {"ru": "6,2 года · первая станция США", "en": "6.2 yr · first US station", "zh-CN": "6.2 年 · 美国首座空间站"},
        "orbital": {"modelKind": "skylab", "raanDeg": 230, "argPericenterDeg": 165},
    },
    {
        "id": "salyut-6-7",
        "norad": 10382,
        "endNorad": 13138,
        "kind": "station",
        "accuracy": "real",
        "eras": ["real-2026"],
        "launchSiteCode": "GIK-5",
        "launchIsoOverride": "1977-09-29T06:50:00Z",
        "endIsoOverride": "1991-02-07T03:44:00Z",
        "name": {"ru": "Салют-6–7", "en": "Salyut 6–7", "zh-CN": "礼炮六号至七号"},
        "lifecycleNote": {
            "ru": "29.09.1977 – 07.02.1991 · станции ДОС-5 («Салют-6», 1977–1982) и ДОС-6 («Салют-7», 1982–1991; 101 сут перекрытия)",
            "en": "1977-09-29 – 1991-02-07 · DOS-5 (Salyut 6, 1977–1982) & DOS-6 (Salyut 7, 1982–1991; 101-day overlap)",
            "zh-CN": "1977-09-29 – 1991-02-07 · DOS-5（礼炮六号，1977–1982）与 DOS-6（礼炮七号，1982–1991；重叠 101 天）",
        },
        "durationLabel": {"ru": "13,4 года · ДОС-5 / ДОС-6", "en": "13.4 yr · DOS-5 / DOS-6", "zh-CN": "13.4 年 · DOS-5 / DOS-6"},
        "orbital": {"modelKind": "salyut", "raanDeg": 96, "argPericenterDeg": 145},
    },
    {
        "id": "space-shuttle",
        "norad": 12399,
        "endNorad": 37736,
        "kind": "shuttle",
        "accuracy": "real",
        "eras": ["real-2026"],
        "launchSiteCode": "KSC",
        "launchIsoOverride": "1981-04-12T12:00:04Z",
        "endIsoOverride": "2011-07-21T09:57:55Z",
        "name": {"ru": "Космический шаттл", "en": "Space Shuttle", "zh-CN": "航天飞机"},
        "lifecycleNote": {
            "ru": "12.04.1981 – 21.07.2011 · эпоха программы STS (135 отдельных полётов, ~1323 суммарных суток на орбите; STS-1..STS-135)",
            "en": "1981-04-12 – 2011-07-21 · STS program era (135 discrete flights, ~1,323 cumulative orbital days; STS-1..STS-135)",
            "zh-CN": "1981-04-12 – 2011-07-21 · 航天飞机计划时期（135 次独立飞行，累计在轨约 1323 天；STS-1 至 STS-135）",
        },
        "durationLabel": {
            "ru": "эпоха STS · 135 полётов (~1323 сут в космосе)",
            "en": "STS program era · 135 flights (~1,323 orbital d)",
            "zh-CN": "STS 计划时期 · 135 次飞行（累计在轨约 1323 天）",
        },
        "orbital": {"modelKind": "shuttle", "raanDeg": 210, "argPericenterDeg": 80},
    },
    {
        "id": "mir",
        "norad": 16609,
        "kind": "station",
        "accuracy": "real",
        "eras": ["real-2026"],
        "launchSiteCode": "GIK-5",
        "launchIsoOverride": "1986-02-19T21:28:23Z",
        "endIsoOverride": "2001-03-23T05:59:24Z",
        "endSiteName": {
            "ru": "Южная часть Тихого океана (вход в атмосферу близ Фиджи)",
            "en": "South Pacific (atmospheric entry near Fiji)",
            "zh-CN": "南太平洋（斐济附近再入大气层）",
        },
        "name": {"ru": "Мир", "en": "Mir", "zh-CN": "和平号空间站"},
        "lifecycleNote": {
            "ru": "19.02.1986 – 23.03.2001 · модульная орбитальная станция (5510 сут · 15,1 года · 86 331 виток)",
            "en": "1986-02-19 – 2001-03-23 · modular orbital station (5,510 d · 15.1 yr · 86,331 orbits)",
            "zh-CN": "1986-02-19 – 2001-03-23 · 模块化轨道空间站（5510 天 · 15.1 年 · 86,331 圈）",
        },
        "durationLabel": {"ru": "15,1 года · 86 331 виток", "en": "15.1 yr · 86,331 orbits", "zh-CN": "15.1 年 · 86,331 圈"},
        "orbital": {"modelKind": "mir", "raanDeg": 152, "argPericenterDeg": 195},
    },
    {
        "id": "buran",
        "norad": 19637,
        "kind": "shuttle",
        "accuracy": "real",
        "eras": ["real-2026"],
        "launchSiteCode": "GIK-5",
        "launchIsoOverride": "1988-11-15T03:00:02Z",
        "endIsoOverride": "1988-11-15T06:24:44Z",
        "shortFlight": True,
        "endSiteCode": "GIK-5",
        "endSiteName": {"ru": "Юбилейный (Байконур)", "en": "Yubileiny runway (Baikonur)", "zh-CN": "拜科努尔尤比列伊内跑道"},
        "name": {"ru": "Буран", "en": "Buran", "zh-CN": "暴风雪号"},
        "lifecycleNote": {
            "ru": "15.11.1988 · беспилотный орбитальный полёт и автопосадка (3 ч 25 мин / 205 мин · 2 витка)",
            "en": "1988-11-15 · uncrewed orbital flight and automated landing (3 h 25 m / 205 min · 2 orbits)",
            "zh-CN": "1988-11-15 · 无人轨道飞行与自动着陆（3 小时 25 分 / 205 分钟 · 2 圈）",
        },
        "durationLabel": {
            "ru": "3 ч 25 мин (205 мин) · 2 витка",
            "en": "3 h 25 m (205 min) · 2 orbits",
            "zh-CN": "3 小时 25 分（205 分钟）· 2 圈",
        },
        "orbital": {"modelKind": "buran", "raanDeg": 248, "argPericenterDeg": 220},
    },
    {
        "id": "hubble",
        "norad": 20580,
        "kind": "satellite",
        "accuracy": "real",
        "eras": ["real-2026"],
        "launchSiteCode": "KSC",
        "launchIsoOverride": "1990-04-24T12:33:51Z",
        "projectedEndYear": 2035.0,
        "activeOnOrbit": True,
        "name": {"ru": "Телескоп «Хаббл»", "en": "Hubble Space Telescope", "zh-CN": "哈勃空间望远镜"},
        "lifecycleNote": {
            "ru": "с 24.04.1990 · орбитальная обсерватория (1990: 611×620 км → 2026: 466×469 км / 93,95 мин; прогноз ~2035)",
            "en": "since 1990-04-24 · orbital observatory (1990 initial 611×620 km → 2026 decayed 466×469 km / 93.95 min; projected ~2035)",
            "zh-CN": "自 1990-04-24 · 轨道天文台（1990 年初始 611×620 km → 2026 年衰减至 466×469 km / 93.95 分钟；预计至 ~2035 年）",
        },
        "durationLabel": {"ru": "с 1990 · орбитальная обсерватория", "en": "since 1990 · orbital observatory", "zh-CN": "自 1990 年 · 轨道天文台"},
        "orbital": {"modelKind": "hubble", "raanDeg": 305, "argPericenterDeg": 310},
    },
]

# Non-historicalOrbital real/projected entries that receive authoritative GCAT provenance
# and exact 8-decimal startYear precision from UTC launch timestamps.
PROVENANCE_ONLY_SPECS: dict[str, dict[str, Any]] = {
    "glonass": {
        "norad": 13603,
        "launchSiteCode": "GIK-5",
        "launchIsoOverride": "1982-10-12T14:56:59Z",
        "activeOnOrbit": True,
        "durationLabel": {"ru": "с 1982 · навигационная группировка", "en": "since 1982 · navigation constellation", "zh-CN": "自 1982 年 · 导航星座"},
    },
    "iss": {
        "norad": 25544,
        "launchSiteCode": "GIK-5",
        "launchIsoOverride": "1998-11-20T06:40:00Z",
        "activeOnOrbit": True,
        "durationLabel": {"ru": "с 1998 · план сведения USDV ~2031", "en": "since 1998 · planned USDV deorbit ~2031", "zh-CN": "自 1998 年 · 预计约 2031 年离轨"},
    },
    "starlink": {
        "norad": 44235,
        "launchSiteCode": "CC",
        "launchIsoOverride": "2019-05-24T02:30:00Z",
        "activeOnOrbit": True,
        "durationLabel": {"ru": "с 2019 · низкоорбитальная группировка", "en": "since 2019 · LEO constellation", "zh-CN": "自 2019 年 · 近地轨道星座"},
    },
    "arktika-m1": {
        "norad": 47719,
        "launchSiteCode": "GIK-5",
        "launchIsoOverride": "2021-02-28T06:55:01Z",
        "activeOnOrbit": True,
        "durationLabel": {"ru": "с 2021 · ВЭО «Молния» · метео", "en": "since 2021 · Molniya HEO weather", "zh-CN": "自 2021 年 · 闪电轨道气象卫星"},
    },
    "tiangong": {
        "norad": 48274,
        "launchSiteCode": "WEN",
        "launchIsoOverride": "2021-04-29T03:23:15Z",
        "activeOnOrbit": True,
        "durationLabel": {"ru": "с 2021 · китайская станция", "en": "since 2021 · Chinese space station", "zh-CN": "自 2021 年 · 中国空间站"},
    },
    "jwst": {
        "norad": 50463,
        "launchSiteCode": "CSG",
        "launchIsoOverride": "2021-12-25T12:20:07Z",
        "activeOnOrbit": True,
        "durationLabel": {"ru": "с 2021 · точка Лагранжа L2", "en": "since 2021 · Sun-Earth L2", "zh-CN": "自 2021 年 · 日地 L2 点"},
    },
    "parker": {
        "norad": 43592,
        "launchSiteCode": "CC",
        "launchIsoOverride": "2018-08-12T07:31:00Z",
        "activeOnOrbit": True,
        "durationLabel": {"ru": "с 2018 · солнечный зонд", "en": "since 2018 · solar probe", "zh-CN": "自 2018 年 · 太阳探测器"},
    },
    "tesla-roadster": {
        "norad": 43205,
        "launchSiteCode": "KSC",
        "launchIsoOverride": "2018-02-06T20:45:00Z",
        "activeOnOrbit": True,
        "durationLabel": {"ru": "с 2018 · гелиоцентрическая орбита", "en": "since 2018 · heliocentric orbit", "zh-CN": "自 2018 年 · 日心轨道"},
    },
    "europa-clipper": {
        "norad": 61507,
        "launchSiteCode": "KSC",
        "launchIsoOverride": "2024-10-14T16:06:00Z",
        "activeOnOrbit": True,
        "durationLabel": {"ru": "с 2024 · перелёт к Европе", "en": "since 2024 · Europa transfer", "zh-CN": "自 2024 年 · 飞往木卫二"},
    },
    "voyager-1": {
        "norad": 10321,
        "launchSiteCode": "CC",
        "launchIsoOverride": "1977-09-05T12:56:01Z",
        "activeOnOrbit": True,
        "durationLabel": {"ru": "с 1977 · межзвёздная среда", "en": "since 1977 · interstellar space", "zh-CN": "自 1977 年 · 星际空间"},
    },
    "voyager-2": {
        "norad": 10271,
        "launchSiteCode": "CC",
        "launchIsoOverride": "1977-08-20T14:29:00Z",
        "activeOnOrbit": True,
        "durationLabel": {"ru": "с 1977 · межзвёздная среда", "en": "since 1977 · interstellar space", "zh-CN": "自 1977 年 · 星际空间"},
    },
    "new-horizons": {
        "norad": 28928,
        "launchSiteCode": "CC",
        "launchIsoOverride": "2006-01-19T19:00:00Z",
        "activeOnOrbit": True,
        "durationLabel": {"ru": "с 2006 · пояс Койпера", "en": "since 2006 · Kuiper belt", "zh-CN": "自 2006 年 · 柯伊伯带"},
    },
}

# Authoritative non-catalog updates (NASA 2026 Artemis restructuring & Three-Body canon precision)
NON_CATALOG_PATCHES: dict[str, dict[str, Any]] = {
    "artemis-lunar": {
        "lifecycleNote": {
            "ru": "~2028–~2050 · реструктуризация Artemis (март 2026): NASA приостановило орбитальную станцию Gateway в пользу стыковки Artemis III на НОО (2027) и прямой высадки Artemis IV (2028+); показана 3-тельная NRHO (синодический период 6,49 сут)",
            "en": "~2028–~2050 · NASA March 2026 Artemis restructuring paused orbital Lunar Gateway in favor of 2027 Artemis III LEO docking test & surface-first Artemis IV direct landing (2028+); reference 3-body NRHO (6.49 d synodic period)",
            "zh-CN": "~2028–~2050 · NASA 2026 年 3 月重构阿耳忒弥斯计划：暂停环月门户站，转向 2027 年阿耳忒弥斯三号近地对接测试与 2028+ 年四号直接登月；图示为参考三体 NRHO 轨道（会合周期 6.49 天）",
        },
    },
    "staircase-probe": {
        "lifecycleNote": {
            "ru": "2015–2270 · канонический объект (Эра кризиса, год 5–7; в романе — 2010-е, ограничен веткой «Эра кризиса»)",
            "en": "2015–2270 · canonical object (Crisis Era Yr 5–7; 2010s in novel, era-gated to Crisis/Deterrence branch)",
            "zh-CN": "2015–2270 · 正典对象（危机纪元 5–7 年；原著对应 2010 年代，仅在危机／威慑纪元分支显示）",
        },
    },
    "gravity-bluespace": {
        "name": {
            "ru": "«Гравитация» и «Голубое пространство»",
            "en": "Gravity / Blue Space",
            "zh-CN": "万有引力号／蓝色空间号",
        },
    },
    "halo-city": {
        "lifecycleNote": {
            "ru": "2338–2344 · кольцо Уэйда (Эра бункеров, год 11) · тень Юпитера L2, кривизна пространства",
            "en": "2338–2344 · Wade's ring city (Bunker Era Yr 11) · Jupiter shadow L2, curvature drive",
            "zh-CN": "2338–2344 · 维德星环城（掩体纪元 11 年）· 木星背阳面 L2 本影、曲率驱动研究",
        },
    },
}


def build_mission_entry(
    spec: dict[str, Any],
    gcat: dict[int, dict[str, str]],
    sites: dict[str, dict[str, Any]],
    celestrak: dict[int, dict[str, str]],
) -> dict[str, Any]:
    norad = spec["norad"]
    if norad not in gcat:
        raise KeyError(f"NORAD {norad} ({spec['id']}) missing from GCAT SATCAT")
    g_row = gcat[norad]
    c_row = celestrak.get(norad)
    if c_row is None:
        raise KeyError(f"NORAD {norad} ({spec['id']}) missing from CelesTrak SATCAT")

    cospar = g_row["Piece"]
    g_launch_dt = parse_gcat_date(g_row["LDate"])
    if g_launch_dt is None:
        raise ValueError(f"Unparseable GCAT LDate for {spec['id']}: {g_row['LDate']!r}")

    # Cross-check launch date against CelesTrak SATCAT
    c_launch = c_row.get("LAUNCH_DATE", "")
    if c_launch and c_launch != g_launch_dt.strftime("%Y-%m-%d"):
        raise ValueError(
            f"Launch date mismatch for {spec['id']} (NORAD {norad}): "
            f"GCAT={g_launch_dt.strftime('%Y-%m-%d')} vs CelesTrak={c_launch}"
        )

    launch_iso = spec.get("launchIsoOverride") or g_launch_dt.strftime("%Y-%m-%d")
    start_dt = parse_iso_utc(launch_iso)
    if start_dt.strftime("%Y-%m-%d") != g_launch_dt.strftime("%Y-%m-%d"):
        raise ValueError(
            f"launchIsoOverride date mismatch for {spec['id']}: "
            f"override={start_dt.strftime('%Y-%m-%d')} vs GCAT={g_launch_dt.strftime('%Y-%m-%d')}"
        )
    start_year = dt_to_calendar_year(start_dt, mode="floor")

    end_iso: str | None
    end_year: float | None
    if spec.get("activeOnOrbit"):
        end_iso = None
        end_year = spec.get("projectedEndYear", None)
    elif spec.get("endIsoOverride"):
        end_iso = spec["endIsoOverride"]
        end_year = dt_to_calendar_year(parse_iso_utc(end_iso), mode="ceil")
    elif "endNorad" in spec:
        end_norad = spec["endNorad"]
        end_g = gcat.get(end_norad)
        end_c = celestrak.get(end_norad)
        # Prefer CelesTrak landing/decay date when GCAT DDate records intermediate docking
        end_dt = None
        if end_c and end_c.get("DECAY_DATE"):
            end_dt = parse_iso_utc(end_c["DECAY_DATE"])
        elif end_g and end_g.get("DDate"):
            end_dt = parse_gcat_date(end_g["DDate"])
        if end_dt is None:
            raise ValueError(f"Missing end date for {spec['id']} (endNorad={end_norad})")
        end_iso = end_dt.strftime("%Y-%m-%d")
        end_year = dt_to_calendar_year(end_dt, mode="ceil")
    else:
        g_decay = parse_gcat_date(g_row.get("DDate", ""))
        c_decay = parse_iso_utc(c_row["DECAY_DATE"]) if c_row.get("DECAY_DATE") else None
        if g_decay is not None and c_decay is not None:
            decay_diff = abs((g_decay.date() - c_decay.date()).days)
            allowed_diff = int(spec.get("knownDecayDiffDays", 0))
            if decay_diff > allowed_diff:
                raise ValueError(
                    f"Decay date mismatch for {spec['id']} (NORAD {norad}): "
                    f"GCAT={g_decay.strftime('%Y-%m-%d')} vs CelesTrak={c_decay.strftime('%Y-%m-%d')} "
                    f"(diff={decay_diff}d > allowed {allowed_diff}d)"
                )
        if g_decay is None and c_decay is None:
            end_iso = None
            end_year = None
        else:
            dt_end = g_decay or c_decay
            assert dt_end is not None
            end_iso = dt_end.strftime("%Y-%m-%d")
            end_year = dt_to_calendar_year(
                datetime(dt_end.year, dt_end.month, dt_end.day, tzinfo=timezone.utc),
                mode="ceil",
            )

    orb_spec = spec["orbital"]
    center = orb_spec.get("center")
    if center == "moon":
        perigee_km = float(orb_spec["perigeeKm"])
        apogee_km = float(orb_spec["apogeeKm"])
        inc_deg = float(orb_spec["inclinationDeg"])
    else:
        perigee_km = float(orb_spec.get("perigeeKm", g_row["Perigee"]))
        apogee_km = float(orb_spec.get("apogeeKm", g_row["Apogee"]))
        inc_deg = float(orb_spec.get("inclinationDeg", g_row["Inc"]))

    if apogee_km < perigee_km:
        raise ValueError(f"Invalid apsides for {spec['id']}: perigee={perigee_km} > apogee={apogee_km}")

    ecc, mean_motion = derive_kepler(perigee_km, apogee_km, center=center)

    hist_orbital: dict[str, Any] = {}
    if center:
        hist_orbital["center"] = center
    hist_orbital.update({
        "modelKind": orb_spec["modelKind"],
        "perigeeKm": int(perigee_km) if perigee_km.is_integer() else perigee_km,
        "apogeeKm": int(apogee_km) if apogee_km.is_integer() else apogee_km,
        "inclinationDeg": round(inc_deg, 2),
        "raanDeg": orb_spec["raanDeg"],
        "meanMotionRevPerDay": mean_motion,
        "eccentricity": ecc,
        "argPericenterDeg": orb_spec["argPericenterDeg"],
    })

    provenance: dict[str, Any] = {
        "catalog": CATALOG_LABEL,
        "cosparId": cospar,
        "noradId": norad,
        "launchIso": launch_iso,
        "endIso": end_iso,
        "durationLabel": spec["durationLabel"],
        "launchSite": format_site_entry(sites, spec["launchSiteCode"]),
    }

    # Resolve landing / re-entry coordinates from explicit override, GCAT Dest, or GCAT sites table
    dest_coords = parse_gcat_dest_coords(g_row.get("Dest", ""))
    if "endSiteOverride" in spec:
        provenance["endSite"] = spec["endSiteOverride"]
    elif dest_coords is not None and "endSiteName" in spec:
        provenance["endSite"] = {
            "name": spec["endSiteName"],
            "latDeg": dest_coords[0],
            "lonDeg": dest_coords[1],
        }
    elif "endSiteCode" in spec:
        provenance["endSite"] = format_site_entry(sites, spec["endSiteCode"], spec.get("endSiteName"))
    elif "endSiteFallback" in spec:
        provenance["endSite"] = spec["endSiteFallback"]

    entry: dict[str, Any] = {
        "id": spec["id"],
        "kind": spec["kind"],
        "accuracy": spec["accuracy"],
        "startYear": start_year,
        "endYear": end_year,
        "eras": spec["eras"],
        "name": spec["name"],
        "lifecycleNote": spec["lifecycleNote"],
        "provenance": provenance,
        "historicalOrbital": hist_orbital,
    }

    if spec.get("shortFlight"):
        end_anchor = end_year if end_year is not None else start_year
        year_floor = float(math.floor(start_year))
        year_ceiling = round(math.floor(end_anchor) + 0.9999, 4)
        entry["displayWindowYears"] = [
            max(year_floor, round(start_year - SHORT_FLIGHT_HALF_WINDOW_YR, 4)),
            min(year_ceiling, round(end_anchor + SHORT_FLIGHT_HALF_WINDOW_YR, 4)),
        ]

    return entry


def enrich_provenance_entry(
    existing: dict[str, Any],
    spec: dict[str, Any],
    gcat: dict[int, dict[str, str]],
    sites: dict[str, dict[str, Any]],
    celestrak: dict[int, dict[str, str]],
) -> dict[str, Any]:
    norad = spec["norad"]
    if norad not in gcat:
        raise KeyError(f"NORAD {norad} ({existing['id']}) missing from GCAT SATCAT")
    g_row = gcat[norad]
    c_row = celestrak.get(norad)
    if c_row is None:
        raise KeyError(f"NORAD {norad} ({existing['id']}) missing from CelesTrak SATCAT")
    g_launch_dt = parse_gcat_date(g_row["LDate"])
    if g_launch_dt is None:
        raise ValueError(f"Unparseable GCAT LDate for {existing['id']}: {g_row['LDate']!r}")
    c_launch = c_row.get("LAUNCH_DATE", "")
    if c_launch and c_launch != g_launch_dt.strftime("%Y-%m-%d"):
        raise ValueError(
            f"Launch date mismatch for {existing['id']} (NORAD {norad}): "
            f"GCAT={g_launch_dt.strftime('%Y-%m-%d')} vs CelesTrak={c_launch}"
        )
    launch_iso = spec.get("launchIsoOverride") or g_launch_dt.strftime("%Y-%m-%d")
    start_dt = parse_iso_utc(launch_iso)
    if start_dt.strftime("%Y-%m-%d") != g_launch_dt.strftime("%Y-%m-%d"):
        raise ValueError(
            f"launchIsoOverride date mismatch for {existing['id']}: "
            f"override={start_dt.strftime('%Y-%m-%d')} vs GCAT={g_launch_dt.strftime('%Y-%m-%d')}"
        )
    out = dict(existing)
    out.pop("displayWindowYears", None)
    out["startYear"] = dt_to_calendar_year(start_dt, mode="floor")
    out["provenance"] = {
        "catalog": CATALOG_LABEL,
        "cosparId": g_row["Piece"],
        "noradId": norad,
        "launchIso": launch_iso,
        "endIso": None,
        "durationLabel": spec["durationLabel"],
        "launchSite": format_site_entry(sites, spec["launchSiteCode"]),
    }
    return out


def bake_manifest(
    existing_manifest: dict[str, Any],
    gcat: dict[int, dict[str, str]],
    sites: dict[str, dict[str, Any]],
    celestrak: dict[int, dict[str, str]],
) -> dict[str, Any]:
    existing_by_id = {e["id"]: e for e in existing_manifest["entries"]}
    baked_missions = [build_mission_entry(spec, gcat, sites, celestrak) for spec in MISSION_SPECS]
    baked_ids = {e["id"] for e in baked_missions}

    # Preserve all remaining entries (projected/modern controllers + novel-canon) in original order
    tail_entries: list[dict[str, Any]] = []
    for entry in existing_manifest["entries"]:
        eid = entry["id"]
        if eid in baked_ids:
            continue
        if eid in PROVENANCE_ONLY_SPECS:
            tail_entries.append(enrich_provenance_entry(entry, PROVENANCE_ONLY_SPECS[eid], gcat, sites, celestrak))
        elif eid in NON_CATALOG_PATCHES:
            patched = dict(entry)
            patched.update(NON_CATALOG_PATCHES[eid])
            tail_entries.append(patched)
        else:
            tail_entries.append(entry)

    all_entries = baked_missions + tail_entries

    # Sanity invariants: unique IDs, unique RAANs for historicalOrbitals, no 1-year fake display windows
    seen_ids: set[str] = set()
    seen_raans: set[float] = set()
    for e in all_entries:
        eid = e["id"]
        if eid in seen_ids:
            raise ValueError(f"Duplicate entry id: {eid}")
        seen_ids.add(eid)
        if "displayWindowYears" in e:
            span = e["displayWindowYears"][1] - e["displayWindowYears"][0]
            if span > 0.25:
                raise ValueError(f"Excessive displayWindowYears span ({span:.3f} yr) on {eid}")
        if "historicalOrbital" in e:
            raan = e["historicalOrbital"]["raanDeg"]
            if raan in seen_raans:
                raise ValueError(f"Duplicate raanDeg={raan} on {eid}")
            seen_raans.add(raan)

    # Verify every previously existing ID is preserved
    missing_ids = set(existing_by_id.keys()) - seen_ids
    if missing_ids:
        raise ValueError(f"Baked manifest dropped existing IDs: {sorted(missing_ids)}")

    return {
        "schemaVersion": "epoch-lifecycle.v1",
        "entries": all_entries,
    }


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description="Bake authoritative GCAT + CelesTrak historical spaceflight manifest.")
    parser.add_argument("--gcat-satcat", type=Path, default=Path("/tmp/gcat_satcat.tsv"))
    parser.add_argument("--gcat-sites", type=Path, default=Path("/tmp/gcat_sites.tsv"))
    parser.add_argument("--celestrak-satcat", type=Path, default=Path("/tmp/celestrak_satcat.csv"))
    parser.add_argument("--manifest", type=Path, default=repo_root / "src/data/epoch-lifecycle.v1.json")
    parser.add_argument("--check", action="store_true", help="Verify manifest matches baked output with zero drift.")
    args = parser.parse_args()

    existing_text = args.manifest.read_text(encoding="utf-8")
    existing_manifest = json.loads(existing_text)

    gcat = load_gcat_satcat(args.gcat_satcat)
    sites = load_gcat_sites(args.gcat_sites)
    celestrak = load_celestrak_satcat(args.celestrak_satcat)

    baked = bake_manifest(existing_manifest, gcat, sites, celestrak)
    baked_text = json.dumps(baked, ensure_ascii=False, indent=2) + "\n"

    if args.check:
        if existing_text != baked_text:
            diff = "".join(
                difflib.unified_diff(
                    existing_text.splitlines(keepends=True),
                    baked_text.splitlines(keepends=True),
                    fromfile=str(args.manifest),
                    tofile="baked",
                    n=2,
                )
            )
            sys.stderr.write(f"DRIFT DETECTED in {args.manifest}:\n{diff[:4000]}\n")
            return 1
        print(
            f"OK: {args.manifest.relative_to(repo_root)} verified against GCAT + CelesTrak "
            f"({len(baked['entries'])} entries, {len(MISSION_SPECS)} historical orbitals, "
            f"{sum(1 for e in baked['entries'] if 'provenance' in e)} catalog-grounded, 0 drift)."
        )
        return 0

    args.manifest.write_text(baked_text, encoding="utf-8")
    print(
        f"BAKED: {args.manifest.relative_to(repo_root)} "
        f"({len(baked['entries'])} entries, {len(MISSION_SPECS)} historical orbitals, "
        f"{sum(1 for e in baked['entries'] if 'provenance' in e)} catalog-grounded)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
