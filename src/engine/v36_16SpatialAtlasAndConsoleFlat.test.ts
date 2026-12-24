import { describe, expect, it } from "vitest";
import { OBSERVATORY_ACTS } from "../content/acts";
import { ORBIT_LINE_FRAGMENT, ORBIT_LINE_VERTEX } from "./shaders/sky";
import { filterSagaActs, SAGA_SPATIAL_NODES } from "../ui/SagaMapOverlay";

describe("v36.16 Spatial Saga Atlas, flat console & orbit depth fade", () => {
  it("maps every observatory act onto distinct, in-bounds SVG atlas coordinates", () => {
    expect(SAGA_SPATIAL_NODES).toHaveLength(OBSERVATORY_ACTS.length);
    const actIds = new Set(OBSERVATORY_ACTS.map((a) => a.id));
    const nodeIds = new Set(SAGA_SPATIAL_NODES.map((n) => n.actId));
    expect(nodeIds).toEqual(actIds);

    const codes = new Set<string>();
    for (const node of SAGA_SPATIAL_NODES) {
      expect(Number.isFinite(node.x) && node.x >= 40 && node.x <= 520).toBe(true);
      expect(Number.isFinite(node.y) && node.y >= 30 && node.y <= 310).toBe(true);
      expect(["start", "end"]).toContain(node.labelAlign);
      expect(codes.has(node.code)).toBe(false);
      codes.add(node.code);
      expect(node.scaleTag.ru.length).toBeGreaterThan(2);
      expect(node.scaleTag.en.length).toBeGreaterThan(2);
      expect(node.scaleTag["zh-CN"].length).toBeGreaterThan(2);
    }

    // Ensure no two spatial nodes overlap within 45px SVG radius
    for (let i = 0; i < SAGA_SPATIAL_NODES.length; i++) {
      for (let j = i + 1; j < SAGA_SPATIAL_NODES.length; j++) {
        const dx = SAGA_SPATIAL_NODES[i].x - SAGA_SPATIAL_NODES[j].x;
        const dy = SAGA_SPATIAL_NODES[i].y - SAGA_SPATIAL_NODES[j].y;
        expect(Math.hypot(dx, dy)).toBeGreaterThan(45);
      }
    }
  });

  it("filters Saga Atlas chapters across codes, scales, and RU/EN/ZH-CN titles", () => {
    expect(filterSagaActs("", "ru")).toHaveLength(10);
    expect(filterSagaActs("   ", "en")).toHaveLength(10);

    const dropletByCode = filterSagaActs("J04", "en");
    expect(dropletByCode.map((a) => a.id)).toEqual(["droplet-qcd"]);

    const dropletByRu = filterSagaActs("Капля", "ru");
    expect(dropletByRu.some((a) => a.id === "droplet-qcd")).toBe(true);

    const gaiaByEn = filterSagaActs("Gaia", "en");
    expect(gaiaByEn.some((a) => a.id === "dark-forest")).toBe(true);

    const pocketByZh = filterSagaActs("647", "zh-CN");
    expect(pocketByZh.map((a) => a.id)).toEqual(["pocket-universe"]);

    expect(filterSagaActs("nonexistent-xyz-999", "ru")).toHaveLength(0);
  });

  it("passes camera view-space depth attenuation cleanly into orbit shaders with ordered smoothstep edges", () => {
    expect(ORBIT_LINE_VERTEX).toContain("varying float vViewDist;");
    expect(ORBIT_LINE_VERTEX).toContain("vViewDist = length(mvPos.xyz);");
    expect(ORBIT_LINE_FRAGMENT).toContain("varying float vViewDist;");
    const match = ORBIT_LINE_FRAGMENT.match(/smoothstep\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*vViewDist\s*\)/);
    expect(match).not.toBeNull();
    expect(Number(match?.[1])).toBeLessThan(Number(match?.[2]));
  });
});
