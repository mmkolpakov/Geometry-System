import { describe, expect, it } from "vitest";
import { buildSmoothSpiralPath, SAGA_SPATIAL_NODES } from "../content/sagaAtlasData";
import pocketSrc from "./scenes/PocketUniverseScene.ts?raw";
import labelOverlaySrc from "../ui/labelOverlay.ts?raw";

function ccw(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
): boolean {
  return (c.y - a.y) * (b.x - a.x) > (b.y - a.y) * (c.x - a.x);
}

function segmentsIntersect(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
  d: { x: number; y: number },
): boolean {
  return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
}

describe("v36.23 Non-Crossing Spiral Galaxy Atlas, Act 09 A-Frame Roof & Clean Quiet 0s Entry", () => {
  it("routes all 10 Spatial Saga Atlas nodes along a non-crossing spiral with >= 55px pairwise clearance", () => {
    let crossings = 0;
    for (let i = 0; i < SAGA_SPATIAL_NODES.length - 1; i++) {
      for (let j = i + 2; j < SAGA_SPATIAL_NODES.length - 1; j++) {
        if (
          segmentsIntersect(
            SAGA_SPATIAL_NODES[i],
            SAGA_SPATIAL_NODES[i + 1],
            SAGA_SPATIAL_NODES[j],
            SAGA_SPATIAL_NODES[j + 1],
          )
        ) {
          crossings++;
        }
      }
    }
    expect(crossings).toBe(0);

    for (let i = 0; i < SAGA_SPATIAL_NODES.length; i++) {
      for (let j = i + 1; j < SAGA_SPATIAL_NODES.length; j++) {
        const d = Math.hypot(
          SAGA_SPATIAL_NODES[i].x - SAGA_SPATIAL_NODES[j].x,
          SAGA_SPATIAL_NODES[i].y - SAGA_SPATIAL_NODES[j].y,
        );
        expect(d).toBeGreaterThanOrEqual(55);
      }
    }

    const d = buildSmoothSpiralPath(SAGA_SPATIAL_NODES);
    expect(d.startsWith("M 280 176")).toBe(true);
    expect(d).toContain("Q ");
  });

  it("keeps Act 09 cottage roof slopes pitched as a true A-frame (left +Z, right -Z) instead of an inverted V", () => {
    const leftMatch = pocketSrc.match(
      /cottageX - 0\.135[^[]+\[0,\s*0,\s*(-?[0-9.]+)\]/,
    );
    const rightMatch = pocketSrc.match(
      /cottageX \+ 0\.135[^[]+\[0,\s*0,\s*(-?[0-9.]+)\]/,
    );
    expect(leftMatch).not.toBeNull();
    expect(rightMatch).not.toBeNull();
    expect(Number(leftMatch![1])).toBeGreaterThan(0.4);
    expect(Number(rightMatch![1])).toBeLessThan(-0.4);
  });

  it("suppresses floating 3D label pills during Quiet 0s entry until CTA or drawer activation", () => {
    expect(labelOverlaySrc).toContain("hideInQuietEntry");
    expect(labelOverlaySrc).toContain("state.actActionDone?.[state.act]");
  });
});
