/**
 * Lightweight first-paint act metadata shell (id, index, book, epistemic tier, shortNav, title, cosmosMotif).
 * Full L1/L2/L3 theory, equations, citations, and book motifs live in lazy-loaded `acts.ts` & `sagaActsExtra.ts`.
 */

import type { Locale } from "../state/observatoryStore";
import type { ActId } from "./actTypes";
import { ACT_MANIFEST } from "./acts.manifest";
import type { ObservatoryActMeta } from "./types";

/** Compact epistemic tier labels that fit cleanly inside narrow rails and inspector headers without mid-word truncation. */
export const COMPACT_EPISTEMIC_LABELS: Readonly<
  Record<ObservatoryActMeta["epistemic"], Record<Locale, string>>
> = {
  verified: { ru: "Физика", en: "Verified", "zh-CN": "实证" },
  "frontier-2026": { ru: "Наука 2026", en: "2026", "zh-CN": "前沿 2026" },
  "fiction-bridge": { ru: "Канон", en: "Canon", "zh-CN": "对照" },
  "book4-bridge": { ru: "Книга IV", en: "Book IV", "zh-CN": "观想之宙" },
};

export const ACT_META_BY_ID: Readonly<Record<ActId, ObservatoryActMeta>> = {
  "red-coast": {
    id: "red-coast",
    index: "01",
    book: 1,
    epistemic: "verified",
    shortNav: {
      ru: "Красный берег",
      en: "Red Coast",
      "zh-CN": "红岸尺度",
    },
    title: {
      ru: "Солнечная система и скорость света",
      en: "The Solar System & Speed of Light",
      "zh-CN": "太阳系与光速的尺度",
    },
    cosmosMotif: {
      ru: "Движение планет и далёких зондов «Вояджер-1/2» в масштабах Солнечной системы.",
      en: "Live positions of planets and deep-space probes Voyager 1/2 across the Solar System.",
      "zh-CN": "太阳系行星与旅行者1/2号深空探测器的真实位置与光速尺度。",
    },
  },
  "three-suns": {
    id: "three-suns",
    index: "02",
    book: 1,
    epistemic: "frontier-2026",
    shortNav: {
      ru: "Три солнца",
      en: "Three Suns",
      "zh-CN": "三体混沌",
    },
    title: {
      ru: "Задача трёх тел и рождение хаоса",
      en: "The Three-Body Problem & Chaos",
      "zh-CN": "三体问题与混沌的诞生",
    },
    cosmosMotif: {
      ru: "Движение трёх звёзд под взаимным притяжением: от иерархической Альфы Центавра до хаотического распада.",
      en: "3D gravitational dynamics: from hierarchical Alpha Centauri to chaotic three-body decay.",
      "zh-CN": "三维引力动力学：从稳定的半人马座α层级三星到非层级混沌衰变。",
    },
  },
  "surface-sky": {
    id: "surface-sky",
    index: "03",
    book: 1,
    epistemic: "verified",
    shortNav: {
      ru: "Небо планеты",
      en: "Planet Sky",
      "zh-CN": "行星天穹",
    },
    title: {
      ru: "Вид с поверхности: Эры Стабильности и Хаоса",
      en: "Surface Sky: Stable & Chaotic Eras",
      "zh-CN": "行星表面视角：恒纪元与乱纪元",
    },
    cosmosMotif: {
      ru: "Реальная геометрия неба с поверхности пробной планеты в живой 3D-системе + радиационный баланс Стефана–Больцмана.",
      en: "Live sky geometry from the test planet's horizon coupled to Stefan–Boltzmann radiative equilibrium.",
      "zh-CN": "基于实时三维轨道的行星地平线天穹，结合斯特藩-玻尔兹曼辐射平衡温度。",
    },
  },
  "droplet-qcd": {
    id: "droplet-qcd",
    index: "04",
    book: 2,
    epistemic: "frontier-2026",
    shortNav: {
      ru: "Капля и КХД",
      en: "Droplet & QCD",
      "zh-CN": "水滴与强核力",
    },
    title: {
      ru: "Сильное взаимодействие: Капля и ядерная паста",
      en: "Strong Force: The Droplet & Nuclear Pasta",
      "zh-CN": "强相互作用：水滴与中子星核面食",
    },
    cosmosMotif: {
      ru: "Реальная макроскопическая материя сильного взаимодействия в коре нейтронных звёзд (10¹¹–10¹⁴ г/см³).",
      en: "Real macroscopic strong-interaction matter inside neutron star crusts (10¹¹–10¹⁴ g/cm³).",
      "zh-CN": "中子星内壳中真实存在的强相互作用宏观物质（10¹¹–10¹⁴ g/cm³）。",
    },
  },
  "dark-forest": {
    id: "dark-forest",
    index: "05",
    book: 2,
    epistemic: "frontier-2026",
    shortNav: {
      ru: "Тёмный лес",
      en: "Dark Forest",
      "zh-CN": "黑暗森林",
    },
    title: {
      ru: "Окрестности Солнца: звёзды Gaia и Тёмный лес",
      en: "The Solar Neighborhood: Gaia Stars & Dark Forest",
      "zh-CN": "太阳邻域：盖亚真实星图与黑暗森林",
    },
    cosmosMotif: {
      ru: "18 657 реальных 3D-звёзд каталога Gaia DR3 (J2016.0; 11 205 ≤ 130 св. лет) + 207 подтверждённых экзопланет в радиусе 50 св. лет (NASA Exoplanet Archive).",
      en: "18,657 real 3D stars from Gaia DR3 (J2016.0; 11,205 ≤ 130 ly) + 207 confirmed exoplanets within 50 ly (NASA Exoplanet Archive).",
      "zh-CN": "来自 Gaia DR3（J2016.0）星表的 18,657 颗真实三维恒星（其中 11,205 颗 ≤ 130 光年）+ 50光年内 207 颗已确认系外行星（NASA 系外行星档案馆）。",
    },
  },
  "photoid-time": {
    id: "photoid-time",
    index: "06",
    book: 3,
    epistemic: "verified",
    shortNav: {
      ru: "Фотоид и время",
      en: "Photoid & Time",
      "zh-CN": "光粒与时间膨胀",
    },
    title: {
      ru: "Релятивистский удар (Фотоид) и замедление времени",
      en: "Relativistic Photoid Strike & Time Dilation",
      "zh-CN": "相对论光粒打击与时间膨胀",
    },
    cosmosMotif: {
      ru: "Точная кинематика СТО/ОТО: лоренц-фактор γ, разрушение звезды при Eₖ ≥ U☉ и замедление часов на миллионы лет.",
      en: "Exact SR/GR kinematics: Lorentz factor γ, stellar unbinding Eₖ ≥ U☉, and multi-million-year relativistic clock dilation.",
      "zh-CN": "精确狭义/广义相对论动力学：洛伦兹因子 γ、瓦解恒星的动能阈值 Eₖ ≥ U☉ 与跨越千万年的时间膨胀。",
    },
  },
  "geometry-cosmos": {
    id: "geometry-cosmos",
    index: "07",
    book: 3,
    epistemic: "frontier-2026",
    shortNav: {
      ru: "Кривизна и варп",
      en: "Curvature & Warp",
      "zh-CN": "曲率与曲速",
    },
    title: {
      ru: "Кривизна пространства, варп-метрика (2024), волны и космология 2026",
      en: "Curvature, Physical Warp (2024), GW & 2026 Cosmology",
      "zh-CN": "空间曲率、物理曲速（2024）、引力波与2026宇宙学",
    },
    cosmosMotif: {
      ru: "От теоремы Гаусса–Бонне в 3D до квадрупольных волн LVK/LISA и загадки тёмной энергии DESI + Euclid (2026).",
      en: "From 3D Gauss–Bonnet geometry to LVK/LISA quadrupole waves and DESI + Euclid (2026) evolving dark energy.",
      "zh-CN": "从三维高斯-博内几何到 LVK/LISA 四极引力波，再到 DESI + Euclid（2026）演化暗能量之谜。",
    },
  },
  dimensions: {
    id: "dimensions",
    index: "08",
    book: 3,
    epistemic: "fiction-bridge",
    shortNav: {
      ru: "4D и 2D-фольга",
      en: "4D & 2D Foil",
      "zh-CN": "四维与二向箔",
    },
    title: {
      ru: "Высшие измерения, 4D-срез и проекция в 2D",
      en: "Higher Dimensions, 4D Slicing & 2D Projection",
      "zh-CN": "高维切片、四维空间与二维投影",
    },
    cosmosMotif: {
      ru: "Точная геометрия ℝ⁴ → ℝ³ (тессеракт и сечение 4-сферы) + математическая проекция π: ℝ³ → ℝ² и реальные аналоги в КТП.",
      en: "Exact ℝ⁴ → ℝ³ geometry (tesseract & 4-sphere slicing) + projection π: ℝ³ → ℝ² contrasted with real QFT parallels.",
      "zh-CN": "精确的 ℝ⁴ → ℝ³ 几何（超立方体与四维球切片）+ 数学投影 π: ℝ³ → ℝ² 及真实量子场论对照。",
    },
  },
  "pocket-universe": {
    id: "pocket-universe",
    index: "09",
    book: 3,
    epistemic: "fiction-bridge",
    shortNav: {
      ru: "Мини-вселенная 647",
      en: "Pocket 647",
      "zh-CN": "647号小宇宙",
    },
    title: {
      ru: "Мини-вселенные, кротовые норы и баланс массы космоса",
      en: "Pocket Universes, Wormholes & Cosmic Mass Ledger",
      "zh-CN": "小宇宙、虫洞与宇宙质量账本",
    },
    cosmosMotif: {
      ru: "Геометрия горловины Морриса–Торна и критическая плотность Вселенной ρc: сколько вещества решает судьбу расширения.",
      en: "Morris–Thorne wormhole throat geometry & critical cosmic density ρc: how total mass decides expansion vs recollapse.",
      "zh-CN": "莫里斯-索恩虫洞喉部几何与宇宙临界密度 ρc：总质量如何决定宇宙膨胀或坍缩。",
    },
  },
  "redemption-time": {
    id: "redemption-time",
    index: "10",
    book: 4,
    epistemic: "book4-bridge",
    shortNav: {
      ru: "Возрождение времени",
      en: "Redemption of Time",
      "zh-CN": "观想之宙",
    },
    title: {
      ru: "10D Калаби–Яу, стрела времени и циклическая космология (CCC)",
      en: "10D Calabi–Yau, Arrow of Time & Cyclic Cosmology (CCC)",
      "zh-CN": "十维卡拉比-丘、时间之箭与共形循环宇宙（CCC）",
    },
    cosmosMotif: {
      ru: "Компактификация 10D → 4D (квинтика Калаби–Яу) и конформная циклическая космология Meissner & Penrose (2025).",
      en: "10D → 4D string compactification (Calabi–Yau quintic) & Meissner–Penrose (2025) Conformal Cyclic Cosmology.",
      "zh-CN": "十维至四维紧致化（卡拉比-丘五次流形）与 Meissner–Penrose（2025）共形循环宇宙学。",
    },
  },
};

export const OBSERVATORY_ACT_META: readonly ObservatoryActMeta[] = ACT_MANIFEST.map(
  ({ id }) => ACT_META_BY_ID[id],
);
