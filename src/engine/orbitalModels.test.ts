import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { buildGlonassConstellation, buildSpaceElevators } from "./orbitalModels";
import { buildCurvatureStarship } from "./spacecraftModels";
import type { EngineContext } from "./types";

describe("orbital assemblies", () => {
  it("keeps the three carriages on their GEO axes through a round trip", () => {
    const rig = buildSpaceElevators(0.145, null, "space-elevator");
    expect(rig.arms).toHaveLength(3);
    const first = rig.arms[0];
    const start = first.climber.position.x;
    const rotor = new THREE.Group();
    first.rotors.push(rotor);
    rig.group.rotation.y = 1.4;
    rig.animate(0.5, 1);
    expect(first.climber.position.x).toBeGreaterThan(start + 0.06);
    expect(first.pulse.position.x).toBeGreaterThan(0.145);
    expect(rotor.rotation.x).toBeGreaterThan(0);
    const terminals = rig.arms.map(({ mount, climber }) => {
      const end = mount.getWorldPosition(new THREE.Vector3());
      const car = climber.getWorldPosition(new THREE.Vector3());
      expect(end.length()).toBeCloseTo(rig.topRadius);
      expect(end.clone().cross(car).length()).toBeCloseTo(0);
      expect(climber.userData.bodyId).toBe("space-elevator");
      return end.normalize();
    });
    for (let i = 0; i < 3; i++) expect(terminals[i].dot(terminals[(i + 1) % 3])).toBeCloseTo(-0.5);
    rig.animate(1, 2);
    expect(first.climber.position.x).toBeCloseTo(start);
  });

  it("batches GLONASS metal, foil and solar arrays under one instance matrix", () => {
    const mesh = buildGlonassConstellation(24, null, null);
    expect(mesh.count).toBe(24);
    expect(mesh.geometry.groups).toHaveLength(3);
    mesh.geometry.computeBoundingSphere();
    expect(mesh.geometry.boundingSphere!.radius).toBeLessThan(0.012);
  });

  it.each([true, false])("keeps Halo's live plume with GLB success=%s", async (success) => {
    const hero = new THREE.Group();
    const flux = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ name: "flux" }));
    hero.add(flux);
    const loadNormalizedGLB = vi.fn().mockResolvedValue(success ? hero : null);
    const assets = { loadNormalizedGLB, envMap: null, metalNormalTex: null } as unknown as EngineContext["assets"];
    const { ship, plumeMaterial, coilMaterials } = buildCurvatureStarship(assets);
    new THREE.Group().add(ship);
    await Promise.resolve();
    expect(ship.children.includes(hero)).toBe(success);
    expect(ship.children.some(c => c.visible && c instanceof THREE.Mesh && c.material === plumeMaterial)).toBe(true);
    if (success) expect(flux.material).toBe(coilMaterials[0]);
    else expect(ship.children.every(c => c.visible)).toBe(true);
  });
});
