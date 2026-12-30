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
      ru: "База «Красный берег» на Радарном пике в Большом Хингане (антенна 25 МВт): в 1971 году Е Вэньцзе отправляет сигнал через солнечный энергозеркальный усилитель, а в 1979-м получает ответ «Не отвечай!» из тройной системы Альфы Центавра (~4,37 св. года в каноне).",
      en: "Red Coast Base on Radar Peak in the Greater Khingan (25 MW antenna): in 1971 Ye Wenjie beams a message through the Sun's energy-mirror amplifier, and in 1979 receives the “Do not answer!” reply from the Alpha Centauri triple (~4.37 ly in canon).",
      "zh-CN": "大兴安岭雷达峰红岸基地（25 兆瓦天线）：1971 年叶文洁借太阳能量镜面放大猜想发出信号，1979 年收到来自半人马座α三星系统（原著约 4.37 光年）的“不要回答！”警告。",
    },
    reality2026: {
      ru: "Солнце не усиливает радиоволны отражением от конвективной зоны (гипотеза энергозеркала — вымысел), зато его гравитационный фокус (~548 а.е.) реально даёт усиление до 10¹¹. Ближайшая реальная звезда — Проксима Центавра (4,2465 св. года), а не каноническая тройная Альфа Центавра (~4,37 св. года). Орбиты МКС, JWST, «Вояджеров» и планет рассчитаны по эфемеридам JPL Horizons и NORAD.",
      en: "The Sun does not amplify radio by convection-zone reflection (the energy-mirror conjecture is fiction), though its ~548 AU gravitational lens can amplify signals up to 10¹¹. The real nearest star is Proxima Centauri (4.2465 ly), not the canon Alpha Centauri triple (~4.37 ly). Planet, ISS, JWST, and Voyager tracks follow live JPL Horizons and NORAD ephemerides.",
      "zh-CN": "太阳不会通过对流层反射放大电波（能量镜面猜想属虚构），但约 548 天文单位外的太阳引力透镜可实现高达 10¹¹ 倍增益。真实最近恒星是比邻星（4.2465 光年），而非原著的半人马座α三星系统（约 4.37 光年）。行星与航天器轨迹均基于 JPL Horizons 与 NORAD 实测星历。",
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
      ru: "Три звезды сопоставимой массы движутся непредсказуемо; малейшая ошибка начальных условий ломает прогноз эпох. В каноне родина трисоляриан — хаотическая тройная система Альфы Центавра (~4,37 св. года), а не реальная иерархическая пара AB с далёкой Проксимой (4,2465 св. года).",
      en: "Three comparable stars move unpredictably; a tiny error in initial conditions destroys any long-term forecast. In canon the Trisolaran home is the chaotic Alpha Centauri triple (~4.37 ly), not the real hierarchical AB pair with distant Proxima (4.2465 ly).",
      "zh-CN": "三颗质量相近的恒星运动不可预测，初始条件的微小误差会彻底摧毁长期预报。原著中三体人的家园是混沌的半人马座α三星系统（约 4.37 光年），而非现实中稳定的 AB 双星加遥远的比邻星（4.2465 光年）。",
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
      ru: "Неравномерный поток от трёх светил бросает планету из умеренного климата в пекло или ледяную ночь. Вся экономика держится на дегидратации: тела сушат в листы и складывают в амбары, а в Стабильную эру оживляют водой. Сизигия трёх солнц — приливная катастрофа: суммарная тяга светил рвёт кору и сбрасывает атмосферу.",
      en: "Varying flux from three suns plunges the world between temperate eras, scorching heat, and deep freeze. The whole economy runs on dehydration: bodies are dried into sheets and warehoused, then rehydrated with water when a Stable Era returns. Triple-Sun Syzygy is a tidal catastrophe: the combined pull of the aligned suns tears the crust and strips the atmosphere.",
      "zh-CN": "三星辐射剧烈起伏，使行星在宜居、炙烤与冰封之间反复切换。整个文明的经济以脱水为核心：身体晒成干皮存入仓库，恒纪元来临再浸水复活。三日连珠是潮汐灾难：三颗太阳的叠加引力撕扯地壳、剥离大气。",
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
      ru: "Зеркальный зонд длиной 3,5 м удерживается сильным ядерным взаимодействием и примерно за 30 минут пробивает реакторы двух тысяч кораблей Азиатского, Европейского и Североамериканского флотов, выстроенных прямоугольной парадной матрицей у Юпитера. Сближение шло на ~30 км/с; эталон 1 т на 0,1 c даёт 108,2 Мт ТНТ. «Естественный отбор» (Чжан Бэйхай) уходит на «Вперёд IV»; за ним «Голубое пространство» (Чу Янь) и «Бронзовый век» с прощальным «Не возвращайтесь».",
      en: "A 3.5-meter mirror probe locked by the strong nuclear force spends ~30 minutes puncturing the reactors of two thousand ships of the Asian, European & North American Fleets drawn up in a rectangular parade matrix at Jupiter. The engagement approach ran at ~30 km/s; the 1-tonne-at-0.1c benchmark carries 108.2 Mt TNT. Natural Selection (Zhang Beihai) breaks free at Ahead Four, followed by Blue Space (Chu Yan) and Bronze Age with its farewell “Do not return.”",
      "zh-CN": "3.5 米长的强互作用力镜面水滴用约 30 分钟逐一击穿亚洲、欧洲、北美三大舰队在木星轨道排成矩形检阅阵列的两千艘战舰的聚变反应堆。接敌速度约 30 km/s；1 吨物体以 0.1 c 撞击的能量基准为 108.2 兆吨 TNT。“自然选择号”（章北海）前进四突围，“蓝色空间号”（褚岩）与“青铜时代号”随之出逃，后者留下“不要回来”的告别电文。",
    },
    reality2026: {
      ru: "Сильное взаимодействие действует на радиусе ~1–2 фм; без гравитации нейтронной звезды сплошная ядерная материя мгновенно распадается. Реальные фазы «ядерной пасты» (ньокки, спагетти, лазанья) и данные NICER (PSR J0437) показаны во вкладке КХД. Кинетика честна: 1 т на 0,1 c — это (γ − 1)mc² = 4,53 × 10¹⁷ Дж ≈ 108,2 Мт ТНТ, тогда как бой в романе идёт на ~30 км/с — в миллионы раз меньше энергии на тонну.",
      en: "The strong force saturates at ~1–2 fm; macroscopic nuclear matter needs neutron-star gravity to avoid instant β-decay and explosion. Real nuclear pasta phases and NICER PSR J0437 bounds are modeled in the QCD view. The kinetics are honest: 1 t at 0.1 c carries (γ − 1)mc² = 4.53 × 10¹⁷ J ≈ 108.2 Mt TNT, while the novel's battle runs at ~30 km/s — millions of times less energy per tonne.",
      "zh-CN": "强核力力程仅约 1–2 飞米，脱离中子星引力束缚无法稳定存在；中子星壳层内真实的核面食相与 NICER (PSR J0437) 观测约束展示于量子色动力学视图。动能账目真实：1 吨以 0.1 c 撞击释放 (γ − 1)mc² = 4.53 × 10¹⁷ 焦 ≈ 108.2 兆吨 TNT，而原著战斗速度约 30 km/s——每吨能量低数百万倍。",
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
      ru: "Цепочка подозрений и технологический взрыв делают любую обнаруженную цивилизацию целью превентивного удара. Софоны блокируют земную физику и следят за всем, но по теореме о запрете сверхсветовой связи не могут передавать информацию мгновенно: запутанность сама по себе не переносит сообщение. Держатель меча управляет «Гравитацией» — 50-метровым цилиндрическим гравитационно-волновым резонатором из вырожденной материи: её антенна мощнее шести наземных площадок вместе, а мёртвая рука запускает трансляцию координат автоматически.",
      en: "Chains of suspicion and technological explosions turn any broadcast location into a preemptive strike target. Sophons freeze Earth's physics and watch everything, yet the no-communication theorem forbids them from sending information instantly: entanglement alone carries no message. The Swordholder commands Gravity — a 50 m cylindrical degenerate-matter gravitational-wave resonator whose antenna outpowers six terrestrial GW sites combined, with a dead-man switch that broadcasts the coordinates automatically.",
      "zh-CN": "猜疑链与技术爆炸使任何暴露坐标的文明面临先发制人的打击。智子封锁地球物理并监视一切，但受不可通信定理约束，量子纠缠本身无法瞬时传递信息。执剑人掌控“万有引力号”——50 米圆柱形简并态物质引力波共振天线，功率超过六座地面引力波发射站之和，其死手开关可自动广播坐标。",
    },
    reality2026: {
      ru: "Gaia DR3 (J2016.0: 18 657 звёзд, из них 11 205 в пределах 130 св. лет) и релиз Gaia DR4 (J2017.5, декабрь 2026) — астрометрические каталоги положений и параллаксов, а не обзоры радиотехносигнатур: отсутствие техносигнатур в них не является результатом поиска. Подтверждённых техносигнатур не дали целевые радиообзоры (Breakthrough Listen), а обычные земные радиоутечки тонут в космическом шуме уже на дистанции нескольких световых лет. Теорема о запрете сверхсветовой связи — строгий результат квантовой теории: запутанность не переносит сигнал.",
      en: "Gaia DR3 (J2016.0: 18,657 stars; 11,205 within 130 ly) and the Dec 2026 Gaia DR4 (J2017.5) release are astrometric catalogs of positions and parallaxes, not radio technosignature surveys — they contain no technosignature search results at all. Targeted radio searches (Breakthrough Listen) have found no confirmed technosignatures, and uncollimated Earth radio leakage fades below cosmic noise within a few light-years. The no-communication theorem is a rigorous quantum result: entanglement cannot transmit a signal.",
      "zh-CN": "Gaia DR3（J2016.0：18,657 颗恒星，其中 130 光年内 11,205 颗）与 2026 年 12 月发布的 Gaia DR4（J2017.5）是位置与视差的天体测量星表，并非射电技术特征巡天——其中不含任何技术特征搜索结果。定向射电搜寻（突破聆听）尚未确认任何技术特征；地球非定向无线电泄漏在数光年内即淹没于宇宙背景噪声。不可通信定理是严格的量子结论：纠缠本身无法传递信号。",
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
      ru: "Астероидной массы снаряд (~10¹⁸ кг), разогнанный почти до скорости света, разрушает звезду; рядом с чёрной дырой часы почти останавливаются. Та же логика питала проект «Лестница»: мозг Юнь Тяньмина с радиационным парусом разгоняли цепочкой ядерных импульсных бомб — обрыв троса оставил зонд без торможения и увёл его с курса к флоту Трисоляриса.",
      en: "An asteroid-scale projectile (~10¹⁸ kg) near light speed unbinds a star; near a black hole horizon, clocks nearly freeze. The same logic drove the Staircase Project: Yun Tianming's brain behind a radiation sail, accelerated by a sequence of nuclear pulse bombs — a snapped cable left the probe unable to decelerate and off course into the Trisolaran fleet.",
      "zh-CN": "接近光速的小行星级质量光粒（~10¹⁸ kg）可击碎恒星；黑洞视界附近的时间流逝近乎停滞。同一逻辑驱动了阶梯计划：云天明的大脑搭载辐射帆，由一连串核弹脉冲推进——缆索断裂使探测器无法减速，偏离航线落入三体舰队之手。",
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
      ru: "Эра бункеров: 64 космических города (Азия-1, Европа-2, Северная Америка-1, город «Звёздное кольцо» Уэйда) прячутся в тенях Юпитера, Сатурна, Урана и Нептуна от фотоидного удара. Двигатель кривизны разгоняет корабль «Звёздное кольцо» до скорости света и оставляет «линию смерти» — след с c′ = 0. Чёрный домен — другое: c′ = 16,7 км/с (третья космическая), при этом шварцшильдовский радиус Солнца вырастает до ~6,4 а.е., а постоянная тонкой структуры — в ~18 000 раз: система становится чёрной дырой-убежищем, безопасной и безвыходной.",
      en: "Bunker Era: 64 space cities (Asia-1, Europe-2, North America-1, Wade's Halo City) hide in the shadows of Jupiter, Saturn, Uranus & Neptune against a photoid strike. A curvature drive accelerates the starship Halo to light speed and leaves a death line — a wake with c′ = 0. The Black Domain is different: c′ = 16.7 km/s (third cosmic velocity) inflates the Sun's Schwarzschild radius to ~6.4 AU and the fine-structure constant ~18,000-fold — the system becomes a black-hole refuge, safe and inescapable.",
      "zh-CN": "掩体纪元：64 座太空城（亚洲一号、欧洲二号、北美一号、韦德的星环城）藏身木星、土星、天王星与海王星的阴影以躲避光粒打击。曲率引擎将星环号加速至光速，留下 c′ = 0 的“死线”航迹。黑域则不同：c′ = 16.7 km/s（第三宇宙速度）使太阳的史瓦西半径膨胀到约 6.4 天文单位、精细结构常数放大约 18,000 倍——整个星系变成既安全又无法逃离的黑洞庇护所。",
    },
    reality2026: {
      ru: "Метрики пузыря (Алькубьерре 1994; Бобрик — Мартире 2021; Фукс и др. 2024) допускают досветовые решения без отрицательной энергии, но не меняют константу c (16,7 км/с — третья космическая скорость старта с поверхности Земли √(11,2² + 12,3²), а не скорость убегания от Солнца на 1 а.е. 42,1 км/с). Проверка канонической арифметики Чёрного домена: rₛ = 2GM☉/c′² при c′ = 16,7 км/с даёт ≈ 9,5 × 10⁸ км ≈ 6,4 а.е. (орбита между Юпитером и Сатурном), а α ∝ 1/c′ растёт в c/c′ ≈ 18 000 раз. Космологический пресет использует DESI DR2 + CMB + DESY5 (arXiv:2503.14738; w₀ = −0,752, wₐ = −0,86; 2,8–4,2σ), а независимая связка DES-Y6 (янв. 2026) + DESI (+ CMB) даёт 2,3–3,2σ в том же квадранте (w₀ > −1, wₐ < 0) — это указание, а не окончательное опровержение ΛCDM.",
      en: "Subluminal warp metrics (Alcubierre 1994; Bobrick-Martire 2021; Fuchs et al. 2024) remove negative-energy needs yet cannot alter c (16.7 km/s is the geocentric third cosmic velocity from Earth's surface, √(11.2² + 12.3²), distinct from the 42.1 km/s solar escape speed at 1 AU). Checking the canon's Black Domain arithmetic: rₛ = 2GM☉/c′² at c′ = 16.7 km/s gives ≈ 9.5 × 10⁸ km ≈ 6.4 AU (between Jupiter and Saturn), and α ∝ 1/c′ grows c/c′ ≈ 18,000-fold. The live cosmology preset uses DESI DR2 + CMB + DESY5 (arXiv:2503.14738; w₀ = −0.752, wₐ = −0.86; 2.8–4.2σ), while independent DES-Y6 (Jan 2026) + DESI (+ CMB) reports 2.3–3.2σ in the same (w₀ > −1, wₐ < 0) quadrant — a SN-sample dependent hint, not proof against ΛCDM.",
      "zh-CN": "亚光速曲速解（Alcubierre 1994；Bobrick-Martire 2021；Fuchs 等 2024）可避免负能量，但无法改变光速 c（16.7 km/s 是从地球表面发射的第三宇宙速度 √(11.2² + 12.3²)，区别于 1 AU 处的太阳逃逸速度 42.1 km/s）。核算原著黑域算术：rₛ = 2GM☉/c′² 在 c′ = 16.7 km/s 时约为 9.5 × 10⁸ 公里 ≈ 6.4 天文单位（介于木星与土星轨道之间），α ∝ 1/c′ 放大 c/c′ ≈ 18,000 倍。实时宇宙学预设采用 DESI DR2 + CMB + DESY5（arXiv:2503.14738；w₀ = −0.752, wₐ = −0.86；2.8–4.2σ），而独立的 DES-Y6（2026 年 1 月）+ DESI（+ CMB）在同一象限（w₀ > −1, wₐ < 0）给出 2.3–3.2σ 线索，属于动力学暗能量提示而非对 ΛCDM 的最终否决。",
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
      ru: "4D-«лужа» у Гробницы с её Кольцом — обломок четырёхмерного океана, который пересыхает: замкнутая оболочка открыта изнутри лишь пока фрагмент жив, и «Голубое пространство» успевает ударить по Капле из четвёртой оси. Хронология фольги: Певец бросает двумерную фольгу после того, как видит, что бункеры в тени Юпитера переживут фотоид — не первым оружием, а ответом на защиту. Ло Цзи остаётся хранителем музея человечества на Плутоне и отказывается покидать его.",
      en: "The 4D “puddle” by the Tomb and its Ring is a remnant of a drying four-dimensional ocean: a sealed shell lies open from inside only while the fragment lives, and Blue Space strikes the Droplet through the fourth axis in time. Foil chronology: Singer tosses the dual-vector foil only after seeing that Jupiter-shadow bunkers would survive a photoid — a response to the defense, not his first weapon. Luo Ji stays on as custodian of humanity's Pluto museum and refuses to leave it.",
      "zh-CN": "“墓地”与魔戒旁的四维“水洼”是正在干涸的四维海洋残片：只有碎片尚存时封闭外壳才从内部洞开，“蓝色空间号”趁隙沿第四维轴击毁水滴。二向箔时间线：歌者是在发现木星阴影掩体可抵御光粒之后才随手掷出二向箔——是对防御的回应，而非首选武器。罗辑留守冥王星人类文明博物馆，拒绝离开。",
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
      ru: "Скрытая в автономных мини-вселенных масса мешает большой Вселенной сжаться и переродиться, пока цивилизации не вернут вещество обратно. Чэн Синь возвращает массу мира № 647 — кроме ~5-килограммовой экосферы с водой и золотой рыбкой, оставленной как память. Но моральный узел точен: 5 кг × миллиарды карманных вселенных могут увести полную Ω ниже единицы и лишить Большой космос замкнутого перерождения — каждая оставленная безделушка голосует против Ω ≥ 1.",
      en: "Mass hidden inside private pocket universes prevents the parent cosmos from recollapsing and being reborn until civilizations return it. Cheng Xin returns Universe 647's mass — except the ~5 kg ecosphere with water and a goldfish, kept as a memory. The moral hinge is exact: 5 kg × billions of pocket universes could push the total Ω below unity and rob the Great Universe of closed rebirth — every kept trinket votes against Ω ≥ 1.",
      "zh-CN": "藏匿于小宇宙中的质量会令大宇宙无法坍缩重生，直到各文明归还质量。程心归还了 647 号小宇宙的质量——只留下约 5 公斤、盛着清水与金鱼的生态球作为纪念。道德天平极其精确：5 公斤 × 数十亿个小宇宙，足以把总密度 Ω 压到 1 以下，使大宇宙失去闭合重生的机会——每一件留下的纪念品都在反对 Ω ≥ 1。",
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
      ru: "«Возрождение времени» Баошу — авторизованное продолжение (Книга IV), отдельное от эпилога трилогии Лю Цысиня (Голубая планета у DX3906 и вселенная № 647). В нём скрытые измерения и смена космологических циклов дают Вселенной новый старт.",
      en: "Baoshu's The Redemption of Time is an authorized sequel (Book IV), distinct from the epilogue of Liu Cixin's trilogy (Planet Blue at DX3906 and Universe 647). It weaves hidden dimensions and cyclic cosmic rebirth into a new beginning for time.",
      "zh-CN": "宝树的《观想之宙》是授权续作（第四部），独立于刘慈欣三部曲的尾声（DX3906 的蓝星与 647 号小宇宙）。续作将隐藏维度与宇宙循环重启融为一体，赋予时间新的开端。",
    },
    reality2026: {
      ru: "Квинтика Калаби — Яу — точная дифференциальная геометрия теории струн, но компактифицированные измерения экспериментально не обнаружены; анализ CMB (Jow & Scott) не подтвердил статистическую значимость кругов CCC Пенроуза.",
      en: "The Fermat quintic Calabi-Yau is exact string geometry without direct experimental proof; CMB analyses (Jow & Scott) find no statistically robust evidence for Penrose CCC circles.",
      "zh-CN": "费马五次卡拉比-丘流形是严格的弦论几何模型，但尚无直接实验证据；微波背景圆环分析 (Jow & Scott) 亦未证实彭罗斯共形循环宇宙学。",
    },
    demoQuery: "act=redemption-time",
  },
];
