import * as THREE from "three";
import type { EngineContext } from "../../types";
import { computeChimneyRimAnchor } from "../../../data/layoutHash";
import { createPocketShaderMaterial, islandGroundY, POCKET647_LAYOUT } from "./PocketTerrainBuilder";

const POCKET647_CHIMNEY_ANCHOR = computeChimneyRimAnchor(POCKET647_LAYOUT);
const BRIDGE_STEP_X = 0.056;
const BRIDGE_HALF_SPAN = 4.2 * BRIDGE_STEP_X;
const BRIDGE_ARCH_RISE = 0.064;
const BRIDGE_DECK_BASE_Y = 0.018;
const BRIDGE_PLANK_THICKNESS = 0.016;

function bridgeArchRise(dx: number): number {
  const u = dx / BRIDGE_HALF_SPAN;
  return BRIDGE_ARCH_RISE * (1 - u * u);
}

function buildCurvedArchBeamGeometry(
  halfSpanX: number,
  depthZ: number,
  topOffsetY: number,
  crownThickness: number,
  haunchExtraThickness: number,
  segments = 24,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const dx = -halfSpanX + 2 * halfSpanX * t;
    const yTop = topOffsetY + bridgeArchRise(dx);
    if (i === 0) shape.moveTo(dx, yTop);
    else shape.lineTo(dx, yTop);
  }
  for (let i = segments; i >= 0; i--) {
    const t = i / segments;
    const dx = -halfSpanX + 2 * halfSpanX * t;
    const u = dx / BRIDGE_HALF_SPAN;
    const thick = crownThickness + haunchExtraThickness * Math.min(1.2, u * u);
    const yBot = topOffsetY + bridgeArchRise(dx) - thick;
    shape.lineTo(dx, yBot);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depthZ,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.translate(0, 0, -depthZ * 0.5);
  geo.computeVertexNormals();
  return geo;
}

export class PocketStructuresBuilder {
  readonly sanctuaryFallback = new THREE.Group();
  readonly bridgeSupports = new THREE.Group();
  readonly sanctuaryDetails = new THREE.Group();
  private sanctuaryGlbLoading = false;
  sanctuaryGlbLoaded = false;

  constructor(private readonly sanctuaryGroup: THREE.Group, private readonly isDisposed: () => boolean) {}

  build(ctx: EngineContext): void {
    this.bridgeSupports.name = "pocket-bridge-supports";
    this.sanctuaryDetails.name = "pocket-sanctuary-details";
    this.buildGroundedBridgeSupports();
    this.buildPersistentSanctuaryDetails();
    this.sanctuaryGroup.add(this.bridgeSupports, this.sanctuaryDetails, this.sanctuaryFallback);
    this.buildSanctuaryFallback();
    this.ensureSanctuaryGlbLoaded(ctx);
  }

