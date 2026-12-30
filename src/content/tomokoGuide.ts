import {
  useObservatoryStore,
  type ActId,
  type Locale,
  type ObservatoryState,
  type SolarEra,
  type SolarFramePreset,
  type SurfaceAimTarget,
} from "../state/observatoryStore";

export type TomokoMood = "tea-ceremony" | "warning" | "elegy" | "cosmos";

export type TomokoHintAction =
  | { kind: "solarTimeline"; years: number; era: SolarEra; body: string }
  | { kind: "solarFrame"; preset: SolarFramePreset }
  | { kind: "lightPulse" }
  | { kind: "patch"; values: Partial<ObservatoryState> }
  | { kind: "aimSurface"; target: SurfaceAimTarget }
  | { kind: "cycleDropletScenario" }
  | { kind: "togglePhotoidMode" };

interface TomokoHint {
  id: string;
  label: Record<Locale, string>;
  tip: Record<Locale, string>;
  action?: TomokoHintAction;
}

export interface TomokoActGuide {
  mood: TomokoMood;
  greeting: Record<Locale, string>;
  hints: [TomokoHint, TomokoHint];
}

export function runTomokoHintAction(action: TomokoHintAction): void {
  const store = useObservatoryStore.getState();
  switch (action.kind) {
    case "solarTimeline":
      store.setSolarTimeline(action.years, action.era, action.body);
      store.requestFlyToSelected();
      break;
    case "solarFrame":
      store.requestSolarFrame(action.preset);
      break;
    case "lightPulse":
      store.patch({ lightPulseActive: true, lightPulseHours: 0.05 });
      break;
    case "patch":
      store.patch(action.values);
      break;
    case "aimSurface":
      store.requestSurfaceAim(action.target);
      break;
    case "cycleDropletScenario": {
      const next =
        store.dropletScenario === "battle"
          ? "swordholder"
          : store.dropletScenario === "swordholder"
            ? "inspect"
            : "battle";
      store.patch({ dropletView: "exterior", dropletScenario: next });
      break;
    }
    case "togglePhotoidMode":
      store.patch({
        photoidMode: store.photoidMode === "strike" ? "dilation" : "strike",
      });
      break;
  }
}

export { TOMOKO_UI } from "./tomokoUiStrings";

