/**
 * Act 07 — Constant-Curvature Manifolds (Polar S^2 Sphere Closure),
 * Continuous Geodesic Triangles + Parallel-Transport Holonomy,
 * Spiral Gravitational Waves (synced at 4.8 rad/s) & Bobrick–Martire–Fuchs / Alcubierre Warp Vessel.
 */

import * as THREE from "three";
import { UI_STRINGS } from "../../content/uiStrings";
import { createTriangle } from "../../domain/geometry";
import { warpExpansionField } from "../../domain/sagaPhysics";
import type { ObservatoryState } from "../../state/observatoryStore";
import { PALETTE } from "../palette";
import {
  CURVATURE_SURFACE_FRAGMENT,
  CURVATURE_SURFACE_VERTEX,
  WARP_METRIC_FRAGMENT,
  WARP_METRIC_VERTEX,
  createWaveShellMaterial,
} from "../shaders";
import { buildCurvatureStarship } from "../spacecraftModels";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  ScreenLabel,
} from "../types";

const CURVATURE_RAD_SEGS = 40;
const CURVATURE_ANG_SEGS = 64;

class WarpMetricOverlay {
  readonly group = new THREE.Group();
  private solidMesh: THREE.Mesh;
  private wireMesh: THREE.Mesh;
  private shipGroup = new THREE.Group();
  private warpShellMat: THREE.ShaderMaterial;
  private necTorus: THREE.Mesh;
  private deathLineGroup: THREE.Group;
  private deathLineMat: THREE.ShaderMaterial;
  private fieldRingsMat: THREE.MeshBasicMaterial[];
  private drivePlumeMat: THREE.ShaderMaterial;
  private lastKey = "";
  private cContract = new THREE.Color(PALETTE.cyan);
  private cFlat = new THREE.Color("#1f2f47");
  private cExpand = new THREE.Color(PALETTE.amber);
  private cTmp = new THREE.Color();