  /**
   * Persistent architectural grounding & Returners relief details that remain active with the GLB:
   *  - Deep stone/timber kitchen garden foundation skirt extending -0.08 below the lowest downslope corner
   *  - Chamfered obsidian pilasters & engraved antique-brass Returners relief frames on the Gate jambs & lintel
   *  - Polished obsidian & antique-brass collar seat around the 5-kg ecosphere pedestal
   */
  private buildPersistentSanctuaryDetails(): void {
    const details = this.sanctuaryDetails;
    details.clear();

    const gardenStoneMat = new THREE.MeshStandardMaterial({
      color: "#6b665b",
      roughness: 0.92,
      metalness: 0.02,
    });
    const gardenTimberMat = new THREE.MeshStandardMaterial({
      color: "#5f3e26",
      roughness: 0.84,
      metalness: 0.0,
    });
    const obsidianMat = new THREE.MeshStandardMaterial({
      color: "#15181e",
      roughness: 0.24,
      metalness: 0.68,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: "#c89748",
      emissive: "#4a300c",
      emissiveIntensity: 0.16,
      roughness: 0.28,
      metalness: 0.84,
    });

    const addDetail = (
      name: string,
      geo: THREE.BufferGeometry,
      material: THREE.Material,
      pos: [number, number, number],
      rot?: [number, number, number],
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(geo, material);
      mesh.name = name;
      mesh.position.set(...pos);
      if (rot) mesh.rotation.set(...rot);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      details.add(mesh);
      return mesh;
    };

    // 1. Kitchen garden bed foundation plinth extending -0.08 below lowest corner islandGroundY
    const gardenX = POCKET647_LAYOUT.garden.x;
    const gardenZ = -POCKET647_LAYOUT.garden.y;
    const centerGroundY = islandGroundY(gardenX, gardenZ);
    let minCornerY = centerGroundY;
    for (const sx of [-0.22, 0.22]) {
      for (const sz of [-0.21, 0.21]) {
        minCornerY = Math.min(minCornerY, islandGroundY(gardenX + sx, gardenZ + sz));
      }
    }
    const foundationBottomY = minCornerY - 0.08;
    const foundationTopY = centerGroundY + 0.014;
    const foundationH = Math.max(0.08, foundationTopY - foundationBottomY);
    addDetail(
      "garden-foundation-stone-plinth",
      new THREE.BoxGeometry(0.438, foundationH, 0.422),
      gardenStoneMat,
      [gardenX, foundationBottomY + foundationH * 0.5, gardenZ],
    );
    // Lower weathered timber skirt collar flush beneath the GLB garden walls tying seamlessly into the stone plinth
    const skirtTopY = centerGroundY + 0.020;
    const skirtBotY = minCornerY - 0.012;
    const skirtH = Math.max(0.030, skirtTopY - skirtBotY);
    for (const side of [-1, 1] as const) {
      addDetail(
        `garden-skirt-x-${side < 0 ? "w" : "e"}`,
        new THREE.BoxGeometry(0.018, skirtH, 0.436),
        gardenTimberMat,
        [gardenX + side * 0.216, skirtBotY + skirtH * 0.5, gardenZ],
      );
      addDetail(
        `garden-skirt-z-${side < 0 ? "n" : "s"}`,
        new THREE.BoxGeometry(0.448, skirtH, 0.018),
        gardenTimberMat,
        [gardenX, skirtBotY + skirtH * 0.5, gardenZ + side * 0.207],
      );
    }
    // Corner anchor posts driven -0.08 below islandGroundY
    const postTopY = centerGroundY + 0.044;
    const postH = postTopY - foundationBottomY;
    for (const sx of [-0.216, 0.216]) {
      for (const sz of [-0.207, 0.207]) {
        addDetail(
          "garden-corner-post",
          new THREE.BoxGeometry(0.022, postH, 0.022),
          gardenTimberMat,
          [gardenX + sx, foundationBottomY + postH * 0.5, gardenZ + sz],
        );
      }
    }

    // 2. Beveled Returners relief frames & antique-brass cosmological inlays on the Obsidian Gate jambs & lintel
    const gateX = POCKET647_LAYOUT.gate.x;
    const gateZ = -POCKET647_LAYOUT.gate.y;
    const gateY = islandGroundY(gateX, gateZ) - POCKET647_LAYOUT.gate.groundInset;
    const jambFrontZ = gateZ + 0.081;
    for (const side of [-1, 1] as const) {
      const jx = gateX + side * 0.235;
      // Stepped beveled outer pilaster edge + recessed vertical panel frame
      addDetail(
        `gate-relief-bevel-${side < 0 ? "l" : "r"}`,
        new THREE.BoxGeometry(0.016, 0.615, 0.016),
        obsidianMat,
        [jx + side * 0.036, gateY + 0.372, jambFrontZ],
        [0, Math.PI * 0.25, 0],
      );
      addDetail(
        `gate-relief-pilaster-${side < 0 ? "l" : "r"}`,
        new THREE.BoxGeometry(0.056, 0.585, 0.010),
        obsidianMat,
        [jx, gateY + 0.372, jambFrontZ - 0.002],
      );
      // Twin slender vertical antique-brass Returners channels flanking the carved face
      for (const ox of [-0.019, 0.019]) {
        addDetail(
          "gate-returners-brass-rail",
          new THREE.BoxGeometry(0.0045, 0.545, 0.006),
          brassMat,
          [jx + ox, gateY + 0.372, jambFrontZ + 0.004],
        );
      }
      // Engraved geometric Returners epoch glyph bars across each jamb
      for (let g = 0; g < 6; g++) {
        const gy = gateY + 0.145 + g * 0.092;
        const barW = g % 2 === 0 ? 0.042 : 0.026;
        addDetail(
          "gate-returners-glyph",
          new THREE.BoxGeometry(barW, 0.0055, 0.006),
          brassMat,
          [jx, gy, jambFrontZ + 0.0045],
        );
      }
    }
    // Stepped obsidian frieze & Returners brass cornice bar across the lintel face
    const lintelFrontZ = gateZ + 0.092;
    addDetail(
      "gate-lintel-frieze-frame",
      new THREE.BoxGeometry(0.56, 0.052, 0.012),
      obsidianMat,
      [gateX, gateY + 0.708, lintelFrontZ - 0.002],
    );
    addDetail(
      "gate-lintel-frieze-brass",
      new THREE.BoxGeometry(0.52, 0.0055, 0.006),
      brassMat,
      [gateX, gateY + 0.708, lintelFrontZ + 0.005],
    );
    for (const mx of [-0.14, 0, 0.14]) {
      addDetail(
        "gate-lintel-emblem",
        new THREE.BoxGeometry(mx === 0 ? 0.042 : 0.016, 0.020, 0.006),
        brassMat,
        [gateX + mx, gateY + 0.708, lintelFrontZ + 0.006],
      );
    }

    // 3. Polished obsidian & antique-brass collar trim elevating the ecosphere plinth
    const pedX = POCKET647_LAYOUT.pedestal.x;
    const pedZ = -POCKET647_LAYOUT.pedestal.y;
    const pedY = islandGroundY(pedX, pedZ) - POCKET647_LAYOUT.pedestal.groundInset;
    addDetail(
      "pedestal-obsidian-collar",
      new THREE.CylinderGeometry(0.090, 0.104, 0.024, 24),
      obsidianMat,
      [pedX, pedY + 0.010, pedZ],
    );
    addDetail(
      "pedestal-brass-ring",
      new THREE.TorusGeometry(0.056, 0.0055, 10, 28),
      brassMat,
      [pedX, pedY + 0.114, pedZ],
      [Math.PI / 2, 0, 0],
    );
  }

