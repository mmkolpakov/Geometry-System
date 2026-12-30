import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { getActCameraPreset } from "../data/sceneProfiles";
import { useObservatoryStore, type ActId, type ObservatoryState } from "../state/observatoryStore";
import { hideNonActiveScenes } from "./ObservatoryEngine";
import { makeTestContext } from "./sceneTestContext";
import { DimensionsScene } from "./scenes/DimensionsScene";
import {
  computeFoilWaveRadius,
  FLATTEN_PLANET_SPREAD_MAX,
  FLATTEN_SUN_RADIUS,
  FLATTEN_SUN_SPREAD_MAX,
  FOIL_ORIGIN_X,
} from "./scenes/dimensions/DimensionsFoilBuilder";
import {
  computePocketCameraFloorY,
  PocketUniverseScene,
} from "./scenes/PocketUniverseScene";
import {
  islandGroundY,
  pastoralTerrainY,
  POCKET647_LAYOUT,
} from "./scenes/pocket/PocketTerrainBuilder";
import { WORMHOLE_PORTAL_FRAGMENT } from "./shaders/cosmosRelativity";
import { PASTORAL_SKY_FRAGMENT } from "./shaders/pocketUniverse";

describe("Act 08 & Act 09 non-heuristic geometric, visibility, scale, and render-order oracle", () => {
  describe("Act 08 — Zero stale-scene / Droplet flash & honest 2D Foil Solar System scale", () => {
    it("immediately hides previous scenes on act switch so stale acts never flash during async chunk load", () => {
      const solarGroup = new THREE.Group();
      const dropletGroup = new THREE.Group();
      const dimGroup = new THREE.Group();
      solarGroup.visible = true;
      dropletGroup.visible = true;
      dimGroup.visible = false;

      const controllers = new Map<ActId, { group: THREE.Group }>([
        ["red-coast", { group: solarGroup }],
        ["droplet-qcd", { group: dropletGroup }],
      ]);

      // Switching to unloaded Act 08 ("dimensions"): all prior resident scenes must hide immediately
      hideNonActiveScenes(controllers, "dimensions");
      expect(solarGroup.visible).toBe(false);
      expect(dropletGroup.visible).toBe(false);

      // Once Act 08 loads and registers, only Act 08 is visible
      controllers.set("dimensions", { group: dimGroup });
      hideNonActiveScenes(controllers, "dimensions");
      expect(solarGroup.visible).toBe(false);
      expect(dropletGroup.visible).toBe(false);
      expect(dimGroup.visible).toBe(true);
    });

    it("hides slice4DGroup, vaultGroup, and droplet4DHull immediately on onEnter() in flatten2d and non-vault slice4d modes", () => {
      const ctx = makeTestContext();
      const base = useObservatoryStore.getState();
      const scene = new DimensionsScene(ctx);
      try {
        const flattenState: ObservatoryState = {
          ...base,
          act: "dimensions",
          dimMode: "flatten2d",
          dimObject: "vault4d",
          flattenProgress: 0,
          testMode: true,
        };
        scene.onEnter(ctx, flattenState);
        expect(scene.slice4DGroup.visible).toBe(false);
        expect(scene.vaultGroup.visible).toBe(false);
        expect(scene.droplet4DHull.visible).toBe(false);
        expect(scene.flatten2DGroup.visible).toBe(true);

        const tesseractState: ObservatoryState = {
          ...base,
          act: "dimensions",
          dimMode: "slice4d",
          dimObject: "tesseract",
          sliceW: 0,
          testMode: true,
        };
        scene.onEnter(ctx, tesseractState);
        expect(scene.slice4DGroup.visible).toBe(true);
        expect(scene.flatten2DGroup.visible).toBe(false);
        expect(scene.vaultGroup.visible).toBe(false);
        expect(scene.droplet4DHull.visible).toBe(false);
        expect(scene.polytopeStruts.visible).toBe(true);

        const vaultState: ObservatoryState = {
          ...base,
          act: "dimensions",
          dimMode: "slice4d",
          dimObject: "vault4d",
          sliceW: 0,
          testMode: true,
        };
        scene.onEnter(ctx, vaultState);
        expect(scene.slice4DGroup.visible).toBe(true);
        expect(scene.vaultGroup.visible).toBe(true);
        expect(scene.droplet4DHull.visible).toBe(true);
        expect(scene.flatten2DGroup.visible).toBe(false);
      } finally {
        scene.dispose(ctx);
      }
    });

    it("keeps Sun, planets, rings, and Pluto halo strictly non-overlapping and proportional across flattenProgress 0.0, 0.5, 1.0", () => {
      const ctx = makeTestContext();
      const base = useObservatoryStore.getState();
      const scene = new DimensionsScene(ctx);
      try {
        expect(scene.flattenPlanets.length).toBe(9);

        const jupiter = scene.flattenPlanets.find((p) => p.id === "jupiter")!;
        const earth = scene.flattenPlanets.find((p) => p.id === "earth")!;
        const mercury = scene.flattenPlanets.find((p) => p.id === "mercury")!;
        const pluto = scene.flattenPlanets.find((p) => p.id === "pluto")!;

        // Honest relative planet proportions (Jupiter <= 0.32 Sun in both 3D & 2D; Pluto smaller than Mercury & Earth)
        const jup3DRatio = jupiter.mesh.scale.x / FLATTEN_SUN_RADIUS;
        const jup2DRatio =
          (jupiter.mesh.scale.x * FLATTEN_PLANET_SPREAD_MAX) /
          (FLATTEN_SUN_RADIUS * FLATTEN_SUN_SPREAD_MAX);
        expect(jup3DRatio).toBeLessThanOrEqual(0.32);
        expect(jup2DRatio).toBeLessThanOrEqual(0.32);
        expect(pluto.mesh.scale.x).toBeLessThan(mercury.mesh.scale.x);
        expect(pluto.mesh.scale.x).toBeLessThan(earth.mesh.scale.x);

        // Dual-Vector Foil origin sits strictly outside Pluto's orbit and full wave sweeps past Pluto's far side
        expect(pluto.radius).toBeLessThan(FOIL_ORIGIN_X);
        expect(FOIL_ORIGIN_X + pluto.radius).toBeLessThan(computeFoilWaveRadius(1.0));

        for (const progress of [0.0, 0.5, 1.0]) {
          const state: ObservatoryState = {
            ...base,
            act: "dimensions",
            dimMode: "flatten2d",
            flattenProgress: progress,
            flattenAnimating: false,
            testMode: true,
          };
          scene.onEnter(ctx, state);
          scene.update(0.016, progress * 10, state, ctx, []);

          const sunOuterR = FLATTEN_SUN_RADIUS * Math.max(1, Math.abs(scene.flatSunMesh.scale.x));
          const effR = (p: (typeof scene.flattenPlanets)[number]) => {
            const c = Number(p.mat.uniforms.uCollapse.value ?? 0);
            const spread = 1 + c * (FLATTEN_PLANET_SPREAD_MAX - 1);
            const atmoR = p.atmoRadiusMult * spread;
            const ringR = p.ringOuterMult;
            const haloR = p.museumHalo ? 1.72 * spread : 0;
            return Math.abs(p.mesh.scale.x) * Math.max(spread, atmoR, ringR, haloR);
          };

          const sunMercuryGap = scene.flattenPlanets[0].radius - sunOuterR - effR(scene.flattenPlanets[0]);
          expect(sunMercuryGap, `Sun->Mercury gap at f=${progress}`).toBeGreaterThan(0.12);

          let minGap = sunMercuryGap;
          for (let i = 1; i < scene.flattenPlanets.length; i++) {
            const prev = scene.flattenPlanets[i - 1];
            const cur = scene.flattenPlanets[i];
            const gap = cur.radius - prev.radius - (effR(prev) + effR(cur));
            expect(gap, `${prev.id}->${cur.id} gap at f=${progress}`).toBeGreaterThan(0.12);
            minGap = Math.min(minGap, gap);
          }
          expect(minGap).toBeGreaterThan(0.12);

          const diag = scene.getDiagnostics(state);
          expect(diag.ready).toBe(true);
          expect(Number(diag.metrics.minOrbitClearance)).toBeGreaterThan(0.12);
        }
      } finally {
        scene.dispose(ctx);
      }
    });
  });

  describe("Act 09 — Pocket Universe 647 camera floor, grounded bridge, and clean portal depth/shader", () => {
    it("clamps pocket-universe polar angle <= 1.30, disables underground panning, and enforces hard terrain camera floor", () => {
      const preset = getActCameraPreset("pocket-universe");
      expect(preset.maxPolarAngle).toBeDefined();
      expect(preset.maxPolarAngle!).toBeLessThanOrEqual(1.3);
      expect(preset.enablePan).toBe(false);

      // Initial preset polar angle must lie strictly inside [minPolarAngle, maxPolarAngle]
      const offset = new THREE.Vector3(
        preset.pos[0] - preset.target[0],
        preset.pos[1] - preset.target[1],
        preset.pos[2] - preset.target[2],
      );
      const initialPhi = Math.acos(offset.y / offset.length());
      expect(initialPhi).toBeGreaterThanOrEqual(preset.minPolarAngle ?? 0);
      expect(initialPhi).toBeLessThanOrEqual(preset.maxPolarAngle!);

      // Hard camera floor prevents flipping underground at both sanctuary center and outer hills
      const ctx = makeTestContext();
      const scene = new PocketUniverseScene(ctx);
      try {
        const portalState: ObservatoryState = {
          ...useObservatoryStore.getState(),
          act: "pocket-universe",
          wormholeView: "portal3d",
          testMode: true,
        };
        for (const [cx, cz] of [
          [0.0, 0.5],
          [-0.5, -0.2],
          [1.34, 2.06],
          [3.5, -2.8],
        ] as const) {
          const cam = new THREE.PerspectiveCamera(38, 16 / 9, 0.08, 1200);
          cam.position.set(cx, -1.5, cz);
          cam.up.set(0, -1, 0);
          const target = new THREE.Vector3(0, -0.8, 0);
          scene.clampCameraPose(cam, target, portalState);

          const expectedFloor = computePocketCameraFloorY(cx, cz);
          expect(cam.position.y).toBeGreaterThanOrEqual(expectedFloor - 1e-6);
          if (Math.hypot(cx, cz) <= 1.24) {
            expect(cam.position.y).toBeGreaterThanOrEqual(islandGroundY(cx, cz) + 0.16 - 1e-6);
          } else {
            expect(cam.position.y).toBeGreaterThanOrEqual(pastoralTerrainY(cx, cz) + 0.16 - 1e-6);
          }
          expect(cam.up.y).toBe(1);
          expect(target.y).toBeGreaterThan(0);
        }
      } finally {
        scene.dispose(ctx);
      }
    });

    it("grounds both stone bridge abutments below riverbank terrain and seats every bridge plank flush on curved arch stringers", () => {
      const ctx = makeTestContext();
      const scene = new PocketUniverseScene(ctx);
      try {
        scene.group.updateMatrixWorld(true);

        const bridgeSupports = scene.group.getObjectByName("pocket-bridge-supports");
        expect(bridgeSupports).toBeDefined();

        // Both stone bank abutments must extend strictly below islandGroundY on their respective riverbanks
        for (const name of ["bridge-abutment-west", "bridge-abutment-east"] as const) {
          const abutment = bridgeSupports!.getObjectByName(name) as THREE.Mesh | undefined;
          expect(abutment, `Missing ${name}`).toBeInstanceOf(THREE.Mesh);
          const box = new THREE.Box3().setFromObject(abutment!);
          const center = box.getCenter(new THREE.Vector3());
          const groundY = islandGroundY(center.x, center.z);
          expect(box.min.y, `${name} bottom must root below riverbank groundY`).toBeLessThanOrEqual(
            groundY - 0.05,
          );
          expect(box.max.y, `${name} top must reach deck/stringer footing`).toBeGreaterThan(0.015);
        }

        // Twin curved arch stringers must span continuously between both abutments
        const northStringer = bridgeSupports!.getObjectByName("bridge-arch-stringer-n") as THREE.Mesh;
        const southStringer = bridgeSupports!.getObjectByName("bridge-arch-stringer-s") as THREE.Mesh;
        expect(northStringer).toBeInstanceOf(THREE.Mesh);
        expect(southStringer).toBeInstanceOf(THREE.Mesh);

        const stringerBoxN = new THREE.Box3().setFromObject(northStringer);
        const stringerBoxS = new THREE.Box3().setFromObject(southStringer);
        const bridgeX = POCKET647_LAYOUT.bridge.x;
        expect(stringerBoxN.min.x).toBeLessThanOrEqual(bridgeX - 0.24);
        expect(stringerBoxN.max.x).toBeGreaterThanOrEqual(bridgeX + 0.24);
        expect(stringerBoxS.min.x).toBeLessThanOrEqual(bridgeX - 0.24);
        expect(stringerBoxS.max.x).toBeGreaterThanOrEqual(bridgeX + 0.24);

        // Every fallback bridge plank must rest directly on top of the curved arch stringers (ZERO floating planks, ZERO yaw twist)
        const planks: THREE.Mesh[] = [];
        scene.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.name.startsWith("fallback-bridge-plank-")) {
            planks.push(obj);
          }
        });
        expect(planks).toHaveLength(9);

        const raycaster = new THREE.Raycaster();
        const down = new THREE.Vector3(0, -1, 0);
        for (const plank of planks) {
          expect(plank.rotation.y).toBe(0);
          const pBox = new THREE.Box3().setFromObject(plank);
          const pCenter = pBox.getCenter(new THREE.Vector3());
          // Raycast straight down from each plank center onto bridgeSupports (stringers + soffit + abutments)
          raycaster.set(new THREE.Vector3(pCenter.x, pBox.max.y + 0.02, pCenter.z), down);
          const hits = raycaster.intersectObject(bridgeSupports!, true);
          expect(hits.length, `Plank ${plank.name} must have structural support directly beneath it`).toBeGreaterThan(0);
          const supportTopY = hits[0].point.y;
          const verticalGap = pBox.min.y - supportTopY;
          expect(
            verticalGap,
            `Plank ${plank.name} must not float above arch stringers/soffit`,
          ).toBeLessThanOrEqual(0.01);
        }
      } finally {
        scene.dispose(ctx);
      }
    });

    it("configures opaque depth-writing portal aperture above transparent brook water and eliminates reddish halo terms in WORMHOLE_PORTAL_FRAGMENT", () => {
      const ctx = makeTestContext();
      const scene = new PocketUniverseScene(ctx);
      try {
        const portalMesh = scene.group.getObjectByName("pocket-portal-aperture") as THREE.Mesh | undefined;
        const brookMesh = scene.group.getObjectByName("pocket-brook-water") as THREE.Mesh | undefined;
        expect(portalMesh).toBeInstanceOf(THREE.Mesh);
        expect(brookMesh).toBeInstanceOf(THREE.Mesh);

        const portalMat = portalMesh!.material as THREE.ShaderMaterial;
        const brookMat = brookMesh!.material as THREE.ShaderMaterial;

        // Opaque depth-writing portal guarantees hardware Z-buffer occludes behind-the-gate brook water
        expect(portalMat.transparent).toBe(false);
        expect(portalMat.depthWrite).toBe(true);
        expect(portalMat.depthTest).toBe(true);
        expect(brookMat.transparent).toBe(true);
        expect(brookMat.depthTest).toBe(true);
        expect(portalMesh!.renderOrder).toBeGreaterThan(brookMesh!.renderOrder);
        expect(brookMesh!.renderOrder).toBe(1);

        // Portal shader must preserve sentinel and never reintroduce muddy red CMB haze or red-push halos
        expect(WORMHOLE_PORTAL_FRAGMENT).toContain("doorIso");
        expect(WORMHOLE_PORTAL_FRAGMENT).not.toContain("vec3(0.08,0.018,0.009)");
        expect(WORMHOLE_PORTAL_FRAGMENT).not.toContain("vec3(1.42, 0.89, 0.70)");
        expect(WORMHOLE_PORTAL_FRAGMENT).not.toContain("vec3(1.38, 0.98, 0.42)");
      } finally {
        scene.dispose(ctx);
      }
    });

    it("renders PASTORAL_SKY_FRAGMENT outer stars via 2pi-periodic fract(pSky) resolution-scaled Gaussian PSF without reversed smoothstep, polar NaN atan, or cell blocks", () => {
      expect(PASTORAL_SKY_FRAGMENT).toContain("dot(pDir.xz, pDir.xz) > 1e-10 ? atan(pDir.z, pDir.x) : 0.0");
      expect(PASTORAL_SKY_FRAGMENT).toContain("fract(pSky)");
      expect(PASTORAL_SKY_FRAGMENT).toContain("const float pStarAzCells = 688.0;");
      expect(PASTORAL_SKY_FRAGMENT).toContain("mod(floor(pSky.x), pStarAzCells)");
      expect(PASTORAL_SKY_FRAGMENT).toContain("fwidth(pEl)");
      expect(PASTORAL_SKY_FRAGMENT).toContain("max(cos(pEl), 0.18)");
      expect(PASTORAL_SKY_FRAGMENT).toMatch(/float\s+pStar\s*=.*exp\s*\(\s*-pR2\s*\//);
      expect(PASTORAL_SKY_FRAGMENT).toContain("1.0 - smoothstep(1.05, 1.35, abs(pEl))");
      expect(PASTORAL_SKY_FRAGMENT).not.toContain("smoothstep(1.38, 1.08");
      expect(PASTORAL_SKY_FRAGMENT).not.toMatch(/float\s+pStar\s*=\s*step\s*\([^)]+\)\s*;/);
    });
  });
});
