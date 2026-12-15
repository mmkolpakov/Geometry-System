import type { ActId, Locale } from "../state/observatoryStore";
import {
  DROPLET_QCD_ACT,
  PHOTOID_TIME_ACT,
  POCKET_UNIVERSE_ACT,
  REDEMPTION_TIME_ACT,
} from "./sagaActsExtra";

export type LText = Record<Locale, string>;

export interface CitationRef {
  label: string;
  url: string;
  year: string;
}

export interface ObservatoryActSpec {
  id: ActId;
  index: string;
  book: 1 | 2 | 3 | 4;
  epistemic: "verified" | "frontier-2026" | "fiction-bridge" | "book4-bridge";
  shortNav: LText;
  title: LText;
  storyMotif: {
    cosmos: LText;
    book1: LText;
    trilogy: LText;
    redemption: LText;
  };
  l1: {
    hook: LText;
    copy: LText;
    tryAction: LText;
  };
  l2: {
    copy: LText;
    equations: readonly string[];
  };
  l3: {
    copy: LText;
    equations: readonly string[];
    citations: readonly CitationRef[];
  };
}

const CORE_ACTS: Record<
  "red-coast" | "three-suns" | "surface-sky" | "dark-forest" | "geometry-cosmos" | "dimensions",
  ObservatoryActSpec
