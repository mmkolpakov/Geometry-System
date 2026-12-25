import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { useObservatoryStore } from "../state/observatoryStore";
import { makeTestContext } from "./sceneTestContext";
import { TripleSunsScene } from "./scenes/TripleSunsScene";
import tripleSrc from "./scenes/TripleSunsScene.ts?raw";

describe("v36.44.0 Act 02 spectral Fresnel ghost echo (zero 1990s wireframe)", () => {
  it("removes wireframe:true from TripleSunsScene and hides ghost echo shells when coincident with stars", () => {
    expect(tripleSrc).not.toContain("wireframe: true");

    const ctx = makeTestContext();
    (ctx.assets as unknown as { terrainPBR: { map: THREE.Texture } }).terrainPBR = {
      map: new THREE.Texture(),
    };
    ctx.createStarMaterial = () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color() },
          uTime: { value: 0 },
        },
      });
    const scene = new TripleSunsScene(ctx);
    const base = useObservatoryStore.getState();
    const bodies = base.sim.bodies;
    const ghostsCoincident = bodies.map((b) => ({
      ...b,
      pos: [...b.pos] as [number, number, number],
      vel: [...b.vel] as [number, number, number],
    }));

    scene.update(
      0.016,
      0.1,
      {
        ...base,
        perturbationVx: 0.001,
        sim: { ...base.sim, bodies, ghostBodies: ghostsCoincident },
      },
      ctx,
      [],
    );

    const ghostMeshes = (scene as unknown as { tripleGhostMeshes: THREE.Mesh[] })
      .tripleGhostMeshes;
    expect(ghostMeshes.length).toBeGreaterThanOrEqual(3);
    for (const gm of ghostMeshes) {
      expect(gm.visible).toBe(false);
      expect(gm.material).toBeInstanceOf(THREE.ShaderMaterial);
    }

    const ghostsSeparated = bodies.map((b) => ({
      ...b,
      pos: [b.pos[0] + 0.5, b.pos[1], b.pos[2]] as [number, number, number],
      vel: [...b.vel] as [number, number, number],
    }));

    scene.update(
      0.016,
      0.2,
      {
        ...base,
        perturbationVx: 0.001,
        sim: { ...base.sim, bodies, ghostBodies: ghostsSeparated },
      },
      ctx,
      [],
    );

    for (const gm of ghostMeshes) {
      expect(gm.visible).toBe(true);
      const mat = gm.material as THREE.ShaderMaterial;
      expect(mat.uniforms.uOpacity.value).toBeGreaterThan(0.5);
    }

    scene.dispose(ctx);
  });
});
