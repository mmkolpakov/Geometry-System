import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  HelpCircle,
  Map as MapIcon,
  Minimize2,
  Maximize2,
  RotateCcw,
  Share2,
  Check,
  ExternalLink,
} from "lucide-react";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import { OBSERVATORY_ACTS } from "../content/acts";
import { UI_STRINGS } from "../content/uiStrings";
import { presetModelAuPerUnit } from "../domain/nbody3d";
import { evaluateCCCStage } from "../domain/sagaPhysics";
import type { PulseSoundKind } from "../engine/cosmicAudio";
import type { PhysicsController } from "../hooks/usePhysicsWorker";
import {
  ACT_ORDER,
  DEPTH_LEVELS,
  LOCALES,
  SPOILER_TIERS,
  useObservatoryStore,
  type ActId,
  type DepthLevel,
  type Locale,
  type SpoilerTier,
} from "../state/observatoryStore";
import { DarkForestControls } from "./acts/DarkForestControls";
import { DimensionsControls } from "./acts/DimensionsControls";
import { DropletControls } from "./acts/DropletControls";
import { GeometryControls } from "./acts/GeometryControls";
import { PhotoidControls } from "./acts/PhotoidControls";
import { PocketControls } from "./acts/PocketControls";
import { RedCoastControls } from "./acts/RedCoastControls";
import { RedemptionControls } from "./acts/RedemptionControls";
import { SurfaceSkyControls } from "./acts/SurfaceSkyControls";
import { ThreeSunsControls } from "./acts/ThreeSunsControls";
import { AudioControls } from "./components/AudioControls";
import { HelpPopover } from "./HelpPopover";
import { useKatex } from "./katexLoader";
import { MathFormula } from "./MathFormula";
import { OnboardingTour } from "./OnboardingTour";
import { SagaMapOverlay } from "./SagaMapOverlay";

function renderInlineMarkdown(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-ink-primary">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={`${keyPrefix}-i-${idx}`} className="italic text-ink-primary">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <Fragment key={`${keyPrefix}-t-${idx}`}>{part}</Fragment>;
  });
}

function RichInline({ text }: { text: string }) {
  const hasMath = text.includes("$");
  const katex = useKatex(hasMath);
  const tokens = text.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);

  return (
    <>
      {tokens.map((tok, i) => {
        const isDisplay = tok.startsWith("$$") && tok.endsWith("$$") && tok.length > 4;
        const isInline =
          !isDisplay && tok.startsWith("$") && tok.endsWith("$") && tok.length > 2;
        if (isDisplay || isInline) {
          const math = isDisplay ? tok.slice(2, -2) : tok.slice(1, -1);
          if (katex) {
            const html = katex.renderToString(math, {
              displayMode: isDisplay,
              throwOnError: false,
              strict: false,
            });
            return (
              <span
                key={i}
                className={isDisplay ? "my-1 block overflow-x-auto" : "inline-block align-baseline"}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          }
          return (
            <span key={i} className="font-mono-tabular text-cyan">
              {math}
            </span>
          );
        }
        return <Fragment key={i}>{renderInlineMarkdown(tok, String(i))}</Fragment>;
      })}
    </>
  );
}

function ActControls({
  actId,
  depth,
  physics,
  onPulseSound,
}: {
  actId: ActId;
  depth: DepthLevel;
  physics: PhysicsController;
  onPulseSound: (kind?: PulseSoundKind) => void;
}) {
  switch (actId) {
    case "red-coast":
      return <RedCoastControls depth={depth} onPulseSound={onPulseSound} />;
    case "three-suns":
      return <ThreeSunsControls depth={depth} physics={physics} onPulseSound={onPulseSound} />;
    case "surface-sky":
      return <SurfaceSkyControls depth={depth} />;
    case "droplet-qcd":
      return <DropletControls depth={depth} onPulseSound={onPulseSound} />;
    case "dark-forest":
      return <DarkForestControls depth={depth} />;
    case "photoid-time":
      return <PhotoidControls depth={depth} onPulseSound={onPulseSound} />;
    case "geometry-cosmos":
      return <GeometryControls depth={depth} />;
    case "dimensions":
      return <DimensionsControls depth={depth} />;
    case "pocket-universe":
      return <PocketControls depth={depth} />;
    case "redemption-time":
      return <RedemptionControls depth={depth} />;
  }
}

