/**
 * Act 03 — Trisolaris Planetary Surface Sky, Multi-Sun Lighting & Giant Pendulum Ziggurat.
 */

import * as THREE from "three";
import { SurfaceTerrainBuilder } from "./surface/SurfaceTerrainBuilder";
import { SurfaceAtmosphereBuilder, SYZYGY } from "./surface/SurfaceAtmosphereBuilder";
import { kelvinToLinearRgb } from "../../domain/blackbody";
import { hashIndex } from "../../domain/random";
import {
  GALACTIC_CENTER_ICRS,
  GALACTIC_NORTH_POLE_ICRS,
  icrsToHorizonBasis,
  transformIcrsDirToHorizon,
  TRISOLARIS_INITIAL_LST_DEG,
  TRISOLARIS_OBSERVER_LAT_DEG,
} from "../../domain/trisolarisSky";
import { SceneLabels } from "../sceneLabels";
import { UI_STRINGS } from "../../content/uiStrings";
import { syncSurfaceSkyConsequence } from "../../state/consequences/surfaceSky";
import { getLiveSimFrame } from "../../state/liveSimBridge";
import { useObservatoryStore, type ObservatoryState } from "../../state/observatoryStore";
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

export function isDiscreteSkyRotationJump(prevRotations: number, nextRotations: number): boolean {
  return Number.isFinite(prevRotations) && Math.abs(nextRotations - prevRotations) > 0.05;
}

export class SurfaceSkyScene implements ISceneController {
  readonly actId = "surface-sky" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = getActCameraPreset("surface-sky");

  readonly fog = new THREE.FogExp2("#bda26c", 0.0092);
  private landingSeconds = 0;
  private surfaceLocalTime = 0;
  skyDomeMat!: THREE.ShaderMaterial;
  cloudDomeMat!: THREE.ShaderMaterial;
  eraParticleMat!: THREE.ShaderMaterial;
  dustShaftMat!: THREE.ShaderMaterial;
  dustMoteMat!: THREE.ShaderMaterial;
  dustVeilGroup!: THREE.Group;
  celestialDomeGroup = new THREE.Group();
  trisolarisStarsMesh!: THREE.Points;
  trisolarisStarsMat!: THREE.ShaderMaterial;
  cassiopeiaSolLine!: THREE.Line;
  cassiopeiaSolMat!: THREE.LineBasicMaterial;
  solDirIcrs: [number, number, number] = [0, 1, 0];
  unsubGaia: (() => void) | null = null;
  private readonly labels = new SceneLabels();
  private readonly basis = icrsToHorizonBasis(TRISOLARIS_OBSERVER_LAT_DEG, 0);
  private readonly sunLabels = SYZYGY.map((_, i) => ({
    id: `sky-sun-${i}`,
    ru: `${UI_STRINGS.ru.sunWord} ${String.fromCharCode(65+i)}`,
    en: `${UI_STRINGS.en.sunWord} ${String.fromCharCode(65+i)}`,
    "zh-CN": `${UI_STRINGS["zh-CN"].sunWord} ${String.fromCharCode(65+i)}`,
  }));
  private tmpHorizonBasis = new THREE.Matrix4();
  private tmpGalN: [number, number, number] = [0, 1, 0];
  private tmpGalC: [number, number, number] = [0, 0, -1];
  private tmpSolHoriz: [number, number, number] = [0, 1, 0];
  pendulumGates: { x: number; y: number; z: number; scale: number }[] = [];
  pendulumWiresInstanced!: THREE.InstancedMesh;
  pendulumBobsInstanced!: THREE.InstancedMesh;
  private pendulumsInitialized = false;
  private readonly tmpPendulumDummy = new THREE.Object3D();
  pendulumDustSprites: THREE.Sprite[] = [];
  surfaceSunLights: THREE.DirectionalLight[] = [];
  desertFillLight!: THREE.DirectionalLight;
  shadowKeyLight!: THREE.DirectionalLight;
  secondarySunLight!: THREE.DirectionalLight;
  surfaceHemiLight!: THREE.HemisphereLight;
  surfaceTerrainMat!: THREE.MeshPhysicalMaterial;
  basinWaterMesh!: THREE.Mesh;
  basinLavaMesh!: THREE.Mesh;
  basinIceMesh!: THREE.Mesh;
  basinSteamMesh!: THREE.Mesh;
  basinBraziers: THREE.Mesh[] = [];
  basinTorchLights: THREE.PointLight[] = [];
  syzygyBoulders!: THREE.InstancedMesh;
  syzygyBoulderBases: { x: number; y: number; z: number; scale: number; phase: number }[] = [];
  syzygyStrength = 0;
  effectiveSurfaceGravity = 9.81;
  syzygyStarRgb: [number, number, number][] = SYZYGY.map(({ temp }) => kelvinToLinearRgb(temp));
  cachedLiveTemps = [Number.NaN, Number.NaN, Number.NaN];
  cachedLiveRgb: [number, number, number][] = [
    [1, 1, 1],
    [1, 1, 1],
    [1, 1, 1],
  ];
  private cachedDisplayTemps = [Number.NaN, Number.NaN, Number.NaN];
  private cachedTempSubtexts = ["", "", ""];
  private smoothSkyDirs: THREE.Vector3[] = [
    new THREE.Vector3(0.4, 0.3, -0.85),
    new THREE.Vector3(-0.35, 0.25, -0.9),
    new THREE.Vector3(0.1, 0.45, -0.88),
  ];
  private surfaceYawOffsetRad = 0;
  private surfaceAltOffsetDeg = 0;
  private surfaceYawInitialized = false;
  private lastSkyRotations = Number.NaN;
  disposed = false;
  private surfaceLastPreset = "";
  private lastSimTime = 0;
  private lastAimCounter = -1;
  private lastShadowX = 0;
  private shadowPendulumAcc = 0;
  private lastShadowY = 0;
  private lastShadowZ = 0;
  private lastShadowI = -1;

