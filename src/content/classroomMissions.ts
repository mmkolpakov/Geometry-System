/**
 * 5×15-Minute Interactive Classroom Mission Packs (Physics Lyceum Grades 8–11 & MIT Seminar).
 * Every step carries a safe relative deep-link query AND a live telemetry/state check predicate
 * evaluated directly against ObservatoryState.
 */

import type { ClassroomMission } from "../domain/importers/types";
import type { Locale, ObservatoryState } from "../state/observatoryStore";

export interface LocalizedClassroomMission {
  id: string;
  act: string;
  durationMin: number;
  audience: Record<Locale, string>;
  title: Record<Locale, string>;
  summary: Record<Locale, string>;
  steps: Array<{
    id: string;
    prompt: Record<Locale, string>;
    hint: Record<Locale, string>;
    query: string;
    checkKey?: string;
    checkMin?: number;
    checkMax?: number;
    checkEquals?: string | number | boolean;
  }>;
}

export const BUILTIN_CLASSROOM_MISSIONS: readonly LocalizedClassroomMission[] = [
  {
    id: "mission-solar-light-time",
    act: "red-coast",
    durationMin: 15,
    audience: {
      ru: "8–9 класс · Физмат лицей",
      en: "Grades 8–9 · Physics Class",
      "zh-CN": "初中物理 · 光学实验",
    },
    title: {
      ru: "Масштаб Солнечной системы и скорость света",
      en: "Solar System Scale & Light-Time Lag",
      "zh-CN": "太阳系尺度与光速延迟",
    },
    summary: {
      ru: "Замерьте задержку радиосигнала до планет, охватите ракурсом «Вся система» и осмотрите Юпитер вблизи.",
      en: "Measure light-time lag across the planets, frame the Full Solar System, and inspect Jupiter up close.",
      "zh-CN": "测量无线电波抵达各行星的光时延迟，切换「全太阳系」全景并近距离观测木星。",
    },
    steps: [
      {
        id: "m1-pulse",
        prompt: {
          ru: "Запустите «Импульс света (v = c)» и проследите, сколько минут фронт идёт до Земли и Юпитера.",
          en: "Launch the Light Pulse (v = c) and observe how long the wavefront takes to reach Earth and Jupiter.",
          "zh-CN": "启动光速脉冲 (v = c)，观察波前抵达地球与木星所需时间。",
        },
        hint: {
          ru: "Кнопка «Импульс света (v = c)» в пульте Акта 01.",
          en: "Click 'Light Pulse (v = c)' in Act 01 Console.",
          "zh-CN": "点击第01幕控制台中的「光速脉冲 (v = c)」。",
        },
        query: "act=red-coast&era=real-2026&depth=L1",
        checkKey: "lightPulseActive",
        checkEquals: true,
      },
      {
        id: "m1-scale",
        prompt: {
          ru: "Переключите обзор на «Вся система», чтобы увидеть все орбиты до Нептуна и рубежа «Вояджера-1».",
          en: "Switch framing to 'Full' to see every planetary orbit out to Neptune and Voyager 1.",
          "zh-CN": "切换至「全太阳系」视角，纵览直抵海王星与旅行者1号边界的行星轨道。",
        },
        hint: {
          ru: "Откройте доп. настройки в пульте Акта 01 и нажмите «Вся система».",
          en: "Open advanced controls in Act 01 Console and click 'Full'.",
          "zh-CN": "展开第01幕控制台高级选项并点击「全太阳系」。",
        },
        query: "act=red-coast&era=real-2026&depth=L1",
        checkKey: "solarFramePreset",
        checkEquals: "full",
      },
      {
        id: "m1-jupiter",
        prompt: {
          ru: "Приблизьте Юпитер («Юпитер крупно») и рассмотрите полярные сияния и спутники Галилея.",
          en: "Focus Jupiter close-up to observe zonal jets, the Great Red Spot, and polar auroras.",
          "zh-CN": "近距观察木星，查看带状气流、大红斑与极光。",
        },
        hint: {
          ru: "Выберите Юпитер в пульте Акта 01.",
          en: "Select Jupiter in the Act 01 Console.",
          "zh-CN": "在第01幕控制台中选择「木星」。",
        },
        query: "act=red-coast&era=real-2026",
        checkKey: "selectedSolarBody",
        checkEquals: "jupiter",
      },
    ],
  },
  {
    id: "mission-three-body-chaos",
    act: "three-suns",
    durationMin: 15,
    audience: {
      ru: "9–11 класс / ВУЗ · Механика",
      en: "High School / MIT · Mechanics",
      "zh-CN": "高中/大学 · 天体力学",
    },
    title: {
      ru: "Хаос трёх тел, горизонт Ляпунова и интеграторы",
      en: "Three-Body Chaos, Lyapunov Horizon & Integrators",
      "zh-CN": "三体混沌、李雅普诺夫视野与数值积分",
    },
    summary: {
      ru: "Сравните устойчивую иерархию Альфы Центавра с хаотической тройкой и проверьте дрейф энергии RK4 против Yoshida-4.",
      en: "Contrast hierarchical Alpha Centauri against a chaotic triple, then compare RK4 secular energy drift against symplectic Yoshida-4.",
      "zh-CN": "对比稳定的半人马座阿尔法星与混沌三星，比较 RK4 与辛积分 Yoshida-4 的能量漂移。",
    },
    steps: [
      {
        id: "m2-twin",
        prompt: {
          ru: "Задайте малое возмущение скорости Δvₓ ≥ 0.005 и пронаблюдайте расхождение теневого двойника.",
          en: "Set initial perturbation Δvₓ ≥ 0.005 to watch the shadow twin diverge exponentially.",
          "zh-CN": "将速度微扰设为 Δvₓ ≥ 0.005，观察影子轨迹的指数分岔。",
        },
        hint: {
          ru: "Ползунок возмущения в Акте 02 (или L2/L3).",
          en: "Adjust the perturbation slider in Act 02.",
          "zh-CN": "拖动第02幕中的初始速度微扰滑块。",
        },
        query: "act=three-suns&preset=chaotic&dv=0&depth=L2",
        checkKey: "perturbationVx",
        checkMin: 0.005,
      },
      {
        id: "m2-rk4",
        prompt: {
          ru: "Переключите интегратор на RK4 и сравните сохранение полной энергии с симплектическим Yoshida-4.",
          en: "Switch to RK4 and inspect the energy-drift curve vs. time-reversible Yoshida-4.",
          "zh-CN": "切换至 RK4 积分器，对比其与 Yoshida-4 的能量守恒误差。",
        },
        hint: {
          ru: "Включите уровень «Наука» (L3) и переключите RK4.",
          en: "Select L3 and switch Integrator to RK4.",
          "zh-CN": "切换到 L3 并在控制栏选择 RK4。",
        },
        query: "act=three-suns&preset=chaotic&int=yoshida4&depth=L3",
        checkKey: "integrator",
        checkEquals: "rk4",
      },
      {
        id: "m2-alpha",
        prompt: {
          ru: "Переключитесь на реальную иерархию «Альфа Центавра» и объясните, почему планета не улетает.",
          en: "Switch to real 'Alpha Centauri' and verify why its hierarchical orbit stays stable.",
          "zh-CN": "切换至真实的半人马座阿尔法星，验证层级轨道为何稳定。",
        },
        hint: {
          ru: "Выберите пресет «Альфа Центавра A/B/C».",
          en: "Pick the 'Alpha Centauri A/B/C' preset.",
          "zh-CN": "选择「半人马座阿尔法 A/B/C」预设。",
        },
        query: "act=three-suns&preset=chaotic&depth=L2",
        checkKey: "triplePreset",
        checkEquals: "alpha-centauri",
      },
    ],
  },
  {
    id: "mission-relativity-blackhole",
    act: "photoid-time",
    durationMin: 15,
    audience: {
      ru: "10–11 класс / MIT · СТО и ОТО",
      en: "AP Physics / MIT · Relativity",
      "zh-CN": "大学物理 · 相对论实验",
    },
    title: {
      ru: "Энергия фотоида и гравитационное замедление времени",
      en: "Relativistic Photoid Energy & Horizon Clocks",
      "zh-CN": "光粒动能与黑洞引力钟慢",
    },
    summary: {
      ru: "Поднимите скорость фотоида до ≥ 15 девяток, а затем подведите наблюдателя ближе к горизонту чёрной дыры (rₛ/r ≥ 0.45).",
      en: "Push photoid speed past 15 nines for extreme Lorentz factors, then move an observer clock closer to the Schwarzschild horizon (rₛ/r ≥ 0.45).",
      "zh-CN": "将光粒速度推升至 15 个 9 以上以体验极端洛伦兹因子，再将时钟移近黑洞史瓦西视界（rₛ/r ≥ 0.45）。",
    },
    steps: [
      {
        id: "m3-nines",
        prompt: {
          ru: "В режиме удара фотоида увеличьте число «девяток» скорости до ≥ 15 и сравните энергию с энергией связи звезды.",
          en: "In Photoid Strike mode, raise velocity nines to ≥ 15 and compare kinetic energy against stellar binding energy.",
          "zh-CN": "在光粒模式将速度的 9 的位数提高至 ≥ 15，比较动能与恒星结合能。",
        },
        hint: {
          ru: "Ползунок числа девяток в Акте 06 (диапазон до 16).",
          en: "Drag the speed-nines slider in Act 06 (range up to 16).",
          "zh-CN": "拖动第06幕速度精度滑块（最高可达 16）。",
        },
        query: "act=photoid-time&mode=strike&nines=8&depth=L2",
        checkKey: "photoidSpeedNines",
        checkMin: 15,
      },
      {
        id: "m3-bh",
        prompt: {
          ru: "Переключитесь на «Замедление времени» и увеличьте близость к горизонту до rₛ/r ≥ 0.45 (эквивалентно r/rₛ ≤ 2.22).",
          en: "Switch to Time Dilation and raise horizon proximity to rₛ/r ≥ 0.45 (equivalent to r/rₛ ≤ 2.22).",
          "zh-CN": "切换至时间膨胀模式，将视界邻近度提高至 rₛ/r ≥ 0.45（等价于 r/rₛ ≤ 2.22）。",
        },
        hint: {
          ru: "Переключите режим и увеличьте ползунок близости к горизонту rₛ/r.",
          en: "Select Time Dilation and increase the rₛ/r horizon-proximity slider.",
          "zh-CN": "切换到黑洞时钟并增大视界邻近度滑块 rₛ/r。",
        },
        query: "act=photoid-time&mode=dilation&rs=0.35&depth=L2",
        checkKey: "dilationRsRatio",
        checkMin: 0.45,
      },
    ],
  },
  {
    id: "mission-curvature-4d",
    act: "geometry-cosmos",
    durationMin: 15,
    audience: {
      ru: "Физмат лицей / Олимпиада · Геометрия",
      en: "Honors Math / MIT · Geometry",
      "zh-CN": "数学物理 · 非欧与高维几何",
    },
    title: {
      ru: "Неевклидова кривизна и 4D-срезы пространства",
      en: "Non-Euclidean Curvature & 4D Hyperslices",
      "zh-CN": "非欧几何曲率与四维空间切片",
    },
    summary: {
      ru: "Сверните геодезическую сетку в сферу (K = +1), сравните с седлом (K = −1) и сделайте срез 4D-тессеракта по оси w.",
      en: "Roll the geodesic grid into a closed sphere (K = +1), compare a saddle (K = -1), and sweep a 4D hypercube across w.",
      "zh-CN": "将测地网格卷曲为闭合球面 (K = +1) 与马鞍面 (K = -1)，并沿第四维 w 切分超立方体。",
    },
    steps: [
      {
        id: "m4-saddle",
        prompt: {
          ru: "Переведите кривизну от плоского пространства (K = 0) к отрицательному седлу K ≤ −0.90 и проверьте дефицит суммы углов ниже 180°.",
          en: "Slide curvature from flat space (K = 0) to a hyperbolic saddle K ≤ −0.90 and verify the triangle angle deficit below 180°.",
          "zh-CN": "将曲率从平直空间（K = 0）拖至双曲马鞍面 K ≤ −0.90，验证三角形内角和低于 180° 的角亏。",
        },
        hint: {
          ru: "Ползунок кривизны K в Акте 07 (сдвиньте влево к K = −1).",
          en: "Drag the curvature K slider in Act 07 toward K = −1.",
          "zh-CN": "在第07幕将曲率 K 滑块向左拖至 K = −1。",
        },
        query: "act=geometry-cosmos&k=0&depth=L2",
        checkKey: "curvatureK",
        checkMax: -0.9,
      },
      {
        id: "m4-4d",
        prompt: {
          ru: "Перейдите в Акт 08 и переключитесь с «2D-фольги» на «4D-срез» для сравнения с 4D-сечением.",
          en: "Open Act 08 and switch from 2D Dual-Vector Foil to 4D Slicing to contrast higher-dimensional cross-sections.",
          "zh-CN": "进入第08幕，从二向箔降维切换至四维切片以对比高维截面。",
        },
        hint: {
          ru: "Кнопка «4D-срез» в Акте 08.",
          en: "Click '4D Slice' in Act 08.",
          "zh-CN": "点击第08幕的「四维切片」模式。",
        },
        query: "act=dimensions&dim=flatten2d&flatten=0.44&depth=L2",
        checkKey: "dimMode",
        checkEquals: "slice4d",
      },
    ],
  },
  {
    id: "mission-dark-forest-gaia",
    act: "dark-forest",
    durationMin: 15,
    audience: {
      ru: "Астрономия / Проектная работа",
      en: "Astronomy Lab · Gaia DR3",
      "zh-CN": "天文观测 · 盖亚 DR3 实验",
    },
    title: {
      ru: "Окрестности Солнца по Gaia DR3 и предел радиосвязи",
      en: "Gaia DR3 Neighborhood & Causal Radio Horizon",
      "zh-CN": "盖亚 DR3 太阳邻域与无线电因果视界",
    },
    summary: {
      ru: "Проследите расширение радиосферы до 2135 года и найдите реальные ближайшие звёзды с экзопланетами.",
      en: "Expand Earth's radio sphere past 2135 CE and locate nearby real stars from Gaia DR3.",
      "zh-CN": "推进地球无线电球至2135年，并在盖亚 DR3 星表中定位近邻真实恒星。",
    },
    steps: [
      {
        id: "m5-radio",
        prompt: {
          ru: "Передвиньте год радиосферы на ≥ 2130 и проверьте, какие ориентиры уже попали внутрь сферы.",
          en: "Advance the radio sphere year to >= 2130 CE to see which landmarks lie inside the causal horizon.",
          "zh-CN": "将电波球年份推进至 ≥ 2130，查看哪些恒星进入因果视界内。",
        },
        hint: {
          ru: "Ползунок года в Акте 05.",
          en: "Drag the year slider in Act 05.",
          "zh-CN": "拖动第05幕年份滑块。",
        },
        query: "act=dark-forest&year=2026&depth=L1",
        checkKey: "radioYear",
        checkMin: 2130,
      },
      {
        id: "m5-proxima",
        prompt: {
          ru: "Выберите Проксиму Центавра (или найдите любую звезду через вкладку «Звезда + Открытка»).",
          en: "Select Proxima Centauri (or search any star in the Star Finder tab).",
          "zh-CN": "选中比邻星（或在「恒星搜索」标签中检索任意恒星）。",
        },
        hint: {
          ru: "Кликните по Проксиме Центавра или используйте поиск.",
          en: "Pick Proxima Centauri in Act 05.",
          "zh-CN": "在第05幕点选比邻星。",
        },
        query: "act=dark-forest&year=2135",
        checkKey: "selectedLandmarkId",
        checkEquals: "proxima-cen",
      },
    ],
  },
];