function useCompactScaleReadout(): string {
  return useObservatoryStore((s) => {
    const ui = UI_STRINGS[s.locale];
    switch (s.act) {
      case "red-coast":
        return s.solarPhysicalScale
          ? `${ui.scalePhysical} · 0.4–30 ${ui.units.au}`
          : `${ui.scaleOverview} · 0.4–170 ${ui.units.au}`;
      case "three-suns":
        return `1 u ≈ ${presetModelAuPerUnit(s.triplePreset).toFixed(2)} ${ui.units.au}`;
      case "surface-sky":
        return `${ui.tempLabel}: ${s.sim.sky.equilibriumTempK.toFixed(0)} K`;
      case "droplet-qcd":
        return s.dropletView === "pasta" ? "fm (10⁻¹⁵ m)" : "3.5 m · 10³ km";
      case "dark-forest":
        return `1 u = 1 ${ui.units.ly}`;
      case "photoid-time":
        return `r_s/r = ${s.dilationRsRatio.toFixed(2)}`;
      case "geometry-cosmos":
        return s.warpMode
          ? `v_s = ${s.warpBeta.toFixed(2)}c`
          : `K = ${s.curvatureK.toFixed(2)}`;
      case "dimensions":
        return s.dimMode === "slice4d"
          ? `w = ${s.sliceW.toFixed(2)}`
          : `π = ${Math.round(s.flattenProgress * 100)}%`;
      case "pocket-universe":
        return `b₀ = ${s.wormholeThroat.toFixed(2)} · −${s.pocketMassWithdrawnPct}%`;
      case "redemption-time":
        return `${evaluateCCCStage(s.cccProgress).effectiveDimensions.toFixed(1)}D · CCC`;
    }
  });
}

const LOCALE_LABELS: Record<Locale, string> = {
  ru: "RU",
  en: "EN",
  "zh-CN": "中文",
};