  private tmpDir = new THREE.Vector3();
  private tmpPos = new THREE.Vector3();
  readonly heroAnchor = new THREE.Vector3();
  tmpColA = new THREE.Color();
  tmpColB = new THREE.Color();
  tmpColC = new THREE.Color();

  constructor(ctx: EngineContext) {
    const canvas = ctx.renderer.domElement;
    if (canvas.clientWidth < canvas.clientHeight) {
      this.camera.pos = [0, 2.55, 16.5];
      this.camera.target = [0, 2.59, 16.25];
      this.camera.fov = 76;
    }

    SurfaceAtmosphereBuilder.buildSky(this, ctx);
    SurfaceTerrainBuilder.buildTerrain(this, ctx);
    SurfaceTerrainBuilder.buildGroundEffects(this, ctx);
    SurfaceTerrainBuilder.buildMonuments(this, ctx);
    SurfaceAtmosphereBuilder.buildLighting(this, ctx);
    SurfaceAtmosphereBuilder.buildEraParticles(this);

  }

  getHeroAnchor(_state: ObservatoryState, out: THREE.Vector3): boolean {
    this.group.localToWorld(out.copy(this.heroAnchor));
    return true;
  }

  getEnvironment(): ActEnvironmentConfig {
    return {
      ...getActEnvironmentBase("surface-sky"),
      fog: this.fog,
    };
  }

    onEnter(ctx: EngineContext, _state: ObservatoryState): void {
      this.landingSeconds = 0;
      this.surfaceYawInitialized = false;
      this.lastSkyRotations = Number.NaN;
      this.lastShadowI = -1;
      this.shadowPendulumAcc = 0;
      ctx.renderer.shadowMap.autoUpdate = false;
    }

    onExit(ctx: EngineContext): void {
      ctx.renderer.shadowMap.autoUpdate = true;
      for (const light of this.surfaceSunLights) {
        light.shadow.map?.dispose();
        light.shadow.map = null;
      }
      if (this.shadowKeyLight.shadow.map) {
        this.shadowKeyLight.shadow.map.dispose();
        this.shadowKeyLight.shadow.map = null;
      }
    }

