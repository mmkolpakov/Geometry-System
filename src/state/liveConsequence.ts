import type { PulseSoundKind } from "../engine/cosmicAudio";
import { useObservatoryStore, type ActId, type Locale } from "./observatoryStore";

export type ConsequenceSeverity = "calm" | "escalating" | "critical" | "memorial";

export interface LiveConsequenceSnapshot {
  act: ActId;
  phaseKey: string;
  eventId: number;
  severity: ConsequenceSeverity;
  audioCue?: PulseSoundKind;
  headline: Record<Locale, string>;
  subline: Record<Locale, string>;
}

type Listener = () => void;

let currentSnapshot: LiveConsequenceSnapshot | null = null;
let nextEventId = 1;
let lastPhotoidCueStage = "";
let lastThreeSunsStage: "" | "coherent" | "diverging" | "chaotic" = "";
let lastThreeSunsCueStage = "";
let lastSurfaceBand: "" | "cold" | "temperate" | "hot" = "";
let lastSurfaceCueStage = "";
let lastDarkForestCueStage = "";
let lastGeometryCueStage = "";
let lastRedemptionCueStage = "";
const listeners = new Set<Listener>();

function emit(): void {
  for (const fn of listeners) {
    fn();
  }
}

export function getLiveConsequence(): LiveConsequenceSnapshot | null {
  return currentSnapshot;
}

