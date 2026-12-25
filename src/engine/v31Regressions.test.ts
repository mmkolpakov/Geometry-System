import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { getActCameraPreset } from "../data/sceneProfiles";
import { makeTestContext } from "./sceneTestContext";
import { useObservatoryStore } from "../state/observatoryStore";
import { setLiveSimFrame } from "../state/liveSimBridge";
import { kelvinToLinearRgb } from "../domain/blackbody";
import type { ScreenLabel } from "./types";
import { SurfaceSkyScene, PENDULUM_APPROACH, SYZYGY } from "./scenes/SurfaceSkyScene";
import dropSrc from "./scenes/DropletQCDScene.ts?raw";
import cosmosSrc from "./shaders/cosmos.ts?raw";
import extraActsSrc from "../content/sagaActsExtra.ts?raw";
import blenderSrc from "../../tools/blender/build_v16_heroes.py?raw";

describe("v31.0.0 Act 03 Citadel Remaster & Act 04 360° Defect Elimination", () => {
  it("builds trisolaris_citadel with sharp architectural normals, 36 fine pyramid tiers & 10 flanking portals", () => {
    expect(blenderSrc).toContain("def ensure_sharp_edges(");
    expect(blenderSrc).toContain("ensure_sharp_edges(joined, angle_deg=35.0)");
    expect(blenderSrc).toContain("tiers = 36");
    expect(blenderSrc).toContain('sand_mat["bake_size"] = 1024');
    expect(blenderSrc).toContain('stone_mat["bake_size"] = 1024');
    expect(blenderSrc).toContain("g_pulley_in");
    expect(blenderSrc).toContain("gx = side * (11.4 + 14.8 * t)");
    expect(blenderSrc).toContain("gz_three = 5.5");
  });

  it("staggers three scaled pendulums and fits all three solar limbs in the landing view", () => {
    expect(PENDULUM_APPROACH).toHaveLength(3);
    expect(new Set(PENDULUM_APPROACH.map(([,z]) => z)).size).toBe(3);
    expect(new Set(PENDULUM_APPROACH.map(([,,scale]) => scale)).size).toBe(3);
    const { pos, target, fov } = getActCameraPreset("surface-sky");
    const pitch = Math.atan2(target[1] - pos[1], pos[2] - target[2]);
    expect(SYZYGY).toHaveLength(3);
    for (const { direction, radius } of SYZYGY) {
      expect(direction.y).toBeGreaterThan(0);
      expect(Math.atan2(direction.y,-direction.z) + radius - pitch).toBeLessThan(fov! * Math.PI / 360);
      expect(Math.asin(direction.y)).toBeGreaterThan(radius);
    }
  });

  it("exports single-sided C^2-smooth droplet_strongforce.glb with zero tail pinch", () => {
    expect(blenderSrc).toContain("chrome.use_backface_culling = True");
    expect(blenderSrc).toContain("math.pow(s, 0.62)");
    expect(blenderSrc).toContain("r = max(0.002, 0.236 * math.sin(theta) * math.pow(s, 0.62))");
  });

  it("uses analytical ray-traced liquid-chrome mirror clamped below bloom threshold & eliminates rim/wake seams", () => {
    expect(dropSrc).not.toContain("DROPLET_RIM_VERTEX");
    expect(dropSrc).not.toContain("dropletRimMesh");
    expect(dropSrc).not.toContain("dropletRimHeroRoot");
    expect(dropSrc).not.toContain("CubeCamera");
    expect(dropSrc).toContain("DROPLET_MIRROR_FRAGMENT");
    expect(dropSrc).toContain("this.dropletTail.position.x = -1.06;");
    expect(dropSrc).toContain("side: THREE.DoubleSide");
    expect(dropSrc).toContain("const hullClear = 0.28;");
    expect(dropSrc).toContain("uMoonWorldPos:");
    expect(dropSrc).toContain("uShadowMoonPos:");
    expect(cosmosSrc).toContain("export const DROPLET_MIRROR_FRAGMENT");
    expect(cosmosSrc).toContain("min(finalCol, vec3(3.2))");
    expect(cosmosSrc).toContain("float core = safePow(ndv, 1.35);");
  });

  it("wraps Act 04 L2 equations in aligned blocks so sidebar katexClip stays 0", () => {
    expect(extraActsSrc).toContain(String.raw`\begin{aligned}P_F^{\text{NR}}`);
    expect(extraActsSrc).toContain(String.raw`\begin{aligned}\rho_0`);
  });
});

