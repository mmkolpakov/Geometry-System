/**
 * Scene controller factory registry: keeps startup Act 01 static for 0 ms first paint
 * and dynamically code-splits Acts 02-10 + shaders + orbital CAD chunks on demand.
 */

import type { ActId } from "../../state/observatoryStore";
import type { EngineContext, ISceneController } from "../types";
import { SolarSystemScene } from "./SolarSystemScene";

export function createStartupController(
  act: ActId,
  ctx: EngineContext,
): ISceneController | null {
  return act === "red-coast" ? new SolarSystemScene(ctx) : null;
}

export const SCENE_LOADERS: Record<
  ActId,
  (ctx: EngineContext) => Promise<ISceneController>
> = {
  "red-coast": async (ctx) => new SolarSystemScene(ctx),
  "three-suns": async (ctx) => {
    const { TripleSunsScene } = await import("./TripleSunsScene");
    return new TripleSunsScene(ctx);
  },
  "surface-sky": async (ctx) => {
    const { SurfaceSkyScene } = await import("./SurfaceSkyScene");
    return new SurfaceSkyScene(ctx);
  },
  "droplet-qcd": async (ctx) => {
    const { DropletQCDScene } = await import("./DropletQCDScene");
    return new DropletQCDScene(ctx);
  },
  "dark-forest": async (ctx) => {
    const { DarkForestScene } = await import("./DarkForestScene");
    return new DarkForestScene(ctx);
  },
  "photoid-time": async (ctx) => {
    const { PhotoidTimeScene } = await import("./PhotoidTimeScene");
    return new PhotoidTimeScene(ctx);
  },
  "geometry-cosmos": async (ctx) => {
    const { GeometryCosmosScene } = await import("./GeometryCosmosScene");
    return new GeometryCosmosScene(ctx);
  },
  dimensions: async (ctx) => {
    const { DimensionsScene } = await import("./DimensionsScene");
    return new DimensionsScene(ctx);
  },
  "pocket-universe": async (ctx) => {
    const { PocketUniverseScene } = await import("./PocketUniverseScene");
    return new PocketUniverseScene(ctx);
  },
  "redemption-time": async (ctx) => {
    const { RedemptionCCCScene } = await import("./RedemptionCCCScene");
    return new RedemptionCCCScene(ctx);
  },
};
