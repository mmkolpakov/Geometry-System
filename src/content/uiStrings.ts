import type {
  ActId,
  AudioThemeId,
  DepthLevel,
  Locale,
  SpoilerTier,
} from "../state/observatoryStore";

export const UI_STRINGS: Record<
  Locale,
  {
    brand: string;
    subtitle: string;
    languageLabel: string;
    depthGroupLabel: string;
    spoilerGroupLabel: string;
    controlsSectionTitle: string;
    helpButton: string;
    helpDialogTitle: string;
    audioShortOn: string;
    audioShortOff: string;
    audioCurrentTrackLabel: string;
    audioVolumeLabel: string;
    audioThemeLabel: string;
    audioThemes: Record<AudioThemeId, string>;
    dropletBattleLabel: string;
    dropletSwordholderLabel: string;
    dropletInspectLabel: string;
    dropletSpecCardL1: string;
    planetMoonsLabel: string;
    ninesWord: string;
    probeEpochBadge: string;
    photoidPresetSafeL1: string;
    photoidPresetUnbindL1: string;
    photoidUnboundL1: string;
    photoidIntactL1: string;
    photoidMassL1Label: string;
    photoidSpeedL1Label: string;
    perturbationL1Label: string;
    pastaDensityL1Label: string;
    gwToggleL1: string;
    sliceWL1Label: string;
    flattenL1Label: string;
    pocketWithdrawnL1Label: string;
    wormholeThroatL1Label: string;
    pocketRecollapseOkL1: string;
    pocketHeatDeathL1: string;
    tourRegionLabel: string;
    tourBack: string;
    tourNext: string;
    tourFinish: string;
    tourSkip: string;
    replayTourButton: string;
    tourSteps: readonly { title: string; body: string }[];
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
      "arktika-m1": string;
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
    gwLabels: Record<"starship-gravity" | "jupiter-orbit" | "lisa-smbh" | "lvk-bbh", string>;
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
      techHeading: string;
      techItems: readonly string[];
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
    sceneLabels: {
      lightWaveFront: string;
      plutoHeritage: string;
      issShort: string;
      tiangongShort: string;
      arktikaShort: string;
      jwstShort: string;
      starmanShort: string;
      europaClipperShort: string;
      staircaseProbe: string;
      gravityBluespaceShort: string;
      bunkerJupiter: string;
      bunkerUranus: string;
      bunkerNeptune: string;
      haloCity: string;
      calabiYau6D: string;
      cccAeonRings: string;
    };
    solarBodyNames: Record<
      | "sun"
      | "mercury"
      | "venus"
      | "earth"
      | "mars"
      | "jupiter"
      | "saturn"
      | "uranus"
      | "neptune"
      | "ceres"
      | "moon"
      | "phobos"
      | "deimos"
      | "io"
      | "europa"
      | "ganymede"
      | "callisto"
      | "enceladus"
      | "rhea"
      | "titan"
      | "iapetus"
      | "titania"
      | "oberon"
      | "triton"
      | "charon"
      | "voyager-1"
      | "voyager-2"
      | "new-horizons"
      | "pluto"
      | "iss"
      | "tiangong"
      | "arktika-m1"
      | "jwst"
      | "tesla-roadster"
      | "europa-clipper"
      | "space-elevator"
      | "gw-earth"
      | "staircase-probe"
      | "gravity-bluespace"
      | "bunker-jupiter"
      | "bunker-uranus"
      | "bunker-neptune"
      | "halo-city"
      | "pluto-vault",
      string
    >;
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
    languageLabel: "Язык интерфейса",
    depthGroupLabel: "Уровень:",
    spoilerGroupLabel: "Сюжет:",
    controlsSectionTitle: "Управление сценой",
    helpButton: "Справка",
    helpDialogTitle: "Как устроена обсерватория",
    audioShortOn: "Музыка вкл",
    audioShortOff: "Музыка",
    audioCurrentTrackLabel: "Звучание этой сцены:",
    audioVolumeLabel: "Громкость",
    audioThemeLabel: "Мотив:",
    audioThemes: {
      auto: "Авто · по акту",
      interstellar: "Интерстеллар (Орган)",
      "kino-pulse": "Кино · Пост-панк",
      "solaris-80s": "Солярис · 80-е",
    },
    dropletBattleLabel: "Бой Судного дня",
    dropletSwordholderLabel: "Срыв антенн ГВ",
    dropletInspectLabel: "Осмотр 3,5 м",
    dropletSpecCardL1: "~3,5 м · сверхсильная зеркальная оболочка",
    planetMoonsLabel: "Подтв. спутники (МАС · дек. 2026)",
    ninesWord: "«9»",
    probeEpochBadge: "JPL Horizons · 14.12.2026 · Вояджер-1 > 1 св. дня (18.11) · пролёт Clipper (03.12)",
    photoidPresetSafeL1: "Слабый удар (звезда цела)",
    photoidPresetUnbindL1: "Разрушить звезду",
    photoidUnboundL1: "Звезда разрушается от удара",
    photoidIntactL1: "Звезда выдерживает удар",
    photoidMassL1Label: "Масса камня/тела (порядок)",
    photoidSpeedL1Label: "Близость к скорости света",
    perturbationL1Label: "Сдвиг двойника",
    pastaDensityL1Label: "Сжатие в глубине нейтронной звезды",
    gwToggleL1: "Волна пространства",
    sliceWL1Label: "Сдвиг по 4-й оси w",
    flattenL1Label: "Сплющивание в 2D",
    pocketWithdrawnL1Label: "Доля спрятанной материи (%)",
    wormholeThroatL1Label: "Ширина тоннеля (кротовой норы)",
    pocketRecollapseOkL1: "Вещества хватает · цикл перезапуска сохранён",
    pocketHeatDeathL1: "Вещества не хватает · вечное остывание",
    tourRegionLabel: "Знакомство с обсерваторией",
    tourBack: "Назад",
    tourNext: "Далее",
    tourFinish: "Понятно, поехали!",
    tourSkip: "Пропустить",
    replayTourButton: "Пройти экскурсию заново",
    tourSteps: [
      {
        title: "Добро пожаловать в «Контур»",
        body: "Это живой 3D-планетарий по трилогии Лю Цысиня «Задача трёх тел» (включая книгу «Возрождение времени»). Все планеты, звёзды и орбиты построены по реальным астрофизическим данным.",
      },
      {
        title: "10 режимов и управление 3D",
        body: "Снизу переключаются 10 глав-сцен (или нажмите клавишу M для карты). Вращайте космос мышью, приближайте колесом, а быстрый клик по пустому месту закроет левую карточку теории.",
      },
      {
        title: "Три уровня сложности: 1 / 2 / 3",
        body: "Сверху выберите «Основы» (простым языком, без формул — идеально для старта и школы), «Модели» (ключевые законы и графики) или «Наука» (современные исследования до декабря 2026 г.).",
      },
      {
        title: "Сюжет, музыка и детали",
        body: "Кнопка «Сюжет» скроет книжные спойлеры, а «Музыка» включит живые мотивы для каждой сцены (орган, пост-панк пульс, ретро-электроника). Удачного путешествия!",
      },
    ],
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
      "arktika-m1": "Арктика-М",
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
    integratorLabel: "Численный интегратор",
    yoshidaSympLabel: "Yoshida-4 (симпл.)",
    perturbationLabel: "Возмущение двойника Δvₓ",
    perturbationOff: "выкл",
    tripleSpeedLabel: "Скорость времени",
    potentialGrid: "Глубина притяжения (сетка)",
    velocityVectors: "Векторы скорости",
    dropletExterior: "3D · Капля и Флот",
    dropletPasta: "Внутри нейтронной звезды",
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
      "red-coast": "Мотив «Солярис / Прекрасное далёко»: светлая челеста и космическая реверберация + сигнал c.",
      "three-suns": "Мотив «Звезда по имени…»: ритмичный пост-панк бас, хорус-гитара и органный фон.",
      "surface-sky": "«Между небом и землёй»: атмосферный пульс трёх солнц на горизонте Трисоляриса.",
      "droplet-qcd": "«Стеклянный шторм»: кристальные обертоны зеркальной Капли и глубокий суб-бас.",
      "dark-forest": "«Тихий космос»: медитативный соборный орган среди 18 657 звёзд Gaia.",
      "photoid-time": "Мотив «Гаргантюа» (в духе Interstellar): органные аккорды, фортепиано и часы горизонта.",
      "geometry-cosmos": "Восходящий хорал кривизны и акустический «чирп» гравитационной волны h₊.",
      dimensions: "Полиритмия тессеракта 4D и хрустальное затухание при схлопывании в 2D.",
      "pocket-universe": "Камерное фортепиано и глубокий резонанс горловины мини-вселенной 647.",
      "redemption-time": "Торжественный финал «Возрождения времени» в лидийском ладу органа.",
    },
    helpGuide: {
      depthHeading: "Уровни объяснения (3D-сцена при этом одна и та же)",
      depthItems: [
        "Основы — физика простыми словами и наглядные опыты без формул.",
        "Модели — точные физические уравнения, HR-диаграмма и графики.",
        "Наука — численные эксперименты, обзоры 2024–2026 гг. и первоисточники arXiv.",
      ],
      storyHeading: "Фильтр сюжета",
      storyBody:
        "Переключатель «Сюжет» скрывает спойлеры к книгам, оставляя только выбранную глубину контекста — от чистой астрофизики («Только космос») до четвёртой книги «Возрождение времени».",
      audioHeading: "Звук и матрица мотивов",
      shortcutsHeading: "Навигация в 3D и с клавиатуры",
      shortcutsBody:
        "Вращение — левая кнопка мыши, приближение — колесо, перелёт — клик по планете или звезде, клик по пустому фону закрывает панель теории. Клавиши: ← / → смена акта · 1 / 2 / 3 уровень · M карта · H чистый экран.",
      techHeading: "Как устроен проект и источники данных",
      techItems: [
        "Эфемериды Солнечной системы: аналитическая модель VSOP87 (библиотека astronomy-engine), сверенная с NASA JPL DE440.",
        "Космические аппараты и орбиты (дек. 2026): NASA JPL Horizons («Вояджер-1/2», New Horizons, Плутон, JWST L2, Europa Clipper, Roadster/Starman) + NORAD GP / CelesTrak (МКС, Тяньгун, Арктика-М, 28 ГЛОНАСС, 12 354 Starlink).",
        "Звёздное небо (Акт 05): предрасчитанный бинарный каталог stars.bin на 18 657 звёзд Gaia DR3 + Hipparcos (Caltech IRSA) и 207 экзопланет NASA Exoplanet Archive.",
        "Движок и расчёты: N-body симуляция (симплектический интегратор 4-го порядка Yoshida-4 vs RK4, 12 вычислений сил/шаг) вынесена в отдельный Web Worker; 3D-графика на Three.js WebGL2, формулы на KaTeX, музыка генерируется процедурно на Web Audio API со стерео-ревербератором ConvolverNode.",
      ],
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
    sceneLabels: {
      lightWaveFront: "Фронт света c",
      plutoHeritage: "Плутон · Музей Земли",
      issShort: "МКС",
      tiangongShort: "Тяньгун",
      arktikaShort: "Арктика-М 1",
      jwstShort: "JWST (L2)",
      starmanShort: "Starman",
      europaClipperShort: "Europa Clipper",
      staircaseProbe: "Зонд «Лестница»",
      gravityBluespaceShort: "«Гравитация» / «Синее пространство»",
      bunkerJupiter: "Бункер-сити (Юпитер)",
      bunkerUranus: "Бункер-сити (Уран)",
      bunkerNeptune: "Бункер-сити (Нептун)",
      haloCity: "«Звёздное кольцо»",
      calabiYau6D: "6 скрытых измерений (Калаби–Яу)",
      cccAeonRings: "Кольца циклов Вселенной (эоны)",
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
      ceres: "Церера (Пояс астероидов)",
      moon: "Луна (спутник Земли)",
      phobos: "Фобос (Марс)",
      deimos: "Деймос (Марс)",
      io: "Ио (Юпитер)",
      europa: "Европа (Юпитер)",
      ganymede: "Ганимед (Юпитер)",
      callisto: "Каллисто (Юпитер)",
      enceladus: "Энцелад (Сатурн)",
      rhea: "Рея (Сатурн)",
      titan: "Титан (Сатурн)",
      iapetus: "Япет (Сатурн)",
      titania: "Титания (Уран)",
      oberon: "Оберон (Уран)",
      triton: "Тритон (Нептун)",
      charon: "Харон (Плутон)",
      "voyager-1": "КА «Вояджер-1»",
      "voyager-2": "КА «Вояджер-2»",
      "new-horizons": "КА «Новые горизонты»",
      pluto: "Плутон",
      iss: "МКС (Заря / Наука · 51,6°)",
      tiangong: "Станция «Тяньгун» (КНР · 41,5°)",
      "arktika-m1": "Роскосмос «Арктика-М 1» (Молния)",
      jwst: "Телескоп «Джеймс Уэбб» (L2)",
      "tesla-roadster": "SpaceX Roadster / Starman",
      "europa-clipper": "Europa Clipper (НАСА)",
      "space-elevator": "Орбитальные лифты (экв.)",
      "gw-earth": "Земной ретранслятор ГВ",
      "staircase-probe": "Зонд «Лестница» (Юнь Тяньмин)",
      "gravity-bluespace": "«Гравитация» и «Синее пространство»",
      "bunker-jupiter": "Бункер-сити в тени Юпитера",
      "bunker-uranus": "Бункер-сити в тени Урана",
      "bunker-neptune": "Бункер-сити в тени Нептуна",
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
    languageLabel: "Language",
    depthGroupLabel: "Level:",
    spoilerGroupLabel: "Story:",
    controlsSectionTitle: "Scene Controls",
    helpButton: "Guide",
    helpDialogTitle: "How the Observatory Works",
    audioShortOn: "Music on",
    audioShortOff: "Music",
    audioCurrentTrackLabel: "Audio in this act:",
    audioVolumeLabel: "Volume",
    audioThemeLabel: "Theme:",
    audioThemes: {
      auto: "Auto · Per Act",
      interstellar: "Interstellar (Organ)",
      "kino-pulse": "Kino · Post-Punk",
      "solaris-80s": "Solaris · 80s",
    },
    dropletBattleLabel: "Doomsday Battle",
    dropletSwordholderLabel: "GW-Relay Strike",
    dropletInspectLabel: "Inspect 3.5 m",
    dropletSpecCardL1: "~3.5 m · mirror strong-force shell",
    planetMoonsLabel: "Confirmed moons (IAU · Dec 2026)",
    ninesWord: "nines",
    probeEpochBadge: "NASA JPL Horizons · Dec 14, 2026 · Voyager 1 >1 light-day (Nov 18) · Clipper flyby (Dec 3)",
    photoidPresetSafeL1: "Survivable strike",
    photoidPresetUnbindL1: "Shatter the star",
    photoidUnboundL1: "Impact destroys the star",
    photoidIntactL1: "Star survives impact",
    photoidMassL1Label: "Impactor mass scale",
    photoidSpeedL1Label: "Fraction of light speed",
    perturbationL1Label: "Twin nudge",
    pastaDensityL1Label: "Neutron-star crust pressure",
    gwToggleL1: "Space ripple",
    sliceWL1Label: "4th axis w shift",
    flattenL1Label: "Flatten into 2D",
    pocketWithdrawnL1Label: "Matter hidden away (%)",
    wormholeThroatL1Label: "Tunnel throat width",
    pocketRecollapseOkL1: "Enough matter · Universe still reboots",
    pocketHeatDeathL1: "Too little matter · Eternal expansion",
    tourRegionLabel: "Observatory quick tour",
    tourBack: "Back",
    tourNext: "Next",
    tourFinish: "Start exploring",
    tourSkip: "Skip",
    replayTourButton: "Replay Quick Tour",
    tourSteps: [
      {
        title: "Welcome to Kontur Observatory",
        body: "An interactive 3D astrophysics observatory built around Liu Cixin's Three-Body trilogy (through The Redemption of Time). Every orbit, star field, and curvature surface runs live.",
      },
      {
        title: "10 Acts & 3D Navigation",
        body: "Use the bottom timeline (or press M for the Saga Map) to switch acts. Drag to orbit, scroll to zoom, click a planet/star to fly there, or quick-click empty space to fold the left card.",
      },
      {
        title: "Three Depth Tracks: 1 / 2 / 3",
        body: "Switch anytime between Basics (intuitive Grade-8 view, zero equations), Models (laws and live charts), and Research (Dec 2026 frontier physics & numerical diagnostics).",
      },
      {
        title: "Spoiler Filter, Music & Guide",
        body: "Filter book plot spoilers under Story, turn on the procedural WebAudio soundtrack (with Interstellar, Kino post-punk, and 80s space synth motifs), or reopen Guide anytime.",
      },
    ],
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
      "arktika-m1": "Arktika-M",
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
    integratorLabel: "Numerical integrator",
    yoshidaSympLabel: "Yoshida-4 (symp.)",
    perturbationLabel: "Twin perturbation Δvₓ",
    perturbationOff: "off",
    tripleSpeedLabel: "Time speed",
    potentialGrid: "Gravity well grid",
    velocityVectors: "Velocity vectors",
    dropletExterior: "3D · Droplet & Fleet",
    dropletPasta: "Inside Neutron Star",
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
      "red-coast": "Solaris 80s space motif: luminous celesta & warm reverb + two-tone light-front beacon.",
      "three-suns": "Post-punk bass pulse & chorused guitar answering chaotic gravitational swings.",
      "surface-sky": "Aeolian desert horizon pulse modulated by Trisolaris Era temperature.",
      "droplet-qcd": "Mirror-glass high harmonics in battle mode; deep strong-force sub-organ inside neutron crust.",
      "dark-forest": "Cathedral pipe organ & sparse sonar bells across 18,657 Gaia stars.",
      "photoid-time": "Interstellar-inspired cathedral organ, felt piano ostinato & horizon clock dilated by SR+GR.",
      "geometry-cosmos": "Rising metric chorale + quadrupole wave chirp when toggling gravitational ripples.",
      dimensions: "Shimmering polyrhythmic chimes contrasting 4D slicing and 2D projection.",
      "pocket-universe": "Intimate solo felt piano and warm throat resonance for Pocket Universe 647.",
      "redemption-time": "Radiant Lydian organ chorale spanning the conformal transition between cosmic aeons.",
    },
    helpGuide: {
      depthHeading: "Explanation Levels (shared 3D scene)",
      depthItems: [
        "Basics — intuitive physics without equations (Grade 8 level).",
        "Models — explicit laws, H–R diagram, and live expansion plots.",
        "Research — numerical diagnostics, 2024–2026 frontier surveys & arXiv links.",
      ],
      storyHeading: "Story Spoiler Filter",
      storyBody:
        "Use Story to hide book plot points—from pure astrophysics ('Cosmos only') through Book IV ('The Redemption of Time').",
      audioHeading: "Audio & Motif Matrix",
      shortcutsHeading: "3D & Keyboard Controls",
      shortcutsBody:
        "Drag to orbit, scroll to zoom, click any body to fly there, quick-click empty space to fold the theory card. Keys: ← / → acts · 1 / 2 / 3 level · M Saga Map · H clean view.",
      techHeading: "How It's Built & Data Sources",
      techItems: [
        "Solar System Ephemerides: VSOP87 orbital model (astronomy-engine) verified against NASA JPL DE440.",
        "Spacecraft & Orbits (Dec 2026): NASA JPL Horizons (Voyager 1/2, New Horizons, Pluto, JWST L2, Europa Clipper, Starman) + CelesTrak NORAD GP (ISS, Tiangong, Arktika-M, 28 GLONASS, 12,354 Starlink).",
        "Stellar Catalog (Act 05): pre-baked stars.bin containing 18,657 Gaia DR3 + Hipparcos bright stars (Caltech IRSA) and 207 exoplanets from the NASA Exoplanet Archive.",
        "Engine & Numerical Stack: Off-thread Web Worker N-body integrator (4th-order symplectic Yoshida-4 vs RK4, 12 force evals/step), Three.js WebGL2 HDR rendering, KaTeX typesetting, and zero-asset Web Audio synthesis with ConvolverNode hall reverb.",
      ],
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
    sceneLabels: {
      lightWaveFront: "Light front c",
      plutoHeritage: "Pluto · Heritage Vault",
      issShort: "ISS",
      tiangongShort: "Tiangong CSS",
      arktikaShort: "Arktika-M 1",
      jwstShort: "JWST (L2)",
      starmanShort: "Starman",
      europaClipperShort: "Europa Clipper",
      staircaseProbe: "Staircase Probe",
      gravityBluespaceShort: "Gravity / Blue Space",
      bunkerJupiter: "Jupiter Bunker Cities",
      bunkerUranus: "Uranus Bunker Cities",
      bunkerNeptune: "Neptune Bunker Cities",
      haloCity: "Halo City (Saturn)",
      calabiYau6D: "6 Curled Dimensions (Calabi–Yau)",
      cccAeonRings: "Cosmic Aeon Cycle Rings",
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
      ceres: "Ceres (Asteroid Belt)",
      moon: "The Moon (Earth)",
      phobos: "Phobos (Mars)",
      deimos: "Deimos (Mars)",
      io: "Io (Jupiter)",
      europa: "Europa (Jupiter)",
      ganymede: "Ganymede (Jupiter)",
      callisto: "Callisto (Jupiter)",
      enceladus: "Enceladus (Saturn)",
      rhea: "Rhea (Saturn)",
      titan: "Titan (Saturn)",
      iapetus: "Iapetus (Saturn)",
      titania: "Titania (Uranus)",
      oberon: "Oberon (Uranus)",
      triton: "Triton (Neptune)",
      charon: "Charon (Pluto)",
      "voyager-1": "Voyager 1 Probe",
      "voyager-2": "Voyager 2 Probe",
      "new-horizons": "New Horizons Probe",
      pluto: "Pluto",
      iss: "ISS Station (51.6° LEO)",
      tiangong: "Tiangong CSS Station (41.5° LEO)",
      "arktika-m1": "Roscosmos Arktika-M 1 (Molniya HEO)",
      jwst: "James Webb Telescope (Sun–Earth L2)",
      "tesla-roadster": "SpaceX Tesla Roadster (Starman)",
      "europa-clipper": "NASA Europa Clipper",
      "space-elevator": "Equatorial Space Elevators",
      "gw-earth": "Earth GW Deterrence Relay",
      "staircase-probe": "Staircase Radiation Sail Probe",
      "gravity-bluespace": "Gravity & Blue Space (Oort)",
      "bunker-jupiter": "Jupiter Shadow Bunker Cities",
      "bunker-uranus": "Uranus Shadow Bunker Cities",
      "bunker-neptune": "Neptune Shadow Bunker Cities",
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
    languageLabel: "界面语言",
    depthGroupLabel: "深度:",
    spoilerGroupLabel: "剧情:",
    controlsSectionTitle: "场景控制",
    helpButton: "说明",
    helpDialogTitle: "观测台使用说明",
    audioShortOn: "音乐开",
    audioShortOff: "音乐",
    audioCurrentTrackLabel: "当前幕音效：",
    audioVolumeLabel: "音量",
    audioThemeLabel: "曲风:",
    audioThemes: {
      auto: "自动 · 随幕切换",
      interstellar: "星际穿越（管风琴）",
      "kino-pulse": "Kino · 后朋克脉冲",
      "solaris-80s": "飞向太空 · 八十年代",
    },
    dropletBattleLabel: "末日战役",
    dropletSwordholderLabel: "摧毁引力波天线",
    dropletInspectLabel: "3.5米微距检视",
    dropletSpecCardL1: "约3.5米 · 强互作用力镜面外壳",
    planetMoonsLabel: "已知卫星总数（IAU · 2026年12月）",
    ninesWord: "个9",
    probeEpochBadge: "JPL Horizons · 2026.12.14 · 旅行者1号超1光日 (11.18) · 快船号掠地 (12.03)",
    photoidPresetSafeL1: "恒星未解体",
    photoidPresetUnbindL1: "击碎恒星",
    photoidUnboundL1: "撞击能量足以瓦解恒星",
    photoidIntactL1: "恒星在撞击中幸存",
    photoidMassL1Label: "炮弹质量量级",
    photoidSpeedL1Label: "接近光速程度",
    perturbationL1Label: "孪生初速微调",
    pastaDensityL1Label: "中子星内部挤压深度",
    gwToggleL1: "空间引力涟漪",
    sliceWL1Label: "第四维坐标 w",
    flattenL1Label: "压平至二维",
    pocketWithdrawnL1Label: "隐藏的质量比例 (%)",
    wormholeThroatL1Label: "虫洞通道宽度",
    pocketRecollapseOkL1: "物质足够 · 宇宙可坍缩重启",
    pocketHeatDeathL1: "物质不足 · 走向永恒膨胀",
    tourRegionLabel: "快速导览",
    tourBack: "上一步",
    tourNext: "下一步",
    tourFinish: "开始探索",
    tourSkip: "跳过",
    replayTourButton: "重新播放引导导览",
    tourSteps: [
      {
        title: "欢迎来到「界线 · KONTUR」",
        body: "这是一座基于《三体》全系列构建的交互式三维天体物理天文台。星图、轨道与相对论几何均实时演算。",
      },
      {
        title: "十大幕次与三维操控",
        body: "点击底部时间轴（或按 M 打开图谱）切换场景。鼠标拖拽旋转、滚轮缩放、点击天体飞近，点击空白宇宙可自动收起左侧面板。",
      },
      {
        title: "三种深度阅读：1 / 2 / 3",
        body: "随时在“基础”（零公式直觉实验）、“模型”（规律与实时图表）和“前沿”（2026年12月最新论文）间切换。",
      },
      {
        title: "剧透过滤与多曲风配乐",
        body: "顶部“剧情”按钮可隐藏不想看到的小说剧透，“音乐”为每幕匹配了管风琴、后朋克或太空合成器乐章。",
      },
    ],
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
      "arktika-m1": "北极-M",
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
    integratorLabel: "数值积分器",
    yoshidaSympLabel: "Yoshida-4（辛积分）",
    perturbationLabel: "孪生初速微扰 Δvₓ",
    perturbationOff: "关闭",
    tripleSpeedLabel: "时间流速",
    potentialGrid: "引力势网格",
    velocityVectors: "速度矢量",
    dropletExterior: "3D · 水滴与舰队",
    dropletPasta: "中子星内部",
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
      "red-coast": "《飞向太空》80年代合成器风格与光速脉冲提示音。",
      "three-suns": "Kino 风格后朋克低音脉冲与合唱吉他呼应三星引力混沌。",
      "surface-sky": "随三体行星纪元表面温度变化音色的风沙地平线长音。",
      "droplet-qcd": "水滴末日战役空灵金属泛音；进入中子星内壳转为深沉低频。",
      "dark-forest": "契合18,657颗盖亚恒星的深空教堂管风琴与声呐钟声。",
      "photoid-time": "《星际穿越》风格管风琴、钢琴循环与受相对论延缓的时钟节拍。",
      "geometry-cosmos": "度规曲率合唱与开启引力波时的时空啁啾。",
      dimensions: "四维切片多节奏清脆钟声与二维坍缩投影。",
      "pocket-universe": "647号小宇宙宁静独奏钢琴与虫洞喉部共鸣。",
      "redemption-time": "跨越大宇宙世代重启的明亮管风琴圣咏。",
    },
    helpGuide: {
      depthHeading: "阅读深度（同一套实时三维场景）",
      depthItems: [
        "基础 — 零公式语言与直观交互实验。",
        "模型 — 核心物理方程、赫罗图与演化曲线。",
        "前沿 — 数值实验对比、2024–2026 最新论文与 arXiv 索引。",
      ],
      storyHeading: "剧情剧透过滤",
      storyBody:
        "通过“剧情”下拉框隐藏不希望提前看到的小说剧透（从“仅看宇宙”到“全系列”）。",
      audioHeading: "声音与曲风矩阵",
      shortcutsHeading: "三维操作与快捷键",
      shortcutsBody:
        "左键拖拽旋转、滚轮缩放、点击天体飞近、轻击空白宇宙折叠理论卡片。快捷键：← / → 切换幕次 · 1 / 2 / 3 深度 · M 图谱 · H 纯净视图。",
      techHeading: "项目架构与数据来源",
      techItems: [
        "太阳系星历：VSOP87 轨道模型，与 NASA JPL DE440 核对。",
        "探测器与人造卫星（2026年12月）：NASA JPL Horizons（旅行者1/2、新视野、冥王星、JWST、Europa Clipper、Roadster）+ CelesTrak NORAD（国际空间站、天宫、北极-M、28 颗格洛纳斯、12,354 颗星链）。",
        "恒星与系外行星星图：预烘焙 Gaia DR3 + Hipparcos（18,657 颗恒星）及 NASA 系外行星档案馆 207 颗系外行星。",
        "渲染与计算：Web Worker 多体积分（Yoshida-4 vs RK4），Three.js WebGL2 HDR 渲染，KaTeX 公式排版与 ConvolverNode 立体声合成音乐。",
      ],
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
    sceneLabels: {
      lightWaveFront: "光速波前 c",
      plutoHeritage: "冥王星 · 人类博物馆",
      issShort: "国际空间站",
      tiangongShort: "天宫空间站",
      arktikaShort: "北极-M 1",
      jwstShort: "JWST (L2)",
      starmanShort: "Starman",
      europaClipperShort: "Europa Clipper",
      staircaseProbe: "阶梯计划探测器",
      gravityBluespaceShort: "“万有引力号” / “蓝色空间号”",
      bunkerJupiter: "木星掩体城",
      bunkerUranus: "天王星掩体城",
      bunkerNeptune: "海王星掩体城",
      haloCity: "星环城（土星）",
      calabiYau6D: "六个隐藏维度（卡拉比-丘）",
      cccAeonRings: "宇宙世代循环环（CCC）",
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
      ceres: "谷神星（小行星带）",
      moon: "月球（地球卫星）",
      phobos: "火卫一 · 福波斯",
      deimos: "火卫二 · 戴摩斯",
      io: "木卫一 · 伊奥",
      europa: "木卫二 · 欧罗巴",
      ganymede: "木卫三 · 盖尼米得",
      callisto: "木卫四 · 卡里斯托",
      enceladus: "土卫二 · 恩克拉多斯",
      rhea: "土卫五 · 瑞亚",
      titan: "土卫六 · 泰坦",
      iapetus: "土卫八 · 伊阿珀托斯",
      titania: "天卫三 · 泰坦妮娅",
      oberon: "天卫四 · 奥伯龙",
      triton: "海卫一 · 特里同",
      charon: "冥卫一 · 卡戎",
      "voyager-1": "旅行者1号探测器",
      "voyager-2": "旅行者2号探测器",
      "new-horizons": "新视野号探测器",
      pluto: "冥王星",
      iss: "国际空间站 ISS (51.6°)",
      tiangong: "中国天宫空间站 CSS (41.5°)",
      "arktika-m1": "俄罗斯北极-M 1号 (大椭圆轨道)",
      jwst: "詹姆斯·韦布望远镜 (L2)",
      "tesla-roadster": "SpaceX 特斯拉跑车 (Starman)",
      "europa-clipper": "木卫二快船号 (NASA)",
      "space-elevator": "赤道太空电梯群（飞刃）",
      "gw-earth": "地球引力波威慑发射阵",
      "staircase-probe": "阶梯计划辐射帆探测器",
      "gravity-bluespace": "“万有引力号”与“蓝色空间号”",
      "bunker-jupiter": "木星背阳面掩体城市群",
      "bunker-uranus": "天王星背阳面掩体城",
      "bunker-neptune": "海王星背阳面掩体城",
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
