import type { ObservatoryActSpec } from "./types";

export const DROPLET_QCD_ACT: ObservatoryActSpec = {
  id: "droplet-qcd",
  index: "04",
  book: 2,
  epistemic: "frontier-2026",
  shortNav: {
    ru: "Капля и КХД",
    en: "Droplet & QCD",
    "zh-CN": "水滴与强核力",
  },
  title: {
    ru: "Сильное взаимодействие: Капля и ядерная паста",
    en: "Strong Force: The Droplet & Nuclear Pasta",
    "zh-CN": "强相互作用：水滴与中子星核面食",
  },
  storyMotif: {
    cosmos: {
      ru: "Реальная макроскопическая материя сильного взаимодействия в коре нейтронных звёзд (10¹¹–10¹⁴ г/см³).",
      en: "Real macroscopic strong-interaction matter inside neutron star crusts (10¹¹–10¹⁴ g/cm³).",
      "zh-CN": "中子星内壳中真实存在的强相互作用宏观物质（10¹¹–10¹⁴ g/cm³）。",
    },
    book1: {
      ru: "Почему атомное ядро в миллионы раз прочнее химических связей — и можно ли сделать из него броню?",
      en: "Why are atomic nuclei millions of times tougher than chemical bonds — and could you build armor from them?",
      "zh-CN": "为什么原子核比化学键坚固百万倍——真的能用它造出战舰装甲吗？",
    },
    trilogy: {
      ru: "Битва Судного дня: один трисолярский зонд-капля с абсолютно гладкой зеркальной поверхностью уничтожает флот человечества.",
      en: "The Doomsday Battle: a single mirror-smooth Trisolaran droplet built of strong-interaction material tears through Earth's fleet.",
      "zh-CN": "末日战役：一颗镜面般绝对光滑的强互作用力探测器“水滴”，独自摧毁了人类太空舰队。",
    },
    redemption: {
      ru: "Капля наглядно показывает разрыв между обычной химией и веществом, которое удерживает сильное ядерное взаимодействие.",
      en: "The Droplet embodies the chasm between electromagnetic chemistry and matter bound by the strong nuclear force.",
      "zh-CN": "水滴象征着电磁化学材料与强核力束缚物质之间难以逾越的技术鸿沟。",
    },
  },
  l1: {
    hook: {
      ru: "Как устроен зонд «Капля» (и чем он отличается от софона) — и бывает ли такое вещество на самом деле?",
      en: "What is the Droplet probe (vs. a sophon) — and does strong-interaction matter actually exist?",
      "zh-CN": "“水滴”探测器与“智子”有何不同？宇宙中真的存在强核力材料吗？",
    },
    copy: {
      ru: "Боевой зонд «Капля» (3,5 м) рядом с километровыми крейсерами земного флота — в отличие от микроскопического софона-протона, это макроскопический объект. Хотя сильное взаимодействие удерживает и обычные атомные ядра, макроскопическая сплошная ядерная материя в природе существует лишь в недрах нейтронных звёзд под гигантским тяготением, где чайная ложка вещества ядра весит миллиарды тонн.",
      en: "This 3.5 m Trisolaran Droplet glides past kilometer-scale human warships (distinct from a micro-sophon). While the strong force binds every atomic nucleus, bulk macroscopic nuclear matter exists in nature only inside neutron stars under colossal gravity, where a single teaspoon of core matter weighs billions of tons (~2.5×10¹² kg).",
      "zh-CN": "这艘仅3.5米长的“水滴”正在穿过公里级人类战舰方阵（不同于单质子展开的“智子”）。虽然强核力束缚着所有普通原子核，但在自然界中，宏观大块的强核力致密物质仅存在于巨大引力束缚的中子星内部——那里一茶匙核心物质重达数十亿吨（约 2.5×10¹² kg）。",
    },
    tryAction: {
      ru: "Сравните «Бой Судного дня», «Удар по антеннам ГВ» (смену Держателя меча) и осмотр 3,5 м, а затем изучите ядерную пасту внутри звезды.",
      en: "Compare the Doomsday Battle, the Swordholder GW-antenna strike, and macro inspection, then inspect neutron-star nuclear pasta.",
      "zh-CN": "切换“末日战役”、“摧毁引力波天线”（执剑人交接）与微距检视，随后探入中子星核面食。",
    },
  },
  l2: {
    copy: {
      ru: "В обычных материалах атомы удерживает электромагнетизм (~1 эВ на связь). Сильное ядерное взаимодействие в миллионы раз сильнее (~МэВ), но действует лишь на дистанции ~1–2 фм (10⁻¹⁵ м). В коре нейтронных звёзд конкуренция короткодействующего сильного притяжения и дальнодействующего кулоновского отталкивания протонов рождает фазы «ядерной пасты».",
      en: "Ordinary solids are bound by electromagnetism (~1 eV/bond). The strong force is millions of times stronger (~MeV) yet acts only across ~1–2 fm (10⁻¹⁵ m). Inside neutron-star crusts, competition between short-range strong attraction and long-range Coulomb repulsion creates liquid-crystal 'nuclear pasta' phases.",
      "zh-CN": "普通固体靠电磁力结合（约1 eV），强核力强百万倍（MeV级）但作用程仅约1–2飞米。在中子星内壳，短程强核吸引与长程库仑排斥的博弈催生了液晶般的“核面食”几何相。",
    },
    equations: [
      String.raw`\begin{aligned}P_F^{\text{NR}} &= \frac{(3\pi^2)^{2/3}\,\hbar^2}{5 m_n}\, n_n^{5/3} \\ &\sim 10^{31.5}\text{–}10^{32.5}\,\text{Pa}\;\;(\text{inner crust})\end{aligned}`,
      String.raw`\begin{aligned}\rho_0 &\approx 2.7 \times 10^{14}\,\text{g/cm}^3 \\ n_0 &\approx 0.16\,\text{fm}^{-3},\;\; P_F(n_0) \approx 5.6\times 10^{32}\,\text{Pa}\end{aligned}`,
    ],
  },
  l3: {
    copy: {
      ru: "Трёхмерные квантовые расчёты (**Xia et al., 2024**) показывают, что слой ядерной пасты составляет до ~25% массы внутренней коры нейтронной звезды, определяя её сдвиговую упругость и остывание, а набор фаз зависит от наклона энергии симметрии $L$.\n\n**Почему Капля из романа невозможна при нулевом давлении:** принцип запрета Паули создаёт колоссальное давление вырождения нейтронов ($P_F \\sim 10^{32}\\text{–}10^{33}\\text{ Па}$ на границе коры и ядра и $10^{33}\\text{–}10^{34}\\text{ Па}$ глубже во внешнем ядре с учётом отталкивания сильных сил). Без собственного тяготения масштаба $\\sim 1{,}4\\,M_\\odot$ (или гипотетической самосвязанной странной кварковой материи Бодмера — Виттена) макроскопический кусок ядерного вещества мгновенно взорвался бы.",
      en: "**Dense QCD (2024–2026):** Large-scale 3D quantum simulations show nuclear pasta occupies up to ~25% of a neutron star's inner-crust mass, governed by the nuclear symmetry-energy slope $L$. Why **Liu Cixin's zero-pressure Droplet fails**: Pauli exclusion generates enormous ideal neutron degeneracy pressure ($P_F \\sim 10^{32}\\text{–}10^{33}\\,\\text{Pa}$ near the crust–core boundary, reaching $10^{33}\\text{–}10^{34}\\,\\text{Pa}$ deeper in the outer core with repulsive strong interactions) — without $\\sim 1.4 M_\\odot$ gravity (or speculative Bodmer–Witten strange quark matter), bulk nuclear matter violently decompresses.",
      "zh-CN": "**致密 QCD 前沿（2024–2026）：** 大规模三维量子模拟表明，核面食可占中子星内壳质量约25%，其相序受核对称能斜率 $L$ 控制。**零压水滴为何在现实中不可能：** 泡利不相容原理产生高达 $P_F \\sim 10^{32}\\text{–}10^{33}\\,\\text{Pa}$ 的中子简并压（进入外核 $n \\gtrsim 2n_0$ 叠加核力排斥后达 $10^{33}\\text{–}10^{34}\\,\\text{Pa}$）——若没有约 $1.4 M_\\odot$ 引力束缚（或尚未证实的奇异夸克物质），宏观核物质会瞬间剧烈解压爆炸。",
    },
    equations: [
      String.raw`\mathcal{L}_{\text{QCD}} = \sum_f \bar{\psi}_f(i\gamma^\mu D_\mu - m_f)\psi_f - \tfrac{1}{4}G_{\mu\nu}^a G^{a\mu\nu}`,
      String.raw`E_{\text{sym}}(n) = J + L\frac{n-n_0}{3n_0} + \mathcal{O}\!\left(\tfrac{(n-n_0)^2}{n_0^2}\right)`,
    ],
    citations: [
      {
        label: "Caplan & Horowitz — Colloquium: Astromaterial Science and Nuclear Pasta (Rev. Mod. Phys. 89)",
        url: "https://arxiv.org/abs/1606.03646",
        year: "2017",
      },
      {
        label: "Xia, Maruyama, Yasutake et al. — Elastic Properties of 3D Nuclear Pasta (arXiv:2411.19013)",
        url: "https://arxiv.org/abs/2411.19013",
        year: "2024",
      },
    ],
  },
};