  constructor(ctx: EngineContext) {
    const geo = new THREE.PlaneGeometry(6.4, 6.4, 112, 112);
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
      new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
          varying vec3 vWorldPos;
          varying vec3 vVertColor;
          void main() {
            vVertColor = color;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vWorldPos;
          varying vec3 vVertColor;
          void main() {
            float r = length(vWorldPos.xz);
            float radialFade = 1.0 - smoothstep(1.95, 3.1, r);
            if (radialFade <= 0.004) discard;
            vec2 minorCoord = vWorldPos.xz * 2.5;
            vec2 majorCoord = vWorldPos.xz * 0.5;
            vec2 minorD = abs(fract(minorCoord - 0.5) - 0.5) / max(vec2(0.0005), fwidth(minorCoord));
            vec2 majorD = abs(fract(majorCoord - 0.5) - 0.5) / max(vec2(0.0005), fwidth(majorCoord));
            float minorLine = 1.0 - min(smoothstep(0.0, 1.25, minorD.x), smoothstep(0.0, 1.25, minorD.y));
            float majorLine = 1.0 - min(smoothstep(0.0, 1.35, majorD.x), smoothstep(0.0, 1.35, majorD.y));
            float alpha = clamp((minorLine * 0.07 + majorLine * 0.22) * radialFade, 0.0, 0.34);
            if (alpha < 0.003) discard;
            vec3 tint = mix(vec3(0.45, 0.82, 1.15), vVertColor * 1.45 + vec3(0.20, 0.35, 0.52), 0.55);
            gl_FragColor = vec4(tint, alpha);
          }
        `,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    this.wireMesh.position.y = 0.006;
    this.group.add(this.solidMesh, this.wireMesh);

    const built = buildCurvatureStarship(ctx.assets);
    this.fieldRingsMat = built.coilMaterials;
    this.drivePlumeMat = built.plumeMaterial;
    this.shipGroup.add(built.ship);

    this.warpShellMat = new THREE.ShaderMaterial({
      vertexShader: WARP_METRIC_VERTEX,
      fragmentShader: WARP_METRIC_FRAGMENT,
      uniforms: {
        uTime: ctx.uGlobalTime,
        uBeta: { value: 0.65 },
        uFtlViolation: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
    });
    const warpShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.96, 96, 64),
      this.warpShellMat,
    );
    warpShell.scale.set(1.36, 0.88, 0.88);
    this.shipGroup.add(warpShell);

    // Alcubierre exotic negative-energy belt shown exclusively for superluminal v >= c
    this.necTorus = new THREE.Mesh(
      new THREE.TorusGeometry(1.06, 0.015, 12, 72),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.42, 0.34, 0.48),
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.necTorus.rotation.x = Math.PI / 2;
    this.shipGroup.add(this.necTorus);

    // Book III optical reduced-c Death Line lensing wake (dark-violet/cyan chromatic caustic refraction)
    this.deathLineGroup = new THREE.Group();
    const voidGeo = new THREE.CylinderGeometry(0.012, 0.088, 1.0, 28, 1, true);
    voidGeo.rotateZ(Math.PI / 2);
    voidGeo.translate(-0.5, 0, 0);
    this.deathLineMat = new THREE.ShaderMaterial({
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
          float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
          float rim = pow(1.0 - ndv, 2.2);
          float axial = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
          float ripple = 0.72 + 0.28 * sin(vUv.y * 28.0 + uTime * 5.2 + vUv.x * 12.566);
          vec3 coreDark = vec3(0.01, 0.015, 0.045);
          vec3 lensEdge = mix(vec3(0.28, 0.18, 0.78), vec3(0.18, 0.78, 1.05), clamp(vUv.y * 1.15, 0.0, 1.0));
          vec3 col = mix(coreDark, lensEdge * ripple * 1.25, rim);
          float alpha = axial * (0.34 + 0.56 * rim);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const voidWake = new THREE.Mesh(voidGeo, this.deathLineMat);
    const rimGeo = new THREE.CylinderGeometry(0.019, 0.105, 1.0, 24, 1, true);
    rimGeo.rotateZ(Math.PI / 2);
    rimGeo.translate(-0.5, 0, 0);
    const voidRim = new THREE.Mesh(
      rimGeo,
      createWaveShellMaterial(new THREE.Color(0.28, 0.58, 1.05), 0.18),
    );
    this.deathLineGroup.add(voidWake, voidRim);
    this.deathLineGroup.position.set(-1.16, 0, 0);
    this.shipGroup.add(this.deathLineGroup);

    const rimKey = new THREE.PointLight("#8ad8ff", 1.85, 5.5);
    rimKey.position.set(1.2, 1.4, 1.6);
    const sternBounce = new THREE.PointLight("#ffb86c", 1.1, 4.5);
    sternBounce.position.set(-1.4, 0.5, -1.2);
    this.shipGroup.add(rimKey, sternBounce);

    this.shipGroup.position.y = 0.65;
    this.group.add(this.shipGroup);
  }

  update(beta: number, elapsed: number): void {
    this.shipGroup.position.y = 0.65 + Math.sin(elapsed * 2.0) * 0.035;
    const isFtl = Math.abs(beta) >= 1;
    this.warpShellMat.uniforms.uBeta.value = beta;
    this.warpShellMat.uniforms.uFtlViolation.value = isFtl ? 1.0 : 0.0;
    this.necTorus.visible = isFtl;
    this.deathLineGroup.visible = Math.abs(beta) > 0.12;
    if (this.deathLineGroup.visible) {
      this.deathLineGroup.scale.set(0.55 + Math.min(1.8, Math.abs(beta) * 1.45), 1, 1);
      this.deathLineMat.uniforms.uTime.value = elapsed;
    }
    this.drivePlumeMat.uniforms.uTime.value = elapsed;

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
      const y = 1.25 * Math.tanh((theta * 0.42) / 1.25);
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

    if (!isFtl) {
      (this.drivePlumeMat.uniforms.uCoreColor.value as THREE.Color).setRGB(0.55, 1.25, 1.75);
      for (const m of this.fieldRingsMat) m.color.setRGB(0.58, 1.18, 1.48);
    } else {
      (this.drivePlumeMat.uniforms.uCoreColor.value as THREE.Color).setRGB(1.65, 0.72, 0.32);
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
  private geodesicEdges: THREE.Mesh[] = [];
  private geodesicFillMesh: THREE.Mesh | null = null;
  private geodesicTubeMat: THREE.MeshStandardMaterial;
  private curvaturePins: THREE.Mesh[] = [];
  private holonomyGroup = new THREE.Group();
  private holonomyRefArrow: THREE.ArrowHelper;
  private holonomyRotArrow: THREE.ArrowHelper;
  private holonomySweepArrow: THREE.ArrowHelper;
  private geodesicLoopPts: THREE.Vector3[][] = [];
  private geodesicDefectRad = 0;
  private geodesicCurvatureK = 1;
  private geodesicVerts2D: THREE.Vector2[] = [];
  private gwRingPoints: THREE.Points;
  private gwBinaryGroup = new THREE.Group();
  private warpOverlay: WarpMetricOverlay;
  private lastCurvQuantized = { k: NaN, s: NaN, gw: false };
  private tmpVec = new THREE.Vector3();
  private tmpLabelPos = new THREE.Vector3();
  private tmpNormal = new THREE.Vector3();
  private tmpTangent = new THREE.Vector3();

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
      uniforms: {
        uGwActive: { value: 0 },
        uCurvatureK: { value: 1.0 },
        uTime: { value: 0 },
      },
      transparent: true,
      side: THREE.DoubleSide,
    });
    this.curvatureMesh = new THREE.Mesh(geo, this.curvatureMat);
    this.curvatureMesh.frustumCulled = false;
    this.group.add(this.curvatureMesh);

    this.geodesicTubeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(1.4, 1.05, 0.42),
      emissive: PALETTE.amber,
      emissiveIntensity: 1.55,
      roughness: 0.22,
      metalness: 0.4,
    });
    this.group.add(this.geodesicGroup);

    const pinMat = new THREE.MeshStandardMaterial({
      color: PALETTE.amberBright,
      emissive: PALETTE.amber,
      emissiveIntensity: 1.35,
      roughness: 0.22,
      metalness: 0.65,
    });
    const pinGeo = new THREE.SphereGeometry(0.078, 16, 12);
    for (let p = 0; p < 3; p++) {
      const pin = new THREE.Mesh(pinGeo, pinMat);
      this.curvaturePins.push(pin);
      this.geodesicGroup.add(pin);
    }

    // Parallel-transport holonomy vector pair at vertex 0 + animated tangent sweep vector
    this.holonomyRefArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(),
      0.66,
      0x4ebde0,
      0.16,
      0.09,
    );
    this.holonomyRotArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(),
      0.66,
      0xf59e0b,
      0.16,
      0.09,
    );
    this.holonomySweepArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(),
      0.74,
      0xffd27a,
      0.18,
      0.10,
    );
    this.holonomyGroup.add(this.holonomyRefArrow, this.holonomyRotArrow);
    this.geodesicGroup.add(this.holonomyGroup, this.holonomySweepArrow);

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

  private mapPolarCurvature(
    rNorm: number,
    az: number,
    K: number,
    out: THREE.Vector3,
    surfaceLift = 0,
  ): THREE.Vector3 {
    const flatRadius = 2.05;
    if (K > 0.008) {
      const kEff = Math.min(1, K);
      const rClosed = THREE.MathUtils.lerp(flatRadius / Math.PI, 1.42, kEff);
      const rCap = rClosed / kEff;
      const theta = kEff * Math.PI * rNorm;
      const rho = rCap * Math.sin(theta);
      const y = rCap * (Math.cos(theta) - 1) + kEff * rClosed;
      const x = rho * Math.cos(az);
      const z = rho * Math.sin(az);
      out.set(x, y, z);
      if (surfaceLift > 0) {
        const len = Math.max(1e-5, Math.hypot(x, y - (kEff * rClosed - rCap), z));
        out.x += (x / len) * surfaceLift;
        out.y += ((y - (kEff * rClosed - rCap)) / len) * surfaceLift;
        out.z += (z / len) * surfaceLift;
      }
      return out;
    }
    const px = flatRadius * rNorm * Math.cos(az);
    const pz = flatRadius * rNorm * Math.sin(az);
    const py = -K * 0.32 * (px * px - pz * pz) + surfaceLift;
    return out.set(px, py, pz);
  }

  private surfaceNormalAtPolar(
    rNorm: number,
    az: number,
    K: number,
    out: THREE.Vector3 = new THREE.Vector3(),
  ): THREE.Vector3 {
    if (K > 0.008) {
      const kEff = Math.min(1, K);
      const theta = kEff * Math.PI * rNorm;
      return out
        .set(
          Math.sin(theta) * Math.cos(az),
          Math.cos(theta),
          Math.sin(theta) * Math.sin(az),
        )
        .normalize();
    }
    const flatRadius = 2.05;
    const x = flatRadius * rNorm * Math.cos(az);
    const z = flatRadius * rNorm * Math.sin(az);
    const dHx = -K * 0.64 * x;
    const dHz = K * 0.64 * z;
    return out.set(-dHx, 1, -dHz).normalize();
  }

  private buildContinuousEdgePoints(
    pA: THREE.Vector2,
    pB: THREE.Vector2,
    K: number,
    steps = 28,
  ): THREE.Vector3[] {
    const pts: THREE.Vector3[] = [];
    if (K > 0.008) {
      // Exact great-circle SLERP in intrinsic spherical polar space -> continuous across K in (0, 1]
      const kEff = Math.min(1, K);
      const rClosed = THREE.MathUtils.lerp(2.05 / Math.PI, 1.42, kEff);
      const rCap = rClosed / kEff;
      const toDir = (p: THREE.Vector2) => {
        const th = kEff * Math.PI * Math.min(0.95, p.length());
        const az = Math.atan2(p.y, p.x);
        return new THREE.Vector3(
          Math.sin(th) * Math.cos(az),
          Math.cos(th),
          Math.sin(th) * Math.sin(az),
        ).normalize();
      };
      const na = toDir(pA);
      const nb = toDir(pB);
      const omega = Math.acos(THREE.MathUtils.clamp(na.dot(nb), -1, 1));
      const sinO = Math.sin(omega);
      const centerY = kEff * rClosed - rCap;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const dir =
          sinO > 1e-5
            ? new THREE.Vector3()
                .addScaledVector(na, Math.sin((1 - t) * omega) / sinO)
                .addScaledVector(nb, Math.sin(t * omega) / sinO)
                .normalize()
            : na.clone().lerp(nb, t).normalize();
        pts.push(
          new THREE.Vector3(
            dir.x * (rCap + 0.032),
            centerY + dir.y * (rCap + 0.032),
            dir.z * (rCap + 0.032),
          ),
        );
      }
      return pts;
    }

    // K <= 0: smooth flat-to-hyperbolic inward Poincare geodesic bowing + saddle lift
    const negAbs = Math.max(0, -K);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = THREE.MathUtils.lerp(pA.x, pB.x, t);
      const py = THREE.MathUtils.lerp(pA.y, pB.y, t);
      const bow = 1 - negAbs * 0.42 * 4 * t * (1 - t);
      const bx = px * bow;
      const by = py * bow;
      pts.push(
        this.mapPolarCurvature(
          Math.min(0.95, Math.hypot(bx, by)),
          Math.atan2(by, bx),
          K,
          new THREE.Vector3(),
          0.032,
        ),
      );
    }
    return pts;
  }

  private updateCurvatureGeometry(
    K: number,
    scale: number,
    gwActive: boolean,
  ): void {
    const kQ = Math.round(K * 100);
    const sQ = Math.round(scale * 100);
    const geo = this.curvatureMesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;

    this.curvatureMat.uniforms.uGwActive.value = gwActive ? 1.0 : 0.0;
    this.curvatureMat.uniforms.uCurvatureK.value = K;

    const changed =
      kQ !== this.lastCurvQuantized.k ||
      sQ !== this.lastCurvQuantized.s ||
      gwActive !== this.lastCurvQuantized.gw;
    if (changed) {
      this.lastCurvQuantized.k = kQ;
      this.lastCurvQuantized.s = sQ;
      this.lastCurvQuantized.gw = gwActive;
      let idx = 0;
      for (let ir = 0; ir <= CURVATURE_RAD_SEGS; ir++) {
        const rNorm = ir / CURVATURE_RAD_SEGS;
        for (let ia = 0; ia <= CURVATURE_ANG_SEGS; ia++) {
          const az = (ia / CURVATURE_ANG_SEGS) * Math.PI * 2;
          if (gwActive) {
            const px = 2.05 * rNorm * Math.cos(az);
            const pz = 2.05 * rNorm * Math.sin(az);
            pos.setXYZ(idx, px, 0, pz);
          } else {
            this.mapPolarCurvature(rNorm, az, K, this.tmpVec, 0);
            pos.setXYZ(idx, this.tmpVec.x, this.tmpVec.y, this.tmpVec.z);
          }
          idx++;
        }
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      const nrmAttr = geo.attributes.normal as THREE.BufferAttribute;
      for (let ia = 0; ia <= CURVATURE_ANG_SEGS; ia++) {
        nrmAttr.setXYZ(ia, 0, 1, 0);
      }
      nrmAttr.needsUpdate = true;
      geo.computeBoundingSphere();

      if (!gwActive) {
        for (const m of this.geodesicEdges) {
          m.geometry.dispose();
          this.geodesicGroup.remove(m);
        }
        this.geodesicEdges = [];
        if (this.geodesicFillMesh) {
          this.geodesicFillMesh.geometry.dispose();
          this.geodesicGroup.remove(this.geodesicFillMesh);
          this.geodesicFillMesh = null;
        }

        const rVert = 0.68 * scale;
        const verts2D = [0, 1, 2].map((j) => {
          const ang = -Math.PI / 2 + (j * Math.PI * 2) / 3;
          return new THREE.Vector2(Math.cos(ang) * rVert, Math.sin(ang) * rVert);
        });
        this.geodesicVerts2D = verts2D;
        this.geodesicLoopPts = [];

        const perimeterPts: THREE.Vector3[] = [];
        for (let e = 0; e < 3; e++) {
          const edgePts = this.buildContinuousEdgePoints(
            verts2D[e],
            verts2D[(e + 1) % 3],
            K,
            28,
          );
          this.geodesicLoopPts.push(edgePts);
          for (let k = 0; k < edgePts.length - 1; k++) {
            perimeterPts.push(edgePts[k]);
          }
          const tubeGeo = new THREE.TubeGeometry(
            new THREE.CatmullRomCurve3(edgePts, false),
            36,
            0.026,
            8,
            false,
          );
          const tube = new THREE.Mesh(tubeGeo, this.geodesicTubeMat);
          this.geodesicGroup.add(tube);
          this.geodesicEdges.push(tube);

          const v = verts2D[e];
          this.mapPolarCurvature(
            Math.min(0.95, v.length()),
            Math.atan2(v.y, v.x),
            K,
            this.tmpVec,
            0.032,
          );
          this.curvaturePins[e].position.copy(this.tmpVec);
        }

        // Translucent glowing fill inside the geodesic triangle so angular excess is unmistakable
        if (perimeterPts.length >= 3) {
          const apex = this.mapPolarCurvature(0, 0, K, new THREE.Vector3(), 0.024);
          const fillPos: number[] = [];
          for (let i = 0; i < perimeterPts.length; i++) {
            const p1 = perimeterPts[i];
            const p2 = perimeterPts[(i + 1) % perimeterPts.length];
            fillPos.push(apex.x, apex.y, apex.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
          }
          const fillGeo = new THREE.BufferGeometry();
          fillGeo.setAttribute("position", new THREE.Float32BufferAttribute(fillPos, 3));
          this.geodesicFillMesh = new THREE.Mesh(
            fillGeo,
            new THREE.MeshBasicMaterial({
              color: K >= 0 ? PALETTE.amber : PALETTE.cyan,
              transparent: true,
              opacity: 0.16,
              side: THREE.DoubleSide,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            }),
          );
          this.geodesicGroup.add(this.geodesicFillMesh);
        }

        // Update Gauss-Bonnet parallel-transport holonomy vector at vertex 0
        const triMetric = createTriangle(K >= 0 ? "sphere" : "hyperbolic", scale);
        const defectRad =
          THREE.MathUtils.degToRad(triMetric.angleSum - 180) * Math.abs(K);
        this.geodesicDefectRad = defectRad;
        this.geodesicCurvatureK = K;
        const v0 = verts2D[0];
        const v0R = Math.min(0.95, v0.length());
        const v0Az = Math.atan2(v0.y, v0.x);
        this.holonomyGroup.position.copy(this.curvaturePins[0].position);
        const surfN = this.surfaceNormalAtPolar(v0R, v0Az, K);
        const tangRef = new THREE.Vector3(1, 0, 0)
          .addScaledVector(surfN, -surfN.x)
          .normalize();
        const tangRot = tangRef.clone().applyAxisAngle(surfN, defectRad).normalize();
        this.holonomyRefArrow.setDirection(tangRef);
        this.holonomyRotArrow.setDirection(tangRot);
        this.holonomyRefArrow.setLength(0.66, 0.16, 0.09);
        this.holonomyRotArrow.setLength(0.66, 0.16, 0.09);
      }
    }
  }

  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    const ui = UI_STRINGS[state.locale];
    this.curvatureMesh.visible = !state.warpMode;
    this.geodesicGroup.visible = !state.warpMode && !state.gwRipples;
    this.warpOverlay.group.visible = state.warpMode;

    this.curvatureMat.uniforms.uTime.value = elapsed;
    if (state.warpMode) {
      this.warpOverlay.update(state.warpBeta, elapsed);
      const pCon = ctx.projectToScreen(this.tmpLabelPos.set(1.65, 0.95, 0));
      labelsOut.push({
        id: "warp-contract",
        text: ui.sceneLabels.warpContract,
        x: pCon.x,
        y: pCon.y,
        visible: pCon.visible,
        accent: true,
      });
      const pExp = ctx.projectToScreen(this.tmpLabelPos.set(-1.65, 0.95, 0));
      labelsOut.push({
        id: "warp-expand",
        text: ui.sceneLabels.warpExpand,
        x: pExp.x,
        y: pExp.y,
        visible: pExp.visible,
      });
      if (state.warpBeta > 0.12) {
        const pDeath = ctx.projectToScreen(this.tmpLabelPos.set(-2.1, -0.35, 0));
        labelsOut.push({
          id: "warp-deathline",
          text: ui.sceneLabels.deathLineWake,
          x: pDeath.x,
          y: pDeath.y,
          visible: pDeath.visible,
          accent: true,
        });
      }
    } else {
      this.updateCurvatureGeometry(
        state.curvatureK,
        state.triangleScale,
        state.gwRipples,
      );
      this.curvatureMesh.rotation.y += dt * 0.08;
      this.geodesicGroup.rotation.y = this.curvatureMesh.rotation.y;
      if (!state.gwRipples) {
        if (this.geodesicLoopPts.length === 3 && this.geodesicVerts2D.length === 3) {
          const loopFrac = (elapsed * 0.14) % 1;
          const eIdx = Math.min(2, Math.floor(loopFrac * 3));
          const localU = loopFrac * 3 - eIdx;
          const pts = this.geodesicLoopPts[eIdx];
          const segF = localU * (pts.length - 1);
          const idx0 = Math.min(pts.length - 2, Math.floor(segF));
          const ptLerp = this.tmpVec.copy(pts[idx0]).lerp(pts[idx0 + 1], segF - idx0);
          this.holonomySweepArrow.position.copy(ptLerp);
          const vA = this.geodesicVerts2D[eIdx];
          const vB = this.geodesicVerts2D[(eIdx + 1) % 3];
          const vx = THREE.MathUtils.lerp(vA.x, vB.x, localU);
          const vy = THREE.MathUtils.lerp(vA.y, vB.y, localU);
          const nLoc = this.surfaceNormalAtPolar(
            Math.min(0.95, Math.hypot(vx, vy)),
            Math.atan2(vy, vx),
            this.geodesicCurvatureK,
            this.tmpNormal,
          );
          const tBase = this.tmpTangent.set(1, 0, 0).addScaledVector(nLoc, -nLoc.x).normalize();
          const tRot = tBase.applyAxisAngle(nLoc, this.geodesicDefectRad * loopFrac).normalize();
          this.holonomySweepArrow.setDirection(tRot);
          this.holonomySweepArrow.setLength(0.74, 0.18, 0.10);
        }
        this.geodesicGroup.updateMatrixWorld();
        this.holonomyGroup.getWorldPosition(this.tmpLabelPos);
        this.tmpLabelPos.y += 0.35;
        const pHol = ctx.projectToScreen(this.tmpLabelPos);
        labelsOut.push({
          id: "geo-holonomy",
          text: ui.sceneLabels.holonomyDefect,
          x: pHol.x,
          y: pHol.y,
          visible: pHol.visible,
          accent: true,
        });
      }
    }

    this.gwRingPoints.visible = state.gwRipples && !state.warpMode;
    this.gwBinaryGroup.visible = state.gwRipples && !state.warpMode;
    if (state.gwRipples && !state.warpMode) {
      // Binary orbit frequency = omega_gw / 2 = 2.4 rad/s (synced with 4.8 rad/s GW phase)
      this.gwBinaryGroup.rotation.y = elapsed * 2.4;
      const pts = this.gwRingPoints.geometry.attributes.position as THREE.BufferAttribute;
      const strain = 0.09 * Math.sin(elapsed * 4.8);
      for (let i = 0; i < pts.count; i++) {
        const a = (i / pts.count) * Math.PI * 2;
        const r0 = 2.35;
        pts.setXYZ(
          i,
          Math.cos(a) * r0 * (1 + strain),
          0.35,
          Math.sin(a) * r0 * (1 - strain),
        );
      }
      pts.needsUpdate = true;
    }
  }

  dispose(ctx: EngineContext): void {
    ctx.disposeTree(this.group);
  }
}
