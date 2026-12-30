import * as THREE from "three";
import { computeGeodesicCircle, computeParallelPencil, computeParallelTransportLoop, signedAngleInTangentPlane, type Point3 } from "../../../domain/geometry";
import { useObservatoryStore, type GeometryProbeId } from "../../../state/observatoryStore";
import type { GeometryCosmosScene } from "../GeometryCosmosScene";

const CURVATURE_RAD_SEGS = 40;
const CURVATURE_ANG_SEGS = 64;
const SPHERICAL_OCTANT_R_NORM = Math.acos(1 / Math.sqrt(3)) / Math.PI;
const SADDLE_CURVATURE_COEFF = 0.34;
const SADDLE_GEODESIC_ITERS = 140;
const SADDLE_GEODESIC_OMEGA = 1.65;
const ARROW_SURFACE_LIFT = 0.068; // tube at 0.022 + 0.068 = 0.090 above surface
const BREADCRUMB_NORMAL_OFFSET = -0.014; // 0.076 above surface (> 0.036 tube top + 0.034 headRadius clearance)
const TMP_BASIS_RIGHT = new THREE.Vector3();
const TMP_BASIS_DIR = new THREE.Vector3();
const TMP_BASIS_NORMAL = new THREE.Vector3();
const TMP_BASIS_MAT = new THREE.Matrix4();

export interface TangentArrowHandle {
  group: THREE.Group;
  material: THREE.MeshStandardMaterial;
  puckMaterial?: THREE.MeshBasicMaterial;
}

