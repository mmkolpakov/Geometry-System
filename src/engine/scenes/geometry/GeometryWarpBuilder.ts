import {
  createWarpSheetMaterial,
  createBlackDomainWakeMaterial,
} from "../../shaders/geometryShaders";
import { createShaderMaterial } from "../../shaders/factories";
import * as THREE from "three";
import { warpExpansionField } from "../../../domain/sagaPhysics";
import { PALETTE } from "../../palette";
import { WARP_METRIC_FRAGMENT, WARP_METRIC_VERTEX, createWaveShellMaterial } from "../../shaders";
import { buildCurvatureStarship } from "../../spacecraftModels";
import type { EngineContext } from "../../types";

export class WarpMetricOverlay {
  readonly group = new THREE.Group();
  private solidMesh: THREE.Mesh;
  private shipGroup = new THREE.Group();
  private warpShellMat: THREE.ShaderMaterial;
  private warpPhase = 0;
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
      "aColor",
      new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3),
    );

    this.solidMesh = new THREE.Mesh(
      geo,
      createWarpSheetMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.group.add(this.solidMesh);

    const built = buildCurvatureStarship(ctx.assets);
    this.fieldRingsMat = built.coilMaterials;
    this.drivePlumeMat = built.plumeMaterial;
    this.shipGroup.add(built.ship);

    this.warpShellMat = createShaderMaterial({
      vertexShader: WARP_METRIC_VERTEX,
      fragmentShader: WARP_METRIC_FRAGMENT,
      uniforms: {
        uTime: ctx.uGlobalTime,
        uWarpPhase: { value: 0 },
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

    this.necTorus = new THREE.Mesh(
      new THREE.TorusGeometry(0.88, 0.015, 12, 72),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.42, 0.34, 0.48),
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.necTorus.rotation.y = Math.PI / 2;
    this.shipGroup.add(this.necTorus);

    this.deathLineGroup = new THREE.Group();
    const voidGeo = new THREE.CylinderGeometry(0.022, 0.115, 1.28, 32, 1, true);
    voidGeo.rotateZ(Math.PI / 2);
    voidGeo.translate(-0.64, 0, 0);
    this.deathLineMat = createBlackDomainWakeMaterial({
      uniforms: { uTime: { value: 0 }, uBeta: { value: 0.65 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const voidWake = new THREE.Mesh(voidGeo, this.deathLineMat);
    const rimGeo = new THREE.CylinderGeometry(0.028, 0.145, 1.24, 28, 1, true);
    rimGeo.rotateZ(Math.PI / 2);
    rimGeo.translate(-0.62, 0, 0);
    const voidRim = new THREE.Mesh(
      rimGeo,
      createWaveShellMaterial(new THREE.Color(0.24, 0.64, 1.08), 0.10),
    );
    this.deathLineGroup.add(voidWake, voidRim);
    this.deathLineGroup.position.set(-0.78, 0, 0);
    this.shipGroup.add(this.deathLineGroup);

    const rimKey = new THREE.PointLight("#8ad8ff", 1.85, 5.5);
    rimKey.position.set(1.2, 1.4, 1.6);
    const sternBounce = new THREE.PointLight("#ffb86c", 1.1, 4.5);
    sternBounce.position.set(-1.4, 0.5, -1.2);
    this.shipGroup.add(rimKey, sternBounce);

    this.shipGroup.position.y = 0.65;
    this.group.add(this.shipGroup);
  }

  update(beta: number, elapsed: number, dt: number): void {
    this.shipGroup.position.y = 0.65 + Math.sin(elapsed * 2.0) * 0.035;
    const isFtl = Math.abs(beta) >= 1;
    this.warpPhase += dt * (0.4 + Math.abs(beta));
    this.warpShellMat.uniforms.uBeta.value = beta;
    this.warpShellMat.uniforms.uWarpPhase.value = this.warpPhase;
    this.warpShellMat.uniforms.uFtlViolation.value = isFtl ? 1.0 : 0.0;
    this.necTorus.visible = isFtl;
    this.deathLineGroup.visible = Math.abs(beta) > 0.12;
    if (this.deathLineGroup.visible) {
      this.deathLineGroup.scale.set(0.55 + Math.min(1.8, Math.abs(beta) * 1.45), 1, 1);
      this.deathLineMat.uniforms.uTime.value = elapsed;
      this.deathLineMat.uniforms.uBeta.value = Math.abs(beta);
    }
    this.drivePlumeMat.uniforms.uTime.value = elapsed;

    const key = beta.toFixed(2);
    if (key === this.lastKey) return;
    this.lastKey = key;

    const geo = this.solidMesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const col = geo.attributes.aColor as THREE.BufferAttribute;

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

