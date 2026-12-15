import type { ComponentType } from "react";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import type { PhysicsController } from "../../hooks/usePhysicsWorker";
import type { ActId, DepthLevel } from "../../state/observatoryStore";
import { DarkForestControls } from "./DarkForestControls";
import { DimensionsControls } from "./DimensionsControls";
import { DropletControls } from "./DropletControls";
import { GeometryControls } from "./GeometryControls";
import { PhotoidControls } from "./PhotoidControls";
import { PocketControls } from "./PocketControls";
import { RedCoastControls } from "./RedCoastControls";
import { RedemptionControls } from "./RedemptionControls";
import { SurfaceSkyControls } from "./SurfaceSkyControls";
import { ThreeSunsControls } from "./ThreeSunsControls";

export interface ActControlProps {
  depth: DepthLevel;
  physics: PhysicsController;
  onPulseSound: (kind?: PulseSoundKind) => void;
}

const ACT_CONTROL_REGISTRY: Record<ActId, ComponentType<ActControlProps>> = {
  "red-coast": ({ depth, onPulseSound }) => (
    <RedCoastControls depth={depth} onPulseSound={onPulseSound} />
  ),
  "three-suns": ({ depth, physics, onPulseSound }) => (
    <ThreeSunsControls depth={depth} physics={physics} onPulseSound={onPulseSound} />
  ),
  "surface-sky": ({ depth }) => <SurfaceSkyControls depth={depth} />,
  "droplet-qcd": ({ depth, onPulseSound }) => (
    <DropletControls depth={depth} onPulseSound={onPulseSound} />
  ),
  "dark-forest": ({ depth }) => <DarkForestControls depth={depth} />,
  "photoid-time": ({ depth, onPulseSound }) => (
    <PhotoidControls depth={depth} onPulseSound={onPulseSound} />
  ),
  "geometry-cosmos": ({ depth }) => <GeometryControls depth={depth} />,
  dimensions: ({ depth }) => <DimensionsControls depth={depth} />,
  "pocket-universe": ({ depth }) => <PocketControls depth={depth} />,
  "redemption-time": ({ depth }) => <RedemptionControls depth={depth} />,
};

export function ActControls({
  actId,
  depth,
  physics,
  onPulseSound,
}: ActControlProps & { actId: ActId }) {
  const Component = ACT_CONTROL_REGISTRY[actId];
  return <Component depth={depth} physics={physics} onPulseSound={onPulseSound} />;
}
