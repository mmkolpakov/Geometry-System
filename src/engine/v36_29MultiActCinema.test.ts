import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { EngineAssetRegistry } from "./assetRegistry";
import { PhotoidTimeScene } from "./scenes/PhotoidTimeScene";
import {
  TRIPLE_STAR_VISUAL_MULT,
  TRISOLARIS_VISUAL_MULT,
  TripleSunsScene,
  tripleBodyScale,
} from "./scenes/TripleSunsScene";
import type { EngineContext } from "./types";

function makeStubContext(): EngineContext {
  const texture = new THREE.Texture();
  const assets = {
    coronaTex: texture,
    milkyWayTex: texture,
    envMap: null,
    sphereHigh: new THREE.SphereGeometry(1, 8, 6),
    sphereMed: new THREE.SphereGeometry(1, 8, 6),
    sphereLow: new THREE.SphereGeometry(1, 8, 6),
    rockyBumpTex: texture,
    terrainPBR: { map: texture, normalMap: texture, roughnessMap: texture },
    atmoLuts: { transmittanceTex: texture, multiScatterTex: texture },
    loadImageTexture: () => texture,
    loadNormalizedGLB: async () => new THREE.Group(),
  } as unknown as EngineAssetRegistry;
  return {
    renderer: {
      domElement: { clientWidth: 1280, clientHeight: 800 },
      shadowMap: { needsUpdate: false, autoUpdate: true },
    },
    scene: new THREE.Scene(),
    assets,
    isSoftwareRenderer: true,
    uGlobalTime: { value: 0 },
    viewportW: 1280,
    viewportH: 800,
    projectToScreen: () => ({ x: 640, y: 400, visible: true }),
    flyToPoint: () => undefined,
    aimCameraAtDirection: () => undefined,
    createStarMaterial: () =>
      new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(1, 1, 1) }, uTime: { value: 0 } },
      }),
    createCoronaShell: (_k: number, r: number) => new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6)),
    createCoronaSprite: (_k: number, size: number, opacity = 1) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ opacity }));
      s.scale.set(size, size, 1);
      return s;
    },
    setCameraLimits: () => undefined,
    getCameraPosition: (out: THREE.Vector3) => out.set(0, 0, 5),
    disposeTree: () => undefined,
  } as unknown as EngineContext;
}

describe("v36.29 Multi-Act Cinema Overhaul (Acts 02 & 06)", () => {
  it("elevates TripleSunsScene star & Trisolaris visual prominence with consistent scale multipliers", () => {
    expect(TRIPLE_STAR_VISUAL_MULT).toBeGreaterThanOrEqual(1.35);
    expect(TRISOLARIS_VISUAL_MULT).toBeGreaterThanOrEqual(1.45);
    expect(tripleBodyScale("star", 0.2)).toBeCloseTo(0.2 * TRIPLE_STAR_VISUAL_MULT, 6);
    expect(tripleBodyScale("planet", 0.08)).toBeCloseTo(0.08 * TRISOLARIS_VISUAL_MULT, 6);

    const ctx = makeStubContext();
    const scene = new TripleSunsScene(ctx);
    const atmoMat = (scene as unknown as { planetAtmoMat: THREE.ShaderMaterial | null }).planetAtmoMat;
    expect(atmoMat).not.toBeNull();
    expect(atmoMat!.uniforms.uIntensity.value).toBeGreaterThanOrEqual(1.6);
    scene.dispose(ctx);
  });

  it("tightens PhotoidTimeScene corona halo to prevent outer banding and attaches a dual-layer Mach bow-shock envelope", () => {
    const ctx = makeStubContext();
    const scene = new PhotoidTimeScene(ctx);
    const starCorona = (scene as unknown as { starCorona: THREE.Sprite }).starCorona;
    const wakeCone = (scene as unknown as { wakeCone: THREE.Mesh }).wakeCone;

    // Tightened corona sprite (<= 2.8) eliminates circular halo banding while keeping strong photosphere glow
    expect(starCorona.scale.x).toBeLessThanOrEqual(2.8);
    expect(starCorona.scale.x).toBeGreaterThanOrEqual(2.0);
    // Dual-layer Cherenkov bow shock attached as child of wakeCone (inherits beamWidth scaling & scene disposal)
    expect(wakeCone.children.length).toBeGreaterThanOrEqual(1);
    const envelope = wakeCone.children[0] as THREE.Mesh;
    expect(envelope).toBeInstanceOf(THREE.Mesh);
    expect(envelope.material).toBeInstanceOf(THREE.ShaderMaterial);
    scene.dispose(ctx);
  });
});