> = {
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
    storyMotif: {
      cosmos: {
        ru: "Реальные эфемериды VSOP87 и зонды Вояджер-1/2 (JPL Horizons, 14.12.2026).",
        en: "Live VSOP87 planetary ephemerides & Voyager 1/2 real positions (JPL Horizons, Dec 14, 2026).",
        "zh-CN": "实时 VSOP87 行星历表与旅行者1/2号真实位置（JPL Horizons，2026年12月14日）。",
      },
      book1: {
        ru: "База «Красный берег» (1971): Е Вэньцзе направляет сигнал через Солнце — и спустя 8 лет (1979) приходит предупреждение с Альфы Центавра.",
        en: "Red Coast Base (1971): Ye Wenjie bounces a signal off the Sun — and 8 years later (1979) the warning returns from Alpha Centauri.",
        "zh-CN": "红岸基地（1971年）：叶文洁借太阳发射信号——8年后（1979年）来自半人马座α的警告抵达地球。",
      },
      trilogy: {
        ru: "Первый сигнал с Земли запускает события на четыре столетия вперёд, хотя даже свету нужны часы, чтобы выйти за пределы Солнечной системы.",
        en: "Earth's first message sets four centuries of conflict in motion — yet even light takes hours just to exit our Solar System.",
        "zh-CN": "地球发出的第一束信号开启了跨越四百年的命运链条——但即便以光速飞行，离开太阳系仍需数小时之久。",
      },
      redemption: {
        ru: "С этого сигнала начинается история, доходящая в четвёртой книге до вопроса о перезапуске Вселенной.",
        en: "From Red Coast's dish stretches the thread connecting humanity's first broadcast to the end of time itself.",
        "zh-CN": "从红岸天线射出的第一道电波，最终串联起延续至时间尽头的全系列命运。",
      },
    },
    l1: {
      hook: {
        ru: "Почему сигнал до «Вояджера-1» летит почти сутки?",
        en: "Why does light take nearly a full day just to reach Voyager 1?",
        "zh-CN": "为什么光飞到“旅行者1号”就要将近一整天？",
      },
      copy: {
        ru: "Свет — самое быстрое, что есть во Вселенной (300 000 км/с). Но космос настолько пуст, что до Солнца луч идёт 8 минут 20 секунд, до Нептуна — 4 часа, а до ближайшей звезды — больше 4 лет.",
        en: "Light is the fastest thing in the Universe (300,000 km/s). Yet space is so vast that light takes 8 min 20 s to reach the Sun, 4 hours to Neptune, and over 4 years to the nearest star.",
        "zh-CN": "光是宇宙中最快的信使（每秒30万公里）。但宇宙空旷得惊人：光从地球到太阳需8分20秒，到海王星需4小时，而到最近的恒星则超过4年。",
      },
      tryAction: {
        ru: "Переключите «1:1» и проследите, как голубая сфера света догоняет планеты и «Вояджер-1».",
        en: "Toggle 1:1 scale and watch the expanding light sphere cross the planets and Voyager 1.",
        "zh-CN": "切换至“1:1 真实尺度”，观察蓝色光球如何依次掠过行星与旅行者1号。",
      },
    },
    l2: {
      copy: {
        ru: "Гелиоцентрические координаты рассчитаны локально по теории VSOP87 (`astronomy-engine`), а позиции Вояджер-1 (172,6 а.е.), Вояджер-2 (144,7 а.е.) и New Horizons (66,3 а.е.) взяты из JPL Horizons на 14 декабря 2026. Поток радиосигнала в свободном пространстве спадает как 1/r².",
        en: "Heliocentric planet vectors are computed locally via VSOP87 (`astronomy-engine`), while Voyager 1 (172.6 AU), Voyager 2 (144.7 AU), and New Horizons (66.3 AU) use real JPL Horizons vectors for Dec 14, 2026. Free-space flux falls as 1/r².",
        "zh-CN": "行星日心坐标由 VSOP87 模型（`astronomy-engine`）本地实时计算，旅行者1号（172.6 AU）、旅行者2号（144.7 AU）与新视野号（66.3 AU）取自2026年12月14日 JPL Horizons 真实矢量。自由空间射电通量按 1/r² 衰减。",
      },
      equations: [
        String.raw`t_{\text{light}} = \frac{r}{c}, \qquad 1\,\text{AU}/c \approx 499.0\,\text{s} \approx 8.32\,\text{min}`,
        String.raw`P_{\text{rx}} = P_{\text{tx}} G_{\text{tx}} G_{\text{rx}} \left(\frac{\lambda}{4\pi r}\right)^2`,
      ],
    },
    l3: {
      copy: {
        ru: "Вымышленный «плазменный радиоусилитель» Солнца из романа не имеет физического механизма в короне, однако в реальной ОТО Солнце действительно работает как колоссальный усилитель — **Солнечная гравитационная линза (SGL)** с фокусом начиная с r_f ≈ 548 а.е. (усиление до 10¹¹). Позиции планет сверены с JPL Horizons DE440.",
        en: "The novel's solar plasma radio amplifier is fictional, yet General Relativity provides a real solar amplifier: the **Solar Gravitational Lens (SGL)** focusing radiation beyond r_f ≈ 548 AU with amplification up to 10¹¹. Ephemerides are benchmarked against JPL Horizons DE440.",
        "zh-CN": "小说中的“太阳等离子体放大器”属虚构设定，但在广义相对论中太阳确实可充当巨型放大器——**太阳引力透镜（SGL）**，焦距始于 r_f ≈ 548 AU，增益可达 10¹¹。星历精度已与 JPL Horizons DE440 核对。",
      },
      equations: [
        String.raw`r_{\text{SGL}} = \frac{R_\odot^2}{2 r_s} = \frac{R_\odot^2 c^2}{4 G M_\odot} \approx 548\,\text{AU}`,
        String.raw`\mu_{\text{SGL}}(\lambda) \approx \frac{4\pi^2 r_s}{\lambda} \sim 10^{11}\;(\text{optical})`,
      ],
      citations: [
        {
          label: "Turyshev et al. — Direct Multipixel Imaging with the Solar Gravitational Lens (arXiv:2002.11871)",
          url: "https://arxiv.org/abs/2002.11871",
          year: "2020",
        },
        {
          label: "NASA/JPL Horizons Ephemeris API (Voyager 1/2 & DE440)",
          url: "https://ssd.jpl.nasa.gov/horizons/",
          year: "2026",
        },
      ],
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
    storyMotif: {
      cosmos: {
        ru: "3D гравитационная динамика в Web Worker: от реальной иерархической Альфы Центавра до хаотического распада.",
        en: "Live 3D N-body dynamics in a Web Worker: from real hierarchical Alpha Centauri to chaotic triple decay.",
        "zh-CN": "Web Worker 中的实时三维 N 体力学：从真实的半人马座α层级三星到非层级混沌衰变。",
      },
      book1: {
        ru: "Цивилизация Трисоляриса раз за разом гибнет, пытаясь вычислить движение трёх солнц, но надёжного календаря не существует.",
        en: "Trisolaris rises and perishes trying to predict the dance of three suns — yet no universal closed-form calendar exists.",
        "zh-CN": "三体文明在毁灭与重生中苦苦推演三颗太阳的运行规律，却始终无法建立永恒的历法。",
      },
      trilogy: {
        ru: "Непредсказуемость родной системы толкает Трисолярис к межзвёздной экспансии — хотя реальная Альфа Центавра устроена устойчивее.",
        en: "The unpredictability of their home suns drives Trisolaris to interstellar expansion — even though real Alpha Centauri is hierarchically stable.",
        "zh-CN": "母星系的不可预测迫使三体舰队远征星海——而真实的半人马座α凭借层级结构反而保持了长期稳定。",
      },
      redemption: {
        ru: "Хаос трёх тел стал первым уроком цивилизации, которой позже предстоит столкнуться с самим пределом времени.",
        en: "Three-body chaos forged a civilization that would eventually confront the very limits of time.",
        "zh-CN": "三体混沌锤炼出这个文明的生存本能，并最终将其推向时间本身的边界。",
      },
    },
    l1: {
      hook: {
        ru: "Закон притяжения простой — почему же траектории невозможно угадать?",
        en: "Gravity follows one simple law — why can't we predict three suns forever?",
        "zh-CN": "万有引力定律如此简洁，为何三颗太阳却无法长期预测？",
      },
      copy: {
        ru: "Две звезды спокойно кружатся по аккуратным овалам. Но стоит добавить третью — и малейший сдвиг скорости на долю миллиметра через несколько оборотов меняет всю картину до неузнаваемости.",
        en: "Two stars orbit cleanly in repeating ovals. Add a third equal star, and changing one star's speed by a hair's breadth completely scrambles the future within a few orbits.",
        "zh-CN": "两颗恒星会沿着优雅的椭圆周而复始。一旦加入第三颗，哪怕初始速度只差毫厘，几圈之后整套系统的命运便会彻底分道扬镳。",
      },
      tryAction: {
        ru: "Включите двойника (Δvₓ) или нажмите «Импульс звезде», чтобы увидеть, как голубая копия системы расходится с оригиналом.",
        en: "Increase twin Δvₓ or click 'Perturb star' and watch the cyan twin system diverge from the original.",
        "zh-CN": "调大孪生微扰 Δvₓ 或点击“微扰恒星”，观察青色孪生系统如何迅速与原系统分离。",
      },
    },
    l2: {
      copy: {
        ru: "Уравнения Ньютона полностью детерминированы, но нелинейное взаимодействие трёх масс приводит к положительному показателю Ляпунова λ > 0: расстояние между близкими траекториями растёт экспоненциально. Сетка внизу показывает ньютонов эффективный потенциал Φ(x, z), а не метрику ОТО.",
        en: "Newton's equations are 100% deterministic, yet three-body coupling yields a positive Lyapunov exponent λ > 0: nearby trajectories diverge exponentially. The wireframe surface shows the Newtonian gravitational potential Φ(x, z), not spacetime curvature.",
        "zh-CN": "牛顿方程完全确定，但三体非线性耦合导致正李雅普诺夫指数 λ > 0，邻近轨线呈指数级分离。下方网格表示牛顿引力势 Φ(x, z)，而非广义相对论时空度规。",
      },
      equations: [
        String.raw`\ddot{\mathbf{r}}_i = -G \sum_{j \neq i} \frac{m_j (\mathbf{r}_i - \mathbf{r}_j)}{\left(|\mathbf{r}_i - \mathbf{r}_j|^2 + \varepsilon^2\right)^{3/2}}`,
        String.raw`|\delta \mathbf{x}(t)| \approx |\delta \mathbf{x}_0|\, e^{\lambda t}`,
      ],
    },
    l3: {
      copy: {
        ru: "**Фронтир 2025–2026:** 1) У реальной **Alpha Centauri A** телескоп JWST/MIRI обнаружил кандидата в газовые гиганты **C1/S1** (*ApJL*, авг. 2025; окна повторных наблюдений 2026), при этом иерархия пары A–B с далёкой Проксимой стабильна. 2) Для неиерархического хаоса **Stone & Leigh (2019), Kol (2021), Ginat & Perets (2024)** построили **аналитическую статистическую теорию** распада через эргодический фазовый объём. Ниже можно сравнить **симплектический Yoshida-4** с **RK4**, увидеть сечение Пуанкаре и прогнать 160 распадов против теплового распределения f(e) = 2e.",
        en: "**2025–2026 Frontier:** (1) JWST/MIRI detected gas-giant candidate **C1/S1** around real **Alpha Centauri A** (*ApJL*, Aug 2025; 2026 re-imaging windows), while the A–B + distant Proxima hierarchy remains long-term stable. (2) For non-hierarchical chaos, **Stone & Leigh (2019), Kol (2021), and Ginat & Perets (2024)** derived closed-form **statistical decay distributions** via ergodic phase-space volume. Toggle **symplectic Yoshida-4 vs RK4**, inspect the live Poincaré section, and run a 160-trial decay ensemble against f(e) = 2e!",
        "zh-CN": "**2025–2026前沿进展：** ① JWST/MIRI 在真实**半人马座α星A**附近发现气态巨行星候选体 **C1/S1**（*ApJL*，2025年8月；2026年复测窗口），A–B 双星与远距比邻星的层级结构长期稳定；② 针对非层级混沌，**Stone & Leigh (2019)、Kol (2021)、Ginat & Perets (2024)** 通过遍历相空间体积给出了衰变结果的**解析统计解**。可在下方实时对比**辛算法 Yoshida-4 与 RK4**的能量漂移、查看庞加莱截面，并运行160次衰变系综对照热分布 f(e) = 2e。",
      },
      equations: [
        String.raw`H(\mathbf{q},\mathbf{p}) = \sum_i \frac{|\mathbf{p}_i|^2}{2m_i} - \sum_{i<j} \frac{G m_i m_j}{|\mathbf{q}_i - \mathbf{q}_j|}`,
        String.raw`f_{\text{thermal}}(e) = 2e \quad (\langle e \rangle = \tfrac{2}{3})`,
        String.raw`\sigma(E,\mathbf{L}) = \int \delta(H-E)\,\delta(\mathbf{L}_{\text{tot}}-\mathbf{L})\,d\Gamma`,
      ],
      citations: [
        {
          label: "Stone & Leigh — A statistical solution to the chaotic, non-hierarchical three-body problem (Nature 576)",
          url: "https://arxiv.org/abs/1909.05272",
          year: "2019",
        },
        {
          label: "Ginat & Perets — Three-body binary formation & statistical mechanics (MNRAS)",
          url: "https://arxiv.org/abs/2402.07980",
          year: "2024",
        },
        {
          label: "Beichman et al. — JWST MIRI Planet Candidate around Alpha Centauri A (ApJL)",
          url: "https://www.nasa.gov/missions/webb/nasas-webb-finds-new-evidence-for-planet-around-closest-solar-twin/",
          year: "2025",
        },
        {
          label: "Šuvakov & Dmitrašinović — Three Classes of Newtonian Three-Body Planar Periodic Orbits (PRL 110)",
          url: "https://arxiv.org/abs/1303.0181",
          year: "2013",
        },
      ],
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
    storyMotif: {
      cosmos: {
        ru: "Реальная геометрия неба с поверхности пробной планеты в живой 3D-системе + радиационный баланс Стефана–Больцмана.",
        en: "Live sky geometry from the test planet's horizon coupled to Stefan–Boltzmann radiative equilibrium.",
        "zh-CN": "基于实时三维轨道的行星地平线天穹，结合斯特藩-玻尔兹曼辐射平衡温度。",
      },
      book1: {
        ru: "«Три летящие звезды!» — наблюдатель на поверхности Трисоляриса видит, как звёзды сжимаются в точки и наступает великий холод, либо заполняют полнеба жаром.",
        en: "'Three Flying Stars!' — an observer on Trisolaris watches the suns shrink into distant points of deep freeze or swell into a scorching sky.",
        "zh-CN": "“三颗飞星！”——站在三体行星表面，恒星远去化为寒夜飞星，或骤然逼近将大地化为火海。",
      },
      trilogy: {
        ru: "Жёсткий климат Эры Хаоса сформировал цивилизацию, готовую к мгновенному обезвоживанию и бескомпромиссному выживанию.",
        en: "Relentless Chaotic Eras forged a civilization built around dehydration and uncompromising survival.",
        "zh-CN": "极端反复的乱纪元塑造了一个以脱水休眠与绝对生存理性为核心的文明。",
      },
      redemption: {
        ru: "В «Возрождении времени» Юнь Тяньмин видит подлинную уязвимость трисоляриан на планете под тремя солнцами.",
        en: "In The Redemption of Time, Yun Tianming confronts the Trisolarans' own fragility beneath this unforgiving triple sky.",
        "zh-CN": "在《观想之宙》中，云天明在这片严酷的三日天穹下第一次窥见三体人真实的脆弱。",
      },
    },
    l1: {
      hook: {
        ru: "Как выглядит небо, когда над головой одновременно три солнца?",
        en: "What does the sky look like when three suns share the horizon?",
        "zh-CN": "当头顶同时挂着三颗太阳时，天空究竟是什么模样？",
      },
      copy: {
        ru: "Чем ближе звезда к планете, тем она больше на небе и тем сильнее греет: расстояние уменьшилось вдвое — поток тепла вырос вчетверо. Если планету уносит далеко в сторону, все три солнца сжимаются в яркие точки, и поверхность быстро остывает.",
        en: "Closer stars look huge and heat the ground intensely: half the distance means 4× the heat! When the planet swings far away, all three suns shrink to bright dots and the world freezes solid.",
        "zh-CN": "恒星越近，在天空中就越大且炙烤越烈：距离减半，热量变为四倍！当行星被甩向远方，三颗太阳缩成“飞星”，大地迅速冰封。",
      },
      tryAction: {
        ru: "Оглядитесь по сторонам мышью и переключите пресет (Хаос ↔ Лагранж) — сравните климат и цвет неба.",
        en: "Look around the horizon with your mouse and switch Chaotic ↔ Lagrange presets to compare sky color and temperature.",
        "zh-CN": "拖动鼠标环视地平线，并切换“混沌三星 ↔ 拉格朗日”，对比天色与温度剧变。",
      },
    },
    l2: {
      copy: {
        ru: "Высота и азимут каждого светила вычисляются в локальной касательной системе вращающейся планеты. Суммарная инсоляция F = Σ Lᵢ / rᵢ² задаёт равновесную температуру T_eq по закону Стефана–Больцмана (альбедо A = 0,3, без учёта парниковой инерции атмосферы).",
        en: "Each star's altitude, azimuth, and angular radius are transformed into the spinning planet's local tangent frame. Combined irradiance F = Σ Lᵢ / rᵢ² drives Stefan–Boltzmann equilibrium temperature T_eq (albedo A = 0.3, neglecting atmospheric thermal inertia).",
        "zh-CN": "每颗恒星的地平高度、方位角与视半径实时转换至自转行星的局地切平面。总辐照度 F = Σ Lᵢ / rᵢ² 按斯特藩-玻尔兹曼定律决定平衡温度 T_eq（反照率 A = 0.3，忽略大气热惯性）。",
      },
      equations: [
        String.raw`F(t) = \sum_{i=1}^{3} \frac{L_i}{4\pi\,|\mathbf{r}_p(t)-\mathbf{r}_i(t)|^2}`,
        String.raw`T_{\text{eq}}(t) = \left(\frac{(1-A)\,F(t)}{4\sigma}\right)^{1/4}`,
      ],
    },
    l3: {
      copy: {
        ru: "В реальной экзопланетной климатологии (Kopparapu et al.; циркумбинарные миры Kepler-16b/47) тепловая инерция океанов и карбонатно-силикатный цикл сглаживают короткие пики F(t), но вековые хаотические выбросы в неиерархических тройках выводят планету за пределы границы парникового разгона (runaway greenhouse, F ≳ 1.1 S_⊕) и снежного кома (snowball Earth, F ≲ 0.35 S_⊕).",
        en: "In real exoplanet climatology (Kopparapu et al.; circumbinary Kepler-16b/47), ocean thermal inertia buffers short flux spikes, yet secular excursions in non-hierarchical triples rapidly push planets past the runaway greenhouse (~1.1 S_⊕) and snowball-glaciation (~0.35 S_⊕) boundaries.",
        "zh-CN": "在真实的系外行星气候学（Kopparapu 等；开普勒环双星行星）中，海洋热惯性可缓冲短期通量尖峰，但非层级三体中的长期偏心率剧变会迅速将行星推过失控温室（≳1.1 S_⊕）或雪球冰封（≲0.35 S_⊕）边界。",
      },
      equations: [
        String.raw`C_{\text{surf}}\frac{dT}{dt} = \frac{1-A(T)}{4}F(t) - \varepsilon(T)\sigma T^4`,
      ],
      citations: [
        {
          label: "Kopparapu et al. — Habitable Zones around Main-Sequence Stars (ApJ 765)",
          url: "https://arxiv.org/abs/1301.6674",
          year: "2013",
        },
        {
          label: "NASA Exoplanet Archive — Proxima Centauri b & d Parameters",
          url: "https://exoplanetarchive.ipac.caltech.edu/",
          year: "2026",
        },
      ],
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
    storyMotif: {
      cosmos: {
        ru: "18 657 реальных 3D-звёзд из каталога Gaia + 207 подтверждённых экзопланет в радиусе 50 св. лет (NASA Exoplanet Archive).",
        en: "18,657 real 3D stars from Gaia + 207 confirmed exoplanets within 50 ly (NASA Exoplanet Archive).",
        "zh-CN": "来自盖亚星表的 18,657 颗真实三维恒星 + 50光年内 207 颗已确认系外行星（NASA 系外行星档案馆）。",
      },
      book1: {
        ru: "4,37 светового года до Альфы Центавра — и предупреждение «Не отвечайте!», летящее сквозь реальный звёздный лес вокруг Солнца.",
        en: "4.37 light-years to Alpha Centauri — and the 'Do not answer!' warning crossing the real stellar neighborhood around our Sun.",
        "zh-CN": "4.37光年外的半人马座α，以及穿越真实恒星森林抵达地球的警告：“不要回答！”",
      },
      trilogy: {
        ru: "Ло Цзи проверяет гипотезу Тёмного леса на звезде в 50 световых годах, а софоны пытаются обойти ограничение скорости света.",
        en: "Luo Ji tests the Dark Forest hypothesis on a star 50 light-years away, while sophons attempt to bypass light-speed isolation.",
        "zh-CN": "罗辑向50光年外施放“咒语”验证黑暗森林假说，而智子则试图绕开光速隔离。",
      },
      redemption: {
        ru: "В «Возрождении времени» Тёмный лес переосмысляется как тень гораздо более древнего космологического конфликта.",
        en: "In The Redemption of Time, the Dark Forest is reframed as collateral fallout from an even older cosmological struggle.",
        "zh-CN": "在《观想之宙》中，黑暗森林被重新诠释为更古老宇宙冲突投下的阴影。",
      },
    },
    l1: {
      hook: {
        ru: "До каких настоящих звёзд уже долетели радиопередачи с Земли?",
        en: "Which real stars have Earth's radio broadcasts already reached?",
        "zh-CN": "地球发出的无线电广播，如今已经飞到了哪些真实恒星？",
      },
      copy: {
        ru: "Вокруг вас — настоящие звёзды вокруг Солнца, с их реальными цветами и расстояниями. Голубая сфера — это все земные радиоволны с 1936 года. Подвигайте ползунок года и посмотрите, какие миры она уже накрыла.",
        en: "Every dot around you is a real star with its true 3D position and color. The cyan sphere shows Earth's radio waves expanding since 1936. Drag the year slider to see which real worlds it has already crossed.",
        "zh-CN": "你周围的每一个光点都是拥有真实三维坐标与颜色的恒星。青色球面代表自1936年起向外扩散的地球无线电波。拖动年份滑块，看看它已掠过哪些真实恒星。",
      },
      tryAction: {
        ru: "Двигайте год радиосферы (1936 → 2026 → 2100) и кликайте по звёздам-ориентирам.",
        en: "Scrub the radio-sphere year (1936 → 2026 → 2100) and inspect landmark stars.",
        "zh-CN": "拖动无线电球面年份（1936 → 2026 → 2100），查看附近标志性恒星。",
      },
    },
    l2: {
      copy: {
        ru: "Координаты звёзд преобразованы из небесных (RA, Dec, параллакс ϖ → d = 1000/ϖ пк) в 3D, а цвета вычислены по температуре Планка из индекса Gaia BP−RP. На расстояниях 10–50 св. лет задержка ответа 2d/c составляет 20–100 лет — за это время технологии соперника могут удвоиться несколько раз.",
        en: "Star positions convert ICRS (RA, Dec, parallax ϖ → d = 1000/ϖ pc) into 3D light-years, with Planckian blackbody colors from Gaia BP−RP. Across 10–50 ly, round-trip latency 2d/c spans 20–100 years — multiple technological doubling cycles.",
        "zh-CN": "恒星三维坐标由 ICRS 赤经、赤纬与视差（d = 1000/ϖ 秒差距）换算，色温按盖亚 BP−RP 普朗克黑体辐射着色。在10–50光年尺度，往返通信延迟 2d/c 长达20–100年——足够对手完成多轮技术倍增。",
      },
      equations: [
        String.raw`d\,[\text{ly}] = \frac{3261.56}{\varpi\,[\text{mas}]}, \qquad \Delta t_{\text{RTT}} = \frac{2d}{c}`,
      ],
    },
    l3: {
      copy: {
        ru: "**Астрофизика дек. 2026:** 2 декабря 2026 вышел **ESA Gaia DR4** (2,8 млрд объектов, 66 месяцев эпохальной астрометрии, 23 новые спящие чёрные дыры звёздной массы). *Текущий запечённый буфер `stars.bin` (18 657 звёзд) выгружен с зеркала Caltech IRSA Gaia DR3 + Hipparcos (для ярких звёзд G<3, где Gaia насыщается).* **Теория игр и КМ:** 1) Релятивистская задержка 2d/c ломает народную теорему повторяющихся игр при росте дисперсии «технологического взрыва». 2) **Теорема о запрете сверхсветовой связи** строго доказывает, что запутанность «софонов» не передаёт бит: редуцированная матрица плотности Боба ρ_B инвариантна к любым локальным унитарным операциям Алисы U_A (проверьте интерактивный расчёт ниже).",
        en: "**Dec 2026 Astrophysics:** **ESA Gaia DR4** launched Dec 2, 2026 (2.8B sources, 66-month epoch astrometry, 23 new dormant stellar-mass black holes). *The baked `stars.bin` (18,657 stars) comes from Caltech IRSA Gaia DR3 + Hipparcos bright-star supplementation (G<3).* **Game Theory & QM:** (1) Relativistic latency 2d/c breaks repeated-game folk-theorem cooperation under technological explosion uncertainty. (2) The **No-Communication Theorem** proves sophon-style entanglement cannot transmit signals: Bob's reduced density matrix ρ_B is strictly invariant under any local unitary U_A by Alice (verified to <10⁻¹⁴ below).",
        "zh-CN": "**2026年12月天体物理进展：** **ESA Gaia DR4** 于2026年12月2日正式发布（28亿天体、66个月历元天体测量、23个新发现休眠恒星级黑洞）。*当前预烘焙的 `stars.bin`（18,657颗恒星）采自 Caltech IRSA Gaia DR3 镜像并补全 Hipparcos 亮星（G<3）。* **博弈论与量子力学：** ① 相对论通信延迟 2d/c 在技术爆炸不确定性下瓦解重复博弈合作均衡；② **量子不可通讯定理**严格证明纠缠无法实现“智子”超光速传信：爱丽丝的任何局域幺正操作 U_A 都不改变鲍勃的约化密度矩阵 ρ_B。",
      },
      equations: [
        String.raw`\rho_B' = \operatorname{Tr}_A\!\left[(U_A \otimes I)\,\rho_{AB}\,(U_A^\dagger \otimes I)\right] = \operatorname{Tr}_A(\rho_{AB}) = \tfrac{1}{2}I`,
        String.raw`S_{\text{CHSH}} = 2\sqrt{2} > 2 \quad \text{(Bell violation without FTL signaling)}`,
      ],
      citations: [
        {
          label: "ESA Gaia Data Release 4 (Released Dec 2, 2026) & Archive",
          url: "https://www.cosmos.esa.int/web/gaia/data-release-4",
          year: "2026",
        },
        {
          label: "Peres & Terno — Quantum Information and Relativity Theory (Rev. Mod. Phys. 76)",
          url: "https://arxiv.org/abs/quant-ph/0212023",
          year: "2004",
        },
        {
          label: "NASA Exoplanet Archive TAP Service (Confirmed < 15 pc)",
          url: "https://exoplanetarchive.ipac.caltech.edu/",
          year: "2026",
        },
      ],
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
    storyMotif: {
      cosmos: {
        ru: "От теоремы Гаусса–Бонне в 3D до квадрупольных волн LVK/LISA и загадки тёмной энергии DESI + Euclid (2026).",
        en: "From 3D Gauss–Bonnet geometry to LVK/LISA quadrupole waves and DESI + Euclid (2026) evolving dark energy.",
        "zh-CN": "从三维高斯-博内几何到 LVK/LISA 四极引力波，再到 DESI + Euclid（2026）演化暗能量之谜。",
      },
      book1: {
        ru: "Геометрия пространства определяет саму «прямую» линию — и ключ к тому, как устроена Вселенная в большом масштабе.",
        en: "The geometry of space defines what a 'straight line' even means — and holds the key to the Universe's large-scale fate.",
        "zh-CN": "空间几何重新定义了何谓“直线”，也握着宇宙大尺度命运的钥匙。",
      },
      trilogy: {
        ru: "В «Тёмном лесе» и «Вечной жизни» фигурируют гравитационное вещание («Гравитация»), кривизный двигатель и вопрос сжатия Вселенной.",
        en: "The Dark Forest and Death's End center on gravitational-wave broadcasting ('Gravity'), curvature propulsion, and whether the Universe will recollapse.",
        "zh-CN": "《黑暗森林》与《死神永生》聚焦引力波广播、曲率驱动飞船与宇宙是否坍缩的终极命题。",
      },
      redemption: {
        ru: "Следы кривизных двигателей («линии смерти» и чёрные домены) становятся границей между эпохами вплоть до «Возрождения времени».",
        en: "Curvature-drive wakes ('death lines' and black domains) carve boundaries across epochs into The Redemption of Time.",
        "zh-CN": "曲率引擎留下的尾迹（死线与黑域）在时空深处划出纪元边界，一直延续至《观想之宙》。",
      },
    },
    l1: {
      hook: {
        ru: "Может ли у треугольника быть три прямых угла — и как этим измеряют Вселенную?",
        en: "Can a triangle have three 90° corners — and how does that measure the Universe?",
        "zh-CN": "三角形能有三个直角吗？天文学家又如何借此丈量宇宙？",
      },
      copy: {
        ru: "На листе бумаги сумма углов треугольника равна 180°, на сфере доходит до 270°, а на седле оказывается меньше 180°. Астрономы измеряют гигантские треугольники между далёкими галактиками и реликтовым фоном, чтобы определить кривизну нашей Вселенной.",
        en: "On flat paper, a triangle's angles always add to 180°. On a sphere they exceed 180° — reaching 270°! On a saddle they fall below 180°. Astronomers measure giant cosmic triangles across ancient galaxies to test the shape of our Universe.",
        "zh-CN": "在平纸上三角形内角和恒为180°；在球面上可达270°；在马鞍面上则小于180°。天文学家正是用跨越亿万光年的“宇宙巨型三角形”来测量宇宙的形状。",
      },
      tryAction: {
        ru: "Покрутите ползунок «Кривизна K» от −1 до +1 и включите «Квадрупольную волну h₊».",
        en: "Drag Curvature K from −1 to +1 and toggle the quadrupole h₊ gravitational-wave ring.",
        "zh-CN": "将“空间曲率 K”从 −1 拖至 +1，并开启“四极引力波 h₊”观察时空拉伸。",
      },
    },
    l2: {
      copy: {
        ru: "Теорема Гаусса–Бонне связывает избыток углов с кривизной и площадью: α + β + γ − π = K·A. А гравитационная волна (включите тумблер) сжимает пространство вдоль одной оси и одновременно растягивает вдоль перпендикулярной — это квадрупольная мода h₊.",
        en: "The Gauss–Bonnet theorem links angle excess to Gaussian curvature and area: α + β + γ − π = K·A. Meanwhile, a gravitational wave (toggle above) stretches one transverse axis while compressing the perpendicular axis — a quadrupole h₊ mode.",
        "zh-CN": "高斯-博内定理将内角超量与曲率和面积精确相连：α + β + γ − π = K·A。引力波则沿一个横向轴拉伸、同时沿垂直轴压缩空间（四极偏振 h₊）。",
      },
      equations: [
        String.raw`\alpha + \beta + \gamma - \pi = K A`,
        String.raw`P_{\text{GW}} = \frac{32}{5}\frac{G^4}{c^5}\frac{(m_1 m_2)^2 (m_1+m_2)}{a^5}`,
      ],
    },
    l3: {
      copy: {
        ru: "**Фронтир декабря 2026:** 1) **DESI (2025–2026) + CMB + SNe** дают указания (3.1–4+ σ) на **ослабевающую тёмную энергию** (CPL-модель w₀ ≈ −0.75, wₐ ≈ −0.85), а телескоп **ESA Euclid (DR1-Foundation, конец 2026)** выступает независимым арбитром ΛCDM и кривизны Ω_k. 2) **LVK (LIGO–Virgo–KAGRA)** завершил O4 (нояб. 2025, каталог **GWTC-5.0** ≈ 390 событий, старт **IR1** в январе 2027), а **LISA** строится OHB/ESA. Ниже — интерактивный интегратор Фридмана (w₀, wₐ, Ω_k) и честный расчёт, почему корабль «Гравитация» излучал бы h ~ 10⁻⁶⁰ (на 40 порядков слабее слияния чёрных дыр).",
        en: "**December 2026 Frontier:** (1) **DESI (2025–2026) + CMB + SNe** show persistent 3.1–4+ σ preference for **evolving dark energy** (CPL w₀ ≈ −0.75, wₐ ≈ −0.85), with **ESA Euclid (DR1-Foundation, late 2026)** serving as independent arbiter of ΛCDM and curvature Ω_k. (2) **LVK** completed O4 (Nov 2025, **GWTC-5.0** ≈ 390 events, **IR1** scheduled Jan 2027) while **LISA** is in construction with OHB/ESA. Explore the Friedmann integrator (w₀, wₐ, Ω_k) and compare real LVK/LISA strain against a starship transmitter below.",
        "zh-CN": "**2026年12月前沿：** ① **DESI (2025–2026) + CMB + SNe** 给出了 3.1–4+ σ 的**动态演化暗能量**线索（CPL 模型 w₀ ≈ −0.75, wₐ ≈ −0.85），**ESA 欧几里得望远镜（2026年底 DR1-Foundation）**正独立仲裁 ΛCDM 与曲率 Ω_k；② **LVK** 已完成 O4 观测（**GWTC-5.0** 约390例事件，2027年1月启动 **IR1**），空间探测站 **LISA** 进入工程建造。下方可实时积分弗里德曼方程并对比飞船与双黑洞引力波应变。",
      },
      equations: [
        String.raw`\begin{aligned}\frac{H^2(a)}{H_0^2} &= \frac{\Omega_m}{a^3} + \frac{\Omega_k}{a^2} \\ &+ \Omega_{\text{DE}}\,a^{-3(1+w_0+w_a)} e^{-3w_a(1-a)}\end{aligned}`,
        String.raw`h \sim \frac{4 G^2 m_1 m_2}{c^4\, r\, a}`,
      ],
      citations: [
        {
          label: "Fuchs, Helmerich, Bobrick, Martire et al. — Constant Velocity Physical Warp Drive Solution (CQG 41, arXiv:2405.02709)",
          url: "https://arxiv.org/abs/2405.02709",
          year: "2024",
        },
        {
          label: "DESI Collaboration — BAO & Dynamical Dark Energy Constraints (2025–2026)",
          url: "https://data.desi.lbl.gov/",
          year: "2026",
        },
        {
          label: "ESA Euclid Mission — DR1 Foundation & Cosmology Survey",
          url: "https://www.cosmos.esa.int/web/euclid",
          year: "2026",
        },
        {
          label: "LVK Collaboration — GWTC-5.0 Catalog & O4/IR1 Observing Plans",
          url: "https://observing.docs.ligo.org/plan/",
          year: "2026",
        },
      ],
    },
  },
  dimensions: {
    id: "dimensions",
    index: "08",
    book: 3,
    epistemic: "fiction-bridge",
    shortNav: {
      ru: "4D и 2D-лист",
      en: "4D & 2D Foil",
      "zh-CN": "四维与二向箔",
    },
    title: {
      ru: "Высшие измерения, 4D-срез и проекция в 2D",
      en: "Higher Dimensions, 4D Slicing & 2D Projection",
      "zh-CN": "高维切片、四维空间与二维投影",
    },
    storyMotif: {
      cosmos: {
        ru: "Точная геометрия ℝ⁴ → ℝ³ (тессеракт и сечение 4-сферы) + математическая проекция π: ℝ³ → ℝ² и реальные аналоги в КТП.",
        en: "Exact ℝ⁴ → ℝ³ geometry (tesseract & 4-sphere slicing) + projection π: ℝ³ → ℝ² contrasted with real QFT parallels.",
        "zh-CN": "精确的 ℝ⁴ → ℝ³ 几何（超立方体与四维球切片）+ 数学投影 π: ℝ³ → ℝ² 及真实量子场论对照。",
      },
      book1: {
        ru: "Как отличить изменение размерности от обычной плоской проекции — и почему двумерное существо не видит «верх»?",
        en: "How does true dimensionality differ from a flat projection — and why can't a 2D being see 'up'?",
        "zh-CN": "空间降维与普通平面投影有何本质区别？为什么二维生物无法看见“上方”？",
      },
      trilogy: {
        ru: "В «Вечной жизни» экипаж «Синего космоса» обезвреживает каплю изнутри через 4D-фрагмент, а позже Солнечную систему накрывает Двумерный лист.",
        en: "In Death's End, Blue Space disables a droplet from the inside via a 4D fragment — before a Dual-Vector Foil flattens the Solar System into 2D.",
        "zh-CN": "在《死神永生》中，“蓝色空间号”借四维碎块从内部摧毁水滴；随后二向箔将整个太阳系拉入二维平面。",
      },
      redemption: {
        ru: "Переход Солнечной системы в 2D — одна из ступеней цепочки снижений размерности, доведённой до конца в «Возрождении времени».",
        en: "The Solar System's fall into 2D is one step in a vast dimensional cascade carried to its conclusion in The Redemption of Time.",
        "zh-CN": "太阳系跌落二维只是宏大维度跌落链中的一环，并在《观想之宙》中走向终极推演。",
      },
    },
    l1: {
      hook: {
        ru: "Как вытащить предмет из закрытого сейфа, не вскрывая стенки?",
        en: "How can you reach inside a sealed 3D vault without breaking its walls?",
        "zh-CN": "不破开外壳，怎样直接触及封闭三维保险箱的内部？",
      },
      copy: {
        ru: "Для плоского существа на листе замкнутая окружность — глухая стена, хотя сверху внутрь легко дотянуться. В четырёхмерном пространстве точно так же открыта вдоль оси w замкнутая 3D-сфера. Сдвиньте ползунок w, чтобы увидеть, как срез оболочки сжимается и исчезает.",
        en: "To a flat drawing on paper, a closed circle is an unbreakable vault — yet you see right inside from above! In 4D, a sealed 3D sphere is just as open along the 4th axis w. Drag the w slider to watch the shell shrink away from its core!",
        "zh-CN": "对纸面上的二维人而言，闭合圆圈是坚不可摧的堡垒，但三维的你一眼就能看到圆心！同理，在四维空间里，封闭的三维球壳沿第四轴 w 完全敞开。拖动 w 滑块看看外壳如何“消融”！",
      },
      tryAction: {
        ru: "Двигайте 4-ю координату w, а затем переключитесь на «Проекция 3D → 2D» и проведите фронт π через планеты.",
        en: "Sweep the 4th coordinate w, then switch to '3D → 2D Projection' and drag the π sweep across the planets.",
        "zh-CN": "拖动第四维坐标 w，随后切换至“三维 → 二维投影”，亲自推动投影前沿 π 扫过太阳系。",
      },
    },
    l2: {
      copy: {
        ru: "Гиперплоскость w = w₀ пересекает 4-сферу радиуса R по 3D-сфере радиуса r(w₀) = √(R² − w₀²): при |w₀| > R замкнутая 3D-стенка исчезает, открывая внутреннюю точку (обобщение теоремы Жордана–Брауэра). В режиме «2D» показана математическая проекция π(x, y, z) = (x, 0, z), теряющая координату глубины.",
        en: "A hyperplane w = w₀ slices a 4-sphere of radius R into a 3D sphere of radius r(w₀) = √(R² − w₀²): once |w₀| > R the 3D shell vanishes, exposing the interior (generalized Jordan–Brouwer separation). In '2D' mode, π(x, y, z) = (x, 0, z) shows loss of depth under projection.",
        "zh-CN": "超平面 w = w₀ 截半径为 R 的四维球，得到半径为 r(w₀) = √(R² − w₀²) 的三维球面：当 |w₀| > R 时外壳完全消失（广义若尔当-布劳威尔定理）。二维模式展示投影 π(x, y, z) = (x, 0, z) 造成的深度信息丢失。",
      },
      equations: [
        String.raw`r_{\text{slice}}(w_0) = \sqrt{\max\!\left(0,\, R^2 - w_0^2\right)}`,
        String.raw`\pi: \mathbb{R}^3 \to \mathbb{R}^2, \qquad \pi(x,y,z) = (x,z)`,
      ],
    },
    l3: {
      copy: {
        ru: "**Параллели в теоретической физике (отдельно от вымысла романа):** 1) **Распад ложного вакуума (Coleman & De Luccia)** — механизм в квантовой теории поля (метастабильность хиггсовского вакуума), при котором пузырь нового состояния расширяется почти со скоростью c и меняет физические параметры внутри. 2) **Голографический принцип (AdS/CFT, Бекенштейн–Хокинг):** предельная энтропия 3D-объёма пропорциональна площади 2D-границы S = k_B c³ A / (4ℏG). 3) **Наблюдательные ограничения:** сравнение светимостных расстояний d_L^GW и d_L^EM в событиях LVK ограничивает число макроскопических измерений значением D = 4. 4) **Чёрный домен:** уменьшение эффективного c эквивалентно росту радиуса Шварцшильда r_s = 2GM/c².",
        en: "**Real Theoretical Physics Parallels (strictly distinguished from the novel's foil):** (1) **False Vacuum Decay (Coleman–De Luccia)** — the real QFT mechanism (Higgs vacuum metastability) in which a bubble of lower-energy vacuum expands near c, rewriting physical laws inside. (2) **Holographic Principle (AdS/CFT & Bekenstein–Hawking):** maximal entropy of a 3D volume scales with its 2D boundary area S = k_B c³ A / (4ℏG). (3) **Observational Bounds:** LVK standard sirens constrain gravitational-wave leakage into large extra dimensions (D = 4 on cosmic scales). (4) **Black Domain:** lowering c inflates the Schwarzschild radius r_s = 2GM/c².",
        "zh-CN": "**理论物理中的真实对应（严格区分于小说二向箔）：** ① **伪真空衰变（Coleman–De Luccia 瞬子，希格斯真空亚稳态）**——量子场论中唯一真正以近光速扩张并改写内部物理常数的空间相变泡；② **全息原理（AdS/CFT 与贝肯斯坦-霍金熵）**：三维体积的最大信息熵正比于其二维边界面积 S = k_B c³ A / (4ℏG)；③ **观测限制**：LVK 引力波标准汽笛对比电磁光度距离，在宇宙尺度上严格约束大额外维（D = 4）；④ **黑域**：局域光速降低等价于史瓦西半径 r_s = 2GM/c² 膨胀。",
      },
      equations: [
        String.raw`S_{\text{BH}} = \frac{k_B c^3 A}{4 \hbar G}, \qquad r_s = \frac{2GM}{c^2}`,
        String.raw`\frac{d_L^{\text{GW}}}{d_L^{\text{EM}}} = \left(\frac{d_L^{\text{EM}}}{R_c}\right)^{(D-4)/2}\;\xrightarrow{\text{LVK}}\; D = 4.02^{+0.07}_{-0.10}`,
      ],
      citations: [
        {
          label: "Coleman & De Luccia — Gravitational effects on and of vacuum decay (Phys. Rev. D 21)",
          url: "https://journals.aps.org/prd/abstract/10.1103/PhysRevD.21.3305",
          year: "1980",
        },
        {
          label: "Pardo, Fishbach, Holz & Spergel — Limits on the number of spacetime dimensions from GW170817 (JCAP)",
          url: "https://arxiv.org/abs/1801.08160",
          year: "2018",
        },
        {
          label: "Maldacena — The Large-N Limit of Superconformal Field Theories (AdS/CFT)",
          url: "https://arxiv.org/abs/hep-th/9711200",
          year: "1997",
        },
      ],
    },
  },
};

export const OBSERVATORY_ACTS: readonly ObservatoryActSpec[] = [
  CORE_ACTS["red-coast"],
  CORE_ACTS["three-suns"],
  CORE_ACTS["surface-sky"],
  DROPLET_QCD_ACT,
  CORE_ACTS["dark-forest"],
  PHOTOID_TIME_ACT,
  CORE_ACTS["geometry-cosmos"],
  CORE_ACTS.dimensions,
  POCKET_UNIVERSE_ACT,
  REDEMPTION_TIME_ACT,
];

export function getActSpec(id: ActId): ObservatoryActSpec {
  return OBSERVATORY_ACTS.find((a) => a.id === id) ?? OBSERVATORY_ACTS[0];
}
