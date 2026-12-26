import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { HistoricalModelKind } from "../domain/epochLifecycle";
import { createMetalMaterial, tagObjectTree } from "./modelUtils";

const finishes = {
  silver: ["#dce4ef", 0.88, 0.22],
  white: ["#f3f1e9", 0.15, 0.58],
  graphite: ["#222832", 0.23, 0.66],
  foil: ["#d69a42", 0.78, 0.32],
  cells: ["#244c93", 0.55, 0.27],
  green: ["#597165", 0.24, 0.56],
} as const;
type Finish = keyof typeof finishes;

/** +Y points forward, +Z dorsal. Bake dimensions so the controller owns root scale. */
export function buildHistoricalOrbitalMesh(
  modelKind: HistoricalModelKind,
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId: string,
): THREE.Group {
  const batches = new Map<Finish, THREE.BufferGeometry[]>();
  const bounds = new THREE.Box3();
  const quarter = Math.PI / 2;
  const sides = [-1, 1];

  function part(finish: Finish, geometry: THREE.BufferGeometry, x = 0, y = 0, z = 0) {
    geometry.translate(x, y, z);
    geometry.computeBoundingBox();
    bounds.union(geometry.boundingBox!);
    if (!batches.has(finish)) batches.set(finish, []);
    batches.get(finish)!.push(geometry.index ? geometry.toNonIndexed() : geometry);
  }
  function drum(finish: Finish, y: number, length: number, top: number, bottom = top) {
    part(finish, new THREE.CylinderGeometry(top, bottom, length, 24), 0, y);
  }
  function oval(finish: Finish, x: number, y: number, z: number, a: number, b: number, c: number) {
    part(finish, new THREE.SphereGeometry(1, 24, 16).scale(a, b, c), x, y, z);
  }
  function sheet(points: number[][], thickness: number) {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    return new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  }
  function limb(
    finish: Finish,
    p0: [number, number, number],
    p1: [number, number, number],
    r0: number,
    r1 = r0,
    segs = 10,
  ) {
    const a = new THREE.Vector3(...p0);
    const b = new THREE.Vector3(...p1);
    const dir = b.clone().sub(a);
    const len = dir.length();
    if (len < 1e-5) return;
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const geo = new THREE.CylinderGeometry(r1, r0, len, segs);
    geo.applyQuaternion(q);
    part(finish, geo, mid.x, mid.y, mid.z);
  }

  // Local +X runs along the boom. Rotate the complete frame and its cell strips together.
  function wing(y: number, length: number, width: number, angle: number, z = 0) {
    function panel(finish: Finish, x: number, w: number, h: number, depth: number) {
      part(finish, new THREE.BoxGeometry(w, h, depth).translate(x, 0, 0).rotateY(angle), 0, y, z);
    }
    panel("silver", 0.25, 0.5, 0.045, 0.045);
    panel("foil", 0.45 + length / 2, length, width, 0.024);
    for (let i = 0; i < 6; i++) {
      panel("cells", 0.45 + (i + 0.5) * length / 6, length / 6 - 0.02, width - 0.04, 0.032);
    }
  }

  switch (modelKind) {
    case "sputnik":
      oval("silver", 0, 0, 0, 0.5, 0.5, 0.5);
      drum("graphite", 0, 0.018, 0.502);
      for (let i = 0; i < 4; i++) {
        const length = i % 2 ? 3.8 : 4.8;
        const angle = i * quarter;
        const whip = new THREE.CylinderGeometry(0.022, 0.009, length, 8)
          .translate(0, -length / 2, 0).rotateZ(0.43).translate(0.35, -0.33, 0);
        part("silver", whip.rotateY(angle));
        part("graphite", new THREE.SphereGeometry(0.055, 10, 8).translate(0.35, -0.33, 0).rotateY(angle));
      }
      break;
    case "sputnik-2":
      // Conical PS-2 nosecone, pressurized Laika cabin, and attached Blok-A upper stage.
      drum("silver", 1.05, 0.95, 0.08, 0.36);
      oval("white", 0, 0.38, 0, 0.34, 0.34, 0.34);
      drum("silver", -0.22, 0.62, 0.36, 0.44);
      drum("graphite", -0.78, 0.52, 0.44, 0.48);
      drum("silver", -1.18, 0.28, 0.46, 0.34);
      for (let i = 0; i < 4; i++) {
        const angle = i * quarter;
        part("graphite", new THREE.CylinderGeometry(0.06, 0.11, 0.26, 12).translate(0.24, -1.42, 0).rotateY(angle));
        part("silver", new THREE.CylinderGeometry(0.014, 0.008, 1.4, 8).translate(0, -0.7, 0).rotateZ(0.45).translate(0.32, 0.62, 0).rotateY(angle));
      }
      break;
    case "explorer":
      // Slender pencil-shaped Explorer 1 / Sergeant upper stage with 4 turnstile whips.
      drum("silver", 1.32, 0.54, 0.04, 0.18);
      drum("white", 0.72, 0.66, 0.18);
      drum("graphite", 0.18, 0.42, 0.182);
      drum("white", -0.28, 0.5, 0.18);
      drum("silver", -0.92, 0.78, 0.17, 0.15);
      drum("graphite", -1.4, 0.18, 0.09, 0.14);
      for (let i = 0; i < 4; i++) {
        const angle = i * quarter;
        part("silver", new THREE.CylinderGeometry(0.012, 0.008, 0.66, 8).rotateZ(quarter).translate(0.49, 0.25, 0).rotateY(angle));
      }
      break;
    case "vanguard":
      // Vanguard 1 polished sphere with 6 orthogonal dipole antennas and 6 solar-cell windows.
      oval("silver", 0, 0, 0, 0.44, 0.44, 0.44);
      drum("graphite", 0, 0.02, 0.444);
      for (const axis of [0, 1, 2]) {
        const rod = new THREE.CylinderGeometry(0.016, 0.016, 2.6, 8);
        if (axis === 0) rod.rotateZ(quarter);
        else if (axis === 2) rod.rotateX(quarter);
        part("silver", rod);
      }
      for (let i = 0; i < 4; i++) {
        const angle = i * quarter + Math.PI / 4;
        part("cells", new THREE.BoxGeometry(0.14, 0.14, 0.04).translate(0, 0, 0.43).rotateY(angle));
      }
      part("cells", new THREE.BoxGeometry(0.14, 0.04, 0.14), 0, 0.43, 0);
      part("cells", new THREE.BoxGeometry(0.14, 0.04, 0.14), 0, -0.43, 0);
      break;
    case "vostok":
      oval("green", 0, 0.68, 0, 0.78, 0.78, 0.78);
      // Vzor optical orientation viewport bezel + recessed glass aperture
      oval("silver", 0, 0.77, 0.74, 0.22, 0.22, 0.055);
      oval("graphite", 0, 0.77, 0.78, 0.15, 0.15, 0.032);
      part("silver", new THREE.TorusGeometry(0.185, 0.022, 10, 24), 0, 0.77, 0.76);
      // Four metallic descent-module retention straps cinching the sphere to the equipment cone
      for (let i = 0; i < 4; i++) {
        const ang = i * quarter + Math.PI / 4;
        const strap = new THREE.TorusGeometry(0.79, 0.018, 8, 28, Math.PI * 0.78)
          .rotateZ(-Math.PI * 0.39)
          .rotateY(ang);
        part("silver", strap, 0, 0.68, 0);
        // Collar latch buckle at the base of each strap
        part("foil", new THREE.BoxGeometry(0.08, 0.12, 0.08).translate(0.68, 0.14, 0).rotateY(ang));
      }
      // Four iconic angled VHF telemetry whip antennas radiating from the equipment collar
      for (let i = 0; i < 4; i++) {
        const ang = i * quarter + Math.PI / 8;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        limb("silver", [0.64 * ca, 0.04, 0.64 * sa], [1.48 * ca, 0.96, 1.48 * sa], 0.016, 0.007, 8);
        part("graphite", new THREE.CylinderGeometry(0.034, 0.042, 0.07, 10).translate(0.64, 0.04, 0).rotateY(-ang));
      }
      drum("silver", -0.39, 0.8, 0.46, 0.88);
      drum("green", -0.84, 0.14, 0.9);
      drum("silver", -1.14, 0.48, 0.88, 0.44);
      drum("graphite", -1.55, 0.36, 0.15, 0.33);
      for (let i = 0; i < 8; i++) {
        part("white", new THREE.SphereGeometry(0.15, 12, 8).translate(0.57, -0.04, 0).rotateY(i * Math.PI / 4));
      }
      break;
    case "mercury":
      // Mercury Friendship 7 corrugated titanium cone, recovery tower neck, and retro-pack.
      drum("graphite", 0.05, 1.12, 0.28, 0.74);
      drum("silver", 0.78, 0.36, 0.24, 0.28);
      drum("white", 1.06, 0.22, 0.16, 0.22);
      oval("graphite", 0, -0.54, 0, 0.74, 0.16, 0.74);
      drum("foil", -0.72, 0.22, 0.34, 0.38);
      part("silver", new THREE.BoxGeometry(0.18, 0.22, 0.08), 0, 0.22, 0.53);
      for (let i = 0; i < 3; i++) {
        const angle = (i * 2 * Math.PI) / 3;
        part("silver", new THREE.CylinderGeometry(0.05, 0.08, 0.24, 10).translate(0.18, -0.84, 0).rotateY(angle));
      }
      break;
    case "skylab":
      // Skylab S-IVB workshop with gold thermal parasol, surviving single workshop wing, and 4-wing ATM windmill.
      drum("white", -0.55, 1.85, 0.56);
      drum("foil", -0.45, 0.95, 0.58);
      drum("silver", 0.58, 0.45, 0.32, 0.52);
      drum("white", 1.08, 0.62, 0.28);
      drum("graphite", 1.48, 0.18, 0.2);
      // Single surviving starboard workshop solar wing
      wing(-0.52, 1.95, 0.68, 0);
      // Apollo Telescope Mount canister + 4-wing cruciform solar windmill
      drum("graphite", 0.95, 0.44, 0.34);
      for (let i = 0; i < 4; i++) {
        wing(0.98, 1.55, 0.4, i * quarter + Math.PI / 4, 0.46);
      }
      break;
    case "salyut":
    case "mir": {
      const mir = modelKind === "mir";
      drum("green", -1.45, 0.48, 0.37);
      drum("white", -0.65, 1.14, 0.44);
      drum("silver", 0.04, 0.24, 0.31, 0.44);
      drum("green", 0.7, 1.1, 0.31);
      drum("white", 1.45, 0.43, 0.22);
      drum("graphite", 1.71, 0.1, 0.17);
      for (const side of sides) {
        const angle = side === 1 ? 0 : Math.PI;
        wing(-1.44, mir ? 2.5 : 1.1, 0.38, angle);
        wing(mir ? 0.38 : 1.42, mir ? 1.85 : 1.1, mir ? 0.58 : 0.38, angle);
      }
      if (mir) {
        // Axial Kvant-1 + aft APAS docking collar, gold MLI thermal bands & Kurs rendezvous dish
        drum("white", -2.23, 1.1, 0.36);
        drum("foil", -1.78, 0.12, 0.38);
        drum("foil", -2.74, 0.14, 0.37);
        drum("silver", -2.88, 0.22, 0.22, 0.30);
        drum("graphite", -3.02, 0.08, 0.15, 0.21);
        // Forward docking sphere collar & axial Kurs radar dish on slender mast
        part("silver", new THREE.TorusGeometry(0.24, 0.032, 10, 24).rotateX(quarter), 0, 1.66, 0);
        limb("silver", [0, 1.56, 0.24], [0, 1.88, 0.56], 0.018, 0.014, 8);
        const kursProfile = Array.from({ length: 7 }, (_, k) => {
          const r = 0.005 + k * 0.032;
          return new THREE.Vector2(r, 0.7 * r * r);
        });
        part("white", new THREE.LatheGeometry(kursProfile, 20).rotateX(0.65), 0, 1.90, 0.58);
        // Aft Kvant-1 Kurs dish & telemetry boom
        limb("silver", [0.34, -2.55, 0.12], [0.68, -2.78, 0.24], 0.016, 0.012, 8);
        part("white", new THREE.LatheGeometry(kursProfile, 20).rotateZ(-1.1), 0.70, -2.80, 0.25);
        // Four radial research modules (Kvant-2, Kristall, Spektr, Priroda) with collars, MLI bands & Kurs dishes
        for (let i = 0; i < 4; i++) {
          const angle = i * quarter;
          const length = [1.65, 1.9, 1.48, 1.72][i];
          function moduleSection(finish: Finish, offset: number, height: number, radius: number, topR = radius) {
            const tube = new THREE.CylinderGeometry(topR, radius, height, 18);
            part(finish, tube.translate(0, offset, 0).rotateX(quarter).rotateY(angle), 0, 1.42);
          }
          // Tapered docking collar adapter + locking ring
          moduleSection("silver", 0.30, 0.42, 0.18, 0.13);
          moduleSection("graphite", 0.50, 0.06, 0.21, 0.21);
          // Main pressurized hull + gold MLI thermal collar bands
          moduleSection(i === 2 ? "green" : "white", 0.52 + length / 2, length, 0.26, 0.24);
          moduleSection("foil", 0.72, 0.12, 0.275, 0.275);
          moduleSection("foil", 0.38 + length, 0.12, 0.265, 0.265);
          // Distal APAS docking cone & endcap telemetry dish
          moduleSection("silver", 0.58 + length, 0.18, 0.14, 0.22);
          moduleSection("graphite", 0.70 + length, 0.08, 0.10, 0.14);
          // Compact side radiator fin + Kurs antenna dish on alternate radial modules
          const ca = Math.cos(angle);
          const sa = Math.sin(angle);
          const radDist = 0.52 + length * 0.72;
          part("silver", new THREE.BoxGeometry(0.03, 0.38, 0.24).rotateY(angle), sa * radDist, 1.66, ca * radDist);
          if (i % 2 === 1) {
            const dishDist = 0.52 + length * 0.88;
            const dishGeo = new THREE.LatheGeometry(kursProfile, 16)
              .scale(0.75, 0.75, 0.75)
              .rotateX(quarter)
              .rotateY(angle);
            part("white", dishGeo, sa * dishDist, 1.74, ca * dishDist);
          }
          if (i % 2 === 0) {
            for (const direction of [0, Math.PI]) wing(1.42, 1.42, 0.46, direction, Math.cos(angle) * 1.6);
          }
        }
      }
      break;
    }
    case "buran":
    case "shuttle": {
      const nasaShuttle = modelKind === "shuttle";
      const delta = sheet([[-1.9, -1.9], [-1.84, -1.48], [-0.88, -0.1], [-0.45, 1.2],
        [0.45, 1.2], [0.88, -0.1], [1.84, -1.48], [1.9, -1.9]], 0.08);
      part("graphite", delta.clone(), 0, 0, -0.32);
      part("white", delta.scale(0.97, 0.97, 1), 0, -0.03, -0.25);
      oval("graphite", 0, 0, -0.27, 0.49, 2.54, 0.17);
      oval("white", 0, 1.48, 0, 0.49, 1.08, 0.39);
      oval("graphite", 0, 2.38, -0.09, 0.28, 0.25, 0.23);
      if (!nasaShuttle) {
        // Buran reinforced carbon-carbon nosecap & forward RCS thruster cluster
        oval("graphite", 0, 2.5, -0.08, 0.22, 0.16, 0.2);
        part("graphite", new THREE.BoxGeometry(0.18, 0.14, 0.04), 0, 2.18, 0.19);
        for (const side of sides) {
          part("graphite", new THREE.BoxGeometry(0.05, 0.18, 0.10), side * 0.28, 2.08, 0.04);
        }
      }
      // Crisp recessed 6-pane faceted flight-deck windshields flush with the forward fuselage (replaces bulging ovoid pill!)
      for (const side of sides) {
        // Inner forward windshield panes
        part(
          "graphite",
          new THREE.BoxGeometry(0.15, 0.15, 0.025).rotateX(-0.52).rotateZ(-side * 0.18),
          side * 0.095,
          1.84,
          0.325,
        );
        // Mid curved cockpit panes
        part(
          "graphite",
          new THREE.BoxGeometry(0.14, 0.15, 0.025).rotateX(-0.42).rotateY(side * 0.48).rotateZ(-side * 0.26),
          side * 0.235,
          1.76,
          0.275,
        );
        // Side flight-deck quarter panes
        part(
          "graphite",
          new THREE.BoxGeometry(0.13, 0.14, 0.025).rotateX(-0.22).rotateY(side * 0.92),
          side * 0.345,
          1.64,
          0.205,
        );
        // Overhead docking observation windows
        part("graphite", new THREE.BoxGeometry(0.11, 0.07, 0.018), side * 0.085, 1.48, 0.382);
      }
      part("white", new THREE.BoxGeometry(0.98, 3.08, 0.32), 0, -0.49, -0.1);
      part("white", new THREE.BoxGeometry(0.96, 0.62, 0.6), 0, -1.8);
      const fin = sheet([[0.22, -1.32], [1.38, -2.1], [1.38, -2.42], [0.22, -2.05]], 0.08);
      part("white", fin.rotateY(-quarter), 0.04);
      if (!nasaShuttle) {
        // Buran's rear bulkhead was flush; Energia carried the launch engines.
        // Its two 17D12 orbital maneuvering nacelles sit beside the tail.
        for (const side of sides) {
          part("graphite", new THREE.CylinderGeometry(0.09, 0.13, 0.46, 16), side * 0.46, -2.13, 0.16);
        }
      }
      for (const side of sides) {
        oval("white", side * 0.45, -1.61, 0.26, 0.2, 0.65, 0.21);
        if (nasaShuttle) {
          part("white", new THREE.BoxGeometry(0.07, 2.54, 0.24), side * 0.46, -0.22, 0.17);
          part("white", new THREE.BoxGeometry(0.66, 2.54, 0.05).rotateY(-side * 0.38), side * 0.77, -0.22, 0.39);
          for (let i = 0; i < 4; i++) {
            part("silver", new THREE.BoxGeometry(0.6, 0.59, 0.02).rotateY(-side * 0.38), side * 0.754, -1.17 + i * 0.63, 0.425);
          }
        }
      }
      if (nasaShuttle) {
        // Hinged payload doors with structural frames, silver radiator panels, and Canadarm/RMS anchored solidly to port sill.
        part("graphite", new THREE.BoxGeometry(0.85, 2.5, 0.03), 0, -0.22, 0.07);
        for (const side of sides) {
          for (let h = 0; h < 5; h++) {
            part("silver", new THREE.BoxGeometry(0.08, 0.04, 0.08), side * 0.47, -1.35 + h * 0.56, 0.29);
          }
          // Framed forward & aft structural ribs capping the open payload doors
          for (const endY of [-1.47, 1.03]) {
            part("silver", new THREE.BoxGeometry(0.68, 0.04, 0.08).rotateY(-side * 0.38), side * 0.77, endY, 0.39);
          }
        }
        // Canadarm / SRMS anchored solidly to the port forward payload-bay sill (`x = -0.44, y = 0.74, z = 0.29`)
        const pShoulder: [number, number, number] = [-0.44, 0.74, 0.31];
        const pElbow: [number, number, number] = [-0.46, 0.08, 0.62];
        const pWrist: [number, number, number] = [-0.14, -0.44, 0.78];
        const pTip: [number, number, number] = [-0.04, -0.58, 0.80];
        part("graphite", new THREE.CylinderGeometry(0.055, 0.068, 0.12, 12).rotateX(quarter), -0.44, 0.74, 0.26);
        limb("white", pShoulder, pElbow, 0.034, 0.032, 10);
        limb("white", pElbow, pWrist, 0.030, 0.028, 10);
        limb("silver", pWrist, pTip, 0.034, 0.042, 10);
        for (const [jx, jy, jz, r] of [
          [...pShoulder, 0.052],
          [...pElbow, 0.050],
          [...pWrist, 0.044],
        ]) {
          oval("graphite", jx, jy, jz, r, r, r);
        }
        // Twin OMS pods flank the three main engine bells.
        for (const side of sides) part("graphite", new THREE.CylinderGeometry(0.07, 0.11, 0.34, 12), side * 0.4, -1.92, 0.23);
        // Three NASA SSME bells sit on the aft thrust structure.
        for (const x of [-0.22, 0, 0.22]) part("graphite", new THREE.CylinderGeometry(0.04, 0.13, 0.32, 16), x, -2.2, -0.12);
      } else {
        // Buran carbon-carbon double-delta leading edges and closed ribbed doors.
        part("graphite", sheet([[-1.9, -1.9], [-1.84, -1.48], [-0.88, -0.1], [-0.45, 1.2], [-0.37, 1.2], [-0.81, -0.12], [-1.76, -1.51]], 0.025), 0, 0, -0.16);
        part("graphite", sheet([[1.9, -1.9], [1.84, -1.48], [0.88, -0.1], [0.45, 1.2], [0.37, 1.2], [0.81, -0.12], [1.76, -1.51]], 0.025), 0, 0, -0.16);
        part("white", new THREE.CylinderGeometry(0.49, 0.49, 2.54, 24, 1, false, -quarter, Math.PI).scale(1, 1, 0.64), 0, -0.22, 0.05);
        part("graphite", new THREE.BoxGeometry(0.015, 2.54, 0.016), 0, -0.22, 0.364);
        for (let row = 1; row < 12; row++) {
          const seam = new THREE.CylinderGeometry(0.492, 0.492, 0.009, 24, 1, true, -quarter, Math.PI);
          part("silver", seam.scale(1, 1, 0.64), 0, -1.49 + row * 2.54 / 12, 0.05);
        }
      }
      break;
    }
    case "apollo": {
      // Apollo CSM + docked LM: service drum, conical command module and SPS bell.
      drum("silver", -0.55, 0.72, 0.42);
      part("white", new THREE.CylinderGeometry(0.42, 0.18, 0.68, 24), 0, 0.18);
      part("graphite", new THREE.CylinderGeometry(0.22, 0.34, 0.38, 20), 0, 0.7);
      part("foil", new THREE.CylinderGeometry(0.16, 0.28, 0.28, 16), 0, -1.0);
      // Lunar Module sits transversely on the CSM docking axis.
      drum("foil", 1.02, 0.22, 0.3);
      part("white", new THREE.BoxGeometry(1.15, 0.12, 0.72), 0, 1.25);
      part("silver", new THREE.CylinderGeometry(0.12, 0.22, 0.48, 12), 0, 1.48);
      part("graphite", new THREE.CylinderGeometry(0.07, 0.16, 0.34, 12), 0, 1.78);
      for (const side of sides) part("foil", new THREE.BoxGeometry(0.08, 0.5, 0.55), side * 0.57, 1.25);
      break;
    }
    case "gateway": {
      drum("silver", 0, 1.35, 0.34);
      for (const side of sides) wing(0, 1.4, 0.5, side === 1 ? 0 : Math.PI);
      break;
    }
    case "lunar-city": {
      drum("silver", 0, 0.65, 0.48);
      for (const side of sides) oval("white", side * 0.42, 0.05, 0.18, 0.32, 0.4, 0.2);
      part("foil", new THREE.CylinderGeometry(0.05, 0.05, 0.9, 12), 0, 0.72);
      break;
    }
    case "space-city": {
      drum("white", 0, 1.2, 0.38);
      const ring = new THREE.TorusGeometry(0.58, 0.06, 10, 32);
      part("foil", ring.rotateX(quarter), 0, 0, 0);
      wing(0, 1.5, 0.44, 0); wing(0, 1.5, 0.44, Math.PI);
      break;
    }
    case "hubble":
      drum("silver", -0.95, 1.6, 0.57);
      drum("foil", -1.79, 0.1, 0.46);
      drum("silver", 0.8, 1.92, 0.44);
      for (const y of [-1.55, -0.24, 0.14, 1.62]) drum("white", y, 0.05, y < 0 ? 0.58 : 0.45);
      drum("graphite", 1.765, 0.02, 0.4);
      part("silver", new THREE.CylinderGeometry(0.45, 0.45, 0.05, 24).rotateX(1.91), 0, 2.18, 0.59);
      wing(-0.42, 1.85, 0.85, 0);
      wing(-0.42, 1.85, 0.85, Math.PI);
      break;
    case "molniya": {
      drum("foil", 0, 1.45, 0.28, 0.55);
      drum("silver", -0.74, 0.12, 0.56);
      drum("graphite", -0.92, 0.25, 0.12, 0.24);
      for (let i = 0; i < 6; i++) wing(0, 1.88, 0.42, i * Math.PI / 3);
      drum("silver", 0.93, 0.43, 0.06);
      const profile = Array.from({ length: 10 }, (_, i) => {
        const r = 0.002 + i * 0.07;
        return new THREE.Vector2(r, 0.55 * r * r);
      });
      part("white", new THREE.LatheGeometry(profile, 32), 0, 1.12);
      drum("silver", 1.34, 0.45, 0.017);
      drum("foil", 1.58, 0.08, 0.07);
      break;
    }
  }

  const root = new THREE.Group();
  root.name = tagId;
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const scale = 1 / Math.max(size.x, size.y, size.z);
  for (const [finish, parts] of batches) {
    const geometry = mergeGeometries(parts);
    if (!geometry) throw new Error(`Cannot merge ${modelKind} ${finish}`);
    geometry.translate(-center.x, -center.y, -center.z).scale(scale, scale, scale);
    const [color, metalness, roughness] = finishes[finish];
    const material = createMetalMaterial(color, metalness, roughness, metalNormalTex, envMap, {
      doubleSide: modelKind === "molniya" && finish === "white",
    });
    root.add(new THREE.Mesh(geometry, material));
  }
  tagObjectTree(root, tagId);
  return root;
}
