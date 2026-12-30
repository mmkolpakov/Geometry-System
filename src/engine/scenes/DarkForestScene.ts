/**
 * Act 05 — Dark Forest, Broadcast Radiosphere & 18,657 Gaia DR3 Starfield.
 */

import * as THREE from "three";
import { ASTRO } from "../../domain/constants";
import { UI_STRINGS } from "../../content/uiStrings";
import { syncDarkForestConsequence } from "../../state/consequences/darkForest";
import type { LandmarkStar, ObservatoryState } from "../../state/observatoryStore";
import { PALETTE } from "../palette";
import {
  PHOTOID_DEBRIS_FRAGMENT,
  PHOTOID_DEBRIS_VERTEX,
  SHOCK_RING_FRAGMENT,
  SHOCK_RING_VERTEX,
  createWaveShellMaterial,
} from "../shaders";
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

const L1_CORE_LANDMARK_IDS = new Set([
  "alpha-cen-a",
  "sirius",
  "vega",
  "187j3x1-ref",
]);

export class DarkForestScene implements ISceneController {
  readonly actId = "dark-forest" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = getActCameraPreset("dark-forest");

  private radioSphereMesh: THREE.Mesh;
  private radioEquatorRing: THREE.Mesh;
  private radioPulseRings: THREE.Mesh[] = [];
  private redCoastSphereMesh: THREE.Mesh;
  private redCoastEquatorRing: THREE.Mesh;
  private gaiaField: THREE.Points | null = null;
  private landmarkMarkers = new Map<string, THREE.Mesh>();
  private landmarkStems: THREE.LineSegments | null = null;
  private landmarkSignature = "";
  private bh21BeaconGroup: THREE.Group;
  private bh21Pos = new THREE.Vector3();
  private dx3906BeaconGroup: THREE.Group;
  private dx3906Pos = new THREE.Vector3();
  private spellRemnantGroup: THREE.Group;
  private spellShockWaveRing: THREE.Mesh;
  private spellBeamLine: THREE.Line;
  private spellBeamPosAttr: THREE.BufferAttribute;
  private spellPulseSprite: THREE.Sprite;
  private proximaEchoRing: THREE.Mesh;
  private proximaEchoMat: THREE.MeshBasicMaterial;
  private tmpPos = new THREE.Vector3();
  private gaiaBaseColors: Float32Array | null = null;
  private lastGaiaSignalRadius = Number.NaN;

