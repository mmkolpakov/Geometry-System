import { describe, expect, it } from "vitest";
import {
  evaluateFiveKgDeficit,
  evaluatePocketMassLedger,
  formatDeltaOmegaScientific,
  OBSERVABLE_UNIVERSE_MATTER_MASS_KG,
  POCKET_ECOSPHERE_MASS_KG,
} from "../domain/sagaPhysics";
import { UI_STRINGS } from "../content/uiStrings";
import { TOMOKO_ACT_GUIDES } from "../content/tomokoGuide";
import dropletSrc from "./scenes/DropletQCDScene.ts?raw";
import dimensionsSrc from "./scenes/DimensionsScene.ts?raw";
import pocketSrc from "./scenes/PocketUniverseScene.ts?raw";

describe("v33.34.0 Canon Continuity & Diegetic Saga Threading", () => {
  it("computes exact 5-kg ecosphere Omega deficit relative to the observable universe matter mass", () => {
    const eco = evaluateFiveKgDeficit(POCKET_ECOSPHERE_MASS_KG);
    expect(eco.ecosphereMassKg).toBe(5);
    expect(eco.observableUniverseMassKg).toBe(OBSERVABLE_UNIVERSE_MATTER_MASS_KG);
    expect(eco.deltaOmegaFraction).toBeCloseTo(5 / 1.5e53, 60);
    expect(eco.deltaOmegaFraction).toBeGreaterThan(3.0e-53);
    expect(eco.deltaOmegaFraction).toBeLessThan(3.5e-53);

    const ledger = evaluatePocketMassLedger(0);
    expect(ledger.ecosphereMassKg).toBe(5);
    expect(ledger.ecosphereDeltaOmega).toBe(eco.deltaOmegaFraction);
    expect(formatDeltaOmegaScientific(ledger.ecosphereDeltaOmega, 2)).toBe("3.33×10⁻⁵³");
    expect(ledger.effectiveOmegaM).toBeCloseTo(1.28, 6);
    expect(ledger.recollapsePreserved).toBe(true);
  });

  it("provides trilingual diegetic labels for Natural Selection, Blue Space 4D Tomb, and Singer's Foil Vector", () => {
    for (const loc of ["ru", "en", "zh-CN"] as const) {
      const labels = UI_STRINGS[loc].sceneLabels;
      expect(labels.naturalSelectionEscape.trim().length).toBeGreaterThan(6);
      expect(labels.blueSpaceTomb.trim().length).toBeGreaterThan(6);
      expect(labels.singerFoilVector.trim().length).toBeGreaterThan(6);
    }
  });

  it("threads Sophon 11D->2D, Battle of Darkness, Three Fairy Tales, 4D Tomb puddle, and Singer in Tomoko hints across RU/EN/ZH-CN", () => {
    expect(TOMOKO_ACT_GUIDES["surface-sky"].hints[1].tip.en).toContain("11D to 2D");
    expect(TOMOKO_ACT_GUIDES["droplet-qcd"].hints[0].tip.en).toContain("Battle of Darkness");
    expect(TOMOKO_ACT_GUIDES["geometry-cosmos"].hints[0].tip.en).toContain("16.7 km/s");
    expect(TOMOKO_ACT_GUIDES.dimensions.hints[0].tip.en).toContain("evaporating puddle");
    expect(TOMOKO_ACT_GUIDES.dimensions.hints[1].tip.en).toContain("Singer");

    expect(TOMOKO_ACT_GUIDES["surface-sky"].hints[1].tip.ru).toContain("11D");
    expect(TOMOKO_ACT_GUIDES["droplet-qcd"].hints[0].tip.ru).toContain("Битву во Тьме");
    expect(TOMOKO_ACT_GUIDES["geometry-cosmos"].hints[0].tip.ru).toContain("Юнь Тяньмина");
    expect(TOMOKO_ACT_GUIDES.dimensions.hints[0].tip.ru).toContain("4D-лужи");
    expect(TOMOKO_ACT_GUIDES.dimensions.hints[1].tip.ru).toContain("Певец");

    expect(TOMOKO_ACT_GUIDES["surface-sky"].hints[1].tip["zh-CN"]).toContain("从十一维展开为二维");
    expect(TOMOKO_ACT_GUIDES["droplet-qcd"].hints[0].tip["zh-CN"]).toContain("黑暗战役");
    expect(TOMOKO_ACT_GUIDES["geometry-cosmos"].hints[0].tip["zh-CN"]).toContain("云天明");
    expect(TOMOKO_ACT_GUIDES.dimensions.hints[0].tip["zh-CN"]).toContain("水洼");
    expect(TOMOKO_ACT_GUIDES.dimensions.hints[1].tip["zh-CN"]).toContain("歌者");
  });

  it("wires diegetic 3D continuity anchors in Acts 04, 08, and 09", () => {
    expect(dropletSrc).toContain("droplet-natural-selection");
    expect(dimensionsSrc).toContain("tombEvapRing");
    expect(dimensionsSrc).toContain("dim-blue-space-tomb");
    expect(dimensionsSrc).toContain("singerTrailLine");
    expect(dimensionsSrc).toContain("dim-singer-vector");
    expect(pocketSrc).toContain("cachedLedger");
    expect(pocketSrc).toContain("formatDeltaOmegaScientific(this.cachedLedger.ecosphereDeltaOmega");
    expect(pocketSrc).toContain("ecosphereDeltaOmega: this.cachedLedger.ecosphereDeltaOmega");
    expect(dimensionsSrc).toContain("this.vaultGroup.visible && this.blueSpaceMount.visible");
    expect(dimensionsSrc).toContain("this.flatten2DGroup.updateMatrixWorld()");
  });
});