  /**
   * Persistent stone bank abutments and continuous curved timber arch stringers aligned to
   * POCKET647_LAYOUT.bridge so zero bridge planks ever float in mid-air (both with GLB and fallback).
   */
  private buildGroundedBridgeSupports(): void {
    const supports = this.bridgeSupports;
    supports.clear();

    const bridgeX = POCKET647_LAYOUT.bridge.x;
    const bridgeZ = -POCKET647_LAYOUT.bridge.y;

    const stoneMat = new THREE.MeshStandardMaterial({
      color: "#7c776b",
      roughness: 0.90,
      metalness: 0,
    });
    const stringerTimberMat = new THREE.MeshStandardMaterial({
      color: "#573924",
      roughness: 0.84,
      metalness: 0,
    });

    const addSupportMesh = (
      name: string,
      geo: THREE.BufferGeometry,
      material: THREE.Material,
      position: [number, number, number],
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(geo, material);
      mesh.name = name;
      mesh.position.set(...position);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      supports.add(mesh);
      return mesh;
    };

    // Solid fieldstone bank abutments deeply rooted below islandGroundY on both riverbanks
    // plus flanking masonry cheek piers rising cleanly above the meadow turf beside the bridge approach.
    for (const side of [-1, 1] as const) {
      const label = side < 0 ? "west" : "east";
      const ax = bridgeX + side * 0.252;
      const bankGroundY = islandGroundY(ax, bridgeZ);
      const baseBottomY = Math.min(-0.084, bankGroundY - 0.085);
      const baseTopY = 0.020;
      const baseH = baseTopY - baseBottomY;
      addSupportMesh(
        `bridge-abutment-${label}`,
        new THREE.BoxGeometry(0.112, baseH, 0.236),
        stoneMat,
        [ax, baseBottomY + baseH * 0.5, bridgeZ],
      );
      for (const zSide of [-1, 1] as const) {
        const pierBottomY = Math.min(-0.080, bankGroundY - 0.08);
        const pierTopY = Math.max(0.056, bankGroundY + 0.020);
        const pierH = pierTopY - pierBottomY;
        addSupportMesh(
          `bridge-cheek-pier-${label}-${zSide < 0 ? "n" : "s"}`,
          new THREE.BoxGeometry(0.096, pierH, 0.034),
          stoneMat,
          [ax, pierBottomY + pierH * 0.5, bridgeZ + zSide * 0.118],
        );
      }
    }

    // Twin continuous curved oak arch stringers hugging the underside of all 9 bridge planks
    // and socketing seamlessly into both stone bank abutments.
    const plankUndersideBaseY = BRIDGE_DECK_BASE_Y - BRIDGE_PLANK_THICKNESS * 0.5 - 0.0005;
    const stringerGeo = buildCurvedArchBeamGeometry(0.252, 0.024, plankUndersideBaseY, 0.024, 0.018, 24);
    for (const zSide of [-1, 1] as const) {
      addSupportMesh(
        `bridge-arch-stringer-${zSide < 0 ? "n" : "s"}`,
        stringerGeo,
        stringerTimberMat,
        [bridgeX, 0, bridgeZ + zSide * 0.074],
      );
    }

    // Continuous dark-oak under-deck soffit spine beneath the plank seams so no air gap slices between planks.
    const soffitGeo = buildCurvedArchBeamGeometry(0.232, 0.128, plankUndersideBaseY - 0.0005, 0.011, 0.004, 24);
    addSupportMesh(
      "bridge-deck-soffit",
      soffitGeo,
      stringerTimberMat,
      [bridgeX, 0, bridgeZ],
    );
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

    // Arched timber footbridge deck & railings seated directly on bridgeSupports (exact Blender -> Three.js Y-up coords).
    const bridgeX = POCKET647_LAYOUT.bridge.x;
    const bridgeZ = -POCKET647_LAYOUT.bridge.y;
    for (let step = -4; step <= 4; step++) {
      const dx = step * BRIDGE_STEP_X;
      const sx = bridgeX + dx;
      const arch = bridgeArchRise(dx);
      const slope = (-2 * BRIDGE_ARCH_RISE * (dx / BRIDGE_HALF_SPAN)) / BRIDGE_HALF_SPAN;
      const pitchZ = Math.atan(slope);
      const plank = addBox(
        [0.052, BRIDGE_PLANK_THICKNESS, 0.195],
        [sx, BRIDGE_DECK_BASE_Y + arch, bridgeZ],
        timberMat,
        [0, 0, pitchZ],
      );
      plank.name = `fallback-bridge-plank-${step + 4}`;
    }
    for (const rz of [bridgeZ - 0.090, bridgeZ + 0.090]) {
      for (const step of [-4, -2, 0, 2, 4]) {
        const dx = step * BRIDGE_STEP_X;
        const sx = bridgeX + dx;
        const arch = bridgeArchRise(dx);
        const post = addBox([0.016, 0.120, 0.016], [sx, 0.068 + arch, rz], timberMat);
        post.name = "fallback-bridge-post";
      }
      for (let seg = -4; seg < 4; seg++) {
        const dx0 = seg * BRIDGE_STEP_X;
        const dx1 = (seg + 1) * BRIDGE_STEP_X;
        const sx0 = bridgeX + dx0;
        const sx1 = bridgeX + dx1;
        const ry0 = 0.124 + bridgeArchRise(dx0);
        const ry1 = 0.124 + bridgeArchRise(dx1);
        const segLen = Math.hypot(sx1 - sx0, ry1 - ry0) + 0.008;
        const railPitchZ = Math.atan2(ry1 - ry0, sx1 - sx0);
        addBox(
          [segLen, 0.016, 0.018],
          [0.5 * (sx0 + sx1), 0.5 * (ry0 + ry1), rz],
          timberMat,
          [0, 0, railPitchZ],
        );
      }
    }

    // Low pasture fence and the raised kitchen garden bed from pocket-647.v1.json (skirt rooted -0.08 below terrain).
    const gardenX = POCKET647_LAYOUT.garden.x;
    const gardenZ = -POCKET647_LAYOUT.garden.y;
    const gardenGroundY = islandGroundY(gardenX, gardenZ);
    const minGardenY = Math.min(
      islandGroundY(gardenX - 0.23, gardenZ - 0.21),
      islandGroundY(gardenX + 0.23, gardenZ - 0.21),
      islandGroundY(gardenX - 0.23, gardenZ + 0.21),
      islandGroundY(gardenX + 0.23, gardenZ + 0.21),
    );
    const bedBotY = minGardenY - 0.08;
    const bedTopY = gardenGroundY + 0.06;
    const bedH = bedTopY - bedBotY;
    addBox([0.45, bedH, 0.42], [gardenX, bedBotY + bedH * 0.5, gardenZ], soilMat);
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
  // Opaque depth-writing aperture ensures transparent brook water behind the gate can never sort or bleed over it.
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
    transparent: false,
    depthTest: true,
    depthWrite: true,
    side: THREE.DoubleSide,
  });
  const gateY = islandGroundY(0, -0.64) - 0.01;
  const portalApertureMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.365, 0.575),
    portalMat,
  );
  portalApertureMesh.name = "pocket-portal-aperture";
  portalApertureMesh.renderOrder = 3;
  portalApertureMesh.position.set(0, gateY + 0.368, -0.64);
  sanctuaryGroup.add(portalApertureMesh);
  return {
    smokePoints, portalMat, portalApertureMesh,
  };
}
