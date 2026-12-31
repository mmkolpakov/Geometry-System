/**
 * Act 02 — Three Suns Barycentric 3D N-Body Chaos & Potential Well.
 */

import * as THREE from "three";
import { UI_STRINGS } from "../../content/uiStrings";
import { kelvinToLinearRgb } from "../../domain/blackbody";
import {
  TRISOLARIS_SPIN_RAD_PER_UNIT,
  cloneBodies,
  presetSofteningSq,
  stepBodies3D,
  type Body3D,
  type IntegratorId,
  type TriplePresetId,
} from "../../domain/nbody3d";
import { syncThreeSunsConsequence } from "../../state/consequences/threeSuns";
import { getLiveSimFrame } from "../../state/liveSimBridge";
import {
  useObservatoryStore,
  type ObservatoryState,
} from "../../state/observatoryStore";
import { PALETTE } from "../palette";
import { createBatchedProminenceLoops } from "../prominenceBatch";
import {
  POTENTIAL_WELL_FRAGMENT,
  POTENTIAL_WELL_VERTEX,
  TRISOLARIS_ATMO_FRAGMENT,
  createAtmosphereRimMaterial,
} from "../shaders";
import { GLSL_SAFE_MATH } from "../shaders/common";

const GHOST_ECHO_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  ${GLSL_SAFE_MATH}

  void main() {
    vec3 N = safeNormalize(vWorldNormal, vec3(0.0, 1.0, 0.0));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));
    float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
    float rim = safePow(1.0 - ndv, 2.2);
    float alpha = (0.12 + 0.88 * rim) * uOpacity;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(uColor * (0.85 + 0.65 * rim), alpha);
  }
