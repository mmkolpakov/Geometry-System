/**
 * 10-Act Canon vs. December 2026 Observational Astrophysics Split-Compare dataset.
 * Each entry pairs Liu Cixin / Baoshu narrative assumptions against verified 2026 physics
 * with a 1-click deep-link query that opens the corresponding 3D demonstration.
 */

import type { ActId, Locale } from "../state/observatoryStore";

export type CanonVerdict = "real" | "extrapolated" | "speculative";

export interface CanonRealityEntry {
  act: ActId;
  verdict: CanonVerdict;
  title: Record<Locale, string>;
  canon: Record<Locale, string>;
  reality2026: Record<Locale, string>;
  demoQuery: string;
}

export const CANON_VERDICT_LABELS: Record<Locale, Record<CanonVerdict, string>> = {
  ru: {
    real: "Реальная физика",
    extrapolated: "Научная экстраполяция",
    speculative: "Граница фантастики",
  },
  en: {
    real: "Verified Physics",
    extrapolated: "Physical Extrapolation",
    speculative: "Hard Sci-Fi Frontier",
  },
  "zh-CN": {
    real: "实证物理",
    extrapolated: "科学外推",
    speculative: "硬科幻边界",
  },
};

export const CANON_VS_REALITY: readonly CanonRealityEntry[] = [
  {
    act: "red-coast",
    verdict: "extrapolated",
    title: {
      ru: "01 · Красный берег и солнечное усиление",
      en: "01 · Red Coast & Solar Amplification",
      "zh-CN": "01 · 红岸工程与太阳增益",
    },
    canon: {
      ru: "Радиолуч «Красного берега» отражается от конвективной зоны Солнца и усиливается в миллионы раз, улетая к Альфе Центавра.",
      en: "Red Coast beams a radio message into the Sun's convection zone, using it as a giant amplifier toward Alpha Centauri.",
      "zh-CN": "红岸基地向太阳对流层发射电波，借太阳放大效应向半人马座阿尔法星广播。",
    },
    reality2026: {
      ru: "Солнце не усиливает радиоволны отражением, зато его гравитационный фокус (~548 а.е.) реально даёт усиление до 10¹¹. Орбиты МКС, JWST, «Вояджеров» и планет рассчитаны по эфемеридам JPL Horizons и NORAD.",
      en: "The Sun does not amplify radio by reflection, though its ~548 AU solar gravitational lens can amplify signals up to 10¹¹. Planet, ISS, JWST, and Voyager tracks follow live JPL Horizons and NORAD ephemerides.",
      "zh-CN": "太阳不会通过反射放大电波，但约 548 天文单位外的太阳引力透镜可实现高达 10¹¹ 倍增益。行星与航天器轨迹均基于 JPL Horizons 与 NORAD 实测星历。",
    },
    demoQuery: "act=red-coast&era=real-2026",
  },
  {
    act: "three-suns",
    verdict: "real",
    title: {
      ru: "02 · Хаос задачи трёх тел",
      en: "02 · Three-Body Orbital Chaos",
      "zh-CN": "02 · 三体轨道混沌",
    },
    canon: {
      ru: "Три звезды сопоставимой массы движутся непредсказуемо; малейшая ошибка начальных условий ломает прогноз эпох.",
      en: "Three comparable stars move unpredictably; a tiny error in initial conditions destroys any long-term forecast.",
      "zh-CN": "三颗质量相近的恒星运动不可预测，初始条件的微小误差会彻底摧毁长期预报。",
    },
    reality2026: {
      ru: "Полностью подтверждено: симплектические интеграторы показывают экспоненциальную расходимость по Ляпунову, а статистику распада описывает теория Стоуна — Ли (2019) и Джината — Переца (2024). Реальная Альфа Центавра иерархична и устойчива; в 2025–2026 гг. JWST/MIRI выявил неподтверждённого кандидата на газовый гигант порядка Сатурна в зоне обитаемости α Cen A (не твёрдая обитаемая планета).",
      en: "Fully verified: symplectic integration reproduces Lyapunov divergence and Stone-Leigh (2019) / Ginat-Perets (2024) decay statistics. Real Alpha Centauri is hierarchical and stable; in 2025–2026 JWST/MIRI reported an unconfirmed Saturn-order gas-giant candidate in the habitable zone of α Cen A (not a rocky habitable world).",
      "zh-CN": "完全符合实证物理：辛积分重现李雅普诺夫指数发散及 Stone-Leigh (2019) / Ginat-Perets (2024) 统计分布；真实半人马座阿尔法星系呈稳定层级结构，2025–2026 年 JWST/MIRI 在 α Cen A 宜居带报告了一颗尚未确认的土星级气态巨行星候选体（非岩质宜居世界）。",
    },
    demoQuery: "act=three-suns&preset=chaotic",
  },
  {
    act: "surface-sky",
    verdict: "real",
    title: {
      ru: "03 · Эры Стабильности и Хаоса",
      en: "03 · Stable & Chaotic Climate Eras",
      "zh-CN": "03 · 恒纪元与乱纪元气候",
    },
    canon: {
      ru: "Неравномерный поток от трёх светил бросает планету из умеренного климата в пекло или ледяную ночь; жители пережидают катастрофы в дегидратации.",
      en: "Varying flux from three suns plunges the world between temperate eras, scorching heat, and deep freeze.",
      "zh-CN": "三星辐射剧烈起伏，使行星在宜居、炙烤与冰封之间反复切换。",
    },
    reality2026: {
      ru: "Радиационное равновесие по закону Стефана — Больцмана Tₑq ∝ F¹⁄⁴ даёт реальные перепады сотни кельвинов при вытянутой орбите. Звёздное небо использует встроенный каталог Gaia DR3 (J2016.0) + Hipparcos/VLTI для яркой α Cen A/B (в контексте релиза Gaia DR4 J2017.5 от 02.12.2026) с точным параллаксом Солнца (mᵥ ≈ +0.45 в Кассиопее).",
      en: "Stefan-Boltzmann radiative equilibrium Tₑq ∝ F¹⁄⁴ genuinely produces >150 K swings on eccentric orbits. The sky renders the bundled Gaia DR3 (J2016.0) catalog plus Hipparcos/VLTI astrometry for bright α Cen A/B (alongside the Dec 2, 2026 Gaia DR4 J2017.5 release context), placing Sol at mᵥ ≈ +0.45 in Cassiopeia.",
      "zh-CN": "斯特藩-玻尔兹曼辐射平衡 Tₑq ∝ F¹⁄⁴ 在高偏心率轨道上确实产生上百开尔文温差；夜空基于内置 Gaia DR3（J2016.0）星表与 Hipparcos/VLTI 亮星测量（并对照 2026 年 12 月 2 日发布的 Gaia DR4 J2017.5 背景），太阳位于仙后座（mᵥ ≈ +0.45）。",
    },
    demoQuery: "act=surface-sky&preset=chaotic",
  },
  {
    act: "droplet-qcd",
    verdict: "speculative",
    title: {
      ru: "04 · Капля сильного взаимодействия и ядерная паста",
      en: "04 · Strong-Interaction Droplet & Nuclear Pasta",
      "zh-CN": "04 · 强互作用力水滴与核面食相",
    },
    canon: {
      ru: "Зеркальный зонд длиной 3,5 м удерживается сильным ядерным взаимодействием и насквозь пробивает две тысячи кораблей флота.",
      en: "A 3.5-meter mirror probe locked by the strong nuclear force pierces two thousand warships without a scratch.",
      "zh-CN": "3.5米长的强互作用力镜面水滴毫发无损地贯穿两千艘人类战舰。",
    },
    reality2026: {
      ru: "Сильное взаимодействие действует на радиусе ~1–2 фм; без гравитации нейтронной звезды сплошная ядерная материя мгновенно распадается. Реальные фазы «ядерной пасты» (ньокки, спагетти, лазанья) и данные NICER (PSR J0437) показаны во вкладке КХД.",
      en: "The strong force saturates at ~1–2 fm; macroscopic nuclear matter needs neutron-star gravity to avoid instant β-decay and explosion. Real nuclear pasta phases and NICER PSR J0437 bounds are modeled in the QCD view.",
      "zh-CN": "强核力力程仅约1–2飞米，脱离中子星引力束缚无法稳定存在；中子星壳层内真实的核面食相与 NICER (PSR J0437) 观测约束展示于量子色动力学视图。",
    },
    demoQuery: "act=droplet-qcd&droplet=exterior",
  },
  {
    act: "dark-forest",
    verdict: "extrapolated",
    title: {
      ru: "05 · Тёмный лес и радиосфера Земли",
      en: "05 · Dark Forest & Earth's Radio Sphere",
      "zh-CN": "05 · 黑暗森林与地球电波球",
    },
    canon: {
      ru: "Цепочка подозрений и технологический взрыв делают любую обнаруженную цивилизацию целью превентивного удара.",
      en: "Chains of suspicion and technological explosions turn any broadcast location into a preemptive strike target.",
      "zh-CN": "猜疑链与技术爆炸使任何暴露坐标的文明面临先发制人的打击。",
    },
    reality2026: {
      ru: "Во встроенном каталоге Gaia DR3 (J2016.0: 18 657 звёзд, из них 11 205 в пределах 130 св. лет) и по итогам релиза Gaia DR4 (J2017.5, декабрь 2026) не выявлено ни одной подтверждённой техносигнатуры, а обычные земные радиоутечки тонут в космическом шуме уже на дистанции нескольких световых лет.",
      en: "Neither the bundled Gaia DR3 (J2016.0) catalog (18,657 stars; 11,205 within 130 ly) nor the Dec 2026 Gaia DR4 (J2017.5) release reveals any confirmed technosignatures, and uncollimated Earth radio leakage fades below cosmic noise within a few light-years.",
      "zh-CN": "内置 Gaia DR3（J2016.0）星表（共 18,657 颗恒星，其中 130 光年内 11,205 颗）以及 2026 年 12 月发布的 Gaia DR4（J2017.5）均未发现任何确认的技术特征，地球非定向无线电泄漏在数光年内即淹没于宇宙背景噪声。",
    },
    demoQuery: "act=dark-forest&year=2135",
  },
  {
    act: "photoid-time",
    verdict: "real",
    title: {
      ru: "06 · Релятивистский фотоид и замедление времени",
      en: "06 · Relativistic Photoid & Time Dilation",
      "zh-CN": "06 · 相对论光粒与引力时间膨胀",
    },
    canon: {
      ru: "Астероидной массы снаряд (~10¹⁸ кг), разогнанный почти до скорости света, разрушает звезду; рядом с чёрной дырой часы почти останавливаются.",
      en: "An asteroid-scale projectile (~10¹⁸ kg) near light speed unbinds a star; near a black hole horizon, clocks nearly freeze.",
      "zh-CN": "接近光速的小行星级质量光粒（~10¹⁸ kg）可击碎恒星；黑洞视界附近的时间流逝近乎停滞。",
    },
    reality2026: {
      ru: "Энергия (γ − 1)mc² и гравитационное замедление времени √(1 − rₛ/r) строго точны в СТО и ОТО; релятивистское доплеровское усиление Iₒ = g³ Iₑ и тень чёрной дыры подтверждены наблюдениями EHT (M87*, Sgr A*).",
      en: "Kinetic energy (γ − 1)mc² and gravitational dilation √(1 − rₛ/r) are exact in SR/GR; Liouville g³ beaming and black-hole shadows are confirmed by EHT observations of M87* and Sgr A*.",
      "zh-CN": "相对论动能 (γ − 1)mc² 与引力时间膨胀 √(1 − rₛ/r) 严格精确；刘维尔 g³ 聚束与黑洞阴影已被事件视界望远镜 (M87*、Sgr A*) 证实。",
    },
    demoQuery: "act=photoid-time&mode=dilation",
  },
  {
    act: "geometry-cosmos",
    verdict: "extrapolated",
    title: {
      ru: "07 · Кривизна, варп-пузырь и тёмная энергия",
      en: "07 · Curvature, Warp Drive & Dark Energy",
      "zh-CN": "07 · 空间曲率、曲速泡与暗能量",
    },
    canon: {
      ru: "Двигатель кривизны разгоняет «Звёздное кольцо» до скорости света и оставляет за собой след пониженного c (линию смерти).",
      en: "Curvature propulsion accelerates Halo to light speed and leaves a permanent reduced-c death-line wake.",
      "zh-CN": "曲率引擎将星环号加速至光速，并在舰尾留下局部光速永久降低的死线。",
    },
    reality2026: {
      ru: "Метрики пузыря (Алькубьерре 1994; Бобрик — Мартире 2021; Фукс и др. 2024) допускают досветовые решения без отрицательной энергии, но не меняют константу c (16,7 км/с — третья космическая скорость старта с поверхности Земли √(11,2² + 12,3²), а не скорость убегания от Солнца на 1 а.е. 42,1 км/с). Космологический пресет использует DESI DR2 + CMB + DESY5 (arXiv:2503.14738; w₀ = −0,752, wₐ = −0,86; 2,8–4,2σ), а независимая связка DES-Y6 (янв. 2026) + DESI (+ CMB) даёт 2,3–3,2σ в том же квадранте (w₀ > −1, wₐ < 0) — это указание, а не окончательное опровержение ΛCDM.",
      en: "Subluminal warp metrics (Alcubierre 1994; Bobrick-Martire 2021; Fuchs et al. 2024) remove negative-energy needs yet cannot alter c (16.7 km/s is the geocentric third cosmic velocity from Earth's surface, √(11.2² + 12.3²), distinct from the 42.1 km/s solar escape speed at 1 AU). The live cosmology preset uses DESI DR2 + CMB + DESY5 (arXiv:2503.14738; w₀ = −0.752, wₐ = −0.86; 2.8–4.2σ), while independent DES-Y6 (Jan 2026) + DESI (+ CMB) reports 2.3–3.2σ in the same (w₀ > −1, wₐ < 0) quadrant — a SN-sample dependent hint, not proof against ΛCDM.",
      "zh-CN": "亚光速曲速解（Alcubierre 1994；Bobrick-Martire 2021；Fuchs 等 2024）可避免负能量，但无法改变光速 c（16.7 km/s 是从地球表面发射的第三宇宙速度 √(11.2² + 12.3²)，区别于 1 AU 处的太阳逃逸速度 42.1 km/s）。实时宇宙学预设采用 DESI DR2 + CMB + DESY5（arXiv:2503.14738；w₀ = −0.752, wₐ = −0.86；2.8–4.2σ），而独立的 DES-Y6（2026 年 1 月）+ DESI（+ CMB）在同一象限（w₀ > −1, wₐ < 0）给出 2.3–3.2σ 线索，属于动力学暗能量提示而非对 ΛCDM 的最终否决。",
    },
    demoQuery: "act=geometry-cosmos&warp=1",
  },
  {
    act: "dimensions",
    verdict: "speculative",
    title: {
      ru: "08 · Четвёртое измерение и двумерная фольга",
      en: "08 · 4D Fragment & Dual-Vector Foil",
      "zh-CN": "08 · 四维碎块与二向箔降维",
    },
    canon: {
      ru: "В четырёхмерном фрагменте закрытая оболочка открыта изнутри, а двумерная фольга сворачивает всю Солнечную систему в плоскость.",
      en: "A 4D fragment exposes any sealed 3D interior, while a dual-vector foil collapses the Solar System into two dimensions.",
      "zh-CN": "四维空间中封闭三维结构毫无遮挡；二向箔则将整个太阳系塌缩进二维平面。",
    },
    reality2026: {
      ru: "Геометрия 4D-срезов (тессеракт, 16- и 24-ячейники, расслоение Хопфа) математически точна, но эксперименты БАК, гравволны LIGO/Virgo и орбиты планет исключают большие дополнительные измерения и распад числа макроизмерений.",
      en: "4D polytope cross-sections and Hopf fibrations are exact mathematics, while LHC, LIGO/Virgo, and planetary tests rule out large extra spatial dimensions or macroscopic dimensional collapse.",
      "zh-CN": "四维多胞体切片与霍普夫纤维丛具有严格数学基础，但对撞机、引力波与行星轨道观测均排除了大尺度额外空间维度及维度塌缩。",
    },
    demoQuery: "act=dimensions&dim=slice4d",
  },
  {
    act: "pocket-universe",
    verdict: "speculative",
    title: {
      ru: "09 · Мини-вселенная № 647 и баланс массы Ω",
      en: "09 · Pocket Universe 647 & Cosmic Mass Ω",
      "zh-CN": "09 · 647号小宇宙与宇宙临界质量 Ω",
    },
    canon: {
      ru: "Скрытая в автономных мини-вселенных масса мешает большой Вселенной сжаться, пока цивилизации не вернут вещество обратно.",
      en: "Mass hidden inside private pocket universes prevents the parent cosmos from recollapsing until returned.",
      "zh-CN": "藏匿于小宇宙中的质量会令大宇宙无法坍缩重启，直到各文明归还质量。",
    },
    reality2026: {
      ru: "В ОТО обсуждаются кротовые норы и дочерние инфляционные области, но наблюдаемая Вселенная (Ωₘ ≈ 0.31, ΩΛ ≈ 0.69) ускоренно расширяется, а управляемого способа отделить замкнутый карман пространства не существует.",
      en: "GR studies traversable wormholes and baby inflationary regions, yet our observed universe (Ωₘ ≈ 0.31, ΩΛ ≈ 0.69) is accelerating, and no known physics can engineer a habitable pocket universe.",
      "zh-CN": "广义相对论探讨过虫洞与婴儿宇宙，但实测宇宙 (Ωₘ ≈ 0.31, ΩΛ ≈ 0.69) 正在加速膨胀，且目前尚无物理机制可制造可控宜居小宇宙。",
    },
    demoQuery: "act=pocket-universe",
  },
  {
    act: "redemption-time",
    verdict: "speculative",
    title: {
      ru: "10 · Многообразия Калаби — Яу и циклы Пенроуза",
      en: "10 · Calabi-Yau Manifolds & Penrose CCC",
      "zh-CN": "10 · 卡拉比-丘流形与彭罗斯循环宇宙",
    },
    canon: {
      ru: "В «Возрождении времени» Баошу скрытые измерения и смена космологических циклов дают Вселенной новый старт.",
      en: "Baoshu's sequel weaves hidden dimensions and cyclic cosmic rebirth into a new beginning for time.",
      "zh-CN": "宝树续作将隐藏维度与宇宙循环重启融为一体，赋予时间新的开端。",
    },
    reality2026: {
      ru: "Квинтика Калаби — Яу — точная дифференциальная геометрия теории струн, но компактифицированные измерения экспериментально не обнаружены; анализ CMB (Jow & Scott) не подтвердил статистическую значимость кругов CCC Пенроуза.",
      en: "The Fermat quintic Calabi-Yau is exact string geometry without direct experimental proof; CMB analyses (Jow & Scott) find no statistically robust evidence for Penrose CCC circles.",
      "zh-CN": "费马五次卡拉比-丘流形是严格的弦论几何模型，但尚无直接实验证据；微波背景圆环分析 (Jow & Scott) 亦未证实彭罗斯共形循环宇宙学。",
    },
    demoQuery: "act=redemption-time",
  },
];
