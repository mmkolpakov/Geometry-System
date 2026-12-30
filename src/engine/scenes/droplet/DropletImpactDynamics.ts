import * as THREE from "three";
import type { ObservatoryState } from "../../../state/observatoryStore";
import type { DropletFleetBuilder } from "./DropletFleetBuilder";

export const FIRST_STRIKE = 2;
export const LAST_STRIKE = 21;
export const BATTLE_PERIOD = 22;

export class DropletImpactDynamics {
  private readonly wakeCapacity: number;
  private wakePosArr: Float32Array;
  private wakeColArr: Float32Array;
  readonly wakeGeo: THREE.BufferGeometry;
  readonly wakePoints: THREE.Line;
  private breachWriteCursor = 0;
  battleSeconds = -1;
  private nextTarget = 0;
  private nextWedge = 0;
  private attackSegment = 0;
  readonly attackWaypoints: THREE.Vector3[];
  private attackCumDist: number[] = [];
  private attackTotalDist = 1;
  readonly tmpDropletPos = new THREE.Vector3();
  readonly tmpDir = new THREE.Vector3(1, 0, 0);
  private tmpHullColor = new THREE.Color();

  constructor(private readonly fleet: DropletFleetBuilder, private readonly dropletGroup: THREE.Group,
    private readonly tmpDummy: THREE.Object3D, private readonly tmpAxisX: THREE.Vector3,
    wake: ReturnType<typeof buildBattleWake>) {
    this.wakeGeo = wake.wakeGeo;
    this.wakePoints = wake.wakePoints;
    this.wakePosArr = wake.wakePosArr;
    this.wakeColArr = wake.wakeColArr;
    this.wakeCapacity = wake.wakeCapacity;
    this.attackWaypoints = fleet.fleetHandle.sweepWaypoints;
    this.buildArcDistances(this.attackWaypoints, this.attackCumDist, (t) => {
      this.attackTotalDist = t;
    }, false);
  }

  buildArcDistances(
    pts: readonly THREE.Vector3[],
    outCum: number[],
    setTotal: (tot: number) => void,
    closed = true,
  ): void {
    outCum.length = 0;
    let total = 0;
    outCum.push(0);
    for (let i = 0; i < (closed ? pts.length : pts.length - 1); i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      total += Math.max(0.05, a.distanceTo(b));
      outCum.push(total);
    }
    setTotal(total);
  }

  sampleArcPath(
    pts: readonly THREE.Vector3[],
    cumDist: readonly number[],
    totalDist: number,
    sNormalized: number,
    outPos: THREE.Vector3,
    outDir: THREE.Vector3,
  ): number {
    const targetDist = (((sNormalized % 1) + 1) % 1) * totalDist;
    const n = pts.length;
    let segIdx = 0;
    for (let i = 0; i + 1 < cumDist.length; i++) {
      if (targetDist >= cumDist[i] && targetDist <= cumDist[i + 1]) {
        segIdx = i;
        break;
      }
    }
    const segLen = Math.max(0.05, cumDist[segIdx + 1] - cumDist[segIdx]);
    const frac = (targetDist - cumDist[segIdx]) / segLen;
    const a = pts[segIdx];
    const b = pts[(segIdx + 1) % n];
    outPos.copy(a).lerp(b, frac);
    outDir.copy(b).sub(a);
    if (outDir.lengthSq() > 1e-6) outDir.normalize();
    return segIdx + frac;
  }