export function localizeBuiltinMission(
  m: LocalizedClassroomMission,
  locale: Locale,
): ClassroomMission {
  return {
    id: m.id,
    title: m.title[locale],
    summary: m.summary[locale],
    audience: m.audience[locale],
    act: m.act,
    durationMin: m.durationMin,
    steps: m.steps.map((s) => ({
      id: s.id,
      prompt: s.prompt[locale],
      hint: s.hint[locale],
      query: s.query,
      checkKey: s.checkKey,
      checkMin: s.checkMin,
      checkMax: s.checkMax,
      checkEquals: s.checkEquals,
    })),
  };
}

/** Pure predicate evaluator checking whether a ClassroomMissionStep is satisfied by live ObservatoryState. */
export function evaluateMissionStep(
  step: {
    checkKey?: string | undefined;
    checkMin?: number | undefined;
    checkMax?: number | undefined;
    checkEquals?: string | number | boolean | undefined;
  },
  state: ObservatoryState,
): boolean {
  if (!step.checkKey) return false;
  const val = (state as unknown as Record<string, unknown>)[step.checkKey];
  if (step.checkEquals !== undefined) {
    return val === step.checkEquals;
  }
  if (typeof val === "number" && Number.isFinite(val)) {
    if (step.checkMin !== undefined && val < step.checkMin) return false;
    if (step.checkMax !== undefined && val > step.checkMax) return false;
    return step.checkMin !== undefined || step.checkMax !== undefined;
  }
  return false;
}
