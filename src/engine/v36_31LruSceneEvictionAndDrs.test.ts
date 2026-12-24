import { describe, expect, it } from "vitest";
import { ACT_ORDER, type ActId } from "../state/observatoryStore";
import { MAX_RESIDENT_SCENES, selectEvictableSceneAct } from "./ObservatoryEngine";

describe("v36.31 Bounded LRU GPU Scene Eviction & Responsive DRS", () => {
  it("never evicts while resident scene count is within MAX_RESIDENT_SCENES", () => {
    const resident: ActId[] = ["red-coast", "three-suns", "surface-sky", "droplet-qcd", "dark-forest"];
    const ticks = new Map<ActId, number>(resident.map((id, idx) => [id, idx + 1]));
    expect(selectEvictableSceneAct(resident, ticks, "dark-forest", MAX_RESIDENT_SCENES)).toBeNull();
  });

  it("evicts the least-recently-used unpinned act while protecting red-coast, dark-forest, activeAct, and next neighbor", () => {
    const resident: ActId[] = [
      "red-coast",
      "three-suns",
      "surface-sky",
      "droplet-qcd",
      "dark-forest",
      "photoid-time",
    ];
    const ticks = new Map<ActId, number>([
      ["red-coast", 1],
      ["three-suns", 2],
      ["surface-sky", 3],
      ["droplet-qcd", 4],
      ["dark-forest", 5],
      ["photoid-time", 6],
    ]);
    // Active is photoid-time (index 5), next neighbor is geometry-cosmos (index 6);
    // red-coast (tick 1) is pinned, so oldest unpinned victim must be three-suns (tick 2).
    expect(selectEvictableSceneAct(resident, ticks, "photoid-time", 5)).toBe("three-suns");

    // When active is red-coast (index 0), next neighbor is three-suns (index 1) -> protected!
    // Oldest unpinned non-neighbor victim must now be surface-sky (tick 3).
    expect(selectEvictableSceneAct(resident, ticks, "red-coast", 5)).toBe("surface-sky");
  });

  it("keeps resident count <= MAX_RESIDENT_SCENES across a full 10-act tour including async neighbor preloads", () => {
    const resident = new Set<ActId>(["red-coast"]);
    const ticks = new Map<ActId, number>([["red-coast", 1]]);
    let clock = 1;
    let evictedCount = 0;

    const evictFor = (activeAct: ActId) => {
      while (resident.size > MAX_RESIDENT_SCENES) {
        const victim = selectEvictableSceneAct([...resident], ticks, activeAct, MAX_RESIDENT_SCENES);
        if (!victim) break;
        expect(victim).not.toBe("red-coast");
        expect(victim).not.toBe("dark-forest");
        expect(victim).not.toBe(activeAct);
        resident.delete(victim);
        ticks.delete(victim);
        evictedCount++;
      }
    };

    for (let i = 0; i < ACT_ORDER.length; i++) {
      const act = ACT_ORDER[i];
      // 1) Act enters & triggers eviction
      resident.add(act);
      ticks.set(act, ++clock);
      evictFor(act);
      expect(resident.size).toBeLessThanOrEqual(MAX_RESIDENT_SCENES);

      // 2) Async neighbor preload resolves AFTER applyActiveEnvironment & registers -> must also enforce <= MAX_RESIDENT_SCENES
      const nextAct = ACT_ORDER[(i + 1) % ACT_ORDER.length];
      if (!resident.has(nextAct)) {
        resident.add(nextAct);
        ticks.set(nextAct, ++clock);
        evictFor(act);
      }
      expect(resident.size).toBeLessThanOrEqual(MAX_RESIDENT_SCENES);
      expect(resident.has(act)).toBe(true);
      expect(resident.has(nextAct)).toBe(true);
    }
    expect(evictedCount).toBeGreaterThanOrEqual(5);
    expect(resident.has("red-coast")).toBe(true);
    expect(resident.has("dark-forest")).toBe(true);
  });
});
