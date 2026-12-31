import * as THREE from "three";
import type { ObservatoryState } from "../state/observatoryStore";
import type { ISceneController } from "./types";

export interface HeroAnchorTelemetry {
  heroAnchor: [number, number, number] | null;
  heroAnchorKind: string;
  heroScreen: { x: number; y: number; visible: boolean } | null;
  heroAnchorError?: string;
}

export function buildHeroAnchorTelemetry(
  activeController: ISceneController | undefined,
  state: ObservatoryState,
  camera: THREE.PerspectiveCamera,
  viewportW: number,
  viewportH: number,
): HeroAnchorTelemetry {
  const heroAnchor = new THREE.Vector3();
  const heroAnchorKind = {
    "red-coast": "earth-or-selected-body",
    "three-suns": "three-suns-barycenter",
    "surface-sky": "zikkurat",
    "droplet-qcd": "hero-fleet-and-droplet",
    "dark-forest": "dark-forest-radio-beacon",
    "photoid-time": "photoid",
    "geometry-cosmos": "curvature-surface",
    dimensions: "four-d-droplet-shell",
    "pocket-universe": "pocket-universe-throat",
    "redemption-time": "calabi-yau-ccc-core",
  }[state.act];
  let hasHeroAnchor = false;
  if (activeController) {
    if (state.act === "red-coast") {
      hasHeroAnchor = Boolean(
        activeController.getTrackedTargetPosition?.(state.selectedSolarBody, state, heroAnchor),
      );
    }
    if (!hasHeroAnchor) {
      const bounds = new THREE.Box3().setFromObject(activeController.group);
      if (!bounds.isEmpty()) {
        bounds.getCenter(heroAnchor);
        hasHeroAnchor = true;
      }
    }
  }
  const heroAnchorError = hasHeroAnchor
    ? undefined
    : `No hero anchor available for act ${state.act}`;
  let heroScreen: { x: number; y: number; visible: boolean } | null = null;
  if (hasHeroAnchor) {
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    const ndc = heroAnchor.clone().project(camera);
    heroScreen = {
      x: ((ndc.x + 1) / 2) * viewportW,
      y: ((1 - ndc.y) / 2) * viewportH,
      visible: ndc.z >= -1 && ndc.z <= 1,
    };
  }
  return {
    heroAnchor: hasHeroAnchor
      ? [Number(heroAnchor.x.toFixed(6)), Number(heroAnchor.y.toFixed(6)), Number(heroAnchor.z.toFixed(6))]
      : null,
    heroAnchorKind,
    heroScreen,
    ...(heroAnchorError ? { heroAnchorError } : {}),
  };
}
