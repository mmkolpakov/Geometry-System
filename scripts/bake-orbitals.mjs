#!/usr/bin/env node
/**
 * Bake verified December 2026 orbital GP elements (CelesTrak / NORAD) and
 * heliocentric deep-space state vectors (NASA/JPL Horizons) into compact static JSON
 * (`public/data/orbitals.json`) for zero-cost offline-ready client rendering.
 */

import { execFile } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const OUT_PATH = resolve(process.cwd(), "public/data/orbitals.json");

async function fetchJson(url, timeoutMs = 25000) {
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.ok) return res.json();
  } catch {
    // Fallback to curl if TLS/CDN blocks Node fetch
  }
  const { stdout } = await execFileAsync(
    "curl",
    ["-fsSL", "--max-time", String(Math.ceil(timeoutMs / 1000)), url],
    { maxBuffer: 32 * 1024 * 1024 },
  );
  return JSON.parse(stdout);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function compactGp(raw, idOverride) {
  return {
    id: idOverride ?? String(raw.NORAD_CAT_ID),
    name: String(raw.OBJECT_NAME || "").trim(),
    noradId: Number(raw.NORAD_CAT_ID),
    epoch: String(raw.EPOCH || ""),
    meanMotion: Number(raw.MEAN_MOTION),
    eccentricity: Number(raw.ECCENTRICITY),
    inclinationDeg: Number(raw.INCLINATION),
    raanDeg: Number(raw.RA_OF_ASC_NODE),
    argPericenterDeg: Number(raw.ARG_OF_PERICENTER),
    meanAnomalyDeg: Number(raw.MEAN_ANOMALY),
  };
}

function parseHorizonsVector(text) {
  const match = text.match(/\$\$SOE([\s\S]*?)\$\$EOE/);
  if (!match) {
    throw new Error("Missing $$SOE..$$EOE block in Horizons response");
  }
  const block = match[1];
  const xM = block.match(/X\s*=\s*([+-]?\d+\.\d+E[+-]\d+)/i);
  const yM = block.match(/Y\s*=\s*([+-]?\d+\.\d+E[+-]\d+)/i);
  const zM = block.match(/Z\s*=\s*([+-]?\d+\.\d+E[+-]\d+)/i);
  const vxM = block.match(/VX\s*=\s*([+-]?\d+\.\d+E[+-]\d+)/i);
  const vyM = block.match(/VY\s*=\s*([+-]?\d+\.\d+E[+-]\d+)/i);
  const vzM = block.match(/VZ\s*=\s*([+-]?\d+\.\d+E[+-]\d+)/i);
  if (!xM || !yM || !zM) {
    throw new Error("Failed to parse XYZ from Horizons result");
  }
  return {
    positionAu: {
      x: Number(xM[1]),
      y: Number(yM[1]),
      z: Number(zM[1]),
    },
    velocityAuDay: {
      x: vxM ? Number(vxM[1]) : 0,
      y: vyM ? Number(vyM[1]) : 0,
      z: vzM ? Number(vzM[1]) : 0,
    },
  };
}

async function fetchHorizonsBody(command, id, names, epoch = "2026-12-15") {
  const stopDate = "2026-12-16";
  const params = new URLSearchParams({
    format: "json",
    COMMAND: `'${command}'`,
    OBJ_DATA: "'NO'",
    MAKE_EPHEM: "'YES'",
    EPHEM_TYPE: "'VECTORS'",
    CENTER: "'500@10'",
    START_TIME: `'${epoch}'`,
    STOP_TIME: `'${stopDate}'`,
    STEP_SIZE: "'1 d'",
    OUT_UNITS: "'AU-D'",
  });
  const url = `https://ssd.jpl.nasa.gov/api/horizons.api?${params.toString()}`;
  const json = await fetchJson(url, 25000);
  const vec = parseHorizonsVector(String(json.result || ""));
  const distanceAu = Math.hypot(
    vec.positionAu.x,
    vec.positionAu.y,
    vec.positionAu.z,
  );
  return {
    id,
    command: String(command),
    epoch: `${epoch}T00:00:00Z`,
    name: names,
    positionAu: vec.positionAu,
    velocityAuDay: vec.velocityAuDay,
    distanceAu: Number(distanceAu.toFixed(4)),
  };
}

