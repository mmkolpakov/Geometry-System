import type { TriplePresetId } from "../../domain/nbody3d";
import type {
  ActId,
  AudioThemeId,
  CosmologyPresetId,
  DepthLevel,
  SpoilerTier,
} from "../../state/observatoryStore";

type SolarBodyId =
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
  | "vesta"
  | "pallas"
  | "halley"
  | "churyumov"
  | "encke"
  | "tsuchinshan"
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
  | "sputnik-1"
  | "sputnik-2"
  | "explorer-1"
  | "vanguard-1"
  | "korabl-sputnik-2"
  | "vostok-1"
  | "mercury-ma6"
  | "molniya-1"
  | "apollo-8"
  | "salyut-1"
  | "skylab"
  | "salyut-6-7"
  | "space-shuttle"
  | "mir"
  | "buran"
  | "earth-space-cities"
  | "lunar-city"
  | "artemis-lunar"
  | "apollo-11"
  | "hubble"
  | "voyager-2"
  | "new-horizons"
  | "pluto"
  | "iss"
  | "tiangong"
  | "arktika-m1"
  | "jwst"
  | "parker"
  | "tesla-roadster"
  | "europa-clipper"
  | "space-elevator"
  | "gw-earth"
  | "staircase-probe"
  | "gravity-bluespace"
  | "bunker-jupiter"
  | "bunker-saturn"
  | "bunker-uranus"
  | "bunker-neptune"
  | "halo-city"
  | "pluto-vault"
  | "doomsday-fleet";

