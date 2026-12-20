import type { ActId, Locale } from "../state/observatoryStore";

export type TomokoMood = "tea-ceremony" | "warning" | "elegy" | "cosmos";

export interface TomokoHint {
  id: string;
  label: Record<Locale, string>;
  tip: Record<Locale, string>;
}

export interface TomokoActGuide {
  mood: TomokoMood;
  greeting: Record<Locale, string>;
  hints: [TomokoHint, TomokoHint];
}

export const TOMOKO_UI: Record<
  Locale,
  {
    name: string;
    subtitle: string;
    openButton: string;
    closeButton: string;
    narratorHeading: string;
    controlsHeading: string;
    hintsHeading: string;
    depthPrompt: string;
    voiceOn: string;
    voiceOff: string;
  }
> = {
  ru: {
    name: "Томоко",
    subtitle: "Посол Трисоляриса · Рассказчик",
    openButton: "Томоко",
    closeButton: "Скрыть рассказчика",
    narratorHeading: "Слово посла",
    controlsHeading: "Пульт",
    hintsHeading: "Наблюдения",
    depthPrompt: "Глубина изложения",
    voiceOn: "Выключить голос Томоко",
    voiceOff: "Озвучить слово Томоко",
  },
  en: {
    name: "Tomoko",
    subtitle: "Trisolaran Envoy · Narrator",
    openButton: "Tomoko",
    closeButton: "Hide narrator",
    narratorHeading: "Words of the Envoy",
    controlsHeading: "Controls",
    hintsHeading: "Observations",
    depthPrompt: "Depth of exposition",
    voiceOn: "Mute Tomoko voice",
    voiceOff: "Speak Tomoko narration",
  },
  "zh-CN": {
    name: "智子",
    subtitle: "三体世界使者 · 导览",
    openButton: "智子",
    closeButton: "收起导览",
    narratorHeading: "使者之言",
    controlsHeading: "控制台",
    hintsHeading: "观察提示",
    depthPrompt: "阐述深度",
    voiceOn: "关闭智子朗读",
    voiceOff: "开启智子朗读",
  },
};

