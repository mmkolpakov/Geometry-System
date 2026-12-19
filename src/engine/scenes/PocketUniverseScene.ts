/**
 * Act 09 — Pocket Universe 647 & Morris–Thorne Wormhole:
 * Analytical Flamm Paraboloid (seam-free analytical normals & mass-fate coupled sheet)
 * + Real Null-Geodesic 3D Ray-Marched Wormhole Portal.
 */

import * as THREE from "three";
import { UI_STRINGS } from "../../content/uiStrings";
import {
  evaluatePocketMassLedger,
  morrisThorneEmbeddingZ,
} from "../../domain/sagaPhysics";
import type { ObservatoryState } from "../../state/observatoryStore";
import { PALETTE } from "../palette";
import {
  createWaveShellMaterial,
  WORMHOLE_PORTAL_FRAGMENT,
  WORMHOLE_PORTAL_VERTEX,
} from "../shaders";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  ScreenLabel,
} from "../types";

const RADIAL_SEGS = 28;
const ANGULAR_SEGS = 52;
const RINGS = RADIAL_SEGS * 2 + 1;
const VERT_COUNT = RINGS * (ANGULAR_SEGS + 1);

export class PocketUniverseScene implements ISceneController {
  readonly actId = "pocket-universe" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = {
    pos: [5.4, 3.0, 7.4],
    target: [0, -0.35, 0],
    fov: 44,
    near: 0.1,
    far: 1400,
    minDistance: 0.25,
    maxDistance: 85,
  };

  private throatSolid: THREE.Mesh;
  private throatWire: THREE.LineSegments;
  private portalSphere: THREE.Mesh;
  private portalMat: THREE.ShaderMaterial;
  private einsteinRing: THREE.Mesh;
  private pocketCoreGroup = new THREE.Group();
  private matterStream: THREE.Points;
  private ecoGroup: THREE.Group;
  private ecoFishPivot: THREE.Group;
  private ecoWorldPos = new THREE.Vector3();
  private lastThroat = -1;
  private lastFateRecollapse: boolean | null = null;
  private streamPhase = 0;
  private readonly rMax = 2.75;

  constructor(ctx: EngineContext) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(VERT_COUNT * 3);
    const norm = new Float32Array(VERT_COUNT * 3);
    const cols = new Float32Array(VERT_COUNT * 3);
    const indices: number[] = [];

    const stride = ANGULAR_SEGS + 1;
    for (let ir = 0; ir < RINGS - 1; ir++) {
      for (let ia = 0; ia < ANGULAR_SEGS; ia++) {
        const a = ir * stride + ia;
        const b = a + stride;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(norm, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    geo.setIndex(indices);

    this.throatSolid = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.48,
        metalness: 0.22,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const wireVertCount = ((RINGS - 1) * ANGULAR_SEGS + RINGS * ANGULAR_SEGS) * 2;
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(wireVertCount * 3), 3),
    );
    this.throatWire = new THREE.LineSegments(
      wireGeo,
      new THREE.LineBasicMaterial({
        color: "#8bc9e0",
        transparent: true,
        opacity: 0.08,
        depthWrite: false,
      }),
    );
    this.group.add(this.throatSolid, this.throatWire);

    this.portalMat = new THREE.ShaderMaterial({
      vertexShader: WORMHOLE_PORTAL_VERTEX,
      fragmentShader: WORMHOLE_PORTAL_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uThroatB0: { value: 0.55 },
        uRecollapse: { value: 1.0 },
        uPortalCenter: { value: new THREE.Vector3(0, 0, 0) },
        uStarEnvMap: { value: ctx.assets.milkyWayTex },
        uHasStarEnv: { value: ctx.assets.milkyWayTex.image ? 1 : 0 },
      },
      transparent: true,
      depthWrite: false,
    });
    this.portalSphere = new THREE.Mesh(
      new THREE.SphereGeometry(1, 96, 64),
      this.portalMat,
    );
    this.portalSphere.visible = false;
    this.group.add(this.portalSphere);

