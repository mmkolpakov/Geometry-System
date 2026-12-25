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
  if (!onlyAct || onlyAct === "photoid-time") {
    lastPhotoidCueStage = "";
  }
  if (currentSnapshot === null) return;
  if (onlyAct && currentSnapshot.act !== onlyAct) return;
  currentSnapshot = null;
  emit();
}

export function resetLiveConsequenceForTests(): void {
  currentSnapshot = null;
  nextEventId = 1;
  lastPhotoidCueStage = "";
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