export function subscribeLiveConsequence(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isCurrentConsequencePhase(act: ActId, phaseKey: string): boolean {
  return (
    currentSnapshot !== null &&
    currentSnapshot.act === act &&
    currentSnapshot.phaseKey === phaseKey
  );
}

export function publishLiveConsequence(
  input: Omit<LiveConsequenceSnapshot, "eventId">,
): LiveConsequenceSnapshot | null {
  if (
    currentSnapshot !== null &&
    currentSnapshot.act === input.act &&
    currentSnapshot.phaseKey === input.phaseKey
  ) {
    return null;
  }
  const next: LiveConsequenceSnapshot = {
    ...input,
    eventId: nextEventId++,
  };
  currentSnapshot = next;
  emit();
  return next;
}

export function clearLiveConsequence(onlyAct?: ActId): void {
  if (!onlyAct || onlyAct === "photoid-time") lastPhotoidCueStage = "";
  if (!onlyAct || onlyAct === "three-suns") {
    lastThreeSunsStage = "";
    lastThreeSunsCueStage = "";
  }
  if (!onlyAct || onlyAct === "surface-sky") {
    lastSurfaceBand = "";
    lastSurfaceCueStage = "";
  }
  if (!onlyAct || onlyAct === "dark-forest") lastDarkForestCueStage = "";
  if (!onlyAct || onlyAct === "geometry-cosmos") lastGeometryCueStage = "";
  if (!onlyAct || onlyAct === "redemption-time") lastRedemptionCueStage = "";
  if (currentSnapshot === null) return;
  if (onlyAct && currentSnapshot.act !== onlyAct) return;
  currentSnapshot = null;
  emit();
}

export function resetLiveConsequenceForTests(): void {
  currentSnapshot = null;
  nextEventId = 1;
  lastPhotoidCueStage = "";
  lastThreeSunsStage = "";
  lastThreeSunsCueStage = "";
  lastSurfaceBand = "";
  lastSurfaceCueStage = "";
  lastDarkForestCueStage = "";
  lastGeometryCueStage = "";
  lastRedemptionCueStage = "";
  emit();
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
    publishLiveConsequence({
      act: "red-coast",
      phaseKey,
      severity: "memorial",
      audioCue: "radio",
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

/** Act 04 (Droplet Battle): silent fleet-attrition staging across the battle cycle. */
export function syncDropletConsequence(
  battleSec: number,
  battlePeriod: number,
  scenario: "inspect" | "battle" | "swordholder",
  view: "exterior" | "pasta",
  testMode: boolean,
): void {
  if (testMode || view !== "exterior" || scenario !== "battle" || !Number.isFinite(battleSec) || battlePeriod <= 0) {
    clearLiveConsequence("droplet-qcd");
    return;
  }
  const frac = Math.max(0, Math.min(1, battleSec / battlePeriod));
  let phaseKey: string;
  if (frac < 0.14) phaseKey = "droplet:formation";
  else if (frac < 0.45) phaseKey = "droplet:breach";
  else if (frac < 0.78) phaseKey = "droplet:cascade";
  else phaseKey = "droplet:silence";

  if (isCurrentConsequencePhase("droplet-qcd", phaseKey)) return;

  if (phaseKey === "droplet:formation") {
    publishLiveConsequence({
      act: "droplet-qcd",
      phaseKey,
      severity: "calm",
      headline: {
        ru: "Строй объединённого флота · 2 000 кораблей",
        en: "Combined Fleet formation · 2,000 warships",
        "zh-CN": "联合舰队阵列 · 2,000 艘战舰",
      },
      subline: {
        ru: "Капля 3,5 м выходит на встречный курс у лимба Юпитера",
        en: "3.5 m Waterdrop closes along Jupiter's sunlit limb",
        "zh-CN": "3.5 米水滴沿木星晨昏线迎面逼近",
      },
    });
  } else if (phaseKey === "droplet:breach") {
    publishLiveConsequence({
      act: "droplet-qcd",
      phaseKey,
      severity: "critical",
      audioCue: "chirp",
      headline: {
        ru: "Пробой авангарда · таран без торможения",
        en: "Vanguard breached · zero-deceleration ramming",
        "zh-CN": "前锋阵线告破 · 无减速撞击穿透",
      },
      subline: {
        ru: "Острые повороты нарушают инерционные пределы человеческих кораблей",
        en: "Sharp-angle turns exceed human hull structural limits",
        "zh-CN": "锐角急转远超人类舰体结构极限",
      },
    });
  } else if (phaseKey === "droplet:cascade") {
    publishLiveConsequence({
      act: "droplet-qcd",
      phaseKey,
      severity: "critical",
      headline: {
        ru: "Каскад детонаций · связь с секторами потеряна",
        en: "Detonation cascade · fleet sectors going dark",
        "zh-CN": "连锁殉爆 · 各舰队扇区相继失联",
      },
      subline: {
        ru: "Сильнодействующая зеркальная оболочка не получает повреждений",
        en: "Strong-interaction mirror hull remains unblemished",
        "zh-CN": "强互作用力镜面外壳毫发无损",
      },
    });
  } else {
    publishLiveConsequence({
      act: "droplet-qcd",
      phaseKey,
      severity: "memorial",
      audioCue: "vacuum-silence",
      headline: {
        ru: "Радиотишина у Юпитера · флот замолк",
        en: "Radio silence over Jupiter · the fleet is gone",
        "zh-CN": "木星上空陷入静默 · 舰队全军覆没",
      },
      subline: {
        ru: "«Естественный отбор» и «Синий космос» уходят в глубокий космос",
        en: "Natural Selection and Blue Space escape into deep space",
        "zh-CN": "「自然选择」号与「蓝色空间」号逃向深空",
      },
    });
    useObservatoryStore.getState().recordCosmicMemory({ dropletFleetSilenced: true });
  }
}

/** Act 06 (Photoid Strike): honest 4-stage physical rupture or sub-critical survival. */
export function syncPhotoidConsequence(
  cycle: number,
  mode: "strike" | "dilation",
  canUnbindSun: boolean,
  ratioToSunBinding: number,
  testMode: boolean,
): void {
  if (testMode || mode !== "strike" || !Number.isFinite(cycle) || !Number.isFinite(ratioToSunBinding)) {
    clearLiveConsequence("photoid-time");
    return;
  }
  const c = Math.max(0, Math.min(1, cycle));
  const tier = canUnbindSun ? "unbind" : "sub";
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

  if (stage === "approach") {
    lastPhotoidCueStage = `${tier}:${stage}`;
    publishLiveConsequence({
      act: "photoid-time",
      phaseKey,
      severity: "escalating",
      headline: {
        ru: `Сближение фотоида · Eₖ = ${ratioLabel}`,
        en: `Photoid inbound · Eₖ = ${ratioLabel}`,
        "zh-CN": `光粒逼近 · Eₖ = ${ratioLabel}`,
      },
      subline: {
        ru: canUnbindSun
          ? "Кинетическая энергия превышает гравитационную связь звезды"
          : "Докритический режим: энергии недостаточно для разрыва звезды",
        en: canUnbindSun
          ? "Kinetic energy exceeds stellar gravitational binding U☉"
          : "Sub-critical regime: below stellar unbinding threshold U☉",
        "zh-CN": canUnbindSun
          ? "动能已超过恒星引力结合能 U☉"
          : "亚临界预设：动能低于恒星瓦解阈值 U☉",
      },
    });
  } else if (stage === "penetration") {
    publishLiveConsequence({
      act: "photoid-time",
      phaseKey,
      severity: "critical",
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
    const cueStageKey = `${tier}:${stage}`;
    const shouldFireCue = lastPhotoidCueStage !== cueStageKey;
    lastPhotoidCueStage = cueStageKey;
    publishLiveConsequence({
      act: "photoid-time",
      phaseKey,
      severity: canUnbindSun ? "critical" : "calm",
      ...(shouldFireCue ? { audioCue: canUnbindSun ? "braaam" : "chirp" } : {}),
      headline: {
        ru: canUnbindSun
          ? `Разрыв ядра · ${ratioLabel} > U☉`
          : `Вспышка короны · звезда устояла (${ratioLabel})`,
        en: canUnbindSun
          ? `Core unbound · ${ratioLabel} > U☉`
          : `Coronal flare · star survives (${ratioLabel})`,
        "zh-CN": canUnbindSun
          ? `核心瓦解 · ${ratioLabel} > U☉`
          : `日冕耀斑 · 恒星幸存（${ratioLabel}）`,
      },
      subline: {
        ru: canUnbindSun
          ? "Антиподальный джет и сброс плазменной оболочки"
          : "Поднимите массу или число девяток до 14 для разрушения звезды",
        en: canUnbindSun
          ? "Antipodal breakout jet and expanding plasma shell"
          : "Raise speed to 14 nines to cross the unbinding threshold",
        "zh-CN": canUnbindSun
          ? "对跖喷流爆发，等离子体壳层向外膨胀"
          : "将速度提升至 14 个 9 以越过恒星瓦解阈值",
      },
    });
    if (canUnbindSun) {
      useObservatoryStore.getState().recordCosmicMemory({ photoidStarShattered: true });
    }
  } else {
    lastPhotoidCueStage = `${tier}:${stage}`;
    publishLiveConsequence({
      act: "photoid-time",
      phaseKey,
      severity: canUnbindSun ? "memorial" : "calm",
      headline: {
        ru: canUnbindSun
          ? "Звезда разрушена · расширяющаяся туманность"
          : `Звезда сохранила равновесие (${ratioLabel})`,
        en: canUnbindSun
          ? "Star destroyed · expanding debris nebula"
          : `Star remains bound (${ratioLabel})`,
        "zh-CN": canUnbindSun
          ? "恒星已毁灭 · 残骸星云向外扩散"
          : `恒星保持引力束缚（${ratioLabel}）`,
      },
      subline: {
        ru: canUnbindSun
          ? "Ударная волна испепеляет орбиту планеты за минуты"
          : "Гравитационная связь удержала ядро от разлёта",
        en: canUnbindSun
          ? "Blast front scorches the planetary orbit within minutes"
          : "Self-gravity kept the stellar core bound",
        "zh-CN": canUnbindSun
          ? "激波前沿在数分钟内吞没行星轨道"
          : "自引力维持了恒星核心稳定",
      },
    });
  }
}

/** Act 08 (Dimensions): Dual-Vector Foil 3D -> 2D collapse milestones. */
export function syncDimensionsConsequence(
  flattenProgress: number,
  dimMode: "slice4d" | "flatten2d",
  testMode: boolean,
): void {
  if (testMode || dimMode !== "flatten2d" || !Number.isFinite(flattenProgress) || flattenProgress < 0.04) {
    clearLiveConsequence("dimensions");
    return;
  }
  const p = Math.max(0, Math.min(1, flattenProgress));
  let phaseKey: string;
  if (p < 0.45) phaseKey = "dimensions:unfolding";
  else if (p < 0.90) phaseKey = "dimensions:collapsing";
  else phaseKey = "dimensions:flattened";

  if (isCurrentConsequencePhase("dimensions", phaseKey)) return;

  if (phaseKey === "dimensions:unfolding") {
    publishLiveConsequence({
      act: "dimensions",
      phaseKey,
      severity: "escalating",
      headline: {
        ru: "Двумерная фольга раскрыта · падение оси Z",
        en: "Dual-Vector Foil unsealed · Z-axis falling",
        "zh-CN": "二向箔解封 · Z 轴维度开始跌落",
      },
      subline: {
        ru: "Пространство соскальзывает в более низкую размерность",
        en: "Three-dimensional space slips toward a flat vacuum state",
        "zh-CN": "三维空间向更低维度的真空态跌落",
      },
    });
  } else if (phaseKey === "dimensions:collapsing") {
    publishLiveConsequence({
      act: "dimensions",
      phaseKey,
      severity: "critical",
      headline: {
        ru: "Схлопывание 3D → 2D · глубина исчезает",
        en: "3D → 2D collapse · volume vanishing",
        "zh-CN": "3D → 2D 坍缩 · 空间厚度正在消失",
      },
      subline: {
        ru: "Скорость убегания от фронта равна скорости света c",
        en: "Escape velocity from the dimensional front equals c",
        "zh-CN": "逃离维度跌落前沿的速度等于光速 c",
      },
    });
  } else {
    publishLiveConsequence({
      act: "dimensions",
      phaseKey,
      severity: "memorial",
      audioCue: "glass-crunch",
      headline: {
        ru: "Объём утрачен · Солнечная система стала картиной",
        en: "Volume lost · the Solar System is a flat canvas",
        "zh-CN": "厚度归零 · 太阳系化作一幅平面画卷",
      },
      subline: {
        ru: "Ни одна координата по оси Z больше не существует",
        en: "No third spatial coordinate remains anywhere inside the front",
        "zh-CN": "波前之内不再存在第三空间坐标",
      },
    });
    useObservatoryStore.getState().recordCosmicMemory({ foilCollapseWitnessed: true });
  }
}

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
      headline: {
        ru: `Ω_eff = ${om} ≥ 1 · замкнутое возрождение сохранено`,
        en: `Ω_eff = ${om} ≥ 1 · closed cosmic rebirth preserved`,
        "zh-CN": `Ω_eff = ${om} ≥ 1 · 宇宙回归坍缩得以保留`,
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
      headline: {
        ru: `Ω_eff = ${om} < 1 · порог сжатия утрачен`,
        en: `Ω_eff = ${om} < 1 · closure threshold crossed`,
        "zh-CN": `Ω_eff = ${om} < 1 · 已跌破闭合临界密度`,
      },
      subline: {
        ru: "Изъятие массы обрекает Большую Вселенную на вечное остывание",
        en: "Withheld mass condemns the Great Universe to eternal heat death",
        "zh-CN": "截留质量将使大宇宙滑向永恒热寂",
      },
    });
  }
}

/** Act 02 (Three Suns): Yoshida-4 shadow-orbit Lyapunov divergence with Schmitt hysteresis. */
export function syncThreeSunsConsequence(
  twinRms: number,
  perturbationVx: number,
  triplePlaying: boolean,
  testMode: boolean,
): void {
  if (testMode || !triplePlaying || !Number.isFinite(perturbationVx) || perturbationVx <= 0 || !Number.isFinite(twinRms)) {
    clearLiveConsequence("three-suns");
    return;
  }
  const rms = Math.max(0, twinRms);
  let stage: "coherent" | "diverging" | "chaotic";
  if (lastThreeSunsStage === "chaotic") {
    stage = rms < 0.30 ? (rms < 0.04 ? "coherent" : "diverging") : "chaotic";
  } else if (lastThreeSunsStage === "diverging") {
    stage = rms >= 0.45 ? "chaotic" : rms < 0.04 ? "coherent" : "diverging";
  } else {
    stage = rms >= 0.45 ? "chaotic" : rms >= 0.08 ? "diverging" : "coherent";
  }
  lastThreeSunsStage = stage;

  const phaseKey = `three-suns:${stage}`;
  if (isCurrentConsequencePhase("three-suns", phaseKey)) return;

  if (stage === "coherent") {
    publishLiveConsequence({
      act: "three-suns",
      phaseKey,
      severity: "calm",
      headline: {
        ru: "Возмущение δv = 0,1% · тени орбит пока совпадают",
        en: "Perturbation δv = 0.1% · twin orbits still coherent",
        "zh-CN": "微扰 δv = 0.1% · 双生轨道暂且重合",
      },
      subline: {
        ru: "Симплектический интегратор Yoshida-4 отслеживает разбегание траекторий",
        en: "Yoshida-4 symplectic integration tracks shadow-orbit separation |Δr|",
        "zh-CN": "Yoshida-4 辛积分器正在追踪影轨间距 |Δr|",
      },
    });
  } else if (stage === "diverging") {
    publishLiveConsequence({
      act: "three-suns",
      phaseKey,
      severity: "escalating",
      headline: {
        ru: "Экспоненциальное расхождение · |Δr| растёт",
        en: "Exponential divergence · |Δr| separating rapidly",
        "zh-CN": "指数发散 · 影轨间距 |Δr| 迅速拉大",
      },
      subline: {
        ru: "Положительный показатель Ляпунова усиливает крошечный сдвиг",
        en: "Positive Lyapunov sensitivity amplifies the initial 0.1% shift",
        "zh-CN": "正李雅普诺夫指数正在放大最初 0.1% 的微扰",
      },
    });
  } else {
    const shouldFireCue = lastThreeSunsCueStage !== "chaotic";
    lastThreeSunsCueStage = "chaotic";
    publishLiveConsequence({
      act: "three-suns",
      phaseKey,
      severity: "critical",
      ...(shouldFireCue ? { audioCue: "chirp" as const } : {}),
      headline: {
        ru: "Горизонт предсказуемости пройден · орбитальный хаос",
        en: "Predictability horizon crossed · orbital divergence",
        "zh-CN": "越过可预测视界 · 轨道进入混沌发散",
      },
      subline: {
        ru: "Две почти тождественные системы разошлись к разным судьбам",
        en: "Two nearly identical initial states now trace completely distinct fates",
        "zh-CN": "两个近乎相同的初态已演化出截然不同的命运",
      },
    });
  }
}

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
  let band: "cold" | "temperate" | "hot";
  if (lastSurfaceBand === "hot") {
    band = tK < 300 ? (tK < 230 ? "cold" : "temperate") : "hot";
  } else if (lastSurfaceBand === "cold") {
    band = tK > 250 ? (tK > 320 ? "hot" : "temperate") : "cold";
  } else {
    band = tK > 320 ? "hot" : tK < 230 ? "cold" : "temperate";
  }
  lastSurfaceBand = band;

  const syzygy = visibleSunCount >= 3;
  const stage = syzygy ? "syzygy" : band;
  const phaseKey = `surface:${stage}`;
  if (isCurrentConsequencePhase("surface-sky", phaseKey)) return;

  if (stage === "syzygy") {
    const shouldFireCue = lastSurfaceCueStage !== "syzygy";
    lastSurfaceCueStage = "syzygy";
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
        ru: "Сопоставимо с земным равновесием 255 K (Эра Порядка — мотив романа)",
        en: "Comparable to Earth's 255 K radiative equilibrium (Stable Era motif)",
        "zh-CN": "接近地球 255 K 辐射平衡（恒纪元意象）",
      },
    });
  }
}

