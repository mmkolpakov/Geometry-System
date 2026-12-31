import * as THREE from "three";
import { ASTRO } from "../../../domain/constants";
import { MAJOR_MOONS, PLANET_VISUALS, type MoonVisualSpec } from "./solarConfig";
import { MOON_SURFACE_FRAGMENT, MOON_SURFACE_VERTEX } from "../../shaders/planetSurface";
import { earthMoonPositionAu, galileanMoonsAu, majorMoonUnitDirectionEcl } from "../../../domain/systems";
import { createAtmosphereRimMaterial } from "../../shaders/factories";

export interface SolarBuilderInternals { [key: string]: any }
const MOON_ORBIT_SEGS = 128;

export function buildMoons(builder: SolarBuilderInternals): void {
    const { assets } = builder.ctx;
    const potatoGeo = new THREE.IcosahedronGeometry(1, 2);
    const pAttr = potatoGeo.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < pAttr.count; k++) {
      const x = pAttr.getX(k);
      const y = pAttr.getY(k);
      const z = pAttr.getZ(k);
      const ridge =
        1 +
        0.18 * Math.sin(x * 3.1 + y * 2.4) +
        0.12 * Math.cos(z * 4.2 - x * 1.8);
      pAttr.setXYZ(k, x * 1.32 * ridge, y * 0.84 * ridge, z * 0.96 * ridge);
    }
    potatoGeo.computeVertexNormals();

    for (const ms of MAJOR_MOONS) {
      const parentRoot =
        ms.parentId === "pluto"
          ? builder.plutoRoot
          : builder.planetRoots.get(ms.parentId);
      if (!parentRoot) continue;
      const mTex = assets.loadImageTexture(`./textures/${ms.texFile}`);
      const mNorm = ms.normalFile
        ? assets.loadImageTexture(`./textures/${ms.normalFile}`, false)
        : null;
      const isPotato = ms.id === "phobos" || ms.id === "deimos";
      const shineColor =
        ms.parentId === "earth"
          ? new THREE.Color(0.28, 0.50, 0.88)
          : ms.parentId === "jupiter"
            ? new THREE.Color(0.72, 0.56, 0.38)
            : ms.parentId === "saturn"
              ? new THREE.Color(0.78, 0.66, 0.44)
              : ms.parentId === "uranus"
                ? new THREE.Color(0.42, 0.72, 0.78)
                : ms.parentId === "neptune"
                  ? new THREE.Color(0.28, 0.48, 0.86)
                  : new THREE.Color(0.50, 0.46, 0.44);
      const shineStrength =
        ms.parentId === "earth" ? 0.32 : ms.parentId === "jupiter" || ms.parentId === "saturn" ? 0.24 : 0.14;
      const moonMat = new THREE.ShaderMaterial({
        vertexShader: MOON_SURFACE_VERTEX,
        fragmentShader: MOON_SURFACE_FRAGMENT,
        uniforms: {
          uMap: { value: mTex },
          uNormalMap: { value: mNorm ?? assets.earthCloudsTex },
          uHasNormal: { value: mNorm ? 1.0 : 0.0 },
          uTint: { value: new THREE.Color(ms.id === "triton" ? "#e6cfc8" : "#ffffff") },
          uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
          uSunRadius: { value: PLANET_VISUALS.sun.radius },
          uOccluderPos: { value: new THREE.Vector3(999, 0, 0) },
          uOccluderRadius: { value: 0 },
          uPlanetshineColor: { value: shineColor },
          uPlanetshineStrength: { value: shineStrength },
          uIsEarthMoon: { value: ms.id === "moon" ? 1.0 : 0.0 },
        },
      });
      builder.moonMats.set(ms.id, moonMat);
      const moonMesh = new THREE.Mesh(
        isPotato ? potatoGeo : ms.id === "moon" ? assets.sphereHigh : assets.sphereMed,
        moonMat,
      );
      moonMesh.scale.setScalar(ms.radius);
      moonMesh.userData = { bodyId: ms.id, baseRadius: ms.radius };
      if (ms.hazeColor) {
        const haze = new THREE.Mesh(
          assets.sphereMed,
          createAtmosphereRimMaterial(new THREE.Color(...ms.hazeColor), 0.92),
        );
        (haze.material as THREE.ShaderMaterial).side = THREE.FrontSide;
        haze.scale.setScalar(1.14);
        moonMesh.add(haze);
      }
      parentRoot.add(moonMesh);
      builder.moonMeshes.set(ms.id, { mesh: moonMesh, spec: ms });
      builder.targets.set(ms.id, {
        object: moonMesh,
        flyDist: (physical: boolean) => (physical ? Math.max(ms.physicalRadius * 3.8, 1e-8) : 0.34),
        bias: "default",
      });

      builder.moonOrbitSlots.set(ms.id, builder.moonOrbitParents.length);
      builder.moonOrbitParents.push(parentRoot);
    }
    builder.buildMoonOrbitBatch();
  }

  /** Allocates the single batched moon-orbit LineSegments and seeds every loop at overview scale. */