export const PHOTOID_TIME_ACT: ObservatoryActSpec = {
  id: "photoid-time",
  index: "06",
  book: 3,
  epistemic: "verified",
  shortNav: {
    ru: "Фотоид и время",
    en: "Photoid & Time",
    "zh-CN": "光粒与时间膨胀",
  },
  title: {
    ru: "Релятивистский удар (Фотоид) и замедление времени",
    en: "Relativistic Photoid Strike & Time Dilation",
    "zh-CN": "相对论光粒打击与时间膨胀",
  },
  storyMotif: {
    cosmos: {
      ru: "Точная кинематика СТО/ОТО: лоренц-фактор γ, разрушение звезды при Eₖ ≥ U☉ и замедление часов на миллионы лет.",
      en: "Exact SR/GR kinematics: Lorentz factor γ, stellar unbinding Eₖ ≥ U☉, and multi-million-year relativistic clock dilation.",
      "zh-CN": "精确狭义/广义相对论动力学：洛伦兹因子 γ、瓦解恒星的动能阈值 Eₖ ≥ U☉ 与跨越千万年的时间膨胀。",
    },
    book1: {
      ru: "Как крошечная частица, разогнанная почти до скорости света, несёт энергию целого астероида — и почему время на летящем корабле течёт медленнее.",
      en: "How a tiny object accelerated near light speed carries colossal energy — and why time slows dramatically aboard fast starships.",
      "zh-CN": "极小质量接近光速时如何携带着毁天灭地的动能，以及高速飞船上的时间为何骤然变慢。",
    },
    trilogy: {
      ru: "Световой снаряд уничтожает одно из трёх солнц Трисоляриса; позже Чэн Синь и Гуань Ифань у планеты Синяя переживают 12 дней, пока снаружи проходят 18,9 миллиона лет.",
      en: "A relativistic photoid shatters one of Trisolaris's three suns; later, Cheng Xin and Guan Yifan spend 12 days inside a death-line bubble near Planet Blue while 18.9 million years pass outside.",
      "zh-CN": "光粒摧毁三体三颗恒星之一；随后程心与关一帆在蓝星死线中仅度过12天，外界却已流逝1890万年。",
    },
    redemption: {
      ru: "Релятивистское замедление времени и «лестничная» миссия Юнь Тяньмина связывают человеческую жизнь с геологическими и космологическими эпохами.",
      en: "Relativistic time dilation and Yun Tianming's Staircase voyage bridge a single human lifespan across geological and cosmic epochs.",
      "zh-CN": "相对论时间膨胀与云天明的阶梯计划，将短暂的人生直接连接至数千万年的宇宙纪元。",
    },
  },
  l1: {
    hook: {
      ru: "Насколько близко к скорости света нужно разогнать тело, чтобы разрушить целую звезду?",
      en: "How close to light speed must a projectile fly to blow apart an entire star?",
      "zh-CN": "一颗光粒要多接近光速，才能彻底摧毁一整颗恒星？",
    },
    copy: {
      ru: "Чем ближе скорость к скорости света c, тем круче растёт кинетическая энергия: одна лишняя девятка (99,999% → 99,9999%) увеличивает энергию более чем втрое. Время на быстром корабле замедляется так сильно, что 12 дней на борту соответствуют миллионам лет снаружи.",
      en: "As speed nears light speed c, kinetic energy skyrockets — adding just one more '9' (99.999% → 99.9999%) more than triples the punch! At the same time, onboard clocks slow so drastically that millions of years can pass outside in 12 ship days.",
      "zh-CN": "速度越逼近光速 c，动能增长越恐怖——哪怕多加一个“9”（99.999% → 99.9999%），撞击能量就会猛增三倍以上！同时，飞船时钟会慢到船内仅过12天，外界便已流逝数百万年。",
    },
    tryAction: {
      ru: "Увеличьте массу снаряда и «девятки скорости», чтобы энергии удара хватило для полного разрушения звезды.",
      en: "Increase projectile mass and speed 'nines' until kinetic impact shatters the entire star!",
      "zh-CN": "增大光粒质量与“速度九位数”，直到撞击动能足以彻底瓦解整颗恒星！",
    },
  },
  l2: {
    copy: {
      ru: "Нижняя оценка гравитационной энергии связи Солнца (модель однородного шара) составляет $U_\\odot = 3GM_\\odot^2 / (5R_\\odot) \\approx 2{,}28 \\times 10^{41}\\text{ Дж}$ (для реальной центрально-конденсированной политропы $n=3$ она в ~3 раза выше, $\\sim 6{,}8 \\times 10^{41}\\text{ Дж}$). Чтобы преодолеть порог однородной сферы фотоидом массы $m$, требуется $\\gamma > 1 + U_\\odot/(mc^2)$: для тела $10^{20}\\text{ кг}$ нужно ~10 девяток ($\\gamma \\approx 7{,}07 \\times 10^4$, $E_k \\approx 6{,}36 \\times 10^{41}\\text{ Дж}$).",
      en: "The Sun's **uniform-sphere lower bound** gravitational binding energy is $U_\\odot = 3GM_\\odot^2 / (5R_\\odot) \\approx 2.28 \\times 10^{41}\\text{ J}$ (a realistic centrally condensed solar model is ~3× higher, $\\sim 6.8 \\times 10^{41}\\text{ J}$). Exceeding the uniform-sphere threshold takes $\\gamma > 1 + U_\\odot/(mc^2)$: a $10^{20}\\text{ kg}$ dwarf asteroid requires ~10 nines ($\\gamma \\approx 7.07 \\times 10^4$, $E_k \\approx 6.36 \\times 10^{41}\\text{ J}$).",
      "zh-CN": "太阳引力束缚能的**均匀球下界**为 $U_\\odot = 3GM_\\odot^2 / (5R_\\odot) \\approx 2.28 \\times 10^{41}\\text{ J}$（真实中心致密太阳多方模型约高出3倍，达 $\\sim 6.8 \\times 10^{41}\\text{ J}$）。越过均匀球阈值需 $\\gamma > 1 + U_\\odot/(mc^2)$：一颗 $10^{20}\\text{ kg}$ 矮小行星约需10个9（$\\gamma \\approx 7.07 \\times 10^4$，$E_k \\approx 6.36 \\times 10^{41}\\text{ J}$）。",
    },
    equations: [
      String.raw`\gamma = \frac{1}{\sqrt{1 - \beta^2}}, \qquad E_k = (\gamma - 1)\, m c^2`,
      String.raw`\begin{aligned}U_\odot^{\text{unif}} &= \frac{3 G M_\odot^2}{5 R_\odot} \approx 2.28 \times 10^{41}\,\text{J} \\ &\text{(polytrope } n\!=\!3:\;\sim 6.8\times 10^{41}\,\text{J)}\end{aligned}`,
    ],
  },
  l3: {
    copy: {
      ru: "При экстремальных значениях лоренц-фактора $\\gamma$ релятивистский снаряд интенсивно теряет энергию и разрушается при столкновении с фотонами реликтового излучения и межзвёздным газом (механизм, родственный порогу ГЗК около $5\\times 10^{19}\\text{ эВ}$ для протонов космических лучей).\n\n*Граница с каноном книги III:* в романе «Вечная жизнь Смерти» скачок на 18,9 млн лет за 12 дней возникает внутри «линии смерти» со сниженной скоростью света $c$. В реальной физике то же соотношение темпов даёт комбинация СТО и метрики Шварцшильда $d\\tau/dt = \\sqrt{(1 - r_s/r)(1 - \\beta_{\\text{loc}}^2)}$ без изменения локальной константы $c$.",
      en: "**Relativistic Astrophysics & Canon Boundary:** At extreme $\\gamma$, any projectile ablates rapidly against ISM gas and CMB photons (analogous to the GZK cutoff near $5\\times 10^{19}\\text{ eV}$ for cosmic-ray protons). *Book III distinction:* Cheng Xin & Guan Yifan's 12-day → 18.9M-year jump near Planet Blue arises in a fictional reduced-$c$ Death Line, whereas real physics reproduces that exact factor via SR + Schwarzschild GR $d\\tau/dt = \\sqrt{(1 - r_s/r)(1 - \\beta_{\\text{loc}}^2)}$ without altering local $c$.",
      "zh-CN": "**相对论天体物理与原著边界：** 在超高 $\\gamma$ 下弹丸会与微波背景光子及星际气体剧烈碰撞烧蚀（类比宇宙线质子约 $5\\times 10^{19}\\text{ eV}$ 的 GZK 截断）。*第三部对照：* 程心与关一帆在蓝星的12天→1890万年跳跃源于低光速“死线”黑域；真实物理则通过狭义与史瓦西广义相对论 $d\\tau/dt = \\sqrt{(1 - r_s/r)(1 - \\beta_{\\text{loc}}^2)}$ 在保持局域 $c$ 不变下实现相同效应。",
    },
    equations: [
      String.raw`\frac{d\tau}{dt} = \sqrt{\left(1 - \frac{r_s}{r}\right)\left(1 - \beta_{\text{loc}}^2\right)}`,
      String.raw`\Delta t_{\text{ext}} = \frac{\Delta \tau}{\sqrt{(1 - r_s/r)(1 - \beta_{\text{loc}}^2)}}`,
    ],
    citations: [
      {
        label: "Greisen (1966) & Zatsepin–Kuzmin (1966) — Ultra-High-Energy Cosmic Ray CMB Attenuation (GZK Cutoff)",
        url: "https://journals.aps.org/prl/abstract/10.1103/PhysRevLett.16.748",
        year: "1966",
      },
      {
        label: "Misner, Thorne & Wheeler — Gravitation (Relativistic Binding & Proper Time)",
        url: "https://press.princeton.edu/books/hardcover/9780691177793/gravitation",
        year: "2017",
      },
    ],
  },
};