  update(
    dt: number,
    _elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    const stepDt = state.triplePlaying ? dt * state.tripleSpeed : 0;
    this.surfaceLocalTime += stepDt;
    const opening = 1 - THREE.MathUtils.smoothstep(this.landingSeconds, 6, 12);
    if (state.triplePlaying) this.landingSeconds += dt;
    const sim = getLiveSimFrame(state.sim);
    const sky = sim.sky;
    const tempNorm = Math.max(0, Math.min(1, (sky.equilibriumTempK - 165) / 210));
    this.skyDomeMat.uniforms.uTempNorm.value = tempNorm;

    const simReset = sim.time < this.lastSimTime - 0.4;
    this.lastSimTime = sim.time;

    const skyRotationJumped = isDiscreteSkyRotationJump(this.lastSkyRotations, sky.elapsedRotations);
    this.lastSkyRotations = sky.elapsedRotations;
    if (
      !this.surfaceYawInitialized ||
      this.surfaceLastPreset !== state.triplePreset ||
      simReset ||
      skyRotationJumped
    ) {
      this.surfaceLastPreset = state.triplePreset;
      this.surfaceYawInitialized = true;
      // Aim observatory azimuth & realistic observer latitude so the dominant sun frames above-right of the Pyramid apex
      let bestIdx = 0;
      let bestScore = -1e9;
      for (let idx = 0; idx < sky.stars.length; idx++) {
        const s = sky.stars[idx];
        if (!s) continue;
        const score = s.flux * (s.altitudeDeg > -10 ? 1.0 : 0.2) + s.altitudeDeg * 0.02;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      }
      const best = sky.stars[bestIdx];
      this.surfaceYawOffsetRad = best
        ? THREE.MathUtils.degToRad(best.azimuthDeg - 20.5)
        : 0;
      const altDeg = best?.altitudeDeg ?? 10.5;
      this.surfaceAltOffsetDeg = THREE.MathUtils.clamp(altDeg, 9.2, 11.4) - altDeg;
      if (Math.abs(state.surfaceSkyAltOffsetDeg - this.surfaceAltOffsetDeg) > 1e-4) {
        useObservatoryStore.getState().patch({
          surfaceSkyAltOffsetDeg: this.surfaceAltOffsetDeg,
        });
      }

      for (let i = 0; i < 3; i++) {
        const s = sky.stars[i];
        if (!s) continue;
        const alt = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(s.altitudeDeg + this.surfaceAltOffsetDeg, -85, 85));
        const az = THREE.MathUtils.degToRad(s.azimuthDeg) - this.surfaceYawOffsetRad;
        this.smoothSkyDirs[i]
          .set(
            Math.cos(alt) * Math.sin(az),
            Math.sin(alt),
            -Math.cos(alt) * Math.cos(az),
          )
          .normalize();
      }
    }

    const dirs = this.skyDomeMat.uniforms.uStarDirs.value as THREE.Vector3[];
    const cols = this.skyDomeMat.uniforms.uStarColors.value as THREE.Color[];
    const fluxes = this.skyDomeMat.uniforms.uStarFlux.value as number[];
    const angRads = this.skyDomeMat.uniforms.uStarAngRad.value as number[];

    let daylightAccum = 0;
    let dominantSunIdx = 0;
    let dominantWeight = -1;
    const sunWeights = [0, 0, 0];
    const dirAlpha = 1 - Math.exp(-dt * 9.0);

    for (let i = 0; i < 3; i++) {
      const s = sky.stars[i];
      const dLight = this.surfaceSunLights[i];
      if (!s) continue;

      const alt = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(s.altitudeDeg + this.surfaceAltOffsetDeg, -85, 85));
      const az = THREE.MathUtils.degToRad(s.azimuthDeg) - this.surfaceYawOffsetRad;
      this.tmpDir
        .set(
          Math.cos(alt) * Math.sin(az),
          Math.sin(alt),
          -Math.cos(alt) * Math.cos(az),
        )
        .normalize();
      this.smoothSkyDirs[i].lerp(this.tmpDir, dirAlpha).normalize();
      const shot = SYZYGY[i];
      const dir = dirs[i].copy(this.smoothSkyDirs[i]).lerp(shot.direction, opening).normalize();
      if (this.cachedLiveTemps[i] !== s.tempK) {
        this.cachedLiveTemps[i] = s.tempK;
        const liveRgb = kelvinToLinearRgb(s.tempK);
        this.cachedLiveRgb[i][0] = liveRgb[0];
        this.cachedLiveRgb[i][1] = liveRgb[1];
        this.cachedLiveRgb[i][2] = liveRgb[2];
      }
      const liveRgb = this.cachedLiveRgb[i];
      const syzRgb = this.syzygyStarRgb[i];
      const lr = THREE.MathUtils.lerp(liveRgb[0], syzRgb[0], opening);
      const lg = THREE.MathUtils.lerp(liveRgb[1], syzRgb[1], opening);
      const lb = THREE.MathUtils.lerp(liveRgb[2], syzRgb[2], opening);
      cols[i].setRGB(lr, lg, lb);
      fluxes[i] = THREE.MathUtils.lerp(s.flux, shot.flux, opening);