export function createTangentArrow(
  colorHex: number,
  shaftLen: number,
  headLen: number,
  shaftRadius: number,
  headRadius: number,
  withPuck = false,
): TangentArrowHandle {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.52,
    roughness: 0.55,
    metalness: 0.12,
    transparent: withPuck,
    opacity: 1,
  });
  const base = new THREE.Mesh(
    new THREE.SphereGeometry(shaftRadius * 1.3, 12, 8),
    material,
  );
  const shaftGeo = new THREE.CylinderGeometry(shaftRadius, shaftRadius, shaftLen, 24);
  shaftGeo.translate(0, shaftLen * 0.5, 0);
  const headGeo = new THREE.ConeGeometry(headRadius, headLen, 24);
  headGeo.translate(0, shaftLen + headLen * 0.5, 0);
  group.add(
    base,
    new THREE.Mesh(shaftGeo, material),
    new THREE.Mesh(headGeo, material),
  );
  if (withPuck) {
    const puckMaterial = new THREE.MeshBasicMaterial({
      color: 0xfcd34d,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const puck = new THREE.Mesh(new THREE.RingGeometry(0.055, 0.095, 28), puckMaterial);
    puck.position.z = -0.008;
    group.add(puck);
    return { group, material, puckMaterial };
  }
  return { group, material };
}

/**
 * Computes an exact right-handed orthonormal basis (det = +1) in the surface tangent plane:
 * +X = right (dir × normal), +Y = tangent direction (strictly orthogonal to normal), +Z = outward normal.
 */
export function computeTangentFrameMatrix(
  dir: THREE.Vector3,
  normal: THREE.Vector3,
  out: THREE.Matrix4 = new THREE.Matrix4(),
): THREE.Matrix4 {
  const n = TMP_BASIS_NORMAL.copy(normal);
  if (n.lengthSq() < 1e-12) {
    n.set(0, 1, 0);
  } else {
    n.normalize();
  }
  const d = TMP_BASIS_DIR.copy(dir).addScaledVector(n, -dir.dot(n));
  if (d.lengthSq() < 1e-12) {
    if (Math.abs(n.y) < 0.9) d.set(0, 1, 0);
    else d.set(1, 0, 0);
    d.addScaledVector(n, -d.dot(n));
  }
  d.normalize();
  TMP_BASIS_RIGHT.crossVectors(d, n).normalize();
  return out.makeBasis(TMP_BASIS_RIGHT, d, n);
}

export function orientArrowInTangentFrame(
  arrow: THREE.Object3D,
  dir: THREE.Vector3,
  normal: THREE.Vector3,
): void {
  computeTangentFrameMatrix(dir, normal, TMP_BASIS_MAT);
  arrow.quaternion.setFromRotationMatrix(TMP_BASIS_MAT);
}

/**
 * Shared X-tilt for curvature surface and all probes so geometry never detaches or clips.
 * Strictly horizontal (0 rad) in gravitational-wave mode; blends smoothly from 12° (saddle)
 * to 39° (sphere) so both saddle relief and upper spherical geodesic arcs + arrows stay cleanly inside frame.
 */
export function computeManifoldTiltRad(K: number, gwActive: boolean): number {
  if (gwActive) return 0;
  const t = THREE.MathUtils.clamp((K + 1) * 0.5, 0, 1);
  return THREE.MathUtils.degToRad(THREE.MathUtils.lerp(12, 39, t));
}

/** Shared Y-lift so the downward front lobe of the hyperbolic saddle floats cleanly above the bottom HUD bar. */
export function computeManifoldYOffset(K: number, gwActive: boolean): number {
  if (gwActive || K >= 0) return 0;
  return 0.68 * THREE.MathUtils.clamp(-K, 0, 1);
}

/** Uniform similarity scale shared by manifold & all probes so the saddle rim clears bottom HUD with margin. */
export function computeManifoldScale(K: number, gwActive: boolean): number {
  if (gwActive || K >= 0) return 1;
  return THREE.MathUtils.lerp(1.0, 0.83, THREE.MathUtils.clamp(-K, 0, 1));
}

/**
 * Exact azimuth θ = atan2(z, x) of the maximum gravitational-wave crest (sin(-2θ + 4r - 4.8t) = +1)
 * at radius `r` and time `elapsed`, so the LIGO tidal ring stretches strictly in phase with the spiral crest.
 */
export function computeGwWaveCrestAngleRad(radius: number, elapsed: number): number {
  return (4.0 * radius - 4.8 * elapsed - Math.PI * 0.5) * 0.5;
}

export class GeometryManifoldBuilder {
  constructor(private readonly host: GeometryCosmosScene) {}
  mapPolarCurvature(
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
    const coeff = -K * SADDLE_CURVATURE_COEFF;
    const py = coeff * (px * px - pz * pz);
    out.set(px, py, pz);
    if (surfaceLift !== 0) {
      const dHx = 2 * coeff * px;
      const dHz = -2 * coeff * pz;
      const nLen = Math.max(1e-6, Math.hypot(-dHx, 1, -dHz));
      out.x += (-dHx / nLen) * surfaceLift;
      out.y += (1 / nLen) * surfaceLift;
      out.z += (-dHz / nLen) * surfaceLift;
    }
    return out;
  }

  surfaceNormalAtPoint(
    pt: THREE.Vector3,
    K: number,
    out: THREE.Vector3,
  ): THREE.Vector3 {
    if (K > 0.008) {
      const kEff = Math.min(1, K);
      const rClosed = THREE.MathUtils.lerp(2.05 / Math.PI, 1.42, kEff);
      const rCap = rClosed / kEff;
      const centerY = kEff * rClosed - rCap;
      return out.set(pt.x, pt.y - centerY, pt.z).normalize();
    }
    const coeff = -K * SADDLE_CURVATURE_COEFF;
    const dHx = 2 * coeff * pt.x;
    const dHz = -2 * coeff * pt.z;
    return out.set(-dHx, 1, -dHz).normalize();
  }

  projectToCurvedSurface(
    pt: THREE.Vector3,
    K: number,
    surfaceLift: number,
    out: THREE.Vector3,
  ): THREE.Vector3 {
    if (K > 0.008) {
      const kEff = Math.min(1, K);
      const rClosed = THREE.MathUtils.lerp(2.05 / Math.PI, 1.42, kEff);
      const rCap = rClosed / kEff;
      const centerY = kEff * rClosed - rCap;
      out.set(pt.x, pt.y - centerY, pt.z).normalize();
      return out.multiplyScalar(rCap + surfaceLift).setY(centerY + out.y);
    }
    const coeff = -K * SADDLE_CURVATURE_COEFF;
    const py = coeff * (pt.x * pt.x - pt.z * pt.z);
    out.set(pt.x, py, pt.z);
    if (surfaceLift !== 0) {
      const dHx = 2 * coeff * pt.x;
      const dHz = -2 * coeff * pt.z;
      const nLen = Math.max(1e-6, Math.hypot(-dHx, 1, -dHz));
      out.x += (-dHx / nLen) * surfaceLift;
      out.y += (1 / nLen) * surfaceLift;
      out.z += (-dHz / nLen) * surfaceLift;
    }
    return out;
  }

  buildContinuousEdgePoints(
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
            dir.x * (rCap + 0.022),
            centerY + dir.y * (rCap + 0.022),
            dir.z * (rCap + 0.022),
          ),
        );
      }
      return pts;
    }

    // K <= 0: true intrinsic geodesic on hyperbolic paraboloid y = a(x^2 - z^2) via SOR relaxation
    const flatRadius = 2.05;
    const coeff = Math.max(0, -K) * SADDLE_CURVATURE_COEFF;
    const ax = pA.x * flatRadius;
    const az = pA.y * flatRadius;
    const bx = pB.x * flatRadius;
    const bz = pB.y * flatRadius;
    const raw: { x: number; y: number; z: number }[] = [];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const x = THREE.MathUtils.lerp(ax, bx, t);
      const z = THREE.MathUtils.lerp(az, bz, t);
      raw.push({ x, y: coeff * (x * x - z * z), z });
    }
    if (coeff > 1e-4 && steps >= 2) {
      const maxR = flatRadius * 0.96;
      for (let it = 0; it < SADDLE_GEODESIC_ITERS; it++) {
        for (let i = 1; i < steps; i++) {
          const prev = raw[i - 1];
          const cur = raw[i];
          const nxt = raw[i + 1];
          const lx = 0.5 * (prev.x + nxt.x) - cur.x;
          const ly = 0.5 * (prev.y + nxt.y) - cur.y;
          const lz = 0.5 * (prev.z + nxt.z) - cur.z;
          const dHx = 2 * coeff * cur.x;
          const dHz = -2 * coeff * cur.z;
          const invN = 1 / Math.max(1e-6, Math.hypot(-dHx, 1, -dHz));
          const nxN = -dHx * invN;
          const nyN = invN;
          const nzN = -dHz * invN;
          const dotN = lx * nxN + ly * nyN + lz * nzN;
          let ux = cur.x + SADDLE_GEODESIC_OMEGA * (lx - dotN * nxN);
          let uz = cur.z + SADDLE_GEODESIC_OMEGA * (lz - dotN * nzN);
          const rCur = Math.hypot(ux, uz);
          if (rCur > maxR) {
            ux *= maxR / rCur;
            uz *= maxR / rCur;
          }
          cur.x = ux;
          cur.z = uz;
          cur.y = coeff * (ux * ux - uz * uz);
        }
      }
    }
    for (let s = 0; s <= steps; s++) {
      const p = raw[s];
      const dHx = 2 * coeff * p.x;
      const dHz = -2 * coeff * p.z;
      const invN = 1 / Math.max(1e-6, Math.hypot(-dHx, 1, -dHz));
      pts.push(
        new THREE.Vector3(
          p.x + -dHx * invN * 0.022,
          p.y + invN * 0.022,
          p.z + -dHz * invN * 0.022,
        ),
      );
    }
    return pts;
  }

  rebuildCircleProbe(K: number, scale: number): void {
    if (this.host.circleLoopMesh) {
      this.host.circleLoopMesh.geometry.dispose();
      this.host.circleProbeGroup.remove(this.host.circleLoopMesh);
      this.host.circleLoopMesh = null;
    }
    if (this.host.circleSpokeMesh) {
      this.host.circleSpokeMesh.geometry.dispose();
      this.host.circleProbeGroup.remove(this.host.circleSpokeMesh);
      this.host.circleSpokeMesh = null;
    }
    const rNorm = THREE.MathUtils.clamp(0.56 * scale, 0.16, 0.72);
    const segs = 72;
    const ringPts: THREE.Vector3[] = [];
    for (let i = 0; i <= segs; i++) {
      const az = (i / segs) * Math.PI * 2;
      ringPts.push(this.host.mapPolarCurvature(rNorm, az, K, new THREE.Vector3(), 0.024));
    }
    const ringPath = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < segs; i++) {
      ringPath.add(new THREE.LineCurve3(ringPts[i], ringPts[i + 1]));
    }
    this.host.circleLoopMesh = new THREE.Mesh(
      new THREE.TubeGeometry(ringPath, 80, 0.014, 8, true),
      this.host.circleTubeMat,
    );
    this.host.circleLoopMesh.renderOrder = 2;

    // Visible geodesic radius spoke from center to perimeter
    const spokePts: THREE.Vector3[] = [];
    const spokeSegs = 24;
    for (let i = 0; i <= spokeSegs; i++) {
      spokePts.push(
        this.host.mapPolarCurvature((rNorm * i) / spokeSegs, Math.PI * 0.25, K, new THREE.Vector3(), 0.026),
      );
    }
    const spokePath = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < spokeSegs; i++) {
      spokePath.add(new THREE.LineCurve3(spokePts[i], spokePts[i + 1]));
    }
    this.host.circleSpokeMesh = new THREE.Mesh(
      new THREE.TubeGeometry(spokePath, 24, 0.012, 8, false),
      this.host.geodesicTubeMat,
    );
    this.host.circleSpokeMesh.renderOrder = 2;

    this.host.mapPolarCurvature(0, 0, K, this.host.circleCenterPin.position, 0.032);
    this.host.circleProbeGroup.add(this.host.circleLoopMesh, this.host.circleSpokeMesh);
  }

  rebuildParallelsProbe(K: number, scale: number): void {
    for (const m of this.host.parallelMeshes) {
      m.geometry.dispose();
      this.host.parallelsProbeGroup.remove(m);
    }
    this.host.parallelMeshes = [];
    for (const pin of this.host.parallelCrossPins) {
      pin.geometry.dispose();
      this.host.parallelsProbeGroup.remove(pin);
    }
    this.host.parallelCrossPins = [];

    const makeTube = (pts: THREE.Vector3[], radius: number, mat: THREE.Material) => {
      const path = new THREE.CurvePath<THREE.Vector3>();
      for (let k = 0; k < pts.length - 1; k++) {
        path.add(new THREE.LineCurve3(pts[k], pts[k + 1]));
      }
      const mesh = new THREE.Mesh(
        new THREE.TubeGeometry(path, Math.max(16, pts.length), radius, 6, false),
        mat,
      );
      mesh.renderOrder = 2;
      this.host.parallelsProbeGroup.add(mesh);
      this.host.parallelMeshes.push(mesh);
      return mesh;
    };

    const pencil = computeParallelPencil(K, 0.72 * scale, 9, 42);
    const midIdx = Math.floor(pencil.rays.length / 2);

    if (K > 0.008) {
      // Exact spherical great circles on S^2 positioned cleanly on the front (+Z) hemisphere
      const kEff = Math.min(1, K);
      const rClosed = THREE.MathUtils.lerp(2.05 / Math.PI, 1.42, kEff);
      const rCap = rClosed / kEff;
      const centerY = kEff * rClosed - rCap;
      const liftR = rCap + 0.024;
      const toSurface = (u: THREE.Vector3, extraLift = 0) =>
        new THREE.Vector3(
          u.x * (liftR + extraLift),
          centerY + u.y * (liftR + extraLift),
          u.z * (liftR + extraLift),
        );

      const sEff = THREE.MathUtils.clamp(scale, 0.55, 1.0);
      const halfArc = Math.min(Math.PI * 0.56, kEff * Math.PI * (0.58 * sEff + 0.14));
      const thBase = kEff * Math.PI * THREE.MathUtils.lerp(0.18, 0.46, kEff);
      const thP = kEff * Math.PI * THREE.MathUtils.lerp(0.06, 0.16, kEff);

      const baseCenter = new THREE.Vector3(0, Math.cos(thBase), Math.sin(thBase)).normalize();
      const east = new THREE.Vector3(1, 0, 0);
      const basePts: THREE.Vector3[] = [];
      for (let s = 0; s <= 40; s++) {
        const phi = THREE.MathUtils.lerp(-halfArc, halfArc, s / 40);
        const dir = baseCenter
          .clone()
          .multiplyScalar(Math.cos(phi))
          .addScaledVector(east, Math.sin(phi))
          .normalize();
        basePts.push(toSurface(dir));
      }
      makeTube(basePts, 0.017, this.host.parallelBaseMat);

      const pDir = new THREE.Vector3(0, Math.cos(thP), Math.sin(thP)).normalize();
      const southP = new THREE.Vector3(0, -Math.sin(thP), Math.cos(thP)).normalize();
      this.host.parallelPinP.position.copy(toSurface(pDir, 0.016));

      const nBase = new THREE.Vector3().crossVectors(baseCenter, east).normalize();
      const crossGeo = new THREE.SphereGeometry(0.036, 12, 8);

      for (let i = 0; i < pencil.rays.length; i++) {
        const ray = pencil.rays[i];
        const tDir = east
          .clone()
          .multiplyScalar(Math.cos(ray.angleFromBaseRad))
          .addScaledVector(southP, Math.sin(ray.angleFromBaseRad))
          .normalize();
        const rayPts: THREE.Vector3[] = [];
        for (let s = 0; s <= 40; s++) {
          const phi = THREE.MathUtils.lerp(-halfArc, halfArc, s / 40);
          const dir = pDir
            .clone()
            .multiplyScalar(Math.cos(phi))
            .addScaledVector(tDir, Math.sin(phi))
            .normalize();
          rayPts.push(toSurface(dir));
        }
        const isMid = i === midIdx;
        const mat = isMid ? this.host.parallelBaseMat : this.host.parallelFaintMat;
        const rTube = isMid ? 0.012 : 0.0075;
        makeTube(rayPts, rTube, mat);

        // Place exact great-circle intersection markers where rays cross the amber base geodesic
        if (K > 0.2 && (isMid || i === 1 || i === pencil.rays.length - 2)) {
          const nRay = new THREE.Vector3().crossVectors(pDir, tDir).normalize();
          const xVec = new THREE.Vector3().crossVectors(nBase, nRay);
          if (xVec.lengthSq() > 1e-6) {
            xVec.normalize();
            for (const sign of [-1, 1]) {
              const cand = xVec.clone().multiplyScalar(sign);
              const angFromBase = Math.acos(THREE.MathUtils.clamp(cand.dot(baseCenter), -1, 1));
              const angFromP = Math.acos(THREE.MathUtils.clamp(cand.dot(pDir), -1, 1));
              if (angFromBase <= halfArc + 0.04 && angFromP <= halfArc + 0.04 && cand.z > -0.18) {
                const pin = new THREE.Mesh(crossGeo.clone(), this.host.parallelCrossMat);
                pin.position.copy(toSurface(cand, 0.012));
                this.host.parallelsProbeGroup.add(pin);
                this.host.parallelCrossPins.push(pin);
              }
            }
          }
        }
      }
      crossGeo.dispose();
      return;
    }

    // K <= 0: Euclidean plane & hyperbolic saddle geodesic fan
    const sEff = THREE.MathUtils.clamp(scale, 0.45, 0.95);
    const offsetD = 0.24 * sEff;
    const span = 0.68 * Math.max(0.65, sEff);
    const baseA = new THREE.Vector2(-span, -offsetD * 0.7);
    const baseB = new THREE.Vector2(span, -offsetD * 0.7);
    const pPoint = new THREE.Vector2(0, offsetD * 0.95);

    const basePts = this.host.buildContinuousEdgePoints(baseA, baseB, K, 36);
    makeTube(basePts, 0.015, this.host.parallelBaseMat);

    this.host.mapPolarCurvature(
      Math.min(0.86, pPoint.length()),
      Math.atan2(pPoint.y, pPoint.x),
      K,
      this.host.parallelPinP.position,
      0.036,
    );

    for (let i = 0; i < pencil.rays.length; i++) {
      const ray = pencil.rays[i];
      const dx = Math.cos(ray.angleFromBaseRad) * span;
      const dy = Math.sin(ray.angleFromBaseRad) * span;
      const endA = new THREE.Vector2(pPoint.x - dx, pPoint.y - dy);
      const endB = new THREE.Vector2(pPoint.x + dx, pPoint.y + dy);
      if (endA.length() > 0.86) endA.setLength(0.86);
      if (endB.length() > 0.86) endB.setLength(0.86);

      const leftHalf = this.host.buildContinuousEdgePoints(endA, pPoint, K, 20);
      const rightHalf = this.host.buildContinuousEdgePoints(pPoint, endB, K, 20);
      const fullPts = leftHalf.concat(rightHalf.slice(1));

      const isMid = i === midIdx;
      const mat = isMid
        ? this.host.parallelBaseMat
        : ray.intersectsBase
          ? this.host.parallelFaintMat
          : this.host.parallelBrightMat;
      const rTube = isMid ? 0.011 : ray.intersectsBase ? 0.0055 : 0.0095;
      makeTube(fullPts, rTube, mat);
    }
  }

  updateCurvatureGeometry(
    K: number,
    scale: number,
    gwActive: boolean,
    probe: GeometryProbeId,
  ): void {
    const kQ = Math.round(K * 100);
    const sQ = Math.round(scale * 100);
    const geo = this.host.curvatureMesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;

    this.host.curvatureMat.uniforms.uGwActive.value = gwActive ? 1.0 : 0.0;
    this.host.curvatureMat.uniforms.uCurvatureK.value = K;

    const changed =
      kQ !== this.host.lastCurvQuantized.k ||
      sQ !== this.host.lastCurvQuantized.s ||
      gwActive !== this.host.lastCurvQuantized.gw ||
      probe !== this.host.lastCurvQuantized.probe;
    if (changed) {
      this.host.lastCurvQuantized.k = kQ;
      this.host.lastCurvQuantized.s = sQ;
      this.host.lastCurvQuantized.gw = gwActive;
      this.host.lastCurvQuantized.probe = probe;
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
            this.host.mapPolarCurvature(rNorm, az, K, this.host.tmpVec, 0);
            pos.setXYZ(idx, this.host.tmpVec.x, this.host.tmpVec.y, this.host.tmpVec.z);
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
      if (!gwActive && K > 0.99) {
        const southOffset = CURVATURE_RAD_SEGS * (CURVATURE_ANG_SEGS + 1);
        for (let ia = 0; ia <= CURVATURE_ANG_SEGS; ia++) {
          nrmAttr.setXYZ(southOffset + ia, 0, -1, 0);
        }
      }
      nrmAttr.needsUpdate = true;
      geo.computeBoundingSphere();

      if (!gwActive && probe === "triangle") {
        for (const m of this.host.geodesicEdges) {
          m.geometry.dispose();
          this.host.geodesicGroup.remove(m);
        }
        this.host.geodesicEdges = [];
        for (const m of this.host.interiorAngleMeshes) {
          m.geometry.dispose();
          this.host.geodesicGroup.remove(m);
        }
        this.host.interiorAngleMeshes = [];
        if (this.host.geodesicFillMesh) {
          this.host.geodesicFillMesh.geometry.dispose();
          this.host.geodesicGroup.remove(this.host.geodesicFillMesh);
          this.host.geodesicFillMesh = null;
        }

        // Smoothly match exact spherical octant circumradius (acos(1/sqrt(3))/pi) at K=+1,
        // classic Euclidean triangle at K=0, and generous true geodesic triangle on the saddle at K=-1.
        const rVert =
          (K >= 0
            ? THREE.MathUtils.lerp(0.60, SPHERICAL_OCTANT_R_NORM, THREE.MathUtils.clamp(K, 0, 1))
            : THREE.MathUtils.lerp(0.60, 0.72, THREE.MathUtils.clamp(-K, 0, 1))) * scale;
        const verts2D = [0, 1, 2].map((j) => {
          const ang = Math.PI / 2 - (j * Math.PI * 2) / 3;
          return new THREE.Vector2(Math.cos(ang) * rVert, Math.sin(ang) * rVert);
        });

        const perimeterPts: THREE.Vector3[] = [];
        const loopPts3D: Point3[] = [];
        const loopNormals3D: Point3[] = [];
        const allEdgePts: THREE.Vector3[][] = [];
        const nTmp = new THREE.Vector3();

        // Exact piecewise-linear path matches tube mesh 1:1 with parallel transport samples
        for (let e = 0; e < 3; e++) {
          const edgePts = this.host.buildContinuousEdgePoints(
            verts2D[e],
            verts2D[(e + 1) % 3],
            K,
            40,
          );
          allEdgePts.push(edgePts);
          const edgeCurvePath = new THREE.CurvePath<THREE.Vector3>();
          for (let k = 0; k < edgePts.length - 1; k++) {
            const p = edgePts[k];
            perimeterPts.push(p);
            loopPts3D.push({ x: p.x, y: p.y, z: p.z });
            this.host.surfaceNormalAtPoint(p, K, nTmp);
            loopNormals3D.push({ x: nTmp.x, y: nTmp.y, z: nTmp.z });
            edgeCurvePath.add(new THREE.LineCurve3(edgePts[k], edgePts[k + 1]));
          }
          const tubeGeo = new THREE.TubeGeometry(edgeCurvePath, 44, 0.015, 8, false);
          const tube = new THREE.Mesh(tubeGeo, this.host.geodesicTubeMat);
          tube.renderOrder = 2;
          this.host.geodesicGroup.add(tube);
          this.host.geodesicEdges.push(tube);

          const vPos = edgePts[0];
          this.host.curvaturePins[e].position.copy(vPos);
          this.host.surfaceNormalAtPoint(vPos, K, nTmp);
          const edgeTangent = edgePts[1].clone().sub(vPos);
          const compassRing = this.host.curvatureCompassRings[e];
          if (compassRing) {
            compassRing.position.copy(vPos).addScaledVector(nTmp, 0.004);
            orientArrowInTangentFrame(compassRing, edgeTangent, nTmp);
          }
        }

        // Surface-conforming golden interior angle arcs at all 3 vertices (visualizes Σ vs 180°)
        this.host.measuredVertexAnglesDeg = [];
        const arcSegs = 20;
        const rIn = 0.145;
        const rOut = 0.215;
        const rRimIn = 0.207;
        const rRimOut = 0.224;
        const dirA = new THREE.Vector3();
        const dirB = new THREE.Vector3();
        const pSurf = new THREE.Vector3();
        const q0 = new THREE.Vector3();
        const q1 = new THREE.Vector3();
        const q2 = new THREE.Vector3();
        const q3 = new THREE.Vector3();

        for (let e = 0; e < 3; e++) {
          const outEdge = allEdgePts[e];
          const inEdge = allEdgePts[(e + 2) % 3];
          const vPos = outEdge[0];
          this.host.surfaceNormalAtPoint(vPos, K, nTmp);
          const tOut = outEdge[1].clone().sub(vPos);
          tOut.addScaledVector(nTmp, -tOut.dot(nTmp)).normalize();
          const tBack = inEdge[inEdge.length - 2].clone().sub(inEdge[inEdge.length - 1]);
          tBack.addScaledVector(nTmp, -tBack.dot(nTmp)).normalize();
          let interiorRad = signedAngleInTangentPlane(
            { x: tOut.x, y: tOut.y, z: tOut.z },
            { x: tBack.x, y: tBack.y, z: tBack.z },
            { x: nTmp.x, y: nTmp.y, z: nTmp.z },
          );
          if (interiorRad < 0) interiorRad += Math.PI * 2;
          interiorRad = THREE.MathUtils.clamp(interiorRad, 0.05, Math.PI - 0.02);
          this.host.measuredVertexAnglesDeg.push(THREE.MathUtils.radToDeg(interiorRad));

          const bandPos: number[] = [];
          const rimPos: number[] = [];
          for (let s = 0; s < arcSegs; s++) {
            const a0 = (s / arcSegs) * interiorRad;
            const a1 = ((s + 1) / arcSegs) * interiorRad;
            dirA.copy(tOut).applyAxisAngle(nTmp, a0);
            dirB.copy(tOut).applyAxisAngle(nTmp, a1);

            pSurf.copy(vPos).addScaledVector(dirA, rIn);
            this.host.projectToCurvedSurface(pSurf, K, 0.025, q0);
            pSurf.copy(vPos).addScaledVector(dirB, rIn);
            this.host.projectToCurvedSurface(pSurf, K, 0.025, q1);
            pSurf.copy(vPos).addScaledVector(dirA, rOut);
            this.host.projectToCurvedSurface(pSurf, K, 0.025, q2);
            pSurf.copy(vPos).addScaledVector(dirB, rOut);
            this.host.projectToCurvedSurface(pSurf, K, 0.025, q3);
            bandPos.push(
              q0.x, q0.y, q0.z, q2.x, q2.y, q2.z, q3.x, q3.y, q3.z,
              q0.x, q0.y, q0.z, q3.x, q3.y, q3.z, q1.x, q1.y, q1.z,
            );

            pSurf.copy(vPos).addScaledVector(dirA, rRimIn);
            this.host.projectToCurvedSurface(pSurf, K, 0.027, q0);
            pSurf.copy(vPos).addScaledVector(dirB, rRimIn);
            this.host.projectToCurvedSurface(pSurf, K, 0.027, q1);
            pSurf.copy(vPos).addScaledVector(dirA, rRimOut);
            this.host.projectToCurvedSurface(pSurf, K, 0.027, q2);
            pSurf.copy(vPos).addScaledVector(dirB, rRimOut);
            this.host.projectToCurvedSurface(pSurf, K, 0.027, q3);
            rimPos.push(
              q0.x, q0.y, q0.z, q2.x, q2.y, q2.z, q3.x, q3.y, q3.z,
              q0.x, q0.y, q0.z, q3.x, q3.y, q3.z, q1.x, q1.y, q1.z,
            );
          }

          const bandGeo = new THREE.BufferGeometry();
          bandGeo.setAttribute("position", new THREE.Float32BufferAttribute(bandPos, 3));
          const bandMesh = new THREE.Mesh(bandGeo, this.host.interiorAngleFillMat);
          bandMesh.renderOrder = 2;

          const rimGeo = new THREE.BufferGeometry();
          rimGeo.setAttribute("position", new THREE.Float32BufferAttribute(rimPos, 3));
          const rimMesh = new THREE.Mesh(rimGeo, this.host.interiorAngleRimMat);
          rimMesh.renderOrder = 2;

          this.host.geodesicGroup.add(bandMesh, rimMesh);
          this.host.interiorAngleMeshes.push(bandMesh, rimMesh);
        }

        // Exact closing sample at vertex 0
        if (loopPts3D.length > 0) {
          loopPts3D.push({ ...loopPts3D[0] });
          loopNormals3D.push({ ...loopNormals3D[0] });
        }

        // Curved surface-conforming translucent fill mesh (6 radial rings, reusable material)
        if (perimeterPts.length >= 3) {
          this.host.geodesicFillMat.color.setRGB(
            K >= 0 ? 0.24 : 0.14,
            K >= 0 ? 0.70 : 0.76,
            K >= 0 ? 0.88 : 0.92,
          );
          const apex = this.host.mapPolarCurvature(0, 0, K, new THREE.Vector3(), 0.016);
          const rings = 6;
          const nPerim = perimeterPts.length;
          const fillPos: number[] = [];
          const pLerp = new THREE.Vector3();

          for (let r = 0; r < rings; r++) {
            const t0 = r / rings;
            const t1 = (r + 1) / rings;
            for (let i = 0; i < nPerim; i++) {
              const p1 = perimeterPts[i];
              const p2 = perimeterPts[(i + 1) % nPerim];
              pLerp.copy(apex).lerp(p1, t0);
              this.host.projectToCurvedSurface(pLerp, K, 0.016, q0);
              pLerp.copy(apex).lerp(p2, t0);
              this.host.projectToCurvedSurface(pLerp, K, 0.016, q1);
              pLerp.copy(apex).lerp(p1, t1);
              this.host.projectToCurvedSurface(pLerp, K, 0.016, q2);
              pLerp.copy(apex).lerp(p2, t1);
              this.host.projectToCurvedSurface(pLerp, K, 0.016, q3);

              if (r === 0) {
                fillPos.push(q0.x, q0.y, q0.z, q2.x, q2.y, q2.z, q3.x, q3.y, q3.z);
              } else {
                fillPos.push(
                  q0.x, q0.y, q0.z, q2.x, q2.y, q2.z, q3.x, q3.y, q3.z,
                  q0.x, q0.y, q0.z, q3.x, q3.y, q3.z, q1.x, q1.y, q1.z,
                );
              }
            }
          }
          const fillGeo = new THREE.BufferGeometry();
          fillGeo.setAttribute("position", new THREE.Float32BufferAttribute(fillPos, 3));
          this.host.geodesicFillMesh = new THREE.Mesh(fillGeo, this.host.geodesicFillMat);
          this.host.geodesicFillMesh.renderOrder = 1;
          this.host.geodesicGroup.add(this.host.geodesicFillMesh);
        }

        // Exact discrete Levi-Civita parallel transport around the closed geodesic loop
        this.host.holonomyCycleTime = 1.4;
        if (this.host.holonomyArcMesh) {
          this.host.holonomyArcMesh.geometry.dispose();
          this.host.holonomyGroup.remove(this.host.holonomyArcMesh);
          this.host.holonomyArcMesh = null;
        }
        if (this.host.holonomyArcRimMesh) {
          this.host.holonomyArcRimMesh.geometry.dispose();
          this.host.holonomyGroup.remove(this.host.holonomyArcRimMesh);
          this.host.holonomyArcRimMesh = null;
        }
        if (loopPts3D.length >= 4) {
          const initialDir: Point3 = {
            x: loopPts3D[1].x - loopPts3D[0].x,
            y: loopPts3D[1].y - loopPts3D[0].y,
            z: loopPts3D[1].z - loopPts3D[0].z,
          };
          const samples = computeParallelTransportLoop(loopPts3D, loopNormals3D, initialDir);
          const tmpObj = new THREE.Group();
          this.host.holonomySamples = samples.map((s) => {
            const normal = new THREE.Vector3(s.normal.x, s.normal.y, s.normal.z).normalize();
            const dir = new THREE.Vector3(s.dir.x, s.dir.y, s.dir.z).normalize();
            // Project dir strictly onto tangent plane to eliminate numerical normal drift
            dir.addScaledVector(normal, -dir.dot(normal)).normalize();
            const pos = new THREE.Vector3(s.pos.x, s.pos.y, s.pos.z).addScaledVector(normal, ARROW_SURFACE_LIFT);
            orientArrowInTangentFrame(tmpObj, dir, normal);
            return { pos, normal, dir, quat: tmpObj.quaternion.clone() };
          });
          // Enforce hemisphere continuity for wobble-free quaternion SLERP
          for (let i = 1; i < this.host.holonomySamples.length; i++) {
            const pq = this.host.holonomySamples[i - 1].quat;
            const cq = this.host.holonomySamples[i].quat;
            if (pq.dot(cq) < 0) cq.set(-cq.x, -cq.y, -cq.z, -cq.w);
          }

          const first = this.host.holonomySamples[0];
          const last = this.host.holonomySamples[this.host.holonomySamples.length - 1];
          this.host.holonomyGroup.position.copy(first.pos);
          this.host.holonomyRefArrow.group.position.set(0, 0, 0);
          this.host.holonomyRefArrow.group.quaternion.copy(first.quat);
          // Co-locate returned vector strictly at Vertex 0 with pure outward normal lift (zero lateral detachment)
          this.host.holonomyRotArrow.group.position.copy(first.normal).multiplyScalar(0.008);
          this.host.holonomyRotArrow.group.quaternion.copy(last.quat);
          this.host.holonomyPivotPin.position.copy(first.normal).multiplyScalar(0.014);

          const deltaRad = signedAngleInTangentPlane(
            { x: first.dir.x, y: first.dir.y, z: first.dir.z },
            { x: last.dir.x, y: last.dir.y, z: last.dir.z },
            { x: first.normal.x, y: first.normal.y, z: first.normal.z },
          );
          this.host.measuredHolonomyDeg = THREE.MathUtils.radToDeg(deltaRad);
          const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
          if (nowMs - this.host.lastHolonomySyncMs >= 100 || Math.abs(this.host.displayK - useObservatoryStore.getState().curvatureK) < 0.003) {
            this.host.lastHolonomySyncMs = nowMs;
            useObservatoryStore.setState({ measuredHolonomyDeg: this.host.measuredHolonomyDeg });
          }
          // Avoid K = 0 coincident cyan/coral Z-fighting when angle defect vanishes
          this.host.holonomyRotArrow.group.visible = Math.abs(this.host.measuredHolonomyDeg) >= 0.8;

          // Map 6 stepped tangent arrows at 1/3 & 2/3 of each geodesic edge cleanly above tubes & surface
          const nTotal = this.host.holonomySamples.length - 1;
          for (let b = 0; b < this.host.holonomyBreadcrumbs.length; b++) {
            const bc = this.host.holonomyBreadcrumbs[b];
            const uPos = [1, 2, 4, 5, 7, 8][b] / 9;
            const sIdx = Math.min(nTotal, Math.round(uPos * nTotal));
            const sample = this.host.holonomySamples[sIdx];
            bc.sampleIdx = sIdx;
            bc.uThreshold = uPos;
            bc.handle.group.position.copy(sample.pos).addScaledVector(sample.normal, BREADCRUMB_NORMAL_OFFSET);
            bc.handle.group.quaternion.copy(sample.quat);
            bc.handle.group.visible = true;
          }

          if (Math.abs(this.host.measuredHolonomyDeg) >= 0.8) {
            const segs = 28;
            const arcR = 0.275;
            const rimRIn = 0.263;
            const rimROut = 0.283;
            const arcPos: number[] = [];
            const rimPos: number[] = [];
            const p0 = new THREE.Vector3();
            const p1 = new THREE.Vector3();
            const lift = first.normal.clone().multiplyScalar(-0.005);
            const rimLift = first.normal.clone().multiplyScalar(-0.002);
            for (let s = 0; s < segs; s++) {
              const a0 = (s / segs) * deltaRad;
              const a1 = ((s + 1) / segs) * deltaRad;
              dirA.copy(first.dir).applyAxisAngle(first.normal, a0);
              dirB.copy(first.dir).applyAxisAngle(first.normal, a1);

              p0.copy(dirA).multiplyScalar(arcR).add(lift);
              p1.copy(dirB).multiplyScalar(arcR).add(lift);
              arcPos.push(lift.x, lift.y, lift.z, p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);

              q0.copy(dirA).multiplyScalar(rimRIn).add(rimLift);
              q1.copy(dirB).multiplyScalar(rimRIn).add(rimLift);
              q2.copy(dirA).multiplyScalar(rimROut).add(rimLift);
              q3.copy(dirB).multiplyScalar(rimROut).add(rimLift);
              rimPos.push(
                q0.x, q0.y, q0.z, q2.x, q2.y, q2.z, q3.x, q3.y, q3.z,
                q0.x, q0.y, q0.z, q3.x, q3.y, q3.z, q1.x, q1.y, q1.z,
              );
            }
            const arcGeo = new THREE.BufferGeometry();
            arcGeo.setAttribute("position", new THREE.Float32BufferAttribute(arcPos, 3));
            this.host.holonomyArcMesh = new THREE.Mesh(arcGeo, this.host.holonomyArcMat);
            this.host.holonomyArcMesh.renderOrder = 3;

            const arcRimGeo = new THREE.BufferGeometry();
            arcRimGeo.setAttribute("position", new THREE.Float32BufferAttribute(rimPos, 3));
            this.host.holonomyArcRimMesh = new THREE.Mesh(arcRimGeo, this.host.holonomyArcRimMat);
            this.host.holonomyArcRimMesh.renderOrder = 3;

            this.host.holonomyGroup.add(this.host.holonomyArcMesh, this.host.holonomyArcRimMesh);
          }
        } else {
          this.host.holonomySamples = [];
          this.host.measuredHolonomyDeg = 0;
          this.host.holonomyRotArrow.group.visible = false;
          for (const bc of this.host.holonomyBreadcrumbs) bc.handle.group.visible = false;
        }
      }
      if (!gwActive) {
        if (probe === "circle") {
          this.host.rebuildCircleProbe(K, scale);
          this.host.cachedCircleMetrics = computeGeodesicCircle(K, 1.05 * scale);
        } else if (probe === "parallels") {
          this.host.rebuildParallelsProbe(K, scale);
          this.host.cachedParallelMetrics = computeParallelPencil(K, 0.72 * scale, 9);
        }
      }
    }
  }

}