  resetFleetBattleState(): void {
    this.battleSeconds = -1;
    this.nextTarget = this.nextWedge = this.attackSegment = 0;
    this.fleet.embers.geometry.setDrawRange(0, 0);
    this.fleet.embers.material.opacity = 0.92;
    for (const [mesh, original] of this.fleet.heroMaterials) mesh.material = original;
    this.fleet.heroMaterials.clear();
    this.wakeGeo.setDrawRange(0, 0);
    const f = this.fleet.fleetHandle;
    const drives = f.farDrives.geometry.getAttribute("color");
    for (const { hulls, hitAt, colors, staggerMatrices, driveOffset } of this.fleet.battlePools) {
      for (let i = 0; i < hitAt.length; i++) {
        if (hitAt[i] === -1) continue;
        this.tmpDummy.matrix.fromArray(staggerMatrices, i * 16);
        hulls.setMatrixAt(i, this.tmpDummy.matrix);
        hitAt[i] = -1;
      }
      hulls.instanceMatrix.needsUpdate = true;
      hulls.instanceColor!.array.set(colors);
      hulls.instanceColor!.needsUpdate = true;
      if (driveOffset >= 0 && hulls.visible) {
        const start = driveOffset * 3;
        drives.array.set(f.farDriveColors.subarray(start, start + hulls.count * 3), start);
        drives.needsUpdate = true;
      }
    }
    const wedgeBase = f.farHulls.count + f.carrierHulls.count + f.frigateHulls.count;
    const wedgeCount = f.wedgeHulls.count;
    this.tmpHullColor.setRGB(0.98, 0.99, 1.0);
    for (let w = 0; w < wedgeCount; w++) f.wedgeHulls.setColorAt(w, this.tmpHullColor);
    if (f.wedgeHulls.instanceColor) f.wedgeHulls.instanceColor.needsUpdate = true;
    drives.array.set(f.farDriveColors.subarray(wedgeBase * 3, (wedgeBase + wedgeCount) * 3), wedgeBase * 3);
    drives.needsUpdate = true;
    f.fleetPlumes.instanceMatrix.array.set(this.fleet.plumeMatrices);
    f.fleetPlumes.instanceMatrix.needsUpdate = true;

    for (let h = 0; h < f.heroGroups.length; h++) {
      this.fleet.heroHitAt[h] = -1;
      const base = f.heroBaseTransforms[h];
      f.heroGroups[h].position.copy(base.pos);
      f.heroGroups[h].rotation.copy(base.rot);
      for (const plume of f.heroPlumes[h] ?? []) {
        plume.visible = true;
        plume.scale.set(1, 1, 1);
      }
    }
    for (const bs of this.fleet.breachSlots) bs.hitTime = -1;
    this.breachWriteCursor = 0;
  }

  advanceBattle(seconds: number): void {
    if (seconds < this.battleSeconds) this.resetFleetBattleState();
    this.battleSeconds = seconds;
    const f = this.fleet.fleetHandle;
    const opening = this.attackCumDist[1];
    const speed = (this.attackTotalDist - opening) / (LAST_STRIKE - FIRST_STRIKE);
    // Continue straight out past the last rank until the loop resets.
    let arc = opening + speed * (seconds - FIRST_STRIKE);
    if (seconds < FIRST_STRIKE) arc = opening * seconds / FIRST_STRIKE;
    if (seconds >= LAST_STRIKE) arc = this.attackTotalDist + speed * (seconds - LAST_STRIKE);
    this.sweepContacts(arc, opening, speed);
    const loopFade = seconds > 21.3 ? Math.max(0, (22.0 - seconds) / 0.7) : 1.0;
    this.updateBattleWake(arc, loopFade);
    const escapeDist = Math.min(22.0, 0.24 * seconds + 0.048 * seconds ** 2);
    f.heroGroups[0].position.copy(f.heroBaseTransforms[0].pos)
      .addScaledVector(f.escapeHeading, escapeDist);
    const burnStretch = 1.0 + Math.min(2.4, seconds * 0.14);
    for (const plume of f.heroPlumes[0] ?? []) {
      plume.scale.set(1.0 + (burnStretch - 1.0) * 0.25, 1.0, burnStretch);
    }
    this.fleet.embers.material.opacity = 0.92 * loopFade;
    this.updateWrecks(seconds);
  }

