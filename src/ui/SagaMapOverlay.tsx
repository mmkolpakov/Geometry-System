import { ArrowRight, LocateFixed, Maximize2, Minus, Plus, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { OBSERVATORY_ACTS } from "../content/acts";
import { SCENE_CONTRACTS } from "../content/sceneContracts";
import { UI_STRINGS } from "../content/uiStrings";
import {
  parseObservatoryQuery,
  useObservatoryStore,
  type ActId,
  type CosmicMemory,
  type Locale,
} from "../state/observatoryStore";
import { CloseButton } from "./components/CloseButton";
import { ModalDialog } from "./components/ModalDialog";
import {
  buildSmoothSpiralPath,
  SAGA_ATLAS_STARS,
  SAGA_SCALE_RINGS,
  SAGA_SPATIAL_NODES,
  type SagaSpatialNode,
} from "../content/sagaAtlasData";

export { buildSmoothSpiralPath, SAGA_ATLAS_STARS, SAGA_SCALE_RINGS, SAGA_SPATIAL_NODES, type SagaSpatialNode };

/** Compact sidebar epistemic labels that fit cleanly beside scale tags without mid-word truncation. */
const SAGA_RAIL_EPISTEMIC: Readonly<Record<string, Record<Locale, string>>> = {
  verified: { ru: "Физика", en: "Verified", "zh-CN": "实证" },
  "frontier-2026": { ru: "Наука 2026", en: "2026", "zh-CN": "前沿 2026" },
  "fiction-bridge": { ru: "Канон", en: "Canon", "zh-CN": "对照" },
  "book4-bridge": { ru: "Книга IV", en: "Book IV", "zh-CN": "观想之宙" },
};

/** Horizontal offset corridor (y = 176 + 46 = 222) between 06 Photoid (y=184) and 05 Dark Forest (y=252). */
export const SAGA_RING_LABEL_DY = 46;

/** Deterministic shaded celestial preview orb palette for each chapter in the Galaxy Atlas rail & card. */
const ACT_ORB_STYLES: Readonly<Record<ActId, string>> = {
  "red-coast":
    "radial-gradient(circle at 32% 30%, #9fd7ff 0%, #2b6cb8 38%, #1f4f42 64%, #081322 100%)",
  "three-suns":
    "radial-gradient(circle at 34% 32%, #fff5d4 0%, #f0a84c 42%, #8a3a18 76%, #180904 100%)",
  "surface-sky":
    "radial-gradient(circle at 35% 28%, #f8d8a0 0%, #b86832 45%, #4a2618 76%, #120906 100%)",
  "droplet-qcd":
    "radial-gradient(circle at 30% 28%, #ffffff 0%, #d4e3f2 28%, #6d8199 62%, #131a24 100%)",
  "dark-forest":
    "radial-gradient(circle at 36% 32%, #c9e2ff 0%, #3a5c8a 42%, #152136 74%, #060912 100%)",
  "photoid-time":
    "radial-gradient(circle at 34% 34%, #fff8dc 0%, #f59c42 36%, #992a1e 70%, #160708 100%)",
  "geometry-cosmos":
    "radial-gradient(circle at 34% 30%, #ffe6b3 0%, #c8863d 42%, #4a3022 76%, #0c0908 100%)",
  dimensions:
    "radial-gradient(circle at 32% 30%, #e5e0ff 0%, #7d6bc4 44%, #2d2656 76%, #0a0814 100%)",
  "pocket-universe":
    "radial-gradient(circle at 34% 30%, #e8f5c8 0%, #5e8f58 46%, #23402c 76%, #09120c 100%)",
  "redemption-time":
    "radial-gradient(circle at 34% 32%, #fff2df 0%, #c79a6b 40%, #523b5e 74%, #100b14 100%)",
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Procedural photographic 4-arm golden Milky Way spiral galaxy canvas rendered once on mount.
 * Zero external textures, deterministic seeded distribution, <3ms paint time.
 */
function paintSpiralGalaxy(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const w = 960;
  const h = 680;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#060504";
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.49;
  const rand = mulberry32(20261214);

  // Outer subtle warm-obsidian galactic halo
  const halo = ctx.createRadialGradient(cx, cy, 12, cx, cy, 345);
  halo.addColorStop(0, "rgba(255, 241, 214, 0.34)");
  halo.addColorStop(0.18, "rgba(214, 158, 92, 0.24)");
  halo.addColorStop(0.46, "rgba(132, 84, 42, 0.14)");
  halo.addColorStop(0.76, "rgba(56, 36, 20, 0.05)");
  halo.addColorStop(1, "rgba(6, 5, 4, 0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // 4-arm logarithmic spiral dust & star-forming clouds
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const armCount = 4;
  for (let arm = 0; arm < armCount; arm++) {
    const baseAngle = (arm / armCount) * Math.PI * 2 + 0.35;
    const isPrimary = arm % 2 === 0;
    const puffs = isPrimary ? 210 : 145;
    for (let i = 0; i < puffs; i++) {
      const t = (i + 0.5) / puffs;
      const r = 18 + Math.pow(t, 0.88) * 285;
      const theta = baseAngle + Math.pow(t, 0.84) * 4.25;
      const spread = (14 + t * 44) * (isPrimary ? 1.0 : 0.78);
      const jitterR = (rand() - 0.5) * spread;
      const jitterA = (rand() - 0.5) * (0.18 + t * 0.16);
      const x = cx + Math.cos(theta + jitterA) * (r + jitterR) * 1.04;
      const y = cy + Math.sin(theta + jitterA) * (r + jitterR) * 0.94;
      const puffRadius = (10 + rand() * 26) * (1.0 - t * 0.34);
      const alpha = (isPrimary ? 0.11 : 0.072) * (1.0 - t * 0.54) * (0.68 + rand() * 0.62);

      const g = ctx.createRadialGradient(x, y, 0, x, y, puffRadius);
      const warmShift = rand();
      if (warmShift > 0.22) {
        g.addColorStop(0, `rgba(232, 178, 114, ${alpha.toFixed(4)})`);
        g.addColorStop(0.5, `rgba(156, 102, 54, ${(alpha * 0.55).toFixed(4)})`);
      } else {
        g.addColorStop(0, `rgba(186, 206, 232, ${(alpha * 0.72).toFixed(4)})`);
        g.addColorStop(0.5, `rgba(110, 128, 160, ${(alpha * 0.35).toFixed(4)})`);
      }
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, puffRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Luminous galactic bulge core
  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, 92);
  core.addColorStop(0, "rgba(255, 250, 238, 0.78)");
  core.addColorStop(0.24, "rgba(246, 214, 162, 0.42)");
  core.addColorStop(0.58, "rgba(180, 124, 68, 0.14)");
  core.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, cy, 92, 0, Math.PI * 2);
  ctx.fill();

  // Crisp spiral-arm + deep-field stars
  for (let i = 0; i < 620; i++) {
    let x: number;
    let y: number;
    if (i < 420) {
      const arm = i % armCount;
      const t = Math.pow(rand(), 0.78);
      const r = 16 + t * 295;
      const theta = (arm / armCount) * Math.PI * 2 + 0.35 + Math.pow(t, 0.84) * 4.25 + (rand() - 0.5) * 0.34;
      x = cx + Math.cos(theta) * r * 1.04;
      y = cy + Math.sin(theta) * r * 0.94;
    } else {
      x = rand() * w;
      y = rand() * h;
    }
    const radius = 0.45 + Math.pow(rand(), 2.6) * 1.35;
    const opacity = 0.22 + rand() * 0.62;
    ctx.fillStyle =
      rand() > 0.28
        ? `rgba(250, 234, 204, ${opacity.toFixed(3)})`
        : `rgba(205, 224, 248, ${opacity.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function hasActCosmicScar(
  actId: ActId,
  memory: CosmicMemory,
  testMode: boolean,
): boolean {
  if (testMode) return false;
  switch (actId) {
    case "red-coast":
      return memory.redCoastTransmitted;
    case "droplet-qcd":
      return memory.dropletFleetSilenced;
    case "photoid-time":
      return memory.photoidStarShattered;
    case "dimensions":
      return memory.foilCollapseWitnessed;
    case "pocket-universe":
      return memory.pocketMassFate !== "pending";
    default:
      return false;
  }
}

export function filterSagaActs(query: string, locale: Locale) {
  const q = query.trim().toLowerCase();
  if (!q) return OBSERVATORY_ACTS;
  return OBSERVATORY_ACTS.filter((item) => {
    const node = SAGA_SPATIAL_NODES.find((n) => n.actId === item.id);
    const haystack = [
      item.index,
      item.title[locale],
      item.shortNav[locale],
      item.l1.hook[locale],
      node?.code ?? "",
      node?.scaleTag[locale] ?? "",
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function SagaMapOverlay() {
  const activeModal = useObservatoryStore((s) => s.activeModal);
  const locale = useObservatoryStore((s) => s.locale);
  const currentAct = useObservatoryStore((s) => s.act);
  const testMode = useObservatoryStore((s) => s.testMode);
  const cosmicMemory = useObservatoryStore((s) => s.cosmicMemory);
  const resetCosmicMemory = useObservatoryStore((s) => s.resetCosmicMemory);
  const closeModal = useObservatoryStore((s) => s.closeModal);
  const setAct = useObservatoryStore((s) => s.setAct);
  const scarCount = testMode
    ? 0
    : Number(cosmicMemory.redCoastTransmitted) +
      Number(cosmicMemory.dropletFleetSilenced) +
      Number(cosmicMemory.photoidStarShattered) +
      Number(cosmicMemory.foilCollapseWitnessed) +
      Number(cosmicMemory.pocketMassFate !== "pending");

  const [query, setQuery] = useState("");
  const [focusedActId, setFocusedActId] = useState<ActId>(currentAct);
  const [zoom, setZoom] = useState(1);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ui = UI_STRINGS[locale];
  const isOpen = activeModal === "saga-map";

  useEffect(() => {
    if (isOpen) {
      setFocusedActId(currentAct);
      setQuery("");
      setZoom(1);
    }
  }, [isOpen, currentAct]);

  useEffect(() => {
    if (!isOpen || !canvasRef.current) return;
    paintSpiralGalaxy(canvasRef.current);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement !== searchRef.current) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen]);

  const filteredActs = useMemo(() => filterSagaActs(query, locale), [query, locale]);
  const focusedAct =
    OBSERVATORY_ACTS.find((a) => a.id === focusedActId) ?? OBSERVATORY_ACTS[0];
  const focusedNode =
    SAGA_SPATIAL_NODES.find((n) => n.actId === focusedAct.id) ?? SAGA_SPATIAL_NODES[0];

  const searchPlaceholder =
    locale === "ru"
      ? "Глава, явление или код"
      : locale === "zh-CN"
        ? "搜索幕次、物理现象或编号"
        : "Chapter, physics or code";
  const allChaptersLabel =
    locale === "ru"
      ? "ВСЕ ГЛАВЫ САГИ"
      : locale === "zh-CN"
        ? "全部篇章"
        : "ALL CHAPTERS";
  const openChapterLabel =
    locale === "ru"
      ? "Открыть главу"
      : locale === "zh-CN"
        ? "进入本章"
        : "Open chapter";
  const currentBadge =
    locale === "ru" ? "ЗДЕСЬ" : locale === "zh-CN" ? "当前" : "HERE";
  const selectedEyebrow =
    locale === "ru"
      ? "ВЫБРАННАЯ ГЛАВА"
      : locale === "zh-CN"
        ? "已选章节"
        : "SELECTED CHAPTER";
  const mapCaption =
    locale === "ru"
      ? "Орион · Логарифмическая карта масштабов"
      : locale === "zh-CN"
        ? "猎户座旋臂 · 对数宇宙尺度图谱"
        : "Orion Arm · Logarithmic cosmic scale map";

  const trajectoryPath = useMemo(() => buildSmoothSpiralPath(SAGA_SPATIAL_NODES), []);
  const focusedIndex = useMemo(() => {
    const idx = SAGA_SPATIAL_NODES.findIndex((n) => n.actId === focusedAct.id);
    return idx >= 0 ? idx : 0;
  }, [focusedAct.id]);
  const activeTrajectoryPath = useMemo(
    () => buildSmoothSpiralPath(SAGA_SPATIAL_NODES.slice(0, focusedIndex + 1)),
    [focusedIndex],
  );

  // Smooth vector-sharp viewBox zoom centered around (280, 176)
  const vbWidth = 560 / zoom;
  const vbHeight = 340 / zoom;
  const vbX = 280 - vbWidth / 2;
  const vbY = 176 - vbHeight / 2;

  const navigateToAct = (id: ActId) => {
    setAct(id);
    closeModal();
  };

  return (
    <ModalDialog
      open={isOpen}
      onClose={closeModal}
      titleId="saga-map-title"
      testId="saga-map-overlay"
      fullBleed
    >
      <div className="flex h-full w-full flex-col bg-[#070605] md:flex-row">
        {/* Pane 1: Full-Height Warm Obsidian Editorial Chapter Rail */}
        <aside className="flex max-h-[38dvh] w-full shrink-0 flex-col border-b border-[#e8cfa0]/14 bg-[#0c0a08] px-4 py-4 md:max-h-none md:h-full md:w-[316px] md:border-r md:border-b-0 md:px-5 md:py-6">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-mono-tabular text-[11px] tracking-[0.16em] uppercase text-[#d7b579]">
                {ui.brand} · {OBSERVATORY_ACTS.length}{" "}
                {locale === "ru" ? "ГЛАВ" : locale === "zh-CN" ? "幕" : "CHAPTERS"}
              </div>
              <h2
                id="saga-map-title"
                className="mt-1 text-[22px] font-medium tracking-[-0.02em] text-[#f5f0e6]"
              >
                {locale === "ru"
                  ? "Карта галактики"
                  : locale === "zh-CN"
                    ? "星历图谱"
                    : "Galaxy map"}
              </h2>
              {scarCount > 0 ? (
                <div className="mt-1.5 flex items-center gap-2 font-mono-tabular text-[11px] text-[#d7b579]/90">
                  <span>
                    {locale === "ru"
                      ? `Память неба: ${scarCount}/5`
                      : locale === "zh-CN"
                        ? `星空记忆：${scarCount}/5`
                        : `Sky record: ${scarCount}/5`}
                  </span>
                  <button
                    type="button"
                    data-testid="reset-cosmic-memory-btn"
                    onClick={resetCosmicMemory}
                    className="rounded border border-[#e8cfa0]/25 px-1.5 py-0.5 text-[10.5px] text-[#ede2cc] transition hover:border-[#f2ddb2]/70 hover:bg-[#e8cfa0]/12"
                  >
                    {locale === "ru" ? "Сбросить" : locale === "zh-CN" ? "重置" : "Reset"}
                  </button>
                </div>
              ) : null}
            </div>
            <div className="md:hidden">
              <CloseButton onClick={closeModal} label={ui.close} />
            </div>
          </div>

          <div className="relative mt-3.5 mb-3">
            <Search
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#b4a998]"
            />
            <input
              ref={searchRef}
              type="search"
              data-testid="saga-map-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full rounded-xl border border-[#e8cfa0]/18 bg-[#15120e] py-2 pl-9 pr-9 text-[13px] text-[#f5f0e6] placeholder:text-[#a69c8b] focus:border-[#f0d8a8]/65 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f0d8a8]/55"
            />
            <kbd
              aria-hidden="true"
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-[#e8cfa0]/20 bg-[#e8cfa0]/8 px-1.5 py-0.5 font-mono-tabular text-[11px] leading-none text-[#d7cbb8]"
            >
              /
            </kbd>
          </div>

          <div className="mb-2 font-mono-tabular text-[10.5px] tracking-[0.14em] uppercase text-[#a89e8c]">
            {allChaptersLabel}
          </div>

          <div
            role="listbox"
            aria-label={ui.sagaMapTitle}
            className="obs-scroll min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1 max-md:pb-4 max-md:[mask-image:linear-gradient(to_bottom,black_calc(100%_-_20px),transparent)]"
          >
            {filteredActs.map((item) => {
              const isCurrent = item.id === currentAct;
              const isFocused = item.id === focusedAct.id;
              const hasScar = hasActCosmicScar(item.id, cosmicMemory, testMode);
              const scarLabel =
                locale === "ru"
                  ? "Память неба"
                  : locale === "zh-CN"
                    ? "星空记忆"
                    : "Sky record";
              const node = SAGA_SPATIAL_NODES.find((n) => n.actId === item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isFocused}
                  aria-current={isCurrent ? "page" : undefined}
                  data-testid={`saga-row-${item.id}`}
                  onClick={() => setFocusedActId(item.id)}
                  onDoubleClick={() => navigateToAct(item.id)}
                  className={`flex w-full items-center gap-3 rounded-xl border px-2.5 py-2 text-left transition ${
                    isFocused
                      ? "border-[#e8cfa0]/55 bg-[#e8cfa0]/12 text-[#fffaf0]"
                      : "border-transparent bg-transparent text-[#e2dad0] hover:border-[#e8cfa0]/18 hover:bg-[#f5efe2]/[0.04]"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-7 w-7 shrink-0 rounded-full border border-white/14 shadow-[inset_-3px_-3px_6px_rgba(0,0,0,0.65)]"
                    style={{ background: ACT_ORB_STYLES[item.id] }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[13.5px] font-medium text-[#f5f0e6]">
                        {item.shortNav[locale]}
                      </span>
                      {hasScar ? (
                        <span
                          data-testid={`saga-scar-pip-${item.id}`}
                          role="img"
                          aria-label={scarLabel}
                          title={scarLabel}
                          className="pointer-events-none h-1.5 w-1.5 shrink-0 rounded-full bg-[#f2c678] shadow-[0_0_6px_rgba(242,198,120,0.65)]"
                        />
                      ) : null}
                    </div>
                    <div className="mt-0.5 truncate text-[11.5px] leading-snug text-[#b7ad9c]">
                      {node?.scaleTag[locale]} · {SAGA_RAIL_EPISTEMIC[item.epistemic]?.[locale] ?? ui.epistemic[item.epistemic]}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-mono-tabular text-[11px] uppercase tracking-wider ${
                      isFocused || isCurrent ? "text-[#f2ddb2]" : "text-[#9f9584]"
                    }`}
                  >
                    {isCurrent ? currentBadge : node?.code}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Pane 2 + 3: Full-Bleed Interactive Milky Way Spatial Canvas + Floating Destination Card */}
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#060504]">
          {/* Desktop Close Button */}
          <div className="absolute right-5 top-5 z-20 hidden md:block">
            <CloseButton onClick={closeModal} label={ui.close} />
          </div>

          {/* Right-Edge Floating Zoom & Recenter Controls */}
          <div className="absolute right-5 top-1/2 z-20 hidden -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-[#e8cfa0]/20 bg-[#0d0b09]/88 shadow-xl backdrop-blur-md sm:flex">
            <button
              type="button"
              data-testid="saga-zoom-in"
              aria-label={ui.zoomIn}
              title={ui.zoomIn}
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.25).toFixed(2))))}
              className="flex h-10 w-10 items-center justify-center border-b border-[#e8cfa0]/12 text-[#e8e0d2] transition hover:bg-[#e8cfa0]/12 hover:text-[#fffaf0]"
            >
              <Plus size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="saga-zoom-out"
              aria-label={ui.zoomOut}
              title={ui.zoomOut}
              onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
              className="flex h-10 w-10 items-center justify-center border-b border-[#e8cfa0]/12 text-[#e8e0d2] transition hover:bg-[#e8cfa0]/12 hover:text-[#fffaf0]"
            >
              <Minus size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="saga-zoom-reset"
              aria-label={ui.resetView}
              title={ui.resetView}
              onClick={() => setZoom(1)}
              className="flex h-10 w-10 items-center justify-center border-b border-[#e8cfa0]/12 text-[#e8e0d2] transition hover:bg-[#e8cfa0]/12 hover:text-[#fffaf0]"
            >
              <Maximize2 size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={currentBadge}
              title={currentBadge}
              onClick={() => {
                setFocusedActId(currentAct);
                setZoom(1);
              }}
              className="flex h-10 w-10 items-center justify-center text-[#f2ddb2] transition hover:bg-[#e8cfa0]/14"
            >
              <LocateFixed size={14} aria-hidden="true" />
            </button>
          </div>

          {/* Spatial Galaxy Field */}
          <div className="relative min-h-0 flex-1 overflow-hidden">
            {/* Procedural Photographic 4-Arm Golden Milky Way Backdrop */}
            <canvas
              ref={canvasRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-95 transition-transform duration-300 ease-out"
              style={{ transform: `scale(${zoom})` }}
            />

            {/* Vector Astrolabe Grid + Interactive 10-Chapter Nodes */}
            <svg
              viewBox={`${vbX.toFixed(2)} ${vbY.toFixed(2)} ${vbWidth.toFixed(2)} ${vbHeight.toFixed(2)}`}
              role="group"
              aria-label={mapCaption}
              preserveAspectRatio="xMidYMid meet"
              className="relative z-10 block h-full w-full"
            >
              {/* Subtle Celestial Coordinate Grid */}
              <g aria-hidden="true" pointerEvents="none" opacity="0.55">
                {Array.from({ length: 13 }, (_, idx) => {
                  const gx = 40 + idx * 40;
                  return (
                    <line
                      key={`vx-${gx}`}
                      x1={gx}
                      y1={0}
                      x2={gx}
                      y2={340}
                      stroke="rgba(232,207,160,0.065)"
                      strokeWidth="0.6"
                    />
                  );
                })}
                {Array.from({ length: 9 }, (_, idx) => {
                  const gy = 20 + idx * 40;
                  return (
                    <line
                      key={`hy-${gy}`}
                      x1={0}
                      y1={gy}
                      x2={560}
                      y2={gy}
                      stroke="rgba(232,207,160,0.065)"
                      strokeWidth="0.6"
                    />
                  );
                })}
              </g>

              {/* Subtle deep-space reference stars */}
              <g aria-hidden="true" pointerEvents="none">
                {SAGA_ATLAS_STARS.map((st, idx) => (
                  <circle
                    key={idx}
                    cx={st.x}
                    cy={st.y}
                    r={st.r}
                    fill="#f7ecd8"
                    opacity={st.o}
                  />
                ))}
              </g>

              {/* Logarithmic concentric scale rings + collision-free scale ticks at y = 222 */}
              <g aria-hidden="true" pointerEvents="none">
                {SAGA_SCALE_RINGS.map(({ r, label }, idx) => {
                  const dx = Math.sqrt(Math.max(0, r * r - SAGA_RING_LABEL_DY * SAGA_RING_LABEL_DY));
                  return (
                    <g key={r}>
                      <circle
                        cx="280"
                        cy="176"
                        r={r}
                        fill="none"
                        stroke={idx === 0 ? "rgba(242,221,178,0.34)" : "rgba(232,207,160,0.16)"}
                        strokeWidth="0.85"
                        strokeDasharray={idx >= 2 ? "3 5" : undefined}
                      />
                      <text
                        x={(280 - dx + 4).toFixed(1)}
                        y={176 + SAGA_RING_LABEL_DY}
                        textAnchor="start"
                        fill="rgba(232,218,194,0.72)"
                        fontSize="8.5"
                        className="font-mono-tabular select-none"
                      >
                        {label}
                      </text>
                    </g>
                  );
                })}
              </g>

              {/* 10-Act Non-Crossing Logarithmic Spiral Trajectory + Lit Active Progression */}
              <path
                d={trajectoryPath}
                fill="none"
                stroke="rgba(232,207,160,0.28)"
                strokeWidth="1.15"
                strokeLinecap="round"
                aria-hidden="true"
                pointerEvents="none"
              />
              {focusedIndex > 0 && (
                <path
                  d={activeTrajectoryPath}
                  fill="none"
                  stroke="#f2ddb2"
                  strokeWidth="1.85"
                  strokeLinecap="round"
                  opacity="0.92"
                  aria-hidden="true"
                  pointerEvents="none"
                />
              )}

              {/* Interactive Chapter Nodes */}
              {SAGA_SPATIAL_NODES.map((node) => {
                const actObj = OBSERVATORY_ACTS.find((a) => a.id === node.actId);
                if (!actObj) return null;
                const isFocused = node.actId === focusedAct.id;
                const isCurrent = node.actId === currentAct;
                const hasScar = hasActCosmicScar(node.actId, cosmicMemory, testMode);
                const matchesFilter = filteredActs.some((a) => a.id === node.actId);
                const labelText = `${actObj.index} ${actObj.shortNav[locale]}`;
                const pillW = Math.min(176, Math.max(76, labelText.length * 6.6 + 20));
                const dir = node.labelAlign === "end" ? -1 : 1;
                const pillX = node.labelAlign === "end" ? node.x - 12 - pillW : node.x + 12;
                return (
                  <g
                    key={node.actId}
                    role="button"
                    tabIndex={matchesFilter ? 0 : -1}
                    data-testid={`saga-node-${node.actId}`}
                    aria-label={labelText}
                    aria-pressed={isFocused}
                    onClick={() => setFocusedActId(node.actId)}
                    onFocus={() => setFocusedActId(node.actId)}
                    onDoubleClick={() => navigateToAct(node.actId)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setFocusedActId(node.actId);
                      }
                    }}
                    className="cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-bright"
                    opacity={matchesFilter ? 1 : 0.22}
                  >
                    {hasScar && !isFocused && (
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={8.2}
                        fill="none"
                        stroke="#f2c678"
                        strokeWidth="1.15"
                        opacity="0.62"
                        aria-hidden="true"
                        pointerEvents="none"
                      />
                    )}
                    {isFocused && (
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={13}
                        fill="rgba(242,221,178,0.18)"
                        stroke="#f2ddb2"
                        strokeWidth="1.5"
                      />
                    )}
                    <line
                      x1={node.x + dir * 5}
                      y1={node.y}
                      x2={node.x + dir * 12}
                      y2={node.y}
                      stroke={isFocused ? "rgba(242,221,178,0.85)" : "rgba(232,207,160,0.42)"}
                      strokeWidth={isFocused ? "1.2" : "0.85"}
                      aria-hidden="true"
                      pointerEvents="none"
                    />
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={isFocused ? 5.2 : isCurrent ? 4.4 : 3.4}
                      fill={isFocused ? "#fff8ea" : isCurrent ? "#f2c678" : "#efe6d4"}
                    />
                    <rect
                      x={pillX}
                      y={node.y - 9.5}
                      width={pillW}
                      height={19}
                      rx={5}
                      fill={isFocused ? "rgba(18,15,11,0.92)" : "rgba(10,9,7,0.78)"}
                      stroke={isFocused ? "rgba(242,221,178,0.75)" : "rgba(232,207,160,0.22)"}
                      strokeWidth={isFocused ? "1" : "0.65"}
                    />
                    <text
                      x={node.labelAlign === "end" ? node.x - 18 : node.x + 18}
                      y={node.y + 3.5}
                      textAnchor={node.labelAlign}
                      fill={isFocused ? "#fffaf0" : "#e5dccb"}
                      fontSize="10.2"
                      fontWeight={isFocused ? "600" : "450"}
                    >
                      {labelText}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Bottom-Left Subtle Scale Readout */}
            <div className="pointer-events-none absolute bottom-3 left-5 z-20 hidden font-mono-tabular text-[11.5px] text-[#c2b8a6] sm:block">
              {zoom.toFixed(1)}× · {mapCaption}
            </div>
          </div>

          {/* Pane 3: Floating Bottom Destination Card + Single Warm-Champagne Primary CTA (G1) */}
          <div className="relative z-20 shrink-0 border-t border-[#e8cfa0]/14 bg-[#0a0907]/94 px-4 py-3.5 backdrop-blur-md sm:px-6 sm:py-4">
            <div className="mx-auto flex max-w-5xl flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-start gap-3.5">
                <span
                  aria-hidden="true"
                  className="mt-0.5 hidden h-12 w-12 shrink-0 rounded-full border border-[#e8cfa0]/30 shadow-[inset_-5px_-5px_12px_rgba(0,0,0,0.72)] sm:block"
                  style={{ background: ACT_ORB_STYLES[focusedAct.id] }}
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="font-mono-tabular text-[11.5px] tracking-[0.14em] uppercase text-[#d7b579]">
                    {selectedEyebrow} · {focusedNode.code} · {ui.bookNames[focusedAct.book]}
                  </div>
                  <div className="text-[17px] font-semibold tracking-[-0.015em] text-[#f5f0e6]">
                    {focusedAct.index} — {focusedAct.title[locale]}
                  </div>
                  <p className="text-[13px] leading-relaxed text-[#d7cfc0]">
                    {focusedAct.l1.hook[locale]}
                  </p>
                  {SCENE_CONTRACTS[focusedAct.id]?.storyBeats.length ? (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <span className="sr-only">{ui.storyBeatsLabel}</span>
                      {SCENE_CONTRACTS[focusedAct.id].storyBeats.map((beat) => (
                        <button
                          key={beat.id}
                          type="button"
                          title={beat.label[locale]}
                          onClick={() => {
                            const parsed = parseObservatoryQuery(beat.query);
                            delete parsed.locale;
                            const aimTarget = parsed.surfaceAimTarget;
                            const targetEra = parsed.solarEra;
                            delete parsed.surfaceAimTarget;
                            setAct(focusedAct.id);
                            useObservatoryStore.getState().patch(parsed);
                            if (targetEra) {
                              const st = useObservatoryStore.getState();
                              st.patch({ solarYearsRev: st.solarYearsRev + 1 });
                              st.requestFlyToSelected();
                            }
                            if (aimTarget) useObservatoryStore.getState().requestSurfaceAim(aimTarget);
                            closeModal();
                          }}
                          className="rounded-lg border border-[#e8cfa0]/22 bg-[#e8cfa0]/8 px-2.5 py-1 text-[12px] font-medium text-[#ede2cc] transition hover:border-[#f2ddb2]/65 hover:bg-[#e8cfa0]/18 hover:text-[#fffaf0]"
                        >
                          {beat.label[locale]}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>

              <button
                type="button"
                data-testid="saga-map-open-cta"
                onClick={() => navigateToAct(focusedAct.id)}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#f2e2be] px-5 py-2.5 text-[13.5px] font-semibold text-[#0c0a08] shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition hover:bg-[#faedd1]"
              >
                <span>{openChapterLabel}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