function parseTleRecord(rec, idOverride) {
  const l2 = String(rec.line2 || "");
  return {
    id: idOverride ?? String(rec.satelliteId),
    name: String(rec.name || "").trim(),
    noradId: Number(rec.satelliteId),
    epoch: String(rec.date || ""),
    meanMotion: Number(l2.slice(52, 63)),
    eccentricity: Number(`0.${l2.slice(26, 33).trim()}`),
    inclinationDeg: Number(l2.slice(8, 16)),
    raanDeg: Number(l2.slice(17, 25)),
    argPericenterDeg: Number(l2.slice(34, 42)),
    meanAnomalyDeg: Number(l2.slice(43, 51)),
  };
}

async function fetchStarlinkWithFallback() {
  try {
    const arr = await fetchJson(
      "https://celestrak.org/NORAD/elements/supplemental/sup-gp.php?FILE=starlink&FORMAT=json",
    );
    if (Array.isArray(arr) && arr.length > 100) {
      const total = arr.length;
      const sample = [];
      const stride = Math.max(1, Math.floor(total / 200));
      for (let i = 0; i < total && sample.length < 200; i += stride) {
        sample.push(compactGp(arr[i]));
      }
      return { starlinkTotalCount: total, starlinkSample: sample };
    }
  } catch {
    // Fallback to open TLE mirror when CelesTrak enforces repeat-download cooldown
  }

  const pages = [1, 20, 50, 90];
  const sample = [];
  let totalItems = 11151;
  for (const page of pages) {
    const d = await fetchJson(
      `https://tle.ivanstanojevic.me/api/tle/?search=STARLINK&page=${page}&page-size=50`,
    );
    if (typeof d.totalItems === "number") totalItems = d.totalItems;
    for (const m of d.member ?? []) {
      if (sample.length < 200) sample.push(parseTleRecord(m));
    }
    await sleep(200);
  }
  return { starlinkTotalCount: totalItems, starlinkSample: sample };
}

async function main() {
  console.log("Fetching CelesTrak NORAD GP data (sequentially)...");
  const issArr = await fetchJson("https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=json");
  await sleep(300);
  const cssArr = await fetchJson("https://celestrak.org/NORAD/elements/gp.php?CATNR=48274&FORMAT=json");
  await sleep(300);
  const arktikaArr = await fetchJson("https://celestrak.org/NORAD/elements/gp.php?CATNR=47719&FORMAT=json");
  await sleep(300);
  const glonassArr = await fetchJson("https://celestrak.org/NORAD/elements/gp.php?GROUP=glo-ops&FORMAT=json");
  await sleep(300);
  const { starlinkTotalCount, starlinkSample } = await fetchStarlinkWithFallback();

  const stations = [
    compactGp(issArr[0], "iss"),
    compactGp(cssArr[0], "tiangong"),
    compactGp(arktikaArr[0], "arktika-m1"),
  ];
  const glonass = glonassArr.map((g) => compactGp(g));

  console.log("Fetching NASA/JPL Horizons vectors for 2026-12-15...");
  const [pluto, jwst, roadster, europaClipper] = await Promise.all([
    fetchHorizonsBody("999", "pluto", {
      ru: "Плутон",
      en: "Pluto",
      "zh-CN": "冥王星",
    }),
    fetchHorizonsBody("-170", "jwst", {
      ru: "Телескоп «Джеймс Уэбб» (L2)",
      en: "James Webb Space Telescope (L2)",
      "zh-CN": "詹姆斯·韦布望远镜 (L2)",
    }),
    fetchHorizonsBody("-143205", "tesla-roadster", {
      ru: "SpaceX Roadster / Starman",
      en: "SpaceX Tesla Roadster (Starman)",
      "zh-CN": "SpaceX 特斯拉跑车 (Starman)",
    }),
    fetchHorizonsBody("-159", "europa-clipper", {
      ru: "Europa Clipper (к Юпитеру)",
      en: "Europa Clipper (en route)",
      "zh-CN": "木卫二快船号（飞往木星）",
    }),
  ]);

  const out = {
    generatedAt: new Date().toISOString(),
    epoch: "2026-12-15T00:00:00Z",
    sources: {
      gp: "CelesTrak NORAD General Perturbations (GP)",
      ephemeris: "NASA/JPL Horizons API (Heliocentric Ecliptic J2000)",
    },
    stations,
    glonass,
    starlinkTotalCount,
    starlinkSample,
    pluto,
    deepSpace: [jwst, roadster, europaClipper],
  };

  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, JSON.stringify(out, null, 2) + "\n", "utf8");
  console.log(
    `Wrote ${OUT_PATH}: ${stations.length} stations, ${glonass.length} GLONASS, ${starlinkSample.length}/${starlinkTotalCount} Starlink, Pluto + ${out.deepSpace.length} deep-space probes.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
