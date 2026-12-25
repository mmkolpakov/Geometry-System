import * as THREE from "three";
import type { EngineContext } from "../../types";
import { computeChimneyRimAnchor } from "../../../data/layoutHash";
import { createPocketShaderMaterial, islandGroundY, POCKET647_LAYOUT } from "./PocketTerrainBuilder";

const POCKET647_CHIMNEY_ANCHOR = computeChimneyRimAnchor(POCKET647_LAYOUT);

export class PocketStructuresBuilder {
  readonly sanctuaryFallback = new THREE.Group();
  private sanctuaryGlbLoading = false;
  sanctuaryGlbLoaded = false;

  constructor(private readonly sanctuaryGroup: THREE.Group, private readonly isDisposed: () => boolean) {}

  build(ctx: EngineContext): void {
    this.sanctuaryGroup.add(this.sanctuaryFallback);
    this.buildSanctuaryFallback();
    this.ensureSanctuaryGlbLoaded(ctx);

  }

  private buildSanctuaryFallback(): void {
    const fallback = this.sanctuaryFallback;
    fallback.clear();

    const makeMaterial = (
      color: THREE.ColorRepresentation,
      roughness: number,
      metalness = 0,
    ) =>
      new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
      });
    const meadowMat = makeMaterial("#708849", 0.94);
    const meadowEdgeMat = makeMaterial("#536b38", 0.98);
    const stoneMat = makeMaterial("#8d8c7f", 0.84);
    const plasterMat = makeMaterial("#d4c5a3", 0.88);
    const timberMat = makeMaterial("#70452b", 0.78);
    const roofMat = makeMaterial("#1d2730", 0.76, 0.12);
    const soilMat = makeMaterial("#6d452e", 0.96);
    const obsidianMat = makeMaterial("#090b0d", 0.27, 0.72);
    const brassMat = makeMaterial("#a97736", 0.26, 0.78);
    const windowMat = new THREE.MeshStandardMaterial({
      color: "#ffd68b",
      emissive: "#ffad48",
      emissiveIntensity: 2.25,
      roughness: 0.28,
    });

    const addBox = (
      size: [number, number, number],
      position: [number, number, number],
      material: THREE.Material,
      rotation?: [number, number, number],
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
      mesh.position.set(...position);
      if (rotation) mesh.rotation.set(...rotation);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      fallback.add(mesh);
      return mesh;
    };
    const addCylinder = (
      radiusTop: number,
      radiusBottom: number,
      height: number,
      position: [number, number, number],
      material: THREE.Material,
      radialSegments = 24,
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments),
        material,
      );
      mesh.position.set(...position);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      fallback.add(mesh);
      return mesh;
    };

    // A shallow bevelled meadow island gives the immediate proxy the same grounded footprint as the GLB.
    const islandBaseY = islandGroundY(0, 0) - 0.06;
    addCylinder(1.18, 1.25, 0.12, [0, islandBaseY, 0], meadowEdgeMat, 64);
    addCylinder(1.16, 1.19, 0.038, [0, islandBaseY + 0.079, 0], meadowMat, 64);

    // Cottage at the canonical Three.js coordinates from pocket-647.v1.json.
    const cottageX = POCKET647_LAYOUT.cottage.x;
    const cottageZ = -POCKET647_LAYOUT.cottage.y;
    const cottageGroundY = islandGroundY(cottageX, cottageZ);
    addBox([0.62, 0.08, 0.42], [cottageX, cottageGroundY + 0.04, cottageZ], stoneMat);
    addBox([0.54, 0.30, 0.32], [cottageX, cottageGroundY + 0.23, cottageZ], plasterMat);

    const gableShape = new THREE.Shape();
    gableShape.moveTo(-0.24, 0);
    gableShape.lineTo(0, 0.17);
    gableShape.lineTo(0.24, 0);
    gableShape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, {
      depth: 0.30,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelSize: 0.004,
      bevelThickness: 0.004,
    });
    const gable = new THREE.Mesh(gableGeo, plasterMat);
    gable.position.set(cottageX, cottageGroundY + 0.38, cottageZ - 0.15);
    gable.castShadow = true;
    gable.receiveShadow = true;
    fallback.add(gable);
    // True A-frame pitched gable roof slabs (atan2(0.17, 0.24) ≈ 0.62 rad) sitting flush on the extruded plaster gable
    addBox([0.34, 0.036, 0.40], [cottageX - 0.135, cottageGroundY + 0.472, cottageZ], roofMat, [0, 0, 0.62]);
    addBox([0.34, 0.036, 0.40], [cottageX + 0.135, cottageGroundY + 0.472, cottageZ], roofMat, [0, 0, -0.62]);
    addBox([0.07, 0.044, 0.43], [cottageX, cottageGroundY + 0.558, cottageZ], roofMat);

    // Front porch and warm window accents make the fallback read as a home on frame zero.
    const porchZ = cottageZ + 0.225;
    addBox([0.46, 0.034, 0.16], [cottageX, cottageGroundY + 0.098, porchZ], timberMat);
    addBox([0.48, 0.026, 0.18], [cottageX, cottageGroundY + 0.275, porchZ], roofMat, [-0.16, 0, 0]);
    for (const px of [-0.20, -0.08, 0.08, 0.20]) {
      addBox([0.018, 0.20, 0.018], [cottageX + px, cottageGroundY + 0.18, cottageZ + 0.25], timberMat);
    }
    for (const wx of [cottageX - 0.15, cottageX + 0.15]) {
      addBox([0.10, 0.10, 0.014], [wx, cottageGroundY + 0.23, cottageZ + 0.166], windowMat);
      addBox([0.012, 0.112, 0.020], [wx, cottageGroundY + 0.23, cottageZ + 0.178], timberMat);
      addBox([0.112, 0.012, 0.020], [wx, cottageGroundY + 0.23, cottageZ + 0.178], timberMat);
    }
    addBox([0.075, 0.16, 0.018], [cottageX, cottageGroundY + 0.16, cottageZ + 0.166], timberMat);

    // The chimney body is centered on the canonical smoke origin from pocket-647.v1.json.
    const chimneyX = POCKET647_CHIMNEY_ANCHOR.x;
    const chimneyZ = POCKET647_CHIMNEY_ANCHOR.zThree;
    const chimneyGroundY = islandGroundY(chimneyX, chimneyZ);
    addBox([0.10, 0.22, 0.10], [chimneyX, chimneyGroundY + 0.48, chimneyZ], stoneMat);
    addBox([0.12, 0.025, 0.12], [chimneyX, chimneyGroundY + 0.60, chimneyZ], stoneMat);
    addCylinder(0.018, 0.014, 0.045, [chimneyX - 0.016, chimneyGroundY + 0.635, chimneyZ], timberMat, 10);
    addCylinder(0.018, 0.014, 0.045, [chimneyX + 0.016, chimneyGroundY + 0.635, chimneyZ], timberMat, 10);

    // Arched timber footbridge over the brook from pocket-647.v1.json (exact Blender -> Three.js Y-up coords).
    const bridgeX = POCKET647_LAYOUT.bridge.x;
    const bridgeZ = -POCKET647_LAYOUT.bridge.y;
    const bridgeGroundY = islandGroundY(bridgeX, bridgeZ);
    for (let step = -4; step <= 4; step++) {
      const sx = bridgeX + step * 0.056;
      const arch = 0.052 * (1 - (step / 4.3) ** 2);
      addBox([0.052, 0.022, 0.22], [sx, bridgeGroundY + 0.10 + arch, bridgeZ], timberMat, [0, -0.14 * (step / 4.3), 0]);
    }
    for (const rz of [bridgeZ - 0.10, bridgeZ + 0.10]) {
      for (const step of [-4, -2, 0, 2, 4]) {
        const sx = bridgeX + step * 0.056;
        const arch = 0.052 * (1 - (step / 4.3) ** 2);
        addBox([0.018, 0.14, 0.018], [sx, bridgeGroundY + 0.18 + arch, rz], timberMat);
      }
      addBox([0.44, 0.018, 0.018], [bridgeX, bridgeGroundY + 0.27, rz], timberMat);
    }

    // Low pasture fence and the raised kitchen garden bed from pocket-647.v1.json.
    const gardenX = POCKET647_LAYOUT.garden.x;
    const gardenZ = -POCKET647_LAYOUT.garden.y;
    const gardenGroundY = islandGroundY(gardenX, gardenZ);
    addBox([0.44, 0.045, 0.34], [gardenX, gardenGroundY + 0.035, gardenZ], soilMat);
    for (const side of [-1, 1]) {
      addBox([0.018, 0.07, 0.38], [gardenX + side * 0.23, gardenGroundY + 0.075, gardenZ], timberMat);
      addBox([0.48, 0.07, 0.018], [gardenX, gardenGroundY + 0.075, gardenZ + side * 0.19], timberMat);
    }
    for (let row = 0; row < 4; row++) {
      addBox([0.38, 0.018, 0.042], [gardenX, gardenGroundY + 0.073, gardenZ - 0.135 + row * 0.09], soilMat);
    }
    const fenceZ = 0.79;
    for (let i = 0; i < 6; i++) {
      const fx = -0.92 + i * 0.13;
      const fy = islandGroundY(fx, fenceZ);
      addBox([0.018, 0.12, 0.018], [fx, fy + 0.06, fenceZ], timberMat);
    }
    addBox([0.68, 0.018, 0.018], [-0.59, gardenGroundY + 0.10, fenceZ], timberMat);
    addBox([0.68, 0.018, 0.018], [-0.59, gardenGroundY + 0.055, fenceZ], timberMat);

    // Obsidian Gate jambs, stepped lintel, and brass aperture trim around the live portal.
    const gateX = POCKET647_LAYOUT.gate.x;
    const gateZ = -POCKET647_LAYOUT.gate.y;
    const gateGroundY = islandGroundY(gateX, gateZ);
    addBox([0.74, 0.05, 0.42], [gateX, gateGroundY + 0.025, gateZ], stoneMat);
    addBox([0.62, 0.035, 0.28], [gateX, gateGroundY + 0.067, gateZ], obsidianMat);
    for (const side of [-1, 1]) {
      addBox([0.10, 0.63, 0.16], [gateX + side * 0.235, gateGroundY + 0.315, gateZ], obsidianMat);
      addBox([0.025, 0.58, 0.18], [gateX + side * 0.285, gateGroundY + 0.30, gateZ], obsidianMat);
      addBox([0.014, 0.58, 0.012], [gateX + side * 0.186, gateGroundY + 0.30, gateZ + 0.088], brassMat);
    }
    addBox([0.59, 0.085, 0.18], [gateX, gateGroundY + 0.665, gateZ], obsidianMat);
    addBox([0.64, 0.028, 0.20], [gateX, gateGroundY + 0.72, gateZ], obsidianMat);
    addBox([0.39, 0.014, 0.012], [gateX, gateGroundY + 0.645, gateZ + 0.088], brassMat);

    // Obsidian and antique-brass ecosphere pedestal from pocket-647.v1.json.
    const pedestalX = POCKET647_LAYOUT.pedestal.x;
    const pedestalZ = -POCKET647_LAYOUT.pedestal.y;
    const pedestalGroundY = islandGroundY(pedestalX, pedestalZ);
    addCylinder(0.09, 0.11, 0.035, [pedestalX, pedestalGroundY + 0.018, pedestalZ], obsidianMat);
    addCylinder(0.07, 0.07, 0.016, [pedestalX, pedestalGroundY + 0.043, pedestalZ], brassMat);
    addCylinder(0.032, 0.028, 0.060, [pedestalX, pedestalGroundY + 0.081, pedestalZ], obsidianMat);
    addCylinder(0.052, 0.058, 0.016, [pedestalX, pedestalGroundY + 0.119, pedestalZ], brassMat);
  }

  ensureSanctuaryGlbLoaded(ctx: EngineContext): void {
    if (this.isDisposed() || this.sanctuaryGlbLoaded || this.sanctuaryGlbLoading) return;
    this.sanctuaryGlbLoading = true;
    const loadOptions = {
      preserveScale: true,
      castShadow: true,
      receiveShadow: true,
      priority: "high" as const,
    };
    void ctx.assets
      .loadNormalizedGLB("./models/pocket_universe_647.glb", 1, loadOptions)
      .then((diorama) => {
        this.sanctuaryGlbLoading = false;
        if (!diorama || this.isDisposed()) return;
        diorama.traverse((child) => {
          if (!(child instanceof THREE.Mesh)) return;
          const materials = Array.isArray(child.material) ? child.material : [child.material];
          for (const material of materials) {
            if (
              material instanceof THREE.MeshStandardMaterial ||
              material instanceof THREE.MeshPhysicalMaterial
            ) {
              material.normalScale.setScalar(1.08);
              material.envMapIntensity = 0.85;
              if (!material.transparent && material.metalness < 0.2) {
                material.roughness = Math.max(material.roughness, 0.78);
              }
            }
          }
          child.castShadow = true;
          child.receiveShadow = true;
        });
        this.sanctuaryGlbLoaded = true;
        this.sanctuaryFallback.visible = false;
        if (this.sanctuaryFallback.children.length > 0) {
          ctx.disposeTree(this.sanctuaryFallback);
          this.sanctuaryFallback.clear();
        }
        this.sanctuaryGroup.add(diorama);
        ctx.renderer.shadowMap.needsUpdate = true;
      })
      .catch(() => {
        this.sanctuaryGlbLoading = false;
      });
  }

}

