import { Suspense, lazy, type ComponentType } from "react";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import type { PhysicsController } from "../../hooks/usePhysicsWorker";
import type { ActId, DepthLevel } from "../../state/observatoryStore";
import { ManifestControls } from "./ManifestControls";
const RedCoastControls = lazy(() => import("./RedCoastControls").then((m) => ({ default: m.RedCoastControls })));
const ThreeSunsControls = lazy(() => import("./ThreeSunsControls").then((m) => ({ default: m.ThreeSunsControls })));
const SurfaceSkyControls = lazy(() => import("./SurfaceSkyControls").then((m) => ({ default: m.SurfaceSkyControls })));
const DropletControls = lazy(() => import("./DropletControls").then((m) => ({ default: m.DropletControls })));
const DarkForestControls = lazy(() => import("./DarkForestControls").then((m) => ({ default: m.DarkForestControls })));
const PhotoidControls = lazy(() => import("./PhotoidControls").then((m) => ({ default: m.PhotoidControls })));
const GeometryControls = lazy(() => import("./GeometryControls").then((m) => ({ default: m.GeometryControls })));
const DimensionsControls = lazy(() => import("./DimensionsControls").then((m) => ({ default: m.DimensionsControls })));
const PocketControls = lazy(() => import("./PocketControls").then((m) => ({ default: m.PocketControls })));
const RedemptionControls = lazy(() => import("./RedemptionControls").then((m) => ({ default: m.RedemptionControls })));
export interface ActControlProps {
  depth: DepthLevel;
  physics: PhysicsController;
  onPulseSound: (kind?: PulseSoundKind) => void;
}
const ACT_CONTROL_REGISTRY: Record<ActId, ComponentType<ActControlProps>> = {
  "red-coast": ({ depth, onPulseSound }) => <RedCoastControls depth={depth} onPulseSound={onPulseSound} />,
  "three-suns": ({ depth, physics, onPulseSound }) => <ThreeSunsControls depth={depth} physics={physics} onPulseSound={onPulseSound} />,
  "surface-sky": ({ depth }) => <SurfaceSkyControls depth={depth} />,
  "droplet-qcd": ({ depth, onPulseSound }) => <DropletControls depth={depth} onPulseSound={onPulseSound} />,
  "dark-forest": ({ depth }) => <DarkForestControls depth={depth} />,
  "photoid-time": ({ depth, onPulseSound }) => <PhotoidControls depth={depth} onPulseSound={onPulseSound} />,
  "geometry-cosmos": ({ depth }) => <GeometryControls depth={depth} />,
  dimensions: ({ depth }) => <DimensionsControls depth={depth} />,
  "pocket-universe": ({ depth }) => <PocketControls depth={depth} />,
  "redemption-time": ({ depth }) => <RedemptionControls depth={depth} />,
};
export function ActControls({ actId, depth, physics, onPulseSound }: ActControlProps & { actId: ActId }) {
  const Component = ACT_CONTROL_REGISTRY[actId];
  return (
    <Suspense
      fallback={
        <div aria-busy="true" className="py-6 text-center font-mono-tabular text-xs text-ink-muted">
          …
        </div>
      }
    >
      {Component ? (
        <Component depth={depth} physics={physics} onPulseSound={onPulseSound} />
      ) : (
        <ManifestControls actId={actId} depth={depth} />
      )}
    </Suspense>
  );
}