      // Logarithmic angular radius mapping across [0.06° .. 14°] so close suns tower realistically
      const clampedDeg = THREE.MathUtils.clamp(
        0.14 + Math.log1p(Math.max(0, s.angularRadiusDeg) * 3.8) * 1.95,
        0.06,
        14.0,
      );
      angRads[i] = THREE.MathUtils.lerp(THREE.MathUtils.degToRad(clampedDeg), shot.radius, opening);

      const elev = Math.max(0, dir.y);
      const w = elev * Math.min(2.2, fluxes[i] + 0.15);
      sunWeights[i] = w;
      daylightAccum += w;
      if (w > dominantWeight) {
        dominantWeight = w;
        dominantSunIdx = i;
      }

      if (dLight) {
        const target = dLight.target.position;
        dLight.position.set(
          target.x + dir.x * 45,
          Math.max(0.2, target.y + dir.y * 45),
          target.z + dir.z * 45,
        );
        dLight.color.setRGB(lr, lg, lb);
        dLight.intensity =
          dir.y > 0.005
            ? THREE.MathUtils.clamp(0.75 + Math.sqrt(fluxes[i]) * 1.95, 0.55, 3.4) *
              THREE.MathUtils.smoothstep(dir.y, 0.0, 0.22)
            : 0;
      }

