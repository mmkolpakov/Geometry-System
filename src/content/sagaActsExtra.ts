import type { ObservatoryActSpec } from "./acts";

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
      ru: "Существует ли во Вселенной «материал сильного взаимодействия» на самом деле?",
      en: "Does real 'strong-interaction material' actually exist in the Universe?",
      "zh-CN": "宇宙中真的存在“强互作用力材料”吗？",
    },
    copy: {
      ru: "Да, но только внутри нейтронных звёзд. Там огромная гравитация сжимает ядра атомов так плотно, что они сливаются в вытянутые нити, капли и слои — физики называют эту структуру «ядерной пастой». Без внешнего давления звезды такой фрагмент мгновенно разлетелся бы.",
      en: "Yes — but only inside neutron stars! Crushing gravity squeezes atomic nuclei so tightly that they merge into bizarre droplets, rods, and sheets that astrophysicists call 'nuclear pasta'. Without a star's weight holding it together, a chunk would explode instantly!",
      "zh-CN": "存在——但只在中子星内部！恐怖的引力把原子核压得紧密相贴，融合成球团、长棒与薄层，天体物理学家称之为“核面食”。若失去中子星的巨压，这样的材料会在瞬间炸裂！",
    },
    tryAction: {
      ru: "Переключитесь на «Ядерная паста КХД» и потяните ползунок плотности — увидите переход от капель к стержням и листам.",
      en: "Switch to 'QCD Nuclear Pasta' and sweep the density slider from droplets (gnocchi) to rods (spaghetti) and sheets (lasagna).",
      "zh-CN": "切换至“QCD 核面食相”并拖动密度滑块，亲眼观察核团、长棒与千层面相变。",
    },
  },
  l2: {
    copy: {
      ru: "В обычных материалах атомы удерживает электромагнетизм (~1 эВ на связь). Сильное ядерное взаимодействие в миллионы раз сильнее (~МэВ), но действует лишь на дистанции ~1–2 фм (10⁻¹⁵ м). В коре нейтронных звёзд конкуренция короткодействующего сильного притяжения и дальнодействующего кулоновского отталкивания протонов рождает фазы «ядерной пасты».",
      en: "Ordinary solids are bound by electromagnetism (~1 eV/bond). The strong force is millions of times stronger (~MeV) yet acts only across ~1–2 fm (10⁻¹⁵ m). Inside neutron-star crusts, competition between short-range strong attraction and long-range Coulomb repulsion creates liquid-crystal 'nuclear pasta' phases.",
      "zh-CN": "普通固体靠电磁力结合（约1 eV），强核力强百万倍（MeV级）但作用程仅约1–2飞米。在中子星内壳，短程强核吸引与长程库仑排斥的博弈催生了液晶般的“核面食”几何相。",
    },
    equations: [
      String.raw`P_F = \frac{(3\pi^2)^{2/3}\,\hbar^2}{5 m_n}\, n_n^{5/3} \sim 10^{33}\text{–}10^{34}\,\text{Pa}`,
      String.raw`\rho_0 \approx 2.7 \times 10^{14}\,\text{g/cm}^3 \quad (n_0 \approx 0.16\,\text{fm}^{-3})`,
    ],
  },
  l3: {
    copy: {
      ru: "**КХД плотной материи (2024–2026):** 3D-квантовые симуляции показывают, что слой ядерной пасты составляет до ~25% массы внутренней коры нейтронной звезды (управляя её упругостью и магнито-тепловой эволюцией), а наклон энергии симметрии $L$ определяет набор фаз. Почему **Капля Лю Цысиня невозможна при нулевом внешнем давлении**: принцип запрета Паули создаёт колоссальное давление вырождения нейтронов $P_F \sim 10^{33}\text{ Па}$ — без гравитации $\sim 1.4 M_\odot$ (или гипотетической самосвязанной странной кварковой материи Бодмера–Виттена) ядерное вещество декомпрессируется со взрывом.",
      en: "**Dense QCD (2024–2026):** Large-scale 3D quantum simulations show nuclear pasta occupies up to ~25% of a neutron star's inner-crust mass, governed by the nuclear symmetry-energy slope $L$. Why **Liu Cixin's zero-pressure Droplet fails**: Pauli exclusion generates enormous neutron degeneracy pressure $P_F \sim 10^{33}\,\text{Pa}$ — without $\sim 1.4 M_\odot$ gravity (or speculative Bodmer–Witten strange quark matter), bulk nuclear matter violently decompresses.",
      "zh-CN": "**致密 QCD 前沿（2024–2026）：** 大规模三维量子模拟表明，核面食可占中子星内壳质量约25%，其相序受核对称能斜率 $L$ 控制。**零压水滴为何在现实中不可能：** 泡利不相容原理产生高达 $P_F \sim 10^{33}\,\text{Pa}$ 的中子简并压——若没有约 $1.4 M_\odot$ 引力束缚（或尚未证实的奇异夸克物质），宏观核物质会瞬间剧烈解压爆炸。",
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
        label: "3D Quantum Simulations of Neutron Star Nuclear Pasta & Symmetry Energy Constraints (arXiv)",
        url: "https://arxiv.org/abs/2311.01105",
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
      ru: "Точная кинематика СТО/ОТО: лоренц-фактор γ, разрушение звезды энергией E_k ≥ U_☉ и замедление часов на миллионы лет.",
      en: "Exact SR/GR kinematics: Lorentz factor γ, stellar unbinding E_k ≥ U_☉, and multi-million-year relativistic clock dilation.",
      "zh-CN": "精确狭义/广义相对论动力学：洛伦兹因子 γ、瓦解恒星的动能阈值 E_k ≥ U_☉ 与跨越千万年的时间膨胀。",
    },
    book1: {
      ru: "Как крошечная частица, разогнанная почти до скорости света, несёт энергию целого астероида — и почему время на летящем корабле течёт медленнее.",
      en: "How a tiny object accelerated near light speed carries colossal energy — and why time slows dramatically aboard fast starships.",
      "zh-CN": "极小质量接近光速时如何携带着毁天灭地的动能，以及高速飞船上的时间为何骤然变慢。",
    },
    trilogy: {
      ru: "Световой снаряд уничтожает звезду Трисоляриса; позже Чэн Синь и АА у планеты Синяя переживают 12 дней, пока снаружи проходят 18,9 миллиона лет.",
      en: "A relativistic photoid shatters Trisolaris's star; later, Cheng Xin and AA experience 12 days inside a death-line bubble while 18.9 million years pass outside.",
      "zh-CN": "光粒摧毁三体母恒星；随后程心与艾AA在蓝星死线中仅度过十余天，外界却已沧海桑田1890万年。",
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
      ru: "Чем ближе скорость к скорости света c, тем круче растёт кинетическая энергия: добавление одной девятки (99,999% → 99,9999%) увеличивает энергию более чем втрое. Одновременно часы на быстром корабле замедляются так сильно, что за 12 дней на борту снаружи проходят миллионы лет.",
      en: "As speed nears light speed c, kinetic energy skyrockets — adding just one more '9' (99.999% → 99.9999%) more than triples the punch! At the same time, onboard clocks slow so drastically that millions of years can pass outside in 12 ship days.",
      "zh-CN": "速度越逼近光速 c，动能增长越恐怖——哪怕多加一个“9”（99.999% → 99.9999%），撞击能量就会猛增三倍以上！同时，飞船时钟会慢到船内仅过12天，外界便已流逝数百万年。",
    },
    tryAction: {
      ru: "Меняйте массу и «девятки скорости», чтобы превысить энергию гравитационной связи Солнца E_k ≥ U_☉.",
      en: "Sweep impactor mass and speed 'nines' until kinetic energy crosses the Sun's binding threshold E_k ≥ U_☉!",
      "zh-CN": "拖动质量与“光速九位数”滑块，直到动能跨越瓦解太阳的引力束缚阈值 E_k ≥ U_☉！",
    },
  },
  l2: {
    copy: {
      ru: "Гравитационная энергия связи Солнца составляет U_☉ = 3GM_☉² / (5R_☉) ≈ 2.28 × 10⁴¹ Дж. Чтобы разрушить звезду фотоидом массы m, требуется лоренц-фактор γ > 1 + U_☉/(mc²): для «капли» массой 1000 тонн нужно ~35 девяток после запятой, а для астероида 10¹⁸ кг достаточно ~10 девяток (γ ≈ 7 × 10⁴).",
      en: "The Sun's gravitational binding energy is U_☉ = 3GM_☉² / (5R_☉) ≈ 2.28 × 10⁴¹ J. Unbinding it requires γ > 1 + U_☉/(mc²): a 1,000-ton projectile would need ~35 nines of c, whereas a 10¹⁸ kg dwarf-asteroid needs ~10 nines (γ ≈ 7 × 10⁴).",
      "zh-CN": "太阳的引力束缚能约为 U_☉ = 3GM_☉² / (5R_☉) ≈ 2.28 × 10⁴¹ 焦耳。要瓦解恒星需要 γ > 1 + U_☉/(mc²)：千吨弹丸需要小数点后约35个9，而 10¹⁸ kg 小行星级质量只需约10个9（γ ≈ 7 × 10⁴）。",
    },
    equations: [
      String.raw`\gamma = \frac{1}{\sqrt{1 - \beta^2}}, \qquad E_k = (\gamma - 1)\, m c^2`,
      String.raw`U_\odot = \frac{3 G M_\odot^2}{5 R_\odot} \approx 2.28 \times 10^{41}\,\text{J}`,
    ],
  },
  l3: {
    copy: {
      ru: "**Релятивистская астрофизика и предел ГЗК (GZK):** при сверхвысоких γ частица в межзвёздном пространстве неизбежно тормозится на фотонах реликтового излучения (CMB) и межзвёздном газе (фоторождение пионов / пар e⁺e⁻) — макроскопический «фотоид» при γ ≫ 10⁴ испарится в столкновении с водородом ISM задолго до цели. А в модели **замедления времени** объединены СТО и ОТО (метрика Шварцшильда для локальной скорости $\\beta_{\\text{loc}}$): $d\\tau/dt = \\sqrt{(1 - r_s/r)(1 - \\beta_{\\text{loc}}^2)}$, что честно воспроизводит эффект «18,9 млн лет за 12 суток» без нарушения локальной инвариантности $c$.",
      en: "**Relativistic Astrophysics & GZK Drag:** At extreme γ, any macroscopic projectile suffers catastrophic ablation against interstellar hydrogen and CMB photons (pair & pion production). Our **time-dilation clock** combines exact SR + Schwarzschild GR for local shell velocity $\\beta_{\\text{loc}}$: $d\\tau/dt = \\sqrt{(1 - r_s/r)(1 - \\beta_{\\text{loc}}^2)}$, showing how extreme velocity or proximity to $r_s$ genuinely produces an 18.9-million-year external jump in 12 proper days without violating local invariance of $c$.",
      "zh-CN": "**相对论天体物理与 GZK 阻滞：** 在超高 γ 下，任何宏观弹丸都会与星际介质氢原子及微波背景光子剧烈碰撞（产生电子对与π介子）而迅速烧蚀。本模型结合狭义与史瓦西广义相对论（局域速度 $\\beta_{\\text{loc}}$）：$d\\tau/dt = \\sqrt{(1 - r_s/r)(1 - \\beta_{\\text{loc}}^2)}$，在不违背局域光速不变的前提下精确演示“船内12天、外界千万年”。",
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
      ru: "Геометрия горловины Морриса–Торна и критическая плотность Вселенной ρ_c: сколько вещества решает судьбу расширения.",
      en: "Morris–Thorne wormhole throat geometry & critical cosmic density ρ_c: how total mass decides expansion vs recollapse.",
      "zh-CN": "莫里斯-索恩虫洞喉部几何与宇宙临界密度 ρ_c：总质量如何决定宇宙膨胀或坍缩。",
    },
    book1: {
      ru: "Может ли Вселенная сжаться обратно, если в ней окажется слишком мало вещества?",
      en: "Could a Universe fail to recollapse if too little matter remains inside it?",
      "zh-CN": "如果宇宙中的物质减少到临界值以下，它还会重新坍缩吗？",
    },
    trilogy: {
      ru: "Финал «Вечной жизни»: «Возвращенцы» просят цивилизации вернуть массу из мини-вселенных (как 647-я), иначе космос не сможет перезапуститься.",
      en: "Climax of Death's End: the Returners broadcast a plea to return mass hidden inside pocket universes like #647 so the cosmos can recollapse and reboot.",
      "zh-CN": "《死神永生》终章：归零者广播呼吁所有文明归还藏匿在647号等小宇宙中的质量，否则大宇宙将无法坍缩重启。",
    },
    redemption: {
      ru: "В «Возрождении времени» устройство мини-вселенных и оставленная в 647-й пятикилограммовая экосистема решают, хватит ли массе Вселенной на новый цикл.",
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
      ru: "Сдвигайте ползунок «Масса в мини-вселенных» и найдите порог, после которого сжатие сменяется бесконечным расширением.",
      en: "Drag the 'Mass hidden in pocket universes' slider and find the exact tipping point where recollapse flips to Heat Death!",
      "zh-CN": "拖动“被小宇宙藏匿的质量”滑块，寻找宇宙从坍缩重启翻转为永恒热寂的临界点！",
    },
  },
  l2: {
    copy: {
      ru: "3D-поверхность показывает диаграмму погружения проходимой кротовой норы Морриса–Торна z(r) = 2√(b₀(r − b₀)), соединяющей большой космос с мини-вселенной. Критическая плотность Вселенной ρ_c = 3H₀²/(8πG) ≈ 8.5 × 10⁻²⁷ кг/м³ (примерно 5 протонов на кубометр).",
      en: "The 3D mesh renders a Morris–Thorne traversable wormhole embedding z(r) = 2√(b₀(r − b₀)) linking the parent cosmos to Pocket #647. Critical cosmic density is ρ_c = 3H₀²/(8πG) ≈ 8.5 × 10⁻²⁷ kg/m³ (only ~5 protons per cubic meter!).",
      "zh-CN": "三维曲面展示连接大宇宙与647号小宇宙的莫里斯-索恩虫洞嵌入图 z(r) = 2√(b₀(r − b₀))。宇宙临界密度仅为 ρ_c = 3H₀²/(8πG) ≈ 8.5 × 10⁻²⁷ kg/m³（每立方米约5个质子）。",
    },
    equations: [
      String.raw`z(r) = \pm 2\sqrt{b_0(r - b_0)} \quad (r \ge b_0)`,
      String.raw`\rho_c = \frac{3 H_0^2}{8\pi G} \approx 8.5 \times 10^{-27}\,\text{kg/m}^3`,
    ],
  },
  l3: {
    copy: {
      ru: "**ОТО и космология 2026:** 1) Проходимая горловина Морриса–Торна требует нарушения усреднённого нулевого энергетического условия (ANEC) — хотя в квантовой гравитации (Maldacena–Milekhin–Popov; ER=EPR) изучаются микроскопические проходимые кротовые норы за счёт эффекта Казимира фермионов. 2) В нашей реальной Вселенной (Planck + DESI 2025–2026) Ω_m ≈ 0.31 и Ω_Λ ≈ 0.69 — её судьба зависит не от «недостающих 5 кг», а от того, ослабевает ли тёмная энергия (w₀, wₐ) до отрицательных значений потенциала.",
      en: "**GR & 2026 Cosmology:** (1) Macroscopic Morris–Thorne wormholes violate the Averaged Null Energy Condition (ANEC), though quantum-gravity work (Maldacena–Milekhin–Popov; ER=EPR) explores Casimir-supported traversable throats. (2) In our actual Universe (Planck + DESI 2025–2026), Ω_m ≈ 0.31 and Ω_DE ≈ 0.69 — cosmic fate hinges on whether dynamical dark energy ($w_0, w_a$) decays toward negative potential rather than a few kilograms of matter.",
      "zh-CN": "**广义相对论与2026宇宙学：** ① 宏观可穿越虫洞违反平均零能量条件（ANEC），而量子引力（Maldacena–Milekhin–Popov；ER=EPR）正研究费米子卡西米尔效应支撑的微观虫洞；② 在真实宇宙（Planck + DESI 2025–2026）中 Ω_m ≈ 0.31、Ω_DE ≈ 0.69，宇宙终局取决于演化暗能量（$w_0, w_a$）的势能符号而非区区几公斤物质。",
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
      ru: "В теории струн 6 дополнительных измерений не исчезли, а свёрнуты в микроскопические многообразия Калаби–Яу в каждой точке пространства. А в циклической модели Роджера Пенроуза остывшая безмассовая Вселенная теряет физический масштаб и конформно переходит в новый Большой взрыв.",
      en: "In string theory, 6 extra dimensions weren't destroyed in a war — they are curled into tiny intricate shapes (Calabi–Yau manifolds) at every point in space. Meanwhile, Nobel laureate Roger Penrose proposed that a cold, massless far future loses all sense of scale and smoothly becomes the next Big Bang!",
      "zh-CN": "在弦论中，多余的六个维度并非毁于战争，而是蜷缩在空间每一点的精巧几何（卡拉比-丘流形）里。诺奖得主罗杰·彭罗斯更提出：遥远冰冷的无质量未来会失去尺度概念，平滑衔接成下一次大爆炸！",
    },
    tryAction: {
      ru: "Проведите ползунок «Эволюция эона» до конца (переход к новому эону) и покрутите угол проекции Калаби–Яу α.",
      en: "Drag 'Aeon evolution' all the way to the Conformal Crossover and rotate the Calabi–Yau projection angle α.",
      "zh-CN": "将“世代演化”滑块拉至共形跨越点，并旋转卡拉比-丘流形投影角 α。",
    },
  },
  l2: {
    copy: {
      ru: "На экране — точная 3D-проекция комплексной квинтики Калаби–Яу z₁⁵ + z₂⁵ = 1 (модель 6 свёрнутых измерений 10D-теории струн). Ползунок «Эволюция эона» сопоставляет рост энтропии Вселенной (от ~10⁸⁸ в начале до ~10¹²² на горизонте де Ситтера) с гипотезой конформного перехода в следующий эон.",
      en: "Shown live is a 3D projection of the Fermat Calabi–Yau quintic z₁⁵ + z₂⁵ = 1 (visualizing 6 compactified dimensions of 10D string theory). The Aeon slider tracks cosmic entropy from ~10⁸⁸ (early radiation) to ~10¹²² (de Sitter horizon) and Penrose's conformal crossover.",
      "zh-CN": "画面实时渲染费马卡拉比-丘五次流形 z₁⁵ + z₂⁵ = 1 的三维投影（展示十维弦论中紧致化的六个额外维）。世代滑块对照宇宙熵从 10⁸⁸ 增至德西特视界 10¹²² 与彭罗斯共形跨越。",
    },
    equations: [
      String.raw`z_1^5 + z_2^5 = 1 \subset \mathbb{C}^2 \quad (\text{Calabi–Yau quintic slice})`,
      String.raw`\hat{g}_{\mu\nu} = \Omega^2 g_{\mu\nu} \qquad (\mathcal{I}^+_{\text{Aeon }N} \longleftrightarrow \mathcal{B}_{\text{Aeon }N+1})`,
    ],
  },
  l3: {
    copy: {
      ru: "**Фронтир теоретической космологии (2025–2026):** В статье **Meissner & Penrose (2025)** (`arXiv:2503.24263`) уточнён физический механизм конформной сшивки эонов в **CCC** через «эпоху гравитационных волн» (GWE) и закон сохранения массы-энергии на границе, связывающий гипотетические «точки Хокинга» в CMB с испарением сверхмассивных чёрных дыр предыдущего эона. *Важное разграничение:* мифологическая борьба «Хозяина и Соглядатая» у Баошу — художественная аллегория; в реальной физике конкурируют **CCC**, **петлевой Большой отскок (LQC)** и **вечная инфляция**, а стрелу времени задаёт низкая начальная энтропия тензора Вейля (Гипотеза Прошлого).",
      en: "**2025–2026 Theoretical Cosmology Frontier:** **Meissner & Penrose (2025)** (`arXiv:2503.24263`) formalized the **CCC** aeon crossover via a Gravitational Wave Epoch (GWE) and boundary mass-energy conservation linking putative CMB 'Hawking points' to evaporated SMBHs of the prior aeon. *Epistemic distinction:* Baoshu's Master vs. Lurker war is mythic fiction; real physics compares **CCC**, **Loop Quantum Big Bounce**, and **Eternal Inflation**, with the thermodynamic arrow of time anchored by the low-entropy Weyl Curvature / Past Hypothesis.",
      "zh-CN": "**2025–2026 理论宇宙学前沿：** **Meissner & Penrose（2025）**（`arXiv:2503.24263`）通过“引力波纪元（GWE）”与边界质能守恒，形式化了**共形循环宇宙（CCC）**的世代衔接，将微波背景中的假想“霍金点”与上一世代超大质量黑洞蒸发相连。*科学界线：* 宝树笔下的“主宰 vs 潜伏者”属于神话隐喻；真实物理学正检验 **CCC**、**圈量子大反弹（LQC）**与**永恒暴胀**，时间之箭源于低熵外尔曲率（过去假说）。",
    },
    equations: [
      String.raw`C_{\alpha\beta\gamma\delta}\big|_{\mathcal{B}} = 0 \quad \text{(Weyl Curvature Hypothesis)}`,
      String.raw`S_{\text{dS}} = \frac{\pi c^3}{\hbar G H^2} \approx 10^{122}\,k_B`,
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