export interface UIStringsSchema {
  brand: string;
  subtitle: string;
  languageLabel: string;
  depthGroupLabel: string;
  spoilerGroupLabel: string;
  controlsSectionTitle: string;
  tabControls: string;
  tabTheory: string;
  settingsButton: string;
  settingsTitle: string;
  accessibleSceneTitle: string;
  accessibleSceneHint: string;
  selectedObjectAnnouncement: string;
  characterShortcutsLabel: string;
  characterShortcutsHint: string;
  zoomIn: string;
  zoomOut: string;
  helpButton: string;
  helpDialogTitle: string;
  audioShortOn: string;
  audioShortOff: string;
  audioDeckTitle: string;
  audioCurrentTrackLabel: string;
  audioVolumeLabel: string;
  audioThemeLabel: string;
  audioThemes: Record<AudioThemeId, string>;
  dropletBattleLabel: string;
  dropletSwordholderLabel: string;
  dropletInspectLabel: string;
  dropletSpecCardL1: string;
  jumpToDoomsdayBtn: string;
  jumpToPhotoidBtn: string;
  jumpToSolarJupiterBtn: string;
  dropletScalePasta: string;
  dropletScaleExterior: string;
  scaleUnitLabel: string;
  planetMoonsLabel: string;
  ninesWord: string;
  probeEpochBadge: string;
  voyagerOneLightDayBadge: string;
  photoidPresetSafeL1: string;
  photoidPresetUnbindL1: string;
  photoidUnboundL1: string;
  photoidIntactL1: string;
  photoidMassL1Label: string;
  photoidSpeedL1Label: string;
  focusStarStrike: string;
  focusGargantua: string;
  replayImpact: string;
  perturbationL1Label: string;
  pastaDensityL1Label: string;
  gwToggleL1: string;
  sliceWL1Label: string;
  flattenL1Label: string;
  animateCollapse: string;
  pauseCollapse: string;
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
  solarSpeedLabel: string;
  frameInner: string;
  frameEarth: string;
  frameOuter: string;
  frameFull: string;
  click3dHint: string;
  share: string;
  copied: string;
  resetView: string;
  presentation: string;
  exitPresentation: string;
  enterFullscreen: string;
  exitFullscreen: string;
  saveWallpaper: string;
  wallpaperSaved: string;
  showCaptions: string;
  hideCaptions: string;
  thetaXWLabel: string;
  thetaYWLabel: string;
  thetaZWLabel: string;
  thetaXWL1Label: string;
  dimObjects: Record<
    "tesseract" | "cell16" | "cell24" | "hopf" | "vault4d",
    string
  >;
  dimAutoRotateLabel: string;
  dimIsoclinicLabel: string;
  sliceTopologyLabel: string;
  wormholeViewLabels: Record<"embedding" | "portal3d", string>;
  act10ViewLabels: Record<"calabi-yau" | "compactification" | "ccc-aeons", string>;
  deltaSpeedLabel: string;
  audioOn: string;
  audioOff: string;
  hidePanel: string;
  showPanel: string;
  prevAct: string;
  nextAct: string;
  dragHint: string;
  surfaceDragHint: string;
  surfaceZoomLabel: string;
  aimZiggurat: string;
  aimColonnade: string;
  aimSunA: string;
  aimSunB: string;
  aimSunC: string;
  dropletSpecCard: string;
  photoidPresetSafe: string;
  photoidPresetUnbind: string;
  curvatureModeLabel: string;
  geometryProbeLabels: Record<"triangle" | "circle" | "parallels", string>;
  curvatureRegimeLabels: Record<"sphere" | "flat" | "hyperbolic", string>;
  circleRatioLabel: string;
  parallelsCountLabel: string;
  lobachevskyAngleLabel: string;
  gwShortLabel: string;
  warpShortLabel: string;
  flattenSnapZero: string;
  flattenSnapFull: string;
  pocketChartTitle: string;
  scaleOverview: string;
  scaleOrrery: string;
  scalePhysical: string;
  lightPulse: string;
  starSystemPresetLabel: string;
  starSystemCustomTag: string;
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
  shapeSphereTitle: string;
  shapeSphereHint: string;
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
  gaiaDr4Title: string;
  gaiaDr4Summary: string;
  desi1917Badge: string;
  desi1917Summary: string;
  gaiaBh21Beacon: string;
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
  warpBetaLabel: string;
  warpSubluminalOk: string;
  warpFtlWarning: string;
  warpAdmMassLabel: string;
  warpEnergyCondLabel: string;
  warpPositiveMatter: string;
  warpExoticRequired: string;
  warpWecSatisfied: string;
  warpWecViolated: string;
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
  pocketCriticalityAlmost: string;
  pocketCriticalityBelow: string;
  pocketCriticalityClosed: string;
  pocketBillionPockets: string;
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
  gwLabels: Record<
    "starship-gravity" | "jupiter-orbit" | "lisa-smbh" | "lvk-bbh",
    string
  >;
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
    ms: string;
    rad: string;
    yr: string;
    myr: string;
    kg: string;
    gcm3: string;
    fm3: string;
    pa: string;
    stars: string;
  };
  storyBeatsLabel: string;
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
    droplet4DInterior: string;
    haloEscapeShip: string;
    dualVectorFoil: string;
    sunEarthOrigin: string;
    pocketEcoSphere: string;
    doomsdayFleet: string;
    dropletProbe: string;
    clockFar: string;
    clockHorizon: string;
    holonomyDefect: string;
    warpContract: string;
    warpExpand: string;
    deathLineWake: string;
    wormholeThroat: string;
    cccPastAeon: string;
    cccNextAeon: string;
    planetBlueDx3906: string;
    trisolarisPlanet: string;
    solInCassiopeia: string;
    naturalSelectionEscape: string;
    blueSpaceTomb: string;
    singerFoilVector: string;
  };
  solarBodyNames: Record<SolarBodyId, string>;
  presets: Record<TriplePresetId, string>;
  cosmoPresets: Record<CosmologyPresetId, string>;
  fateLabels: {
    accelerating: string;
    coasting: string;
    recollapsing: string;
  };
  stereo: {
    buttonShort: string;
    buttonTitle: string;
    dialogTitle: string;
    modeOff: string;
    modeOffHint: string;
    modeSbs: string;
    modeSbsHint: string;
    modeAnaglyph: string;
    modeAnaglyphHint: string;
    modeXr: string;
    modeXrHint: string;
    modeXrUnavailable: string;
    ipdLabel: string;
    depthLabel: string;
    gyroLabel: string;
    gyroDenied: string;
    exitStereo: string;
    vrHudHint: string;
    activeBadgeSbs: string;
    activeBadgeAnaglyph: string;
    activeBadgeXr: string;
  };
  performanceLabel: string;
  performanceModes: {
    auto: string;
    quality: string;
    eco: string;
  };
  fpsMeterLabel: string;
  archAudit: Record<string, string>;
}