      if (dir.y > 0.02) {
        const domeR = 132;
        const discR = domeR * Math.sin(angRads[i]);
        this.tmpPos.set(dir.x * domeR, dir.y * domeR, dir.z * domeR);
        this.tmpPos.y += Math.max(discR * 2.35, 9.5);
        const scr = ctx.projectToScreen(this.tmpPos);
        const label = this.sunLabels[i];
        const displayTemp = Math.round(THREE.MathUtils.lerp(s.tempK, SYZYGY[i].temp, opening));
        if (displayTemp !== this.cachedDisplayTemps[i]) {
          this.cachedDisplayTemps[i] = displayTemp;
          this.cachedTempSubtexts[i] = `${displayTemp} K`;
        }
        labelsOut.push(this.labels.project(label.id, label[state.locale], scr, i === 0, this.cachedTempSubtexts[i]));
      }
    }

    // Route the dominant sky sun through one constant shadow-casting DirectionalLight
    // to eliminate shader-recompilation flicker and avoid double-lighting.
    const domLight = this.surfaceSunLights[dominantSunIdx];
    if (domLight) {
      const domDir = dirs[dominantSunIdx];
      const target = this.shadowKeyLight.target.position;
      this.shadowKeyLight.position.set(
        target.x + domDir.x * 45,
        Math.max(2.5, target.y + domDir.y * 45),
        target.z + domDir.z * 45,
      );
      this.shadowKeyLight.color.copy(domLight.color);
      this.shadowKeyLight.intensity = domLight.intensity;
      domLight.intensity = 0;
    } else {
      this.shadowKeyLight.intensity = 0;
    }

    const sk = this.shadowKeyLight;
    if (
      Math.abs(sk.position.x - this.lastShadowX) > 0.045 ||
      Math.abs(sk.position.y - this.lastShadowY) > 0.045 ||
      Math.abs(sk.position.z - this.lastShadowZ) > 0.045 ||
      Math.abs(sk.intensity - this.lastShadowI) > 0.02
    ) {
      this.lastShadowX = sk.position.x;
      this.lastShadowY = sk.position.y;
      this.lastShadowZ = sk.position.z;
      this.lastShadowI = sk.intensity;
      ctx.renderer.shadowMap.needsUpdate = true;
    }
    if (state.triplePlaying && this.shadowKeyLight.intensity > 0.02) {
      this.shadowPendulumAcc += dt;
      if (this.shadowPendulumAcc >= 0.085) {
        this.shadowPendulumAcc = 0;
        ctx.renderer.shadowMap.needsUpdate = true;
      }
    }

    const daylight = THREE.MathUtils.clamp(daylightAccum * 1.1, 0.015, 1.0);
    const sTime = this.surfaceLocalTime;

    // Tidal clustering rises ONLY during extreme live multi-sun syzygy (not at calm t=0 landing — Roche-limit honesty).
    let syzygy = 0;
    for (let i = 0; i < 3; i++) {
      for (let j = i + 1; j < 3; j++) {
        const pair = dirs[i].dot(dirs[j]);
        const cluster = THREE.MathUtils.smoothstep(pair, 0.90, 0.992);
        const high = THREE.MathUtils.smoothstep(Math.min(dirs[i].y, dirs[j].y), 0.14, 0.48);
        syzygy = Math.max(syzygy, cluster * high * Math.min(1, (sunWeights[i] + sunWeights[j]) * 0.72));
      }
    }
    this.syzygyStrength = THREE.MathUtils.clamp(syzygy, 0, 1);
    this.effectiveSurfaceGravity = THREE.MathUtils.lerp(9.81, 6.20, this.syzygyStrength);
    const scorching = THREE.MathUtils.smoothstep(sky.equilibriumTempK, 285, 355);
    const frozen = 1 - THREE.MathUtils.smoothstep(sky.equilibriumTempK, 165, 215);
    const stable = THREE.MathUtils.clamp(1 - scorching - frozen, 0, 1);
    if (this.basinWaterMesh) {
      const waterMat = this.basinWaterMesh.material as THREE.MeshPhysicalMaterial;
      waterMat.opacity = 0.16 + stable * 0.7;
      waterMat.emissiveIntensity = 0.12 + stable * 0.42;
      this.basinWaterMesh.visible = stable > 0.02;
      this.basinLavaMesh.visible = scorching > 0.02;
      this.basinIceMesh.visible = frozen > 0.02;
      this.basinSteamMesh.visible = scorching > 0.08;
      const iceMat = this.basinIceMesh.material as THREE.MeshPhysicalMaterial;
      iceMat.opacity = 0.35 + frozen * 0.58;
      const lavaMat = this.basinLavaMesh.material as THREE.MeshStandardMaterial;
      lavaMat.opacity = 0.25 + scorching * 0.72;
      lavaMat.emissiveIntensity = 0.6 + scorching * 2.4;
    }
    for (let i = 0; i < this.basinBraziers.length; i++) {
      const lit = stable * (0.7 + 0.3 * Math.sin(sTime * 4 + i));
      this.basinBraziers[i].scale.y = 0.75 + lit * 0.65;
      const light = this.basinTorchLights[i];
      if (light) {
        light.visible = stable > 0.08;
        light.intensity = 0.4 + lit * 1.8;
      }
    }

    // Secondary actinic rim: strongest non-dominant sun backlights the pyramid faces
    // the key light leaves in shadow, keeping the multi-sun terminator readable.
    let secIdx = -1;
    let secW = -1;
    for (let i = 0; i < 3; i++) {
      if (i !== dominantSunIdx && sunWeights[i] > secW) {
        secW = sunWeights[i];
        secIdx = i;
      }
    }
    if (secIdx >= 0 && secW > 0.001) {
      const sDir = dirs[secIdx];
      const sCol = cols[secIdx];
      const tgt = this.secondarySunLight.target.position;
      this.secondarySunLight.position.set(
        tgt.x + sDir.x * 42,
        Math.max(1.5, tgt.y + sDir.y * 42),
        tgt.z + sDir.z * 42,
      );
      this.secondarySunLight.color.copy(sCol);
      this.secondarySunLight.intensity =
        THREE.MathUtils.clamp(0.22 + secW * 2.1, 0, 1.45) * (0.3 + 0.7 * daylight);
    } else {
      this.secondarySunLight.intensity = 0;
    }
    const lstRad =
      THREE.MathUtils.degToRad(TRISOLARIS_INITIAL_LST_DEG) +
      sky.elapsedRotations * Math.PI * 2;
    const m = icrsToHorizonBasis(TRISOLARIS_OBSERVER_LAT_DEG, lstRad, this.basis);
    this.tmpHorizonBasis.set(
      m[0], m[1], m[2], 0,
      m[3], m[4], m[5], 0,
      m[6], m[7], m[8], 0,
      0, 0, 0, 1,
    );
    this.celestialDomeGroup.quaternion.setFromRotationMatrix(this.tmpHorizonBasis);
    transformIcrsDirToHorizon(GALACTIC_NORTH_POLE_ICRS, TRISOLARIS_OBSERVER_LAT_DEG, lstRad, this.tmpGalN, m);
    transformIcrsDirToHorizon(GALACTIC_CENTER_ICRS, TRISOLARIS_OBSERVER_LAT_DEG, lstRad, this.tmpGalC, m);
    transformIcrsDirToHorizon(this.solDirIcrs, TRISOLARIS_OBSERVER_LAT_DEG, lstRad, this.tmpSolHoriz, m);
    (this.skyDomeMat.uniforms.uGalacticNorth.value as THREE.Vector3).set(...this.tmpGalN);
    (this.skyDomeMat.uniforms.uGalacticCenter.value as THREE.Vector3).set(...this.tmpGalC);
    this.trisolarisStarsMat.uniforms.uDaylight.value = daylight;
    const nightFade = 1.0 - THREE.MathUtils.smoothstep(daylight, 0.03, 0.11);
    this.cassiopeiaSolMat.opacity = 0.22 * nightFade;
    this.cassiopeiaSolLine.visible = nightFade > 0.02;
    this.trisolarisStarsMesh.visible = nightFade > 0.01;
    if (nightFade > 0.05 && this.tmpSolHoriz[1] > 0.06) {
      this.tmpPos.set(
        this.tmpSolHoriz[0] * 134,
        this.tmpSolHoriz[1] * 134 + 6.5,
        this.tmpSolHoriz[2] * 134,
      );
      const solScr = ctx.projectToScreen(this.tmpPos);
      labelsOut.push(this.labels.project("sky-sol-cassiopeia",
        UI_STRINGS[state.locale].sceneLabels.solInCassiopeia, solScr, true, "m = +0.45"));
    }

    this.skyDomeMat.uniforms.uTime.value = sTime;
    this.skyDomeMat.uniforms.uDaylight.value = daylight;
    this.cloudDomeMat.uniforms.uTime.value = sTime;
    this.cloudDomeMat.uniforms.uTempNorm.value = tempNorm;
    this.cloudDomeMat.uniforms.uDaylight.value = daylight;
    this.eraParticleMat.uniforms.uTime.value = sTime;
    this.eraParticleMat.uniforms.uTempNorm.value = tempNorm;

    if (state.surfaceAimCounter !== this.lastAimCounter && state.surfaceAimTarget) {
      this.lastAimCounter = state.surfaceAimCounter;
      if (state.surfaceAimTarget === "ziggurat") {
        const obsPos = new THREE.Vector3(...this.camera.pos);
        ctx.aimCameraAtDirection(this.tmpPos.set(0, 0.035, -1).normalize(), 54, obsPos);
      } else if (state.surfaceAimTarget === "colonnade") {
        // Dramatic oblique perspective looking down the right weathered stone pendulum colonnade toward the Great Pyramid
        const alleyPos = new THREE.Vector3(30.4, 2.15, -14.4);
        const lookAtPyr = this.tmpPos.set(2.0, 3.05, -24.2).sub(alleyPos).normalize();
        ctx.aimCameraAtDirection(lookAtPyr, 44, alleyPos);
      } else {
        const sunIdx = state.surfaceAimTarget === "sun-0" ? 0 : state.surfaceAimTarget === "sun-1" ? 1 : 2;
        const targetDir = dirs[sunIdx];
        if (targetDir) {
          this.tmpPos.copy(targetDir);
          if (this.tmpPos.y < 0.04) {
            this.tmpPos.y = 0.04;
            this.tmpPos.normalize();
          }
          ctx.aimCameraAtDirection(this.tmpPos, 38);
        }
      }
    }

    this.tmpColA.setRGB(0.26, 0.25, 0.21);
    this.tmpColB.setRGB(0.72, 0.61, 0.40);
    this.tmpColC.setRGB(0.78, 0.54, 0.26);
    if (tempNorm < 0.5) {
      this.fog.color.copy(this.tmpColA).lerp(this.tmpColB, tempNorm * 2);
    } else {
      this.fog.color.copy(this.tmpColB).lerp(this.tmpColC, (tempNorm - 0.5) * 2);
    }
    this.fog.color.lerp(this.tmpColA.setHex(0xe88a54), opening).multiplyScalar(0.18 + 0.82 * daylight);
    this.fog.density = 0.0078 + 0.0034 * daylight + 0.0016 * tempNorm;
    // Warm desert sand light with cool slate shadow bounce for cinematic chiaroscuro on the Pyramid.
    SurfaceAtmosphereBuilder.updateSkyLighting(this, state, daylight, tempNorm, sTime, dirs, cols, dominantSunIdx);

    if (this.syzygyBoulders) {
      const dummy = this.tmpPendulumDummy;
      const rocheLift = THREE.MathUtils.smoothstep(this.syzygyStrength, 0.35, 0.95);
      for (let i = 0; i < this.syzygyBoulderBases.length; i++) {
        const b = this.syzygyBoulderBases[i];
        const lift = rocheLift * (0.25 + 0.75 * (0.5 + 0.5 * Math.sin(sTime * 0.65 + b.phase)));
        dummy.position.set(b.x, b.y + lift * 2.4, b.z);
        dummy.rotation.set(
          hashIndex(i, 85) * 0.4 + Math.sin(sTime * 0.46 + b.phase) * lift * 0.28,
          hashIndex(i, 86) * Math.PI * 2 + lift * 0.4,
          hashIndex(i, 87) * 0.4 + Math.cos(sTime * 0.38 + b.phase) * lift * 0.22,
        );
        dummy.scale.set(b.scale * 1.32, b.scale * 0.52, b.scale * 0.94);
        dummy.updateMatrix();
        this.syzygyBoulders.setMatrixAt(i, dummy.matrix);
      }
      this.syzygyBoulders.instanceMatrix.needsUpdate = true;
    }

    // Dual-cable heavy iron pendulums swing cleanly perpendicular to the crossbar around local X,
    // batched into 2 InstancedMeshes (wires + bobs) with amplitude driven by multi-sun tidal flux.
    if (stepDt > 0 || !this.pendulumsInitialized) {
      this.pendulumsInitialized = true;
       const tidalAmp = 0.25 + Math.min(0.24, Math.sqrt(Math.max(0, sky.totalFluxSolar)) * 0.09) + this.syzygyStrength * 0.16;
      const tidalFreq = 0.92 + Math.min(0.36, sky.totalFluxSolar * 0.04);
      const dummy = this.tmpPendulumDummy;
      for (let i = 0; i < this.pendulumGates.length; i++) {
        const g = this.pendulumGates[i];
        const gatePhase = hashIndex(i, 41) * Math.PI * 2;
        const gateFreq = tidalFreq * (0.86 + hashIndex(i, 42) * 0.30);
        const gateAmp = tidalAmp * (0.80 + hashIndex(i, 43) * 0.40);
         const swing = Math.sin(sTime * gateFreq + gatePhase) * gateAmp * (1 + this.syzygyStrength * 0.22);
        const sinS = Math.sin(swing);
        const cosS = Math.cos(swing);

        // Two suspension cables (left/right at +/-0.11 X, center -1.575 along hanging vector)
        dummy.rotation.set(swing, 0, 0);
        dummy.scale.setScalar(g.scale);
        const wireY = g.y - 1.575 * g.scale * cosS;
        const wireZ = g.z - 1.575 * g.scale * sinS;
        dummy.position.set(g.x - 0.11 * g.scale, wireY, wireZ);
        dummy.updateMatrix();
        this.pendulumWiresInstanced.setMatrixAt(i * 2, dummy.matrix);
        dummy.position.set(g.x + 0.11 * g.scale, wireY, wireZ);
        dummy.updateMatrix();
        this.pendulumWiresInstanced.setMatrixAt(i * 2 + 1, dummy.matrix);

        // Heavy bronze bob at -3.15 along hanging vector
        dummy.position.set(g.x, g.y - 3.15 * g.scale * cosS, g.z - 3.15 * g.scale * sinS);
        dummy.updateMatrix();
        this.pendulumBobsInstanced.setMatrixAt(i, dummy.matrix);

        const dust = this.pendulumDustSprites[i];
        if (dust) {
          const centerLift = 1.0 - Math.min(1.0, Math.abs(swing) / Math.max(0.1, gateAmp));
          dust.position.set(g.x + 0.6 * centerLift, g.y - 4.15 * g.scale + 0.42 + centerLift * 0.18, g.z + sinS * 0.28);
          dust.scale.set(1.15 + centerLift * 1.05, 0.50 + centerLift * 0.40, 1);
          (dust.material as THREE.SpriteMaterial).opacity = 0.20 * centerLift;
        }
      }
      this.pendulumWiresInstanced.instanceMatrix.needsUpdate = true;
      this.pendulumBobsInstanced.instanceMatrix.needsUpdate = true;
    }

    let visibleSunCount = 0;
    for (let i = 0; i < sky.stars.length; i++) {
      const s = sky.stars[i];
      if (s && dirs[i].y > 0) {
        visibleSunCount++;
      }
    }
    syncSurfaceSkyConsequence(
      sky.equilibriumTempK,
      visibleSunCount,
      state.triplePlaying,
      state.testMode,
    );
  }

  onResize(dpr: number): void {
    this.trisolarisStarsMat.uniforms.uPixelRatio.value = Math.min(dpr, 2);
  }

  getDiagnostics(state: ObservatoryState): SceneDiagnostics {
    const sky = getLiveSimFrame(state.sim).sky;
    const sunCount = sky.stars.length;
    const eqTempK = sky.equilibriumTempK;
    const validEra =
      sky.era === "stable" ||
      sky.era === "scorching" ||
      sky.era === "frozen";
    const pendulumCount = this.pendulumGates.length;
    return {
      actId: this.actId,
      ready: !this.disposed && sunCount >= 2 && Number.isFinite(eqTempK),
      metrics: {
        era: sky.era,
        sunCount,
        equilibriumTempK: Number.isFinite(eqTempK) ? Math.round(eqTempK) : -1,
        pendulumCount,
        gaiaSkyLoaded: Boolean(this.trisolarisStarsMesh),
      },
      invariants: [
        {
          id: "surface.valid_era",
          ok: validEra,
          actual: sky.era,
          expected: "stable | scorching | frozen",
          severity: "error",
        },
        {
          id: "surface.sun_count",
          ok: sunCount >= 2,
          actual: sunCount,
          expected: ">= 2 visible suns tracked",
          severity: "error",
        },
        {
          id: "surface.finite_temp",
          ok: Number.isFinite(eqTempK) && eqTempK > 0,
          actual: Number.isFinite(eqTempK) ? Math.round(eqTempK) : -1,
          expected: "> 0 K",
          severity: "error",
        },
        {
          id: "surface.pendulums_present",
          ok: pendulumCount > 0,
          actual: pendulumCount,
          expected: "> 0 giant pendulums",
          severity: "error",
        },
      ],
    };
  }

  dispose(ctx: EngineContext): void {
    this.disposed = true;
    this.unsubGaia?.();
    this.unsubGaia = null;
    ctx.renderer.shadowMap.autoUpdate = true;
    if (this.shadowKeyLight.shadow.map) {
      this.shadowKeyLight.shadow.map.dispose();
      this.shadowKeyLight.shadow.map = null;
    }
    for (const light of this.surfaceSunLights) light.shadow.dispose();
    ctx.disposeTree(this.group);
  }
}
