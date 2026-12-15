import type {
  ActId,
  DepthLevel,
  Locale,
  SpoilerTier,
} from "../state/observatoryStore";

export const UI_STRINGS: Record<
  Locale,
  {
    brand: string;
    subtitle: string;
    depthGroupLabel: string;
    spoilerGroupLabel: string;
    controlsSectionTitle: string;
    helpButton: string;
    helpDialogTitle: string;
    audioShortOn: string;
    audioShortOff: string;
    audioCurrentTrackLabel: string;
    depthLabels: Record<DepthLevel, { short: string; hint: string }>;
    spoilerLabels: Record<SpoilerTier, string>;
    bookNames: Record<1 | 2 | 3 | 4, string>;
    epistemic: Record<
      "verified" | "frontier-2026" | "fiction-bridge" | "book4-bridge",
      string
    >;
    sagaMap: string;
    sagaMapTitle: string;
    close: string;
    flyTo: string;
    solarTargetLabel: string;
    click3dHint: string;
    share: string;
    copied: string;
    resetView: string;
    presentation: string;
    exitPresentation: string;
    audioOn: string;
    audioOff: string;
    hidePanel: string;
    showPanel: string;
    prevAct: string;
    nextAct: string;
    dragHint: string;
    surfaceDragHint: string;
    dropletSpecCard: string;
    dropletInspectPastaCta: string;
    photoidPresetSafe: string;
    photoidPresetUnbind: string;
    curvatureModeLabel: string;
    gwShortLabel: string;
    warpShortLabel: string;
    flattenSnapZero: string;
    flattenSnapFull: string;
    pocketChartTitle: string;
    scaleOverview: string;
    scalePhysical: string;
    lightPulse: string;
    solarEraLabel: string;
    solarEras: Record<
      "real-2026" | "crisis-deterrence" | "bunker-era",
      { short: string; badge: string }
    >;
    orbitalStripLabels: {
      iss: string;
      tiangong: string;
      arktika: string;
      glonass: string;
      starlink: string;
    };
    play: string;
    pause: string;
    reset: string;
    kickStar: string;
    exportCsv: string;
    runEnsemble: string;
    runningEnsemble: string;
    integratorLabel: string;
    yoshidaSympLabel: string;
    perturbationLabel: string;
    perturbationOff: string;
    tripleSpeedLabel: string;
    potentialGrid: string;
    velocityVectors: string;
    dropletExterior: string;
    dropletPasta: string;
    pastaDensityLabel: string;
    pastaPhases: Record<
      "gnocchi" | "spaghetti" | "lasagna" | "anti-lasagna" | "uniform-core",
      string
    >;
    radioYearLabel: string;
    radioReached: string;
    landmarksCrossed: string;
    darkForestScaleFmt: (starsFormatted: string) => string;
    hrDiagramTitle: string;
    hrSampleLabel: string;
    photoidMassLabel: string;
    photoidSpeedLabel: string;
    dilationRsLabel: string;
    photoidUnbound: string;
    photoidIntact: string;
    timeDilationTitle: string;
    eraFrozen: string;
    eraStable: string;
    eraScorching: string;
    sunWord: string;
    altShort: string;
    minClearanceLabel: string;
    fluxLabel: string;
    tempLabel: string;
    gwToggle: string;
    warpToggle: string;
    warpReadout: string;
    warpBetaLabel: string;
    warpSubluminalOk: string;
    warpFtlWarning: string;
    slice4dLabel: string;
    flatten2dLabel: string;
    wCoordLabel: string;
    flattenLabel: string;
    curvatureLabel: string;
    triangleSizeLabel: string;
    angleSumLabel: string;
    pocketWithdrawnLabel: string;
    wormholeThroatLabel: string;
    pocketRecollapseOk: string;
    pocketHeatDeath: string;
    cccProgressLabel: string;
    calabiYauAlphaLabel: string;
    cccEras: Record<
      "high-dim" | "matter-3d" | "dark-energy-far-future" | "conformal-crossover",
      string
    >;
    cccEntropyTitle: string;
    cccBigBangLabel: string;
    cccCrossoverLabel: string;
    energyDriftLabel: string;
    angMomDriftLabel: string;
    twinRmsLabel: string;
    lyapunovLabel: string;
    poincareTitle: string;
    stoneLeighTitle: string;
    escapedLabel: string;
    medianTescLabel: string;
    cosmologyTitle: string;
    cosmoTodayLabel: string;
    cosmoGyrUnit: string;
    gwBenchTitle: string;
    gwLabels: Record<string, string>;
    noCommTitle: string;
    noCommAlice: string;
    noCommBob: string;
    darkForestGameTitle: string;
    rttLabel: string;
    techDoublingsLabel: string;
    citationsTitle: string;
    webglFallbackTitle: string;
    webglFallbackBody: string;
    controlHints: {
      perturbation: string;
      integrator: string;
      curvatureK: string;
      dilationRs: string;
      sliceW: string;
      flatten: string;
      wormhole: string;
      calabiYau: string;
    };
    act10Legend: readonly [string, string, string];
    audioActHint: Record<ActId, string>;
    helpGuide: {
      depthHeading: string;
      depthItems: readonly string[];
      storyHeading: string;
      storyBody: string;
      audioHeading: string;
      shortcutsHeading: string;
      shortcutsBody: string;
    };
    units: {
      au: string;
      ly: string;
      lh: string;
      h: string;
      kms: string;
      rad: string;
      yr: string;
      myr: string;
      kg: string;
      stars: string;
    };
    solarBodyNames: Record<string, string>;
    presets: Record<
      "chaotic" | "alpha-centauri" | "figure-eight" | "lagrange" | "butterfly",
      string
    >;
    cosmoPresets: Record<"lcdm" | "desi-2026" | "closed-recollapse", string>;
    fateLabels: Record<"accelerating" | "coasting" | "recollapsing", string>;
  }