  private sweepContacts(arc: number, opening: number, speed: number): void {
    const f = this.fleet.fleetHandle;
    const points = f.sweepWaypoints;
    const drives = f.farDrives.geometry.getAttribute("color");
    // nextTarget is the first vertex beyond the previously swept arc. Consume
    // every center crossing in order, even across multiple turns in one frame.
    while (this.nextTarget < f.sweepTargets.length) {
      const { pool, index, waypoint } = f.sweepTargets[this.nextTarget];
      const distance = this.attackCumDist[waypoint];
      if (distance > arc) break;
      this.nextTarget++;
      const slot = this.fleet.breachSlots[this.breachWriteCursor];
      this.breachWriteCursor = (this.breachWriteCursor + 1) % this.fleet.breachSlots.length;
      slot.hitTime = FIRST_STRIKE + (distance - opening) / speed;
      slot.pos.copy(points[waypoint]);
      slot.normal.subVectors(slot.pos, points[waypoint - 1]).normalize();
      if (pool === "hero") {
        this.fleet.heroHitAt[index] = slot.hitTime;
        for (const plume of f.heroPlumes[index]) plume.visible = false;
        this.fleet.charHero(index);
      } else {
        const { hitAt, hulls, driveOffset } = this.fleet.battlePools[pool];
        hitAt[index] = slot.hitTime;
        const emberTone = 0.86 + (index % 5) * 0.08;
        this.tmpHullColor.setRGB(0.30 * emberTone, 0.14 * emberTone, 0.07 * emberTone);
        hulls.setColorAt(index, this.tmpHullColor);
        hulls.instanceColor!.needsUpdate = true;
        if (driveOffset < 0) {
          f.fleetPlumes.setMatrixAt(index, this.tmpDummy.matrix.makeScale(0, 0, 0));
          f.fleetPlumes.instanceMatrix.needsUpdate = true;
        } else {
          drives.setXYZ(driveOffset + index, 0, 0, 0);
          drives.needsUpdate = true;
        }
      }
    }
    // Synchronize the 1,476 rear wedge hulls & their drives with the Doomsday destruction sweep
    const wedgeCount = f.wedgeHulls.count;
    const targetWedges =
      f.sweepTargets.length > 0
        ? Math.min(wedgeCount, Math.floor((this.nextTarget / f.sweepTargets.length) * wedgeCount))
        : 0;
    if (targetWedges > this.nextWedge) {
      const wedgeBase = f.farHulls.count + f.carrierHulls.count + f.frigateHulls.count;
      while (this.nextWedge < targetWedges) {
        const w = this.nextWedge++;
        const emberTone = 0.84 + (w % 5) * 0.08;
        this.tmpHullColor.setRGB(0.28 * emberTone, 0.13 * emberTone, 0.06 * emberTone);
        f.wedgeHulls.setColorAt(w, this.tmpHullColor);
        drives.setXYZ(wedgeBase + w, 0, 0, 0);
      }
      if (f.wedgeHulls.instanceColor) f.wedgeHulls.instanceColor.needsUpdate = true;
      drives.needsUpdate = true;
    }
  }

  private updateBattleWake(arc: number, fade = 1.0): void {
    const points = this.attackWaypoints;
    while (this.attackSegment < points.length - 2 && this.attackCumDist[this.attackSegment + 1] <= arc) {
      this.attackSegment++;
    }
    const seg = this.attackSegment;
    this.tmpDir.subVectors(points[seg + 1], points[seg]).normalize();
    this.tmpDropletPos.copy(points[seg]).addScaledVector(this.tmpDir, arc - this.attackCumDist[seg]);
    // Reconstruct from actual vertices, preserving every corner even after a seek.
    const count = Math.min(this.wakeCapacity, seg + 2);
    for (let i = 0; i < count; i++) {
      const p = i === count - 1 ? this.tmpDropletPos : points[seg + 2 - count + i];
      p.toArray(this.wakePosArr, 3 * i);
      const glow = (i / (count - 1)) * fade;
      this.wakeColArr[3 * i] = 0.9 * glow;
      this.wakeColArr[3 * i + 1] = 2.6 * glow;
      this.wakeColArr[3 * i + 2] = 4.2 * glow;
    }
    this.wakeGeo.attributes.position.needsUpdate = true;
    this.wakeGeo.attributes.color.needsUpdate = true;
    this.wakeGeo.setDrawRange(0, count);
  }

