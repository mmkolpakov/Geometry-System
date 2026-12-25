import type { ActId, Locale } from "../state/observatoryStore";

export interface StoryBeatSpec {
  id: string;
  label: Record<Locale, string>;
  query: string;
  focus: string;
}

export interface SceneQualityGates {
  requireShadows: boolean;
  maxKatexClipped: number;
  maxLabelOverlaps: number;
  maxCrushedBlackPct: number;
  maxBlownWhitePct: number;
}

export interface SceneContract {
  actId: ActId;
  canonRefs: {
    saga: string[];
    screenAndConceptArt: string[];
    scientificViz: string[];
  };
  requiredModels: {
    id: string;
    requireRemastered: boolean;
  }[];
  storyBeats: StoryBeatSpec[];
  targetGates: SceneQualityGates;
}

export const SCENE_CONTRACTS: Record<ActId, SceneContract> = {
  "red-coast": {
    actId: "red-coast",
    canonRefs: {
      saga: ["Book I: Red Coast Base & Ye Wenjie transmission", "Book II/III: Space Elevators & Bunker Era at Gas Giants"],
      screenAndConceptArt: ["Tencent Three-Body (2023) Red Coast dish", "The Expanse / Star Citizen orbital ring & O'Neill habitat concepts"],
      scientificViz: ["NASA Eyes on the Solar System", "AMNH OpenSpace (JPL Horizons + Celestrak GP)"],
    },
    requiredModels: [
      { id: "iss.glb", requireRemastered: false },
      { id: "jwst.glb", requireRemastered: false },
      { id: "voyager.glb", requireRemastered: false },
      { id: "parker.glb", requireRemastered: false },
      { id: "cassini.glb", requireRemastered: true },
      { id: "bunker_oneill.glb", requireRemastered: true },
      { id: "space_elevator_terminal.glb", requireRemastered: true },
      { id: "tiangong_css.glb", requireRemastered: true },
    ],
    storyBeats: [
      {
        id: "real-2026",
        label: { ru: "Эфемериды 2026", en: "2026 Ephemerides", "zh-CN": "2026 星历全景" },
        query: "?lang=ru&act=red-coast&depth=L1&era=real-2026",
        focus: "Overview of Dec 2026 ephemerides and light-travel pulse",
      },
      {
        id: "crisis-elevators",
        label: { ru: "Космолифты и Лестница", en: "Elevators & Staircase", "zh-CN": "太空电梯与阶梯计划" },
        query: "?lang=ru&act=red-coast&depth=L2&era=crisis-deterrence",
        focus: "Earth equatorial Space Elevators and Staircase probe",
      },
      {
        id: "bunker-jupiter",
        label: { ru: "Бункеры у Юпитера", en: "Jupiter Bunkers", "zh-CN": "木星掩体城" },
        query: "?lang=ru&act=red-coast&depth=L2&era=bunker-era",
        focus: "Jovian gas-giant shadow Bunker Cities",
      },
    ],
    targetGates: {
      requireShadows: false,
      maxKatexClipped: 0,
      maxLabelOverlaps: 0,
      maxCrushedBlackPct: 55,
      maxBlownWhitePct: 12,
    },
  },
  "three-suns": {
    actId: "three-suns",
    canonRefs: {
      saga: ["Book I: Three-Body VR chaotic dynamics & Alpha Centauri"],
      screenAndConceptArt: ["Tencent & Netflix VR Observatory aesthetic"],
      scientificViz: ["Li & Liao (2025, arXiv:2508.08568) 3D Piano-Trio orbits", "Roche potential contour maps & Lyapunov chaos divergence"],
    },
    requiredModels: [],
    storyBeats: [
      {
        id: "chaotic-l3",
        label: { ru: "Хаос и Пуанкаре", en: "Chaos & Poincaré", "zh-CN": "混沌与庞加莱截面" },
        query: "?lang=ru&act=three-suns&depth=L3&preset=chaotic&dv=0.001",
        focus: "Twin ghost trajectory divergence and Poincaré section",
      },
      {
        id: "piano-trio",
        label: { ru: "3D «Фортепианное трио»", en: "3D Piano-Trio Orbit", "zh-CN": "三维 Piano-Trio 轨道" },
        query: "?lang=ru&act=three-suns&depth=L2&preset=piano-trio-3d",
        focus: "Non-planar 3D periodic Piano-Trio solution",
      },
    ],
    targetGates: {
      requireShadows: false,
      maxKatexClipped: 0,
      maxLabelOverlaps: 0,
      maxCrushedBlackPct: 60,
      maxBlownWhitePct: 10,
    },
  },
  "surface-sky": {
    actId: "surface-sky",
    canonRefs: {
      saga: ["Book I: Trisolaran Ziggurat, dehydration vaults & Foucault pendulum colonnades", "Book IV: Yun Tianming memory of three suns"],
      screenAndConceptArt: ["Tencent Three-Body dusty golden Pyramid + twin stone colonnades", "Netflix 3 Body Problem Syzygy atmospheric dusk"],
      scientificViz: ["Stefan-Boltzmann triple-star irradiance", "Planckian blackbody sky & Rayleigh-Mie aerosol optics"],
    },
    requiredModels: [{ id: "trisolaris_citadel.glb", requireRemastered: true }],
    storyBeats: [
      {
        id: "default-ziggurat",
        label: { ru: "Зиккурат и маятники", en: "Ziggurat & Pendulums", "zh-CN": "金字塔与摆锤柱廊" },
        query: "?lang=ru&act=surface-sky&depth=L1&preset=chaotic&aim=ziggurat",
        focus: "Sandstone pyramid framed by twin Foucault pendulum colonnades",
      },
      {
        id: "colonnade-avenue",
        label: { ru: "Аллея маятников", en: "Pendulum Colonnade", "zh-CN": "巨摆柱廊视角" },
        query: "?lang=ru&act=surface-sky&depth=L1&preset=chaotic&aim=colonnade",
        focus: "Low-angle vista down the flanking stone pendulum portals toward the sunlit pyramid",
      },
      {
        id: "aim-sun-0",
        label: { ru: "Наведение на солнце", en: "Track Primary Sun", "zh-CN": "长焦追踪主恒星" },
        query: "?lang=ru&act=surface-sky&depth=L1&preset=chaotic&aim=sun-0",
        focus: "Telephoto tracking of angular solar disks across alien sky",
      },
    ],
    targetGates: {
      requireShadows: true,
      maxKatexClipped: 0,
      maxLabelOverlaps: 0,
      maxCrushedBlackPct: 35,
      maxBlownWhitePct: 18,
    },
  },
  "droplet-qcd": {
    actId: "droplet-qcd",
    canonRefs: {
      saga: ["Book II: Doomsday Battle 2000-ship fleet vs Strong-Interaction Droplet", "Book III: Earth GW antenna strike", "Neutron-star nuclear pasta crust"],
      screenAndConceptArt: ["Project-57 / Wang Ren 'Waterdrop' mirror-probe short film", "My Three Body Season 2 formation & breach choreography"],
      scientificViz: ["Caplan & Horowitz neutron-star nuclear pasta MD density isosurfaces", "SU(3) QCD flux-tube binding scale"],
    },
    requiredModels: [
      { id: "dreadnought_hero.glb", requireRemastered: true },
      { id: "droplet_strongforce.glb", requireRemastered: true },
    ],
    storyBeats: [
      {
        id: "battle",
        label: { ru: "Судный день у Юпитера", en: "Doomsday Battle", "zh-CN": "末日战役（木星）" },
        query: "?lang=ru&act=droplet-qcd&depth=L2&pasta=0&scenario=battle",
        focus: "Combined Fleet formation above Jupiter limb under Droplet sweep",
      },
      {
        id: "swordholder",
        label: { ru: "Антенны Держателя меча", en: "Swordholder Breach", "zh-CN": "执剑人广播摧毁" },
        query: "?lang=ru&act=droplet-qcd&depth=L2&pasta=0&scenario=swordholder",
        focus: "Swordholder Earth GW-antenna breach",
      },
      {
        id: "pasta",
        label: { ru: "Ядерная паста (фм)", en: "Nuclear Pasta (fm)", "zh-CN": "核意面相图（费米）" },
        query: "?lang=ru&act=droplet-qcd&depth=L2&pasta=1",
        focus: "Femtometer-scale nuclear pasta phase diagram (gnocchi/spaghetti/lasagna)",
      },
    ],
    targetGates: {
      requireShadows: false,
      maxKatexClipped: 0,
      maxLabelOverlaps: 0,
      maxCrushedBlackPct: 50,
      maxBlownWhitePct: 15,
    },
  },
  "dark-forest": {
    actId: "dark-forest",
    canonRefs: {
      saga: ["Book II: Luo Ji Cosmic Sociology & Spell 187J3X1", "Book III/IV: DX3906 & Dark Forest deterrent"],
      screenAndConceptArt: ["Stellar neighborhood holographic sphere & radio-wavefront propagation"],
      scientificViz: ["ESA Gaia DR4 (Dec 2026) 3D parallax conversion & BP-RP blackbody calibration", "Quantum No-Communication theorem"],
    },
    requiredModels: [],
    storyBeats: [
      {
        id: "gaia-2026",
        label: { ru: "Радиосфера 2026", en: "2026 Radio Sphere", "zh-CN": "2026 无线电球面" },
        query: "?lang=ru&act=dark-forest&depth=L2&radio=2026",
        focus: "90 ly 2026 terrestrial radio sphere intersecting nearby stars",
      },
      {
        id: "spell-187j3x1",
        label: { ru: "Заклятие 187J3X1", en: "Spell 187J3X1 (2075)", "zh-CN": "咒语 187J3X1（2075）" },
        query: "?lang=ru&act=dark-forest&depth=L2&radio=2075",
        focus: "Luo Ji's directed Dark Forest broadcast beam to 187J3X1 and post-strike remnant",
      },
      {
        id: "gaia-frontier",
        label: { ru: "Диаграмма HR и DR4", en: "H–R Diagram & DR4", "zh-CN": "赫罗图与 Gaia DR4" },
        query: "?lang=ru&act=dark-forest&depth=L3&radio=2026",
        focus: "HR diagram, Gaia BH21 and 2070 spell baseline",
      },
    ],
    targetGates: {
      requireShadows: false,
      maxKatexClipped: 0,
      maxLabelOverlaps: 0,
      maxCrushedBlackPct: 65,
      maxBlownWhitePct: 10,
    },
  },
  "photoid-time": {
    actId: "photoid-time",
    canonRefs: {
      saga: ["Book III: Photoid mass-energy unbinding of stars", "Yun Tianming Staircase relativistic cruise & DX3906 black-hole dilation"],
      screenAndConceptArt: ["Interstellar DNGR Gargantua rotating accretion disk & lensing"],
      scientificViz: ["Schwarzschild geodesic photon sphere", "Relativistic Doppler beaming & SR+GR proper-time ratio"],
    },
    requiredModels: [],
    storyBeats: [
      {
        id: "strike",
        label: { ru: "Удар фотоида", en: "Photoid Strike", "zh-CN": "光粒打击恒星" },
        query: "?lang=ru&act=photoid-time&depth=L2&photoid=strike",
        focus: "Relativistic photoid core penetration vs solar gravitational binding energy",
      },
      {
        id: "gargantua",
        label: { ru: "Чёрная дыра и часы", en: "Gargantua & Clocks", "zh-CN": "黑洞引力时间膨胀" },
        query: "?lang=ru&act=photoid-time&depth=L2&photoid=dilation",
        focus: "Kerr/Schwarzschild accretion lensing and proper-time dilation",
      },
    ],
    targetGates: {
      requireShadows: false,
      maxKatexClipped: 0,
      maxLabelOverlaps: 0,
      maxCrushedBlackPct: 65,
      maxBlownWhitePct: 12,
    },
  },
  "geometry-cosmos": {
    actId: "geometry-cosmos",
    canonRefs: {
      saga: ["Book III/IV: Curvature-drive wakes, death lines & black domains", "Book IV: Ultimate fate of the cosmos"],
      screenAndConceptArt: ["Alcubierre/Fuchs warp shell compression & expansion field lines"],
      scientificViz: ["SXS Collaboration gravitational-wave strain h_+ test-mass ring", "Gauss-Bonnet K=+1/-1 curvature", "DESI DR2 + Euclid DR1 (2026) w0-wa expansion"],
    },
    requiredModels: [{ id: "curvature_halo.glb", requireRemastered: true }],
    storyBeats: [
      {
        id: "curvature-k",
        label: { ru: "Кривизна K = +1", en: "Curvature K = +1", "zh-CN": "空间正曲率 K = +1" },
        query: "?lang=ru&act=geometry-cosmos&depth=L2&k=1&gw=0&warp=0",
        focus: "Gaussian curvature triangle angle excess alpha+beta+gamma-pi = KA",
      },
      {
        id: "gw-ripples",
        label: { ru: "Гравволны h₊", en: "GW Ripples h₊", "zh-CN": "引力波应变 h₊" },
        query: "?lang=ru&act=geometry-cosmos&depth=L2&gw=1&warp=0",
        focus: "Transverse quadrupole gravitational wave h_+",
      },
      {
        id: "warp-2024",
        label: { ru: "Варп-метрика 2024", en: "Warp Metric 2024", "zh-CN": "2024 物理曲速解" },
        query: "?lang=ru&act=geometry-cosmos&depth=L3&warp=1&gw=0",
        focus: "Fuchs-Bobrick-Martire (2024) positive-energy subluminal warp shell",
      },
    ],
    targetGates: {
      requireShadows: false,
      maxKatexClipped: 0,
      maxLabelOverlaps: 0,
      maxCrushedBlackPct: 60,
      maxBlownWhitePct: 12,
    },
  },
  dimensions: {
    actId: "dimensions",
    canonRefs: {
      saga: ["Book III: 4D Tomb rings, Blue Space ambush inside Droplet 4D vault, and Solar System 2D Foil flatten"],
      screenAndConceptArt: ["My Three Body 4D Tomb", "Solar System Van Gogh flattening concept art"],
      scientificViz: ["Marc ten Bosch (4D Toys / Miegakure) w-depth hyperplane slicing", "Hopf fibration S^3 -> S^2", "Symplectic Liouville phase-space preservation"],
    },
    requiredModels: [{ id: "curvature_halo.glb", requireRemastered: true }],
    storyBeats: [
      {
        id: "tesseract-4d",
        label: { ru: "Тессеракт 4D", en: "4D Tesseract", "zh-CN": "四维超立方体" },
        query: "?lang=ru&act=dimensions&depth=L2&dim=slice4d&dimObj=tesseract",
        focus: "Rotating 4D polytope hyperplane slice w = w0",
      },
      {
        id: "vault-4d",
        label: { ru: "Срез 3-сферы (Капля)", en: "Droplet S³ Slice", "zh-CN": "三维球面切片伏击" },
        query: "?lang=ru&act=dimensions&depth=L2&dim=slice4d&dimObj=vault4d",
        focus: "Closed 3-sphere S^3 shell intersected across fourth dimension w",
      },
      {
        id: "foil-2d",
        label: { ru: "Двумерная фольга и «Звёздное кольцо»", en: "2D Foil & Halo", "zh-CN": "二向箔降维与星环号" },
        query: "?lang=ru&act=dimensions&depth=L2&dim=flatten2d",
        focus: "Dual-Vector Foil dimensional collapse vs Star Ring warp escape",
      },
    ],
    targetGates: {
      requireShadows: false,
      maxKatexClipped: 0,
      maxLabelOverlaps: 0,
      maxCrushedBlackPct: 65,
      maxBlownWhitePct: 12,
    },
  },
  "pocket-universe": {
    actId: "pocket-universe",
    canonRefs: {
      saga: ["Book III/IV: Pocket Universe No. 647 door, 5 kg ecosphere & cosmic mass balance"],
      screenAndConceptArt: ["Gateway between dying macro-cosmos and luminous enclosed sanctuary"],
      scientificViz: ["Morris-Thorne traversable wormhole Flamm embedding", "Friedmann critical density Omega_m mass withdrawal ledger"],
    },
    requiredModels: [{ id: "pocket_universe_647.glb", requireRemastered: true }],
    storyBeats: [
      {
        id: "portal-3d",
        label: { ru: "Портал 647 (3D)", en: "Portal 647 (3D)", "zh-CN": "647号时空门" },
        query: "?lang=ru&act=pocket-universe&depth=L2&wormhole=portal3d",
        focus: "3D geodesic portal framing external universe and 5 kg ecosphere",
      },
      {
        id: "flamm",
        label: { ru: "Диаграмма Фламма", en: "Flamm Embedding", "zh-CN": "弗拉姆虫洞嵌入图" },
        query: "?lang=ru&act=pocket-universe&depth=L2&wormhole=flamm",
        focus: "Morris-Thorne embedding geometry & Omega_m collapse curve",
      },
    ],
    targetGates: {
      requireShadows: false,
      maxKatexClipped: 0,
      maxLabelOverlaps: 0,
      maxCrushedBlackPct: 60,
      maxBlownWhitePct: 12,
    },
  },
  "redemption-time": {
    actId: "redemption-time",
    canonRefs: {
      saga: ["Book IV (The Redemption of Time): 10D Primeval Light-Consciousness Master vs Lurker"],
      screenAndConceptArt: ["Crystalline higher-dimensional string-manifold folding into cosmic aeon epochs"],
      scientificViz: ["Andrew J. Hanson 25-patch Fermat quintic Calabi-Yau projection", "Meissner & Penrose (2025, arXiv:2503.24263) CCC conformal boundary & Hawking points"],
    },
    requiredModels: [],
    storyBeats: [
      {
        id: "calabi-yau",
        label: { ru: "Срез Калаби–Яу", en: "Calabi–Yau Slice", "zh-CN": "卡拉比-丘截面" },
        query: "?lang=ru&act=redemption-time&depth=L3&act10=calabi-yau",
        focus: "25-sheet complex Fermat quintic projection of CY_6 hidden dimensions",
      },
      {
        id: "ccc-aeons",
        label: { ru: "Эоны CCC", en: "CCC Aeon Boundary", "zh-CN": "CCC 共形世代边界" },
        query: "?lang=ru&act=redemption-time&depth=L2&act10=ccc-aeons",
        focus: "Entropy arrow 10^88 -> 10^122 and conformal aeon boundary",
      },
    ],
    targetGates: {
      requireShadows: false,
      maxKatexClipped: 0,
      maxLabelOverlaps: 0,
      maxCrushedBlackPct: 60,
      maxBlownWhitePct: 12,
    },
  },
};
