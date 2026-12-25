import {
  computeStarSystemHash,
  getStarSystemPreset,
  SOLAR_SYSTEM_PRESET,
  SOLAR_SYSTEM_PRESET_HASH,
  type StarSystemPresetV1,
} from "../data/starSystems";
import type { ActId } from "../state/observatoryStore";
import { CANON_MANIFEST, type DirectorCameraPreset } from "./canonManifest";

export function isCanonicalSolarSystem(preset: StarSystemPresetV1): boolean {
  return (
    preset.id === SOLAR_SYSTEM_PRESET.id &&
    computeStarSystemHash(preset) === SOLAR_SYSTEM_PRESET_HASH
  );
}

/**
 * Resolves Act camera presets dynamically so non-Solar star-system presets in Act 01
 * (`trappist-1`, `alpha-cen-ab`, or custom imported systems) expose their own `framePresets`
 * and habitable-zone tracking target instead of hardcoded Solar System labels/coordinates.
 */
export function getEffectiveDirectorCameraPresets(
  actId: ActId,
  activeStarSystemId: string,
  customStarSystem?: StarSystemPresetV1 | null,
): readonly DirectorCameraPreset[] {
  if (actId !== "red-coast") {
    return CANON_MANIFEST[actId].cameraPresets;
  }
  const preset = getStarSystemPreset(activeStarSystemId, customStarSystem);
  if (isCanonicalSolarSystem(preset)) {
    return CANON_MANIFEST["red-coast"].cameraPresets;
  }

  const fp = preset.framePresets;
  const habitableOffset = Math.max(0.55, fp.earth.overviewOffset);
  return [
    {
      id: "full",
      label: { ru: "Вся система", en: "Full system", "zh-CN": "全星系" },
      position: fp.full.pos,
      target: fp.full.target,
    },
    {
      id: "inner",
      label: { ru: "Ближние орбиты", en: "Inner orbits", "zh-CN": "内层轨道" },
      position: fp.inner.pos,
      target: fp.inner.target,
    },
    {
      id: "habitable",
      label: { ru: "Обитаемая зона", en: "Habitable zone", "zh-CN": "宜居带" },
      position: fp.earth.pos,
      target: fp.earth.target,
      ...(fp.earth.bodyId
        ? {
            trackSubject: fp.earth.bodyId,
            trackOffset: [
              0,
              Number((habitableOffset * 0.48).toFixed(3)),
              Number((habitableOffset * 0.92).toFixed(3)),
            ] as const,
          }
        : {}),
    },
    {
      id: "outer",
      label: { ru: "Внешние орбиты", en: "Outer orbits", "zh-CN": "外层轨道" },
      position: fp.outer.pos,
      target: fp.outer.target,
    },
  ];
}
