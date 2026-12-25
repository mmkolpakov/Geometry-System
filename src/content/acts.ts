import type { LText, CitationRef, ObservatoryActSpec } from "./types";
import { ACT_MANIFEST } from "./acts.manifest";
import {
  DROPLET_QCD_ACT,
  PHOTOID_TIME_ACT,
  POCKET_UNIVERSE_ACT,
  REDEMPTION_TIME_ACT,
} from "./sagaActsExtra";

export type { LText, CitationRef, ObservatoryActSpec };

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
        ru: "Движение планет и далёких зондов «Вояджер-1/2» в масштабах Солнечной системы.",
        en: "Live positions of planets and deep-space probes Voyager 1/2 across the Solar System.",
        "zh-CN": "太阳系行星与旅行者1/2号深空探测器的真实位置与光速尺度。",
      },
      book1: {
        ru: "База «Красный берег» (1971): Е Вэньцзе усиливает сигнал через Солнце — и через 8 лет (1979) приходит предупреждение от Альфы Центавра.",
        en: "Red Coast Base (1971): Ye Wenjie amplifies a message through the Sun — and 8 years later (1979) the warning returns from Alpha Centauri.",
        "zh-CN": "红岸基地（1971年）：叶文洁利用太阳放大信号——8年后（1979年）来自半人马座α的警告抵达地球。",
      },
      trilogy: {
        ru: "Первый сигнал с Земли запускает события на четыре столетия вперёд, хотя даже свету нужны часы, чтобы выйти за пределы Солнечной системы.",
        en: "Earth's first message sets four centuries of conflict in motion — yet even light takes hours just to exit our Solar System.",
        "zh-CN": "地球发出的第一束信号开启了跨越四百年的命运链条——但即便以光速飞行，离开太阳系仍需数小时之久。",
      },
      redemption: {
        ru: "От антенны «Красного берега» тянется нить к финальной борьбе за судьбу Вселенной.",
        en: "From Red Coast's dish stretches the thread connecting humanity's first broadcast to the ultimate fate of the cosmos.",
        "zh-CN": "从红岸天线射出的第一道电波，最终串联起延展至时间尽头的宇宙命运。",
      },
    },
    l1: {
      hook: {
        ru: "Почему радиосигнал до «Вояджера-1» летит почти сутки?",
        en: "Why does light take nearly a full day just to reach Voyager 1?",
        "zh-CN": "为什么光飞到“旅行者1号”就要将近一整天？",
      },
      copy: {
        ru: "Свет — самое быстрое, что есть во Вселенной (300 000 км/с). Но космос настолько пуст, что до Солнца луч идёт 8 минут 20 секунд, до Нептуна — 4 часа, а до ближайшей звезды после Солнца — больше 4 лет.",
        en: "Light is the fastest thing in the Universe (300,000 km/s). Yet space is so vast that light takes 8 min 20 s to reach the Sun, 4 hours to Neptune, and over 4 years to the nearest star beyond the Sun.",
        "zh-CN": "光是宇宙中最快的信使（每秒30万公里）。但宇宙空旷得惊人：光从地球到太阳需8分20秒，到海王星需4小时，而到太阳之外最近的恒星则超过4年。",
      },
      tryAction: {
        ru: "Нажмите «Импульс света (v = c)» или переключите «Масштаб 1:1», чтобы проследить, как свет догоняет планеты и «Вояджер-1».",
        en: "Click 'Light Pulse (v = c)' or toggle 1:1 scale to watch an expanding light wave cross the planets and Voyager 1.",
        "zh-CN": "点击“光速脉冲 (v = c)”或切换“1:1 真实尺度”，观察光球如何依次掠过行星与旅行者1号。",
      },
    },
    l2: {
      copy: {
        ru: "Гелиоцентрические орбиты планет, карликовой планеты Церера, Плутона и главных спутников (МАС дек. 2026: Сатурн — 285, Юпитер — 101, Уран — 29, Нептун — 16) соответствуют эфемеридам (VSOP87 / DE440). «Вояджер-1» (18 ноября 2026 преодолел **1 световой день от Земли** — порог 173,14 а.е. по геоцентрической дистанции при гелиоцентрической ~172,5 а.е.), «Вояджер-2», New Horizons и Europa Clipper (пролёт Земли 3 декабря 2026) отслеживаются по векторам JPL Horizons от 14 декабря 2026 г. Поток падает как $1/(4\\pi r^2)$.",
        en: "Heliocentric orbits for planets, dwarf planet Ceres, Pluto, and major moons (IAU Dec 2026 confirmed totals: Saturn 285, Jupiter 101, Uranus 29, Neptune 16) follow modern ephemerides. Voyager 1 (passed **1 light-day from Earth** — 173.14 AU geocentric threshold — on Nov 18, 2026, while ~172.5 AU heliocentric), Voyager 2, New Horizons, and Europa Clipper (Dec 3, 2026 Earth gravity-assist flyby) propagate live from Dec 14, 2026 JPL Horizons vectors; free-space flux decays as $1/(4\\pi r^2)$.",
        "zh-CN": "行星、矮行星谷神星、冥王星与主卫星群（IAU 2026年12月确认卫星总数：土星285、木星101、天王星29、海王星16）遵循精密历表；旅行者1号（2026年11月18日地心距突破**1光日**阈值 173.14 AU，日心距仍约 172.5 AU）、旅行者2号、新视野号与木卫二快船号（12月3日掠地引力弹弓）均从2026年12月14日 JPL Horizons 历元矢量实时外推。自由空间通量按 $1/(4\\pi r^2)$ 衰减。",
      },
      equations: [
        String.raw`t_{\text{light}} = \frac{r}{c}, \qquad 1\,\text{AU}/c \approx 499.0\,\text{s} \approx 8.32\,\text{min}`,
        String.raw`P_{\text{rx}} = P_{\text{tx}} G_{\text{tx}} G_{\text{rx}} \left(\frac{\lambda}{4\pi r}\right)^2`,
      ],
    },
    l3: {
      copy: {
        ru: "Вымышленный «плазменный радиоусилитель» Солнца не имеет физического механизма в короне: плазма на низких частотах скорее рассеивает и поглощает сигнал.\n\nОднако Общая теория относительности даёт реальный астрофизический усилитель — **Солнечную гравитационную линзу (SGL)**. На дистанции за фокусом $r_f \\approx 548\\text{ а.е.}$ гравитационное отклонение лучей фокусирует излучение с усилением до $10^{11}$.",
        en: "The novel's solar plasma radio amplifier has no coronal mechanism, yet General Relativity provides a genuine amplifier: the **Solar Gravitational Lens (SGL)** focusing rays beyond $r_f \\approx 548\\text{ AU}$ with amplification up to $10^{11}$.",
        "zh-CN": "小说中的“太阳等离子体放大器”缺乏物理机制，但广义相对论确有真实的放大器——**太阳引力透镜（SGL）**，焦距始于 $r_f \\approx 548\\text{ AU}$，光学增益可达 $10^{11}$。",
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
        ru: "Движение трёх звёзд под взаимным притяжением: от иерархической Альфы Центавра до хаотического распада.",
        en: "3D gravitational dynamics: from hierarchical Alpha Centauri to chaotic three-body decay.",
        "zh-CN": "三维引力动力学：从稳定的半人马座α层级三星到非层级混沌衰变。",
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
        ru: "Земля, Луна и Солнце не разлетаются, потому что массы не равны: Солнце в 333 000 раз тяжелее Земли и держит порядок, а Луна лишь плавно отдаляется на 3,8 см в год из-за приливов. Хаос наступает, когда встречаются три почти одинаковых солнца.",
        en: "The Sun, Earth, and Moon do not scatter because one star dominates: the Sun is 333,000× heavier than Earth, while tides merely push the Moon outward 3.8 cm/yr. True three-body chaos erupts when three nearly equal suns wrestle each other.",
        "zh-CN": "太阳、地球与月球之所以稳定，是因为质量极不对称：太阳比地球重33万倍，潮汐仅使月球每年远离3.8厘米。只有当三颗质量相近的恒星互相拉扯时，才会爆发三体混沌。",
      },
      tryAction: {
        ru: "Добавьте сдвиг двойнику или нажмите «Импульс звезде», чтобы увидеть, как голубая копия быстро расходится с оригиналом.",
        en: "Add a tiny twin nudge or click 'Perturb star' and watch the cyan copy rapidly diverge from the original.",
        "zh-CN": "为青色孪生系统添加微扰或点击“微扰恒星”，观察它如何迅速偏离原轨迹。",
      },
    },
    l2: {
      copy: {
        ru: "Земля и Луна устойчивы из-за иерархии масс ($333\\,000:1$ и $81:1$): Луна обращается глубоко внутри сферы Хилла Земли ($R_H \\approx 1{,}5\\times 10^6\\text{ км}$). Для трёх близких по массе звёзд нелинейное притяжение даёт показатель Ляпунова $\\lambda > 0$ и экспоненциальный рост ошибок на фоне ямы ньютонова потенциала $\\Phi(x, z)$.",
        en: "The Sun–Earth–Moon triple avoids chaos via extreme mass ratios ($333{,}000:1$ and $81:1$), keeping the Moon deep inside Earth's Hill sphere ($R_H \\approx 1.5\\times 10^6\\text{ km}$). Equal-mass stars instead yield a positive Lyapunov exponent $\\lambda > 0$ over the Newtonian potential surface $\\Phi(x,z)$.",
        "zh-CN": "日-地-月系统凭借悬殊质量比（$333{,}000:1$ 与 $81:1$）将月球稳稳锁在地球希尔球内（$R_H \\approx 1.5\\times 10^6\\text{ km}$）。而三颗等质量恒星会产生正李雅普诺夫指数 $\\lambda > 0$ 与指数级发散。",
      },
      equations: [
        String.raw`\ddot{\mathbf{r}}_i = -G \sum_{j \neq i} \frac{m_j (\mathbf{r}_i - \mathbf{r}_j)}{\left(|\mathbf{r}_i - \mathbf{r}_j|^2 + \varepsilon^2\right)^{3/2}}`,
        String.raw`|\delta \mathbf{x}(t)| \approx |\delta \mathbf{x}_0|\, e^{\lambda t}`,
      ],
    },
    l3: {
      copy: {
        ru: "Даже Солнечная система обладает конечным временем Ляпунова $\\tau_L \\approx 5\\text{ млн лет}$ (Laskar & Gastineau 2009), однако резкая иерархия масс надёжно удерживает планеты на миллиарды лет.\n\nВ неиерархической задаче трёх тел **Li & Liao (2025–2026, arXiv:2508.08568)** открыли **10 059 новых 3D периодических орбит**, включая 21 хореографию и 273 пространственные орбиты «пиано-трио» (пресет в пульте). Наблюдения **JWST/MIRI** (`arXiv:2508.03814`) у **Alpha Cen A** выявили кандидата в планеты **C1/S1**, а **Stone & Leigh (2019)** и **Ginat & Perets (2024)** описали хаотический распад статистически ($f(e) = 2e$).",
        en: "**2025–2026 Frontier:** (1) Even our Solar System has Lyapunov time $\\tau_L \\approx 5\\text{ Myr}$ (Laskar & Gastineau 2009), stabilized by mass hierarchy. (2) **Li & Liao (2025/2026, arXiv:2508.08568)** uncovered **10,059 new 3D periodic orbits**, including 21 choreographies and 273 spatial 'piano-trio' orbits (live preset included). (3) JWST/MIRI (`arXiv:2508.03814`) imaged temperate giant candidate **C1/S1** at **Alpha Cen A**, while **Ginat & Perets (2024)** refined ergodic decay $f(e)=2e$.",
        "zh-CN": "**2025–2026前沿：** ① 太阳系李雅普诺夫时标约 $\\tau_L \\approx 500\\text{万年}$，依靠质量层级稳住数十亿年；② **Li & Liao（2025/2026，arXiv:2508.08568）** 发现 **10,059 条全新三维周期轨道**（含21条编舞轨与273条“钢琴三重奏”轨道，已在左侧预设中实装）；③ JWST/MIRI（`arXiv:2508.03814`）在半人马座α星A宜居带发现巨行星候选体 **C1/S1**。",
      },
      equations: [
        String.raw`H(\mathbf{q},\mathbf{p}) = \sum_i \frac{|\mathbf{p}_i|^2}{2m_i} - \sum_{i<j} \frac{G m_i m_j}{|\mathbf{q}_i - \mathbf{q}_j|}`,
        String.raw`f_{\text{thermal}}(e) = 2e \quad (\langle e \rangle = \tfrac{2}{3})`,
        String.raw`\sigma(E,\mathbf{L}) = \int \delta(H-E)\,\delta(\mathbf{L}_{\text{tot}}-\mathbf{L})\,d\Gamma`,
      ],
      citations: [
        {
          label: "Li & Liao — 10,059 New 3D Periodic Orbits of the General Three-Body Problem (SCPMA, arXiv:2508.08568)",
          url: "https://arxiv.org/abs/2508.08568",
          year: "2026",
        },
        {
          label: "Beichman, Sanghi, Mawet et al. — JWST MIRI Planet Candidate around Alpha Cen A (ApJL, arXiv:2508.03814)",
          url: "https://arxiv.org/abs/2508.03814",
          year: "2025",
        },
        {
          label: "Stone & Leigh — A statistical solution to the chaotic three-body problem (Nature 576)",
          url: "https://arxiv.org/abs/1909.05272",
          year: "2019",
        },
        {
          label: "Ginat & Perets — Three-Body Binary Formation in Clusters (MNRAS 531, arXiv:2404.08040)",
          url: "https://arxiv.org/abs/2404.08040",
          year: "2024",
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
        ru: "Оглядитесь по сторонам мышью и переключите орбиты (Хаос ↔ Лагранж) — сравните климат и цвет неба.",
        en: "Look around the horizon with your mouse and switch Chaotic ↔ Lagrange regimes to compare sky color and temperature.",
        "zh-CN": "拖动鼠标环视地平线，并切换“混沌三星 ↔ 拉格朗日”，对比天色与温度剧变。",
      },
    },
    l2: {
      copy: {
        ru: "Высота и азимут каждого светила вычисляются в локальной касательной системе вращающейся планеты. Суммарная инсоляция $F = \\sum L_i / (4\\pi r_i^2)$ в безразмерной нормировке к солнечной постоянной $S_\\oplus$ задаёт равновесную температуру $T_{\\text{eq}}$ по закону Стефана–Больцмана (альбедо $A = 0{,}3$, без учёта парниковой инерции атмосферы).",
        en: "Each star's altitude, azimuth, and angular radius are transformed into the spinning planet's local tangent frame. Combined irradiance $F = \\sum L_i / (4\\pi r_i^2)$ (normalized to the solar constant $S_\\oplus$ in code) drives Stefan–Boltzmann equilibrium temperature $T_{\\text{eq}}$ (albedo $A = 0.3$, neglecting atmospheric thermal inertia).",
        "zh-CN": "每颗恒星的地平高度、方位角与视半径实时转换至自转行星的局地切平面。总辐照度 $F = \\sum L_i / (4\\pi r_i^2)$（程序中按太阳常数 $S_\\oplus$ 归一化）按斯特藩-玻尔兹曼定律决定平衡温度 $T_{\\text{eq}}$（反照率 $A = 0.3$，忽略大气热惯性）。",
      },
      equations: [
        String.raw`F(t) = \sum_{i=1}^{3} \frac{L_i}{4\pi\,|\mathbf{r}_p(t)-\mathbf{r}_i(t)|^2}`,
        String.raw`\begin{aligned}T_{\text{eq}}(t) &= \left(\frac{(1-A)\,F(t)}{4\sigma}\right)^{1/4} \\ &= 278.33\,\text{K}\left((1-A)\sum_{i=1}^{3}\frac{L_i/L_\odot}{(r_i/\text{AU})^2}\right)^{1/4}\end{aligned}`,
      ],
    },
    l3: {
      copy: {
        ru: "В реальной экзопланетной климатологии (Kopparapu et al.; циркумбинарные миры Kepler-16b/47) тепловая ёмкость океанов и карбонатно-силикатный цикл сглаживают кратковременные скачки инсоляции $F(t)$.\n\nОднако вековые эксцентрические выбросы в неиерархических тройных системах выводят планету за пределы границы парникового разгона ($F \\gtrsim 1{,}1\\,S_\\oplus$) и глобального оледенения ($F \\lesssim 0{,}35\\,S_\\oplus$).",
        en: "In real exoplanet climatology (Kopparapu et al.; circumbinary Kepler-16b/47), ocean thermal inertia buffers short flux spikes, yet secular excursions in non-hierarchical triples rapidly push planets past the runaway greenhouse ($F \\gtrsim 1.1\\,S_\\oplus$) and snowball-glaciation ($F \\lesssim 0.35\\,S_\\oplus$) boundaries.",
        "zh-CN": "在真实的系外行星气候学（Kopparapu 等；开普勒环双星行星）中，海洋热惯性可缓冲短期通量尖峰，但非层级三体中的长期偏心率剧变会迅速将行星推过失控温室（$F \\gtrsim 1.1\\,S_\\oplus$）或雪球冰封（$F \\lesssim 0.35\\,S_\\oplus$）边界。",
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
        ru: "4,34 светового года до Альфы Центавра AB — и предупреждение «Не отвечайте!», летящее сквозь реальный звёздный лес вокруг Солнца.",
        en: "4.34 light-years to Alpha Centauri AB — and the 'Do not answer!' warning crossing the real stellar neighborhood around our Sun.",
        "zh-CN": "4.34光年外的半人马座α AB，以及穿越真实恒星森林抵达地球的警告：“不要回答！”",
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
        ru: "Координаты звёзд пересчитаны из небесных ($\\text{RA}, \\text{Dec}$, параллакс $\\varpi \\to d = 1000/\\varpi\\text{ пк}$) в 3D, а цвета оценены по эффективной температуре $T_{\\text{eff}}$ из индекса Gaia $BP-RP$. На дистанциях $10\\text{–}50\\text{ св. лет}$ задержка ответа $2d/c$ достигает $20\\text{–}100\\text{ лет}$ — за это время техника соперника способна удвоиться несколько раз.",
        en: "Star positions convert ICRS ($\\text{RA}, \\text{Dec}$, parallax $\\varpi \\to d = 1000/\\varpi\\text{ pc}$) into 3D light-years, with colors calibrated from effective temperature $T_{\\text{eff}}$ via Gaia $BP-RP$. Across $10\\text{–}50\\text{ ly}$, round-trip latency $2d/c$ spans $20\\text{–}100\\text{ years}$ — multiple technological doubling cycles.",
        "zh-CN": "恒星三维坐标由 ICRS 赤经、赤纬与视差（$d = 1000/\\varpi\\text{ pc}$）换算，色温按盖亚 $BP-RP$ 色指数对应的有效温度 $T_{\\text{eff}}$ 着色。在 $10\\text{–}50\\text{ 光年}$ 尺度，往返时延 $2d/c$ 长达 $20\\text{–}100\\text{ 年}$——足够对手完成多轮技术倍增。",
      },
      equations: [
        String.raw`d\,[\text{ly}] = \frac{3261.56}{\varpi\,[\text{mas}]}, \qquad \Delta t_{\text{RTT}} = \frac{2d}{c}`,
      ],
    },
    l3: {
      copy: {
        ru: "Каталог **ESA Gaia DR4** (2 дек. 2026) объединяет 2,8 млрд источников за 66 месяцев астрометрии, ~550 новых кандидатов в экзопланеты и 26 спящих чёрных дыр (включая **Gaia BH21** ~650 св. лет и **Gaia BH15** ~37,4 $M_\\odot$). Отдельно за пределами показанного здесь локального среза (<130 св. лет) в гало Млечного Пути (~14 000 св. лет, Рыбы) 18 дек. 2026 объявлена ультрабедная железом звезда **DESI 1917** (Aguado et al., *ApJL*): $[\\text{Fe/H}] \\lesssim -6$ ($<10^{-6}$ солнечного железа), $[\\text{C/Fe}] \\approx +4{,}9$ и аномальное обогащение стронцием (Sr) и барием (Ba), бросающее вызов моделям сверхновых населения III.\n\nВ теории игр релятивистская задержка $2d/c$ разрушает устойчивость кооперации при быстром технологическом скачке. При этом **теорема о запрете сверхсветовой связи** строго доказывает, что квантовая запутанность «софонов» не передаёт информацию: редуцированная матрица плотности Боба $\\rho_B$ инвариантна относительно любых локальных унитарных операций Алисы $U_A$.",
        en: "**Dec 2026 Astrophysics:** **ESA Gaia DR4** (Dec 2, 2026) maps 2.8B sources across 66 months, adding ~550 exoplanet candidates and 26 dormant black holes (**Gaia BH21** ~650 ly; **Gaia BH15** ~37.4 $M_\\odot$). Beyond the <130 ly local Gaia DR3 3D volume rendered here, the Dec 18, 2026 discovery **DESI 1917** (Aguado et al., *ApJL*; Galactic halo ~14,000 ly in Pisces) revealed an ancient star with $[\\text{Fe/H}] \\lesssim -6$ ($<10^{-6}$ solar iron), $[\\text{C/Fe}] \\approx +4.9$, and anomalous Sr & Ba enrichment challenging Pop III supernova models. **Game Theory & QM:** Light-speed latency $2d/c$ destabilizes repeated-game trust, while the **No-Communication Theorem** proves entanglement cannot signal FTL: Bob's $\\rho_B$ is invariant under any local unitary $U_A$.",
        "zh-CN": "**2026年12月天体物理：** **ESA Gaia DR4**（12月2日）涵盖28亿颗天体、66个月历元测量、约550个系外行星候选体及26个休眠黑洞（**Gaia BH21** 约650光年；**Gaia BH15** 约37.4 $M_\\odot$）。在本场景绘制的130光年近邻 Gaia DR3 三维切片之外，12月18日公布的银晕古老恒星 **DESI 1917**（Aguado 等，*ApJL*，双鱼座约14,000光年）铁丰度低至 $[\\text{Fe/H}] \\lesssim -6$（不足太阳百万分之一），却异常富含碳（$[\\text{C/Fe}] \\approx +4.9$）及中子俘获重元素锶（Sr）与钡（Ba），挑战第一代恒星超新星模型。**博弈论与量子力学：** 光速往返时延 $2d/c$ 瓦解重复博弈信任，而**量子不可通讯定理**证明纠缠无法超光速传信。",
      },
      equations: [
        String.raw`\begin{aligned}\rho_B' &= \operatorname{Tr}_A\!\left[(U_A \otimes I)\,\rho_{AB}\,(U_A^\dagger \otimes I)\right] \\ &= \operatorname{Tr}_A(\rho_{AB}) = \rho_B\end{aligned}`,
        String.raw`S_{\text{CHSH}} = 2\sqrt{2} > 2 \quad (\text{CHSH},\; \Delta I_{\text{FTL}} = 0)`,
      ],
      citations: [
        {
          label: "ESA Gaia Data Release 4 (Released Dec 2, 2026) & Archive",
          url: "https://www.cosmos.esa.int/web/gaia/data-release-4",
          year: "2026",
        },
        {
          label: "Aguado, Allende Prieto, Koposov et al. — DESI 1917: A Stellar Messenger from the Early Universe (ApJL, Dec 18, 2026; ESO/IAC)",
          url: "https://www.eso.org/public/news/",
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
        ru: "На листе бумаги сумма углов треугольника равна 180°, на сфере превышает 180° (например, 270° и больше), а на седле оказывается меньше 180°. Астрономы измеряют гигантские треугольники между далёкими галактиками и реликтовым фоном, чтобы определить кривизну нашей Вселенной.",
        en: "On flat paper, a triangle's angles always add to 180°. On a sphere they exceed 180° (reaching 270° and beyond); on a saddle they fall below 180°. Astronomers measure giant cosmic triangles across ancient galaxies to test the shape of our Universe.",
        "zh-CN": "在平纸上三角形内角和恒为180°；在球面上超过180°（可达270°甚至更高）；在马鞍面上则小于180°。天文学家正是用跨越亿万光年的“宇宙巨型三角形”来测量宇宙的形状。",
      },
      tryAction: {
        ru: "Плавно сдвигайте «Кривизну пространства K» между −1 (седло) и +1 (сфера) — следите за суммой углов — или переключитесь на «Гравволны h₊».",
        en: "Drag Space Curvature K between −1 (saddle) and +1 (sphere) to watch the angle sum shift, or switch to 'GW h₊'.",
        "zh-CN": "在 −1（马鞍面）与 +1（球面）之间拖动“空间曲率 K”观察内角和变化，或切换至“引力波 h₊”。",
      },
    },
    l2: {
      copy: {
        ru: "Для поверхности постоянной гауссовой кривизны $K$ теорема Гаусса–Бонне связывает угловой избыток треугольника с его площадью: $\\alpha + \\beta + \\gamma - \\pi = K A$. Поперечная гравитационная волна ($h_+$) поочерёдно сжимает пространство по одной оси и растягивает по перпендикулярной.",
        en: "On a surface of constant Gaussian curvature $K$, the Gauss–Bonnet theorem links a triangle's angle excess to its area: $\\alpha + \\beta + \\gamma - \\pi = K A$. Transverse gravitational waves ($h_+$) alternately compress space along one axis while stretching the orthogonal axis.",
        "zh-CN": "对于常高斯曲率 $K$ 的曲面，高斯-博内定理将三角形内角超量与面积精确相连：$\\alpha + \\beta + \\gamma - \\pi = K A$。横波引力辐射（$h_+$）则沿一个轴压缩同时沿正交轴拉伸空间。",
      },
      equations: [
        String.raw`\alpha + \beta + \gamma - \pi = K A`,
        String.raw`P_{\text{GW}} = \frac{32}{5}\frac{G^4}{c^5}\frac{(m_1 m_2)^2 (m_1+m_2)}{a^5}`,
      ],
    },
    l3: {
      copy: {
        ru: "Данные **DESI DR2 + CMB + DESY5** (`arXiv:2503.14738`) дают указание на уровне $2{,}8\\text{–}4{,}2\\,\\sigma$ в пользу динамической тёмной энергии ($w_0 \\approx -0{,}75,\\, w_a \\approx -0{,}86$; CPL — низкокрасносмещённая параметризация, а не закон экстраполяции на $a \\gg 1$), а первый релиз **ESA Euclid DR1-Foundation** (12 нояб. 2026) уточняет параметры $\\Lambda\\text{CDM}$ и кривизны $\\Omega_k$.\n\nВ гравитационно-волновой астрономии миссия **ESA LISA** перешла к постройке лётной платформы, проект **TianQin-2** выходит на межспутниковую интерферометрию, а наземная сеть **LVK** представила каталог **GWTC-5.0** (май 2026). Для сравнения: корабль массы «Гравитации» ($10^9$ кг) излучал бы амплитуду всего порядка $h_0 \\sim 10^{-55}$ (с дистанции Альфы Центавра).",
        en: "**December 2026 Frontier:** (1) **DESI DR2 (arXiv:2503.14738) + CMB + DESY5** show $2.8\\text{–}4.2\\,\\sigma$ preference (compilation-dependent) for dynamical dark energy ($w_0 \\approx -0.75,\\, w_a \\approx -0.86$; CPL is a low-$z$ fit, not an $a \\gg 1$ extrapolation law), while **ESA Euclid DR1-Foundation (Nov 12, 2026)** sharpens $\\Lambda\\text{CDM}$ and $\\Omega_k$ bounds. (2) **ESA LISA** entered industrial construction (June 2025 OHB contract) and **TianQin-2** prepares inter-satellite laser interferometry alongside **LVK GWTC-5.0** (May 2026), whereas a $10^9\\,\\text{kg}$ starship drive at Alpha Cen distance emits only $h_0 \\sim 10^{-55}$.",
        "zh-CN": "**2026年12月前沿：** ① **DESI DR2（arXiv:2503.14738）+ CMB + DESY5** 给出演化暗能量信号（视超新星样本而定为 $2.8\\text{–}4.2\\,\\sigma$，$w_0 \\approx -0.75, w_a \\approx -0.86$；CPL 为低红移拟合参数化，不宜外推至 $a \\gg 1$），**ESA 欧几里得 DR1-Foundation（2026年11月12日）**进一步约束 $\\Lambda\\text{CDM}$ 与曲率；② 空间引力波探测方面，**ESA LISA** 签署工程建造合同，**LVK** 发布 **GWTC-5.0（2026年5月）**，**天琴二号（TianQin-2）**推进星间干涉验证，而百万吨飞船在半人马座α距离上的引力波应变仅 $h_0 \\sim 10^{-55}$。",
      },
      equations: [
        String.raw`\begin{aligned}\frac{H^2(a)}{H_0^2} &= \frac{\Omega_r}{a^4} + \frac{\Omega_m}{a^3} + \frac{\Omega_k}{a^2} \\ &+ \Omega_{\text{DE}}\,a^{-3(1+w_0+w_a)} e^{-3w_a(1-a)}\end{aligned}`,
        String.raw`h_0 \approx \frac{4 G^2 m_1 m_2}{c^4\, d_L\, a}\,(1 + z)`,
      ],
      citations: [
        {
          label: "DESI Collaboration — DR2 BAO & Dynamical Dark Energy Constraints (arXiv:2503.14738)",
          url: "https://arxiv.org/abs/2503.14738",
          year: "2025",
        },
        {
          label: "Fuchs, Helmerich, Bobrick, Martire et al. — Constant Velocity Physical Warp Drive Solution (CQG 41, arXiv:2405.02709)",
          url: "https://arxiv.org/abs/2405.02709",
          year: "2024",
        },
        {
          label: "ESA LISA Mission Adoption & Hardware Construction (ESA / OHB) + TianQin Roadmap",
          url: "https://www.esa.int/Science_Exploration/Space_Science/LISA",
          year: "2026",
        },
        {
          label: "ESA Euclid DR1-Foundation & LVK GWTC-5.0 Observing Plans",
          url: "https://www.cosmos.esa.int/web/euclid",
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
      ru: "4D и 2D-фольга",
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
        ru: "В «Вечной жизни» экипаж «Голубого пространства» обезвреживает каплю изнутри через 4D-фрагмент, а позже Солнечную систему накрывает Двумерная фольга (эпизод в стиле звёздной ночи Ван Гога).",
        en: "In Death's End, Blue Space disables a droplet from the inside via a 4D fragment — before a Dual-Vector Foil flattens the Solar System into a swirling 2D Van Gogh tableau.",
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
        ru: "Представьте плоского человечка на листе бумаги: замкнутый круг для него — глухой сейф, хотя вы сверху легко видите середину. Для нас так же работает четвёртое измерение: двигая срез шара по 4-й оси, мы видим, как оболочка сжимается в кольцо и открывает центр без взлома стен.",
        en: "To a flat drawing on paper, a closed circle is a locked vault — yet from above you can reach straight inside! A 4th dimension works the exact same way for a 3D sphere: sliding the cross-section along the 4th axis shrinks its walls open to expose the core.",
        "zh-CN": "对纸面上的二维人而言，闭合圆圈是打不开的保险箱，但三维的你一眼就能看见中心！同理，沿第四维坐标轴滑动三维球体的切片，外壳会收缩消隐，无需破壁便能直达核心。",
      },
      tryAction: {
        ru: "Вскройте 4D-срезом броню «Капли» («Голубое пространство»), а затем запустите Двумерную фольгу и наблюдайте уход «Звёздного кольца».",
        en: "Slice open the Droplet hull in 4D (Blue Space ambush), then trigger the Dual-Vector Foil painting collapse as Halo escapes.",
        "zh-CN": "用四维切片剖析水滴外壳（“蓝色空间号”伏击），再展开二向箔观察太阳系二维化与“星环号”曲率逃逸。",
      },
    },
    l2: {
      copy: {
        ru: "Гиперплоскость $w = w_0$ пересекает 3-сферу $S^3 \\subset \\mathbb{R}^4$ (и броню Капли в засаде «Голубого пространства») по сфере радиуса $r(w_0) = \\sqrt{R^2 - w_0^2}$: при $|w_0| > R$ стена исчезает. Плоская проекция от краевой Двумерной фольги разворачивает систему в картину (Плутон с музеем в стороне), пока «Звёздное кольцо» уходит на световой тяге ($v = c$).",
        en: "A hyperplane $w = w_0$ slices a 3-sphere $S^3 \\subset \\mathbb{R}^4$ — and the Droplet's mirror hull during Blue Space's 4D ambush — into radius $r(w_0) = \\sqrt{R^2 - w_0^2}$: once $|w_0| > R$ the outer wall vanishes (Jordan–Brouwer separation). Orthogonal projection from an off-center Dual-Vector Foil unrolls planets into a flat spiral painting while Halo departs at curvature velocity.",
        "zh-CN": "超平面 $w = w_0$ 截三维超球 $S^3 \\subset \\mathbb{R}^4$ 及“蓝色空间号”伏击中的水滴镜面外壳，截面半径 $r(w_0) = \\sqrt{R^2 - w_0^2}$：当 $|w_0| > R$ 时封闭外壳消失。外缘二向箔将太阳系展开为二维画卷，而曲率飞船“星环号”趁机逃离。",
      },
      equations: [
        String.raw`r_{\text{slice}}(w_0) = \sqrt{\max\!\left(0,\, R^2 - w_0^2\right)}`,
        String.raw`\pi: \mathbb{R}^3 \to \mathbb{R}^2, \qquad \pi(x,y,z) = (x,z)`,
      ],
    },
    l3: {
      copy: {
        ru: "В квантовой теории поля ближайший реальный аналог смены геометрии пространства — **распад ложного вакуума (механизм Коулмена — де Лучиа)** при метастабильности поля Хиггса, а не сворачивание числа пространственных измерений.\n\nНаблюдательные ограничения жёстко сужают дополнительные измерения: крутильные весы **Eöt-Wash** ограничивают юкавские отклонения закона Ньютона масштабом $\\lambda \\lesssim 38\\text{ мкм}$, **LHC Run 3** исключает ТэВ-состояния моделей ADD, а событие **GW170817** даёт модельно-зависимую оценку $D = 4{,}02^{+0{,}07}_{-0{,}10}$. В голографическом пределе Бекенштейна — Хокинга максимальная энтропия объёма определяется площадью границы $S = k_B c^3 A / (4\\hbar G)$.",
        en: "**QFT Boundary & Experimental Limits (Dec 2026):** In QFT, the closest physical transition is **False Vacuum Decay (Coleman–De Luccia)** of a metastable Higgs vacuum, not dimensional collapse.\n\n**Experimental bounds:** **Eöt-Wash** torsion balances constrain gravitational-strength Yukawa deviations down to $\\lambda \\lesssim 38\\,\\mu\\text{m}$, LHC Run 3 excludes TeV-scale ADD states, and **GW170817** yields model-dependent amplitude damping bounds ($D = 4.02^{+0.07}_{-0.10}$). **Bekenstein–Hawking / AdS-CFT holography** bounds 3D entropy by 2D boundary area $S = k_B c^3 A / (4\\hbar G)$.",
        "zh-CN": "**真实物理界线（2026年12月）：** ① 量子场论中最接近的现象是**伪真空衰变（Coleman–De Luccia）**，而非空间降维；② **额外维实验上限：** Eöt-Wash 微米扭秤将引力强度汤川偏离限制至 $\\lambda \\lesssim 38\\,\\mu\\text{m}$，LHC Run 3 排除了 TeV 能区大额外维，**GW170817** 标准汽笛给出模型依赖的大尺度维数约束 $D = 4.02^{+0.07}_{-0.10}$；③ 全息原理给出三维体积最大熵 $S = k_B c^3 A / (4\\hbar G)$。",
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

const ACT_SPEC_BY_ID = {
  "red-coast": CORE_ACTS["red-coast"],
  "three-suns": CORE_ACTS["three-suns"],
  "surface-sky": CORE_ACTS["surface-sky"],
  "droplet-qcd": DROPLET_QCD_ACT,
  "dark-forest": CORE_ACTS["dark-forest"],
  "photoid-time": PHOTOID_TIME_ACT,
  "geometry-cosmos": CORE_ACTS["geometry-cosmos"],
  dimensions: CORE_ACTS.dimensions,
  "pocket-universe": POCKET_UNIVERSE_ACT,
  "redemption-time": REDEMPTION_TIME_ACT,
} as const;

export const OBSERVATORY_ACTS: readonly ObservatoryActSpec[] = [
  ...ACT_MANIFEST.map(({ id }) => ACT_SPEC_BY_ID[id]),
];

if (
  OBSERVATORY_ACTS.length !== ACT_MANIFEST.length ||
  OBSERVATORY_ACTS.some((act, index) => act.id !== ACT_MANIFEST[index].id || act.index !== ACT_MANIFEST[index].index)
) {
  throw new Error("OBSERVATORY_ACTS must match ACT_MANIFEST order and IDs");
}
