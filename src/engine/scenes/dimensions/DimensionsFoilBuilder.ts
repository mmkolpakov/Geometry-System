/**
 * Act 08 — Unified y=0 Dual-Vector Foil 2D Collapse Builder,
 * Canonical Act-01 Solar System Projection Spec, Van Gogh Swirl / Infall Veil Shaders,
 * and Collapse Sweep Helpers.
 */

import * as THREE from "three";
import { GLSL_HASH21_VNOISE } from "../../shaders/common";
import {
  createRadialPsfPointsMaterial,
  createRegisteredShaderMaterial,
} from "../../shaders/materialRegistry";
import { ASTRO } from "../../../domain/constants";
import { SOLAR_SYSTEM_PRESET } from "../../../data/starSystems";
import { SYSTEM_BODIES } from "../../../domain/systems";
import { PALETTE } from "../../palette";
import {
  DUAL_VECTOR_FOIL_FRAGMENT,
  DUAL_VECTOR_FOIL_VERTEX,
  UNFOLD_2D_FRAGMENT,
  UNFOLD_2D_VERTEX,
  createAtmosphereRimMaterial,
} from "../../shaders";
import { buildCurvatureStarship } from "../../spacecraftModels";
import { DEG2RAD, PLANET_VISUALS, solarScaleRadius } from "../solar/solarConfig";
import type { EngineContext } from "../../types";
import type { DimensionsScene } from "../DimensionsScene";

interface CanonicalFlattenPlanetSpec {
  id: string;
  r: number;
  size: number;
  color: string;
  texFile: string | null;
  useUranusTex?: boolean;
  hasClouds?: boolean;
  ringTilt?: number | undefined;
  ringOuterMult?: number | undefined;
  isPluto?: boolean;
  speed: number;
  incl: number;
  phase: number;
}

export interface FlattenPlanetEntry {
  id: string;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  fresco: THREE.Mesh | null;
  frescoMat: THREE.ShaderMaterial | null;
  frescoBaseRadius: number;
  clouds: THREE.Mesh | null;
  atmoShell: THREE.Mesh | null;
  atmoMat: THREE.ShaderMaterial | null;
  atmoRadiusMult: number;
  atmoBaseIntensity: number;
  museumHalo: THREE.Mesh | null;
  vault: THREE.Group | null;
  ring: THREE.Mesh | null;
  ringTilt: number;
  ringOuterMult: number;
  orbit: THREE.Line;
  radius: number;
  speed: number;
  spinRate: number;
  incl: number;
  phase: number;
}

/** Shared Act-01 Solar System SSOT projected for Act 08 3D->2D collapse with honest proportions & guaranteed zero-overlap clearances at 1.72x 2D spread. */
export const FLATTEN_SUN_RADIUS = PLANET_VISUALS.sun.radius * 0.36;
export const FLATTEN_SUN_SPREAD_MAX = 1.4;
export const FLATTEN_PLANET_SPREAD_MAX = 1.72;
const FLATTEN_ORBIT_SCALE = 0.285;
const FLATTEN_BODY_SCALE = 0.32;
export const FOIL_ORIGIN_X = 6.2;
const FOIL_WAVE_MAX_RADIUS = 12.6;

export function computeFoilWaveRadius(flattenProgress: number): number {
  return (0.06 + flattenProgress * 0.96) * FOIL_WAVE_MAX_RADIUS;
}

export function computePlanetCollapse(
  waveWorldR: number,
  distFromFoil: number,
  flattenProgress: number,
): number {
  return flattenProgress < 0.005
    ? 0
    : THREE.MathUtils.smoothstep(waveWorldR - distFromFoil, -0.35, 0.45);
}

