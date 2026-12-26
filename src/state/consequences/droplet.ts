import {
  clearLiveConsequence,
  getConsequenceState,
  isCurrentConsequencePhase,
  publishLiveConsequence,
  setConsequenceState,
} from "../liveConsequence";
import { useObservatoryStore } from "../observatoryStore";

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
    const shouldFireCue = getConsequenceState("droplet-qcd", "cueBreach") !== "1";
    setConsequenceState("droplet-qcd", "cueBreach", "1");
    publishLiveConsequence({
      act: "droplet-qcd",
      phaseKey,
      severity: "critical",
      ...(shouldFireCue ? { audioCue: "chirp" as const } : {}),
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
    const shouldFireCue = getConsequenceState("droplet-qcd", "cueSilence") !== "1";
    setConsequenceState("droplet-qcd", "cueSilence", "1");
    publishLiveConsequence({
      act: "droplet-qcd",
      phaseKey,
      severity: "memorial",
      ...(shouldFireCue ? { audioCue: "vacuum-silence" as const } : {}),
      headline: {
        ru: "Радиотишина у Юпитера · флот замолк",
        en: "Radio silence over Jupiter · the fleet is gone",
        "zh-CN": "木星上空陷入静默 · 舰队全军覆没",
      },
      subline: {
        ru: "«Естественный отбор» и «Голубое пространство» уходят в глубокий космос",
        en: "Natural Selection and Blue Space escape into deep space",
        "zh-CN": "「自然选择」号与「蓝色空间」号逃向深空",
      },
    });
    useObservatoryStore.getState().recordCosmicMemory({ dropletFleetSilenced: true });
  }
}
