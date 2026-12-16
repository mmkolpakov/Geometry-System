/**
 * Act 07 — Constant-Curvature Manifolds (Polar S^2 Sphere Closure),
 * Volumetric Geodesic Tubes, Gravitational Waves & Bobrick-Martire-Fuchs Warp Vessel.
 */

import * as THREE from "three";
import { createTriangle } from "../../domain/geometry";
import { warpExpansionField } from "../../domain/sagaPhysics";
import type { ObservatoryState } from "../../state/observatoryStore";
import { disposeObjectTree } from "../modelUtils";
import { PALETTE } from "../palette";
import {
  CURVATURE_SURFACE_FRAGMENT,
  CURVATURE_SURFACE_VERTEX,
  WAVE_SHELL_FRAGMENT,
  WAVE_SHELL_VERTEX,
} from "../shaders";
import { buildCurvatureStarship } from "../spacecraftModels";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
} from "../types";

const CURVATURE_RAD_SEGS = 40;
const CURVATURE_ANG_SEGS = 64;

class WarpMetricOverlay {
  readonly group = new THREE.Group();
  private solidMesh: THREE.Mesh;
  private wireMesh: THREE.Mesh;
  private shipGroup = new THREE.Group();
  private bubbleMat: THREE.ShaderMaterial;
  private fieldRingsMat: THREE.MeshBasicMaterial[];
  private drivePlumeMat: THREE.ShaderMaterial;
  private lastKey = "";
  private cContract = new THREE.Color(PALETTE.cyan);
  private cFlat = new THREE.Color("#1f2f47");
  private cExpand = new THREE.Color(PALETTE.amber);
  private cTmp = new THREE.Color();

  constructor(ctx: EngineContext) {
    const geo = new THREE.PlaneGeometry(5.6, 5.6, 56, 56);
    geo.rotateX(-Math.PI / 2);
    geo.setAttribute(
      "color",
      new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3),
    );

    this.solidMesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.58,
        metalness: 0.18,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
    );
    this.wireMesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        wireframe: true,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      }),
    );
    this.group.add(this.solidMesh, this.wireMesh);

    const built = buildCurvatureStarship(ctx.assets.metalNormalTex, ctx.assets.envMap);
    this.fieldRingsMat = built.coilMaterials;
    this.drivePlumeMat = built.plumeMaterial;
    this.shipGroup.add(built.ship);

    this.bubbleMat = new THREE.ShaderMaterial({
      vertexShader: WAVE_SHELL_VERTEX,
      fragmentShader: WAVE_SHELL_FRAGMENT,
      uniforms: {
        uColor: { value: new THREE.Color(0.55, 1.25, 1.65) },
        uOpacity: { value: 0.44 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.shipGroup.add(new THREE.Mesh(new THREE.SphereGeometry(1.15, 36, 24), this.bubbleMat));

    const bubbleRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.011, 10, 72),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.55, 1.15, 1.48),
        transparent: true,
        opacity: 0.42,
      }),
    );
    bubbleRing.rotation.x = Math.PI / 2;
    this.shipGroup.add(bubbleRing);

    this.shipGroup.position.y = 0.28;
    this.group.add(this.shipGroup);
  }

  update(beta: number, elapsed: number): void {
    this.shipGroup.position.y = 0.26 + Math.sin(elapsed * 2.0) * 0.035;
    const key = beta.toFixed(2);
    if (key === this.lastKey) return;
    this.lastKey = key;

    const geo = this.solidMesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const col = geo.attributes.color as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const theta = warpExpansionField(x, z, 1.15, 2.8, beta);
      const y = Math.max(-1.25, Math.min(1.25, theta * 0.42));
      pos.setY(i, y);
      if (y < 0) {
        this.cTmp.copy(this.cFlat).lerp(this.cContract, Math.min(1, -y * 1.35));
      } else {
        this.cTmp.copy(this.cFlat).lerp(this.cExpand, Math.min(1, y * 1.35));
      }
      col.setXYZ(i, this.cTmp.r, this.cTmp.g, this.cTmp.b);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    if (Math.abs(beta) < 1) {
      (this.bubbleMat.uniforms.uColor.value as THREE.Color).setRGB(0.55, 1.25, 1.65);
      (this.drivePlumeMat.uniforms.uColor.value as THREE.Color).setRGB(0.55, 1.25, 1.75);
      for (const m of this.fieldRingsMat) m.color.setRGB(0.58, 1.18, 1.48);
    } else {
      (this.bubbleMat.uniforms.uColor.value as THREE.Color).setRGB(1.65, 0.72, 0.35);
      (this.drivePlumeMat.uniforms.uColor.value as THREE.Color).setRGB(1.65, 0.72, 0.32);
      for (const m of this.fieldRingsMat) m.color.setRGB(1.55, 0.68, 0.32);
    }
  }
}