> = {
  ru: {
    brand: "КОНТУР",
    subtitle: "Обсерватория Вселенной трёх тел",
    depthGroupLabel: "Уровень:",
    spoilerGroupLabel: "Сюжет:",
    controlsSectionTitle: "Управление сценой",
    helpButton: "Справка",
    helpDialogTitle: "Как устроена обсерватория",
    audioShortOn: "Музыка вкл",
    audioShortOff: "Музыка",
    audioCurrentTrackLabel: "Звучание этой сцены:",
    depthLabels: {
      L1: { short: "Основы", hint: "Без формул · наглядные опыты" },
      L2: { short: "Модели", hint: "Законы физики и живые графики" },
      L3: { short: "Наука", hint: "Численные методы и статьи 2024–2026" },
    },
    spoilerLabels: {
      cosmos: "Только космос",
      book1: "Книга I",
      trilogy: "Трилогия (I–III)",
      redemption: "Вся сага (I–IV)",
    },
    bookNames: {
      1: "Книга I · Задача трёх тел",
      2: "Книга II · Тёмный лес",
      3: "Книга III · Вечная жизнь",
      4: "Книга IV · Возрождение времени (Баошу)",
    },
    epistemic: {
      verified: "Подтверждённая физика",
      "frontier-2026": "Фронтир науки · 2026",
      "fiction-bridge": "Мост с романом",
      "book4-bridge": "Книга IV (Баошу) · Мост с наукой",
    },
    sagaMap: "Карта саги (M)",
    sagaMapTitle: "Вселенная трёх тел · 10 актов (Книги I–IV)",
    close: "Закрыть",
    flyTo: "Подлететь",
    solarTargetLabel: "Цель камеры",
    click3dHint: "Клик по планете или звезде в 3D — перелёт камеры",
    share: "Поделиться",
    copied: "Скопировано",
    resetView: "Центр камеры",
    presentation: "Чистый экран (H)",
    exitPresentation: "Показать панель (H)",
    audioOn: "Космическая органная тема включена (нажмите, чтобы выключить)",
    audioOff: "Включить космическую музыку (органный эмбиент + звуковые эффекты физики)",
    hidePanel: "Свернуть",
    showPanel: "Открыть панель",
    prevAct: "Назад",
    nextAct: "Далее",
    dragHint: "Вращайте мышью · клик по телу — перелёт",
    surfaceDragHint: "Тяните мышью вверх — осмотр неба и трёх солнц",
    dropletSpecCard:
      "Канон Книги II: длина ~3,5 м · T ≈ 0 K · идеально гладкая оболочка сильного взаимодействия.",
    dropletInspectPastaCta: "Заглянуть внутрь вещества (ядерная паста КХД) →",
    photoidPresetSafe: "Спокойный пролёт",
    photoidPresetUnbind: "Разрушить звезду (E_k > U_☉)",
    curvatureModeLabel: "Кривизна K",
    gwShortLabel: "Гравволны h₊",
    warpShortLabel: "Варп (2024)",
    flattenSnapZero: "3D (0%)",
    flattenSnapFull: "Схлопнуть в 2D (100%)",
    pocketChartTitle: "Судьба Вселенной при изъятии массы",
    scaleOverview: "Обзорный масштаб (log)",
    scalePhysical: "Физический масштаб 1:1",
    lightPulse: "Импульс света c",
    solarEraLabel: "Эпоха системы:",
    solarEras: {
      "real-2026": {
        short: "2026 · Реальность",
        badge: "NORAD / CelesTrak + JPL Horizons · 15.12.2026",
      },
      "crisis-deterrence": {
        short: "Эра Кризиса",
        badge: "Книги I–II · Космолифты, «Лестница» и флот у Юпитера",
      },
      "bunker-era": {
        short: "Эра Бункеров",
        badge: "Книга III · Города в тени гигантов и Хранилище на Плутоне",
      },
    },
    orbitalStripLabels: {
      iss: "МКС",
      tiangong: "Тяньгун",
      arktika: "Арктика-М",
      glonass: "ГЛОНАСС",
      starlink: "Starlink",
    },
    play: "Пуск",
    pause: "Пауза",
    reset: "Сброс",
    kickStar: "Импульс звезде",
    exportCsv: "Экспорт CSV",
    runEnsemble: "Запустить ансамбль (160 прогонов)",
    runningEnsemble: "Считаем распад…",
    integratorLabel: "Интегратор (12 выч. сил)",
    yoshidaSympLabel: "Yoshida-4 (симпл.)",
    perturbationLabel: "Возмущение двойника Δvₓ",
    perturbationOff: "выкл",
    tripleSpeedLabel: "Скорость времени",
    potentialGrid: "Потенциал Φ(x,z)",
    velocityVectors: "Векторы скорости v",
    dropletExterior: "Зонд «Капля»",
    dropletPasta: "Ядерная паста КХД",
    pastaDensityLabel: "Плотность коры (log₁₀ г/см³)",
    pastaPhases: {
      gnocchi: "Ньокки (ядерные капли)",
      spaghetti: "Спагетти (ядерные нити)",
      lasagna: "Лазанья (ядерные листы)",
      "anti-lasagna": "Антилазанья (перфорированные слои)",
      "uniform-core": "Однородное ядерное ядро (ρ₀)",
    },
    radioYearLabel: "Год радиосферы (с 1936)",
    radioReached: "Радиус сигнала",
    landmarksCrossed: "ориентиров охвачено",
    darkForestScaleFmt: (n) => `1 ед. = 1 св. год · ${n} звёзд`,
    hrDiagramTitle: "Связанная H–R диаграмма Gaia (T_eff vs светимость)",
    hrSampleLabel: "выборка",
    photoidMassLabel: "Масса снаряда (10^x кг)",
    photoidSpeedLabel: "Скорость (девятки: 1 − 10⁻ⁿ c)",
    dilationRsLabel: "Близость к горизонту (r_s / r)",
    photoidUnbound: "E_k ≥ U_☉ · звезда разрушается",
    photoidIntact: "E_k < U_☉ · звезда выдерживает удар",
    timeDilationTitle: "Замедление времени (12 дней на борту)",
    eraFrozen: "Эра Хаоса · Обледенение",
    eraStable: "Эра Стабильности",
    eraScorching: "Эра Хаоса · Зной",
    sunWord: "Солнце",
    altShort: "выс.",
    minClearanceLabel: "Мин. зазор звёзд",
    fluxLabel: "Поток F",
    tempLabel: "Равновесная T_eq",
    gwToggle: "Квадрупольная волна h₊",
    warpToggle: "Пузырь варпа (2024)",
    warpReadout: "Варп",
    warpBetaLabel: "Скорость пузыря v_s / c",
    warpSubluminalOk: "v < c · Положительная энергия (Bobrick–Fuchs 2024)",
    warpFtlWarning: "v ≥ c · Нарушает NEC (нужна экзотическая отрицательная энергия)",
    slice4dLabel: "4D-срез и сейф",
    flatten2dLabel: "Проекция 3D → 2D",
    wCoordLabel: "4-я координата w",
    flattenLabel: "Фронт проекции π",
    curvatureLabel: "Кривизна пространства K",
    triangleSizeLabel: "Размер треугольника",
    angleSumLabel: "Сумма углов",
    pocketWithdrawnLabel: "Масса в мини-вселенных (%)",
    wormholeThroatLabel: "Радиус горловины b₀",
    pocketRecollapseOk: "Ω_m достаточно · Большое сжатие сохранено",
    pocketHeatDeath: "Ω_m ниже порога · вечное расширение",
    cccProgressLabel: "Эволюция эона (10D → 3D → Переход)",
    calabiYauAlphaLabel: "Угол проекции Калаби–Яу α",
    cccEras: {
      "high-dim": "Ранняя компактификация / 10D → 4D",
      "matter-3d": "Трёхмерная эпоха вещества и звёзд",
      "dark-energy-far-future": "Холодное бесмассовое будущее",
      "conformal-crossover": "Конформный переход → Эон N+1",
    },
    cccEntropyTitle: "Конформная циклическая энтропия (Meissner–Penrose 2025)",
    cccBigBangLabel: "Б. Взрыв (10^88)",
    cccCrossoverLabel: "Переход → N+1",
    energyDriftLabel: "Дрейф ΔE / |E₀|",
    angMomDriftLabel: "Дрейф ΔL / L",
    twinRmsLabel: "Расхождение двойника (RMS)",
    lyapunovLabel: "Оценка Ляпунова λ",
    poincareTitle: "Сечение Пуанкаре (z = 0, v_z > 0)",
    stoneLeighTitle: "Статистика распада Стоуна–Ли (160 прогонов vs 2e)",
    escapedLabel: "выбросов:",
    medianTescLabel: "медиана t:",
    cosmologyTitle: "Расширение Вселенной · DESI + Euclid (2026)",
    cosmoTodayLabel: "сейчас (a=1)",
    cosmoGyrUnit: "млрд л.",
    gwBenchTitle: "Квадрупольная амплитуда h · LVK / LISA vs корабль",
    gwLabels: {
      "starship-gravity": "Корабль (10⁶ т, 4.4 св.г.)",
      "jupiter-orbit": "Солнце–Юпитер (4.4 св.г.)",
      "lisa-smbh": "LISA SMBH (10⁶ M☉)",
      "lvk-bbh": "LVK BBH (30+30 M☉)",
    },
    noCommTitle: "Теорема о запрете сверхсветовой связи (Софоны)",
    noCommAlice: "Алиса U_A(θ)",
    noCommBob: "Боб P(↑) / P(↓)",
    darkForestGameTitle: "Релятивистская задержка в игре Тёмного леса",
    rttLabel: "RTT (2d/c):",
    techDoublingsLabel: "Удвоений науки:",
    citationsTitle: "Первоисточники и наука 2024–2026",
    webglFallbackTitle: "3D-ускорение недоступно",
    webglFallbackBody:
      "Браузер не предоставил контекст WebGL. Математические панели и данные каталогов остаются доступны.",
    controlHints: {
      perturbation: "Запускает голубую копию системы со сдвигом начальной скорости",
      integrator: "Yoshida-4 сохраняет энергию симплектически; RK4 показывает вековой дрейф",
      curvatureK: "−1 седло (Λ < 180°) · 0 плоскость (180°) · +1 сфера (> 180°)",
      dilationRs: "Доля радиуса Шварцшильда у чёрной дыры справа",
      sliceW: "Двигает секущую 3D-гиперплоскость сквозь замкнутый 4D-сейф",
      flatten: "Показывает потерю глубины y при математической проекции на лист",
      wormhole: "Увеличение b₀ расширяет проход в горловине Морриса–Торна",
      calabiYau: "Поворачивает 3D-срез шести свёрнутых измерений струнной теории",
    },
    act10Legend: [
      "Сложенный кристалл в центре — 6 скрытых измерений теории струн",
      "Кольца вокруг — циклы рождения и остывания Вселенной (эоны)",
      "Первый ползунок сжимает 10D → 3D и показывает переход в новый эон",
    ],
    audioActHint: {
      "red-coast": "Спокойный фоновый аккорд + мягкий двухтоновый сигнал при запуске световой сферы c.",
      "three-suns": "Гармонический аккорд, фильтр которого реагирует на сближения и хаос трёх солнц.",
      "surface-sky": "Тёплый открытый квинтовый аккорд, меняющий тембр в зависимости от температуры Эры.",
      "droplet-qcd": "Кристальный высокий обертон для Капли и плотный басовый тон внутри ядерной пасты.",
      "dark-forest": "Широкий низкий аккорд глубокого космоса для масштаба 100 световых лет.",
      "photoid-time": "Метроном релятивистских часов: тикает тем реже, чем сильнее замедлено время у горизонта.",
      "geometry-cosmos": "Сдержанный аккорд + короткий волновой «чирп» при включении гравитационной волны h₊.",
      dimensions: "Высокая прозрачная гармония, сменяющаяся при переходе между 4D и 2D.",
      "pocket-universe": "Глубокий бас горловины кротовой норы, реагирующий на долю уведённой массы.",
      "redemption-time": "Светлый аккорд верхней квинты, сопровождающий переход между эонами Вселенной.",
    },
    helpGuide: {
      depthHeading: "Уровни объяснения (3D-сцена при этом одна и та же)",
      depthItems: [
        "Основы — физика своими словами и наглядные эксперименты без формул.",
        "Модели — точные уравнения в KaTeX, HR-диаграмма и кривые расширения.",
        "Наука — численные методы (Yoshida-4 vs RK4, Пуанкаре), обзоры 2024–2026 гг. и ссылки на arXiv.",
      ],
      storyHeading: "Фильтр сюжета",
      storyBody:
        "Переключатель «Сюжет» скрывает спойлеры к книгам, оставляя только выбранную глубину контекста — от чистой астрофизики («Только космос») до четвёртой книги «Возрождение времени».",
      audioHeading: "Звук и сонификация",
      shortcutsHeading: "Навигация в 3D и с клавиатуры",
      shortcutsBody:
        "Вращение — левая кнопка мыши, приближение — колесо, перелёт — клик по планете или звезде. Клавиши: ← / → смена акта · 1 / 2 / 3 уровень сложности · M карта всех актов · H чистый экран.",
    },
    units: {
      au: "а.е.",
      ly: "св. л.",
      lh: "св. ч",
      h: "ч",
      kms: "км/с",
      rad: "рад",
      yr: "лет",
      myr: "млн лет",
      kg: "кг",
      stars: "звёзд",
    },
    solarBodyNames: {
      sun: "Солнце",
      mercury: "Меркурий",
      venus: "Венера",
      earth: "Земля",
      mars: "Марс",
      jupiter: "Юпитер",
      saturn: "Сатурн",
      uranus: "Уран",
      neptune: "Нептун",
      moon: "Луна (спутник Земли)",
      europa: "Европа (Юпитер)",
      titan: "Титан (Сатурн)",
      "voyager-1": "КА «Вояджер-1» (172,6 а.е.)",
      "voyager-2": "КА «Вояджер-2» (144,7 а.е.)",
      "new-horizons": "КА «Новые горизонты» (66,3 а.е.)",
      pluto: "Плутон (35,7 а.е.)",
      iss: "МКС (Заря / Наука · 51,6°)",
      tiangong: "Станция «Тяньгун» (КНР · 41,5°)",
      "arktika-m1": "Роскосмос «Арктика-М 1» (Молния)",
      jwst: "Телескоп «Джеймс Уэбб» (L2)",
      "tesla-roadster": "SpaceX Roadster / Starman",
      "europa-clipper": "Europa Clipper (НАСА)",
      "space-elevator": "Орбитальные лифты (экв.)",
      "staircase-probe": "Зонд «Лестница» (Юнь Тяньмин)",
      "bunker-jupiter": "Бункер-сити в тени Юпитера",
      "halo-city": "«Звёздное кольцо» у Сатурна",
      "pluto-vault": "Хранилище цивилизации (Плутон)",
    },
    presets: {
      chaotic: "Хаотическая тройка",
      "alpha-centauri": "Альфа Центавра A/B/C",
      "figure-eight": "Восьмёрка (2000)",
      lagrange: "Лагранж (1772)",
      butterfly: "Мотылёк I (2013)",
    },
    cosmoPresets: {
      lcdm: "ΛCDM (w = −1)",
      "desi-2026": "DESI 2025–26 (w₀, wₐ)",
      "closed-recollapse": "Сжатие (Ω_k < 0)",
    },
    fateLabels: {
      accelerating: "Ускоренное расширение",
      coasting: "Замедляющееся расширение",
      recollapsing: "Остановка и сжатие",
    },
  },
  en: {
    brand: "KONTUR",
    subtitle: "Observatory of the Three-Body Universe",
    depthGroupLabel: "Level:",
    spoilerGroupLabel: "Story:",
    controlsSectionTitle: "Scene Controls",
    helpButton: "Guide",
    helpDialogTitle: "How the Observatory Works",
    audioShortOn: "Music on",
    audioShortOff: "Music",
    audioCurrentTrackLabel: "Audio in this act:",
    depthLabels: {
      L1: { short: "Basics", hint: "No equations · intuitive experiments" },
      L2: { short: "Models", hint: "Physics equations & live plots" },
      L3: { short: "Research", hint: "Numerical methods & 2024–2026 papers" },
    },
    spoilerLabels: {
      cosmos: "Cosmos only",
      book1: "Book I",
      trilogy: "Trilogy (I–III)",
      redemption: "Full Saga (I–IV)",
    },
    bookNames: {
      1: "Book I · The Three-Body Problem",
      2: "Book II · The Dark Forest",
      3: "Book III · Death's End",
      4: "Book IV · The Redemption of Time (Baoshu)",
    },
    epistemic: {
      verified: "Verified Physics",
      "frontier-2026": "Science Frontier · 2026",
      "fiction-bridge": "Narrative Bridge",
      "book4-bridge": "Book IV (Baoshu) · Science Bridge",
    },
    sagaMap: "Saga Map (M)",
    sagaMapTitle: "Three-Body Universe · 10 Acts (Books I–IV)",
    close: "Close",
    flyTo: "Fly to",
    solarTargetLabel: "Camera target",
    click3dHint: "Click any planet or landmark star to fly there",
    share: "Share",
    copied: "Copied",
    resetView: "Reset camera",
    presentation: "Clean screen (H)",
    exitPresentation: "Show HUD (H)",
    audioOn: "Cosmic organ score enabled (click to mute)",
    audioOff: "Enable Interstellar-inspired organ ambient & physics sonification",
    hidePanel: "Collapse",
    showPanel: "Open HUD",
    prevAct: "Prev",
    nextAct: "Next",
    dragHint: "Drag to orbit · click bodies to fly-to",
    surfaceDragHint: "Drag upward to scan the sky & three suns",
    dropletSpecCard:
      "Book II canon: ~3.5 m long · T ≈ 0 K · mirror-smooth strong-interaction shell.",
    dropletInspectPastaCta: "Inspect strong-force matter inside (QCD pasta) →",
    photoidPresetSafe: "Safe flyby",
    photoidPresetUnbind: "Unbind star (E_k > U_☉)",
    curvatureModeLabel: "Curvature K",
    gwShortLabel: "GW h₊",
    warpShortLabel: "Warp (2024)",
    flattenSnapZero: "3D (0%)",
    flattenSnapFull: "Collapse to 2D (100%)",
    pocketChartTitle: "Cosmic Fate vs. Withdrawn Mass",
    scaleOverview: "Logarithmic overview",
    scalePhysical: "Physical 1:1 scale",
    lightPulse: "Light pulse c",
    solarEraLabel: "System Era:",
    solarEras: {
      "real-2026": {
        short: "2026 · Live",
        badge: "NORAD / CelesTrak + JPL Horizons · Dec 15, 2026",
      },
      "crisis-deterrence": {
        short: "Crisis Era",
        badge: "Books I–II · Space Elevators, Staircase Sail & Jupiter Fleet",
      },
      "bunker-era": {
        short: "Bunker Era",
        badge: "Book III · Gas-Giant Shadow Cities & Pluto Heritage Vault",
      },
    },
    orbitalStripLabels: {
      iss: "ISS",
      tiangong: "Tiangong",
      arktika: "Arktika-M",
      glonass: "GLONASS",
      starlink: "Starlink",
    },
    play: "Play",
    pause: "Pause",
    reset: "Reset",
    kickStar: "Perturb star",
    exportCsv: "Export CSV",
    runEnsemble: "Run decay ensemble (160 runs)",
    runningEnsemble: "Integrating decays…",
    integratorLabel: "Integrator (12 evals)",
    yoshidaSympLabel: "Yoshida-4 (symp.)",
    perturbationLabel: "Twin perturbation Δvₓ",
    perturbationOff: "off",
    tripleSpeedLabel: "Time speed",
    potentialGrid: "Potential Φ(x,z)",
    velocityVectors: "Velocity vectors v",
    dropletExterior: "Droplet Probe",
    dropletPasta: "QCD Nuclear Pasta",
    pastaDensityLabel: "Crust density (log₁₀ g/cm³)",
    pastaPhases: {
      gnocchi: "Gnocchi (nuclear droplets)",
      spaghetti: "Spaghetti (nuclear rods)",
      lasagna: "Lasagna (nuclear sheets)",
      "anti-lasagna": "Anti-Lasagna (perforated slabs)",
      "uniform-core": "Uniform nuclear core (ρ₀)",
    },
    radioYearLabel: "Radio sphere year (since 1936)",
    radioReached: "Broadcast radius",
    landmarksCrossed: "landmarks crossed",
    darkForestScaleFmt: (n) => `1 unit = 1 ly · ${n} stars`,
    hrDiagramTitle: "Linked Gaia H–R Diagram (T_eff vs Luminosity)",
    hrSampleLabel: "sample",
    photoidMassLabel: "Impactor mass (10^x kg)",
    photoidSpeedLabel: "Speed (nines: 1 − 10⁻ⁿ c)",
    dilationRsLabel: "Horizon proximity (r_s / r)",
    photoidUnbound: "E_k ≥ U_☉ · Star unbound",
    photoidIntact: "E_k < U_☉ · Star survives impact",
    timeDilationTitle: "Time Dilation (12 shipboard days)",
    eraFrozen: "Chaotic Era · Deep Freeze",
    eraStable: "Stable Era",
    eraScorching: "Chaotic Era · Scorched",
    sunWord: "Sun",
    altShort: "alt",
    minClearanceLabel: "Min star gap",
    fluxLabel: "Irradiance F",
    tempLabel: "Equilibrium T_eq",
    gwToggle: "Quadrupole h₊ ring",
    warpToggle: "Warp Bubble (2024)",
    warpReadout: "Warp",
    warpBetaLabel: "Bubble velocity v_s / c",
    warpSubluminalOk: "v < c · Positive energy (Bobrick–Fuchs 2024)",
    warpFtlWarning: "v ≥ c · Violates NEC (needs exotic negative energy)",
    slice4dLabel: "4D Slice & Vault",
    flatten2dLabel: "3D → 2D Projection",
    wCoordLabel: "4th coordinate w",
    flattenLabel: "Projection sweep π",
    curvatureLabel: "Space curvature K",
    triangleSizeLabel: "Triangle scale",
    angleSumLabel: "Angle sum",
    pocketWithdrawnLabel: "Mass hidden in pocket universes (%)",
    wormholeThroatLabel: "Throat radius b₀",
    pocketRecollapseOk: "Ω_m sufficient · Big Crunch / Rebirth preserved",
    pocketHeatDeath: "Ω_m below threshold · Eternal expansion",
    cccProgressLabel: "Aeon evolution (10D → 3D → Crossover)",
    calabiYauAlphaLabel: "Calabi–Yau projection α",
    cccEras: {
      "high-dim": "Early compactification / 10D → 4D",
      "matter-3d": "3D matter & star-forming epoch",
      "dark-energy-far-future": "Cold massless far future",
      "conformal-crossover": "Conformal crossover → Aeon N+1",
    },
    cccEntropyTitle: "Conformal Cyclic Entropy (Meissner–Penrose 2025)",
    cccBigBangLabel: "Big Bang (10^88)",
    cccCrossoverLabel: "Crossover → N+1",
    energyDriftLabel: "Energy drift ΔE/|E₀|",
    angMomDriftLabel: "Ang. mom. ΔL/L",
    twinRmsLabel: "Twin RMS divergence",
    lyapunovLabel: "Lyapunov est. λ",
    poincareTitle: "Poincaré Section (z = 0, v_z > 0)",
    stoneLeighTitle: "Stone–Leigh Decay Statistics (160 runs vs 2e)",
    escapedLabel: "escaped:",
    medianTescLabel: "median t:",
    cosmologyTitle: "Cosmic Expansion · DESI + Euclid (2026)",
    cosmoTodayLabel: "today (a=1)",
    cosmoGyrUnit: "Gyr",
    gwBenchTitle: "Quadrupole Strain h · LVK / LISA vs Starship",
    gwLabels: {
      "starship-gravity": "Starship (10⁶ t, 4.4 ly)",
      "jupiter-orbit": "Sun–Jupiter (4.4 ly)",
      "lisa-smbh": "LISA SMBH (10⁶ M☉)",
      "lvk-bbh": "LVK BBH (30+30 M☉)",
    },
    noCommTitle: "No-Communication Theorem (Sophons)",
    noCommAlice: "Alice U_A(θ)",
    noCommBob: "Bob P(↑) / P(↓)",
    darkForestGameTitle: "Relativistic Latency in Dark Forest Games",
    rttLabel: "RTT (2d/c):",
    techDoublingsLabel: "Tech doublings:",
    citationsTitle: "Primary Sources & 2024–2026 Science",
    webglFallbackTitle: "3D WebGL unavailable",
    webglFallbackBody:
      "Your browser did not expose a WebGL context. Physics telemetry and catalog models remain accessible.",
    controlHints: {
      perturbation: "Spawns a cyan twin system with an initial velocity offset",
      integrator: "Yoshida-4 conserves energy symplectically; RK4 reveals secular drift",
      curvatureK: "−1 saddle (< 180°) · 0 flat (180°) · +1 sphere (> 180°)",
      dilationRs: "Schwarzschild proximity near the companion black hole",
      sliceW: "Moves a 3D hyperplane slice through the closed 4D vault",
      flatten: "Demonstrates depth loss under mathematical projection to a 2D sheet",
      wormhole: "Widens the Morris–Thorne wormhole throat b₀",
      calabiYau: "Rotates the 3D slice of the six curled dimensions of string theory",
    },
    act10Legend: [
      "Center crystal — 3D projection of the 6 curled dimensions in string theory",
      "Outer rings — cosmic aeon cycles from Big Bang to conformal rebirth",
      "Top slider evolves the universe from 10D compactification to the next aeon",
    ],
    audioActHint: {
      "red-coast": "Warm harmonic pad + gentle two-tone beacon when triggering the light sphere c.",
      "three-suns": "Open-fifth ambient chord whose low-pass brightness responds to chaotic chaos.",
      "surface-sky": "Warm harmonic tone shifting subtly with Trisolaris Era temperature.",
      "droplet-qcd": "Crisp high harmonic for the mirror Droplet and deeper resonance for nuclear pasta.",
      "dark-forest": "Deep low harmonic register calibrated for the 100-light-year Gaia stellar field.",
      "photoid-time": "Relativistic clock pulse: ticks slower as combined SR+GR time dilation deepens.",
      "geometry-cosmos": "Sustained cosmic chord + soft rising chirp when toggling h₊ gravitational waves.",
      dimensions: "Clean high fifth harmonic distinguishing 4D slicing from flat 2D projection.",
      "pocket-universe": "Deep throat resonance modulated by the mass withdrawn into Pocket 647.",
      "redemption-time": "Airy upper-ninth harmonic accompanying the conformal crossover between aeons.",
    },
    helpGuide: {
      depthHeading: "Explanation Levels (shared 3D scene)",
      depthItems: [
        "Basics — intuitive physics without equations (Grade 8 level).",
        "Models — explicit KaTeX laws, H–R diagram, and expansion plots.",
        "Research — numerical integrators (Yoshida-4 vs RK4, Poincaré), 2024–2026 papers & arXiv links.",
      ],
      storyHeading: "Story Spoiler Filter",
      storyBody:
        "Use Story to hide book plot points—from pure astrophysics ('Cosmos only') through Book IV ('The Redemption of Time').",
      audioHeading: "Audio & Sonification",
      shortcutsHeading: "3D & Keyboard Controls",
      shortcutsBody:
        "Drag to orbit, scroll to zoom, click any planet or star to fly there. Keys: ← / → step acts · 1 / 2 / 3 level · M Saga Map · H clean view.",
    },
    units: {
      au: "AU",
      ly: "ly",
      lh: "lh",
      h: "h",
      kms: "km/s",
      rad: "rad",
      yr: "yr",
      myr: "M yr",
      kg: "kg",
      stars: "stars",
    },
    solarBodyNames: {
      sun: "Sun",
      mercury: "Mercury",
      venus: "Venus",
      earth: "Earth",
      mars: "Mars",
      jupiter: "Jupiter",
      saturn: "Saturn",
      uranus: "Uranus",
      neptune: "Neptune",
      moon: "The Moon (Earth)",
      europa: "Europa (Jupiter)",
      titan: "Titan (Saturn)",
      "voyager-1": "Voyager 1 Probe (172.6 AU)",
      "voyager-2": "Voyager 2 Probe (144.7 AU)",
      "new-horizons": "New Horizons Probe (66.3 AU)",
      pluto: "Pluto (35.7 AU)",
      iss: "ISS Station (51.6° LEO)",
      tiangong: "Tiangong CSS Station (41.5° LEO)",
      "arktika-m1": "Roscosmos Arktika-M 1 (Molniya HEO)",
      jwst: "James Webb Telescope (Sun–Earth L2)",
      "tesla-roadster": "SpaceX Tesla Roadster (Starman)",
      "europa-clipper": "NASA Europa Clipper",
      "space-elevator": "Equatorial Space Elevators",
      "staircase-probe": "Staircase Radiation Sail Probe",
      "bunker-jupiter": "Jupiter Shadow Bunker Cities",
      "halo-city": "Halo City (Saturn Shadow)",
      "pluto-vault": "Pluto Heritage Museum Vault",
    },
    presets: {
      chaotic: "Chaotic Triple",
      "alpha-centauri": "Alpha Centauri A/B/C",
      "figure-eight": "Figure-Eight (2000)",
      lagrange: "Lagrange (1772)",
      butterfly: "Moth I (2013)",
    },
    cosmoPresets: {
      lcdm: "ΛCDM (w = −1)",
      "desi-2026": "DESI 2025–26 (w₀, wₐ)",
      "closed-recollapse": "Recollapse (Ω_k < 0)",
    },
    fateLabels: {
      accelerating: "Accelerating expansion",
      coasting: "Decelerating expansion",
      recollapsing: "Turnaround & recollapse",
    },
  },
  "zh-CN": {
    brand: "界线 · KONTUR",
    subtitle: "三体宇宙天体物理观测台",
    depthGroupLabel: "深度:",
    spoilerGroupLabel: "剧情:",
    controlsSectionTitle: "场景控制",
    helpButton: "说明",
    helpDialogTitle: "观测台使用说明",
    audioShortOn: "音乐开",
    audioShortOff: "音乐",
    audioCurrentTrackLabel: "当前幕音效：",
    depthLabels: {
      L1: { short: "基础", hint: "无公式 · 直观物理实验" },
      L2: { short: "模型", hint: "物理定律与实时图表" },
      L3: { short: "前沿", hint: "数值方法与 2024–2026 文献" },
    },
    spoilerLabels: {
      cosmos: "仅看宇宙",
      book1: "第一部",
      trilogy: "三部曲（I–III）",
      redemption: "全系列（含观想之宙）",
    },
    bookNames: {
      1: "第一部 · 三体",
      2: "第二部 · 黑暗森林",
      3: "第三部 · 死神永生",
      4: "续作 · 三体X：观想之宙（宝树）",
    },
    epistemic: {
      verified: "实证物理与数据",
      "frontier-2026": "2026科学前沿",
      "fiction-bridge": "科幻与物理对照",
      "book4-bridge": "观想之宙（宝树）· 科学对照",
    },
    sagaMap: "宇宙图谱 (M)",
    sagaMapTitle: "三体宇宙全十幕（第一部至观想之宙）",
    close: "关闭",
    flyTo: "飞近观察",
    solarTargetLabel: "相机目标",
    click3dHint: "点击行星或恒星即可平滑飞近",
    share: "分享",
    copied: "已复制",
    resetView: "重置视角",
    presentation: "纯净屏幕 (H)",
    exitPresentation: "显示面板 (H)",
    audioOn: "星际管风琴配乐已开启（点击静音）",
    audioOff: "开启管风琴太空配乐与物理数据听觉化",
    hidePanel: "收起",
    showPanel: "展开面板",
    prevAct: "上一幕",
    nextAct: "下一幕",
    dragHint: "拖动旋转 · 点击天体飞近",
    surfaceDragHint: "向上拖动环视天空与三颗太阳",
    dropletSpecCard:
      "第二部设定：长约 3.5 米 · T ≈ 0 K · 绝对光滑的强互作用力外壳。",
    dropletInspectPastaCta: "深入强核力物质内部（QCD 核面食）→",
    photoidPresetSafe: "安全掠过",
    photoidPresetUnbind: "瓦解恒星 (E_k > U_☉)",
    curvatureModeLabel: "空间曲率 K",
    gwShortLabel: "引力波 h₊",
    warpShortLabel: "曲率泡 (2024)",
    flattenSnapZero: "3D (0%)",
    flattenSnapFull: "坍缩至 2D (100%)",
    pocketChartTitle: "质量藏匿与大宇宙终局",
    scaleOverview: "对数总览尺度",
    scalePhysical: "1:1 真实尺度",
    lightPulse: "光速脉冲 c",
    solarEraLabel: "太阳系纪元:",
    solarEras: {
      "real-2026": {
        short: "2026 · 现实",
        badge: "NORAD / CelesTrak + JPL Horizons · 2026年12月15日",
      },
      "crisis-deterrence": {
        short: "危机纪元",
        badge: "第一至二部 · 太空电梯、阶梯计划与木星轨道舰队",
      },
      "bunker-era": {
        short: "掩体纪元",
        badge: "第三部 · 巨行星背面掩体城与冥王星文明博物馆",
      },
    },
    orbitalStripLabels: {
      iss: "国际空间站",
      tiangong: "天宫空间站",
      arktika: "北极-M",
      glonass: "格洛纳斯",
      starlink: "星链",
    },
    play: "运行",
    pause: "暂停",
    reset: "重置",
    kickStar: "微扰恒星",
    exportCsv: "导出 CSV",
    runEnsemble: "运行衰变系综（160次）",
    runningEnsemble: "正在积分统计…",
    integratorLabel: "积分器（12次力计算）",
    yoshidaSympLabel: "Yoshida-4（辛积分）",
    perturbationLabel: "孪生初速微扰 Δvₓ",
    perturbationOff: "关闭",
    tripleSpeedLabel: "时间流速",
    potentialGrid: "引力势面 Φ(x,z)",
    velocityVectors: "速度矢量 v",
    dropletExterior: "水滴探测器",
    dropletPasta: "QCD 核面食相",
    pastaDensityLabel: "星壳密度（log₁₀ g/cm³）",
    pastaPhases: {
      gnocchi: "核团相（Gnocchi）",
      spaghetti: "意面棒相（Spaghetti）",
      lasagna: "千层面相（Lasagna）",
      "anti-lasagna": "反千层面相（多孔层）",
      "uniform-core": "均匀核物质核心（ρ₀）",
    },
    radioYearLabel: "无线电球面年份（1936起）",
    radioReached: "信号半径",
    landmarksCrossed: "颗地标恒星已掠过",
    darkForestScaleFmt: (n) => `1 单位 = 1 光年 · ${n} 颗恒星`,
    hrDiagramTitle: "联动盖亚赫罗图（H–R：有效温度 vs 光度）",
    hrSampleLabel: "样本",
    photoidMassLabel: "光粒质量（10^x kg）",
    photoidSpeedLabel: "速度（9的个数：1 − 10⁻ⁿ c）",
    dilationRsLabel: "视界邻近度（r_s / r）",
    photoidUnbound: "E_k ≥ U_☉ · 足以瓦解恒星",
    photoidIntact: "E_k < U_☉ · 恒星仍受引力束缚",
    timeDilationTitle: "时间膨胀（飞船内12天对应外界）",
    eraFrozen: "乱纪元 · 严寒冰封",
    eraStable: "恒纪元",
    eraScorching: "乱纪元 · 烈日炙烤",
    sunWord: "恒星",
    altShort: "仰角",
    minClearanceLabel: "恒星最小间隙",
    fluxLabel: "辐射通量 F",
    tempLabel: "平衡温度 T_eq",
    gwToggle: "四极引力波 h₊",
    warpToggle: "曲率泡（2024）",
    warpReadout: "曲率驱动",
    warpBetaLabel: "曲率泡速度 v_s / c",
    warpSubluminalOk: "v < c · 满足正能量条件（Bobrick–Fuchs 2024）",
    warpFtlWarning: "v ≥ c · 违反零能量条件（需负能量奇异物质）",
    slice4dLabel: "四维切片与保险库",
    flatten2dLabel: "三维 → 二维投影",
    wCoordLabel: "第四维坐标 w",
    flattenLabel: "投影推进 π",
    curvatureLabel: "空间曲率 K",
    triangleSizeLabel: "三角形尺度",
    angleSumLabel: "内角和",
    pocketWithdrawnLabel: "被小宇宙藏匿的质量（%）",
    wormholeThroatLabel: "虫洞喉部半径 b₀",
    pocketRecollapseOk: "Ω_m 足够 · 宇宙仍可坍缩重启",
    pocketHeatDeath: "Ω_m 低于临界值 · 走向永恒热寂",
    cccProgressLabel: "世代演化（10D → 3D → 共形跨越）",
    calabiYauAlphaLabel: "卡拉比-丘投影角 α",
    cccEras: {
      "high-dim": "早期紧致化 / 10D → 4D",
      "matter-3d": "三维物质与恒星纪元",
      "dark-energy-far-future": "寒冷无质量远未来",
      "conformal-crossover": "共形边界跨越 → 下一世代",
    },
    cccEntropyTitle: "共形循环宇宙熵演化（Meissner–Penrose 2025）",
    cccBigBangLabel: "大爆炸 (10^88)",
    cccCrossoverLabel: "边界跨越 → N+1",
    energyDriftLabel: "能量漂移 ΔE/|E₀|",
    angMomDriftLabel: "角动量漂移 ΔL/L",
    twinRmsLabel: "孪生轨迹偏离 RMS",
    lyapunovLabel: "李雅普诺夫指数 λ",
    poincareTitle: "庞加莱截面 (z = 0, v_z > 0)",
    stoneLeighTitle: "Stone–Leigh 三体统计分布（160次 vs 2e）",
    escapedLabel: "逃逸样本:",
    medianTescLabel: "中位逃逸时间:",
    cosmologyTitle: "宇宙膨胀演化 · DESI + Euclid (2026)",
    cosmoTodayLabel: "当今 (a=1)",
    cosmoGyrUnit: "十亿年",
    gwBenchTitle: "四极应变 h · LVK / LISA 对比飞船发射",
    gwLabels: {
      "starship-gravity": "百万吨飞船（4.4 光年）",
      "jupiter-orbit": "太阳–木星（4.4 光年）",
      "lisa-smbh": "LISA 超大黑洞（10⁶ M☉）",
      "lvk-bbh": "LVK 双黑洞（30+30 M☉）",
    },
    noCommTitle: "量子不可通讯定理（智子对照）",
    noCommAlice: "爱丽丝 U_A(θ)",
    noCommBob: "鲍勃 P(↑) / P(↓)",
    darkForestGameTitle: "黑暗森林博弈中的光速延迟",
    rttLabel: "往返时延 (2d/c):",
    techDoublingsLabel: "技术倍增轮数:",
    citationsTitle: "原始文献与2024–2026进展",
    webglFallbackTitle: "WebGL 3D 不可用",
    webglFallbackBody:
      "当前浏览器未提供 WebGL 上下文，物理数据与科学面板仍可正常浏览。",
    controlHints: {
      perturbation: "生成带微小初速偏移的青色孪生系统，对比混沌发散",
      integrator: "Yoshida-4 保持辛能量守恒；RK4 可直接观察长期漂移",
      curvatureK: "−1 马鞍面 (< 180°) · 0 平面 (180°) · +1 球面 (> 180°)",
      dilationRs: "调节右侧黑洞史瓦西视界附近的时间膨胀强度",
      sliceW: "沿第四维 w 轴移动三维超平面截面穿过封闭四维保险库",
      flatten: "展示三维物体投影到二维平面时的深度信息丢失",
      wormhole: "扩大莫里斯-索恩虫洞喉部半径 b₀",
      calabiYau: "旋转弦论六个紧致化额外维的三维切片",
    },
    act10Legend: [
      "中央晶体 — 弦论六个隐藏额外维的三维几何投影",
      "外围光环 — 宇宙从大爆炸走向共形重生的世代循环",
      "上方滑块展示从10D紧致化演化至下一个宇宙世代",
    ],
    audioActHint: {
      "red-coast": "温暖和弦底噪 + 启动光脉冲 c 时的双音信标。",
      "three-suns": "五度开放和弦，滤波随三星引力混乱度平滑变化。",
      "surface-sky": "随三体行星纪元表面温度变化音色的环境长音。",
      "droplet-qcd": "镜面水滴高频泛音，切换至核面食后转为致密低频共鸣。",
      "dark-forest": "契合百光年盖亚星图尺度的深空低频和弦。",
      "photoid-time": "相对论时钟节拍：时间膨胀越强，钟声间隔越慢。",
      "geometry-cosmos": "引力波开关开启时伴随柔和上升的时空啁啾声。",
      dimensions: "清澈高音和弦区分四维切片与二维降维投影。",
      "pocket-universe": "虫洞喉部低频共鸣随 647 号小宇宙藏匿质量比例调节。",
      "redemption-time": "伴随世代共形跨越的空灵九度泛音。",
    },
    helpGuide: {
      depthHeading: "阅读深度（同一套实时三维场景）",
      depthItems: [
        "基础 — 零公式语言与直观交互实验。",
        "模型 — KaTeX 核心方程、赫罗图与弗里德曼演化曲线。",
        "前沿 — Yoshida-4 vs RK4 数值实验、庞加莱截面及 2024–2026 论文索引。",
      ],
      storyHeading: "剧情剧透过滤",
      storyBody:
        "通过“剧情”下拉框隐藏不希望提前看到的小说剧透（从“仅看宇宙”到“全系列”）。",
      audioHeading: "声音与物理听觉化",
      shortcutsHeading: "三维操作与快捷键",
      shortcutsBody:
        "鼠标左键拖拽旋转、滚轮缩放、点击天体飞近。快捷键：← / → 切换幕次 · 1 / 2 / 3 切换深度 · M 宇宙图谱 · H 纯净视图。",
    },
    units: {
      au: "天文单位",
      ly: "光年",
      lh: "光时",
      h: "小时",
      kms: "km/s",
      rad: "弧度",
      yr: "年",
      myr: "百万年",
      kg: "kg",
      stars: "颗恒星",
    },
    solarBodyNames: {
      sun: "太阳",
      mercury: "水星",
      venus: "金星",
      earth: "地球",
      mars: "火星",
      jupiter: "木星",
      saturn: "土星",
      uranus: "天王星",
      neptune: "海王星",
      moon: "月球（地球卫星）",
      europa: "木卫二 · 欧罗巴",
      titan: "土卫六 · 泰坦",
      "voyager-1": "旅行者1号探测器 (172.6 AU)",
      "voyager-2": "旅行者2号探测器 (144.7 AU)",
      "new-horizons": "新视野号探测器 (66.3 AU)",
      pluto: "冥王星 (35.7 AU)",
      iss: "国际空间站 ISS (51.6°)",
      tiangong: "中国天宫空间站 CSS (41.5°)",
      "arktika-m1": "俄罗斯北极-M 1号 (大椭圆轨道)",
      jwst: "詹姆斯·韦布望远镜 (L2)",
      "tesla-roadster": "SpaceX 特斯拉跑车 (Starman)",
      "europa-clipper": "木卫二快船号 (NASA)",
      "space-elevator": "赤道太空电梯群（飞刃）",
      "staircase-probe": "阶梯计划辐射帆探测器",
      "bunker-jupiter": "木星背阳面掩体城市群",
      "halo-city": "土星背阳面“星环城”",
      "pluto-vault": "冥王星地球文明博物馆",
    },
    presets: {
      chaotic: "混沌三星",
      "alpha-centauri": "半人马座α A/B/C",
      "figure-eight": "8字周期解 (2000)",
      lagrange: "拉格朗日等边 (1772)",
      butterfly: "飞蛾周期轨 I (2013)",
    },
    cosmoPresets: {
      lcdm: "ΛCDM (w = −1)",
      "desi-2026": "DESI 2025–26 (w₀, wₐ)",
      "closed-recollapse": "闭合坍缩 (Ω_k < 0)",
    },
    fateLabels: {
      accelerating: "加速膨胀",
      coasting: "减速膨胀",
      recollapsing: "停止膨胀并坍缩",
    },
  },
};