export function buildMoonOrbitBatch(builder: SolarBuilderInternals): void {
    const slotCount = builder.moonOrbitParents.length;
    if (slotCount === 0) return;
    builder.moonOrbitLocal = new Float32Array(slotCount * (MOON_ORBIT_SEGS + 1) * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(slotCount * MOON_ORBIT_SEGS * 2 * 3), 3),
    );
    const batch = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({
        color: "#8fa8c8",
        transparent: true,
        opacity: 0.18,
      }),
    );
    batch.frustumCulled = false;
    batch.visible = builder.secondaryOrbitsVisible;
    builder.group.add(batch);
    builder.moonOrbitBatch = batch;
    for (const ms of MAJOR_MOONS) {
      if (!builder.moonOrbitSlots.has(ms.id)) continue;
      builder.writeMoonOrbitLoop(ms, ms.orbitRadius);
    }
    builder.syncMoonOrbitBatch();
  }

  /** Writes one moon's closed orbit loop (parent-local) into its slot of `moonOrbitLocal`. */
export function writeMoonOrbitLoop(builder: SolarBuilderInternals, 
    ms: MoonVisualSpec,
    radius: number,
    epochYr: number = ASTRO.SOLAR_DEFAULT_YEARS,
  ): void {
    const slot = builder.moonOrbitSlots.get(ms.id);
    if (slot === undefined) return;
    const segs = MOON_ORBIT_SEGS;
    const out = builder.moonOrbitLocal;
    const base = slot * (segs + 1) * 3;
    const put = (i: number, x: number, y: number, z: number) => {
      const o = base + i * 3;
      out[o] = x;
      out[o + 1] = y;
      out[o + 2] = z;
    };

    if (ms.id === "moon") {
      // Sample exact ELP2000/VSOP87 lunar ephemeris over one sidereal month so Moon never drifts off its drawn orbit
      const periodYr = 27.32166 / ASTRO.JULIAN_YEAR_DAYS;
      for (let i = 0; i <= segs; i++) {
        const v = earthMoonPositionAu(epochYr + (i / segs) * periodYr);
        const len = Math.hypot(v.x, v.y, v.z) || 1;
        put(i, (v.x / len) * radius, (v.z / len) * radius, (-v.y / len) * radius);
      }
    } else if (ms.id === "io" || ms.id === "europa" || ms.id === "ganymede" || ms.id === "callisto") {
      const periodDays =
        ms.id === "io" ? 1.76914 : ms.id === "europa" ? 3.55118 : ms.id === "ganymede" ? 7.15455 : 16.68902;
      const periodYr = periodDays / ASTRO.JULIAN_YEAR_DAYS;
      for (let i = 0; i <= segs; i++) {
        const gm = galileanMoonsAu(epochYr + (i / segs) * periodYr);
        const v = gm[ms.id];
        const len = Math.hypot(v.x, v.y, v.z) || 1;
        put(i, (v.x / len) * radius, (v.z / len) * radius, (-v.y / len) * radius);
      }
    } else if (ms.keplerSpec) {
      const periodYr = Math.abs(ms.keplerSpec.periodDays) / ASTRO.JULIAN_YEAR_DAYS;
      for (let i = 0; i <= segs; i++) {
        const dir = majorMoonUnitDirectionEcl(ms.keplerSpec, epochYr + (i / segs) * periodYr);
        put(i, dir.x * radius, dir.z * radius, -dir.y * radius);
      }
    }

    // Guarantee exact closed-loop vertex closure so nodal precession never leaves a visible orbit seam/stub
    put(segs, out[base], out[base + 1], out[base + 2]);
  }

  /** Re-offsets every moon loop by its (moving) parent root and uploads the batched segment buffer. */
export function syncMoonOrbitBatch(builder: SolarBuilderInternals): void {
    const batch = builder.moonOrbitBatch;
    if (!batch) return;
    const posAttr = batch.geometry.getAttribute("position") as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const local = builder.moonOrbitLocal;
    const segs = MOON_ORBIT_SEGS;
    let w = 0;
    for (let slot = 0; slot < builder.moonOrbitParents.length; slot++) {
      const parent = builder.moonOrbitParents[slot];
      const px = parent ? parent.position.x : 0;
      const py = parent ? parent.position.y : 0;
      const pz = parent ? parent.position.z : 0;
      const s = parent ? parent.scale.x : 1;
      const base = slot * (segs + 1) * 3;
      for (let i = 0; i < segs; i++) {
        const a = base + i * 3;
        const b = a + 3;
        arr[w++] = local[a] * s + px;
        arr[w++] = local[a + 1] * s + py;
        arr[w++] = local[a + 2] * s + pz;
        arr[w++] = local[b] * s + px;
        arr[w++] = local[b + 1] * s + py;
        arr[w++] = local[b + 2] * s + pz;
      }
    }
    posAttr.needsUpdate = true;
  }

  /**
   * Builds ONE additive mesh for every comet ion + dust tail (8 draws -> 1).
   * The per-tail colour / streak frequency / opacity uniforms become vertex attributes and the
   * tail transforms are re-baked into the position + normal buffers each ephemeris update, so
   * the `COMET_TAIL_*` shading is unchanged (additive blending is order-independent).
   * Returns false (and keeps the per-comet meshes) if the upstream shader shape ever changes.
   */
