/**
 * Act 09 — Pocket Universe 647 & Morris-Thorne Wormhole (zero-alloc in-place funnel update).
 */

import * as THREE from "three";
import { UI_STRINGS } from "../../content/uiStrings";
import { morrisThorneEmbeddingZ } from "../../domain/sagaPhysics";
import type { ObservatoryState } from "../../state/observatoryStore";
import { PALETTE } from "../palette";
import {
  createWaveShellMaterial,
  WORMHOLE_ORB_FRAGMENT,
  WORMHOLE_ORB_VERTEX,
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
  private wormholeOrb: THREE.Mesh;
  private wormholeMat: THREE.ShaderMaterial;
  private einsteinRing: THREE.Mesh;
  private pocketCoreGroup = new THREE.Group();
  private matterStream: THREE.Points;
  private ecoGroup: THREE.Group;
  private ecoWorldPos = new THREE.Vector3();
  private lastThroat = -1;
  private streamPhase = 0;
  private readonly rMax = 2.75;

  constructor(ctx: EngineContext) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(VERT_COUNT * 3);
    const cols = new Float32Array(VERT_COUNT * 3);
    const indices: number[] = [];

    const cUpper = new THREE.Color(PALETTE.cyan);
    const cThroat = new THREE.Color("#d0eaf5");
    const cLower = new THREE.Color(PALETTE.amber);
    const cTmp = new THREE.Color();

    let vIdx = 0;
    for (let ir = 0; ir < RINGS; ir++) {
      const signed = (ir - RADIAL_SEGS) / RADIAL_SEGS;
      const t = Math.abs(signed);
      cTmp.copy(cThroat).lerp(signed >= 0 ? cUpper : cLower, t);
      for (let ia = 0; ia <= ANGULAR_SEGS; ia++) {
        cols[vIdx * 3] = cTmp.r;
        cols[vIdx * 3 + 1] = cTmp.g;
        cols[vIdx * 3 + 2] = cTmp.b;
        vIdx++;
      }
    }
    const stride = ANGULAR_SEGS + 1;
    for (let ir = 0; ir < RINGS - 1; ir++) {
      for (let ia = 0; ia < ANGULAR_SEGS; ia++) {
        const a = ir * stride + ia;
        const b = a + stride;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    geo.setIndex(indices);

    this.throatSolid = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.55,
        metalness: 0.15,
        transparent: true,
        opacity: 0.34,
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
        opacity: 0.24,
        depthWrite: false,
      }),
    );
    this.group.add(this.throatSolid, this.throatWire);

    this.wormholeMat = new THREE.ShaderMaterial({
      vertexShader: WORMHOLE_ORB_VERTEX,
      fragmentShader: WORMHOLE_ORB_FRAGMENT,
      uniforms: { uTime: { value: 0 } },
      transparent: true,
    });
    this.wormholeOrb = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 24), this.wormholeMat);
    this.group.add(this.wormholeOrb);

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

    // 5-kg Ecological Sphere placed cleanly inside the Pocket Universe 0.74-radius boundary shell
    this.ecoGroup = new THREE.Group();
    this.ecoGroup.position.set(0.24, 0.08, 0.14);
    this.ecoGroup.scale.setScalar(0.72);
    const ecoShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.135, 24, 16),
      new THREE.MeshPhysicalMaterial({
        color: "#bcecff",
        transparent: true,
        opacity: 0.36,
        roughness: 0.08,
        metalness: 0.15,
        envMap: ctx.assets.envMap,
      }),
    );
    const ecoBiosphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.082, 20, 14),
      new THREE.MeshStandardMaterial({
        map: ctx.assets.loadImageTexture("./textures/earth.png"),
        emissive: "#1c5432",
        emissiveIntensity: 0.45,
        roughness: 0.58,
      }),
    );
    const ecoSun = new THREE.Mesh(
      new THREE.SphereGeometry(0.02, 10, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.75, 1.35, 0.65) }),
    );
    ecoSun.position.set(0.095, 0.04, 0.02);
    this.ecoGroup.add(ecoShell, ecoBiosphere, ecoSun);

    this.pocketCoreGroup.add(bulb, spiralCluster, shell, this.ecoGroup);
    this.group.add(this.pocketCoreGroup);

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
    this.updateThroatInPlace(0.55);
  }

  getEnvironment(): ActEnvironmentConfig {
    return {
      selfLit: false,
      ambientIntensity: 0.48,
      keyIntensity: 1.35,
      showAmbientStars: true,
      showMilkyWay: true,
      bloomStrength: 0.28,
      shadowMapEnabled: false,
      fog: null,
    };
  }

  private updateThroatInPlace(b0: number): void {
    const geo = this.throatSolid.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    let idx = 0;
    for (let ir = 0; ir < RINGS; ir++) {
      const signed = (ir - RADIAL_SEGS) / RADIAL_SEGS;
      const t = Math.abs(signed);
      const r = b0 + (this.rMax - b0) * t * t;
      const y = (signed >= 0 ? 1 : -1) * morrisThorneEmbeddingZ(r, b0);
      for (let ia = 0; ia <= ANGULAR_SEGS; ia++) {
        const a = (ia / ANGULAR_SEGS) * Math.PI * 2;
        pos.setXYZ(idx++, Math.cos(a) * r, y, Math.sin(a) * r);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    // Update quad meridian/parallel wireframe without diagonal triangle seams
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

    this.wormholeOrb.scale.setScalar(b0 * 0.72);
    this.einsteinRing.position.y = 0.06;
    this.einsteinRing.scale.setScalar(b0 * 1.04);
    const lowerZ = morrisThorneEmbeddingZ(this.rMax, b0);
    this.pocketCoreGroup.position.y = -Math.max(1.25, lowerZ * 0.78);
  }

  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    const b0 = state.wormholeThroat;
    if (Math.abs(b0 - this.lastThroat) > 0.01) {
      this.lastThroat = b0;
      this.updateThroatInPlace(b0);
    }
    this.wormholeMat.uniforms.uTime.value = elapsed;
    this.throatSolid.rotation.y = elapsed * 0.09;
    this.throatWire.rotation.y = elapsed * 0.09;

    const withdrawnPct = state.pocketMassWithdrawnPct;
    this.pocketCoreGroup.scale.setScalar(0.65 + (withdrawnPct / 45) * 0.65);
    this.pocketCoreGroup.rotation.y = elapsed * 0.35;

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

  dispose(ctx: EngineContext): void {
    ctx.disposeTree(this.group);
  }
}