export function ObservatoryHUD({
  physics,
  onPulseSound,
}: {
  physics: PhysicsController;
  onPulseSound: (kind?: PulseSoundKind) => void;
}) {
  const {
    locale,
    depth,
    spoilerTier,
    act,
    presentationMode,
    activeModal,
    hudCollapsed,
    setLocale,
    setDepth,
    setSpoilerTier,
    setAct,
    stepAct,
    togglePresentationMode,
    toggleSagaMap,
    toggleHelp,
    closeModal,
    toggleHudCollapsed,
    requestCameraReset,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      depth: s.depth,
      spoilerTier: s.spoilerTier,
      act: s.act,
      presentationMode: s.presentationMode,
      activeModal: s.activeModal,
      hudCollapsed: s.hudCollapsed,
      setLocale: s.setLocale,
      setDepth: s.setDepth,
      setSpoilerTier: s.setSpoilerTier,
      setAct: s.setAct,
      stepAct: s.stepAct,
      togglePresentationMode: s.togglePresentationMode,
      toggleSagaMap: s.toggleSagaMap,
      toggleHelp: s.toggleHelp,
      closeModal: s.closeModal,
      toggleHudCollapsed: s.toggleHudCollapsed,
      requestCameraReset: s.requestCameraReset,
    })),
  );

  const scaleReadout = useCompactScaleReadout();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(t);
  }, [copied]);

  const ui = UI_STRINGS[locale];
  const currentAct =
    OBSERVATORY_ACTS.find((a) => a.id === act) ?? OBSERVATORY_ACTS[0];
  const currentIdx = ACT_ORDER.indexOf(currentAct.id);

  const handleCopyShare = () => {
    void navigator.clipboard?.writeText(window.location.href);
    setCopied(true);
  };

  if (presentationMode) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={togglePresentationMode}
            className="obs-bar pointer-events-auto flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs text-ink-primary transition hover:border-amber/50"
          >
            <Eye size={14} className="text-amber" />
            <span>{ui.exitPresentation}</span>
          </button>
        </div>
        <div className="flex justify-end">
          <span className="obs-bar rounded-xl px-2.5 py-1 font-mono-tabular text-xs text-ink-secondary">
            {scaleReadout}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-2.5 sm:p-3.5">
      {/* Top Bar */}
      <header
        data-hud-role="topbar"
        className="flex flex-wrap items-center justify-between gap-2"
      >
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <div className="obs-bar flex items-center gap-2.5 rounded-xl px-3 py-1.5">
            <span className="font-editorial text-base font-semibold tracking-widest text-amber">
              {ui.brand}
            </span>
            <span className="hidden h-3.5 w-px bg-white/15 xl:inline-block" />
            <span className="hidden text-xs text-ink-secondary xl:inline">
              {ui.subtitle}
            </span>
          </div>

          <div
            role="group"
            aria-label={ui.depthGroupLabel}
            className="obs-bar flex items-center gap-0.5 rounded-xl p-0.5"
          >
            {DEPTH_LEVELS.map((lvl) => {
              const active = depth === lvl;
              return (
                <button
                  key={lvl}
                  type="button"
                  data-testid={`depth-${lvl}`}
                  aria-pressed={active}
                  title={ui.depthLabels[lvl].hint}
                  onClick={() => setDepth(lvl)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-amber font-semibold text-canvas"
                      : "text-ink-secondary hover:bg-white/8 hover:text-white"
                  }`}
                >
                  {ui.depthLabels[lvl].short}
                </button>
              );
            })}
          </div>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          <label className="obs-bar hidden cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs text-ink-secondary hover:border-white/25 md:flex">
            <span className="text-ink-muted">{ui.spoilerGroupLabel}</span>
            <select
              aria-label={ui.spoilerGroupLabel}
              data-testid="spoiler-select"
              value={spoilerTier}
              onChange={(e) => setSpoilerTier(e.target.value as SpoilerTier)}
              className="cursor-pointer bg-transparent text-xs font-medium text-ink-primary"
            >
              {SPOILER_TIERS.map((tier) => (
                <option key={tier} value={tier} className="bg-surface">
                  {ui.spoilerLabels[tier]}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            data-testid="saga-map-button"
            onClick={toggleSagaMap}
            title={ui.sagaMap}
            aria-label={ui.sagaMap}
            aria-pressed={activeModal === "saga-map"}
            className="obs-bar flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-amber-bright transition hover:border-amber/50"
          >
            <MapIcon size={14} />
            <span className="hidden xl:inline">{ui.sagaMap}</span>
          </button>

          <div
            className="obs-bar flex items-center gap-0.5 rounded-xl p-0.5"
            role="group"
            aria-label={ui.languageLabel}
          >
            {LOCALES.map((loc) => (
              <button
                key={loc}
                type="button"
                data-testid={`lang-${loc}`}
                aria-pressed={locale === loc}
                onClick={() => setLocale(loc)}
                className={`rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                  locale === loc
                    ? "bg-white/16 text-white"
                    : "text-ink-secondary hover:text-white"
                }`}
              >
                {LOCALE_LABELS[loc]}
              </button>
            ))}
          </div>

          <AudioControls compact />

          <button
            type="button"
            data-testid="help-button"
            onClick={toggleHelp}
            title={ui.helpButton}
            aria-label={ui.helpButton}
            aria-pressed={activeModal === "help"}
            className="obs-bar flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium text-ink-secondary transition hover:border-amber/45 hover:text-white"
          >
            <HelpCircle size={14} className="text-amber" />
            <span className="hidden xl:inline">{ui.helpButton}</span>
          </button>

          <button
            type="button"
            onClick={requestCameraReset}
            title={ui.resetView}
            aria-label={ui.resetView}
            className="obs-bar flex items-center justify-center rounded-xl p-2 text-ink-secondary transition hover:text-white"
          >
            <RotateCcw size={14} />
          </button>

          <button
            type="button"
            onClick={handleCopyShare}
            title={ui.share}
            aria-label={ui.share}
            className="obs-bar hidden items-center gap-1 rounded-xl px-2.5 py-2 text-xs text-ink-secondary transition hover:text-white sm:flex"
          >
            {copied ? (
              <Check size={14} className="text-ok" />
            ) : (
              <Share2 size={14} />
            )}
            <span className="hidden xl:inline">
              {copied ? ui.copied : ui.share}
            </span>
          </button>

          <button
            type="button"
            onClick={togglePresentationMode}
            title={ui.presentation}
            aria-label={ui.presentation}
            className="obs-bar hidden items-center justify-center rounded-xl p-2 text-ink-secondary transition hover:text-white md:flex"
          >
            <EyeOff size={14} />
          </button>
        </div>
      </header>

      {/* Center Middle Row — Left Floating Theory & Controls Inspector */}
      <div className="relative my-2 flex min-h-0 flex-1 items-start justify-between">
        {hudCollapsed ? (
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              data-testid="hud-expand-button"
              onClick={toggleHudCollapsed}
              className="obs-panel flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium text-amber-bright transition hover:border-amber/60"
            >
              <Maximize2 size={14} />
              <span>{ui.showPanel}</span>
              <span className="font-mono-tabular text-ink-muted">
                {currentAct.index}
              </span>
            </button>
            <span className="obs-bar rounded-xl px-2.5 py-2 font-mono-tabular text-xs text-cyan md:hidden">
              {scaleReadout}
            </span>
          </div>
        ) : (
          <aside
            data-hud-role="inspector"
            data-testid="observatory-inspector"
            className="obs-panel obs-scroll pointer-events-auto flex max-h-full w-full max-w-[420px] flex-col overflow-y-auto rounded-2xl p-4 text-ink-primary"
          >
            {/* Inspector Header */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono-tabular font-semibold text-amber">
                    {currentAct.index} / {OBSERVATORY_ACTS.length}
                  </span>
                  <span className="text-ink-muted">·</span>
                  <span className="text-cyan">
                    {ui.epistemic[currentAct.epistemic]}
                  </span>
                </div>
                <h1 className="mt-1 font-editorial text-xl leading-snug font-medium text-ink-primary">
                  {currentAct.title[locale]}
                </h1>
              </div>

              <button
                type="button"
                onClick={toggleHudCollapsed}
                title={ui.hidePanel}
                aria-label={ui.hidePanel}
                className="shrink-0 rounded-lg p-1.5 text-ink-muted transition hover:bg-white/10 hover:text-white"
              >
                <Minimize2 size={14} />
              </button>
            </div>

            {/* Book / Story Context Motif */}
            <p className="mt-2 rounded-xl border border-white/8 bg-white/4 px-3 py-2 text-xs leading-relaxed text-ink-secondary">
              {currentAct.storyMotif[spoilerTier][locale]}
            </p>

            {/* Depth Layer Copy + Equations */}
            <div className="mt-3 space-y-2.5 text-sm leading-relaxed">
              {depth === "L1" && (
                <>
                  <p className="font-medium text-amber-bright">
                    {currentAct.l1.hook[locale]}
                  </p>
                  <p className="text-xs leading-relaxed text-ink-primary">
                    {currentAct.l1.copy[locale]}
                  </p>
                  <p className="rounded-xl border border-cyan/25 bg-cyan/8 px-3 py-2 text-xs text-cyan-bright">
                    {currentAct.l1.tryAction[locale]}
                  </p>
                </>
              )}

              {depth === "L2" && (
                <>
                  <p className="text-xs leading-relaxed text-ink-primary">
                    <RichInline text={currentAct.l2.copy[locale]} />
                  </p>
                  {currentAct.l2.equations.map((eq, idx) => (
                    <MathFormula
                      key={idx}
                      latex={eq}
                      className="obs-card rounded-xl px-3 py-1.5 text-xs"
                    />
                  ))}
                </>
              )}

              {depth === "L3" && (
                <>
                  <p className="text-xs leading-relaxed text-ink-primary">
                    <RichInline text={currentAct.l3.copy[locale]} />
                  </p>
                  {currentAct.l3.equations.map((eq, idx) => (
                    <MathFormula
                      key={idx}
                      latex={eq}
                      className="obs-card rounded-xl px-3 py-1.5 text-xs"
                    />
                  ))}
                </>
              )}
            </div>

            {/* Interactive Controls Section */}
            <div className="mt-4 border-t border-white/10 pt-3">
              <div className="mb-2.5 flex items-center justify-between text-xs font-semibold tracking-wider uppercase text-ink-muted">
                <span>{ui.controlsSectionTitle}</span>
                <span className="font-mono-tabular text-[11px] font-normal normal-case text-cyan lg:hidden">
                  {scaleReadout}
                </span>
              </div>
              <ActControls
                actId={currentAct.id}
                depth={depth}
                physics={physics}
                onPulseSound={onPulseSound}
              />
            </div>

            {/* L3 Peer-Reviewed Citations */}
            {depth === "L3" && currentAct.l3.citations.length > 0 && (
              <div className="mt-4 border-t border-white/10 pt-3">
                <div className="mb-1.5 text-xs font-semibold tracking-wider uppercase text-ink-muted">
                  {ui.citationsTitle}
                </div>
                <ul className="space-y-1 text-xs">
                  {currentAct.l3.citations.map((cit, idx) => (
                    <li key={idx}>
                      <a
                        href={cit.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-baseline gap-1 text-cyan transition hover:text-cyan-bright hover:underline"
                      >
                        <ExternalLink size={11} className="shrink-0 translate-y-0.5" />
                        <span>
                          {cit.label} ({cit.year})
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Bottom 10-Act Stepper + Compact Live Scale Readout */}
      <footer
        data-hud-role="footer"
        className="flex flex-wrap items-center justify-between gap-2"
      >
        <div className="pointer-events-auto flex min-w-0 flex-1 items-center gap-1.5">
          <button
            type="button"
            onClick={() => stepAct(-1)}
            disabled={currentIdx <= 0}
            title={ui.prevAct}
            aria-label={ui.prevAct}
            className="obs-bar shrink-0 rounded-xl p-2 text-ink-secondary transition hover:text-white disabled:opacity-35"
          >
            <ChevronLeft size={15} />
          </button>

          <nav
            aria-label={ui.sagaMapTitle}
            className="obs-bar obs-scroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto rounded-xl p-1"
          >
            {OBSERVATORY_ACTS.map((item) => {
              const active = item.id === currentAct.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`act-${item.id}`}
                  aria-current={active ? "step" : undefined}
                  onClick={() => setAct(item.id)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition ${
                    active
                      ? "bg-amber font-semibold text-canvas"
                      : "text-ink-secondary hover:bg-white/8 hover:text-white"
                  }`}
                >
                  <span
                    className={`font-mono-tabular ${
                      active ? "text-canvas" : "text-amber"
                    }`}
                  >
                    {item.index}
                  </span>
                  <span className="whitespace-nowrap">{item.shortNav[locale]}</span>
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => stepAct(1)}
            disabled={currentIdx >= ACT_ORDER.length - 1}
            title={ui.nextAct}
            aria-label={ui.nextAct}
            className="obs-bar shrink-0 rounded-xl p-2 text-ink-secondary transition hover:text-white disabled:opacity-35"
          >
            <ChevronRight size={15} />
          </button>
        </div>

        <div className="obs-bar pointer-events-auto hidden items-center gap-2 rounded-xl px-3 py-1.5 text-xs lg:flex">
          <span className="font-mono-tabular text-cyan">{scaleReadout}</span>
          <span className="text-ink-muted">·</span>
          <span className="text-ink-muted">
            {act === "surface-sky" ? ui.surfaceDragHint : ui.dragHint}
          </span>
        </div>
      </footer>

      <OnboardingTour />
      <SagaMapOverlay />
      <HelpPopover open={activeModal === "help"} onClose={closeModal} />
    </div>
  );
}
