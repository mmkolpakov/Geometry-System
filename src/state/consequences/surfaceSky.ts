import {
  clearLiveConsequence,
  getConsequenceState,
  isCurrentConsequencePhase,
  publishLiveConsequence,
  setConsequenceState,
} from "../liveConsequence";

/** Act 03 (Surface Sky): Stefan-Boltzmann zero-greenhouse T_eq & triple-sun syzygy with hysteresis. */
export function syncSurfaceSkyConsequence(
  equilibriumTempK: number,
  visibleSunCount: number,
  triplePlaying: boolean,
  testMode: boolean,
): void {
  if (testMode || !triplePlaying || !Number.isFinite(equilibriumTempK) || equilibriumTempK <= 0) {
    clearLiveConsequence("surface-sky");
    return;
  }
  const tK = Math.round(equilibriumTempK);
  const lastBand = getConsequenceState("surface-sky", "band");
  let band: "cold" | "temperate" | "hot";
  if (lastBand === "hot") {
    band = tK < 300 ? (tK < 230 ? "cold" : "temperate") : "hot";
  } else if (lastBand === "cold") {
    band = tK > 250 ? (tK > 320 ? "hot" : "temperate") : "cold";
  } else {
    band = tK > 320 ? "hot" : tK < 230 ? "cold" : "temperate";
  }
  setConsequenceState("surface-sky", "band", band);

  const syzygy = visibleSunCount >= 3;
  const stage = syzygy ? "syzygy" : band;
  const phaseKey = `surface:${stage}`;
  if (isCurrentConsequencePhase("surface-sky", phaseKey)) return;

  if (stage === "syzygy") {
    const shouldFireCue = getConsequenceState("surface-sky", "cueStage") !== "syzygy";
    setConsequenceState("surface-sky", "cueStage", "syzygy");
    publishLiveConsequence({
      act: "surface-sky",
      phaseKey,
      severity: "critical",
      ...(shouldFireCue ? { audioCue: "braaam" as const } : {}),
      headline: {
        ru: `Три солнца над горизонтом · T_eq ≈ ${tK} K`,
        en: `Triple suns above horizon · T_eq ≈ ${tK} K`,
        "zh-CN": `三日凌空 · 平衡温度 T_eq ≈ ${tK} K`,
      },
      subline: {
        ru: "Суммарный поток трёх светил (Эра Хаоса — мотив романа)",
        en: "Combined radiative flux of three suns (Chaotic Era — novel motif)",
        "zh-CN": "三颗恒星辐射叠加（乱纪元 — 小说意象）",
      },
    });
  } else if (stage === "hot") {
    publishLiveConsequence({
      act: "surface-sky",
      phaseKey,
      severity: "escalating",
      headline: {
        ru: `Тепловой срыв · T_eq > 320 K (сейчас ≈ ${tK} K)`,
        en: `Thermal surge · T_eq > 320 K (now ≈ ${tK} K)`,
        "zh-CN": `热失控区间 · T_eq > 320 K（当前约 ${tK} K）`,
      },
      subline: {
        ru: "Равновесный баланс Стефана — Больцмана выше земной нормы (~255 K)",
        en: "Zero-greenhouse Stefan-Boltzmann balance far above Earth's ~255 K",
        "zh-CN": "无温室效应平衡温度远超地球基准（约 255 K）",
      },
    });
  } else if (stage === "cold") {
    publishLiveConsequence({
      act: "surface-sky",
      phaseKey,
      severity: "memorial",
      headline: {
        ru: `Ледяная эра · T_eq < 230 K (сейчас ≈ ${tK} K)`,
        en: `Deep freeze · T_eq < 230 K (now ≈ ${tK} K)`,
        "zh-CN": `极寒区间 · T_eq < 230 K（当前约 ${tK} K）`,
      },
      subline: {
        ru: "Светила удалены; равновесная температура падает ниже точки замерзания",
        en: "Distant stars drop radiative equilibrium below freezing",
        "zh-CN": "恒星远离，辐射平衡温度跌破冰点",
      },
    });
  } else {
    publishLiveConsequence({
      act: "surface-sky",
      phaseKey,
      severity: "calm",
      headline: {
        ru: `Умеренный пояс · T_eq ≈ ${tK} K`,
        en: `Temperate radiative band · T_eq ≈ ${tK} K`,
        "zh-CN": `温和辐射带 · T_eq ≈ ${tK} K`,
      },
      subline: {
        ru: "Сопоставимо с земным равновесием 255 K (Эра Стабильности — мотив романа)",
        en: "Comparable to Earth's 255 K radiative equilibrium (Stable Era motif)",
        "zh-CN": "接近地球 255 K 辐射平衡（恒纪元意象）",
      },
    });
  }
}