export class GeometryCosmosScene implements ISceneController {
  readonly actId = "geometry-cosmos" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = {
    pos: [0, 2.9, 5.4],
    target: [0, 0, 0],
    fov: 44,
    near: 0.1,
    far: 1400,
    minDistance: 0.6,
    maxDistance: 85,
  };

  private curvatureMesh: THREE.Mesh;
  private curvatureMat: THREE.ShaderMaterial;
  private geodesicGroup = new THREE.Group();
  private geodesicTubeMesh: THREE.Mesh | null = null;
  private geodesicTubeMat: THREE.MeshStandardMaterial;
  private curvaturePins: THREE.Mesh[] = [];
  private gwRingPoints: THREE.Points;
  private gwBinaryGroup = new THREE.Group();
  private warpOverlay: WarpMetricOverlay;
  private lastCurvKey = "";
  private tmpVec = new THREE.Vector3();

  constructor(ctx: EngineContext) {
    const radSegs = CURVATURE_RAD_SEGS;
    const angSegs = CURVATURE_ANG_SEGS;
    const vertCount = (radSegs + 1) * (angSegs + 1);
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices: number[] = [];

    let vIdx = 0;
    for (let ir = 0; ir <= radSegs; ir++) {
      const rNorm = ir / radSegs;
      for (let ia = 0; ia <= angSegs; ia++) {
        uvs[vIdx * 2] = ia / angSegs;
        uvs[vIdx * 2 + 1] = rNorm;
        vIdx++;
      }
    }
    const stride = angSegs + 1;
    for (let ir = 0; ir < radSegs; ir++) {
      for (let ia = 0; ia < angSegs; ia++) {
        const a = ir * stride + ia;
        const b = a + stride;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    this.curvatureMat = new THREE.ShaderMaterial({
      vertexShader: CURVATURE_SURFACE_VERTEX,
      fragmentShader: CURVATURE_SURFACE_FRAGMENT,
      uniforms: { uGwActive: { value: 0 } },
      transparent: true,
      side: THREE.DoubleSide,
    });
    this.curvatureMesh = new THREE.Mesh(geo, this.curvatureMat);
    this.curvatureMesh.frustumCulled = false;
    this.group.add(this.curvatureMesh);

    this.geodesicTubeMat = new THREE.MeshStandardMaterial({
      color: PALETTE.amberBright,
      emissive: PALETTE.amber,
      emissiveIntensity: 0.72,
      roughness: 0.25,
      metalness: 0.6,
    });
    this.group.add(this.geodesicGroup);

    const pinMat = new THREE.MeshStandardMaterial({
      color: PALETTE.amberBright,
      emissive: PALETTE.amber,
      emissiveIntensity: 0.65,
      roughness: 0.22,
      metalness: 0.75,
    });
    const pinGeo = new THREE.SphereGeometry(0.055, 16, 12);
    for (let p = 0; p < 3; p++) {
      const pin = new THREE.Mesh(pinGeo, pinMat);
      this.curvaturePins.push(pin);
      this.geodesicGroup.add(pin);
    }

    const ringGeo = new THREE.BufferGeometry();
    ringGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(48 * 3), 3));
    this.gwRingPoints = new THREE.Points(
      ringGeo,
      new THREE.PointsMaterial({
        color: PALETTE.cyan,
        map: ctx.assets.coronaTex,
        size: 0.16,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.gwRingPoints.visible = false;
    this.group.add(this.gwRingPoints);

    const bhMat = new THREE.MeshBasicMaterial({ color: "#000000" });
    const rimMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.75, 1.15, 0.42),
    });
    const bhGeo = new THREE.SphereGeometry(0.14, 20, 14);
    const rimGeo = new THREE.TorusGeometry(0.175, 0.012, 10, 48);
    for (const side of [-1, 1]) {
      const bh = new THREE.Mesh(bhGeo, bhMat);
      const ring = new THREE.Mesh(rimGeo, rimMat);
      ring.rotation.x = Math.PI / 2;
      bh.add(ring);
      bh.position.x = side * 0.42;
      this.gwBinaryGroup.add(bh);
    }
    this.gwBinaryGroup.position.y = 0.45;
    this.gwBinaryGroup.visible = false;
    this.group.add(this.gwBinaryGroup);

    this.warpOverlay = new WarpMetricOverlay(ctx);
    this.warpOverlay.group.visible = false;
    this.group.add(this.warpOverlay.group);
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

  private mapPolarCurvature(
    rNorm: number,
    az: number,
    K: number,
    out: THREE.Vector3,
    surfaceLift = 0,
  ): THREE.Vector3 {
    const flatRadius = 2.05;
    if (K > 1e-4) {
      const rClosed = THREE.MathUtils.lerp(flatRadius / Math.PI, 1.42, K);
      const rCap = rClosed / K;
      const theta = K * Math.PI * rNorm;
      const rho = rCap * Math.sin(theta);
      const y = rCap * (Math.cos(theta) - 1) + K * rClosed;
      const x = rho * Math.cos(az);
      const z = rho * Math.sin(az);
      out.set(x, y, z);
      if (surfaceLift > 0) {
        const len = Math.max(1e-5, Math.hypot(x, y - (K * rClosed - rCap), z));
        out.x += (x / len) * surfaceLift;
        out.y += ((y - (K * rClosed - rCap)) / len) * surfaceLift;
        out.z += (z / len) * surfaceLift;
      }
      return out;
    }
    const px = flatRadius * rNorm * Math.cos(az);
    const pz = flatRadius * rNorm * Math.sin(az);
    const py = -K * 0.32 * (px * px - pz * pz) + surfaceLift;
    return out.set(px, py, pz);
  }

  private mapDiskPoint(x: number, y: number, K: number, out: THREE.Vector3): THREE.Vector3 {
    return this.mapPolarCurvature(Math.min(0.95, Math.hypot(x, y)), Math.atan2(y, x), K, out, 0.03);
  }

  private updateCurvatureGeometry(
    K: number,
    scale: number,
    elapsed: number,
    gwActive: boolean,
  ): void {
    const key = `${K.toFixed(2)}:${scale.toFixed(2)}:${gwActive ? 1 : 0}`;
    const geo = this.curvatureMesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;

    this.curvatureMat.uniforms.uGwActive.value = gwActive ? 1.0 : 0.0;

    if (gwActive || key !== this.lastCurvKey) {
      this.lastCurvKey = key;
      let idx = 0;
      for (let ir = 0; ir <= CURVATURE_RAD_SEGS; ir++) {
        const rNorm = ir / CURVATURE_RAD_SEGS;
        for (let ia = 0; ia <= CURVATURE_ANG_SEGS; ia++) {
          const az = (ia / CURVATURE_ANG_SEGS) * Math.PI * 2;
          if (gwActive) {
            const px = 2.05 * rNorm * Math.cos(az);
            const pz = 2.05 * rNorm * Math.sin(az);
            const r = Math.hypot(px, pz);
            const ripple =
              (0.22 * Math.cos(2 * az) * Math.sin(r * 5.2 - elapsed * 6.0)) /
              (1 + r * 0.45);
            pos.setXYZ(idx, px, ripple, pz);
          } else {
            this.mapPolarCurvature(rNorm, az, K, this.tmpVec, 0);
            pos.setXYZ(idx, this.tmpVec.x, this.tmpVec.y, this.tmpVec.z);
          }
          idx++;
        }
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      // Clamp central zenith vertex normals cleanly upward so poles stay pinch-free
      const nrmAttr = geo.attributes.normal as THREE.BufferAttribute;
      for (let ia = 0; ia <= CURVATURE_ANG_SEGS; ia++) {
        nrmAttr.setXYZ(ia, 0, 1, 0);
      }
      nrmAttr.needsUpdate = true;
      geo.computeBoundingSphere();

      if (!gwActive) {
        const kind = K > 0.25 ? "sphere" : K < -0.25 ? "hyperbolic" : "flat";
        const tri = createTriangle(kind, scale);
        const curvePts: THREE.Vector3[] = [];
        const tmpA = new THREE.Vector2();
        const tmpB = new THREE.Vector2();
        for (const edge of tri.paths) {
          for (let i = 0; i < edge.length - 1; i++) {
            const p0 = edge[i];
            const p1 = edge[i + 1];
            const subSteps = edge.length <= 2 ? 6 : 1;
            tmpA.set(p0.x, p0.y);
            tmpB.set(p1.x, p1.y);
            for (let s = 0; s < subSteps; s++) {
              const t = s / subSteps;
              curvePts.push(
                this.mapDiskPoint(
                  THREE.MathUtils.lerp(tmpA.x, tmpB.x, t),
                  THREE.MathUtils.lerp(tmpA.y, tmpB.y, t),
                  K,
                  new THREE.Vector3(),
                ),
              );
            }
          }
        }
        if (curvePts.length >= 3) {
          const tubeGeo = new THREE.TubeGeometry(
            new THREE.CatmullRomCurve3(curvePts, true),
            120,
            0.022,
            8,
            true,
          );
          if (this.geodesicTubeMesh) {
            this.geodesicTubeMesh.geometry.dispose();
            this.geodesicTubeMesh.geometry = tubeGeo;
          } else {
            this.geodesicTubeMesh = new THREE.Mesh(tubeGeo, this.geodesicTubeMat);
            this.geodesicGroup.add(this.geodesicTubeMesh);
          }
        }
        for (let c = 0; c < 3; c++) {
          const edgeStart = tri.paths[c]?.[0];
          if (edgeStart && this.curvaturePins[c]) {
            this.mapDiskPoint(edgeStart.x, edgeStart.y, K, this.tmpVec);
            this.curvaturePins[c].position.copy(this.tmpVec);
          }
        }
      }
    }
  }

  update(dt: number, elapsed: number, state: ObservatoryState): void {
    this.curvatureMesh.visible = !state.warpMode;
    this.geodesicGroup.visible = !state.warpMode && !state.gwRipples;
    this.warpOverlay.group.visible = state.warpMode;

    if (state.warpMode) {
      this.warpOverlay.update(state.warpBeta, elapsed);
    } else {
      this.updateCurvatureGeometry(
        state.curvatureK,
        state.triangleScale,
        elapsed,
        state.gwRipples,
      );
      this.curvatureMesh.rotation.y += dt * 0.08;
      this.geodesicGroup.rotation.y = this.curvatureMesh.rotation.y;
    }

    this.gwRingPoints.visible = state.gwRipples && !state.warpMode;
    this.gwBinaryGroup.visible = state.gwRipples && !state.warpMode;
    if (state.gwRipples && !state.warpMode) {
      this.gwBinaryGroup.rotation.y = elapsed * 2.4;
      const pts = this.gwRingPoints.geometry.attributes.position as THREE.BufferAttribute;
      const strain = 0.24 * Math.sin(elapsed * 4.8);
      for (let i = 0; i < pts.count; i++) {
        const a = (i / pts.count) * Math.PI * 2;
        const r0 = 2.35;
        pts.setXYZ(i, Math.cos(a) * r0 * (1 + strain), 0.35, Math.sin(a) * r0 * (1 - strain));
      }
      pts.needsUpdate = true;
    }
  }

  dispose(ctx: EngineContext): void {
    disposeObjectTree(
      this.group,
      ctx.assets.protectedTextures,
      ctx.assets.protectedGeometries,
    );
  }
}