export const TOMOKO_ACT_GUIDES: Record<ActId, TomokoActGuide> = {
  "red-coast": {
    mood: "tea-ceremony",
    greeting: {
      ru: "Сигнал «Красного берега» ушёл через Солнце со скоростью света. До Проксимы Центавра, ближайшей звезды, ему идти больше четырёх лет.",
      en: "The Red Coast signal left via the Sun at light speed. Reaching Proxima Centauri still takes over four years.",
      "zh-CN": "红岸信号借太阳放大后以光速离去，抵达比邻星仍需四年多。",
    },
    hints: [
      {
        id: "rc-eras",
        label: {
          ru: "Послать сигнал",
          en: "Transmit signal",
          "zh-CN": "发射信号",
        },
        tip: {
          ru: "Нажмите «Послать сигнал», чтобы увидеть световой фронт и орбитальные метки. Так работала база «Красный берег» на Радарном пике в Большом Хингане: антенна 25 МВт, 1971 год — Е Вэньцзе шлёт вызов через солнечное энергозеркало, 1979-й — ответ «Не отвечай!».",
          en: "Press “Transmit signal” to reveal the light front and orbital markers. This mirrors Red Coast Base on Radar Peak in the Greater Khingan: a 25 MW antenna, 1971 — Ye Wenjie's call via the solar energy-mirror conjecture, 1979 — the “Do not answer!” reply.",
          "zh-CN": "点击“发射信号”即可显示光波前沿与轨道标记。这正是大兴安岭雷达峰红岸基地的工作方式：25 兆瓦天线，1971 年叶文洁借太阳能量镜面猜想发出呼唤，1979 年收到“不要回答！”的警告。",
        },
        action: { kind: "lightPulse" },
      },
      {
        id: "rc-sun",
        label: {
          ru: "Пульт → Вся система",
          en: "Controls → Full system",
          "zh-CN": "控制台 → 全太阳系",
        },
        tip: {
          ru: "Откройте «Пульт» и выберите «Вся система», чтобы охватить все планеты до Нептуна и «Вояджера-1».",
          en: "Open “Controls” and choose “Full” to frame every planet out to Neptune and Voyager 1.",
          "zh-CN": "打开“控制台”并选择“全太阳系”，纵览从内行星到海王星与旅行者1号的完整尺度。",
        },
        action: { kind: "solarFrame", preset: "full" },
      },
    ],
  },
  "three-suns": {
    mood: "warning",
    greeting: {
      ru: "Три сопоставимые звезды не держат периодических орбит. Крошечное возмущение полностью меняет исход.",
      en: "Three comparable stars do not hold periodic orbits. A tiny perturbation rewrites their future.",
      "zh-CN": "三颗质量相近的恒星无法维持稳定周期轨道，微小扰动即可改写命运。",
    },
    hints: [
      {
        id: "ts-chaos",
        label: {
          ru: "Тень хаоса",
          en: "Chaos shadow",
          "zh-CN": "混沌分岔",
        },
        tip: {
          ru: "Сдвиг двойника на доли процента разводит траектории за несколько витков: таков горизонт Ляпунова. Каноническая родина трисоляриан — тройная Альфа Центавра (~4,37 св. года); реальная ближайшая звезда — Проксима (4,2465 св. года), а пара AB иерархична и устойчива.",
          en: "A tiny twin offset separates both trajectories within a few orbits: that is the Lyapunov horizon. The canon Trisolaran home is the Alpha Centauri triple (~4.37 ly); the real nearest star is Proxima (4.2465 ly), while the AB pair is hierarchical and stable.",
          "zh-CN": "将影子系统偏移微小数额，数圈之内轨迹就会彻底分叉。原著三体人的家园是半人马座α三星系统（约 4.37 光年）；真实最近恒星是比邻星（4.2465 光年），AB 双星则呈稳定层级结构。",
        },
        action: { kind: "patch", values: { perturbationVx: 0.012 } },
      },
      {
        id: "ts-choreo",
        label: {
          ru: "Восьмёрка 2000",
          en: "Figure-8 orbit",
          "zh-CN": "八字形轨道",
        },
        tip: {
          ru: "Редкие хореографии вроде «Восьмёрки» возможны математически, но разрушаются любым внешним толчком.",
          en: "Choreographies like the Figure-8 exist on paper, yet any external perturbation breaks them.",
          "zh-CN": "八字形等周期解在数学上存在，却经不起任何外界微扰。",
        },
        action: { kind: "patch", values: { triplePreset: "figure-eight" } },
      },
    ],
  },
  "surface-sky": {
    mood: "tea-ceremony",
    greeting: {
      ru: "Внизу пустыня Трисоляриса и колоннада маятников. Когда светила выстраиваются в ряд, начинается Эра Хаоса.",
      en: "Below lie the desert of Trisolaris and its pendulum colonnade. When the three suns align, a Chaotic Era begins.",
      "zh-CN": "下方是三体世界的荒漠与巨摆柱廊。当三颗太阳连成一线时，乱纪元就开始了。",
    },
    hints: [
      {
        id: "ss-alley",
        label: {
          ru: "Аллея маятников",
          en: "Pendulum Alley",
          "zh-CN": "巨摆大道",
        },
        tip: {
          ru: "Каменные порталы держат тяжёлые маятники перед пирамидой. В хаотические эпохи приливная тяга сбивает их ритм; сизигия трёх солнц рвёт кору суммарной тягой. Цивилизация выживает дегидратацией: тела сушат в склады и оживляют водой в Стабильную эру.",
          en: "Stone portals hold heavy pendulums before the pyramid. Tidal pull disturbs their swing during Chaotic Eras, and Triple-Sun Syzygy tears the crust with combined pull. Civilization survives by dehydration: bodies are dried into storehouses and rehydrated when a Stable Era returns.",
          "zh-CN": "石柱门廊悬着巨型铁摆，乱纪元潮汐力会扰乱摆动节律；三日连珠的叠加引力可撕扯地壳。文明靠脱水存续：身体晒成干皮存入仓库，恒纪元来临再浸水复活。",
        },
        action: { kind: "aimSurface", target: "colonnade" },
      },
      {
        id: "ss-syzygy",
        label: {
          ru: "Навести на солнце",
          en: "Track dominant sun",
          "zh-CN": "追踪恒星",
        },
        tip: {
          ru: "Угловой размер звезды в небе зависит от расстояния, а поток тепла растёт обратно квадрату дистанции. Именно над этой пустыней Трисолярис развернул протон из 11D в 2D, собирая софон.",
          en: "A star's apparent disc scales inversely with distance, while thermal flux climbs as the inverse square. Above this desert Trisolaris unfolded a proton from 11D to 2D to etch the first Sophon.",
          "zh-CN": "恒星视直径随距离反比变化，热流按距离平方反比急剧攀升。正是在这片荒漠上空，三体人将质子从十一维展开为二维，蚀刻出第一枚智子。",
        },
        action: { kind: "aimSurface", target: "sun-0" },
      },
    ],
  },
  "droplet-qcd": {
    mood: "warning",
    greeting: {
      ru: "Три с половиной метра зеркальной оболочки сильного взаимодействия против двух тысяч кораблей земного флота.",
      en: "Three and a half meters of strong-interaction mirror hull against two thousand warships of Earth's fleet.",
      "zh-CN": "三点五米长的强互作用力镜面水滴，正面对两千艘人类战舰。",
    },
    hints: [
      {
        id: "dq-scenarios",
        label: {
          ru: "Сменить сценарий",
          en: "Switch scenario",
          "zh-CN": "切换场景",
        },
        tip: {
          ru: "Переключайтесь между боем у Юпитера (где «Естественный отбор» уходит на «Вперёд IV», открывая Битву во Тьме пяти уцелевших кораблей), ударом по антеннам Держателя меча и осмотром Капли вблизи. Прямоугольная парадная матрица 2 000 кораблей Азиатского, Европейского и Североамериканского флотов гибнет за ~30 минут: Капля пробивает реакторы на ~30 км/с (эталон 1 т на 0,1 c — 108,2 Мт ТНТ). С «Голубым пространством» (Чу Янь) уходит «Бронзовый век» с прощальным «Не возвращайтесь».",
          en: "Cycle between the Doomsday Battle near Jupiter (where Natural Selection breaks free at Ahead Four toward the Battle of Darkness), the Swordholder relay strike, and 3.5 m close inspection. The rectangular parade matrix of 2,000 ships of the Asian, European & North American Fleets dies in ~30 minutes: the Droplet punctures reactors at ~30 km/s (the 1 t at 0.1 c benchmark = 108.2 Mt TNT). Bronze Age escapes with Blue Space (Chu Yan), leaving the farewell “Do not return.”",
          "zh-CN": "可在木星末日战役（“自然选择号”前进四突围，拉开五艘幸存战舰黑暗战役序幕）、执剑人引力波天线袭击与3.5米近距检视间切换。亚洲、欧洲、北美三大舰队两千艘战舰排成矩形检阅阵列，约 30 分钟内被水滴以约 30 km/s 逐一击穿反应堆（1 吨 0.1 c 撞击基准 = 108.2 兆吨 TNT）。“青铜时代号”随“蓝色空间号”（褚岩）出逃，留下“不要回来”的告别电文。",
        },
        action: { kind: "cycleDropletScenario" },
      },
      {
        id: "dq-pasta",
        label: {
          ru: "Ядерная паста",
          en: "Nuclear pasta",
          "zh-CN": "核面食相",
        },
        tip: {
          ru: "В коре нейтронной звезды конкуренция сильного притяжения и кулоновского отталкивания рождает фазы ядерной пасты.",
          en: "Inside a neutron star crust, strong attraction and Coulomb repulsion sculpt nuclear pasta phases.",
          "zh-CN": "中子星壳层内强核力与库仑斥力竞争，形成团块、意面与千层面状核物质。",
        },
        action: { kind: "patch", values: { dropletView: "pasta" } },
      },
    ],
  },
  "dark-forest": {
    mood: "warning",
    greeting: {
      ru: "Перед вами 18 657 реальных звёзд из каталога Gaia DR3. Синяя сфера показывает, куда уже долетели земные радиоволны.",
      en: "Around you are 18,657 real stars from Gaia DR3. The blue shell marks how far Earth's radio broadcasts have reached.",
      "zh-CN": "眼前是盖亚 DR3 的 18,657 颗真实恒星，蓝色球壳标出地球无线电波的传播边界。",
    },
    hints: [
      {
        id: "df-spell",
        label: {
          ru: "Заклятие 187J3X1",
          en: "187J3X1 spell",
          "zh-CN": "187J3X1 咒语",
        },
        tip: {
          ru: "В «Тёмном лесе» Ло Цзи передал координаты 187J3X1 около 2015 года. На Земле гибель звезды увидели примерно 150 лет спустя, около 2165 года. При расстоянии 49,5 св. лет сигнал и ответный свет могли проделать путь туда и обратно не раньше 2114 года.",
          en: "In The Dark Forest, Luo Ji broadcast the coordinates of 187J3X1 around 2015 CE. Earth saw the star’s destruction about 150 years later, around 2165 CE. At 49.5 ly, the earliest possible return of light from the strike was 2114 CE.",
          "zh-CN": "在《黑暗森林》中，罗辑于公元2015年左右广播了187J3X1的坐标。约150年后，也就是公元2165年左右，地球上的人们观测到这颗恒星的毁灭。按49.5光年的距离计算，广播信号去程与毁灭之光回程共需至少99年，最早可在公元2114年观测到。",
        },
        action: { kind: "patch", values: { radioYear: 2165 } },
      },
      {
        id: "df-stars",
        label: {
          ru: "Проксима Центавра",
          en: "Proxima Centauri",
          "zh-CN": "比邻星",
        },
        tip: {
          ru: "Нажмите на любую звезду-ориентир, чтобы увидеть её спектральный класс, расстояние и реальный параллакс. Gaia DR3 — астрометрический каталог, а не радиообзор техносигнатур; поиск радиосигналов ведут отдельные обзоры вроде Breakthrough Listen. Софоны следят за Землёй, но теорема о запрете сверхсветовой связи запрещает им мгновенную передачу: запутанность не переносит сообщение. «Гравитация» Держателя меча — 50-метровый цилиндр из вырожденной материи, мощнее шести наземных ГВ-площадок, с мёртвой рукой трансляции.",
          en: "Select any landmark star to inspect its spectral class, distance, and Gaia parallax. Gaia DR3 is an astrometric catalog, not a radio technosignature survey; radio searches run separately (Breakthrough Listen). Sophons watch Earth, yet the no-communication theorem forbids instant messaging: entanglement carries no signal. The Swordholder's Gravity is a 50 m degenerate-matter cylinder, outpowering six terrestrial GW sites, with a broadcast dead-man switch.",
          "zh-CN": "点选任意地标恒星，即可查看其光谱型、真实距离与盖亚视差。Gaia DR3 是天体测量星表而非射电技术特征巡天；射电搜寻由“突破聆听”等独立项目承担。智子监视地球，但不可通信定理禁止其瞬时传信：纠缠本身不携带信号。执剑人的“万有引力号”是 50 米简并态物质圆柱天线，功率超过六座地面引力波站，并配有广播死手开关。",
        },
        action: { kind: "patch", values: { selectedLandmarkId: "proxima-cen" } },
      },
    ],
  },
  "photoid-time": {
    mood: "elegy",
    greeting: {
      ru: "Компактный фотоид астероидной массы на релятивистской скорости несёт энергию взрыва звезды. Рядом с горизонтом чёрной дыры время почти замирает.",
      en: "A compact asteroid-mass photoid near light speed carries enough energy to unbind a star. Near a black hole horizon, clocks crawl.",
      "zh-CN": "小行星质量的致密光粒以近光速飞驰，足以击碎恒星；而在黑洞视界旁，时间近乎停滞。",
    },
    hints: [
      {
        id: "pt-strike",
        label: {
          ru: "Чёрная дыра",
          en: "Black hole clock",
          "zh-CN": "黑洞钟慢",
        },
        tip: {
          ru: "Переключите сцену между ударом фотоида по звезде и замедлением времени у вращающейся чёрной дыры.",
          en: "Toggle between the relativistic photoid strike and gravitational time dilation near a spinning black hole.",
          "zh-CN": "可在光粒击碎恒星与旋转黑洞旁的引力时间膨胀之间切换。",
        },
        action: { kind: "togglePhotoidMode" },
      },
      {
        id: "pt-nines",
        label: {
          ru: "Разрушить звезду",
          en: "Unbind star",
          "zh-CN": "击碎恒星",
        },
        tip: {
          ru: "Каждая новая девятка после запятой в скорости умножает фактор Лоренца и кинетическую энергию более чем втрое. Та же импульсная логика питала проект «Лестница»: мозг Юнь Тяньмина с радиационным парусом разгоняли цепочкой ядерных бомб, а обрыв троса лишил зонд торможения и увёл его к флоту Трисоляриса.",
          en: "Each extra nine in velocity multiplies the Lorentz factor and kinetic energy by more than three. The same pulse logic drove the Staircase Project: Yun Tianming's brain behind a radiation sail, pushed by a sequence of nuclear bombs — a snapped cable left the probe unable to brake and adrift into the Trisolaran fleet.",
          "zh-CN": "速度小数点后每多一个九，洛伦兹因子与动能都会增长三倍以上。同一脉冲逻辑驱动了阶梯计划：云天明的大脑搭载辐射帆，由一连串核弹接力推进；缆索断裂使探测器无法减速，漂入三体舰队。",
        },
        action: { kind: "patch", values: { photoidMode: "strike", photoidSpeedNines: 14 } },
      },
    ],
  },
  "geometry-cosmos": {
    mood: "cosmos",
    greeting: {
      ru: "Геометрия пространства задаёт судьбу Вселенной и предел скорости света. След двигателя кривизны снижает этот предел навсегда.",
      en: "Spacetime curvature sets both cosmic geometry and the speed of light. A curvature drive wake lowers that limit permanently.",
      "zh-CN": "空间曲率决定宇宙几何与光速上限，曲率引擎尾迹则会永久压低局部光速。",
    },
    hints: [
      {
        id: "gc-warp",
        label: {
          ru: "Пузырь 2024",
          en: "Warp bubble 2024",
          "zh-CN": "2024曲速泡",
        },
        tip: {
          ru: "Корабль «Звёздное кольцо» летит внутри метрики пузыря, оставляя за кормой след линии смерти (c′ = 0) — разгадку сказок Юнь Тяньмина о мыльной лодочке и чёрном зонте. Чёрный домен — не линия смерти: c′ = 16,7 км/с (третья космическая) раздувает шварцшильдовский радиус Солнца до ~6,4 а.е. и α в ~18 000 раз — система-убежище, откуда не выйти. 64 города Эры бункеров (Азия-1, Европа-2, Северная Америка-1, «Звёздное кольцо» Уэйда) прятались в тенях газовых гигантов.",
          en: "Starship Halo rides a warp metric bubble, leaving a death-line wake (c′ = 0) astern — Yun Tianming's Soap Boat and Black Umbrella fairy-tale clues. The Black Domain is not the death line: c′ = 16.7 km/s (third cosmic velocity) inflates the Sun's Schwarzschild radius to ~6.4 AU and α ~18,000-fold — an inescapable refuge. The Bunker Era's 64 cities (Asia-1, Europe-2, North America-1, Wade's Halo City) hid in gas-giant shadows.",
          "zh-CN": "星环号在曲速泡度规内航行，舰尾拖出 c′ = 0 的死线航迹——这正是云天明童话中“无水肥皂小船”与“黑伞”的物理谜底。黑域不是死线：c′ = 16.7 km/s（第三宇宙速度）使太阳史瓦西半径膨胀到约 6.4 天文单位、精细结构常数放大约 18,000 倍——无法逃离的庇护所。掩体纪元的 64 座太空城（亚洲一号、欧洲二号、北美一号、韦德的星环城）藏身气态巨行星的阴影。",
        },
        action: { kind: "patch", values: { warpMode: true } },
      },
      {
        id: "gc-cosmo",
        label: {
          ru: "Замкнутая сфера K=+1",
          en: "Closed sphere K=+1",
          "zh-CN": "闭合球面 K=+1",
        },
        tip: {
          ru: "При положительной кривизне K = +1 геодезическая сетка сворачивается в сферу, а сумма углов треугольника превышает 180°.",
          en: "At positive curvature K = +1, the geodesic grid closes into a sphere and triangle angles exceed 180°.",
          "zh-CN": "正曲率 K = +1 时，测地网格闭合为球面，三角形内角和超过180°。",
        },
        action: { kind: "patch", values: { warpMode: false, curvatureK: 1 } },
      },
    ],
  },
  dimensions: {
    mood: "elegy",
    greeting: {
      ru: "Для наблюдателя в четвёртом измерении закрытый сейф открыт насквозь. Двумерная фольга сворачивает объём в плоскую картину.",
      en: "From a fourth dimension, a sealed vault lies wide open. A dual-vector foil collapses volume into a flat canvas.",
      "zh-CN": "从四维视角看，封闭保险库毫无遮挡；而二向箔则将立体空间塌缩为平面画卷。",
    },
    hints: [
      {
        id: "dm-4d",
        label: {
          ru: "Засада на Каплю",
          en: "4D Droplet vault",
          "zh-CN": "四维水滴解剖",
        },
        tip: {
          ru: "Срез четвёртой координаты w открывает внутренность Капли без единого пробоя её трёхмерной брони — «Голубое пространство» наносит удар внутри пересыхающей 4D-лужи «Гробницы»: 4D-океан мелеет, Кольцо-«магическое кольцо» мертво, и окно в четвёртую ось закрывается навсегда.",
          en: "Sweeping the fourth coordinate w exposes the Droplet's interior without breaching its 3D shell — Blue Space strikes inside the 4D Tomb's evaporating puddle: the four-dimensional ocean is drying out, the magic Ring lies dead, and the window into the fourth axis closes forever.",
          "zh-CN": "滑动第四维坐标 w，无需击穿三维外壳即可直达水滴内部——“蓝色空间号”在正在干涸的四维“墓地”水洼中完成伏击：四维海洋正在枯竭，魔戒已然死寂，通往第四维的窗口永远关闭。",
        },
        action: { kind: "patch", values: { dimMode: "slice4d", dimObject: "vault4d" } },
      },
      {
        id: "dm-foil",
        label: {
          ru: "Двумерная фольга",
          en: "2D Foil collapse",
          "zh-CN": "二向箔降维",
        },
        tip: {
          ru: "Увидев тень бункеров за Юпитером, Певец бросает двумерную фольгу вместо фотоида — не первым оружием, а ответом на защиту: планеты втягиваются в картину «Игольного ушка», пока «Звёздное кольцо» уходит на скорости света. Ло Цзи остаётся хранителем музея человечества на Плутоне и отказывается улетать.",
          en: "Seeing humanity's Jupiter shadow bunkers defeat a photoid, Singer tosses a Dual-Vector Foil instead — a response to the defense, not his first weapon: planets fold into Needle-Eye's flat painting while Halo escapes at light speed. Luo Ji remains custodian of humanity's Pluto museum and refuses to leave.",
          "zh-CN": "歌者察觉木星背光掩体可挡光粒，遂随手掷出二向箔——是对防御的回应而非首选武器：行星坠入“针眼画师”的二维画卷，唯独星环号以光速越过逃逸边界。罗辑留守冥王星人类文明博物馆，拒绝离开。",
        },
        action: { kind: "patch", values: { dimMode: "flatten2d" } },
      },
    ],
  },
  "pocket-universe": {
    mood: "tea-ceremony",
    greeting: {
      ru: "Вселенная № 647: около одного кубического километра — поля, ручей, скромный сельский дом, искусственное солнце и врата в большой космос. Возвращатели ждут возврата массы.",
      en: "Universe 647: roughly one cubic kilometer — farmland, brook, modest rural farmhouse, miniature sun, and a door back to the Great Universe. The Returners await the mass.",
      "zh-CN": "647号小宇宙：约一立方公里——农田、小溪、乡间农舍、微型太阳与通往大宇宙的门。归零者正等待质量归还。",
    },
    hints: [
      {
        id: "pu-gate",
        label: {
          ru: "Закрыть убежище",
          en: "Keep mass sealed",
          "zh-CN": "封闭小宇宙",
        },
        tip: {
          ru: "Если удержать массу внутри 647-й, большой Вселенной может не хватить плотности для нового сжатия: каждая удержанная тонна голосует против Ω ≥ 1 и замкнутого перерождения. Даже ~5 кг × миллиарды карманных вселенных — уже угроза балансу.",
          en: "Keeping mass locked inside 647 leaves the parent universe short of the critical density to recollapse: every withheld tonne votes against Ω ≥ 1 and closed rebirth. Even ~5 kg × billions of pocket universes already threatens the balance.",
          "zh-CN": "若将质量留在647号内，大宇宙或许会因密度不足而永远膨胀下去：每一吨滞留质量都在反对 Ω ≥ 1 的闭合重生。哪怕约 5 公斤 × 数十亿个小宇宙，也足以威胁这一平衡。",
        },
        action: { kind: "patch", values: { pocketMassWithdrawnPct: 32 } },
      },
      {
        id: "pu-mass",
        label: {
          ru: "Вернуть массу",
          en: "Return the mass",
          "zh-CN": "归还质量",
        },
        tip: {
          ru: "Чэн Синь возвращает вещество через врата, восстанавливая критический баланс Ω, — но оставляет ~5-килограммовую экосферу с водой и золотой рыбкой как память о мире 647. Умножьте эти 5 кг на миллиарды карманных вселенных: и большой космос может не дотянуть плотность до Ω ≥ 1.",
          en: "Cheng Xin returns matter through the gate, restoring the critical Ω balance — yet keeps the ~5 kg ecosphere with water and a goldfish as a memory of world 647. Multiply those 5 kg by billions of pocket universes: the Great Universe may fall short of Ω ≥ 1.",
          "zh-CN": "程心将质量送回大宇宙以恢复临界密度 Ω——却留下约 5 公斤、盛着清水与金鱼的生态球作为对 647 号世界的纪念。把这 5 公斤乘以数十亿个小宇宙：大宇宙可能就凑不齐 Ω ≥ 1 的闭合密度。",
        },
        action: { kind: "patch", values: { pocketMassWithdrawnPct: 0 } },
      },
    ],
  },
  "redemption-time": {
    mood: "cosmos",
    greeting: {
      ru: "Шесть скрытых измерений свёрнуты в многообразие Калаби — Яу. На рубеже эонов время обнуляется и цикл начинается снова.",
      en: "Six hidden dimensions fold into a Calabi-Yau manifold. At the aeon boundary, conformal time resets the cycle.",
      "zh-CN": "六个额外维卷曲于卡拉比—丘流形之中；纪元尽头，共形时间重启轮回。",
    },
    hints: [
      {
        id: "rt-cy",
        label: {
          ru: "Квинтика Калаби-Яу",
          en: "Calabi-Yau quintic",
          "zh-CN": "卡拉比-丘五次面",
        },
        tip: {
          ru: "Двумерный срез квинтики Ферма показывает геометрию шести компактных измерений теории струн — научный мост к 10D-образу авторизованного продолжения Баошу «Возрождение времени» (Книга IV, вне трилогии Лю Цысиня). Эпилог самой трилогии — другое: Голубая планета у DX3906 и карманная вселенная № 647, куда Чэн Синь и Гуань Ифань входят через врата.",
          en: "This 2D slice of the Fermat quintic visualizes the six compactified dimensions of string theory — linked here to Baoshu's authorized Book IV sequel The Redemption of Time (outside Liu Cixin's trilogy). The trilogy's own epilogue is distinct: Planet Blue at DX3906 and pocket Universe 647, entered through the gate by Cheng Xin and Guan Yifan.",
          "zh-CN": "费马五次曲面的二维切片展示了弦论中六个紧致化维度的几何形态，用以对照宝树授权续作《观想之宙》（独立于刘慈欣三部曲原著）的十维意象。三部曲自身的尾声则是另一回事：DX3906 的蓝星，以及程心与关一帆穿门而入的 647 号小宇宙。",
        },
        action: { kind: "patch", values: { act10View: "calabi-yau" } },
      },
      {
        id: "rt-ccc",
        label: {
          ru: "Конформные эоны",
          en: "Conformal aeons",
          "zh-CN": "共形循环纪元",
        },
        tip: {
          ru: "В гипотезе CCC Пенроуза остывший эон без массивных частиц конформно стыкуется с новым Большим взрывом — научная параллель к финалу романа Баошу (Книга IV, вне трилогии).",
          en: "In Penrose's CCC hypothesis, a cold massless aeon rescales conformally into the Big Bang of the next — paired here as a scientific parallel to Baoshu's Book IV sequel.",
          "zh-CN": "在彭罗斯共形循环宇宙学（CCC）假说中，无质量冷寂纪元可平滑衔接为下一场大爆炸——作为宝树续作《观想之宙》终章的科学对照。",
        },
        action: { kind: "patch", values: { act10View: "ccc-aeons", cccProgress: 0.92 } },
      },
    ],
  },
};
