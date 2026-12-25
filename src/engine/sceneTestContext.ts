import * as THREE from "three";
import type { EngineAssetRegistry } from "./assetRegistry";
import type { EngineContext } from "./types";

function makeTestAssets(): EngineAssetRegistry {
  const texture = new THREE.Texture();
  const sphereMed = new THREE.SphereGeometry(1, 8, 6);
  const sphereLow = new THREE.SphereGeometry(1, 8, 6);
  return {
    coronaTex: texture,
    terrainPBR: { map: texture, normalMap: texture, roughnessMap: texture },
    milkyWayTex: texture,
    envMap: null,
    sphereMed,
    sphereLow,
    mercuryTex: texture,
    uranusTex: texture,
    metalNormalTex: texture,
    saturnRingTex: texture,
    earthCloudsTex: texture,
    atmoLuts: { transmittanceTex: texture, multiScatterTex: texture },
    loadImageTexture: () => texture,
    loadNormalizedGLB: async () => new THREE.Group(),
  } as unknown as EngineAssetRegistry;
}

export function makeTestContext(): EngineContext {
  const renderer = {
    domElement: { clientWidth: 1280, clientHeight: 720 },
    shadowMap: { needsUpdate: false, autoUpdate: true },
  };
  return {
    renderer,
    scene: new THREE.Scene(),
    assets: makeTestAssets(),
    isSoftwareRenderer: true,
    uGlobalTime: { value: 0 },
    viewportW: 1280,
    viewportH: 720,
    projectToScreen: () => ({ x: 0, y: 0, visible: true }),
    flyToPoint: () => undefined,
    createStarMaterial: () => new THREE.ShaderMaterial({
      uniforms: { uRupture: { value: 0 }, uCoreHeat: { value: 0 } },
    }),
    createCoronaShell: () => new THREE.Mesh(),
    createCoronaSprite: () => new THREE.Sprite(),
    setCameraLimits: () => undefined,
    getCameraPosition: (out: THREE.Vector3) => out.set(0, 0, 5),
    disposeTree: () => undefined,
  } as unknown as EngineContext;
}