export const POCKET_UNIVERSE_ACT: ObservatoryActSpec = {
  id: "pocket-universe",
  index: "09",
  book: 3,
  epistemic: "fiction-bridge",
  shortNav: {
    ru: "Мини-вселенная 647",
    en: "Pocket 647",
    "zh-CN": "647号小宇宙",
  },
  title: {
    ru: "Мини-вселенные, кротовые норы и баланс массы космоса",
    en: "Pocket Universes, Wormholes & Cosmic Mass Ledger",
    "zh-CN": "小宇宙、虫洞与宇宙质量账本",
  },
  storyMotif: {
    cosmos: {
      ru: "Геометрия горловины Морриса–Торна и критическая плотность Вселенной ρc: сколько вещества решает судьбу расширения.",
      en: "Morris–Thorne wormhole throat geometry & critical cosmic density ρc: how total mass decides expansion vs recollapse.",
      "zh-CN": "莫里斯-索恩虫洞喉部几何与宇宙临界密度 ρc：总质量如何决定宇宙膨胀或坍缩。",
    },
    book1: {
      ru: "Может ли Вселенная сжаться обратно, если в ней окажется слишком мало вещества?",
      en: "Could a Universe fail to recollapse if too little matter remains inside it?",
      "zh-CN": "如果宇宙中的物质减少到临界值以下，它还会重新坍缩吗？",
    },
    trilogy: {
      ru: "Финал «Вечной жизни Смерти»: «Возвращенцы» просят цивилизации вернуть массу из мини-вселенных (как 647-я), иначе космос не сможет перезапуститься.",
      en: "Climax of Death's End: the Returners broadcast a plea to return mass hidden inside pocket universes like #647 so the cosmos can recollapse and reboot.",
      "zh-CN": "《死神永生》终章：归零者广播呼吁所有文明归还藏匿在647号等小宇宙中的质量，否则大宇宙将无法坍缩重启。",
    },
    redemption: {
      ru: "В «Возрождении времени» устройство мини-вселенных и оставленная в 647-й пятикилограммовая экосистема решают, хватит ли массы Вселенной на новый цикл.",
      en: "In The Redemption of Time, pocket-universe architecture and the 5-kilogram ecosystem left behind become the pivot of cosmic renewal.",
      "zh-CN": "在《观想之宙》中，小宇宙架构与647号留下的五公斤生态球成为宇宙循环重启的关键节点。",
    },
  },
  l1: {
    hook: {
      ru: "Как «спрятанная» масса меняет судьбу всей Вселенной?",
      en: "How can hiding matter in pocket universes change the fate of the entire cosmos?",
      "zh-CN": "把物质藏进“小宇宙”，为什么会改变整个大宇宙的命运？",
    },
    copy: {
      ru: "Гравитация тормозит разлёт галактик. Если вещества достаточно, расширение со временем сменится сжатием. Но если заметная доля массы уведена в обособленные «мини-вселенные», притяжения не хватит, и космос продолжит расширяться и остывать без конца.",
      en: "Gravity acts like a brake pulling galaxies back together. With enough matter, expansion halts and reverses. Hide too much mass inside pocket universes, and the brake fails — the cosmos expands forever into a cold, dark future!",
      "zh-CN": "引力就像拉住星系的刹车。物质足够多时，膨胀会停下并重新坍缩；若文明把过多质量藏进“口袋小宇宙”，刹车就会失效，宇宙将永远膨胀直至寒冷热寂！",
    },
    tryAction: {
      ru: "Сдвигайте ползунок «Доля спрятанной материи (%)» и найдите порог, после которого сжатие сменяется бесконечным расширением.",
      en: "Drag the 'Matter hidden away (%)' slider and find the exact tipping point where recollapse flips to eternal expansion!",
      "zh-CN": "拖动“藏匿物质比例 (%)”滑块，寻找宇宙从坍缩重启翻转为永恒膨胀的临界点！",
    },
  },
  l2: {
    copy: {
      ru: "Диаграмма погружения проходимой горловины Морриса–Торна $z(r) = \\pm 2\\sqrt{b_0(r - b_0)}$ соединяет большой космос с мини-вселенной № 647 (где в недрах светится оставленная 5-килограммовая экосфера). Критическая плотность Вселенной $\\rho_c = 3H_0^2/(8\\pi G) \\approx 8{,}5 \\times 10^{-27}\\text{ кг/м}^3$ (примерно 5 протонов на кубометр). Ползунок изъятия массы — наглядная учебная модель баланса $\\Omega_{\\text{tot}}$ относительно $\\Omega_{\\text{crit}} = 1$.",
      en: "The Morris–Thorne traversable wormhole embedding $z(r) = \\pm 2\\sqrt{b_0(r - b_0)}$ links the parent cosmos to Pocket #647 (housing the glowing 5-kg ecological sphere left behind). Critical cosmic density is $\\rho_c = 3H_0^2/(8\\pi G) \\approx 8.5 \\times 10^{-27}\\text{ kg/m}^3$ (only ~5 protons per cubic meter!). The withdrawal slider is an illustrative toy mass-ledger comparing $\\Omega_{\\text{tot}}$ against $\\Omega_{\\text{crit}} = 1$.",
      "zh-CN": "可穿越的莫里斯-索恩虫洞嵌入曲面 $z(r) = \\pm 2\\sqrt{b_0(r - b_0)}$ 将大宇宙与647号小宇宙（内部留有发光的5公斤生态球）相连。宇宙临界密度仅为 $\\rho_c = 3H_0^2/(8\\pi G) \\approx 8.5 \\times 10^{-27}\\text{ kg/m}^3$（每立方米仅约5个质子）。质量藏匿滑块是用于演示 $\\Omega_{\\text{tot}}$ 对比 $\\Omega_{\\text{crit}} = 1$ 的教学模型。",
    },
    equations: [
      String.raw`z(r) = \pm 2\sqrt{b_0(r - b_0)} \quad (r \ge b_0)`,
      String.raw`\rho_c = \frac{3 H_0^2}{8\pi G} \approx 8.5 \times 10^{-27}\,\text{kg/m}^3`,
    ],
  },
  l3: {
    copy: {
      ru: "Макроскопическая проходимая горловина Морриса — Торна нарушает усреднённое нулевое энергетическое условие (ANEC), хотя в моделях квантовой гравитации (**Maldacena, Milekhin & Popov**) рассматриваются микроскопические кротовые норы, поддерживаемые эффектом Казимира фермионов.\n\nПо данным наблюдений **Planck + DESI (2025–2026)**, в нашей Вселенной доля материи составляет $\\Omega_m \\approx 0{,}31$, а тёмной энергии — $\\Omega_{\\text{DE}} \\approx 0{,}69$. Поэтому её космологическая судьба зависит не от малого дефицита вещества, а от эволюции уравнения состояния тёмной энергии ($w_0, w_a$).",
      en: "**GR & 2026 Cosmology:** (1) Macroscopic Morris–Thorne wormholes violate the Averaged Null Energy Condition (ANEC), though quantum-gravity work (Maldacena–Milekhin–Popov; ER=EPR) explores Casimir-supported traversable throats. (2) In our actual Universe (Planck + DESI 2025–2026), $\\Omega_m \\approx 0.31$ and $\\Omega_{\\text{DE}} \\approx 0.69$ — cosmic fate hinges on whether dynamical dark energy ($w_0, w_a$) decays toward negative potential rather than a few kilograms of matter.",
      "zh-CN": "**广义相对论与2026宇宙学：** ① 宏观可穿越虫洞违反平均零能量条件（ANEC），而量子引力（Maldacena–Milekhin–Popov；ER=EPR）正研究费米子卡西米尔效应支撑的微观虫洞；② 在真实宇宙（Planck + DESI 2025–2026）中 $\\Omega_m \\approx 0.31$、$\\Omega_{\\text{DE}} \\approx 0.69$，宇宙终局取决于演化暗能量（$w_0, w_a$）的势能符号而非区区几公斤物质。",
    },
    equations: [
      String.raw`ds^2 = -c^2 dt^2 + \frac{dr^2}{1 - b(r)/r} + r^2 d\Omega^2`,
      String.raw`\Omega_{\text{tot}} = \Omega_m + \Omega_{\text{DE}} = 1 - \Omega_k`,
    ],
    citations: [
      {
        label: "Morris & Thorne — Wormholes in Spacetime and Their Use for Interstellar Travel (Am. J. Phys. 56)",
        url: "https://pubs.aip.org/aapt/ajp/article/56/5/395/1053159",
        year: "1988",
      },
      {
        label: "Maldacena, Milekhin & Popov — Traversable wormholes in four dimensions (CQG)",
        url: "https://arxiv.org/abs/1807.04726",
        year: "2023",
      },
    ],
  },
};