function buildCanonicalFlattenSolarSpec(
  inclinationsDeg: Readonly<Record<string, number>>,
  canonicalPhases: Readonly<Record<string, number>>,
): CanonicalFlattenPlanetSpec[] {
  const planets = SYSTEM_BODIES.solar.filter((b) => b.kind === "planet");
  const out: CanonicalFlattenPlanetSpec[] = planets.map((body) => {
    const vis = PLANET_VISUALS[body.id];
    const r = solarScaleRadius(body.semimajorAu ?? 1, false) * FLATTEN_ORBIT_SCALE;
    const size = (vis?.radius ?? 0.12) * FLATTEN_BODY_SCALE;
    const isSaturn = body.id === "saturn";
    const isUranus = body.id === "uranus";
    const period = Math.max(0.2, body.periodYears ?? 1);
    return {
      id: body.id,
      r,
      size,
      color: body.color,
      texFile: vis?.texFile ?? null,
      useUranusTex: isUranus,
      hasClouds: body.id === "earth",
      ringTilt: isSaturn ? vis.obliquityRad : isUranus ? 1.38 : undefined,
      ringOuterMult: isSaturn ? 2.25 : isUranus ? 1.85 : undefined,
      speed: Math.min(1.65, Math.max(0.11, 0.85 / Math.sqrt(period))),
      incl: (inclinationsDeg[body.id] ?? 0) * DEG2RAD,
      phase: canonicalPhases[body.id] ?? 0,
    };
  });
  // Pluto & Museum of Earth (39.48 AU canonical semi-major axis & overviewRadius from solar-j2000 SSOT)
  const plutoPreset = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "pluto");
  const plutoOverviewR = plutoPreset?.visual.overviewRadius ?? 0.032;
  out.push({
    id: "pluto",
    r: solarScaleRadius(plutoPreset?.semimajorAu ?? 39.48, false) * FLATTEN_ORBIT_SCALE,
    size: plutoOverviewR * FLATTEN_BODY_SCALE,
    color: plutoPreset?.color ?? "#c9b5a0",
    texFile: plutoPreset?.visual.texFile ?? "pluto.webp",
    isPluto: true,
    speed: 0.09,
    incl: inclinationsDeg.pluto * DEG2RAD,
    phase: canonicalPhases.pluto,
  });
  return out;
}

export class DimensionsFoilBuilder {
  constructor(private readonly host: DimensionsScene) {}

  build(
    ctx: EngineContext,
    spinRates: Readonly<Record<string, number>>,
    inclinationsDeg: Readonly<Record<string, number>>,
    canonicalPhases: Readonly<Record<string, number>>,
  ): void {
    const { assets } = ctx;
    const host = this.host;

    // Unified y=0 Dual-Vector Foil 2D Collapse group
    host.flatSunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(FLATTEN_SUN_RADIUS, 36, 24),
      ctx.createStarMaterial(ASTRO.SOLAR_TEFF_K),
    );
    const flatSunLight = new THREE.PointLight("#fff2d6", 3.6, 24, 0.25);
    host.flatten2DGroup.add(host.flatSunMesh, flatSunLight);