    this.einsteinRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.018, 12, 72),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.05, 0.48) }),
    );
    this.einsteinRing.rotation.x = Math.PI / 2;
    this.group.add(this.einsteinRing);

    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 24, 16),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.55, 1.15, 0.58) }),
    );
    const armCount = 360;
    const armPos = new Float32Array(armCount * 3);
    const armCol = new Float32Array(armCount * 3);
    const cArmA = new THREE.Color("#f0c06d");
    const cArmB = new THREE.Color("#7ac8e3");
    const cTmp = new THREE.Color();
    for (let i = 0; i < armCount; i++) {
      const arm = i % 2;
      const rad = 0.12 + Math.pow(i / armCount, 0.72) * 0.58;
      const theta = arm * Math.PI + rad * 5.2 + Math.sin(i * 1.7) * 0.25;
      armPos[3 * i] = Math.cos(theta) * rad;
      armPos[3 * i + 1] = Math.cos(i * 3.1) * 0.04 * (1 - rad);
      armPos[3 * i + 2] = Math.sin(theta) * rad;
      cTmp.copy(cArmA).lerp(cArmB, Math.min(1, rad / 0.7));
      armCol[3 * i] = cTmp.r;
      armCol[3 * i + 1] = cTmp.g;
      armCol[3 * i + 2] = cTmp.b;
    }
    const armGeo = new THREE.BufferGeometry();
    armGeo.setAttribute("position", new THREE.BufferAttribute(armPos, 3));
    armGeo.setAttribute("color", new THREE.BufferAttribute(armCol, 3));
    const spiralCluster = new THREE.Points(
      armGeo,
      new THREE.PointsMaterial({
        vertexColors: true,
        map: ctx.assets.coronaTex,
        size: 0.085,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const shell = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.74, 2),
      createWaveShellMaterial(new THREE.Color(0.42, 0.85, 1.15), 0.14),
    );

    this.ecoGroup = new THREE.Group();
    this.ecoGroup.position.set(0.24, 0.08, 0.14);
    this.ecoGroup.scale.setScalar(0.82);
    // Book III canonical 5-kg sealed glass aquatic ecosphere (enlarged for crisp legibility beside Portal 647)
    const ecoShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 28, 18),
      new THREE.MeshPhysicalMaterial({
        color: "#dff6ff",
        transparent: true,
        opacity: 0.28,
        roughness: 0.04,
        clearcoat: 1.0,
        metalness: 0.08,
        envMap: ctx.assets.envMap,
      }),
    );
    const ecoLight = new THREE.PointLight("#ffe4aa", 0.65, 1.8, 1.2);
    const waterBody = new THREE.Mesh(
      new THREE.SphereGeometry(0.235, 24, 16, 0, Math.PI * 2, Math.PI * 0.32, Math.PI * 0.68),
      new THREE.MeshPhysicalMaterial({
        color: "#4ebde0",
        transparent: true,
        opacity: 0.38,
        roughness: 0.08,
      }),
    );
    const pebbleBed = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 16, 8, 0, Math.PI * 2, Math.PI * 0.68, Math.PI * 0.32),
      new THREE.MeshStandardMaterial({ color: "#4e4842", roughness: 0.92 }),
    );
    const frondMat = new THREE.MeshStandardMaterial({
      color: "#46c26e",
      emissive: "#1a562d",
      emissiveIntensity: 0.52,
      roughness: 0.65,
    });
    const frondA = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.145, 6), frondMat);
    frondA.position.set(-0.045, -0.04, 0.025);
    frondA.rotation.z = 0.14;
    const frondB = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.125, 6), frondMat);
    frondB.position.set(0.032, -0.048, -0.03);
    frondB.rotation.z = -0.18;

    this.ecoFishPivot = new THREE.Group();
    const fishBody = new THREE.Mesh(
      new THREE.ConeGeometry(0.022, 0.068, 8),
      new THREE.MeshStandardMaterial({
        color: "#ffcc55",
        emissive: "#d47218",
        emissiveIntensity: 0.72,
        roughness: 0.3,
      }),
    );
    fishBody.rotation.z = -Math.PI / 2;
    fishBody.position.set(0.092, -0.022, 0);
    this.ecoFishPivot.add(fishBody);

    this.ecoGroup.add(ecoLight, ecoShell, waterBody, pebbleBed, frondA, frondB, this.ecoFishPivot);

    this.pocketCoreGroup.add(bulb, spiralCluster, shell);
    this.group.add(this.pocketCoreGroup, this.ecoGroup);

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(240 * 3), 3));
    this.matterStream = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        color: new THREE.Color(1.55, 1.18, 0.62),
        map: ctx.assets.coronaTex,
        size: 0.15,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.group.add(this.matterStream);

    this.updateSheetColors(true);
    this.updateThroatInPlace(0.55);
  }

  getEnvironment(): ActEnvironmentConfig {
    return {
      selfLit: false,
      ambientIntensity: 0.12,
      keyIntensity: 0.95,
      environmentIntensity: 0.28,
      showAmbientStars: true,
      showMilkyWay: true,
      bloomStrength: 0.34,
      bloomThreshold: 1.16,
      toneMappingExposure: 0.90,
      shadowMapEnabled: false,
      fog: null,
    };
  }

  private updateSheetColors(recollapsePreserved: boolean): void {
    const colAttr = this.throatSolid.geometry.attributes.color as THREE.BufferAttribute;
    const cUpper = new THREE.Color(recollapsePreserved ? "#56d4ef" : "#3a6592");
    const cThroat = new THREE.Color("#d0eaf5");
    const cLower = new THREE.Color(PALETTE.amber);
    const cTmp = new THREE.Color();

    let vIdx = 0;
    for (let ir = 0; ir < RINGS; ir++) {
      const signed = (ir - RADIAL_SEGS) / RADIAL_SEGS;
      const t = Math.abs(signed);
      cTmp.copy(cThroat).lerp(signed >= 0 ? cUpper : cLower, t);
      for (let ia = 0; ia <= ANGULAR_SEGS; ia++) {
        colAttr.setXYZ(vIdx++, cTmp.r, cTmp.g, cTmp.b);
      }
    }
    colAttr.needsUpdate = true;
    (this.throatWire.material as THREE.LineBasicMaterial).color.set(
      recollapsePreserved ? "#8bc9e0" : "#5a7fa8",
    );
  }

  private updateThroatInPlace(b0: number): void {
    const geo = this.throatSolid.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const norm = geo.attributes.normal as THREE.BufferAttribute;
    const drCoeff = 2 * (this.rMax - b0);
    const dyCoeff = 2 * Math.sqrt(Math.max(1e-5, b0 * (this.rMax - b0)));

    let idx = 0;
    for (let ir = 0; ir < RINGS; ir++) {
      const s = (ir - RADIAL_SEGS) / RADIAL_SEGS;
      const t = Math.abs(s);
      const r = b0 + (this.rMax - b0) * t * t;
      const y = (s >= 0 ? 1 : -1) * morrisThorneEmbeddingZ(r, b0);

      // Analytic Flamm paraboloid meridian normal without singularity at s = 0
      const drDs = drCoeff * t;
      const dyDs = dyCoeff;
      const signS = s >= 0 ? 1 : -1;
      const nLen = Math.max(1e-6, Math.hypot(dyDs, drDs));
      const nr = -signS * (dyDs / nLen);
      const ny = drDs / nLen;

      for (let ia = 0; ia <= ANGULAR_SEGS; ia++) {
        const a = (ia / ANGULAR_SEGS) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        pos.setXYZ(idx, ca * r, y, sa * r);
        norm.setXYZ(idx, ca * nr, ny, sa * nr);
        idx++;
      }
    }
    pos.needsUpdate = true;
    norm.needsUpdate = true;
    geo.computeBoundingSphere();

    const wirePos = this.throatWire.geometry.attributes.position as THREE.BufferAttribute;
    const stride = ANGULAR_SEGS + 1;
    let wIdx = 0;
    const pushSeg = (ia: number, ib: number) => {
      wirePos.setXYZ(wIdx++, pos.getX(ia), pos.getY(ia), pos.getZ(ia));
      wirePos.setXYZ(wIdx++, pos.getX(ib), pos.getY(ib), pos.getZ(ib));
    };
    for (let ir = 0; ir < RINGS; ir++) {
      for (let ia = 0; ia < ANGULAR_SEGS; ia++) {
        const a = ir * stride + ia;
        pushSeg(a, a + 1);
        if (ir < RINGS - 1) pushSeg(a, a + stride);
      }
    }
    wirePos.needsUpdate = true;
    this.throatWire.geometry.computeBoundingSphere();

    this.einsteinRing.position.y = 0.04;
    this.einsteinRing.scale.setScalar(b0 * 1.04);
    this.portalSphere.scale.setScalar(Math.max(1.55, b0 * 2.95));
    const lowerZ = morrisThorneEmbeddingZ(this.rMax, b0);
    // Position Pocket Universe 647 strictly below lower Flamm aperture so meshes never clip
    this.pocketCoreGroup.position.y = -(lowerZ + 1.05);
  }

  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    const b0 = state.wormholeThroat;
    const isPortal = state.wormholeView === "portal3d";

    this.throatSolid.visible = !isPortal;
    this.throatWire.visible = !isPortal;
    this.einsteinRing.visible = !isPortal;
    this.matterStream.visible = !isPortal;
    this.pocketCoreGroup.visible = !isPortal;
    this.portalSphere.visible = isPortal;

    if (Math.abs(b0 - this.lastThroat) > 0.01) {
      this.lastThroat = b0;
      this.updateThroatInPlace(b0);
    }

    const ledger = evaluatePocketMassLedger(state.pocketMassWithdrawnPct);
    if (ledger.recollapsePreserved !== this.lastFateRecollapse) {
      this.lastFateRecollapse = ledger.recollapsePreserved;
      this.updateSheetColors(ledger.recollapsePreserved);
    }

    this.portalMat.uniforms.uTime.value = elapsed;
    this.portalMat.uniforms.uThroatB0.value = b0;
    this.portalMat.uniforms.uRecollapse.value = ledger.recollapsePreserved ? 1.0 : 0.0;
    this.portalMat.uniforms.uHasStarEnv.value = ctx.assets.milkyWayTex.image ? 1 : 0;
    this.ecoFishPivot.rotation.y = elapsed * 0.95;
    this.ecoGroup.rotation.z = Math.sin(elapsed * 0.65) * 0.06;
    this.ecoGroup.rotation.x = Math.cos(elapsed * 0.45) * 0.04;

    if (!isPortal) {
      this.throatSolid.rotation.y = elapsed * 0.09;
      this.throatWire.rotation.y = elapsed * 0.09;

      const withdrawnPct = state.pocketMassWithdrawnPct;
      const coreScale = 0.62 + (withdrawnPct / 45) * 0.42;
      this.pocketCoreGroup.scale.setScalar(coreScale);
      const rot = elapsed * 0.35;
      this.pocketCoreGroup.rotation.y = rot;
      const lx = 0.24 * Math.cos(rot) + 0.14 * Math.sin(rot);
      const lz = -0.24 * Math.sin(rot) + 0.14 * Math.cos(rot);
      this.ecoGroup.position.set(
        lx * coreScale,
        this.pocketCoreGroup.position.y + 0.08 * coreScale,
        lz * coreScale,
      );
      this.ecoGroup.scale.setScalar(0.82 * coreScale);

      this.streamPhase = (this.streamPhase + dt * (0.075 + withdrawnPct * 0.0035)) % 1;
      const attr = this.matterStream.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        const phase = (i / attr.count + this.streamPhase) % 1;
        const signed = 1 - phase * 2;
        const t = Math.abs(signed);
        const r = b0 + (this.rMax - b0) * t * t;
        const y = (signed >= 0 ? 1 : -1) * morrisThorneEmbeddingZ(r, b0);
        const angle = i * 2.39996 + elapsed * 0.55 + phase * 3.0;
        attr.setXYZ(i, Math.cos(angle) * r, y, Math.sin(angle) * r);
      }
      attr.needsUpdate = true;

      this.ecoGroup.getWorldPosition(this.ecoWorldPos);
      this.ecoWorldPos.set(
        this.ecoWorldPos.x + 0.42,
        this.ecoWorldPos.y - 0.10,
        this.ecoWorldPos.z,
      );
      const pt = ctx.projectToScreen(this.ecoWorldPos);
      labelsOut.push({
        id: "pocket-eco-sphere",
        text: UI_STRINGS[state.locale].sceneLabels.pocketEcoSphere,
        x: pt.x,
        y: pt.y,
        visible: pt.visible,
        accent: true,
      });

      this.ecoWorldPos.set(b0 + 0.72, 0.22, 0.15);
      const ptThroat = ctx.projectToScreen(this.ecoWorldPos);
      labelsOut.push({
        id: "pocket-throat",
        text: UI_STRINGS[state.locale].sceneLabels.wormholeThroat,
        x: ptThroat.x,
        y: ptThroat.y,
        visible: ptThroat.visible,
        accent: true,
      });
    } else {
      const pr = this.portalSphere.scale.y;
      this.ecoGroup.position.set(
        pr * 1.12,
        -pr * 0.32 + 0.05 * Math.sin(elapsed * 1.4),
        0.55,
      );
      this.ecoGroup.scale.setScalar(1.32);
      this.ecoGroup.getWorldPosition(this.ecoWorldPos);
      this.ecoWorldPos.y += 0.38;
      const pt = ctx.projectToScreen(this.ecoWorldPos);
      labelsOut.push({
        id: "pocket-eco-sphere",
        text: UI_STRINGS[state.locale].sceneLabels.pocketEcoSphere,
        x: pt.x,
        y: pt.y,
        visible: pt.visible,
        accent: true,
      });
    }
  }

  dispose(ctx: EngineContext): void {
    ctx.disposeTree(this.group);
  }
}
