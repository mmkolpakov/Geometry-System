/**
 * Screen-space projection labels for Act 01 Solar System bodies, probes, satellites & era bases.
 */

import * as THREE from "three";
import { UI_STRINGS } from "../../../content/uiStrings";
import { propagateDeepSpaceProbe } from "../../../domain/systems";
import { formatEpochYears, getHistoricalOrbitalEntries, isEpochObjectActive, solarYearsToCalendarYear } from "../../../domain/epochLifecycle";
import type { ObservatoryState } from "../../../state/observatoryStore";
import type { EngineContext, ScreenLabel } from "../../types";
import { isObjectTreeVisible, PLANET_VISUALS } from "./solarConfig";
import type { SolarEraStructures } from "./SolarEraStructures";
import type { SolarPlanetBuilder } from "./SolarPlanetBuilder";
import type { SolarSatellitesController } from "./SolarSatellitesController";

const tmpPos = new THREE.Vector3();
const tmpCamPos = new THREE.Vector3();
const historicalEntries = getHistoricalOrbitalEntries();

export function shouldEmitSecondarySolarLabel(
  state: Pick<ObservatoryState, "hudCollapsed" | "depth" | "selectedSolarBody">,
  bodyId: string,
  isPlanetCloseup: boolean,
): boolean {
  if (state.selectedSolarBody === bodyId) return true;
  if (state.hudCollapsed || isPlanetCloseup) return false;
  return state.depth === "L3";
}

export function shouldEmitHistoricalLabel(
  state: Pick<ObservatoryState, "solarFramePreset" | "solarPhysicalScale" | "selectedSolarBody" | "hudCollapsed">,
  id: string, earthDistance: number,
): boolean {
  const near = state.solarFramePreset !== "full" && state.solarFramePreset !== "outer" &&
    earthDistance < (state.solarPhysicalScale ? 0.14 : 2.4);
  return state.selectedSolarBody === id || (!state.hudCollapsed && near);
}