    // Subtle Main Asteroid Belt matching Act 01 (2.2..3.2 AU mapped through shared solarScaleRadius)
    const beltCount = ctx.isSoftwareRenderer ? 180 : 420;
    const beltPos = new Float32Array(beltCount * 3);
    for (let i = 0; i < beltCount; i++) {
      const u = ((i * 2654435761) >>> 0) / 4294967296;
      const v = (((i + 7919) * 1597334677) >>> 0) / 4294967296;
      const aAu = 2.2 + u * 1.02;
      const rBelt = solarScaleRadius(aAu, false) * FLATTEN_ORBIT_SCALE;
      const ang = (i / beltCount) * Math.PI * 2 + v * 0.28;
      beltPos[i * 3] = Math.cos(ang) * rBelt;
      beltPos[i * 3 + 1] = (v - 0.5) * 0.06;
      beltPos[i * 3 + 2] = Math.sin(ang) * rBelt;
    }
    const beltGeo = new THREE.BufferGeometry();
    beltGeo.setAttribute("position", new THREE.BufferAttribute(beltPos, 3));
    host.beltPts = new THREE.Points(
      beltGeo,
      createRadialPsfPointsMaterial({
        color: "#8f8578",
        size: 0.022,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    );
    host.flatten2DGroup.add(host.beltPts);

    // Full canonical Solar System reused directly from Act 01 SSOT (zero duplicated planet tables, zero 2D overlaps)
    const spec = buildCanonicalFlattenSolarSpec(inclinationsDeg, canonicalPhases);
    for (let i = 0; i < spec.length; i++) {
      const s = spec[i];
      const map = s.texFile
        ? assets.loadImageTexture(`./textures/${s.texFile}`)
        : s.useUranusTex
          ? assets.uranusTex
          : assets.mercuryTex;
      const mat = new THREE.ShaderMaterial({
        vertexShader: UNFOLD_2D_VERTEX,
        fragmentShader: UNFOLD_2D_FRAGMENT,
        uniforms: {
          uMap: { value: map },
          uTime: ctx.uGlobalTime,
          uCollapse: { value: 0 },
          uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
        },
      });
      const mesh = new THREE.Mesh(assets.sphereMed, mat);
      mesh.scale.setScalar(s.size);
      const visCfg = PLANET_VISUALS[s.id];
      let atmoShell: THREE.Mesh | null = null;
      let atmoMat: THREE.ShaderMaterial | null = null;
      let atmoRadiusMult = 1;
      let atmoBaseIntensity = 0;
      if (visCfg?.atmo) {
        atmoRadiusMult = visCfg.atmo.radiusMult;
        atmoBaseIntensity = visCfg.atmo.intensity * 0.55;
        atmoMat = createAtmosphereRimMaterial(
          new THREE.Color(...visCfg.atmo.rgb),
          atmoBaseIntensity,
          new THREE.Vector3(0, 0, 0),
        );
        atmoShell = new THREE.Mesh(assets.sphereLow, atmoMat);
        atmoShell.scale.setScalar(visCfg.atmo.radiusMult);
        mesh.add(atmoShell);
      }
      let clouds: THREE.Mesh | null = null;
      if (s.hasClouds) {
        clouds = new THREE.Mesh(
          assets.sphereLow,
          new THREE.MeshStandardMaterial({
            map: assets.earthCloudsTex,
            transparent: true,
            depthWrite: false,
          }),
        );
        clouds.scale.setScalar(1.03);
        mesh.add(clouds);
      }
      let ring: THREE.Mesh | null = null;
      if (s.ringTilt !== undefined) {
        const rIn = s.useUranusTex ? 1.45 : 1.4;
        const rOut = s.ringOuterMult ?? (s.useUranusTex ? 1.85 : 2.25);
        const ringGeo = new THREE.RingGeometry(rIn, rOut, 48);
        const rPos = ringGeo.attributes.position as THREE.BufferAttribute;
        const rUv = ringGeo.attributes.uv as THREE.BufferAttribute;
        for (let k = 0; k < rPos.count; k++) {
          const r = Math.hypot(rPos.getX(k), rPos.getY(k));
          rUv.setXY(k, (r - rIn) / (rOut - rIn), 0.5);
        }
        rUv.needsUpdate = true;
        ring = new THREE.Mesh(
          ringGeo,
          new THREE.MeshStandardMaterial({
            map: s.useUranusTex ? null : assets.saturnRingTex,
            color: s.useUranusTex ? "#98d8e6" : "#ffffff",
            opacity: s.useUranusTex ? 0.36 : 1.0,
            side: THREE.DoubleSide,
            transparent: true,
            depthWrite: false,
            alphaTest: 0.04,
            roughness: 0.8,
          }),
        );
        ring.renderOrder = 4;
        ring.rotation.x = Math.PI / 2 - s.ringTilt;
        mesh.add(ring);
      }
      let museumHalo: THREE.Mesh | null = null;
      let vault: THREE.Group | null = null;
      if (s.isPluto) {
        // Mount canonical Museum of Earth / Tomb of Humanity memorial vault on Pluto
        museumHalo = new THREE.Mesh(
          new THREE.RingGeometry(1.45, 1.72, 32),
          new THREE.MeshBasicMaterial({
            color: PALETTE.amberBright,
            transparent: true,
            opacity: 0.55,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        );
        museumHalo.rotation.x = Math.PI / 2;
        mesh.add(museumHalo);
        void assets
          .loadNormalizedGLB("./models/pluto_vault_memorial.glb", 0.52)
          .then((loadedVault) => {
            if (!loadedVault || host.disposed) return;
            vault = loadedVault;
            const planetEntry = host.flattenPlanets.find((p) => p.mesh === mesh);
            if (planetEntry) planetEntry.vault = loadedVault;
            loadedVault.position.set(0, 0.96, 0);
            mesh.add(loadedVault);
          });
      }
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 112; k++) {
        const a = (k / 112) * Math.PI * 2;
        pts.push(
          new THREE.Vector3(
            Math.cos(a) * s.r,
            Math.sin(a) * s.r * Math.sin(s.incl),
            Math.sin(a) * s.r * Math.cos(s.incl),
          ),
        );
      }
      const orbit = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: s.color, transparent: true, opacity: 0.36 }),
      );
      let fresco: THREE.Mesh | null = null;
      let frescoMat: THREE.ShaderMaterial | null = null;
      let frescoBaseRadius = 0;
      if (s.id === "jupiter" || s.id === "saturn" || s.id === "earth" || s.id === "uranus" || s.id === "neptune") {
        frescoBaseRadius = s.id === "jupiter" ? 0.62 : s.id === "saturn" ? 0.56 : s.id === "earth" ? 0.24 : 0.34;
        frescoMat = createRegisteredShaderMaterial(
          "foil.planetFresco",
          {
            uMap: { value: map },
            uTime: ctx.uGlobalTime,
            uCollapse: { value: 0 },
            uHasRings: { value: s.id === "saturn" ? 1 : 0 },
          },
          {
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
          },
        );
        const frescoGeo = new THREE.PlaneGeometry(2, 2);
        frescoGeo.rotateX(-Math.PI / 2);
        fresco = new THREE.Mesh(frescoGeo, frescoMat);
        fresco.position.y = 0.012;
        fresco.renderOrder = 3;
        fresco.visible = false;
        host.flatten2DGroup.add(fresco);
      }
      host.flatten2DGroup.add(mesh, orbit);
      host.flattenPlanets.push({
        id: s.id,
        mesh,
        mat,
        fresco,
        frescoMat,
        frescoBaseRadius,
        clouds,
        atmoShell,
        atmoMat,
        atmoRadiusMult,
        atmoBaseIntensity,
        museumHalo,
        vault,
        ring,
        ringTilt: s.ringTilt ?? 0.32,
        ringOuterMult: s.ringOuterMult ?? 0,
        orbit,
        radius: s.r,
        speed: s.speed,
        spinRate: spinRates[s.id] ?? 1,
        incl: s.incl,
        phase: s.phase,
      });
    }

