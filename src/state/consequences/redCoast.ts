import {
  clearLiveConsequence,
  getConsequenceState,
  isCurrentConsequencePhase,
  publishLiveConsequence,
  setConsequenceState,
} from "../liveConsequence";
import { useObservatoryStore } from "../observatoryStore";

export const RED_COAST_MAX_PULSE_HOURS = 26;

/**
 * Logarithmic wavefront pacing matching the log-scaled Solar System map:
 * integrates dh/dt = r0 + k * h analytically and clamps at 26 h (terminal memorial state)
 * so every inner/outer milestone remains readable for >= 3.9 s and never loops back to 0.
 */
export function advanceRedCoastLightPulseHours(hours: number, dt: number): number {
  if (!Number.isFinite(hours) || !Number.isFinite(dt)) {
    return 0;
  }
  const h = Math.max(0, Math.min(RED_COAST_MAX_PULSE_HOURS, hours));
  if (h >= RED_COAST_MAX_PULSE_HOURS || dt <= 0) {
    return h;
  }
  const safeDt = Math.min(dt, 0.25);
  const r0 = 0.018;
  const k = 0.28;
  const next = (h + r0 / k) * Math.exp(k * safeDt) - r0 / k;
  return Math.min(RED_COAST_MAX_PULSE_HOURS, next);
}

/** Act 01 (Red Coast): light-time milestones along the expanding radio wavefront. */
export function syncRedCoastConsequence(
  lightPulseHours: number,
  lightPulseActive: boolean,
  isCanonicalSolar: boolean,
  testMode: boolean,
): void {
  if (testMode || !isCanonicalSolar || !lightPulseActive || !Number.isFinite(lightPulseHours)) {
    clearLiveConsequence("red-coast");
    return;
  }
  const h = Math.max(0, lightPulseHours);
  let phaseKey: string;
  if (h < 0.14) phaseKey = "red-coast:moon";
  else if (h < 0.55) phaseKey = "red-coast:sun-mars";
  else if (h < 5.5) phaseKey = "red-coast:jupiter";
  else if (h < 18.0) phaseKey = "red-coast:pluto";
  else phaseKey = "red-coast:proxima-reply";

  if (isCurrentConsequencePhase("red-coast", phaseKey)) return;

  useObservatoryStore.getState().recordCosmicMemory({ redCoastTransmitted: true });

  if (phaseKey === "red-coast:moon") {
    setConsequenceState("red-coast", "cueStage", "moon");
    publishLiveConsequence({
      act: "red-coast",
      phaseKey,
      severity: "calm",
      headline: {
        ru: "Волновой фронт · орбита Луны (1,28 с)",
        en: "Wavefront · Lunar orbit (1.28 s)",
        "zh-CN": "波前 · 月球轨道（1.28 秒）",
      },
      subline: {
        ru: "Сигнал «Красного берега» покинул Землю со скоростью c",
        en: "Red Coast carrier left Earth at c = 299,792 km/s",
        "zh-CN": "红岸载波以光速 c 离开地球",
      },
    });
  } else if (phaseKey === "red-coast:sun-mars") {
    publishLiveConsequence({
      act: "red-coast",
      phaseKey,
      severity: "escalating",
      headline: {
        ru: "Солнце 8 мин 20 с → Марс · усиление короной",
        en: "Sun 8m 20s → Mars · coronal gain",
        "zh-CN": "太阳 8 分 20 秒 → 火星 · 日冕增益",
      },
      subline: {
        ru: "Радиолуч отражён солнечным усилителем в межзвёздную среду",
        en: "Solar-amplified broadcast enters the inner system",
        "zh-CN": "经太阳放大的电波进入内太阳系",
      },
    });
  } else if (phaseKey === "red-coast:jupiter") {
    publishLiveConsequence({
      act: "red-coast",
      phaseKey,
      severity: "escalating",
      headline: {
        ru: "Рубеж Юпитера · ~43 световых минуты",
        en: "Jupiter frontier · ~43 light-minutes",
        "zh-CN": "木星前沿 · 约 43 光分",
      },
      subline: {
        ru: "Фронт c·t миновал пояс астероидов и газовые гиганты",
        en: "Wavefront c·t passed the asteroid belt and gas giants",
        "zh-CN": "光速波前已越过小行星带与气态巨行星",
      },
    });
  } else if (phaseKey === "red-coast:pluto") {
    publishLiveConsequence({
      act: "red-coast",
      phaseKey,
      severity: "escalating",
      headline: {
        ru: "Плутон · 5,5 светового часа → гелиопауза",
        en: "Pluto · 5.5 light-hours → heliopause",
        "zh-CN": "冥王星 · 5.5 光时 → 日球层顶",
      },
      subline: {
        ru: "Сигнал необратимо уходит за пределы Солнечной системы",
        en: "Transmission crosses beyond the Solar System irreversibly",
        "zh-CN": "信号不可逆转地飞出太阳系边界",
      },
    });
  } else {
    const shouldFireCue =
      getConsequenceState("red-coast", "cueStage") !== "proxima-reply";
    setConsequenceState("red-coast", "cueStage", "proxima-reply");
    publishLiveConsequence({
      act: "red-coast",
      phaseKey,
      severity: "memorial",
      ...(shouldFireCue ? { audioCue: "radio" as const } : {}),
      headline: {
        ru: "«Не отвечать. Не отвечать. Не отвечать.»",
        en: "“Do not answer. Do not answer. Do not answer.”",
        "zh-CN": "「不要回答！不要回答！不要回答！」",
      },
      subline: {
        ru: "Проксима Центавра · 4,2465 св. года (ответ через 8,49 года)",
        en: "Proxima Centauri · 4.2465 ly (round-trip reply 8.49 yr)",
        "zh-CN": "比邻星 · 4.2465 光年（往返 8.49 年）",
      },
    });
  }
}