  constructor(ctx: EngineContext) {
    const sunBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 24, 16),
      ctx.createStarMaterial(ASTRO.SOLAR_TEFF_K),
    );
    sunBeacon.add(ctx.createCoronaSprite(ASTRO.SOLAR_TEFF_K, 5.2, 0.86));
    this.group.add(sunBeacon);

    for (const r of [10, 25, 50, 100]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 128; i++) {
        const a = (i / 128) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
      }
      this.group.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({
            color: r === 50 ? PALETTE.amber : PALETTE.cyan,
            transparent: true,
             opacity: r === 50 ? 0.3 : r === 100 ? 0.035 : 0.14,
          }),
        ),
      );
    }

    // 1936 Terrestrial TV/radio leakage outer shell (crisp FrontSide Fresnel silhouette, zero murky haze)
    this.radioSphereMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 32),
      createWaveShellMaterial("#70b8ff", 0.14, ctx.uGlobalTime),
    );
    this.group.add(this.radioSphereMesh);

    this.radioEquatorRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.003, 8, 128),
      new THREE.MeshBasicMaterial({
        color: "#70b8ff",
        transparent: true,
        opacity: 0.24,
      }),
    );
    this.radioEquatorRing.rotation.x = Math.PI / 2;
    this.group.add(this.radioEquatorRing);
    for (let i = 0; i < 3; i++) {
      const pulse = new THREE.Mesh(
        new THREE.TorusGeometry(1, 0.0028, 8, 128),
        new THREE.MeshBasicMaterial({
          color: 0xffd27a,
          transparent: true,
          opacity: 0.36,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      pulse.rotation.x = Math.PI / 2;
      this.radioPulseRings.push(pulse);
      this.group.add(pulse);
    }

    // 1971 Red Coast Observatory solar-amplified transmission shell (inner warm amber FrontSide silhouette)
    this.redCoastSphereMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 40, 28),
      createWaveShellMaterial("#ffae4a", 0.14, ctx.uGlobalTime),
    );
    this.redCoastEquatorRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.004, 8, 128),
      new THREE.MeshBasicMaterial({
        color: PALETTE.amber,
        transparent: true,
        opacity: 0.30,
      }),
    );
    this.redCoastEquatorRing.rotation.x = Math.PI / 2;
    this.group.add(this.redCoastSphereMesh, this.redCoastEquatorRing);

    // Gaia DR4 (Dec 2, 2026) directional outer-shell beacon toward Gaia BH21 in Fornax (~650 ly; RA 42°, Dec −31°)
    const raRad = THREE.MathUtils.degToRad(42);
    const decRad = THREE.MathUtils.degToRad(-31);
    const rShell = 112;
    this.bh21Pos.set(
      rShell * Math.cos(decRad) * Math.cos(raRad),
      rShell * Math.sin(decRad),
      -rShell * Math.cos(decRad) * Math.sin(raRad),
    );
    this.bh21BeaconGroup = new THREE.Group();
    const bhCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x05070c }),
    );
    bhCore.position.copy(this.bh21Pos);
    const bhRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.06, 10, 48),
      new THREE.MeshBasicMaterial({
        color: PALETTE.violet,
        transparent: true,
        opacity: 0.85,
      }),
    );
    bhRing.position.copy(this.bh21Pos);
    bhRing.lookAt(0, 0, 0);
    const rayGeo = new THREE.BufferGeometry().setFromPoints([
      this.bh21Pos.clone().multiplyScalar(0.84),
      this.bh21Pos,
    ]);
    const bhRay = new THREE.Line(
      rayGeo,
      new THREE.LineBasicMaterial({
        color: PALETTE.violet,
        transparent: true,
        opacity: 0.42,
      }),
    );
    const bhStem = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        this.bh21Pos.clone(),
        new THREE.Vector3(this.bh21Pos.x, 0, this.bh21Pos.z),
      ]),
      new THREE.LineBasicMaterial({
        color: PALETTE.violet,
        transparent: true,
        opacity: 0.22,
      }),
    );
    const bhFoot = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.72, 24),
      new THREE.MeshBasicMaterial({
        color: PALETTE.violet,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    bhFoot.rotation.x = -Math.PI / 2;
    bhFoot.position.set(this.bh21Pos.x, 0, this.bh21Pos.z);
    this.bh21BeaconGroup.add(bhCore, bhRing, bhRay, bhStem, bhFoot);
    this.bh21BeaconGroup.visible = false;
    this.group.add(this.bh21BeaconGroup);

    // Persistent Cosmic Memory: subtle warm-amber Return Echo around Proxima Centauri once Red Coast transmits
    this.proximaEchoMat = new THREE.MeshBasicMaterial({
      color: "#f2c672",
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.proximaEchoRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.32, 48),
      this.proximaEchoMat,
    );
    this.proximaEchoRing.rotation.x = -Math.PI / 2;
    this.proximaEchoRing.visible = false;
    this.group.add(this.proximaEchoRing);

    // Book III DX3906 (Planet Blue / Cheng Xin's star at 286.5 ly) outer-shell directional beacon in clean upper-right quadrant
    const dxRa = THREE.MathUtils.degToRad(68);
    const dxDec = THREE.MathUtils.degToRad(26);
    const dxR = 108;
    this.dx3906Pos.set(
      dxR * Math.cos(dxDec) * Math.cos(dxRa),
      dxR * Math.sin(dxDec),
      -dxR * Math.cos(dxDec) * Math.sin(dxRa),
    );
    this.dx3906BeaconGroup = new THREE.Group();
    const dxCore = new THREE.Mesh(
      ctx.assets.sphereLow,
      ctx.createStarMaterial(6800),
    );
    dxCore.scale.setScalar(0.82);
    dxCore.position.copy(this.dx3906Pos);
    const dxCorona = ctx.createCoronaSprite(6800, 5.4, 0.78);
    dxCore.add(dxCorona);
    const dxRay = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        this.dx3906Pos.clone().multiplyScalar(0.84),
        this.dx3906Pos,
      ]),
      new THREE.LineBasicMaterial({ color: PALETTE.amber, transparent: true, opacity: 0.46 }),
    );
    const dxStem = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        this.dx3906Pos.clone(),
        new THREE.Vector3(this.dx3906Pos.x, 0, this.dx3906Pos.z),
      ]),
      new THREE.LineBasicMaterial({
        color: PALETTE.amber,
        transparent: true,
        opacity: 0.22,
      }),
    );
    const dxFoot = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.72, 24),
      new THREE.MeshBasicMaterial({
        color: PALETTE.amber,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    dxFoot.rotation.x = -Math.PI / 2;
    dxFoot.position.set(this.dx3906Pos.x, 0, this.dx3906Pos.z);
    this.dx3906BeaconGroup.add(dxCore, dxRay, dxStem, dxFoot);
    this.dx3906BeaconGroup.visible = false;
    this.group.add(this.dx3906BeaconGroup);

    // Post-spell shattered supernova remnant around destroyed 187J3X1 once radio sphere >= 2114
    this.spellRemnantGroup = new THREE.Group();
    const remShell = new THREE.Mesh(
      new THREE.SphereGeometry(1.18, 28, 20),
      new THREE.ShaderMaterial({
        vertexShader: PHOTOID_DEBRIS_VERTEX,
        fragmentShader: PHOTOID_DEBRIS_FRAGMENT,
        uniforms: {
          uTime: ctx.uGlobalTime,
          uOpacity: { value: 0.72 },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.spellShockWaveRing = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.65, 56),
      new THREE.ShaderMaterial({
        vertexShader: SHOCK_RING_VERTEX,
        fragmentShader: SHOCK_RING_FRAGMENT,
        uniforms: {
          uOpacity: { value: 0.55 },
          uColor: { value: new THREE.Color(1.35, 0.65, 0.28) },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.spellShockWaveRing.rotation.x = Math.PI / 2;
    const remGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: ctx.assets.coronaTex,
        color: "#ff7242",
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    remGlow.scale.setScalar(3.4);
    this.spellRemnantGroup.add(remShell, this.spellShockWaveRing, remGlow);
    this.spellRemnantGroup.visible = false;
    this.group.add(this.spellRemnantGroup);

    // Book II Luo Ji directed Spell 187J3X1 broadcast beam from Sol (0,0,0) -> 187J3X1
    const beamGeo = new THREE.BufferGeometry();
    this.spellBeamPosAttr = new THREE.BufferAttribute(new Float32Array(6), 3);
    this.spellBeamPosAttr.setUsage(THREE.DynamicDrawUsage);
    beamGeo.setAttribute("position", this.spellBeamPosAttr);
    this.spellBeamLine = new THREE.Line(
      beamGeo,
      new THREE.LineBasicMaterial({
        color: "#ff8c42",
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.spellBeamLine.frustumCulled = false;
    this.spellBeamLine.visible = false;
    this.spellPulseSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: ctx.assets.coronaTex,
        color: "#ffbe68",
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.spellPulseSprite.scale.setScalar(2.4);
    this.spellPulseSprite.visible = false;
    this.group.add(this.spellBeamLine, this.spellPulseSprite);
  }

  getEnvironment(): ActEnvironmentConfig {
    return getActEnvironmentBase("dark-forest");
  }

  onEnter(ctx: EngineContext, state: ObservatoryState): void {
    this.syncLandmarks(state.landmarks, ctx);
    const showRadio = state.radioYear > 1936;
    this.radioSphereMesh.visible = showRadio;
    this.radioEquatorRing.visible = showRadio;
    if (showRadio) {
      const r = state.radioYear - 1936;
      this.radioSphereMesh.scale.setScalar(r);
      this.radioEquatorRing.scale.setScalar(r);
    }
    const redCoastRadius = state.radioYear - 1971;
    const showRedCoast = redCoastRadius > 0.25;
    this.redCoastSphereMesh.visible = showRedCoast;
    this.redCoastEquatorRing.visible = showRedCoast;
    if (showRedCoast) {
      this.redCoastSphereMesh.scale.setScalar(redCoastRadius);
      this.redCoastEquatorRing.scale.setScalar(redCoastRadius);
    }
    this.spellBeamLine.visible = false;
    this.spellPulseSprite.visible = false;
    this.spellRemnantGroup.visible = false;
    this.spellRemnantGroup.rotation.z = 0;
    const spellTargetOnEnter = this.landmarkMarkers.get("187j3x1-ref");
    if (spellTargetOnEnter) spellTargetOnEnter.visible = true;
    this.bh21BeaconGroup.visible = false;
    this.dx3906BeaconGroup.visible = false;
  }

  onGaiaLoaded(points: THREE.Points): void {
    this.attachGaiaPoints(points);
  }

  onResize(dpr: number): void {
    this.setPixelRatio(dpr);
  }

  attachGaiaPoints(points: THREE.Points): void {
    this.gaiaField = points;
    const colors = points.geometry.getAttribute("aColor") as THREE.BufferAttribute | undefined;
    if (colors) this.gaiaBaseColors = Float32Array.from(colors.array as ArrayLike<number>);
    const uScale = (points.material as THREE.ShaderMaterial).uniforms?.uScale;
    if (uScale && typeof uScale.value === "number" && !points.userData.darkForestScaled) {
      points.userData.darkForestScaled = true;
      uScale.value *= 0.78;
    }
    this.group.add(points);
    this.updateGaiaSignal(90);
  }

  private updateGaiaSignal(radius: number): void {
    if (!this.gaiaField || !this.gaiaBaseColors || Math.abs(radius - this.lastGaiaSignalRadius) < 0.25) return;
    const positions = this.gaiaField.geometry.getAttribute("position") as THREE.BufferAttribute;
    const colors = this.gaiaField.geometry.getAttribute("aColor") as THREE.BufferAttribute;
    const base = this.gaiaBaseColors;
    const active = THREE.MathUtils.clamp(radius, 0, 130);
    for (let i = 0; i < positions.count; i++) {
      const d = Math.hypot(positions.getX(i), positions.getY(i), positions.getZ(i));
      const reached = d <= active;
      const r = base[3 * i];
      const g = base[3 * i + 1];
      const b = base[3 * i + 2];
      colors.setXYZ(i, reached ? r * 1.05 + 0.42 : r * 0.28 + 0.015, reached ? g * 0.82 + 0.18 : g * 0.34 + 0.025, reached ? b * 0.38 + 0.025 : b * 0.56 + 0.08);
    }
    colors.needsUpdate = true;
    this.lastGaiaSignalRadius = radius;
  }

  setPixelRatio(dpr: number): void {
    if (this.gaiaField) {
      (this.gaiaField.material as THREE.ShaderMaterial).uniforms.uPixelRatio.value = dpr;
    }
  }

  private syncLandmarks(landmarks: LandmarkStar[], ctx: EngineContext): void {
    const activeIds = new Set(landmarks.map((lm) => lm.id));
    for (const [id, marker] of this.landmarkMarkers) {
      if (!activeIds.has(id)) {
        this.group.remove(marker);
        marker.traverse((obj) => {
          const renderable = obj as THREE.Mesh;
          if (renderable.geometry) renderable.geometry.dispose();
          const material = renderable.material as THREE.Material | THREE.Material[] | undefined;
          if (Array.isArray(material)) {
            for (const mat of material) mat.dispose();
          } else {
            material?.dispose();
          }
        });
        this.landmarkMarkers.delete(id);
      }
    }

    const nextSignature = landmarks
      .map((lm) => `${lm.id}:${lm.position.join(",")}:${lm.tempK}:${lm.highlight}:${lm.fictionalMarker}`)
      .join("|");
    const landmarksChanged = nextSignature !== this.landmarkSignature;
    this.landmarkSignature = nextSignature;
    const stemVerts: number[] = [];

    for (const lm of landmarks) {
      const markerSignature = `${lm.position.join(",")}:${lm.tempK}:${lm.highlight}:${lm.fictionalMarker}`;
      const existing = this.landmarkMarkers.get(lm.id);
      if (existing?.userData.landmarkSignature === markerSignature) {
        if (lm.highlight) {
          const xOff = lm.id === "alpha-cen-b" ? 0.26 : lm.id === "proxima-cen" ? -0.18 : 0;
          stemVerts.push(
            lm.position[0] + xOff,
            lm.position[1],
            lm.position[2],
            lm.position[0] + xOff,
            0,
            lm.position[2],
          );
        }
        continue;
      }
      if (existing) {
        this.group.remove(existing);
        existing.traverse((obj) => {
          const renderable = obj as THREE.Mesh;
          if (renderable.geometry) renderable.geometry.dispose();
          const material = renderable.material as THREE.Material | THREE.Material[] | undefined;
          if (Array.isArray(material)) {
            for (const mat of material) mat.dispose();
          } else {
            material?.dispose();
          }
        });
        this.landmarkMarkers.delete(lm.id);
      }
      const radius = lm.fictionalMarker ? 0.28 : lm.highlight ? 0.22 : 0.14;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 24, 16),
        ctx.createStarMaterial(lm.tempK),
      );
      const xOff = lm.id === "alpha-cen-b" ? 0.26 : lm.id === "proxima-cen" ? -0.18 : 0;
      mesh.position.set(lm.position[0] + xOff, lm.position[1], lm.position[2]);
      mesh.userData = { landmarkId: lm.id, landmarkSignature: markerSignature };
      mesh.add(
        ctx.createCoronaSprite(
          lm.tempK,
          lm.fictionalMarker ? 2.4 : 1.9,
          lm.fictionalMarker ? 0.62 : 0.52,
        ),
      );
      if (lm.fictionalMarker) {
        const reticle = new THREE.Mesh(
          new THREE.RingGeometry(radius * 1.65, radius * 1.88, 40),
          new THREE.MeshBasicMaterial({
            color: PALETTE.amber,
            transparent: true,
            opacity: 0.52,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        reticle.rotation.x = -Math.PI / 2;
        mesh.add(reticle);
      }
      this.group.add(mesh);
      this.landmarkMarkers.set(lm.id, mesh);

      if (lm.highlight) {
        stemVerts.push(
          lm.position[0] + xOff,
          lm.position[1],
          lm.position[2],
          lm.position[0] + xOff,
          0,
          lm.position[2],
        );
      }
    }

    if (landmarksChanged) {
      if (this.landmarkStems) {
        this.group.remove(this.landmarkStems);
        this.landmarkStems.geometry.dispose();
        (this.landmarkStems.material as THREE.Material).dispose();
        this.landmarkStems = null;
      }
    }
    if (landmarksChanged && stemVerts.length > 0) {
      const sGeo = new THREE.BufferGeometry();
      sGeo.setAttribute("position", new THREE.Float32BufferAttribute(stemVerts, 3));
      this.landmarkStems = new THREE.LineSegments(
        sGeo,
        new THREE.LineBasicMaterial({
          color: PALETTE.cyan,
          transparent: true,
          opacity: 0.25,
        }),
      );
      this.group.add(this.landmarkStems);
    }
  }

  onPick(
    raycaster: THREE.Raycaster,
    state: ObservatoryState,
    ctx: EngineContext,
  ): boolean {
    const targets = Array.from(this.landmarkMarkers.values());
    const hits = raycaster.intersectObjects(targets, false);
    const lmId = hits[0]?.object.userData?.landmarkId as string | undefined;
    if (!lmId) return false;
    state.patch({ selectedLandmarkId: lmId });
    ctx.flyToPoint(hits[0].object.position, 14.0);
    return true;
  }

  onFlyToSelected(state: ObservatoryState, ctx: EngineContext): void {
    this.syncLandmarks(state.landmarks, ctx);
    const m = this.landmarkMarkers.get(state.selectedLandmarkId);
    if (m) ctx.flyToPoint(m.position, 14.0);
  }

  update(
    dt: number,
    _elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    this.syncLandmarks(state.landmarks, ctx);
    const showRadio = state.radioYear > 1936;
    this.radioSphereMesh.visible = showRadio;
    this.radioEquatorRing.visible = showRadio;
    if (showRadio) {
      const radioRadius = state.radioYear - 1936;
      this.radioSphereMesh.scale.setScalar(radioRadius);
      this.radioEquatorRing.scale.setScalar(radioRadius);
      this.updateGaiaSignal(radioRadius);
      const pulseTime = (_elapsed * 0.34) % 1;
      this.radioPulseRings.forEach((ring, i) => {
        const phase = (pulseTime + i / this.radioPulseRings.length) % 1;
        ring.visible = phase < 0.98;
        ring.scale.setScalar(Math.max(0.5, radioRadius * (0.08 + phase * 0.92)));
        (ring.material as THREE.MeshBasicMaterial).opacity = 0.34 * (1 - phase) * (1 - phase) + 0.04;
      });
    } else {
      this.radioPulseRings.forEach((ring) => { ring.visible = false; });
    }

    const redCoastRadius = state.radioYear - 1971;
    const showRedCoast = redCoastRadius > 0.25;
    this.redCoastSphereMesh.visible = showRedCoast;
    this.redCoastEquatorRing.visible = showRedCoast;
    if (showRedCoast) {
      this.redCoastSphereMesh.scale.setScalar(redCoastRadius);
      this.redCoastEquatorRing.scale.setScalar(redCoastRadius);
    }

    // Relativistic causality & Book II chronology: Luo Ji broadcasts 187J3X1 (49.5 ly) in ~2015.
    // Outbound wave arrives at 49.5 ly (~2064.5); minimum causal round-trip observation at Earth is >= 2114 (canon ~2194).
    const spellTarget = this.landmarkMarkers.get("187j3x1-ref");
    if (spellTarget && state.radioYear >= 2015) {
      const spellTravel = THREE.MathUtils.clamp((state.radioYear - 2015) / 49.5, 0.04, 1.0);
      this.spellBeamLine.visible = true;
      this.spellBeamPosAttr.setXYZ(0, 0, 0, 0);
      this.spellBeamPosAttr.setXYZ(
        1,
        spellTarget.position.x * spellTravel,
        spellTarget.position.y * spellTravel,
        spellTarget.position.z * spellTravel,
      );
      this.spellBeamPosAttr.needsUpdate = true;

      this.spellPulseSprite.visible = spellTravel < 0.995;
      if (this.spellPulseSprite.visible) {
        const pulseFrac = ((_elapsed * 0.28) % 1) * spellTravel;
        this.spellPulseSprite.position.copy(spellTarget.position).multiplyScalar(pulseFrac);
      }
    } else {
      this.spellBeamLine.visible = false;
      this.spellPulseSprite.visible = false;
    }

    // The returned remnant is causally observable only from the 2114 radio year onward.
    // Stored Photoid memory alone must not make it appear in the 2026 scene.
    if (spellTarget && state.radioYear >= 2114) {
      spellTarget.visible = false;
      this.spellRemnantGroup.visible = true;
      this.spellRemnantGroup.position.copy(spellTarget.position);
      this.spellRemnantGroup.rotation.z += dt * 0.48;
      const shockCycle = (_elapsed * 0.55) % 1;
      this.spellShockWaveRing.scale.setScalar(0.85 + shockCycle * 1.9);
      const shockMat = this.spellShockWaveRing.material;
      if (shockMat instanceof THREE.ShaderMaterial && shockMat.uniforms.uOpacity) {
        shockMat.uniforms.uOpacity.value = Math.sin(shockCycle * Math.PI) * 0.62;
      }
    } else {
      if (spellTarget) spellTarget.visible = true;
      this.spellRemnantGroup.visible = false;
    }

    const proximaMarker =
      this.landmarkMarkers.get("proxima-cen") ?? this.landmarkMarkers.get("alpha-cen-a");
    const redCoastEchoActive =
      !state.testMode && state.cosmicMemory.redCoastTransmitted && Boolean(proximaMarker);
    this.proximaEchoRing.visible = redCoastEchoActive;
    if (redCoastEchoActive && proximaMarker) {
      this.proximaEchoRing.position.copy(proximaMarker.position);
      const echoPulse = 0.5 + 0.5 * Math.sin(_elapsed * 1.35);
      this.proximaEchoRing.scale.setScalar(0.88 + echoPulse * 0.42);
      this.proximaEchoMat.opacity = 0.22 + echoPulse * 0.30;
    }

    syncDarkForestConsequence(
      state.radioYear,
      state.catalogMeta?.starCount ?? 0,
      state.catalogMeta?.exoplanetCount ?? 0,
      state.testMode,
    );

    this.bh21BeaconGroup.visible = state.depth !== "L1";
    this.dx3906BeaconGroup.visible = state.depth !== "L1";
    const unitLy = UI_STRINGS[state.locale].units.ly;

    this.tmpPos.set(0, 1.35, 0);
    const scrOrigin = ctx.projectToScreen(this.tmpPos);
    labelsOut.push({
      id: "df-sun-earth",
      text: UI_STRINGS[state.locale].sceneLabels.sunEarthOrigin,
      subtext: `0.0 ${unitLy}`,
      x: scrOrigin.x,
      y: scrOrigin.y,
      visible: scrOrigin.visible,
      accent: true,
      priority: 100,
    });

    for (const lm of state.landmarks) {
      if (state.depth === "L1") {
        if (!L1_CORE_LANDMARK_IDS.has(lm.id) && lm.id !== state.selectedLandmarkId) {
          continue;
        }
      } else if (!lm.highlight && lm.id !== state.selectedLandmarkId) {
        continue;
      }
      const xOff = lm.id === "alpha-cen-b" ? 0.26 : lm.id === "proxima-cen" ? -0.18 : 0;
      this.tmpPos.set(lm.position[0] + xOff, lm.position[1] + 1.15, lm.position[2]);
      const scr = ctx.projectToScreen(this.tmpPos);
      const labelText =
        lm.id === "alpha-cen-a"
          ? UI_STRINGS[state.locale].archAudit.alphaCenA
          : lm.name[state.locale];
      labelsOut.push({
        id: `lm-${lm.id}`,
        text: labelText,
        subtext: `${lm.distLy.toFixed(1)} ${unitLy}`,
        x: scr.x,
        y: scr.y,
        visible: scr.visible,
        accent: lm.id === state.selectedLandmarkId || Boolean(lm.fictionalMarker),
        priority: lm.id === state.selectedLandmarkId ? 100 : Boolean(lm.fictionalMarker) ? 92 : 86,
      });
    }

    if (state.depth !== "L1") {
      this.tmpPos.copy(this.bh21Pos).setY(this.bh21Pos.y + 1.8);
      const scrBh = ctx.projectToScreen(this.tmpPos);
      labelsOut.push({
        id: "gaia-bh21-beacon",
        text: UI_STRINGS[state.locale].gaiaBh21Beacon,
        x: scrBh.x,
        y: scrBh.y,
        visible: scrBh.visible,
        accent: false,
        priority: 70,
      });

      this.tmpPos.copy(this.dx3906Pos).setY(this.dx3906Pos.y + 1.8);
      const scrDx = ctx.projectToScreen(this.tmpPos);
      labelsOut.push({
        id: "dx3906-beacon",
        text: `→ DX3906 · 286.5 ${unitLy}`,
        x: scrDx.x,
        y: scrDx.y,
        visible: scrDx.visible,
        accent: true,
        priority: 92,
      });
    }
  }

  getDiagnostics(state: ObservatoryState): SceneDiagnostics {
    const landmarkCount = this.landmarkMarkers.size;
    const gaiaStarCount = this.gaiaField
      ? (this.gaiaField.geometry.attributes.position?.count ?? 0)
      : 0;
    const radioFinite = Number.isFinite(state.radioYear) && state.radioYear >= 1900;
    return {
      actId: this.actId,
      ready: radioFinite && (landmarkCount > 0 || state.landmarks.length === 0),
      metrics: {
        landmarkCount,
        storeLandmarks: state.landmarks.length,
        gaiaStarCount,
        radioYear: state.radioYear,
        selectedLandmarkId: state.selectedLandmarkId,
        memoryRedCoastEcho: this.proximaEchoRing.visible,
        memoryPhotoidScar: !state.testMode && state.cosmicMemory.photoidStarShattered,
      },
      invariants: [
        {
          id: "darkforest.radio_year_finite",
          ok: radioFinite,
          actual: state.radioYear,
          expected: "finite year >= 1900",
          severity: "error",
        },
        {
          id: "darkforest.landmarks_synced",
          ok: state.landmarks.length === 0 || landmarkCount === state.landmarks.length,
          actual: landmarkCount,
          expected: `=== ${state.landmarks.length} store landmarks`,
          severity: "error",
        },
        {
          id: "darkforest.gaia_loaded",
          ok: gaiaStarCount > 0,
          actual: gaiaStarCount,
          expected: "> 0 Gaia DR3 stars",
          severity: "warn",
        },
      ],
    };
  }

  dispose(ctx: EngineContext): void {
    ctx.disposeTree(this.group);
  }
}