/** Act 05 (Dark Forest): light-travel distance since 1936 across the loaded Gaia DR3 catalog. */
export function syncDarkForestConsequence(
  radioYear: number,
  starCount: number,
  exoplanetCount: number,
  testMode: boolean,
): void {
  if (testMode || !Number.isFinite(radioYear) || radioYear <= 1936) {
    clearLiveConsequence("dark-forest");
    return;
  }
  const rLy = Math.max(0, radioYear - 1936);
  let stage: "near-sol" | "proxima" | "spell-50ly" | "radiosphere-90ly" | "spell-return";
  if (rLy < 4.25) stage = "near-sol";
  else if (rLy < 49.5) stage = "proxima";
  else if (rLy < 89.5) stage = "spell-50ly";
  else if (radioYear < 2114) stage = "radiosphere-90ly";
  else stage = "spell-return";

  const phaseKey = `dark-forest:${stage}`;
  if (isCurrentConsequencePhase("dark-forest", phaseKey)) return;

  const starsTxt = starCount > 0 ? starCount.toLocaleString("en-US") : "Gaia DR3";
  const exoTxt = exoplanetCount > 0 ? String(exoplanetCount) : "200+";

  if (stage === "near-sol") {
    publishLiveConsequence({
      act: "dark-forest",
      phaseKey,
      severity: "calm",
      headline: {
        ru: `Дистанция света с 1936 г. · ${rLy.toFixed(1)} св. лет`,
        en: `Light-travel distance since 1936 · ${rLy.toFixed(1)} ly`,
        "zh-CN": `1936 年起光行距离 · ${rLy.toFixed(1)} 光年`,
      },
      subline: {
        ru: "Фронт ещё внутри ближайших 4,25 св. лет до Проксимы Центавра",
        en: "Wavefront has not yet reached Proxima Centauri (4.2465 ly)",
        "zh-CN": "波前尚未抵达 4.2465 光年外的比邻星",
      },
    });
  } else if (stage === "proxima") {
    publishLiveConsequence({
      act: "dark-forest",
      phaseKey,
      severity: "calm",
      headline: {
        ru: `Пройден рубеж Проксимы · ${Math.round(rLy)} св. лет`,
        en: `Past Proxima light-travel shell · ${Math.round(rLy)} ly`,
        "zh-CN": `越过比邻星光行球 · ${Math.round(rLy)} 光年`,
      },
      subline: {
        ru: "Геометрическая дистанция света c·Δt (реальная заметность слабее)",
        en: "Geometric light-travel distance c·Δt (real detectability is far smaller)",
        "zh-CN": "几何光行距离 c·Δt（实际可探测半径远小于此）",
      },
    });
  } else if (stage === "spell-50ly") {
    publishLiveConsequence({
      act: "dark-forest",
      phaseKey,
      severity: "escalating",
      headline: {
        ru: `Рубеж 50 св. лет · ${exoTxt} экзопланет в каталоге`,
        en: `50 ly benchmark · ${exoTxt} cataloged exoplanets`,
        "zh-CN": `50 光年基准 · 星表收录 ${exoTxt} 颗系外行星`,
      },
      subline: {
        ru: "Координата «заклятия» 187J3X1 (~50 св. лет) — вымысел романа",
        en: "187J3X1 broadcast target (~50 ly) — Liu Cixin novel premise",
        "zh-CN": "187J3X1 咒语目标（约 50 光年）— 刘慈欣小说设定",
      },
    });
  } else if (stage === "radiosphere-90ly") {
    publishLiveConsequence({
      act: "dark-forest",
      phaseKey,
      severity: "escalating",
      headline: {
        ru: `Радиосфера ~${Math.round(rLy)} св. лет · ${starsTxt} звёзд`,
        en: `Light-travel shell ~${Math.round(rLy)} ly · ${starsTxt} stars`,
        "zh-CN": `光行球约 ${Math.round(rLy)} 光年 · ${starsTxt} 颗恒星`,
      },
      subline: {
        ru: "Реальные параллаксы Gaia DR3 ≤ 130 св. лет; дистанция света с 1936 г.",
        en: "Real Gaia DR3 parallaxes ≤ 130 ly; geometric light-travel radius since 1936",
        "zh-CN": "Gaia DR3 真实视差星表 ≤ 130 光年；1936 年以来光行半径",
      },
    });
  } else {
    const shouldFireCue = lastDarkForestCueStage !== "spell-return";
    lastDarkForestCueStage = "spell-return";
    publishLiveConsequence({
      act: "dark-forest",
      phaseKey,
      severity: "memorial",
      ...(shouldFireCue ? { audioCue: "radio" as const } : {}),
      headline: {
        ru: "Окно обратного света 187J3X1 · год ≥ 2114",
        en: "187J3X1 causal return window · year ≥ 2114",
        "zh-CN": "187J3X1 因果回传窗口 · 公元 ≥ 2114 年",
      },
      subline: {
        ru: "Сюжетная проверка «Тёмного леса»: вспышка видна на Земле (вымысел)",
        en: "Dark Forest deterrence check: remnant light reaches Earth (novel premise)",
        "zh-CN": "黑暗森林威慑验证：毁灭闪光传回地球（小说设定）",
      },
    });
  }
}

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
    const shouldFireCue = lastGeometryCueStage !== "warp-deathline";
    lastGeometryCueStage = "warp-deathline";
    publishLiveConsequence({
      act: "geometry-cosmos",
      phaseKey,
      severity: "critical",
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
    const shouldFireCue = lastGeometryCueStage !== "gw";
    lastGeometryCueStage = "gw";
    publishLiveConsequence({
      act: "geometry-cosmos",
      phaseKey,
      severity: "escalating",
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
      headline: {
        ru: "Компактификация M₄ × CY₃ · 6 скрытых измерений",
        en: "Compactification M₄ × CY₃ · 6 internal dimensions",
        "zh-CN": "紧化框架 M₄ × CY₃ · 六个内部维度",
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
    const shouldFireCue = lastRedemptionCueStage !== "ccc-crossover";
    lastRedemptionCueStage = "ccc-crossover";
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