  private updateWrecks(seconds: number): void {
    const f = this.fleet.fleetHandle;
    const embers = this.fleet.embers.geometry.getAttribute("position");
    let dirtyPools = 0; // One bit per instanced fleet class.
    for (let n = 0; n < this.nextTarget; n++) {
      const { pool, index, waypoint } = f.sweepTargets[n];
      const batch = pool === "hero" ? null : this.fleet.battlePools[pool];
      const wreck = batch ? this.tmpDummy : f.heroGroups[index];
      const age = seconds - (batch ? batch.hitAt[index] : this.fleet.heroHitAt[index]);
      const spin = age * (n % 2 ? -1 : 1);
      wreck.position.copy(f.sweepWaypoints[waypoint]);
      wreck.position.x += 0.012 * spin;
      wreck.position.y += 0.013 * age;
      wreck.position.z += 0.01 * age * (n % 3 - 1);
      if (batch) {
        wreck.quaternion.copy(batch.quats[index]);
        wreck.scale.setScalar(1);
      } else {
        wreck.rotation.copy(f.heroBaseTransforms[index].rot);
      }
      wreck.rotateX(0.26 * spin);
      wreck.rotateZ(0.18 * spin);
      if (batch) {
        wreck.updateMatrix();
        batch.hulls.setMatrixAt(index, wreck.matrix);
        dirtyPools |= 1 << (pool as number);
      }
      embers.setXYZ(n, wreck.position.x, wreck.position.y + 0.05, wreck.position.z);
    }
    if (this.nextTarget > 0) {
      for (let p = 0; p < this.fleet.battlePools.length; p++) {
        if (dirtyPools & (1 << p)) this.fleet.battlePools[p].hulls.instanceMatrix.needsUpdate = true;
      }
      embers.needsUpdate = true;
      this.fleet.embers.geometry.setDrawRange(0, this.nextTarget);
    }
  }

  getTrackedTargetPosition(
    targetId: string,
    state: ObservatoryState,
    out: THREE.Vector3,
  ): boolean {
    if (targetId !== "droplet" || state.dropletView !== "exterior") return false;
    this.dropletGroup.updateWorldMatrix(true, false);
    this.dropletGroup.getWorldPosition(out);
    return Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.z);
  }

  getTrackedTargetOffset(
    targetId: string,
    state: ObservatoryState,
    _fallbackOffset: THREE.Vector3,
    out: THREE.Vector3,
  ): boolean {
    if (targetId !== "droplet" || state.dropletView !== "exterior") return false;
    if (state.dropletScenario === "inspect") {
      out.set(-1.28, 0.48, 2.65);
    } else if (state.dropletScenario === "swordholder") {
      out.set(-0.96, 0.36, 1.96);
    } else {
      out.set(-0.88, 0.32, 1.78);
    }
    return true;
  }

  private tmpOrientUp = new THREE.Vector3(0, 1, 0);
  private tmpOrientSide = new THREE.Vector3();
  private tmpOrientTrueUp = new THREE.Vector3();
  private tmpOrientMat = new THREE.Matrix4();

  /** Roll-stabilized forward +X orientation preventing 180° flip when dir nears (-1, 0, 0). */
  orientForwardX(dir: THREE.Vector3, out: THREE.Quaternion): void {
    const upRef = Math.abs(dir.y) > 0.92 ? this.tmpAxisX : this.tmpOrientUp;
    this.tmpOrientSide.crossVectors(dir, upRef).normalize();
    this.tmpOrientTrueUp.crossVectors(this.tmpOrientSide, dir).normalize();
    this.tmpOrientMat.makeBasis(dir, this.tmpOrientTrueUp, this.tmpOrientSide);
    out.setFromRotationMatrix(this.tmpOrientMat);
  }

}

export function buildBattleWake(
  exteriorGroup: THREE.Group,
) {
  const wakeCapacity = 72;
  // Camera-angle-independent short ionized plasma wake behind the Droplet tail
  const wakePosArr = new Float32Array(wakeCapacity * 3);
  const wakeColArr = new Float32Array(wakeCapacity * 3);
  const wakeGeo = new THREE.BufferGeometry();
  wakeGeo.setAttribute("position", new THREE.BufferAttribute(wakePosArr, 3));
  wakeGeo.setAttribute("color", new THREE.BufferAttribute(wakeColArr, 3));
  wakeGeo.setDrawRange(0, 0);
  const wakePoints = new THREE.Line(
    wakeGeo,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  wakePoints.frustumCulled = false;
  wakePoints.visible = false;
  exteriorGroup.add(wakePoints);
  return {
    wakeCapacity, wakeGeo, wakePoints, wakePosArr, wakeColArr,
  };
}
