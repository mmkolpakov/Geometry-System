/**
 * Screenshot and visual-test coverage SSOT.
 *
 * Keep this file data-only. The render audit and the documentation audit both
 * consume the same frame list, so adding an act or a required mode without a
 * frame is a hard failure.
 */
export const ACTS = [
  "red-coast",
  "three-suns",
  "surface-sky",
  "droplet-qcd",
  "dark-forest",
  "photoid-time",
  "geometry-cosmos",
  "dimensions",
  "pocket-universe",
  "redemption-time",
];

export const VIEWPORTS = {
  desktop1280: { width: 1280, height: 720 },
  desktop1440: { width: 1440, height: 900 },
  mobile390: { width: 390, height: 844 },
  mobile360: { width: 360, height: 780 },
};

export const REQUIRED_MODES = {
  "red-coast": ["overview", "zoom", "TRAPPIST-1"],
  "three-suns": ["overview", "syzygy-chaos"],
  "surface-sky": ["overview", "aim-sun"],
  "droplet-qcd": ["battle", "pasta"],
  "dark-forest": ["overview", "radio-2080"],
  "photoid-time": ["overview", "photoid-strike"],
  "geometry-cosmos": ["overview", "saddle", "gwRipples"],
  "dimensions": ["overview", "flatten2d"],
  "pocket-universe": ["portal3d", "flamm"],
  "redemption-time": ["overview", "ccc-aeons"],
};

export const REQUIRED_VARIANTS = [
  { id: "hud-open", overlay: "hud", labels: true },
  { id: "labels-open", overlay: "labels", labels: true },
  { id: "photoid-impact", act: "photoid-time", mode: "photoid-strike", t: 1.7 },
  { id: "syzygy-chaos", act: "three-suns", mode: "syzygy-chaos", t: 4.2 },
  { id: "flatten2d-collapse", act: "dimensions", mode: "flatten2d", t: 6.4 },
];

const slug = (value) => String(value).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();

function frame({ act, viewport, mode = "overview", t = 1.25, overlay = "none", labels = false, tier = "release", id }) {
  const vp = VIEWPORTS[viewport];
  const query = new URLSearchParams({
    testMode: "1",
    act,
    t: String(t),
    mode,
    ...(overlay !== "none" ? { overlay } : {}),
    ...(labels ? { labels: "1" } : {}),
  });
  return {
    id: id ?? `${slug(act)}-${slug(mode)}-${viewport}-${slug(overlay)}`,
    act,
    mode,
    viewport,
    width: vp.width,
    height: vp.height,
    t,
    overlay,
    labels,
    tier,
    extraQuery: `&${query.toString()}`,
    fileBase: `${slug(act)}-${slug(mode)}-${viewport}-${slug(overlay)}`,
  };
}

const desktopBase = ACTS.map((act) => frame({ act, viewport: "desktop1280" }));
const mobileBase = ACTS.map((act) => frame({ act, viewport: "mobile390" }));
const pr = [
  ...desktopBase,
  ...mobileBase.slice(0, 8),
  frame({ act: "dimensions", viewport: "desktop1280", mode: "flatten2d", t: 6.4, id: "pr-dimensions-flatten2d" }),
  frame({ act: "pocket-universe", viewport: "desktop1440", mode: "portal3d", overlay: "hud", labels: true, id: "pr-pocket-desktop-hud" }),
];