export function buildPocketPortal(
  ctx: EngineContext,
  sanctuaryGroup: THREE.Group,
) {
  const smokeN = 36;
  const smokeGeo = new THREE.BufferGeometry();
  const chimX = POCKET647_CHIMNEY_ANCHOR.x;
  const chimZ = POCKET647_CHIMNEY_ANCHOR.zThree;
  const chimY =
    islandGroundY(POCKET647_LAYOUT.cottage.x, -POCKET647_LAYOUT.cottage.y) +
    POCKET647_CHIMNEY_ANCHOR.rimOffsetAboveGround;
  const smokePos = new Float32Array(smokeN * 3);
  const smokePhase = new Float32Array(smokeN);
  for (let i = 0; i < smokeN; i++) {
    smokePos[i * 3] = chimX;
    smokePos[i * 3 + 1] = chimY;
    smokePos[i * 3 + 2] = chimZ;
    smokePhase[i] = i / smokeN;
  }
  smokeGeo.setAttribute("position", new THREE.BufferAttribute(smokePos, 3));
  smokeGeo.setAttribute("aPhase", new THREE.BufferAttribute(smokePhase, 1));
  const smokePoints = new THREE.Points(
    smokeGeo,
    createPocketShaderMaterial("pocket.smoke", {
      uniforms: {
        uTime: ctx.uGlobalTime,
        uOrigin: { value: new THREE.Vector3(chimX, chimY, chimZ) },
      },
      transparent: true,
      depthWrite: false,
    }),
  );
  smokePoints.frustumCulled = false;
  sanctuaryGroup.add(smokePoints);

  // 5. Morris–Thorne 3D portal aperture nestled inside the matte-black monolithic Gate/Door
  const portalMat = createPocketShaderMaterial("pocket.portal", {
    uniforms: {
      uTime: { value: 0 },
      uThroatB0: { value: 0.55 },
      uRecollapse: { value: 1.0 },
      uPortalCenter: { value: new THREE.Vector3(0, 0, 0) },
      uPortalScale: { value: 1.0 },
      uStarEnvMap: { value: ctx.assets.milkyWayTex },
      uHasStarEnv: { value: ctx.assets.milkyWayTex.image ? 1 : 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const gateY = islandGroundY(0, -0.64) - 0.01;
  const portalApertureMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.365, 0.575),
    portalMat,
  );
  portalApertureMesh.position.set(0, gateY + 0.368, -0.64);
  sanctuaryGroup.add(portalApertureMesh);
  return {
    smokePoints, portalMat, portalApertureMesh,
  };
}
