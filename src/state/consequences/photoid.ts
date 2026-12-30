import {
  clearLiveConsequence,
  getConsequenceState,
  isCurrentConsequencePhase,
  publishLiveConsequence,
  setConsequenceState,
} from "../liveConsequence";
import { useObservatoryStore } from "../observatoryStore";

/** Act 06 (Photoid Strike): honest 4-stage physical rupture or sub-critical survival. */
export function syncPhotoidConsequence(
  cycle: number,
  mode: "strike" | "dilation",
  energyExceedsBindingLowerBound: boolean,
  ratioToSunBinding: number,
  testMode: boolean,
): void {
  if (testMode || mode !== "strike" || !Number.isFinite(cycle) || !Number.isFinite(ratioToSunBinding)) {
    clearLiveConsequence("photoid-time");
    return;
  }
  const c = Math.max(0, Math.min(1, cycle));
  const tier = energyExceedsBindingLowerBound ? "unbind" : "sub";
  let stage: string;
  if (c < 0.205) stage = "approach";
  else if (c < 0.24) stage = "penetration";
  else if (c < 0.50) stage = "rupture";
  else stage = "remnant";

  const ratioLabel = ratioToSunBinding >= 1
    ? `${ratioToSunBinding.toFixed(2)}× U☉`
    : `${ratioToSunBinding.toFixed(3)}× U☉`;
  const phaseKey = `photoid:${tier}:${stage}:${ratioLabel}`;
  if (isCurrentConsequencePhase("photoid-time", phaseKey)) return;

  const prevTier = getConsequenceState("photoid-time", "lastTier");
  const prevStage = getConsequenceState("photoid-time", "lastStage");
  const prevRatio = getConsequenceState("photoid-time", "lastRatio");
  const userParamChanged =
    (prevTier !== "" && prevTier !== tier) ||
    (prevStage === stage && prevRatio !== "" && prevRatio !== ratioLabel);
  setConsequenceState("photoid-time", "lastTier", tier);
  setConsequenceState("photoid-time", "lastStage", stage);
  setConsequenceState("photoid-time", "lastRatio", ratioLabel);

  if (stage === "approach") {
    publishLiveConsequence({
      act: "photoid-time",
      phaseKey,
      severity: "escalating",
      ...(userParamChanged ? { immediate: true } : {}),
      headline: {
        ru: `Сближение фотоида · Eₖ = ${ratioLabel}`,
        en: `Photoid inbound · Eₖ = ${ratioLabel}`,
        "zh-CN": `光粒逼近 · Eₖ = ${ratioLabel}`,
      },
      subline: {
        ru: energyExceedsBindingLowerBound
          ? "Кинетическая энергия превышает нижнюю оценку энергии связи звезды"
          : "Докритический режим: энергия ниже нижней оценки связи",
        en: energyExceedsBindingLowerBound
          ? "Kinetic energy exceeds the stellar binding-energy lower bound U☉"
          : "Sub-critical regime: below the binding-energy lower bound U☉",
        "zh-CN": energyExceedsBindingLowerBound
          ? "动能已超过恒星引力结合能下界 U☉"
          : "亚临界预设：动能低于引力结合能下界 U☉",
      },
    });
  } else if (stage === "penetration") {
    publishLiveConsequence({
      act: "photoid-time",
      phaseKey,
      severity: "critical",
      ...(userParamChanged ? { immediate: true } : {}),
      headline: {
        ru: "Пробой фотосферы · удар в конвективную зону",
        en: "Photosphere breached · core shockwave initiated",
        "zh-CN": "光球层被击穿 · 核心激波触发",
      },
      subline: {
        ru: `Передача импульса при ${ratioLabel}`,
        en: `Relativistic energy deposition at ${ratioLabel}`,
        "zh-CN": `相对论能量注入：${ratioLabel}`,
      },
    });
  } else if (stage === "rupture") {
    const cueTierKey = `fired:${tier}`;
    const shouldFireCue =
      getConsequenceState("photoid-time", "firedRuptureTier") !== cueTierKey;
    setConsequenceState("photoid-time", "firedRuptureTier", cueTierKey);
    publishLiveConsequence({
      act: "photoid-time",
      phaseKey,
      severity: energyExceedsBindingLowerBound ? "critical" : "calm",
      ...(shouldFireCue ? { audioCue: energyExceedsBindingLowerBound ? "braaam" : "chirp" } : {}),
      ...(userParamChanged ? { immediate: true } : {}),
      headline: {
        ru: energyExceedsBindingLowerBound
          ? `Достигнута нижняя оценка энергии связи · Eₖ ≥ U☉ (${ratioLabel})`
          : `Вспышка короны · звезда устояла (${ratioLabel})`,
        en: energyExceedsBindingLowerBound
          ? `Binding-energy lower bound reached · Eₖ ≥ U☉ (${ratioLabel})`
          : `Coronal flare · star survives (${ratioLabel})`,
        "zh-CN": energyExceedsBindingLowerBound
          ? `动能达到引力结合能下界 · Eₖ ≥ U☉（${ratioLabel}）`
          : `日冕耀斑 · 恒星幸存（${ratioLabel}）`,
      },
      subline: {
        ru: energyExceedsBindingLowerBound
          ? "Это необходимое условие. Разрушение звезды показано по сюжету романа."
          : "Увеличьте массу или скорость, чтобы достичь нижней оценки энергии связи",
        en: energyExceedsBindingLowerBound
          ? "This condition is necessary but insufficient. The disruption follows the novel."
          : "Increase mass or speed to reach the binding-energy lower bound",
        "zh-CN": energyExceedsBindingLowerBound
          ? "这只是必要条件。恒星瓦解是小说情节。"
          : "增加质量或速度以达到引力结合能下界",
      },
    });
    if (energyExceedsBindingLowerBound) {
      useObservatoryStore.getState().recordCosmicMemory({ photoidStarShattered: true });
    }
  } else {
    publishLiveConsequence({
      act: "photoid-time",
      phaseKey,
      severity: energyExceedsBindingLowerBound ? "memorial" : "calm",
      ...(userParamChanged ? { immediate: true } : {}),
      headline: {
        ru: energyExceedsBindingLowerBound
          ? "Достигнута нижняя оценка энергии связи · Eₖ ≥ U☉"
          : `Звезда сохранила равновесие (${ratioLabel})`,
        en: energyExceedsBindingLowerBound
          ? "Binding-energy lower bound reached · Eₖ ≥ U☉"
          : `Star remains bound (${ratioLabel})`,
        "zh-CN": energyExceedsBindingLowerBound
          ? "动能达到引力结合能下界 · Eₖ ≥ U☉"
          : `恒星保持引力束缚（${ratioLabel}）`,
      },
      subline: {
        ru: energyExceedsBindingLowerBound
          ? "Разрушение звезды — сюжет романа. Исход зависит от доли переданной энергии."
          : "Гравитационная связь удержала ядро от разлёта",
        en: energyExceedsBindingLowerBound
          ? "The novel depicts disruption. The outcome depends on how much energy transfers to the star."
          : "Self-gravity kept the stellar core bound",
        "zh-CN": energyExceedsBindingLowerBound
          ? "恒星瓦解是小说情节。实际结果取决于传给恒星的能量比例。"
          : "自引力维持了恒星核心稳定",
      },
    });
  }
}
