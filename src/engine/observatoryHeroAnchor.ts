import * as THREE from "three";
import type { ObservatoryState } from "../state/observatoryStore";
import type { ISceneController } from "./types";

export interface HeroAnchorTelemetry {
  heroAnchor: [number, number, number] | null;
  heroAnchorKind: string;
  heroScreen: { x: number; y: number; visible: boolean } | null;
  heroAnchorError?: string;
}

export function resolveHeroAnchor(
  activeController: (ISceneController & { getHeroAnchor?(state: ObservatoryState, out: THREE.Vector3): boolean }) | undefined,
  state: ObservatoryState,
  anchor = new THREE.Vector3(),
  bounds = new THREE.Box3(),
): THREE.Vector3 | null {
  if (activeController?.getHeroAnchor?.(state, anchor)) return anchor;
  if (!activeController) return null;
  if (state.act === "red-coast" && activeController.getTrackedTargetPosition?.(state.selectedSolarBody, state, anchor)) return anchor;
  if (state.act === "droplet-qcd" && activeController.getTrackedTargetPosition?.("droplet", state, anchor)) return anchor;
  if (state.act === "pocket-universe") {
    const portal = activeController.group.getObjectByName("pocket-portal-aperture");
    if (portal) return portal.getWorldPosition(anchor);
  }
  bounds.setFromObject(activeController.group);
  return bounds.isEmpty() ? null : bounds.getCenter(anchor);
}

export function buildHeroAnchorTelemetry(
  activeController: ISceneController | undefined,
  state: ObservatoryState,
  camera: THREE.PerspectiveCamera,
  viewportW: number,
  viewportH: number,
): HeroAnchorTelemetry {
  const heroAnchor = resolveHeroAnchor(activeController, state);
  const heroAnchorKind = {
    "red-coast": "earth-or-selected-body",
    "three-suns": "three-suns-bounds",
    "surface-sky": "zikkurat",
    "droplet-qcd": "hero-fleet-and-droplet",
    "dark-forest": "dark-forest-radio-beacon",
    "photoid-time": "photoid",
    "geometry-cosmos": "curvature-surface",
    dimensions: "four-d-droplet-shell",
    "pocket-universe": "pocket-universe-throat",
    "redemption-time": "calabi-yau-ccc-core",
  }[state.act];
  const heroAnchorError = heroAnchor
    ? undefined
    : `No hero anchor available for act ${state.act}`;
  let heroScreen: { x: number; y: number; visible: boolean } | null = null;
  if (heroAnchor) {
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
    heroAnchor: heroAnchor
      ? [Number(heroAnchor.x.toFixed(6)), Number(heroAnchor.y.toFixed(6)), Number(heroAnchor.z.toFixed(6))]
      : null,
    heroAnchorKind,
    heroScreen,
    ...(heroAnchorError ? { heroAnchorError } : {}),
  };
}
