#!/usr/bin/env node
/**
 * Fetches official NASA Public Domain 3D spacecraft models (.glb) from nasa/NASA-3D-Resources
 * into public/models/ and writes public/models/CREDITS.txt.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const MODELS = [
  {
    out: "iss.glb",
    name: "International Space Station (ISS) (B)",
    repoPath:
      "3D Models/International Space Station (ISS) (B)/International Space Station (ISS) (B).glb",
    role: "Earth LEO stations (ISS & Tiangong reference craft)",
  },
  {
    out: "jwst.glb",
    name: "James Webb Space Telescope (B)",
    repoPath:
      "3D Models/James Webb Space Telescope (B)/James Webb Space Telescope (B).glb",
    role: "Sun-Earth L2 James Webb Space Telescope",
  },
  {
    out: "voyager.glb",
    name: "Voyager Probe (A)",
    repoPath: "3D Models/Voyager Probe (A)/Voyager Probe (A).glb",
    role: "Voyager 1 & Voyager 2 interstellar probes",
  },
  {
    out: "cassini.glb",
    name: "Cassini-Huygens (B)",
    repoPath: "3D Models/Cassini-Huygens (B)/Cassini-Huygens (B).glb",
    role: "Deep-space probe (New Horizons / outer-system craft)",
  },
  {
    out: "juno.glb",
    name: "Juno (B)",
    repoPath: "3D Models/Juno (B)/Juno (B).glb",
    role: "Outer-planet probe (Europa Clipper / Jupiter explorer)",
  },
  {
    out: "parker.glb",
    name: "Parker Solar Probe",
    repoPath: "3D Models/Parker Solar Probe/Parker Solar Probe.glb",
    role: "Inner Heliosphere / Staircase radiation-shield probe",
  },
];

const OUT_DIR = path.resolve(process.cwd(), "public/models");
const BASE_URL =
  "https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/";

await mkdir(OUT_DIR, { recursive: true });

for (const m of MODELS) {
  const encodedPath = m.repoPath
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  const url = `${BASE_URL}${encodedPath}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${m.name} (${url}): HTTP ${res.status}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  // Verify binary glTF magic header "glTF" (0x46546C67)
  if (buf.length < 12 || buf.readUInt32LE(0) !== 0x46546c67) {
    throw new Error(`Downloaded ${m.out} is not a valid GLB file (${buf.length} bytes)`);
  }
  await writeFile(path.join(OUT_DIR, m.out), buf);
  console.log(`Saved ${m.out} (${(buf.length / 1024).toFixed(1)} KB)`);
}

const credits = [
  "NASA 3D Resources — Public Domain Spacecraft Models (.glb)",
  "Source repository: https://github.com/nasa/NASA-3D-Resources",
  "License: Public Domain (U.S. Government / NASA Open Source & Media Guidelines)",
  "",
  ...MODELS.map(
    (m) => `- ${m.out}: ${m.name} — ${m.role} (${m.repoPath})`,
  ),
  "",
].join("\n");

await writeFile(path.join(OUT_DIR, "CREDITS.txt"), credits, "utf8");
console.log("Wrote public/models/CREDITS.txt");
