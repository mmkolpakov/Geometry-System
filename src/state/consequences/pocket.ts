import {
  clearLiveConsequence,
  isCurrentConsequencePhase,
  publishLiveConsequence,
} from "../liveConsequence";
import { useObservatoryStore } from "../observatoryStore";

/** Act 09 (Pocket Universe 647): cosmological mass-closure verdict. */
export function syncPocketConsequence(
  withdrawnPct: number,
  effectiveOmegaM: number,
  recollapsePreserved: boolean,
  testMode: boolean,
): void {
  if (testMode || !Number.isFinite(withdrawnPct) || !Number.isFinite(effectiveOmegaM)) {
    clearLiveConsequence("pocket-universe");
    return;
  }
  const om = effectiveOmegaM.toFixed(2);
  const phaseKey = recollapsePreserved ? `pocket:closed:${om}` : `pocket:open:${om}`;
  if (isCurrentConsequencePhase("pocket-universe", phaseKey)) return;

  useObservatoryStore.getState().recordCosmicMemory({
    pocketMassFate: recollapsePreserved ? "closed-rebirth" : "open-heatdeath",
  });
  if (recollapsePreserved) {
    publishLiveConsequence({
      act: "pocket-universe",
      phaseKey,
      severity: "calm",
      immediate: true,
      headline: {
        ru: `Ωeff = ${om} ≥ 1 · замкнутое возрождение сохранено`,
        en: `Ωeff = ${om} ≥ 1 · closed cosmic rebirth preserved`,
        "zh-CN": `Ωeff = ${om} ≥ 1 · 宇宙回归坍缩得以保留`,
      },
      subline: {
        ru: "Массы достаточно для сжатия Большой Вселенной в новый цикл",
        en: "Returned mass keeps the Great Universe above critical closure",
        "zh-CN": "归还的质量足以让大宇宙重启新纪元",
      },
    });
  } else {
    publishLiveConsequence({
      act: "pocket-universe",
      phaseKey,
      severity: "memorial",
      immediate: true,
      headline: {
        ru: `Ωeff = ${om} < 1 · порог сжатия утрачен`,
        en: `Ωeff = ${om} < 1 · closure threshold crossed`,
        "zh-CN": `Ωeff = ${om} < 1 · 已跌破闭合临界密度`,
      },
      subline: {
        ru: "Изъятие массы обрекает Большую Вселенную на вечное остывание",
        en: "Withheld mass condemns the Great Universe to eternal heat death",
        "zh-CN": "截留质量将使大宇宙滑向永恒热寂",
      },
    });
  }
}
