import type { ActId, Locale } from "../state/observatoryStore";

export interface DirectorCameraPreset {
  id: string;
  label: Record<Locale, string>;
  position: readonly [number, number, number];
  target: readonly [number, number, number];
  fov?: number;
  trackSubject?: string;
  trackOffset?: readonly [number, number, number];
}

export interface ActCanonEntry {
  actId: ActId;
  book: 1 | 2 | 3 | 4;
  eraLabel: Record<Locale, string>;
  titleCardSub: Record<Locale, string>;
  chronometer: Record<Locale, string>;
  kicker: Record<Locale, string>;
  heroPrefix: Record<Locale, string>;
  heroHighlight: Record<Locale, string>;
  heroSuffix: Record<Locale, string>;
  ctaLabel: Record<Locale, string>;
  postFormula: Record<Locale, string>;
  postSub: Record<Locale, string>;
  entryMetaTop: Record<Locale, string>;
  entryMetaBottom: Record<Locale, string>;
  auRodLabel?: Record<Locale, string>;
  silenceLeadIn?: boolean;
  animationCanonNote: string;
  cameraPresets: readonly DirectorCameraPreset[];
}

export const CANON_MANIFEST: Record<ActId, ActCanonEntry> = {
  "red-coast": {
    actId: "red-coast",
    book: 1,
    eraLabel: {
      ru: "1971 год — Книга I",
      en: "Year 1971 — Book I",
      "zh-CN": "1971年 — 第一部",
    },
    titleCardSub: {
      ru: "База «Красный берег» на Радарном пике в Большом Хингане: антенна 25 МВт, солнечный энергозеркальный усилитель Е Вэньцзе — радиоимпульс 1971 года и ответ «Не отвечай!» 1979-го",
      en: "Red Coast Base on Radar Peak, Greater Khingan: 25 MW antenna, Ye Wenjie's solar energy-mirror amplifier — the 1971 radio pulse and the 1979 “Do not answer!” reply",
      "zh-CN": "大兴安岭雷达峰红岸基地：25 兆瓦天线与叶文洁的太阳能量镜面放大猜想——1971 年发射，1979 年收到“不要回答！”",
    },
    chronometer: {
      ru: "Эпоха 2026-12-14 (JD 2461388.5)",
      en: "Epoch 2026-12-14 (JD 2461388.5)",
      "zh-CN": "历元 2026-12-14 (JD 2461388.5)",
    },
    kicker: {
      ru: "Солнечная система · 2026",
      en: "Solar System · 2026",
      "zh-CN": "太阳系 · 2026",
    },
    heroPrefix: {
      ru: "Ответ от ближайшей звезды придёт через ",
      en: "A reply from the nearest star takes ",
      "zh-CN": "来自最近恒星的回信需要 ",
    },
    heroHighlight: {
      ru: "8,49",
      en: "8.49",
      "zh-CN": "8.49",
    },
    heroSuffix: {
      ru: "\u00A0года.",
      en: "\u00A0years.",
      "zh-CN": "\u00A0年。",
    },
    ctaLabel: {
      ru: "Послать сигнал",
      en: "Transmit signal",
      "zh-CN": "发射信号",
    },
    postFormula: {
      ru: "Проксима Центавра 4,2465 ± 0,0003 св. года",
      en: "Proxima Centauri 4.2465 ± 0.0003 ly",
      "zh-CN": "比邻星 4.2465 ± 0.0003 光年",
    },
    postSub: {
      ru: "r = ct / 2 = 40,2 трлн км, туда и обратно 8,493 года; в каноне — тройная α Центавра (~4,37 св. года)",
      en: "r = ct / 2 = 40.2 trillion km, round trip 8.493 years; canon targets the Alpha Centauri triple (~4.37 ly)",
      "zh-CN": "r = ct / 2 = 40.2 万亿公里，往返 8.493 年；原著指向半人马座α三星系统（约 4.37 光年）",
    },
    entryMetaTop: {
      ru: "VSOP87 · сверено с DE440",
      en: "VSOP87 · verified vs DE440",
      "zh-CN": "VSOP87 · 核对 DE440",
    },
    entryMetaBottom: {
      ru: "эпоха 2026-12-14 (JD 2461388.5)",
      en: "epoch 2026-12-14 (JD 2461388.5)",
      "zh-CN": "历元 2026-12-14 (JD 2461388.5)",
    },
    auRodLabel: {
      ru: "1 а.е. = 499,0 св.-с.",
      en: "1 AU = 499.0 light-s",
      "zh-CN": "1 天文单位 = 499.0 光秒",
    },
    animationCanonNote: "Clean deep-space framing with zero cluttered orbit lines on 0s; soft dithering on lightPulse sphere.",
    cameraPresets: [
      { id: "overview", label: { ru: "Обзор системы", en: "System overview", "zh-CN": "太阳系全景" }, position: [0, 14, 24], target: [0, 0, 0] },
      { id: "earth-sun", label: { ru: "Земля и Солнце", en: "Earth & Sun", "zh-CN": "地日视角" }, position: [5.5, 4.2, 10.5], target: [0, 0, 0] },
      { id: "voyager", label: { ru: "Рубеж Вояджера", en: "Voyager edge", "zh-CN": "旅行者边界" }, position: [14, 18, 34], target: [0, 0, 0] },
    ],
  },
  "three-suns": {
    actId: "three-suns",
    book: 1,
    eraLabel: {
      ru: "Эра Хаоса — Книга I",
      en: "Chaotic Era — Book I",
      "zh-CN": "乱纪元 — 第一部",
    },
    titleCardSub: {
      ru: "Три сопоставимые звезды — чувствительность орбит к малому сдвигу",
      en: "Three comparable stars — Lyapunov sensitivity to perturbation",
      "zh-CN": "三颗质量相当的恒星 — 轨道对微扰的指数发散",
    },
    chronometer: {
      ru: "Симплектический интегратор Yoshida-4",
      en: "Yoshida-4 symplectic integrator",
      "zh-CN": "Yoshida-4 辛积分器",
    },
    kicker: {
      ru: "Система трёх светил",
      en: "Three-star system",
      "zh-CN": "三体星系",
    },
    heroPrefix: {
      ru: "Сдвиг на ",
      en: "A shift of ",
      "zh-CN": "仅 ",
    },
    heroHighlight: {
      ru: "0,1%",
      en: "0.1%",
      "zh-CN": "0.1%",
    },
    heroSuffix: {
      ru: " полностью меняет судьбу орбиты.",
      en: " rewrites the entire orbital fate.",
      "zh-CN": " 的扰动便彻底改写轨道命运。",
    },
    ctaLabel: {
      ru: "Сдвинуть звезду",
      en: "Perturb star",
      "zh-CN": "施加微扰",
    },
    postFormula: {
      ru: "δ(t) ~ δ₀ · exp(λt) — расхождение Ляпунова",
      en: "δ(t) ~ δ₀ · exp(λt) — Lyapunov divergence",
      "zh-CN": "δ(t) ~ δ₀ · exp(λt) — 李雅普诺夫发散",
    },
    postSub: {
      ru: "Численная задача N тел, спектральные светила G / K / M",
      en: "Numerical N-body integration, G / K / M spectral stars",
      "zh-CN": "数值 N 体力学，G / K / M 光谱恒星",
    },
    entryMetaTop: {
      ru: "Yoshida-4 · симплектика",
      en: "Yoshida-4 · symplectic",
      "zh-CN": "Yoshida-4 · 辛积分",
    },
    entryMetaBottom: {
      ru: "сохранение энергии и импульса",
      en: "energy & momentum conservation",
      "zh-CN": "能量与动量守恒",
    },
    animationCanonNote: "Neon grid floor disabled by default (moved to Console layer); luminous G/K/M stars with orbital ribbons.",
    cameraPresets: [
      { id: "orbital", label: { ru: "Орбитальный", en: "Orbital", "zh-CN": "轨道视角" }, position: [0, 12, 19], target: [0, 0, 0] },
      { id: "edge-on", label: { ru: "Плоскость эклиптики", en: "Ecliptic plane", "zh-CN": "黄道面" }, position: [18, 2.8, 8], target: [0, 0, 0] },
    ],
  },
  "surface-sky": {
    actId: "surface-sky",
    book: 1,
    eraLabel: {
      ru: "Сизигия трёх солнц — Книга I",
      en: "Triple-Sun Syzygy — Book I",
      "zh-CN": "三日凌空 — 第一部",
    },
    titleCardSub: {
      ru: "Пустыня Трисоляриса и колоннада маятников под тремя светилами",
      en: "Trisolaris desert & pendulum colonnade under three suns",
      "zh-CN": "三体荒漠与巨摆柱廊下的三颗恒星",
    },
    chronometer: {
      ru: "Равновесная температура и смена эр",
      en: "Equilibrium temperature & era shifts",
      "zh-CN": "平衡温度与纪元更替",
    },
    kicker: {
      ru: "Поверхность планеты",
      en: "Planetary surface",
      "zh-CN": "行星地表",
    },
    heroPrefix: {
      ru: "Когда ",
      en: "When ",
      "zh-CN": "当 ",
    },
    heroHighlight: {
      ru: "три солнца",
      en: "three suns",
      "zh-CN": "三颗太阳",
    },
    heroSuffix: {
      ru: " встают в ряд, наступает Эра Хаоса.",
      en: " align, a Chaotic Era begins.",
      "zh-CN": " 凌空时，乱纪元降临。",
    },
    ctaLabel: {
      ru: "Ускорить сутки",
      en: "Accelerate sky",
      "zh-CN": "加速天体运行",
    },
    postFormula: {
      ru: "Tₑq = [(1 − A) ΣLᵢ / (16πσrᵢ²)]¹/⁴",
      en: "Tₑq = [(1 − A) ΣLᵢ / (16πσrᵢ²)]¹/⁴",
      "zh-CN": "Tₑq = [(1 − A) ΣLᵢ / (16πσrᵢ²)]¹/⁴",
    },
    postSub: {
      ru: "Экономика дегидратации: сушёные тела в складах, оживление водой в Стабильную эру; сизигия трёх солнц рвёт планету приливной тягой",
      en: "Dehydration economy: dried bodies warehoused, rehydrated in Stable Eras; Triple-Sun Syzygy tears at the planet with combined tidal pull",
      "zh-CN": "脱水经济：干皮仓储、恒纪元浸水复活；三日连珠的叠加潮汐力撕扯行星",
    },
    entryMetaTop: {
      ru: "Закон Стефана — Больцмана",
      en: "Stefan-Boltzmann balance",
      "zh-CN": "斯特藩-玻尔兹曼平衡",
    },
    entryMetaBottom: {
      ru: "атмосферное рассеяние Рэлея",
      en: "Rayleigh atmospheric scattering",
      "zh-CN": "瑞利大气散射",
    },
    animationCanonNote: "High-contrast syzygy suns, deep elongated pendulum shadows, low-horizon dust haze.",
    cameraPresets: [
      { id: "colonnade", label: { ru: "Колоннада", en: "Colonnade", "zh-CN": "巨摆柱廊" }, position: [0, 3.5, 16], target: [0, 4, -8] },
      { id: "ziggurat", label: { ru: "Пирамида", en: "Pyramid", "zh-CN": "金字塔" }, position: [-10, 4.2, 13], target: [0, 5, -6] },
    ],
  },
  "droplet-qcd": {
    actId: "droplet-qcd",
    book: 2,
    eraLabel: {
      ru: "Эра кризиса — год 205, Книга II",
      en: "Crisis Era — Year 205, Book II",
      "zh-CN": "危机纪元 205 年 — 第二部",
    },
    titleCardSub: {
      ru: "Орбита Юпитера: прямоугольный парадный строй 2 000 кораблей Азиатского, Европейского и Североамериканского флотов — тишина перед касанием",
      en: "Jupiter orbit: rectangular parade matrix of 2,000 ships of the Asian, European & North American Fleets — silence before contact",
      "zh-CN": "木星轨道：亚洲、欧洲、北美三大舰队两千艘战舰的矩形检阅阵列 — 接触前的死寂",
    },
    chronometer: {
      ru: "T − 00:00:04.20 (режим тишины вакуума)",
      en: "T − 00:00:04.20 (vacuum silence mode)",
      "zh-CN": "T − 00:00:04.20（真空静默模式）",
    },
    kicker: {
      ru: "Битва Судного дня у Юпитера",
      en: "Doomsday Battle at Jupiter",
      "zh-CN": "木星末日之战",
    },
    heroPrefix: {
      ru: "Зеркальный зонд на ",
      en: "A mirror probe at ",
      "zh-CN": "以 ",
    },
    heroHighlight: {
      ru: "0,1\u00A0c",
      en: "0.1\u00A0c",
      "zh-CN": "0.1\u00A0c",
    },
    heroSuffix: {
      ru: " несёт энергию 108,2\u00A0Мт\u00A0ТНТ.",
      en: " carries 108.2 Mt TNT kinetic energy.",
      "zh-CN": " 撞击的镜面水滴携带 108.2 兆吨当量。",
    },
    ctaLabel: {
      ru: "Проверить удар",
      en: "Run impact",
      "zh-CN": "模拟撞击",
    },
    postFormula: {
      ru: "Eₖ = (γ − 1) mc² = 4,53 × 10¹⁷ Дж ≈ 108,2 Мт ТНТ",
      en: "Eₖ = (γ − 1) mc² = 4.53 × 10¹⁷ J ≈ 108.2 Mt TNT",
      "zh-CN": "Eₖ = (γ − 1) mc² = 4.53 × 10¹⁷ J ≈ 108.2 兆吨 TNT",
    },
    postSub: {
      ru: "Релятивистский эталон: 1 т на 0,1 c (γ = 1,00504; 2,16 Царь-бомбы; в бою Книги II ~30 км/с, крейсерская 0,15 c)",
      en: "Relativistic benchmark: 1 t at 0.1 c (γ = 1.00504; 2.16 Tsar Bombas; Book II battle ~30 km/s, cruise 0.15 c)",
      "zh-CN": "相对论能量基准：1 吨 0.1 c（γ = 1.00504；2.16 枚沙皇炸弹；原著末日战约 30 km/s，巡航 0.15 c）",
    },
    entryMetaTop: {
      ru: "Модель СТО · 2 000 кораблей",
      en: "Special Relativity · 2,000 ships",
      "zh-CN": "狭义相对论 · 2,000 艘战舰",
    },
    entryMetaBottom: {
      ru: "оболочка сильного взаимодействия — допущение романа",
      en: "strong-interaction hull — novel premise",
      "zh-CN": "强互作用力外壳 — 小说设定",
    },
    silenceLeadIn: true,
    animationCanonNote: "Waterdrop (Wang Ren, 2015) + My Three-Body S3: flawless mirror probe reflection of fleet & Jupiter, zero debug lines, silence lead-in.",
    cameraPresets: [
      {
        id: "waterdrop-mirror",
        label: { ru: "Отражение Капли", en: "Waterdrop mirror", "zh-CN": "水滴镜面特写" },
        position: [-1.4, 0.55, 3.6],
        target: [0.0, 0.0, 0.0],
        fov: 36,
        trackSubject: "droplet",
        trackOffset: [-0.88, 0.32, 1.78],
      },
      { id: "fleet-array", label: { ru: "Строй флота", en: "Fleet array", "zh-CN": "舰队矩阵" }, position: [6.5, 4.8, 13.5], target: [0, 0.5, -2], fov: 48 },
      { id: "jupiter-limb", label: { ru: "Лимб Юпитера", en: "Jupiter limb", "zh-CN": "木星边缘" }, position: [-9.2, 2.2, 11.4], target: [1.5, -1.0, -3], fov: 44 },
    ],
  },
  "dark-forest": {
    actId: "dark-forest",
    book: 2,
    eraLabel: {
      ru: "Эра сдерживания — Книга II",
      en: "Deterrence Era — Book II",
      "zh-CN": "威慑纪元 — 第二部",
    },
    titleCardSub: {
      ru: "18 657 реальных звёзд Gaia DR3 (11 205 ≤ 130 св. лет) и радиосфера Земли с 1936 года",
      en: "18,657 real Gaia DR3 stars (11,205 ≤ 130 ly) & Earth's radiosphere since 1936",
      "zh-CN": "18,657 颗真实 Gaia DR3 恒星（11,205 颗 ≤ 130 光年）与地球 1936 年以来的无线电球",
    },
    chronometer: {
      ru: "Радиосфера 90,0 св. лет · 207 экзопланет (≤ 50 св. лет)",
      en: "Radiosphere 90.0 ly · 207 exoplanets (≤ 50 ly)",
      "zh-CN": "无线电球 90.0 光年 · 207 颗系外行星（≤ 50 光年）",
    },
    kicker: {
      ru: "Каталог Gaia DR3",
      en: "Gaia DR3 Catalog",
      "zh-CN": "Gaia DR3 星表",
    },
    heroPrefix: {
      ru: "Земные радиосигналы уже прошли ",
      en: "Earth radio waves have swept ",
      "zh-CN": "地球无线电波已传播 ",
    },
    heroHighlight: {
      ru: "90\u00A0св.\u00A0лет",
      en: "90\u00A0ly",
      "zh-CN": "90\u00A0光年",
    },
    heroSuffix: {
      ru: " внутри 130-светового поля звёзд.",
      en: " within a 130\u00A0ly star field.",
      "zh-CN": "，位于 130\u00A0光年近邻星场之内。",
    },
    ctaLabel: {
      ru: "Расширить радиосферу",
      en: "Expand radiosphere",
      "zh-CN": "扩展无线电球",
    },
    postFormula: {
      ru: "Gaia DR3 (J2016.0) — 18 657 звёзд (11 205 ≤ 130 св. лет); 207 экзопланет (≤ 50 св. лет)",
      en: "Gaia DR3 (J2016.0) — 18,657 stars (11,205 ≤ 130 ly); 207 exoplanets (≤ 50 ly)",
      "zh-CN": "Gaia DR3（J2016.0）— 18,657 颗恒星（11,205 颗 ≤ 130 光年）；207 颗系外行星（≤ 50 光年）",
    },
    postSub: {
      ru: "Радиосфера с 1936 года — 90,0 св. лет; 187J3X1 (~50 св. лет) — вымысел романа",
      en: "Radiosphere since 1936 — 90.0 ly; 187J3X1 (~50 ly) — novel premise",
      "zh-CN": "1936 年起无线电球 — 90.0 光年；187J3X1（约 50 光年）— 小说设定",
    },
    entryMetaTop: {
      ru: "Gaia DR3 (J2016.0) + Hipparcos",
      en: "Gaia DR3 (J2016.0) + Hipparcos",
      "zh-CN": "Gaia DR3（J2016.0）+ 依巴谷星表",
    },
    entryMetaBottom: {
      ru: "18 657 звёзд · 11 205 ≤ 130 св. лет",
      en: "18,657 stars · 11,205 ≤ 130 ly",
      "zh-CN": "18,657 颗恒星 · 11,205 颗 ≤ 130 光年",
    },
    animationCanonNote: "Calm archival Gaia starfield with crisp 130 ly vs 50 ly exoplanet vs 90 ly radiosphere calibration.",
    cameraPresets: [
      { id: "local-bubble", label: { ru: "Окрестность 130 св. лет", en: "130 ly neighborhood", "zh-CN": "130 光年近邻" }, position: [0, 14, 24], target: [0, 0, 0] },
      { id: "proxima", label: { ru: "Проксима Центавра", en: "Proxima Centauri", "zh-CN": "比邻星" }, position: [4, 3, 7], target: [0, 0, 0] },
    ],
  },
  "photoid-time": {
    actId: "photoid-time",
    book: 3,
    eraLabel: {
      ru: "Эра трансляции — Книга III",
      en: "Broadcast Era — Book III",
      "zh-CN": "广播纪元 — 第三部",
    },
    titleCardSub: {
      ru: "Релятивистский удар фотоида и замедление времени у горизонта чёрной дыры",
      en: "Relativistic photoid strike & gravitational time dilation near a black hole",
      "zh-CN": "光粒相对论打击与黑洞视界引力时间膨胀",
    },
    chronometer: {
      ru: "Лоренц-фактор γ и метрика Шварцшильда",
      en: "Lorentz factor γ & Schwarzschild metric",
      "zh-CN": "洛伦兹因子 γ 与史瓦西度规",
    },
    kicker: {
      ru: "Фотоид и горизонт событий",
      en: "Photoid & event horizon",
      "zh-CN": "光粒与事件视界",
    },
    heroPrefix: {
      ru: "На ",
      en: "At ",
      "zh-CN": "在 ",
    },
    heroHighlight: {
      ru: "(1\u00A0−\u00A010⁻¹⁴)\u00A0c",
      en: "(1\u00A0−\u00A010⁻¹⁴)\u00A0c",
      "zh-CN": "(1\u00A0−\u00A010⁻¹⁴)\u00A0c",
    },
    heroSuffix: {
      ru: " фотоид массы 10¹⁸ кг взрывает звезду.",
      en: " a 10¹⁸ kg photoid unbinds a star.",
      "zh-CN": " 下，10¹⁸ 千克的光粒即可瓦解恒星。",
    },
    ctaLabel: {
      ru: "Запустить фотоид",
      en: "Fire photoid",
      "zh-CN": "发射光粒",
    },
    postFormula: {
      ru: "E = (γ − 1) mc² · dτ/dt = √(1 − rₛ / r)",
      en: "E = (γ − 1) mc² · dτ/dt = √(1 − rₛ / r)",
      "zh-CN": "E = (γ − 1) mc² · dτ/dt = √(1 − rₛ / r)",
    },
    postSub: {
      ru: "Корональный выброс и гравитационное замедление часов",
      en: "Coronal mass ejection & gravitational clock dilation",
      "zh-CN": "日冕物质抛射与引力时钟变慢",
    },
    entryMetaTop: {
      ru: "СТО и ОТО Шварцшильда",
      en: "SR & Schwarzschild GR",
      "zh-CN": "狭义与史瓦西广义相对论",
    },
    entryMetaBottom: {
      ru: "энергия связи звезды U☉",
      en: "stellar binding energy U☉",
      "zh-CN": "恒星引力结合能 U☉",
    },
    animationCanonNote: "Relativistic photoid strike flash, coronal ejection shock, gravitational lensing ring near horizon.",
    cameraPresets: [
      { id: "strike", label: { ru: "Удар по звезде", en: "Star strike", "zh-CN": "恒星打击" }, position: [0, 5, 16], target: [0, 0, 0] },
      { id: "horizon", label: { ru: "Горизонт ЧД", en: "Black hole horizon", "zh-CN": "黑洞视界" }, position: [8, 3, 12], target: [0, 0, 0] },
    ],
  },
  "geometry-cosmos": {
    actId: "geometry-cosmos",
    book: 3,
    eraLabel: {
      ru: "Эра бункеров — Книга III",
      en: "Bunker Era — Book III",
      "zh-CN": "掩体纪元 — 第三部",
    },
    titleCardSub: {
      ru: "64 космических города в тенях газовых гигантов, кривизна пространства-времени и след «линии смерти» (c′ = 0) — не Чёрный домен (c′ = 16,7 км/с)",
      en: "64 space cities in gas-giant shadows, spacetime curvature & the death-line wake (c′ = 0) — distinct from the Black Domain (c′ = 16.7 km/s)",
      "zh-CN": "气态巨行星阴影中的 64 座太空城、时空曲率与死线航迹（c′ = 0）——区别于黑域（c′ = 16.7 km/s）",
    },
    chronometer: {
      ru: "Геометрия Римана и метрика Fuchs et al. (2024)",
      en: "Riemannian geometry & Fuchs et al. (2024)",
      "zh-CN": "黎曼几何与 Fuchs 等（2024）度规",
    },
    kicker: {
      ru: "Кривизна и двигатель варпа",
      en: "Curvature & warp drive",
      "zh-CN": "曲率与光速飞船",
    },
    heroPrefix: {
      ru: "На сфере (K > 0) сумма углов треугольника ",
      en: "On positively curved space (K > 0), triangle angles exceed ",
      "zh-CN": "在正曲率空间（K > 0）中，三角形内角和超过 ",
    },
    heroHighlight: {
      ru: ">\u00A0180°",
      en: "180°",
      "zh-CN": "180°",
    },
    heroSuffix: {
      ru: " (при K < 0 — меньше 180°).",
      en: " (and fall below 180° for K < 0).",
      "zh-CN": "（负曲率 K < 0 时小于 180°）。",
    },
    ctaLabel: {
      ru: "Включить варп-пузырь",
      en: "Engage warp bubble",
      "zh-CN": "启动曲率泡",
    },
    postFormula: {
      ru: "Σα = π + K · Area; vₛ < c (Fuchs et al., 2024)",
      en: "Σα = π + K · Area; vₛ < c (Fuchs et al., 2024)",
      "zh-CN": "Σα = π + K · Area；vₛ < c（Fuchs 等，2024）",
    },
    postSub: {
      ru: "След кривизны снижает локальную скорость света (допущение романа)",
      en: "Curvature wake lowers local lightspeed (novel premise)",
      "zh-CN": "曲率航迹降低局部光速（小说设定）",
    },
    entryMetaTop: {
      ru: "Геометрия Римана · ОТО",
      en: "Riemannian Geometry · GR",
      "zh-CN": "黎曼几何 · 广义相对论",
    },
    entryMetaBottom: {
      ru: "метрика Алькубьерре — Фукса",
      en: "subluminal warp metric",
      "zh-CN": "亚光速曲率度规",
    },
    animationCanonNote: "Preserve strong 3D warp wake & hull geometry on quiet entry HUD.",
    cameraPresets: [
      { id: "warp-wake", label: { ru: "След кривизны", en: "Warp wake", "zh-CN": "曲率航迹" }, position: [6, 5, 13], target: [0, 0, 0] },
      { id: "manifold", label: { ru: "Метрика K", en: "Curvature K", "zh-CN": "曲率面 K" }, position: [0, 10, 14], target: [0, 0, 0] },
    ],
  },
  dimensions: {
    actId: "dimensions",
    book: 3,
    eraLabel: {
      ru: "Эра бункеров — год 67, Книга III",
      en: "Bunker Era — Year 67, Book III",
      "zh-CN": "掩体纪元 67 年 — 第三部",
    },
    titleCardSub: {
      ru: "Пересыхающий 4D-океан «Гробницы» и её Кольцо, двумерный фольговый удар Певца и музей на Плутоне, где хранитель — Ло Цзи",
      en: "Drying 4D ocean of the Tomb & its Ring, Singer's dual-vector foil strike & the Pluto museum curated by Luo Ji",
      "zh-CN": "干涸中的四维“墓地”海洋与魔戒、歌者的二向箔打击与罗辑守护的冥王星博物馆",
    },
    chronometer: {
      ru: "Коллапс размерности 3D → 2D (эффект хрустящего стекла)",
      en: "Dimensional collapse 3D → 2D (crunching-glass acoustics)",
      "zh-CN": "维度跌落 3D → 2D（碎玻璃声学）",
    },
    kicker: {
      ru: "4D-гробница и двумерная фольга",
      en: "4D Tomb & Dual-Vector Foil",
      "zh-CN": "四维墓地与二向箔",
    },
    heroPrefix: {
      ru: "",
      en: "A ",
      "zh-CN": "",
    },
    heroHighlight: {
      ru: "Двумерная фольга",
      en: "dual-vector foil",
      "zh-CN": "二向箔",
    },
    heroSuffix: {
      ru: " разворачивает Солнечную систему в плоскость.",
      en: " unrolls the entire Solar System into 2D.",
      "zh-CN": " 将整个太阳系展开为二维画卷。",
    },
    ctaLabel: {
      ru: "Свернуть в 2D-свиток",
      en: "Unroll into 2D scroll",
      "zh-CN": "展开二维画卷",
    },
    postFormula: {
      ru: "dim(M): 4D гиперразрез → 3D → 2D фрактальный свиток",
      en: "dim(M): 4D interior cutaway → 3D → 2D fractal scroll",
      "zh-CN": "dim(M): 四维内视剖面 → 三维 → 二维分形画卷",
    },
    postSub: {
      ru: "Срез твёрдого корпуса из 4-й оси и разворот орбит у Плутона",
      en: "4th-axis solid hull cutaway & orbital unrolling seen from Pluto",
      "zh-CN": "第四维实体剖视与冥王星视角下的太阳系展开",
    },
    entryMetaTop: {
      ru: "Двумерная фольга · R³ → R²",
      en: "2D Dual-Vector Foil · R³ → R²",
      "zh-CN": "二向箔降维 · R³ → R²",
    },
    entryMetaBottom: {
      ru: "В центре — 2D-фольга расплющивает Солнечную систему; в пульте доступен 4D-срез",
      en: "Center = 2D foil flattening the Solar System; switch to 4D cutaway in Console",
      "zh-CN": "中心为二向箔将太阳系压平为二维；控制台可切换四维剖面",
    },
    animationCanonNote: "My Three-Body S4: 4D solid hull cutaway (not textbook wireframe tesseract), procedural fbm-ink 2D scroll + glass-crunch WebAudio + Pluto museum vista.",
    cameraPresets: [
      { id: "cutaway-4d", label: { ru: "4D-гиперразрез", en: "4D cutaway", "zh-CN": "四维剖面" }, position: [4.2, 3.1, 7.6], target: [0, 0, 0] },
      { id: "foil-scroll", label: { ru: "2D-свиток", en: "2D scroll", "zh-CN": "二维画卷" }, position: [8.5, 6.4, 11.5], target: [1.2, 0, 0] },
      { id: "pluto-museum", label: { ru: "Вид с Плутона", en: "Pluto vista", "zh-CN": "冥王星视角" }, position: [-11.5, 4.4, 14.0], target: [2.0, -0.8, 0] },
    ],
  },
  "pocket-universe": {
    actId: "pocket-universe",
    book: 3,
    eraLabel: {
      ru: "Эра галактики — Книга III",
      en: "Galaxy Era — Book III",
      "zh-CN": "银河纪元 — 第三部",
    },
    titleCardSub: {
      ru: "Карманная вселенная № 647 (1 км³) и критическая плотность Большой Вселенной",
      en: "Pocket Universe No. 647 (1 km³) & critical density of the Great Universe",
      "zh-CN": "647 号小宇宙（1 立方公里）与大宇宙临界密度",
    },
    chronometer: {
      ru: "Planck + BAO: Ωₜₒₜ = 1,000 ± 0,002",
      en: "Planck + BAO: Ωₜₒₜ = 1.000 ± 0.002",
      "zh-CN": "Planck + BAO：Ωₜₒₜ = 1.000 ± 0.002",
    },
    kicker: {
      ru: "Вселенная № 647",
      en: "Pocket Universe 647",
      "zh-CN": "647 号小宇宙",
    },
    heroPrefix: {
      ru: "Вернуть массу Вселенной или оставить ",
      en: "Return mass to the cosmos or keep ",
      "zh-CN": "归还质量，还是留下 ",
    },
    heroHighlight: {
      ru: "1\u00A0км³",
      en: "1\u00A0km³",
      "zh-CN": "1\u00A0立方公里",
    },
    heroSuffix: {
      ru: " жизни?",
      en: " of pastoral life?",
      "zh-CN": " 的田园？",
    },
    ctaLabel: {
      ru: "Сдвинуть плотность Ω",
      en: "Shift density Ω",
      "zh-CN": "调节临界密度 Ω",
    },
    postFormula: {
      ru: "Ωₜₒₜ = 1,000 ± 0,002 (Ωₘ ≈ 0,31; ΩΛ ≈ 0,69)",
      en: "Ωₜₒₜ = 1.000 ± 0.002 (Ωₘ ≈ 0.31; ΩΛ ≈ 0.69)",
      "zh-CN": "Ωₜₒₜ = 1.000 ± 0.002（Ωₘ ≈ 0.31；ΩΛ ≈ 0.69）",
    },
    postSub: {
      ru: "Чэн Синь вернула массу мира 647, оставив лишь ~5 кг экосферы с рыбкой; 5 кг × миллиарды карманных вселенных грозят закрыть Ω ≥ 1",
      en: "Cheng Xin returned Universe 647's mass except the ~5 kg ecosphere fishbowl; 5 kg × billions of pocket universes threatens Ω ≥ 1 closure",
      "zh-CN": "程心归还了 647 号的质量，只留下约 5 公斤生态球鱼缸；5 公斤 × 数十亿小宇宙足以逼近 Ω ≥ 1 的闭合并危及大宇宙重生",
    },
    entryMetaTop: {
      ru: "Planck + DESI DR2 · FLRW",
      en: "Planck + DESI DR2 · FLRW",
      "zh-CN": "Planck + DESI DR2 · FLRW",
    },
    entryMetaBottom: {
      ru: "карманный мир 647 — допущение романа",
      en: "pocket world 647 — novel premise",
      "zh-CN": "647 小宇宙 — 小说设定",
    },
    animationCanonNote: "Faithful to Liu Cixin pastoral 1 km³ (house, wheat, brook, fishbowl) upgraded to golden-hour ACES chiaroscuro + stark dark monolith portal (no neon ring).",
    cameraPresets: [
      { id: "pastoral", label: { ru: "Долина 647", en: "Valley 647", "zh-CN": "647 田园" }, position: [9.5, 4.6, 12.2], target: [0, 1.4, 0] },
      { id: "doorway", label: { ru: "Дверь в вакуум", en: "Vacuum doorway", "zh-CN": "真空之门" }, position: [3.2, 2.4, 7.6], target: [1.8, 2.0, -0.5] },
    ],
  },
  "redemption-time": {
    actId: "redemption-time",
    book: 4,
    eraLabel: {
      ru: "Рубеж эонов — Книга IV (Баошу)",
      en: "Boundary of Aeons — Book IV (Baoshu)",
      "zh-CN": "纪元之界 — 续作《观想之宙》（宝树）",
    },
    titleCardSub: {
      ru: "Конформный перезапуск эонов (CCC) и скрытое 6D-многообразие Калаби — Яу",
      en: "Conformal aeon rebirth (CCC) & the hidden 6D Calabi-Yau manifold",
      "zh-CN": "共形循环纪元重启（CCC）与隐藏的六维卡拉比-丘流形",
    },
    chronometer: {
      ru: "10D = 4D пространство-время × 6D Калаби — Яу",
      en: "10D = 4D spacetime × 6D Calabi-Yau",
      "zh-CN": "10D = 4D 时空 × 6D 卡拉比-丘流形",
    },
    kicker: {
      ru: "Граница эонов",
      en: "The Aeon Boundary",
      "zh-CN": "纪元之界",
    },
    heroPrefix: {
      ru: "Угасающий космос на рубеже ",
      en: "A dying universe at the threshold of ",
      "zh-CN": "冷却的旧宇宙步入 ",
    },
    heroHighlight: {
      ru: "нового эона",
      en: "a new aeon",
      "zh-CN": "新世代重启边界",
    },
    heroSuffix: {
      ru: ".",
      en: ".",
      "zh-CN": "。",
    },
    ctaLabel: {
      ru: "Пройти рубеж эонов",
      en: "Cross aeon boundary",
      "zh-CN": "跨越纪元边界",
    },
    postFormula: {
      ru: "M₁₀ = M₄ × CY₃ (6 вещ. изм.) · Ω(t) → 0 (CCC Пенроуза)",
      en: "M₁₀ = M₄ × CY₃ (6 real dims) · Ω(t) → 0 (Penrose CCC)",
      "zh-CN": "M₁₀ = M₄ × CY₃（6 实维）· Ω(t) → 0（彭罗斯 CCC）",
    },
    postSub: {
      ru: "Гипотезы струнной компактификации и циклической космологии",
      en: "String compactification & conformal cyclic cosmology hypotheses",
      "zh-CN": "弦论紧化与共形循环宇宙学假说",
    },
    entryMetaTop: {
      ru: "Гипотеза CCC · угасание и перезапуск эона",
      en: "CCC Hypothesis · Aeon Fade & Conformal Rebirth",
      "zh-CN": "CCC假说 · 旧宇宙冷却与共形重启",
    },
    entryMetaBottom: {
      ru: "Внизу остывает прошлый эон, в центре рубеж (Ω→0), выше новый Большой взрыв; в пульте — 6D и 10D→3D",
      en: "Below: cooling past aeon; center: conformal boundary (Ω→0); above: next aeon. Switch 6D / 10D→3D in Console",
      "zh-CN": "下方旧宇宙冷却，中心为共形边界（Ω→0），上方开启新世代；控制台可切换六维与10D→3D",
    },
    animationCanonNote: "Alien Planet Blue (DX3906, generated non-Earth terrain) alongside monumental 10D Calabi-Yau & CCC aeon conformal horizon.",
    cameraPresets: [
      { id: "calabi-yau", label: { ru: "Калаби — Яу", en: "Calabi-Yau", "zh-CN": "卡拉比-丘" }, position: [0, 3.2, 8.8], target: [0, 0, 0] },
      { id: "aeon-horizon", label: { ru: "Рубеж эонов", en: "Aeon boundary", "zh-CN": "纪元之界" }, position: [6.4, 5.2, 10.2], target: [0, 0, 0] },
    ],
  },
};