export const REDEMPTION_TIME_ACT: ObservatoryActSpec = {
  id: "redemption-time",
  index: "10",
  book: 4,
  epistemic: "book4-bridge",
  shortNav: {
    ru: "Возрождение времени",
    en: "Redemption of Time",
    "zh-CN": "观想之宙",
  },
  title: {
    ru: "10D Калаби–Яу, стрела времени и циклическая космология (CCC)",
    en: "10D Calabi–Yau, Arrow of Time & Cyclic Cosmology (CCC)",
    "zh-CN": "十维卡拉比-丘、时间之箭与共形循环宇宙（CCC）",
  },
  storyMotif: {
    cosmos: {
      ru: "Компактификация 10D → 4D (квинтика Калаби–Яу) и конформная циклическая космология Meissner & Penrose (2025).",
      en: "10D → 4D string compactification (Calabi–Yau quintic) & Meissner–Penrose (2025) Conformal Cyclic Cosmology.",
      "zh-CN": "十维至四维紧致化（卡拉比-丘五次流形）与 Meissner–Penrose（2025）共形循环宇宙学。",
    },
    book1: {
      ru: "Почему время течёт только вперёд и может ли остывшая Вселенная породить новый Большой взрыв?",
      en: "Why does time flow only forward — and could a cold far-future Universe ever spark a new Big Bang?",
      "zh-CN": "时间为何只向前流逝？冰冷的远未来宇宙又能否孕育全新的大爆炸？",
    },
    trilogy: {
      ru: "За горизонтом «Вечной жизни»: идея десятимерного «Эдема» и великого перезапуска космоса.",
      en: "Beyond Death's End: the vision of a primordial 10-dimensional cosmos and a grand cosmic reboot.",
      "zh-CN": "越过《死神永生》的终章：关于原初十维“伊甸园”与宇宙重启的终极构想。",
    },
    redemption: {
      ru: "«Возрождение времени» (Баошу, авторизованное продолжение): Юнь Тяньмин оказывается в войне между Хозяином (возврат к 10D-свету) и Соглядатаем (сброс к 0D и остановке времени).",
      en: "The Redemption of Time (Baoshu's authorized sequel): Yun Tianming enters a cosmic struggle between the Master (rebooting the 10D universe of light) and the Lurker (driving reality to 0D timelessness).",
      "zh-CN": "《三体X：观想之宙》（宝树授权续作）：云天明卷入“主宰”（重启十维光之宇宙）与“潜伏者”（将宇宙推向零维停滞）之间的终极之战。",
    },
  },
  l1: {
    hook: {
      ru: "Может ли конец нашей Вселенной стать началом следующей — и где прячутся лишние измерения?",
      en: "Could the cold end of our Universe become the start of the next — and where do extra dimensions hide?",
      "zh-CN": "我们宇宙冰冷的终结，能否成为下一个宇宙的开端？多余的维度又藏在哪里？",
    },
    copy: {
      ru: "Посмотрите на садовый шланг: издалека он кажется плоской линией, но вблизи это объёмная трубка. Физики предполагают, что так же в каждой точке космоса свёрнуты ещё 6 крошечных измерений (фигура в центре), а кольца вокруг показывают рождение новых эонов из остывшего старого.",
      en: "A garden hose looks like a 1D line from far away, yet up close it curls into a round tube. String theory imagines 6 tiny dimensions curled like that inside every point (center crystal), while the rings trace cosmic aeons rebooting from one cold Universe into the next.",
      "zh-CN": "远看花园水管像一根一维细线，走近才见它卷曲成三维圆管。中心晶体象征在空间每点卷缩的6个微小额外维，外围光环则展示旧宇宙在冰冷终局后重启新世代的循环模型。",
    },
    tryAction: {
      ru: "Проведите ползунок «Эволюция эона» до конца (переход к новому циклу) и поверните угол проекции.",
      en: "Drag 'Aeon evolution' all the way to the Conformal Crossover and rotate the projection angle.",
      "zh-CN": "将“世代演化”滑块拉至共形跨越点，并旋转额外维投影角。",
    },
  },
  l2: {
    copy: {
      ru: "Проекция комплексной кривой $z_1^5 + z_2^5 = 1 \\subset \\mathbb{C}^2$ (сечение шестимерной квинтики Калаби–Яу) иллюстрирует компактификацию шести скрытых измерений. Циклическая эволюция сопоставляет рост космической энтропии от $\\sim 10^{88}\\,k_B$ в эпоху излучения (через $\\sim 10^{104}\\,k_B$ от современных СМЧД, Egan & Lineweaver 2010) до $\\sim 3\\times 10^{122}\\,k_B$ на горизонте де Ситтера.",
      en: "Projecting the complex curve $z_1^5 + z_2^5 = 1 \\subset \\mathbb{C}^2$ (an affine patch of the 6D Fermat Calabi–Yau quintic) illustrates six compactified extra dimensions. Conformal cyclic evolution tracks entropy growth from $\\sim 10^{88}\\,k_B$ in early radiation (passing today's SMBH-dominated $\\sim 10^{104}\\,k_B$, Egan & Lineweaver 2010) to $\\sim 3\\times 10^{122}\\,k_B$ at the de Sitter horizon.",
      "zh-CN": "复曲线 $z_1^5 + z_2^5 = 1 \\subset \\mathbb{C}^2$（卡拉比-丘五次三维流形的仿射二维截面）展示六个紧致化额外维。共形循环演化刻画宇宙熵从早期辐射 $\\sim 10^{88}\\,k_B$（经如今超大质量黑洞主导的 $\\sim 10^{104}\\,k_B$，Egan & Lineweaver 2010）升至德西特视界 $\\sim 3\\times 10^{122}\\,k_B$。",
    },
    equations: [
      String.raw`z_1^5 + z_2^5 = 1 \subset \mathbb{C}^2 \quad (\text{Calabi–Yau quintic slice})`,
      String.raw`\hat{g}_{\mu\nu} = \Omega^2 g_{\mu\nu} \qquad (\mathcal{I}^+_{\text{Aeon }N} \longleftrightarrow \mathcal{B}_{\text{Aeon }N+1})`,
    ],
  },
  l3: {
    copy: {
      ru: "В работе **Meissner & Penrose (2025)** (`arXiv:2503.24263`) уточнён физический механизм сшивки эонов в конформной циклической космологии (**CCC**) через эпоху гравитационных волн и сохранение массы-энергии на границе, связывающее гипотетические «точки Хокинга» в CMB с испарением сверхмассивных чёрных дыр предыдущего эона.\n\n*Граница с романом:* мифологическое противостояние «Хозяина и Соглядатая» у Баошу — художественная аллегория. В теоретической физике конкурируют модели **CCC**, петлевого Большого отскока (**LQC**) и вечной инфляции, а направленность времени задаётся малой начальной энтропией тензора Вейля (Гипотеза Прошлого).",
      en: "**2025–2026 Theoretical Cosmology Frontier:** **Meissner & Penrose (2025)** (`arXiv:2503.24263`) formalized the **CCC** aeon crossover via a Gravitational Wave Epoch (GWE) and boundary mass-energy conservation linking putative CMB 'Hawking points' to evaporated SMBHs of the prior aeon. *Epistemic distinction:* Baoshu's Master vs. Lurker war is mythic fiction; real physics compares **CCC**, **Loop Quantum Big Bounce**, and **Eternal Inflation**, with the thermodynamic arrow of time anchored by the low-entropy Weyl Curvature / Past Hypothesis.",
      "zh-CN": "**2025–2026 理论宇宙学前沿：** **Meissner & Penrose（2025）**（`arXiv:2503.24263`）通过“引力波纪元（GWE）”与边界质能守恒，形式化了**共形循环宇宙（CCC）**的世代衔接，将微波背景中的假想“霍金点”与上一世代超大质量黑洞蒸发相连。*科学界线：* 宝树笔下的“主宰 vs 潜伏者”属于神话隐喻；真实物理学正检验 **CCC**、**圈量子大反弹（LQC）**与**永恒暴胀**，时间之箭源于低熵外尔曲率（过去假说）。",
    },
    equations: [
      String.raw`C_{\alpha\beta\gamma\delta}\big|_{\mathcal{B}} = 0 \quad \text{(Weyl Curvature Hypothesis)}`,
      String.raw`S_{\text{dS}} = \frac{\pi k_B c^5}{\hbar G H_\Lambda^2} = \frac{3\pi k_B c^3}{\hbar G \Lambda} \approx 3 \times 10^{122}\,k_B`,
    ],
    citations: [
      {
        label: "Meissner & Penrose — The Physics of Conformal Cyclic Cosmology (arXiv:2503.24263)",
        url: "https://arxiv.org/abs/2503.24263",
        year: "2025",
      },
      {
        label: "Hanson — Visualizing Calabi–Yau Manifolds (Indiana Univ. / String Compactification)",
        url: "https://legacy.cs.indiana.edu/~hanson/calabiyau/",
        year: "1994",
      },
      {
        label: "Ashtekar & Singh — Loop Quantum Cosmology & Big Bounce Review (CQG 28)",
        url: "https://arxiv.org/abs/1108.0893",
        year: "2011",
      },
    ],
  },
};