    host.flattenPlaneMat = new THREE.ShaderMaterial({
      vertexShader: DUAL_VECTOR_FOIL_VERTEX,
      fragmentShader: DUAL_VECTOR_FOIL_FRAGMENT,
      uniforms: {
        uProgress: { value: 0 },
        uTime: { value: 0 },
        uSunWorld: { value: new THREE.Vector2(0, 0) },
        uFoilOrigin: { value: new THREE.Vector2(FOIL_ORIGIN_X, 0) },
        uWaveRadius: { value: FOIL_WAVE_MAX_RADIUS },
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const foilCircleGeo = new THREE.CircleGeometry(13.2, 96);
    foilCircleGeo.rotateX(-Math.PI / 2);
    host.flattenPlane = new THREE.Mesh(foilCircleGeo, host.flattenPlaneMat);
    host.flattenPlane.position.set(FOIL_ORIGIN_X, 0.0, 0);
    host.flattenPlane.renderOrder = 2;
    host.flatten2DGroup.add(host.flattenPlane);

    // Vertical 3D -> 2D matter/plasma infall veil draining smoothly into the expanding Dual-Vector Foil horizon (seam-free domain-warped noise, zero diagonal sine checkerboard!)
    host.infallCurtainMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNorm = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;

        ${GLSL_HASH21_VNOISE}

        float veilFbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * vnoise(p);
            p = p * 2.07 + vec2(11.3, 7.1);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          float y = clamp(vUv.y, 0.0, 1.0);
          float ang = vUv.x * 6.2831853;
          // Periodic cylindrical embedding (cos/sin) so there is zero seam and zero diagonal checkerboard interference
          vec2 ringCoord = vec2(cos(ang), sin(ang)) * 2.6;
          float warp = veilFbm(ringCoord * 1.4 + vec2(0.0, y * 1.8 + uTime * 0.45));
          float wisps = veilFbm(ringCoord * 2.4 + vec2(warp * 1.6, y * 2.6 + uTime * 0.85));
          float fineMist = smoothstep(0.32, 0.82, wisps);

          // Grazing-angle Fresnel softens the cylinder silhouette instead of showing hard vertical walls
          vec3 V = normalize(cameraPosition - vWorldPos);
          float ndv = abs(dot(normalize(vWorldNorm), V));
          float softEdge = smoothstep(0.04, 0.52, ndv);

          // Bright white-gold dimensional collapse seam right at y = 0, softly dissolving upward into sapphire mist
          float baseSeam = exp(-y * 8.5);
          float midGlow = exp(-y * 3.1) * (0.35 + 0.65 * fineMist);
          float topFade = 1.0 - smoothstep(0.35, 0.96, y);

          vec3 col = mix(vec3(0.26, 0.68, 1.12), vec3(1.55, 1.24, 0.72), clamp(baseSeam * 0.88 + warp * 0.18, 0.0, 1.0));
          float alpha = clamp((baseSeam * 0.52 + midGlow * 0.28) * topFade * (0.45 + 0.55 * softEdge) * uOpacity, 0.0, 0.68);
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      uniforms: {
        uTime: ctx.uGlobalTime,
        uOpacity: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const curtainGeo = new THREE.CylinderGeometry(1.03, 1.0, 0.72, 96, 1, true);
    curtainGeo.translate(0, 0.36, 0);
    host.infallCurtain = new THREE.Mesh(curtainGeo, host.infallCurtainMat);
    host.infallCurtain.position.set(FOIL_ORIGIN_X, 0.0, 0);
    host.infallCurtain.renderOrder = 3;
    host.flatten2DGroup.add(host.infallCurtain);

    // Iridescent zero-thickness crystalline Dual-Vector Foil slip + swirling infall vortex halo
    host.foilCard = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.28),
      new THREE.ShaderMaterial({
        vertexShader: DUAL_VECTOR_FOIL_VERTEX,
        fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime;
        void main() {
          vec2 p = vUv - 0.5;
          vec2 d = (abs(p) - 0.28) * vec2(1.62, 1.0);
          float edge = max(d.x, d.y);
          float aa = max(fwidth(edge), 0.003);
          float face = 1.0 - smoothstep(-aa, aa, edge);
          float rim = 1.0 - smoothstep(0.0, 2.2 * aa, abs(edge));
          float aura = exp(-max(0.0, edge) * 14.0) * (1.0 - face);
          // Thin-film prismatic crystal iridescence + delicate zero-thickness lattice refraction
          float phase = 11.0 * p.x + 7.5 * p.y - uTime * 2.1 + 1.8 * sin(length(p) * 22.0 - uTime * 2.6);
          vec3 prism = 0.55 + 0.45 * cos(phase + vec3(0.0, 2.094, 4.188));
          float lattice = 0.5 + 0.5 * sin(p.x * 58.0 + uTime * 1.2) * cos(p.y * 58.0 - uTime * 0.9);
          vec3 crystalFace = mix(vec3(0.84, 0.94, 1.04), prism * vec3(1.18, 1.06, 1.25), 0.54)
            + vec3(0.42, 0.88, 1.32) * lattice * 0.22;
          vec3 edgeFlare = mix(vec3(0.55, 0.95, 1.45), vec3(1.45, 0.92, 0.52), prism.r);
          vec3 color = crystalFace * face + edgeFlare * (rim * 1.45 + aura * 0.85);
          float alpha = clamp(0.84 * face + 0.92 * rim + 0.56 * aura, 0.0, 0.96);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(color, alpha);
        }`,
        uniforms: { uTime: ctx.uGlobalTime },
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
      }),
    );
    const foilVortexHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.34, 48),
      new THREE.MeshBasicMaterial({
        color: "#7ad6ff",
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    host.foilCard.add(foilVortexHalo);
    host.foilCard.rotation.set(-0.52, 0.24, -0.24);
    host.foilCard.renderOrder = 4;
    host.flatten2DGroup.add(host.foilCard);

    // Singer's incoming ballistic trajectory arc arriving from outer deep space toward the Dual-Vector Foil
    const singerCurvePts: THREE.Vector3[] = [];
    const singerCtrl = new THREE.Vector3(8.7, 1.55, -1.35);
    const singerEnd = new THREE.Vector3(FOIL_ORIGIN_X, 0.18, 0);
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const omt = 1 - t;
      singerCurvePts.push(
        new THREE.Vector3(
          omt * omt * host.singerOriginLocal.x +
            2 * omt * t * singerCtrl.x +
            t * t * singerEnd.x,
          omt * omt * host.singerOriginLocal.y +
            2 * omt * t * singerCtrl.y +
            t * t * singerEnd.y,
          omt * omt * host.singerOriginLocal.z +
            2 * omt * t * singerCtrl.z +
            t * t * singerEnd.z,
        ),
      );
    }
    const singerGeo = new THREE.BufferGeometry().setFromPoints(singerCurvePts);
    host.singerTrailMat = new THREE.LineBasicMaterial({
      color: "#9b87ff",
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    host.singerTrailLine = new THREE.Line(singerGeo, host.singerTrailMat);
    host.flatten2DGroup.add(host.singerTrailLine);
    // Frame the outgoing ship as well as the Sun; wave distances stay in system units.

    // Hard-sci-fi Halo curvature-drive ship escaping at v = c
    const {
      ship: haloCraft,
      coilMaterials,
      plumeMaterial,
    } = buildCurvatureStarship(assets);
    haloCraft.scale.setScalar(0.54);
    host.haloCoils = coilMaterials;
    host.haloPlumeMat = plumeMaterial;
    host.haloEscapeShip.add(haloCraft);
    // Relativistic Death-Line reduced-c curvature wake trailing aft (-X) behind Halo as it escapes the 2D Foil
    const escapeWakeGeo = new THREE.CylinderGeometry(0.155, 0.018, 1.12, 20, 1, true);
    escapeWakeGeo.rotateZ(Math.PI / 2);
    const haloWakeMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float axial = vUv.y;
          float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
          float rim = pow(1.0 - ndv, 2.2);
          float ripple = 0.65 + 0.35 * sin(axial * 28.0 - uTime * 9.0);
          // Dark reduced-c curvature core framed by razor-thin cyan-violet Cherenkov boundary
          vec3 coreDark = vec3(0.015, 0.025, 0.06);
          vec3 cherenkov = mix(vec3(0.32, 0.84, 1.35), vec3(0.68, 0.42, 1.25), axial) * ripple;
          vec3 col = mix(coreDark, cherenkov, clamp(rim * 1.45, 0.0, 1.0));
          float fade = smoothstep(0.0, 0.14, axial) * (1.0 - smoothstep(0.55, 1.0, axial));
          float alpha = clamp((0.26 * (1.0 - rim) + 0.58 * rim) * fade, 0.0, 0.72);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      uniforms: { uTime: ctx.uGlobalTime },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const escapeWake = new THREE.Mesh(escapeWakeGeo, haloWakeMat);
    escapeWake.position.set(-0.84, 0, 0);
    host.haloEscapeShip.add(escapeWake);
    const haloFill = new THREE.PointLight("#c7e4ff", 2.4, 9.5, 1.5);
    haloFill.position.set(0.8, 0.9, 1.2);
    host.haloEscapeShip.add(haloFill);
    host.haloEscapeShip.position.set(2.1, 0.45, 1.35);
    host.haloEscapeShip.rotation.y = -0.45;
    host.flatten2DGroup.add(host.haloEscapeShip);
  }
}
