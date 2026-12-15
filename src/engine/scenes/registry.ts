/**
 * Lazy-instantiated ISceneController factory registry indexed by ActId.
 */

import type { ActId } from "../../state/observatoryStore";
import type { EngineContext, ISceneController } from "../types";
import { DarkForestScene } from "./DarkForestScene";
import { DimensionsScene } from "./DimensionsScene";
import { DropletQCDScene } from "./DropletQCDScene";
import { GeometryCosmosScene } from "./GeometryCosmosScene";
import { PhotoidTimeScene } from "./PhotoidTimeScene";
import { PocketUniverseScene } from "./PocketUniverseScene";
import { RedemptionCCCScene } from "./RedemptionCCCScene";
import { SolarSystemScene } from "./SolarSystemScene";
import { SurfaceSkyScene } from "./SurfaceSkyScene";
import { TripleSunsScene } from "./TripleSunsScene";

export const SCENE_FACTORIES: Record<ActId, (ctx: EngineContext) => ISceneController> = {
  "red-coast": (ctx) => new SolarSystemScene(ctx),
  "three-suns": (ctx) => new TripleSunsScene(ctx),
  "surface-sky": (ctx) => new SurfaceSkyScene(ctx),
  "droplet-qcd": (ctx) => new DropletQCDScene(ctx),
  "dark-forest": (ctx) => new DarkForestScene(ctx),
  "photoid-time": (ctx) => new PhotoidTimeScene(ctx),
  "geometry-cosmos": (ctx) => new GeometryCosmosScene(ctx),
  dimensions: (ctx) => new DimensionsScene(ctx),
  "pocket-universe": (ctx) => new PocketUniverseScene(ctx),
  "redemption-time": () => new RedemptionCCCScene(),
};
