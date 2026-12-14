import type { DepthLevel, Locale, SpoilerTier } from "../state/observatoryStore";

export const UI_STRINGS: Record<
  Locale,
  {
    brand: string;
    subtitle: string;
    depthLabels: Record<DepthLevel, { short: string; hint: string }>;
    spoilerLabels: Record<SpoilerTier, string>;
    epistemic: Record<"verified" | "frontier-2026" | "fiction-bridge", string>;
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
    scaleOverview: string;
    scalePhysical: string;
    lightPulse: string;
    play: string;
    pause: string;
    reset: string;
    kickStar: string;
    exportCsv: string;
    runEnsemble: string;
    runningEnsemble: string;
    integratorLabel: string;
    perturbationLabel: string;
    potentialGrid: string;
    velocityVectors: string;
    radioYearLabel: string;
    radioReached: string;
    eraFrozen: string;
    eraStable: string;
    eraScorching: string;
    fluxLabel: string;
    tempLabel: string;
    gwToggle: string;
    slice4dLabel: string;
    flatten2dLabel: string;
    wCoordLabel: string;
    flattenLabel: string;
    curvatureLabel: string;
    triangleSizeLabel: string;
    angleSumLabel: string;
    energyDriftLabel: string;
    angMomDriftLabel: string;
    twinRmsLabel: string;
    lyapunovLabel: string;
    poincareTitle: string;
    stoneLeighTitle: string;
    cosmologyTitle: string;
    gwBenchTitle: string;
    noCommTitle: string;
    darkForestGameTitle: string;
    citationsTitle: string;
    webglFallbackTitle: string;
    webglFallbackBody: string;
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
    depthLabels: {
      L1: { short: "Интуиция", hint: "8 класс · наглядно" },
      L2: { short: "Модель", hint: "Законы и графики" },
      L3: { short: "Фронтир", hint: "МФТИ · дек. 2026" },
    },
    spoilerLabels: {
      cosmos: "Только космос",
      book1: "Книга I",
      trilogy: "Вся трилогия",
    },
    epistemic: {
      verified: "Подтверждённая физика",
      "frontier-2026": "Фронтир науки · 2026",
      "fiction-bridge": "Мост с романом",
    },
    share: "Поделиться",
    copied: "Ссылка скопирована",
    resetView: "Центр камеры",
    presentation: "Чистый экран (H)",
    exitPresentation: "Показать панель (H)",
    audioOn: "Звук вкл",
    audioOff: "Звук выкл",
    hidePanel: "Свернуть панель",
    showPanel: "Открыть панель",
    prevAct: "Назад",
    nextAct: "Далее",
    dragHint: "Вращайте космос мышью · колёсико — масштаб",
    scaleOverview: "Обзорный масштаб (log)",
    scalePhysical: "Физический масштаб 1:1",
    lightPulse: "Импульс света c",
    play: "Пуск",
    pause: "Пауза",
    reset: "Сброс",
    kickStar: "Толчок звезды",
    exportCsv: "Экспорт CSV",
    runEnsemble: "Запустить ансамбль (160 прогонов)",
    runningEnsemble: "Считаем распад…",
    integratorLabel: "Интегратор",
    perturbationLabel: "Возмущение Δvₓ (двойник)",
    potentialGrid: "Потенциал Φ(x,z)",
    velocityVectors: "Векторы v",
    radioYearLabel: "Год радиосферы (с 1936)",
    radioReached: "Радиус сигнала",
    eraFrozen: "Эра Хаоса · Обледенение",
    eraStable: "Эра Стабильности",
    eraScorching: "Эра Хаоса · Испепеление",
    fluxLabel: "Поток F",
    tempLabel: "Равновесная T_eq",
    gwToggle: "Квадрупольная волна h₊",
    slice4dLabel: "4D-срез и сейф",
    flatten2dLabel: "Проекция 3D → 2D",
    wCoordLabel: "4-я координата w",
    flattenLabel: "Фронт проекции π",
    curvatureLabel: "Кривизна K",
    triangleSizeLabel: "Размер треугольника",
    angleSumLabel: "Сумма углов",
    energyDriftLabel: "Дрейф ΔE / |E₀|",
    angMomDriftLabel: "Дрейф ΔL / |L₀|",
    twinRmsLabel: "Разбег двойника RMS",
    lyapunovLabel: "Оценка Ляпунова λ",
    poincareTitle: "Сечение Пуанкаре (z = 0, v_z > 0)",
    stoneLeighTitle: "Статистика распада Стоуна–Ли (160 прогонов vs 2e)",
    cosmologyTitle: "Расширение Вселенной · DESI + Euclid (2026)",
    gwBenchTitle: "Квадрупольная амплитуда h · LVK / LISA vs корабль",
    noCommTitle: "Теорема о запрете сверхсветовой связи (Софоны)",
    darkForestGameTitle: "Релятивистская задержка в игре Тёмного леса",
    citationsTitle: "Первоисточники и наука 2026",
    webglFallbackTitle: "3D-ускорение недоступно",
    webglFallbackBody:
      "Браузер не предоставил контекст WebGL. Математические панели и данные каталогов остаются доступны.",
    presets: {
      chaotic: "Хаотическая тройка",
      "alpha-centauri": "Альфа Центавра A/B/C",
      "figure-eight": "Восьмёрка (2000)",
      lagrange: "Лагранж (1772)",
      butterfly: "Бабочка I (2013)",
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
    depthLabels: {
      L1: { short: "Intuition", hint: "Grade 8 · visual" },
      L2: { short: "Model", hint: "Laws & plots" },
      L3: { short: "Frontier", hint: "Research · Dec 2026" },
    },
    spoilerLabels: {
      cosmos: "Cosmos only",
      book1: "Book I",
      trilogy: "Full trilogy",
    },
    epistemic: {
      verified: "Verified Physics",
      "frontier-2026": "Science Frontier · 2026",
      "fiction-bridge": "Narrative Bridge",
    },
    share: "Share",
    copied: "Link copied",
    resetView: "Reset camera",
    presentation: "Clean screen (H)",
    exitPresentation: "Show HUD (H)",
    audioOn: "Audio on",
    audioOff: "Audio off",
    hidePanel: "Collapse HUD",
    showPanel: "Open HUD",
    prevAct: "Prev",
    nextAct: "Next",
    dragHint: "Drag to orbit space · scroll to zoom",
    scaleOverview: "Logarithmic overview",
    scalePhysical: "Physical 1:1 scale",
    lightPulse: "Light pulse c",
    play: "Play",
    pause: "Pause",
    reset: "Reset",
    kickStar: "Perturb star",
    exportCsv: "Export CSV",
    runEnsemble: "Run decay ensemble (160 runs)",
    runningEnsemble: "Integrating decays…",
    integratorLabel: "Integrator",
    perturbationLabel: "Twin perturbation Δvₓ",
    potentialGrid: "Potential Φ(x,z)",
    velocityVectors: "Velocity v",
    radioYearLabel: "Radio sphere year (since 1936)",
    radioReached: "Broadcast radius",
    eraFrozen: "Chaotic Era · Deep Freeze",
    eraStable: "Stable Era",
    eraScorching: "Chaotic Era · Scorched",
    fluxLabel: "Irradiance F",
    tempLabel: "Equilibrium T_eq",
    gwToggle: "Quadrupole h₊ ring",
    slice4dLabel: "4D Slice & Vault",
    flatten2dLabel: "3D → 2D Projection",
    wCoordLabel: "4th coordinate w",
    flattenLabel: "Projection sweep π",
    curvatureLabel: "Curvature K",
    triangleSizeLabel: "Triangle scale",
    angleSumLabel: "Angle sum",
    energyDriftLabel: "Energy drift ΔE/|E₀|",
    angMomDriftLabel: "Ang. mom. ΔL/|L₀|",
    twinRmsLabel: "Twin RMS divergence",
    lyapunovLabel: "Lyapunov est. λ",
    poincareTitle: "Poincaré Section (z = 0, v_z > 0)",
    stoneLeighTitle: "Stone–Leigh Decay Statistics (160 runs vs 2e)",
    cosmologyTitle: "Cosmic Expansion · DESI + Euclid (2026)",
    gwBenchTitle: "Quadrupole Strain h · LVK / LISA vs Starship",
    noCommTitle: "No-Communication Theorem (Sophons)",
    darkForestGameTitle: "Relativistic Latency in Dark Forest Games",
    citationsTitle: "Primary Sources & 2026 Science",
    webglFallbackTitle: "3D WebGL unavailable",
    webglFallbackBody:
      "Your browser did not expose a WebGL context. Physics telemetry and catalog models remain accessible.",
    presets: {
      chaotic: "Chaotic Triple",
      "alpha-centauri": "Alpha Centauri A/B/C",
      "figure-eight": "Figure-Eight (2000)",
      lagrange: "Lagrange (1772)",
      butterfly: "Butterfly I (2013)",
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
    depthLabels: {
      L1: { short: "直觉", hint: "初中 · 直观探索" },
      L2: { short: "模型", hint: "定律与图表" },
      L3: { short: "前沿", hint: "科研 · 2026年12月" },
    },
    spoilerLabels: {
      cosmos: "仅看宇宙",
      book1: "第一部",
      trilogy: "完整三部曲",
    },
    epistemic: {
      verified: "实证物理与数据",
      "frontier-2026": "2026科学前沿",
      "fiction-bridge": "科幻与物理对照",
    },
    share: "分享实验",
    copied: "链接已复制",
    resetView: "重置视角",
    presentation: "纯净屏幕 (H)",
    exitPresentation: "显示面板 (H)",
    audioOn: "音效开",
    audioOff: "音效关",
    hidePanel: "收起面板",
    showPanel: "展开面板",
    prevAct: "上一幕",
    nextAct: "下一幕",
    dragHint: "拖动旋转宇宙 · 滚轮缩放尺度",
    scaleOverview: "对数总览尺度",
    scalePhysical: "1:1 真实尺度",
    lightPulse: "光速脉冲 c",
    play: "运行",
    pause: "暂停",
    reset: "重置",
    kickStar: "微扰恒星",
    exportCsv: "导出 CSV",
    runEnsemble: "运行衰变系综（160次）",
    runningEnsemble: "正在积分统计…",
    integratorLabel: "数值积分器",
    perturbationLabel: "孪生初速微扰 Δvₓ",
    potentialGrid: "引力势面 Φ(x,z)",
    velocityVectors: "速度矢量 v",
    radioYearLabel: "无线电球面年份（1936起）",
    radioReached: "信号半径",
    eraFrozen: "乱纪元 · 严寒冰封",
    eraStable: "恒纪元",
    eraScorching: "乱纪元 · 烈日炙烤",
    fluxLabel: "辐射通量 F",
    tempLabel: "平衡温度 T_eq",
    gwToggle: "四极引力波 h₊",
    slice4dLabel: "四维切片与保险库",
    flatten2dLabel: "三维 → 二维投影",
    wCoordLabel: "第四维坐标 w",
    flattenLabel: "投影推进 π",
    curvatureLabel: "空间曲率 K",
    triangleSizeLabel: "三角形尺度",
    angleSumLabel: "内角和",
    energyDriftLabel: "能量漂移 ΔE/|E₀|",
    angMomDriftLabel: "角动量漂移 ΔL/|L₀|",
    twinRmsLabel: "孪生轨迹偏离 RMS",
    lyapunovLabel: "李雅普诺夫指数 λ",
    poincareTitle: "庞加莱截面 (z = 0, v_z > 0)",
    stoneLeighTitle: "Stone–Leigh 三体统计分布（160次 vs 2e）",
    cosmologyTitle: "宇宙膨胀演化 · DESI + Euclid (2026)",
    gwBenchTitle: "四极应变 h · LVK / LISA 对比飞船发射",
    noCommTitle: "量子不可通讯定理（智子对照）",
    darkForestGameTitle: "黑暗森林博弈中的光速延迟",
    citationsTitle: "原始文献与2026进展",
    webglFallbackTitle: "WebGL 3D 不可用",
    webglFallbackBody: "当前浏览器未提供 WebGL 上下文，物理数据与科学面板仍可正常浏览。",
    presets: {
      chaotic: "混沌三星",
      "alpha-centauri": "半人马座α A/B/C",
      "figure-eight": "8字周期解 (2000)",
      lagrange: "拉格朗日等边 (1772)",
      butterfly: "蝴蝶周期轨 I (2013)",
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
