import {
  clearLiveConsequence,
  getConsequenceState,
  isCurrentConsequencePhase,
  publishLiveConsequence,
  setConsequenceState,
} from "../liveConsequence";

/** Act 07 (Geometry & Warp): Riemannian curvature K, GW ripples, Fuchs et al. (2024) subluminal warp & novel Death Line. */
export function syncGeometryCosmosConsequence(
  warpMode: boolean,
  warpBeta: number,
  gwRipples: boolean,
  curvatureK: number,
  testMode: boolean,
): void {
  if (testMode || !Number.isFinite(curvatureK) || !Number.isFinite(warpBeta)) {
    clearLiveConsequence("geometry-cosmos");
    return;
  }
  const absBeta = Math.abs(warpBeta);
  let stage: "warp-deathline" | "warp-subluminal" | "gw" | "flat" | "hyperbolic" | "spherical" | "";
  if (warpMode && absBeta > 0.12) stage = "warp-deathline";
  else if (warpMode) stage = "warp-subluminal";
  else if (gwRipples) stage = "gw";
  else if (Math.abs(curvatureK) < 0.08) stage = "flat";
  else if (curvatureK < -0.15) stage = "hyperbolic";
  else if (Math.abs(curvatureK - 1.0) > 0.18) stage = "spherical";
  else stage = "";

  if (!stage) {
    clearLiveConsequence("geometry-cosmos");
    return;
  }
  const phaseKey = `geometry:${stage}`;
  if (isCurrentConsequencePhase("geometry-cosmos", phaseKey)) return;

  if (stage === "warp-deathline") {
    const shouldFireCue = getConsequenceState("geometry-cosmos", "cueStage") !== "warp-deathline";
    setConsequenceState("geometry-cosmos", "cueStage", "warp-deathline");
    publishLiveConsequence({
      act: "geometry-cosmos",
      phaseKey,
      severity: "critical",
      immediate: true,
      ...(shouldFireCue ? { audioCue: "chirp" as const } : {}),
      headline: {
        ru: `Варп-метрика (v_s < c) · след «линии смерти»`,
        en: `Subluminal warp (v_s < c) · Death Line wake`,
        "zh-CN": `亚光速曲率泡（v_s < c）· 死线航迹`,
      },
      subline: {
        ru: "Fuchs et al. (2024): локальное c инвариантно; снижение c — допущение романа",
        en: "Fuchs et al. (2024): local c is invariant; lowered-c wake is a novel premise",
        "zh-CN": "Fuchs 等（2024）：局域光速 c 不变；低光速航迹为小说设定",
      },
    });
  } else if (stage === "warp-subluminal") {
    publishLiveConsequence({
      act: "geometry-cosmos",
      phaseKey,
      severity: "escalating",
      immediate: true,
      headline: {
        ru: "Сублюминальная варп-оболочка · Fuchs et al. (2024)",
        en: "Subluminal warp shell · Fuchs et al. (2024)",
        "zh-CN": "亚光速曲率外壳 · Fuchs 等（2024）",
      },
      subline: {
        ru: "Теоретическая метрика без отрицательной энергии; v_s строго ниже c",
        en: "Theoretical constant-velocity metric with positive matter; v_s < c",
        "zh-CN": "无需负能量的理论恒速度规；严格满足 v_s < c",
      },
    });
  } else if (stage === "gw") {
    const shouldFireCue = getConsequenceState("geometry-cosmos", "cueStage") !== "gw";
    setConsequenceState("geometry-cosmos", "cueStage", "gw");
    publishLiveConsequence({
      act: "geometry-cosmos",
      phaseKey,
      severity: "escalating",
      immediate: true,
      ...(shouldFireCue ? { audioCue: "chirp" as const } : {}),
      headline: {
        ru: "Гравитационные волны · квадрупольная деформация h₊/hₓ",
        en: "Gravitational waves · quadrupole strain h₊/hₓ",
        "zh-CN": "引力波涟漪 · 四极应变 h₊/hₓ",
      },
      subline: {
        ru: "Чирп двойной системы по шаблону LIGO (GW150914: 35 → 250 Гц)",
        en: "Binary inspiral chirp modeled on LIGO GW150914 (35 → 250 Hz)",
        "zh-CN": "双星旋进啁啾波，参考 LIGO GW150914（35 → 250 Hz）",
      },
    });
  } else if (stage === "flat") {
    publishLiveConsequence({
      act: "geometry-cosmos",
      phaseKey,
      severity: "calm",
      immediate: true,
      headline: {
        ru: "Евклидова метрика K ≈ 0 · сумма углов 180°",
        en: "Euclidean metric K ≈ 0 · triangle sum = 180°",
        "zh-CN": "欧几里得平直度规 K ≈ 0 · 内角和 180°",
      },
      subline: {
        ru: "Наблюдения Planck согласуются с плоской Вселенной (|Ω_k| ~ 10⁻³)",
        en: "Planck observations are consistent with spatial flatness (|Ω_k| ~ 10⁻³)",
        "zh-CN": "Planck 观测结果与空间平直一致（|Ω_k| ~ 10⁻³）",
      },
    });
  } else if (stage === "hyperbolic") {
    publishLiveConsequence({
      act: "geometry-cosmos",
      phaseKey,
      severity: "calm",
      immediate: true,
      headline: {
        ru: "Седловая кривизна K < 0 · сумма углов < 180°",
        en: "Hyperbolic toy metric K < 0 · triangle sum < 180°",
        "zh-CN": "双曲模型曲率 K < 0 · 内角和 < 180°",
      },
      subline: {
        ru: "Параллельные геодезические расходятся (геометрия Лобачевского)",
        en: "Parallel geodesics diverge exponentially (Lobachevsky geometry)",
        "zh-CN": "平行测地线呈指数发散（罗巴切夫斯基几何）",
      },
    });
  } else {
    publishLiveConsequence({
      act: "geometry-cosmos",
      phaseKey,
      severity: "calm",
      immediate: true,
      headline: {
        ru: "Сферическая кривизна K > 0 · сумма углов > 180°",
        en: "Spherical toy metric K > 0 · triangle sum > 180°",
        "zh-CN": "球面模型曲率 K > 0 · 内角和 > 180°",
      },
      subline: {
        ru: "Геодезические сходятся на положительно искривлённой поверхности",
        en: "Geodesics reconverge on a positively curved manifold",
        "zh-CN": "测地线在正曲率流形上重新汇聚",
      },
    });
  }
}