`;
import {
  getActCameraPreset,
  getActEnvironmentBase,
} from "../../data/sceneProfiles";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  SceneDiagnostics,
  ScreenLabel,
} from "../types";

const TRAIL_CAPACITY = 260;
const TRAIL_FADE_FULL = Float32Array.from(
  { length: TRAIL_CAPACITY },
  (_, i) => {
    const t = (i + 1) / TRAIL_CAPACITY;
    const cubic = t * t * (3 - 2 * t);
    return 0.055 + 1.16 * cubic;
  },
);

function cubicTrailFade(index: number, count: number): number {
  const t = (index + 1) / Math.max(1, count);
  const cubic = t * t * (3 - 2 * t);
  return 0.055 + 1.16 * cubic;
}

function evaluatePotentialY(
  x: number,
  z: number,
  bodies: readonly { mass: number; pos: [number, number, number] }[],
  comX: number,
  comY: number,
  comZ: number,
): number {
  const yRef = -0.35;
  let phi = 0;
  for (let i = 0; i < 3; i++) {
    const b = bodies[i];
    if (!b || b.mass <= 0) continue;
    const dx = x - (b.pos[0] - comX);
    const dz = z - (b.pos[2] - comZ);
    const dy = b.pos[1] - comY - yRef;
    const d = Math.sqrt(dx * dx + dz * dz + dy * dy * 0.35 + 0.24);
    phi -= b.mass / d;
  }
  const scaled = Math.min(12, Math.max(0, -phi * 0.34));
  return -2.35 * (2 / (1 + Math.exp(-2 * scaled)) - 1);
}

export const TRIPLE_STAR_VISUAL_MULT = 1.42;
export const TRISOLARIS_VISUAL_MULT = 1.55;

export function tripleBodyScale(kind: string, visualRadius: number): number {
  return visualRadius * (kind === "star" ? TRIPLE_STAR_VISUAL_MULT : TRISOLARIS_VISUAL_MULT);
}

export class TripleSunsScene implements ISceneController {
  readonly actId = "three-suns" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = getActCameraPreset("three-suns");

  private tripleMeshes: THREE.Mesh[] = [];
  private tripleCoronas: (THREE.Sprite | null)[] = [];
  private tripleCoronaShells: (THREE.Mesh | null)[] = [];
  private tripleProminences: (THREE.Object3D | null)[] = [];
  private tripleLights: (THREE.PointLight | null)[] = [];
  private planetAtmoMat: THREE.ShaderMaterial | null = null;
  private tripleGhostMeshes: THREE.Mesh[] = [];
  private tripleTrails: {
    line: THREE.Line;
    ring: Float32Array;
    cols: Float32Array;
    count: number;
  }[] = [];
  private tripleGhostTrails: {
    line: THREE.Line;
    ring: Float32Array;
    count: number;
  }[] = [];
  private potentialMesh: THREE.Mesh;
  private potentialDropStems: THREE.LineSegments;
  private potentialFootprints: THREE.Mesh[] = [];
  private velocityArrows: THREE.ArrowHelper[] = [];
  private lastTriplePreset = "";
  private lastTriplePerturbation = 0;
  private lastTripleSimTime = -1;
  private tmpDir = new THREE.Vector3();

  constructor(ctx: EngineContext) {
    const bodies = useObservatoryStore.getState().sim.bodies;
    const unitSphere = new THREE.SphereGeometry(1, 36, 22);
    const ghostSphere = new THREE.SphereGeometry(1, 28, 20);
    const trisolarisTex = ctx.assets.terrainPBR.map;

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const isStar = b.kind === "star";
      const [lr, lg, lb] = isStar ? kelvinToLinearRgb(b.tempK) : [0.18, 0.44, 0.62];

      const mat = isStar
        ? ctx.createStarMaterial(b.tempK)
        : new THREE.MeshStandardMaterial({
            color: "#b89166",
            map: trisolarisTex,
            bumpMap: ctx.assets.rockyBumpTex,
            bumpScale: 0.02,
            roughness: 0.86,
            metalness: 0.04,
          });
      const mesh = new THREE.Mesh(unitSphere, mat);
      const starScale = tripleBodyScale(b.kind, b.visualRadius);
      mesh.scale.setScalar(starScale);

      let corona: THREE.Sprite | null = null;
      let coronaShell: THREE.Mesh | null = null;
      let prominences: THREE.Object3D | null = null;
      let ptLight: THREE.PointLight | null = null;
      if (isStar) {
        corona = ctx.createCoronaSprite(b.tempK, 4.4, 0.62);
        coronaShell = ctx.createCoronaShell(b.tempK, 1.92);
        prominences = createBatchedProminenceLoops(b.tempK, ctx.uGlobalTime, 5);
        mesh.add(corona, coronaShell, prominences);
        ptLight = new THREE.PointLight(new THREE.Color(lr, lg, lb), 3.4, 46, 0.42);
        mesh.add(ptLight);
        if (mat instanceof THREE.ShaderMaterial) {
          mat.uniforms.uTime = { value: i * 1.9 };
          if (mat.uniforms.uLimbLinear) mat.uniforms.uLimbLinear.value = 1;
          if (mat.uniforms.uGranSharp) mat.uniforms.uGranSharp.value = 1;
        }
      } else {
        this.planetAtmoMat = createAtmosphereRimMaterial({
          fragmentShader: TRISOLARIS_ATMO_FRAGMENT,
          uniforms: {
            uSunPos: {
              value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
            },
            uSunColors: {
              value: [new THREE.Color(1, 0.9, 0.7), new THREE.Color(1, 0.7, 0.5), new THREE.Color(0.8, 0.9, 1)],
            },
            uSunPower: { value: [1.0, 1.0, 1.0] },
            uIntensity: { value: 1.85 },
          },
        });
        mesh.add(new THREE.Mesh(new THREE.SphereGeometry(1.18, 24, 16), this.planetAtmoMat));
      }
      this.group.add(mesh);
      this.tripleMeshes.push(mesh);
      this.tripleCoronas.push(corona);
      this.tripleCoronaShells.push(coronaShell);
      this.tripleProminences.push(prominences);
      this.tripleLights.push(ptLight);

      const ghost = new THREE.Mesh(
        ghostSphere,
        createAtmosphereRimMaterial({
          fragmentShader: GHOST_ECHO_FRAGMENT,
          uniforms: {
            uColor: { value: new THREE.Color(PALETTE.cyan) },
            uOpacity: { value: 0 },
          },
        }),
      );
      ghost.scale.setScalar(tripleBodyScale(b.kind, b.visualRadius) * 1.06);
      ghost.visible = false;
      this.group.add(ghost);
      this.tripleGhostMeshes.push(ghost);

      const ring = new Float32Array(TRAIL_CAPACITY * 3);
      const cols = new Float32Array(TRAIL_CAPACITY * 3);
      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(ring, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      const colAttr = new THREE.BufferAttribute(cols, 3);
      colAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute("position", posAttr);
      geo.setAttribute("color", colAttr);
      geo.setDrawRange(0, 0);
      // White base material color so per-vertex trail fade colors are never squared!
      const line = new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({
          color: 0xffffff,
          vertexColors: true,
          transparent: true,
          opacity: isStar ? 0.86 : 0.92,
        }),
      );
      this.group.add(line);
      this.tripleTrails.push({ line, ring, cols, count: 0 });

      const gRing = new Float32Array(TRAIL_CAPACITY * 3);
      const gGeo = new THREE.BufferGeometry();
      gGeo.setAttribute("position", new THREE.BufferAttribute(gRing, 3));
      gGeo.setDrawRange(0, 0);
      const gLine = new THREE.Line(
        gGeo,
        new THREE.LineBasicMaterial({
          color: PALETTE.cyan,
          transparent: true,
          opacity: 0.36,
        }),
      );
      gLine.visible = false;
      this.group.add(gLine);
      this.tripleGhostTrails.push({ line: gLine, ring: gRing, count: 0 });

      const arrow = new THREE.ArrowHelper(
        new THREE.Vector3(1, 0, 0),
        new THREE.Vector3(),
        0.8,
        isStar ? 0xe3b469 : 0x6ec4db,
        0.16,
        0.09,
      );
      arrow.visible = false;
      this.group.add(arrow);
      this.velocityArrows.push(arrow);

      const fp = new THREE.Mesh(
        new THREE.RingGeometry(isStar ? 0.14 : 0.08, isStar ? 0.22 : 0.13, 32),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(lr, lg, lb),
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
        }),
      );
      fp.rotation.x = -Math.PI / 2;
      this.group.add(fp);
      this.potentialFootprints.push(fp);
    }

    const eqPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 128; i++) {
      const a = (i / 128) * Math.PI * 2;
      eqPts.push(new THREE.Vector3(Math.cos(a) * 6.5, 0, Math.sin(a) * 6.5));
    }
    this.group.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(eqPts),
        new THREE.LineBasicMaterial({
          color: PALETTE.cyan,
          transparent: true,
          opacity: 0.06,
        }),
      ),
    );

    const potGeo = new THREE.PlaneGeometry(40, 40, 96, 96);
    potGeo.rotateX(-Math.PI / 2);
    const sharedWellStars = [
      new THREE.Vector4(-1.75, 0.28, -0.35, 1.08),
      new THREE.Vector4(1.65, -0.24, 0.42, 0.94),
      new THREE.Vector4(0.15, -0.1, 2.25, 0.98),
    ];
    this.potentialMesh = new THREE.Mesh(
      potGeo,
      new THREE.ShaderMaterial({
        vertexShader: POTENTIAL_WELL_VERTEX,
        fragmentShader: POTENTIAL_WELL_FRAGMENT,
        uniforms: {
          uMaxRadius: { value: 19.5 },
          uWellStars: { value: sharedWellStars },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.potentialMesh.position.y = -1.25;
    this.potentialMesh.frustumCulled = false;
    this.potentialMesh.visible = useObservatoryStore.getState().showPotentialGrid;
    const potWireGeo = new THREE.PlaneGeometry(40, 40, 36, 36);
    potWireGeo.rotateX(-Math.PI / 2);
    const potWireMesh = new THREE.Mesh(
      potWireGeo,
      new THREE.ShaderMaterial({
        vertexShader: POTENTIAL_WELL_VERTEX,
        fragmentShader: POTENTIAL_WELL_FRAGMENT,
        uniforms: {
          uMaxRadius: { value: 19.5 },
          uWellStars: { value: sharedWellStars },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        wireframe: true,
      }),
    );
    potWireMesh.position.y = 0.012;
    potWireMesh.frustumCulled = false;
    this.potentialMesh.add(potWireMesh);
    this.group.add(this.potentialMesh);

    const stemPos = new Float32Array(bodies.length * 2 * 3);
    const stemCol = new Float32Array(bodies.length * 2 * 3);
    const stemGeo = new THREE.BufferGeometry();
    stemGeo.setAttribute("position", new THREE.BufferAttribute(stemPos, 3));
    stemGeo.setAttribute("color", new THREE.BufferAttribute(stemCol, 3));
    this.potentialDropStems = new THREE.LineSegments(
      stemGeo,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.48,
      }),
    );
    this.potentialDropStems.frustumCulled = false;
    this.potentialDropStems.visible = useObservatoryStore.getState().showPotentialGrid;
    this.group.add(this.potentialDropStems);
  }

  getEnvironment(): ActEnvironmentConfig {
    return getActEnvironmentBase("three-suns");
  }

  private readonly starBounds = new THREE.Box3();
  private readonly bodyBounds = new THREE.Box3();

  getHeroAnchor(state: ObservatoryState, out: THREE.Vector3): boolean {
    const bodies = getLiveSimFrame(state.sim).bodies;
    this.starBounds.makeEmpty();
    for (const [i, mesh] of this.tripleMeshes.entries()) {
      if (!mesh.visible || bodies[i]?.kind !== "star") continue;
      mesh.updateWorldMatrix(true, false);
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      this.starBounds.union(this.bodyBounds.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld));
    }
    if (this.starBounds.isEmpty()) return false;
    this.starBounds.getCenter(out);
    return true;
  }

  getClarityObservable(): number { return this.tripleMeshes.reduce((sum, mesh) => sum + mesh.position.x + mesh.position.y * 2 + mesh.position.z * 3, 0); }

  onEnter(_ctx: EngineContext, state: ObservatoryState): void {
    const sim = getLiveSimFrame(state.sim);
    this.resetTrails();
    this.seedTrails(
      sim.bodies,
      state.triplePreset,
      state.integrator,
      state.customTripleSystem?.softeningSq ?? presetSofteningSq(state.triplePreset),
    );
    this.lastTriplePreset = state.triplePreset;
    this.lastTriplePerturbation = state.perturbationVx;
    this.lastTripleSimTime = sim.time;
  }

  private seedTrails(
    bodies: readonly Body3D[],
    preset: TriplePresetId,
    integrator: IntegratorId,
    softeningSq = presetSofteningSq(preset),
  ): void {
    const n = Math.min(bodies.length, this.tripleTrails.length);
    if (n === 0) return;
    const steps = 84;
    const backDt = -0.026;
    const work = cloneBodies(bodies);
    const history: Float32Array[] = Array.from({ length: n }, () => new Float32Array((steps + 1) * 3));
    const colors: [number, number, number][] = [];
    for (let i = 0; i < n; i++) {
      colors.push(bodies[i].kind === "star" ? kelvinToLinearRgb(bodies[i].tempK) : [0.3, 0.72, 0.9]);
    }
    const writeSample = (slot: number) => {
      let mSum = 0;
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (const b of work) {
        if (b.mass <= 0) continue;
        mSum += b.mass;
        cx += b.mass * b.pos[0];
        cy += b.mass * b.pos[1];
        cz += b.mass * b.pos[2];
      }
      if (mSum > 0) {
        cx /= mSum;
        cy /= mSum;
        cz /= mSum;
      }
      const off = slot * 3;
      for (let i = 0; i < n; i++) {
        history[i][off] = work[i].pos[0] - cx;
        history[i][off + 1] = work[i].pos[1] - cy;
        history[i][off + 2] = work[i].pos[2] - cz;
      }
    };
    writeSample(steps);
    for (let s = steps - 1; s >= 0; s--) {
      stepBodies3D(work, backDt, integrator, 2, softeningSq);
      writeSample(s);
    }
    for (let s = 0; s <= steps; s++) {
      const off = s * 3;
      for (let i = 0; i < n; i++) {
        const [r, g, b] = colors[i];
        this.appendTrailPoint(
          this.tripleTrails[i],
          history[i][off],
          history[i][off + 1],
          history[i][off + 2],
          r,
          g,
          b,
        );
      }
    }
  }

  private resetTrails(): void {
    for (const t of this.tripleTrails) {
      t.count = 0;
      t.line.geometry.setDrawRange(0, 0);
    }
    for (const t of this.tripleGhostTrails) {
      t.count = 0;
      t.line.geometry.setDrawRange(0, 0);
    }
  }

  private appendTrailPoint(
    trail: {
      line: THREE.Line;
      ring: Float32Array;
      cols?: Float32Array;
      count: number;
    },
    x: number,
    y: number,
    z: number,
    r = 1,
    g = 1,
    b = 1,
  ): void {
    if (trail.count < TRAIL_CAPACITY) {
      const idx = trail.count * 3;
      trail.ring[idx] = x;
      trail.ring[idx + 1] = y;
      trail.ring[idx + 2] = z;
      trail.count++;
    } else {
      trail.ring.copyWithin(0, 3);
      const idx = (TRAIL_CAPACITY - 1) * 3;
      trail.ring[idx] = x;
      trail.ring[idx + 1] = y;
      trail.ring[idx + 2] = z;
    }
    if (trail.cols) {
      const n = trail.count;
      const isFull = n === TRAIL_CAPACITY;
      for (let i = 0; i < n; i++) {
        const fade = isFull
          ? TRAIL_FADE_FULL[i]
          : cubicTrailFade(i, n);
        const ci = i * 3;
        trail.cols[ci] = r * fade;
        trail.cols[ci + 1] = g * fade;
        trail.cols[ci + 2] = b * fade;
      }
      (trail.line.geometry.getAttribute("color") as THREE.BufferAttribute).needsUpdate =
        true;
    }
    const attr = trail.line.geometry.getAttribute("position") as THREE.BufferAttribute;
    attr.needsUpdate = true;
    trail.line.geometry.setDrawRange(0, trail.count);
  }

  update(
    _dt: number,
    _elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    const sim = getLiveSimFrame(state.sim);
    const timeJumped =
      sim.time < this.lastTripleSimTime ||
      Math.abs(sim.time - this.lastTripleSimTime) > 0.6;
    if (
      state.triplePreset !== this.lastTriplePreset ||
      state.perturbationVx !== this.lastTriplePerturbation ||
      timeJumped
    ) {
      this.lastTriplePreset = state.triplePreset;
      this.lastTriplePerturbation = state.perturbationVx;
      this.resetTrails();
      this.seedTrails(
        sim.bodies,
        state.triplePreset,
        state.integrator,
        state.customTripleSystem?.softeningSq ?? presetSofteningSq(state.triplePreset),
      );
    }
    const advanced = sim.time > this.lastTripleSimTime + 1e-6;
    this.lastTripleSimTime = sim.time;

    const clarityTime = state.testMode && state.clarityTimeSec !== null ? state.clarityTimeSec : null;
    const bodies = clarityTime === null ? sim.bodies : cloneBodies(sim.bodies);
    if (clarityTime !== null) {
      stepBodies3D(
        bodies,
        clarityTime - sim.time,
        state.integrator,
        4,
        state.customTripleSystem?.softeningSq ?? presetSofteningSq(state.triplePreset),
      );
    }
    const effectiveTime = clarityTime ?? sim.time;
    const ghosts = sim.ghostBodies;
    let mSum = 0;
    let comX = 0;
    let comY = 0;
    let comZ = 0;
    for (const b of bodies) {
      if (b.mass <= 0) continue;
      mSum += b.mass;
      comX += b.mass * b.pos[0];
      comY += b.mass * b.pos[1];
      comZ += b.mass * b.pos[2];
    }
    if (mSum > 0) {
      comX /= mSum;
      comY /= mSum;
      comZ /= mSum;
    }

    let minBodyY = 0;
    for (let i = 0; i < Math.min(bodies.length, this.tripleMeshes.length); i++) {
      minBodyY = Math.min(minBodyY, bodies[i].pos[1] - comY - bodies[i].visualRadius);
    }
    this.potentialMesh.position.y = Math.min(-1.25, minBodyY - 0.7);

    const stemAttr = this.potentialDropStems.geometry.getAttribute(
      "position",
    ) as THREE.BufferAttribute;
    const stemColAttr = this.potentialDropStems.geometry.getAttribute(
      "color",
    ) as THREE.BufferAttribute;

    for (let i = 0; i < Math.min(bodies.length, this.tripleMeshes.length); i++) {
      const b = bodies[i];
      const rx = b.pos[0] - comX;
      const ry = b.pos[1] - comY;
      const rz = b.pos[2] - comZ;
      const mesh = this.tripleMeshes[i];
      mesh.position.set(rx, ry, rz);
      const starScale = tripleBodyScale(b.kind, b.visualRadius);
      mesh.scale.setScalar(starScale);
      if (b.kind === "planet") {
        mesh.rotation.y = effectiveTime * TRISOLARIS_SPIN_RAD_PER_UNIT;
      }

      const [lr, lg, lb] =
        b.kind === "star" ? kelvinToLinearRgb(b.tempK) : [0.3, 0.72, 0.9];

      if (b.kind === "star") {
        if (mesh.material instanceof THREE.ShaderMaterial) {
          (mesh.material.uniforms.uColor.value as THREE.Color).setRGB(lr, lg, lb);
          mesh.material.uniforms.uTime.value = effectiveTime * 0.45 + i * 1.9;
        }
        const corona = this.tripleCoronas[i];
        if (corona) {
          (corona.material as THREE.SpriteMaterial).color.setRGB(lr, lg, lb);
        }
        const coronaShell = this.tripleCoronaShells[i];
        if (coronaShell && coronaShell.material instanceof THREE.ShaderMaterial) {
          (coronaShell.material.uniforms.uColor.value as THREE.Color).setRGB(lr, lg, lb);
        }
        const promGroup = this.tripleProminences[i];
        if (promGroup) {
          for (const ch of promGroup.children) {
            const m = (ch as THREE.Mesh).material;
            if (m instanceof THREE.ShaderMaterial && m.uniforms.uColor) {
              (m.uniforms.uColor.value as THREE.Color).setRGB(lr, lg, lb);
            }
          }
        }
        const ptLight = this.tripleLights[i];
        if (ptLight) {
          ptLight.color.setRGB(lr, lg, lb);
          ptLight.intensity = THREE.MathUtils.clamp(0.8 + Math.sqrt(Math.max(0.01, b.luminosity)) * 2.2, 0.7, 5.5);
        }
      } else if (this.planetAtmoMat) {
        // Feed all 3 suns independently into Trisolaris multi-star atmospheric scattering shader
        const sPos = this.planetAtmoMat.uniforms.uSunPos.value as THREE.Vector3[];
        const sCol = this.planetAtmoMat.uniforms.uSunColors.value as THREE.Color[];
        const sPow = this.planetAtmoMat.uniforms.uSunPower.value as number[];
        for (let sIdx = 0; sIdx < 3; sIdx++) {
          const sb = bodies[sIdx];
          if (sb && sb.kind === "star") {
            sPos[sIdx].set(sb.pos[0] - comX, sb.pos[1] - comY, sb.pos[2] - comZ);
            const [sr, sg, sbC] = kelvinToLinearRgb(sb.tempK);
            sCol[sIdx].setRGB(sr, sg, sbC);
            sPow[sIdx] = Math.max(0.05, Math.sqrt(Math.max(0.01, sb.luminosity)));
          } else {
            sPow[sIdx] = 0;
          }
        }
      }

      if (advanced) {
        this.appendTrailPoint(this.tripleTrails[i], rx, ry, rz, lr, lg, lb);
      }

      const arrow = this.velocityArrows[i];
      arrow.visible = state.showVectors;
      if (arrow.visible) {
        const speed = Math.hypot(b.vel[0], b.vel[1], b.vel[2]);
        if (speed > 1e-4) {
          this.tmpDir.set(b.vel[0], b.vel[1], b.vel[2]).normalize();
          arrow.position.set(
            rx + this.tmpDir.x * (b.visualRadius + 0.04),
            ry + this.tmpDir.y * (b.visualRadius + 0.04),
            rz + this.tmpDir.z * (b.visualRadius + 0.04),
          );
          arrow.setDirection(this.tmpDir);
          arrow.setLength(Math.min(1.65, speed * 0.75), 0.16, 0.08);
        }
      }

      const gMesh = this.tripleGhostMeshes[i];
      const gTrail = this.tripleGhostTrails[i];
      if (ghosts && ghosts[i] && state.perturbationVx > 0) {
        const grx = ghosts[i].pos[0] - comX;
        const gry = ghosts[i].pos[1] - comY;
        const grz = ghosts[i].pos[2] - comZ;
        const sep = Math.hypot(grx - rx, gry - ry, grz - rz);
        const fade = THREE.MathUtils.smoothstep(sep, 0.03, 0.32);
        gMesh.visible = fade > 0.01;
        if (gMesh.material instanceof THREE.ShaderMaterial) {
          gMesh.material.uniforms.uOpacity.value = fade * 0.62;
        }
        gTrail.line.visible = true;
        gMesh.scale.setScalar(tripleBodyScale(b.kind, b.visualRadius) * 1.06);
        gMesh.position.set(grx, gry, grz);
        if (advanced) {
          this.appendTrailPoint(gTrail, grx, gry, grz);
        }
      } else {
        gMesh.visible = false;
        gTrail.line.visible = false;
      }

      if (state.showPotentialGrid) {
        const inGrid = Math.hypot(rx, rz) <= 18.8;
        const wellWorldY =
          this.potentialMesh.position.y +
          evaluatePotentialY(rx, rz, bodies, comX, comY, comZ);
        if (inGrid) {
          stemAttr.setXYZ(2 * i, rx, ry, rz);
          stemAttr.setXYZ(2 * i + 1, rx, wellWorldY, rz);
        } else {
          stemAttr.setXYZ(2 * i, 0, -999, 0);
          stemAttr.setXYZ(2 * i + 1, 0, -999, 0);
        }
        stemColAttr.setXYZ(2 * i, lr, lg, lb);
        stemColAttr.setXYZ(2 * i + 1, lr * 0.85, lg * 0.85, lb * 0.85);

        const fp = this.potentialFootprints[i];
        if (fp) {
          fp.visible = inGrid;
          fp.position.set(rx, wellWorldY + 0.025, rz);
          (fp.material as THREE.MeshBasicMaterial).color.setRGB(lr, lg, lb);
        }
      } else {
        const fp = this.potentialFootprints[i];
        if (fp) fp.visible = false;
      }

      const ui = UI_STRINGS[state.locale];
      this.tmpDir.set(rx, ry + b.visualRadius + 0.35, rz);
      const scr = ctx.projectToScreen(this.tmpDir);
      if (b.kind === "star") {
        const letter = String.fromCharCode(65 + i);
        labelsOut.push({
          id: `triple-star-${i}`,
          text: `${ui.sunWord} ${letter}`,
          subtext: `${Math.round(b.tempK)} K`,
          x: scr.x,
          y: scr.y,
          visible: scr.visible,
          accent: i === 0,
        });
      } else {
        labelsOut.push({
          id: "triple-planet",
          text: ui.sceneLabels.trisolarisPlanet,
          x: scr.x,
          y: scr.y,
          visible: scr.visible,
          accent: false,
        });
      }
    }

    if (state.showPotentialGrid) {
      stemAttr.needsUpdate = true;
      stemColAttr.needsUpdate = true;
    }
    this.potentialDropStems.visible = state.showPotentialGrid;
    this.potentialMesh.visible = state.showPotentialGrid;
    if (state.showPotentialGrid) {
      const potMat = this.potentialMesh.material as THREE.ShaderMaterial;
      const uStars = potMat.uniforms.uWellStars.value as THREE.Vector4[];
      for (let i = 0; i < 3; i++) {
        const b = bodies[i];
        if (b && b.kind === "star") {
          uStars[i].set(
            b.pos[0] - comX,
            b.pos[1] - comY,
            b.pos[2] - comZ,
            b.mass,
          );
        } else {
          uStars[i].set(0, 0, 0, 0);
        }
      }
    }
    syncThreeSunsConsequence(
      sim.twinRms,
      state.perturbationVx,
      state.triplePlaying,
      state.testMode,
    );
  }

  getDiagnostics(state: ObservatoryState): SceneDiagnostics {
    const bodies = getLiveSimFrame(state.sim).bodies;
    const stars = bodies.filter((b) => b.kind === "star");
    let minStarSep = Number.POSITIVE_INFINITY;
    let allFinite = true;
    for (let i = 0; i < bodies.length; i++) {
      const p = bodies[i].pos;
      if (!Number.isFinite(p[0]) || !Number.isFinite(p[1]) || !Number.isFinite(p[2])) {
        allFinite = false;
      }
    }
    for (let i = 0; i < stars.length; i++) {
      for (let j = i + 1; j < stars.length; j++) {
        const d = Math.hypot(
          stars[i].pos[0] - stars[j].pos[0],
          stars[i].pos[1] - stars[j].pos[1],
          stars[i].pos[2] - stars[j].pos[2],
        );
        if (d < minStarSep) minStarSep = d;
      }
    }
    const safeMinSep = Number.isFinite(minStarSep) ? Number(minStarSep.toFixed(4)) : 0;
    const energyDrift = state.sim.energyDrift;
    return {
      actId: this.actId,
      ready: stars.length >= 2 && allFinite,
      metrics: {
        starCount: stars.length,
        bodyCount: bodies.length,
        preset: state.triplePreset,
        integrator: state.integrator,
        minStarSeparation: safeMinSep,
        energyDrift: Number.isFinite(energyDrift) ? Number(energyDrift.toExponential(3)) : -1,
      },
      invariants: [
        {
          id: "nbody.star_count",
          ok: stars.length >= 2,
          actual: stars.length,
          expected: ">= 2 massive stars",
          severity: "error",
        },
        {
          id: "nbody.finite_positions",
          ok: allFinite,
          actual: allFinite,
          expected: "all body coordinates finite",
          severity: "error",
        },
        {
          id: "nbody.positive_separation",
          ok: safeMinSep > 0,
          actual: safeMinSep,
          expected: "> 0",
          severity: "error",
        },
        {
          id: "nbody.finite_energy",
          ok: Number.isFinite(state.sim.diagnostics.energy),
          actual: Number.isFinite(state.sim.diagnostics.energy),
          expected: "finite Hamiltonian energy",
          severity: "error",
        },
      ],
    };
  }

  dispose(ctx: EngineContext): void {
    ctx.disposeTree(this.group);
  }
}