const release = [
  ...ACTS.flatMap((act) => [
    frame({ act, viewport: "desktop1280" }),
    frame({ act, viewport: "desktop1440", overlay: "hud", labels: true }),
    frame({ act, viewport: "mobile390", overlay: "labels", labels: true }),
    frame({ act, viewport: "mobile360", overlay: "labels", labels: true }),
  ]),
  frame({ act: "red-coast", viewport: "desktop1440", mode: "overview", id: "act01-overview" }),
  frame({ act: "red-coast", viewport: "desktop1440", mode: "zoom", id: "act01-zoom" }),
  frame({ act: "red-coast", viewport: "desktop1440", mode: "TRAPPIST-1", id: "act01-trappist-1" }),
  frame({ act: "three-suns", viewport: "desktop1440", mode: "syzygy-chaos", t: 4.2, id: "act02-syzygy-chaos" }),
  frame({ act: "surface-sky", viewport: "desktop1440", mode: "aim-sun", id: "act03-aim-sun" }),
  frame({ act: "droplet-qcd", viewport: "desktop1440", mode: "battle", id: "act04-battle" }),
  frame({ act: "droplet-qcd", viewport: "desktop1440", mode: "pasta", id: "act04-pasta" }),
  frame({ act: "dark-forest", viewport: "desktop1440", mode: "radio-2080", t: 4.1, id: "act05-radio-2080" }),
  frame({ act: "photoid-time", viewport: "desktop1440", mode: "photoid-strike", t: 1.7, id: "act06-photoid-impact" }),
  frame({ act: "geometry-cosmos", viewport: "desktop1440", mode: "saddle", id: "act07-saddle" }),
  frame({ act: "geometry-cosmos", viewport: "desktop1440", mode: "gwRipples", t: 3.8, id: "act07-gwRipples" }),
  frame({ act: "geometry-cosmos", viewport: "desktop1440", mode: "warp", id: "act07-warp" }),
  frame({ act: "dimensions", viewport: "desktop1440", mode: "flatten2d", t: 6.4, id: "act08-2d-collapse" }),
  frame({ act: "pocket-universe", viewport: "desktop1440", mode: "portal3d", overlay: "hud", labels: true, id: "act09-desktop-hud" }),
  frame({ act: "pocket-universe", viewport: "desktop1440", mode: "flamm", id: "act09-flamm" }),
  frame({ act: "redemption-time", viewport: "desktop1440", mode: "ccc-aeons", id: "act10-ccc-aeons" }),
  frame({ act: "red-coast", viewport: "desktop1280", mode: "overview", overlay: "labels", labels: true, id: "act01-labels" }),
  frame({ act: "redemption-time", viewport: "mobile360", mode: "ccc-aeons", overlay: "hud", labels: true, id: "act10-mobile-hud" }),
];
const releaseWithPhases = [
  ...release,
  ...ACTS.flatMap((act) => [
    frame({ act, viewport: "desktop1280", mode: "overview", t: 0.8, overlay: "hud", labels: true, id: `${slug(act)}-phase-early` }),
    frame({ act, viewport: "desktop1280", mode: "overview", t: 4.8, overlay: "labels", labels: true, id: `${slug(act)}-phase-late` }),
    frame({ act, viewport: "mobile390", mode: "overview", t: 1.7, overlay: "hud", labels: true, id: `${slug(act)}-mobile-impact` }),
  ]),
];

export const VISUAL_MATRIX = Object.freeze({ pr: Object.freeze(pr), release: Object.freeze(releaseWithPhases) });

export function framesForTier(tier = "pr") {
  if (!(tier in VISUAL_MATRIX)) throw new Error(`Unknown visual matrix tier: ${tier}`);
  return VISUAL_MATRIX[tier].map((item) => ({ ...item }));
}

export function validateVisualMatrix(matrix = VISUAL_MATRIX) {
  const errors = [];
  const prFrames = Array.isArray(matrix?.pr) ? matrix.pr : [];
  const frames = Array.isArray(matrix?.release) ? matrix.release : [];
  if (!Array.isArray(matrix?.pr) || prFrames.length === 0 || prFrames.length > 20) {
    errors.push(`visual matrix pr tier must contain 1-20 frames (got ${prFrames.length})`);
  }
  const prActs = new Set(prFrames.map((item) => item.act));
  for (const act of ACTS) {
    if (!prActs.has(act)) errors.push(`visual matrix pr tier missing act ${act}`);
  }
  for (const [tier, tierFrames] of [["pr", prFrames], ["release", frames]]) {
    const ids = tierFrames.map((item) => item.id);
    if (new Set(ids).size !== ids.length) errors.push(`visual matrix ${tier} tier contains duplicate frame ids`);
  }
  const acts = new Set(frames.map((item) => item.act));
  for (const act of ACTS) {
    if (!acts.has(act)) errors.push(`visual matrix release tier missing act ${act}`);
    for (const mode of REQUIRED_MODES[act]) {
      if (!frames.some((item) => item.act === act && item.mode === mode)) {
        errors.push(`visual matrix release tier missing ${act}/${mode}`);
      }
    }
  }
  for (const variant of REQUIRED_VARIANTS) {
    if (!frames.some((item) =>
      (!variant.act || item.act === variant.act) &&
      (!variant.mode || item.mode === variant.mode) &&
      (!variant.overlay || item.overlay === variant.overlay) &&
      (!variant.labels || item.labels === true) &&
      (variant.t === undefined || item.t === variant.t))) {
      errors.push(`visual matrix release tier missing variant ${variant.id}`);
    }
  }
  if (frames.some((item) => item.t === 2.5)) errors.push("visual matrix contains forbidden t=2.5 frame");
  if (frames.length < 88) errors.push(`visual matrix release tier has ${frames.length} frames, require >= 88`);
  return errors;
}

export const VISUAL_MATRIX_ERRORS = validateVisualMatrix();
if (VISUAL_MATRIX_ERRORS.length) throw new Error(VISUAL_MATRIX_ERRORS.join("\n"));