export function emitSolarLabels(
  state: ObservatoryState,
  ctx: EngineContext,
  solarYears: number,
  lightPulseRadius: number,
  lightPulseVisible: boolean,
  lightPulseHours: number,
  planets: SolarPlanetBuilder,
  satellites: SolarSatellitesController,
  eras: SolarEraStructures | null,
  labelsOut: ScreenLabel[],
): void {
  const ui = UI_STRINGS[state.locale];
  const selectedId = state.selectedSolarBody;
  const calYear = solarYearsToCalendarYear(solarYears);
  const isReal = state.solarEra === "real-2026";
  // Quiet Story mode (collapsed Console) keeps only major planets, light wave, and any explicitly selected body
  const quietLanding = state.hudCollapsed;
  const formatDecimal = (value: number) =>
    value.toFixed(1).replace(".", UI_STRINGS[state.locale].archAudit.decimalSeparator);
  const avoidLabelCollision = (x: number, y: number, visible: boolean) => {
    let labelY = y;
    if (visible) {
      for (const other of labelsOut) {
        if (other.visible && Math.abs(other.x - x) < 92 && Math.abs(other.y - labelY) < 26) {
          labelY += labelY > 540 ? -28 : 28;
          break;
        }
      }
    }
    return labelY;
  };

  // Detect close-up inspection of a planet or the Sun so distant background labels never stamp across its face
  ctx.getCameraPosition(tmpCamPos);
  const earth = planets.planetRoots.get("earth");
  const earthDistance = earth ? tmpCamPos.distanceTo(earth.getWorldPosition(tmpPos)) : Infinity;
  let isPlanetCloseup = false;
  const selRoot = planets.planetRoots.get(selectedId);
  const selSurf = planets.planetSurfaces.get(selectedId);
  if (selRoot && selSurf) {

    selRoot.getWorldPosition(tmpPos);
    isPlanetCloseup = tmpCamPos.distanceTo(tmpPos) < Math.max(0.45, selSurf.scale.x * 6.5);
  }

  if (lightPulseVisible) {
    const pulseArc = lightPulseRadius * 0.88;
    const elevation35 = THREE.MathUtils.degToRad(35);
    const scrWave = ctx.projectToScreen(
      tmpPos.set(pulseArc * Math.cos(elevation35), pulseArc * Math.sin(elevation35), 0),
    );
    labelsOut.push({
      id: "solar-light-wave",
      text: ui.sceneLabels.lightWaveFront,
      subtext: `${formatDecimal(lightPulseHours)} ${ui.units.h}`,
      x: scrWave.x,
      y: scrWave.y,
      visible: scrWave.visible,
      accent: true,
      priority: 100,
    });
  }

  for (const id of ["earth", "mars", "jupiter", "saturn", "uranus", "neptune"] as const) {
    if (isPlanetCloseup && selectedId !== id) continue;
    const root = planets.planetRoots.get(id);
    const surf = planets.planetSurfaces.get(id);
    if (!root || !surf) continue;
    tmpPos.copy(root.position);
    tmpPos.y += surf.scale.y * root.scale.y * 1.45;
    const scr = ctx.projectToScreen(tmpPos);
    labelsOut.push({
      id: `solar-${id}`,
      text: ui.solarBodyNames[id],
      x: scr.x,
      y: scr.y,
      visible: scr.visible,
      accent: selectedId === id,
      priority: selectedId === id ? 100 : 88,
    });
  }

  if (planets.plutoSurface && (!isPlanetCloseup || selectedId === "pluto" || selectedId === "pluto-vault")) {
    tmpPos.copy(planets.plutoRoot.position);
    tmpPos.y += planets.plutoSurface.scale.y * planets.plutoRoot.scale.y * 1.8 + (state.solarPhysicalScale ? 0.008 : 0.04);
    const scr = ctx.projectToScreen(tmpPos);
    const hasPlutoVault = state.solarEra === "bunker-era" && isEpochObjectActive("pluto-vault", calYear, state.solarEra);
    labelsOut.push({
      id: "solar-pluto",
      text: hasPlutoVault ? ui.sceneLabels.plutoHeritage : ui.solarBodyNames.pluto,
      x: scr.x,
      y: scr.y,
      visible: scr.visible,
      accent: selectedId === "pluto" || selectedId === "pluto-vault",
      priority: selectedId === "pluto" || selectedId === "pluto-vault" ? 100 : 82,
    });
  }

  for (let i = 0; i < historicalEntries.length; i++) {
    const entry = historicalEntries[i];
    const { id } = entry;
    const selected = selectedId === id;
    if (!shouldEmitHistoricalLabel(state, id, earthDistance) || (!selected && isPlanetCloseup)) continue;
    if (!isEpochObjectActive(id, calYear, state.solarEra)) continue;
    const mesh = satellites.historicalMeshes.get(id);
    if (!mesh || !isObjectTreeVisible(mesh)) continue;
    mesh.getWorldPosition(tmpPos);
    tmpPos.y += state.solarPhysicalScale ? 0.0009 : PLANET_VISUALS.earth.radius * 0.068;
    const scr = ctx.projectToScreen(tmpPos);
    labelsOut.push({
      id: `orb-${id}`,
      text: ui.solarBodyNames[id as keyof typeof ui.solarBodyNames] ?? entry.name[state.locale] ?? id,
      subtext: formatEpochYears(entry, state.locale),
      x: scr.x, y: avoidLabelCollision(scr.x, scr.y, scr.visible), visible: scr.visible,
      accent: selected, priority: selected ? 86 : 66,
    });
  }
  if (isReal && state.orbitals) {
    for (const p of state.orbitals.deepSpace) {
      if (!isEpochObjectActive(p.id, calYear, state.solarEra)) continue;
      if (!shouldEmitSecondarySolarLabel(state, p.id, isPlanetCloseup)) continue;
      const m = satellites.deepSpaceMarkers.get(p.id);
      if (!m || !isObjectTreeVisible(m)) continue;
      tmpPos.copy(m.position);
      tmpPos.y += 0.24 * m.scale.y;
      const scr = ctx.projectToScreen(tmpPos);
      const labelY = avoidLabelCollision(scr.x, scr.y, scr.visible);
      labelsOut.push({
        id: `ds-${p.id}`,
        text:
          p.id === "jwst"
            ? ui.sceneLabels.jwstShort
            : p.id === "tesla-roadster"
              ? ui.sceneLabels.starmanShort
              : ui.sceneLabels.europaClipperShort,
        x: scr.x,
        y: labelY,
        visible: scr.visible,
        accent: selectedId === p.id,
        priority: selectedId === p.id ? 100 : 60,
      });
    }
    const selMinor = planets.minorBodyMeshes.get(selectedId);
    if (selMinor) {
      tmpPos.copy(selMinor.position);
      tmpPos.y += state.solarPhysicalScale ? 0.015 : 0.14;
      const scr = ctx.projectToScreen(tmpPos);
      labelsOut.push({
        id: `minor-${selectedId}`,
        text: ui.solarBodyNames[selectedId as keyof typeof ui.solarBodyNames] ?? selectedId,
        x: scr.x,
        y: scr.y,
        visible: scr.visible,
        accent: true,
        priority: 100,
      });
    }
    for (const [cid, comet] of planets.cometGroups.entries()) {
      if (!shouldEmitSecondarySolarLabel(state, cid, isPlanetCloseup)) continue;
      if (cid !== selectedId && cid !== "halley") continue;
      tmpPos.copy(comet.root.position);
      tmpPos.y += state.solarPhysicalScale ? 0.025 : 0.18;
      const scr = ctx.projectToScreen(tmpPos);
      const labelY = avoidLabelCollision(scr.x, scr.y, scr.visible);
      labelsOut.push({
        id: `comet-${cid}`,
        text: ui.solarBodyNames[cid as keyof typeof ui.solarBodyNames] ?? cid,
        x: scr.x,
        y: labelY,
        visible: scr.visible,
        accent: selectedId === cid,
        priority: selectedId === cid ? 100 : 62,
      });
    }
    if (selectedId === "parker" && isEpochObjectActive(selectedId, calYear, state.solarEra)) {
      const pk = satellites.getParkerGroup();
      if (pk && isObjectTreeVisible(pk)) {
        tmpPos.copy(pk.position);
        tmpPos.y += state.solarPhysicalScale ? 0.025 : 0.18;
        const scr = ctx.projectToScreen(tmpPos);
        labelsOut.push({
          id: "ds-parker",
          text: ui.solarBodyNames.parker,
          x: scr.x,
          y: scr.y,
          visible: scr.visible,
          accent: true,
          priority: 100,
        });
      }
    }
    if (
      (selectedId === "iss" || selectedId === "tiangong" || selectedId === "arktika-m1") &&
      isEpochObjectActive(selectedId, calYear, state.solarEra) && satellites.stationMeshes.has(selectedId)
    ) {
      const stMesh = satellites.stationMeshes.get(selectedId)!;
      if (isObjectTreeVisible(stMesh)) {
        stMesh.getWorldPosition(tmpPos);
        tmpPos.y += state.solarPhysicalScale ? 0.012 : 0.09;
        const scr = ctx.projectToScreen(tmpPos);
        labelsOut.push({
          id: `orb-${selectedId}`,
          text:
            selectedId === "iss"
              ? ui.sceneLabels.issShort
              : selectedId === "tiangong"
                ? ui.sceneLabels.tiangongShort
                : ui.sceneLabels.arktikaShort,
          x: scr.x,
          y: scr.y,
          visible: scr.visible,
          accent: true,
          priority: 100,
        });
      }
    }
  } else if (state.solarEra === "crisis-deterrence" && eras) {
    if (eras.staircaseProbe?.visible && (!quietLanding || selectedId === "staircase-probe")) {
      tmpPos.copy(eras.staircaseProbe.position);
      tmpPos.y += state.solarPhysicalScale ? 0.04 : 0.34;
      const scr = ctx.projectToScreen(tmpPos);
      const labelY = avoidLabelCollision(scr.x, scr.y, scr.visible);
      labelsOut.push({
        id: "era-staircase",
        text: ui.sceneLabels.staircaseProbe,
        x: scr.x,
        y: labelY,
        visible: scr.visible,
        accent: selectedId === "staircase-probe",
        priority: selectedId === "staircase-probe" ? 100 : 64,
      });
    }

    if (eras.gravityBlueSpace?.visible && (!quietLanding || selectedId === "gravity-bluespace")) {
      tmpPos.copy(eras.gravityBlueSpace.position);
      tmpPos.y += state.solarPhysicalScale ? 0.04 : 0.34;
      const scrGb = ctx.projectToScreen(tmpPos);
      const labelY = avoidLabelCollision(scrGb.x, scrGb.y, scrGb.visible);
      labelsOut.push({
        id: "era-gravity-bluespace",
        text: ui.sceneLabels.gravityBluespaceShort,
        x: scrGb.x,
        y: labelY,
        visible: scrGb.visible,
        accent: selectedId === "gravity-bluespace",
        priority: selectedId === "gravity-bluespace" ? 100 : 82,
      });
    }

    if (eras.crisisDoomsdayFleet?.visible && (!quietLanding || selectedId === "doomsday-fleet")) {
      tmpPos.copy(eras.crisisDoomsdayFleet.position);
      tmpPos.y += state.solarPhysicalScale ? 0.02 : 0.16;
      const scrDf = ctx.projectToScreen(tmpPos);
      const labelY = avoidLabelCollision(scrDf.x, scrDf.y, scrDf.visible);
      labelsOut.push({
        id: "era-doomsday-fleet",
        text: ui.sceneLabels.doomsdayFleet,
        x: scrDf.x,
        y: labelY,
        visible: scrDf.visible,
        accent: selectedId === "doomsday-fleet",
        priority: selectedId === "doomsday-fleet" ? 100 : 90,
      });
    }
  } else if (state.solarEra === "bunker-era" && eras) {
    for (const [id, root, lbl] of [
      ["bunker-jupiter", eras.bunkerJupiterRoot, ui.sceneLabels.bunkerJupiter],
      ["halo-city", eras.haloCityRoot, ui.sceneLabels.haloCity],
      ["bunker-saturn", eras.bunkerSaturnRoot, ui.solarBodyNames["bunker-saturn"]],
      ["bunker-uranus", eras.bunkerUranusRoot, ui.sceneLabels.bunkerUranus],
      ["bunker-neptune", eras.bunkerNeptuneRoot, ui.sceneLabels.bunkerNeptune],
    ] as const) {
      if (!root.visible || !isEpochObjectActive(id, calYear, state.solarEra)) continue;
      if (quietLanding && selectedId !== id) continue;
      tmpPos.copy(root.position);
      tmpPos.y += state.solarPhysicalScale ? 0.018 : id === "bunker-jupiter" ? 0.14 : 0.10;
      const scrB = ctx.projectToScreen(tmpPos);
      const labelY = avoidLabelCollision(scrB.x, scrB.y, scrB.visible);
      labelsOut.push({
        id: `era-${id}`,
        text: lbl,
        x: scrB.x,
        y: labelY,
        visible: scrB.visible,
        accent: selectedId === id,
        priority: selectedId === id ? 100 : 78,
      });
    }
  }

  for (const sc of state.spacecraft) {
    if (!isEpochObjectActive(sc.id, calYear, state.solarEra)) continue;
    if (quietLanding && selectedId !== sc.id) continue;
    const marker = satellites.spacecraftMarkers.get(sc.id);
    if (!marker || !marker.visible) continue;
    const prop = propagateDeepSpaceProbe(sc, solarYears);
    tmpPos.copy(marker.position);
    tmpPos.y += 0.32 * marker.scale.y;
    const scr = ctx.projectToScreen(tmpPos);
    const labelY = avoidLabelCollision(scr.x, scr.y, scr.visible);
    labelsOut.push({
      id: `sc-${sc.id}`,
      text: sc.name[state.locale],
      subtext: `${formatDecimal(prop.distanceAu)} ${ui.units.au}`,
      x: scr.x,
      y: labelY,
      visible: scr.visible,
      accent: selectedId === sc.id,
      priority: selectedId === sc.id ? 100 : 56,
    });
  }
}