export const TOMOKO_ACT_GUIDES: Record<ActId, TomokoActGuide> = {
  "red-coast": {
    mood: "tea-ceremony",
    greeting: {
      ru: "Добро пожаловать, гость. Здесь всё началось: сигнал Красного берега, усиленный Солнцем, и ответ, изменивший ход веков.",
      en: "Welcome, honored guest. Every history begins here: a signal amplified by the Sun, and an answer that altered centuries.",
      "zh-CN": "欢迎您，尊贵的客人。一切历史都始于红岸：经由太阳放大的电波，以及改写数个世纪的回音。",
    },
    hints: [
      {
        id: "rc-eras",
        label: {
          ru: "Эпохи Солнечной системы",
          en: "Solar System Eras",
          "zh-CN": "太阳系纪元",
        },
        tip: {
          ru: "Переключайте эпохи на пульте: от станций 2026 года и «Вояджера-1» за световым днём к космолифтам и бункерам у Юпитера.",
          en: "Switch eras on the control deck: from 2026 stations and Voyager 1 beyond one light-day to space elevators and Jovian bunkers.",
          "zh-CN": "在控制台切换纪元：从2026年的空间站与越过一光日的旅行者1号，步入太空电梯与木星掩体时代。",
        },
      },
      {
        id: "rc-sun",
        label: {
          ru: "Солнечный усилитель",
          en: "Solar Amplifier",
          "zh-CN": "太阳放大器",
        },
        tip: {
          ru: "Запустите световой импульс с Красного берега и проследите, как медленно даже свет покидает внутренние орбиты.",
          en: "Launch the Red Coast light pulse and watch how patiently even light crosses the inner planetary orbits.",
          "zh-CN": "发射红岸光脉冲，静观即便是光速，穿越内太阳系轨道也显得如此从容。",
        },
      },
    ],
  },

  "three-suns": {
    mood: "warning",
    greeting: {
      ru: "Три солнца не знают покоя. Не ищите здесь устойчивого порядка — наблюдайте, как малое возмущение раскалывает судьбу.",
      en: "Three suns know no rest. Do not seek permanent order here—watch how a whisper of perturbation fractures destiny.",
      "zh-CN": "三颗太阳永无宁日。莫在此寻觅永恒秩序——请静观一丝微扰如何撕裂整个世界的命运。",
    },
    hints: [
      {
        id: "ts-chaos",
        label: {
          ru: "Тень хаоса",
          en: "Shadow of Chaos",
          "zh-CN": "混沌之影",
        },
        tip: {
          ru: "Сдвиньте начальную скорость на пульте и увидите двойника-призрака: через считаные витки траектории разойдутся.",
          en: "Nudge initial velocity on the control deck to reveal the ghost twin—within a few revolutions their paths diverge.",
          "zh-CN": "在控制台微调初始速度，便可见幽灵轨迹浮现：寥寥数圈后，两条命运便分道扬镳。",
        },
      },
      {
        id: "ts-choreography",
        label: {
          ru: "Редкие гармонии",
          en: "Rare Harmonies",
          "zh-CN": "罕见周期解",
        },
        tip: {
          ru: "Попробуйте «Восьмёрку» или «Фортепианное трио»: даже в хаосе трёх тел существуют хрупкие острова симметрии.",
          en: "Try the Figure-8 or Piano-Trio preset: even inside three-body chaos, fragile islands of periodic symmetry endure.",
          "zh-CN": "尝试“8字形”或“钢琴三重奏”预设：即便在三体混沌之中，依然存在脆弱而优雅的周期对称孤岛。",
        },
      },
    ],
  },

  "surface-sky": {
    mood: "tea-ceremony",
    greeting: {
      ru: "Поднимите взгляд к небу Трисоляриса. Между пылью пустыни и колоннадой маятников решается, наступит ли Эра Стабильности.",
      en: "Lift your gaze to the Trisolaran sky. Between desert dust and the pendulum colonnade, each Stable Era is weighed.",
      "zh-CN": "请仰望三体世界的天空。在荒漠风沙与巨摆石柱之间，决定着恒纪元能否降临。",
    },
    hints: [
      {
        id: "ss-pendulum",
        label: {
          ru: "Аллея маятников",
          en: "Pendulum Alley",
          "zh-CN": "巨摆柱廊",
        },
        tip: {
          ru: "Поверните камеру к колоннаде маятников или наведите оптический зум на любое из трёх светил на горизонте.",
          en: "Aim toward the pendulum colonnade or use optical zoom to inspect any of the three suns crossing the horizon.",
          "zh-CN": "将视角转向巨摆柱廊，或启用光学变焦，近距离审视掠过地平线的任意一颗太阳。",
        },
      },
      {
        id: "ss-syzygy",
        label: {
          ru: "Три светила в ряд",
          en: "Triple Alignment",
          "zh-CN": "三星连珠",
        },
        tip: {
          ru: "Когда три солнца сходятся на небосводе, гравитация и жар лишают планету воды — мир уходит в дегидратацию.",
          en: "When three suns gather overhead, tides and heat strip the surface bare—civilization retreats into dehydration.",
          "zh-CN": "当三颗太阳齐聚苍穹，潮汐与酷热将大地烤干——文明唯有脱水沉眠。",
        },
      },
    ],
  },

  "droplet-qcd": {
    mood: "warning",
    greeting: {
      ru: "Капля гладка, как капля росы, и непреклонна, как приговор. Присмотритесь: её блеск — отражение вашей собственной уверенности.",
      en: "The Droplet is smooth as morning dew and unyielding as a verdict. Look closely: its sheen mirrors your own certainty.",
      "zh-CN": "水滴光滑如晨露，冷酷如判决。请细看：它镜面般的微光，映照的正是人类自身的笃定。",
    },
    hints: [
      {
        id: "dq-scenarios",
        label: {
          ru: "Сценарии удара",
          en: "Strike Scenarios",
          "zh-CN": "打击情景",
        },
        tip: {
          ru: "Сравните разгром линейного строя у Юпитера с ударом по антеннам Держателя Меча и осмотром зеркальной оболочки вблизи.",
          en: "Compare the Jovian parade battle with the Swordholder antenna strike and a close inspection of the mirror shell.",
          "zh-CN": "对比木星前的检阅舰队之战、执剑人引力波天线被毁，以及近距离审视强相互作用力外壳。",
        },
      },
      {
        id: "dq-pasta",
        label: {
          ru: "Ядерная паста",
          en: "Nuclear Pasta",
          "zh-CN": "核意面相态",
        },
        tip: {
          ru: "Переключитесь на срез материи на пульте и меняйте плотность: от фазы ньокки до слоёв лазаньи и сверхтекучего ядра.",
          en: "Switch to the dense-matter cutaway on the control deck and sweep density from gnocchi through lasagna to the core.",
          "zh-CN": "在控制台切换至致密核物质剖面，滑动密度参数，观察从丸状、柱状、层状直至超流核心的相变。",
        },
      },
    ],
  },

  "dark-forest": {
    mood: "warning",
    greeting: {
      ru: "Вселенная — тёмный лес, где каждый мир хранит молчание. Любой свет, посланный в ночь, раскрывает координаты дома.",
      en: "The cosmos is a dark forest where every world keeps silent. Any lantern raised in the night reveals the coordinates of home.",
      "zh-CN": "宇宙是一座黑暗森林，每个文明都屏息静默。在长夜中点亮的任何微光，都会暴露家园的坐标。",
    },
    hints: [
      {
        id: "df-spell",
        label: {
          ru: "Заклятие 187J3X1",
          en: "Spell on 187J3X1",
          "zh-CN": "187J3X1咒语",
        },
        tip: {
          ru: "Сдвиньте шкалу лет после 2114 года: вы увидите, с какой задержкой весть о гибели звезды доходит до Земли.",
          en: "Advance the timeline past 2114 to watch how light-speed delay separates a star's demise from its observation on Earth.",
          "zh-CN": "将时间轴拨至2114年之后，观察光速延迟如何使恒星毁灭与地球目击相隔数十载。",
        },
      },
      {
        id: "df-neighborhood",
        label: {
          ru: "Ближайшие звёзды",
          en: "Nearby Stars",
          "zh-CN": "近邻恒星",
        },
        tip: {
          ru: "Выберите Альфу Центавра, Тау Кита или DX3906 на звёздной карте — их истинные расстояния взяты из каталога Gaia.",
          en: "Select Alpha Centauri, Tau Ceti, or DX3906 on the star map—every distance follows the Gaia astrometric catalog.",
          "zh-CN": "在星图中点选半人马座α、天仓五或DX3906——每颗真实恒星的距离均源自盖亚天体测量星表。",
        },
      },
    ],
  },

  "photoid-time": {
    mood: "warning",
    greeting: {
      ru: "Крупица массы на пороге скорости света способна разорвать звезду. Рядом с горизонтом само время замедляет свой шаг.",
      en: "A grain of mass near lightspeed can unbind a star. Beside an event horizon, time itself slows its stride.",
      "zh-CN": "一粒近光速的微小质量足以撕裂恒星；而在视界边缘，连时间本身也会放缓脚步。",
    },
    hints: [
      {
        id: "pt-modes",
        label: {
          ru: "Удар и замедление",
          en: "Strike & Dilation",
          "zh-CN": "打击与钟慢",
        },
        tip: {
          ru: "Переключайтесь между релятивистским ударом фотоида по звезде и замедлением времени у вращающейся чёрной дыры.",
          en: "Switch between the relativistic photoid stellar strike and gravitational time dilation beside a spinning black hole.",
          "zh-CN": "在“光粒打击恒星”与“旋转黑洞引力时间膨胀”两种模式间切换，体会相对论的冷峻尺度。",
        },
      },
      {
        id: "pt-nines",
        label: {
          ru: "Девятки после запятой",
          en: "Nines of c",
          "zh-CN": "光速小数点后的9",
        },
        tip: {
          ru: "Каждая новая девятка в доле скорости света умножает энергию удара в разы — проследите за фактором Лоренца γ.",
          en: "Each extra nine after 0.99c multiplies impact energy dramatically—watch the Lorentz factor γ climb.",
          "zh-CN": "速度每多出一个9，动能便呈数量级跃升——请留意洛伦兹因子 γ 的急剧攀升。",
        },
      },
    ],
  },

  "geometry-cosmos": {
    mood: "cosmos",
    greeting: {
      ru: "Геометрия пространства не высечена в камне. Искривляя метрику, можно либо уйти к звёздам, либо замкнуть себя в чёрном домене.",
      en: "The geometry of space is not carved in stone. By curving the metric, one either sails to the stars or seals a black domain.",
      "zh-CN": "空间的几何并非一成不变。弯曲度规，既可驶向群星，亦可将自身封入低光速黑域。",
    },
    hints: [
      {
        id: "gc-modes",
        label: {
          ru: "Кривизна и варп",
          en: "Curvature & Warp",
          "zh-CN": "曲率与曲率驱动",
        },
        tip: {
          ru: "Меняйте кривизну K от седла до сферы, затем откройте режим физического варпа или гравитационные волны двойной системы.",
          en: "Sweep curvature K from saddle to sphere, then switch to physical warp drive or inspiraling gravitational waves.",
          "zh-CN": "将空间曲率 K 从双曲马鞍滑向球面，再切换至物理曲率驱动或双黑洞引力波涟漪。",
        },
      },
      {
        id: "gc-desi",
        label: {
          ru: "Космология 2026",
          en: "2026 Cosmology",
          "zh-CN": "2026宇宙学",
        },
        tip: {
          ru: "Сравните классическую ΛCDM с данными DESI и сценарием замкнутого сжатия — форма Вселенной определяет её финал.",
          en: "Compare standard ΛCDM against DESI evolving dark energy and closed recollapse—geometry decides the cosmic finale.",
          "zh-CN": "对比标准 ΛCDM、DESI 动态暗能量与闭合坍缩方案——宇宙的几何决定了它的终局。",
        },
      },
    ],
  },

  dimensions: {
    mood: "elegy",
    greeting: {
      ru: "Когда объём сворачивается в лист, мир не исчезает — он застывает навеки в двумерной фреске. Не прикасайтесь к её краю.",
      en: "When volume folds into a sheet, a world does not vanish—it freezes forever into a flat fresco. Do not touch its edge.",
      "zh-CN": "当三维空间跌落为平面，世界并未消失——它化作一幅永恒静止的二维画卷。请勿触碰它的边缘。",
    },
    hints: [
      {
        id: "dm-4d",
        label: {
          ru: "Четырёхмерный фрагмент",
          en: "4D Fragment",
          "zh-CN": "四维碎片",
        },
        tip: {
          ru: "Вращайте тессеракт, 24-ячейник или Могилу в плоскости XW — трёхмерное сечение меняет форму прямо на глазах.",
          en: "Rotate the tesseract, 24-cell, or 4D Tomb in the XW plane—its 3D cross-section transforms before your eyes.",
          "zh-CN": "在 XW 平面旋转超立方体、二十四胞体或四维魔戒墓地，观察三维截面在眼前重构。",
        },
      },
      {
        id: "dm-foil",
        label: {
          ru: "Двумерный фольговый лист",
          en: "Dual-Vector Foil",
          "zh-CN": "二向箔坍缩",
        },
        tip: {
          ru: "Перейдите к двумерному коллапсу: среди угасающих орбит на Плутоне ещё хранится гранитный Музей земной цивилизации.",
          en: "Switch to 2D flattening: beyond the collapsing orbits, Pluto still keeps the granite Earth Civilization Museum.",
          "zh-CN": "切换至二维化模式：在崩塌的轨道尽头，冥王星上仍矗立着花岗岩地球文明博物馆。",
        },
      },
    ],
  },

  "pocket-universe": {
    mood: "cosmos",
    greeting: {
      ru: "Вселенная № 647 — тихий сад вне времени. Я с радостью подам вам чай, гость, пока вы решаете, вернуть ли массу большому миру.",
      en: "Universe #647 is a quiet garden outside time. I am glad to pour your tea, guest, while you weigh returning its mass.",
      "zh-CN": "647号小宇宙是时间之外的静谧庭园。客人请用茶，静思是否将质量归还给大宇宙。",
    },
    hints: [
      {
        id: "pu-647",
        label: {
          ru: "Портал и экосфера",
          en: "Portal & Ecosphere",
          "zh-CN": "门户与生态球",
        },
        tip: {
          ru: "Загляните сквозь трёхмерную горловину Морриса — Торна внутрь 647-й вселенной: там остались экосфера весом 5 кг и табличка послания.",
          en: "Peer through the Morris–Thorne throat into Universe #647 to spot the 5 kg ecosphere and the Returners' message tablet.",
          "zh-CN": "透过莫里斯—索恩虫洞喉部望向647号小宇宙：那里留存着五公斤生态球与归零者留言碑。",
        },
      },
      {
        id: "pu-return",
        label: {
          ru: "Баланс массы",
          en: "Cosmic Mass Ledger",
          "zh-CN": "宇宙质量账本",
        },
        tip: {
          ru: "Измените долю удержанной массы на пульте: лишь несколько лишних процентов решают, сомкнётся ли космос для нового рождения.",
          en: "Adjust withheld mass on the control deck: a sliver of missing matter decides whether the cosmos recollapses or drifts cold.",
          "zh-CN": "在控制台调节截留质量比例：哪怕寥寥几个百分点，也决定大宇宙是重归奇点还是永恒冷寂。",
        },
      },
    ],
  },

  "redemption-time": {
    mood: "elegy",
    greeting: {
      ru: "Время помнит всё, что было утрачено. За десятью измерениями Калаби — Яу и рубежом эонов прощание звучит как начало.",
      en: "Time remembers all that was surrendered. Beyond Calabi–Yau dimensions and conformal aeons, farewell sounds like dawn.",
      "zh-CN": "时间铭记一切曾被交出之物。在卡拉比—丘十维流形与共形世代的尽头，告别亦是新生。",
    },
    hints: [
      {
        id: "rt-cy",
        label: {
          ru: "Свёрнутые измерения",
          en: "Compact Dimensions",
          "zh-CN": "紧致化维度",
        },
        tip: {
          ru: "Исследуйте многообразие Калаби — Яу и сравните его со схемой компактификации: скрытые измерения определяют законы физики.",
          en: "Inspect the Calabi–Yau manifold alongside compactification: curled-up geometry sets the laws of low-energy physics.",
          "zh-CN": "观察卡拉比—丘流形与维度紧致化：蜷缩在微观尺度的几何，决定了宏观宇宙的物理定律。",
        },
      },
      {
        id: "rt-ccc",
        label: {
          ru: "Эоны и возвращение",
          en: "Conformal Aeons",
          "zh-CN": "共形世代轮回",
        },
        tip: {
          ru: "Проведите шкалу эонов до конформного сброса энтропии: конец пустой Вселенной становится новой точкой отсчёта.",
          en: "Advance the aeon slider to the conformal entropy reset: the cold end of one universe seeds the birth of the next.",
          "zh-CN": "推动世代滑块至共形熵重置之处：一个空寂宇宙的终结，正孕育着下一纪元的曙光。",
        },
      },
    ],
  },
};
