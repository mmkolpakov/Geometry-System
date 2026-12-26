import {
  clearLiveConsequence,
  getConsequenceState,
  isCurrentConsequencePhase,
  publishLiveConsequence,
  setConsequenceState,
} from "../liveConsequence";

/** Act 10 (Redemption & CCC): Penrose conformal crossover hypothesis & narrative Sky Record echo. */
export function syncRedemptionConsequence(
  view: "calabi-yau" | "compactification" | "ccc-aeons",
  cccProgress: number,
  pocketMassFate: "pending" | "closed-rebirth" | "open-heatdeath",
  testMode: boolean,
): void {
  if (testMode || view === "calabi-yau" || !Number.isFinite(cccProgress)) {
    clearLiveConsequence("redemption-time");
    return;
  }
  const p = Math.max(0, Math.min(1, cccProgress));
  let stage: "compactification" | "ccc-late" | "ccc-crossover" | "ccc-rebirth";
  if (view === "compactification") stage = "compactification";
  else if (p < 0.45) stage = "ccc-late";
  else if (p < 0.80) stage = "ccc-crossover";
  else stage = "ccc-rebirth";

  const phaseKey = `redemption:${stage}:${pocketMassFate}`;
  if (isCurrentConsequencePhase("redemption-time", phaseKey)) return;

  if (stage === "compactification") {
    publishLiveConsequence({
      act: "redemption-time",
      phaseKey,
      severity: "calm",
      immediate: true,
      headline: {
        ru: "Компактификация M₄ × CY₃ (6 вещ. изм., CY₆) · скрытые измерения",
        en: "Compactification M₄ × CY₃ (6 real dims, CY₆) · internal space",
        "zh-CN": "紧化框架 M₄ × CY₃（6 实维，CY₆）· 隐藏维度",
      },
      subline: {
        ru: "Теоретическая рамка теории струн (не подтверждена экспериментально)",
        en: "Theoretical string-theory framework (unconfirmed experimentally)",
        "zh-CN": "弦论理论框架（尚未获得实验证实）",
      },
    });
  } else if (stage === "ccc-late") {
    publishLiveConsequence({
      act: "redemption-time",
      phaseKey,
      severity: "calm",
      immediate: true,
      headline: {
        ru: "Поздний эон · разрежение к конформной границе Ω → 0",
        en: "Late aeon · thinning toward conformal boundary Ω → 0",
        "zh-CN": "纪元末期 · 向共形边界 Ω → 0 稀薄演化",
      },
      subline: {
        ru: "Гипотеза CCC Пенроуза: масштабная инвариантность безмассового вакуума",
        en: "Penrose CCC hypothesis: scale-invariant massless vacuum limit",
        "zh-CN": "彭罗斯 CCC 假说：无质量真空的尺度不变极限",
      },
    });
  } else if (stage === "ccc-crossover") {
    const shouldFireCue = getConsequenceState("redemption-time", "cueStage") !== "ccc-crossover";
    setConsequenceState("redemption-time", "cueStage", "ccc-crossover");
    const fateSuffix =
      pocketMassFate === "closed-rebirth"
        ? {
            ru: "Память 647: масса возвращена — золотой резонанс нового цикла",
            en: "647 memory: mass returned — golden resonance across the boundary",
            "zh-CN": "647 记忆：质量已归还 — 跨越边界的金色共鸣",
          }
        : pocketMassFate === "open-heatdeath"
          ? {
              ru: "Память 647: масса удержана — холодный переход к остыванию",
              en: "647 memory: mass withheld — austere cold-vacuum crossing",
              "zh-CN": "647 记忆：质量截留 — 走向冷寂的过渡",
            }
          : {
              ru: "Гипотеза Пенроуза (ĝ = Ω²g): конформное склеивание двух эонов",
              en: "Penrose hypothesis (ĝ = Ω²g): conformal junction between aeons",
              "zh-CN": "彭罗斯假说（ĝ = Ω²g）：相邻纪元的共形衔接",
            };
    publishLiveConsequence({
      act: "redemption-time",
      phaseKey,
      severity: pocketMassFate === "open-heatdeath" ? "memorial" : "escalating",
      immediate: true,
      ...(shouldFireCue ? { audioCue: "chime" as const } : {}),
      headline: {
        ru: "Рубеж эонов · конформное преобразование ĝ = Ω²g",
        en: "Aeon boundary · conformal rescaling ĝ = Ω²g",
        "zh-CN": "纪元边界 · 共形重标度 ĝ = Ω²g",
      },
      subline: fateSuffix,
    });
  } else {
    publishLiveConsequence({
      act: "redemption-time",
      phaseKey,
      severity: pocketMassFate === "open-heatdeath" ? "memorial" : "calm",
      immediate: true,
      headline: {
        ru:
          pocketMassFate === "open-heatdeath"
            ? "Разреженный предел · эхо удержанной массы 647"
            : "Новый эон · цикл времени открыт заново",
        en:
          pocketMassFate === "open-heatdeath"
            ? "Austere vacuum limit · echo of withheld 647 mass"
            : "New aeon · conformal time begins anew",
        "zh-CN":
          pocketMassFate === "open-heatdeath"
            ? "冷寂真空极限 · 647 截留质量的回响"
            : "新纪元开启 · 共形时间重新归零",
      },
      subline: {
        ru: "Эпилог по Баошу и гипотезе CCC Пенроуза (сюжетная интерпретация)",
        en: "Epilogue combining Penrose CCC hypothesis & Baoshu's narrative",
        "zh-CN": "结合彭罗斯 CCC 假说与宝树叙事的终章演绎",
      },
    });
  }
}
