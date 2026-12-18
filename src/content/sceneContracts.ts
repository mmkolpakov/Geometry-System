import type { ActId } from "../state/observatoryStore";

export interface StoryBeatSpec {
  id: string;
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
    ],
    storyBeats: [
      { id: "real-2026", query: "?lang=ru&act=red-coast&depth=L1", focus: "Overview of Dec 2026 ephemerides and light-travel pulse" },
      { id: "crisis-elevators", query: "?lang=ru&act=red-coast&depth=L2&era=crisis-deterrence", focus: "Earth equatorial Space Elevators and Staircase probe" },
      { id: "bunker-jupiter", query: "?lang=ru&act=red-coast&depth=L2&era=bunker-era", focus: "Jovian gas-giant shadow Bunker Cities" },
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
      { id: "chaotic-l3", query: "?lang=ru&act=three-suns&depth=L3&preset=chaotic&dv=0.001", focus: "Twin ghost trajectory divergence and Poincaré section" },
      { id: "piano-trio", query: "?lang=ru&act=three-suns&depth=L2&preset=piano-trio-3d", focus: "Non-planar 3D periodic Piano-Trio solution" },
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
      { id: "default-ziggurat", query: "?lang=ru&act=surface-sky&depth=L1&preset=chaotic", focus: "Sandstone pyramid framed by twin Foucault pendulum colonnades" },
      { id: "aim-sun-0", query: "?lang=ru&act=surface-sky&depth=L1&preset=chaotic", focus: "Telephoto tracking of angular solar disks across alien sky" },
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
      { id: "battle", query: "?lang=ru&act=droplet-qcd&depth=L2", focus: "Combined Fleet formation above Jupiter limb under Droplet sweep" },
      { id: "swordholder", query: "?lang=ru&act=droplet-qcd&depth=L2", focus: "Swordholder Earth GW-antenna breach" },
      { id: "pasta", query: "?lang=ru&act=droplet-qcd&depth=L2&pasta=1", focus: "Femtometer-scale nuclear pasta phase diagram (gnocchi/spaghetti/lasagna)" },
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
      { id: "gaia-2026", query: "?lang=ru&act=dark-forest&depth=L2&radio=2026", focus: "90 ly 2026 terrestrial radio sphere intersecting nearby stars" },
      { id: "gaia-frontier", query: "?lang=ru&act=dark-forest&depth=L3&radio=2026", focus: "HR diagram, Gaia BH21 and 2070 spell baseline" },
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
      { id: "strike", query: "?lang=ru&act=photoid-time&depth=L2", focus: "Relativistic photoid core penetration vs solar gravitational binding energy" },
      { id: "gargantua", query: "?lang=ru&act=photoid-time&depth=L2", focus: "Kerr/Schwarzschild accretion lensing and proper-time dilation" },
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
    requiredModels: [],
    storyBeats: [
      { id: "curvature-k", query: "?lang=ru&act=geometry-cosmos&depth=L2&k=1", focus: "Gaussian curvature triangle angle excess alpha+beta+gamma-pi = KA" },
      { id: "gw-ripples", query: "?lang=ru&act=geometry-cosmos&depth=L2&gw=1", focus: "Transverse quadrupole gravitational wave h_+" },
      { id: "warp-2024", query: "?lang=ru&act=geometry-cosmos&depth=L3&warp=1", focus: "Fuchs-Bobrick-Martire (2024) positive-energy subluminal warp shell" },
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
    requiredModels: [],
    storyBeats: [
      { id: "tesseract-4d", query: "?lang=ru&act=dimensions&depth=L2", focus: "Rotating 4D polytope hyperplane slice w = w0" },
      { id: "vault-4d", query: "?lang=ru&act=dimensions&depth=L2", focus: "Closed 3-sphere S^3 shell intersected across fourth dimension w" },
      { id: "foil-2d", query: "?lang=ru&act=dimensions&depth=L2&dim=flatten2d", focus: "Dual-Vector Foil dimensional collapse vs Star Ring warp escape" },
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
    requiredModels: [],
    storyBeats: [
      { id: "portal-3d", query: "?lang=ru&act=pocket-universe&depth=L2", focus: "3D geodesic portal framing external universe and 5 kg ecosphere" },
      { id: "flamm", query: "?lang=ru&act=pocket-universe&depth=L2", focus: "Morris-Thorne embedding geometry & Omega_m collapse curve" },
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
      { id: "calabi-yau", query: "?lang=ru&act=redemption-time&depth=L3", focus: "25-sheet complex Fermat quintic projection of CY_6 hidden dimensions" },
      { id: "ccc-aeons", query: "?lang=ru&act=redemption-time&depth=L2", focus: "Entropy arrow 10^88 -> 10^122 and conformal aeon boundary" },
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