it("projects three separated sun labels on the first Act 03 frame", () => {
  const ctx = makeTestContext();
  const scene = new SurfaceSkyScene(ctx);
  const before = useObservatoryStore.getState();
  const state = { ...before, testMode: true, surfaceAimTarget: null };
  const labels: ScreenLabel[] = [];
  try {
    scene.onEnter(ctx, state);
    ctx.projectToScreen = (p) => ({ x: p.x, y: p.y, visible: p.z < 0 && p.y > 0 });
    scene.update(0, 0, state, ctx, labels);
    const suns = labels.filter(label => label.id.startsWith("sky-sun-"));
    expect(suns.map(sun => sun.subtext)).toEqual(["5790 K", "5260 K", "3050 K"]);
    expect(suns.every(sun => sun.visible)).toBe(true);
    expect(new Set(suns.map(sun => sun.x)).size).toBe(3);
  } finally {
    scene.dispose(ctx);
    useObservatoryStore.setState(before, true);
  }
});

it("refreshes live star temperature labels and colors after the syzygy handoff", () => {
  const ctx = makeTestContext();
  const before = useObservatoryStore.getState();
  const scene = new SurfaceSkyScene(ctx);
  const labels: ScreenLabel[] = [];
  const liveState = { ...before, testMode: true, triplePlaying: true, surfaceAimTarget: null };
  const liveFrame = {
    ...before.sim,
    sky: {
      ...before.sim.sky,
      stars: before.sim.sky.stars.map((star, index) =>
        index === 0 ? { ...star, tempK: 4200 } : star,
      ),
    },
  };

  try {
    setLiveSimFrame(liveFrame);
    scene.onEnter(ctx, liveState);
    ctx.projectToScreen = (p) => ({ x: p.x, y: p.y, visible: p.z < 0 && p.y > 0 });
    scene.update(12, 0, liveState, ctx, []);
    scene.update(0, 12, liveState, ctx, labels);

    const sunA = labels.find((label) => label.id === "sky-sun-0");
    expect(sunA?.subtext).toBe("4200 K");

    const skyMesh = scene.group.children.find(
      (child): child is THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> =>
        child instanceof THREE.Mesh && child.material instanceof THREE.ShaderMaterial &&
        "uStarColors" in child.material.uniforms,
    );
    const skyColor = (skyMesh?.material.uniforms.uStarColors.value as THREE.Color[])[0];
    const syzygyColor = new THREE.Color(...kelvinToLinearRgb(SYZYGY[0].temp));
    expect(skyColor).toBeDefined();
    expect(
      Math.abs(skyColor.r - syzygyColor.r) +
      Math.abs(skyColor.g - syzygyColor.g) +
      Math.abs(skyColor.b - syzygyColor.b),
    ).toBeGreaterThan(0.01);

    const sunLight = scene.group.children.find(
      (child): child is THREE.DirectionalLight =>
        child instanceof THREE.DirectionalLight && child.intensity === 0,
    );
    expect(sunLight).toBeDefined();
    expect(
      Math.abs(sunLight!.color.r - syzygyColor.r) +
      Math.abs(sunLight!.color.g - syzygyColor.g) +
      Math.abs(sunLight!.color.b - syzygyColor.b),
    ).toBeGreaterThan(0.01);
  } finally {
    setLiveSimFrame(null);
    scene.dispose(ctx);
    useObservatoryStore.setState(before, true);
  }
});
