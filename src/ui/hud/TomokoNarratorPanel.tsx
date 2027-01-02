import { ChevronDown, ChevronUp, ExternalLink, Eye, SlidersHorizontal, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { OBSERVATORY_ACTS } from "../../content/acts";
import {
  runTomokoHintAction,
  TOMOKO_ACT_GUIDES,
  TOMOKO_UI,
} from "../../content/tomokoGuide";
import { UI_STRINGS } from "../../content/uiStrings";
import { useTomokoSpeech } from "../../hooks/useTomokoSpeech";
import { readStringStorage, writeStringStorage } from "../../state/observatoryStorage";
import {
  DEPTH_LEVELS,
  useObservatoryStore,
  type Locale,
} from "../../state/observatoryStore";

/** Estimates a natural silent-mode lip-sync cadence duration from caption length & script. */
export function estimateSilentCaptionDurationMs(text: string, locale: Locale): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const msPerChar = locale === "zh-CN" ? 230 : 68;
  const estimated = Math.round(600 + trimmed.length * msPerChar);
  return Math.max(2400, Math.min(20_000, estimated));
}
import { MathFormula } from "../MathFormula";
import { RichInline } from "../RichInline";
import { TomokoLivePortrait } from "./TomokoLivePortrait";

export function TomokoNarratorPanel() {
  const {
    locale,
    depth,
    spoilerTier,
    act,
    tomokoOpen,
    hudCollapsed,
    setDepth,
    setTomokoOpen,
    toggleHudCollapsed,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      depth: s.depth,
      spoilerTier: s.spoilerTier,
      act: s.act,
      tomokoOpen: s.tomokoOpen,
      hudCollapsed: s.hudCollapsed,
      setDepth: s.setDepth,
      setTomokoOpen: s.setTomokoOpen,
      toggleHudCollapsed: s.toggleHudCollapsed,
    })),
  );

  const [hintState, setHintState] = useState<{ act: typeof act; idx: number } | null>(null);
  const activeHintIdx = hintState?.act === act ? hintState.idx : null;
  const setActiveHintIdx = (idx: number | null) =>
    setHintState(idx === null ? null : { act, idx });
  const [speaking, setSpeaking] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(
    () => readStringStorage("ephemeris:tomoko:voice") === "1",
  );

  const ui = UI_STRINGS[locale];
  const tomokoUi = TOMOKO_UI[locale];
  const consoleLabel = UI_STRINGS[locale].archAudit.console;
  const currentAct =
    OBSERVATORY_ACTS.find((a) => a.id === act) ?? OBSERVATORY_ACTS[0];
  const guide = TOMOKO_ACT_GUIDES[currentAct.id];

  const spokenText =
    activeHintIdx !== null
      ? guide.hints[activeHintIdx].tip[locale]
      : guide.greeting[locale];

  const speech = useTomokoSpeech({
    locale,
    text: guide.greeting[locale],
    enabled: tomokoOpen && voiceEnabled && activeHintIdx === null,
    actId: currentAct.id,
    isGreeting: activeHintIdx === null,
  });

  // Trigger organic silent-mode speech cadence when opening or changing spoken caption (never on depth toggle)
  useEffect(() => {
    if (!tomokoOpen || (voiceEnabled && activeHintIdx === null)) {
      setSpeaking(false);
      return;
    }
    const durationMs = estimateSilentCaptionDurationMs(spokenText, locale);
    if (durationMs <= 0) {
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    const t = window.setTimeout(() => setSpeaking(false), durationMs);
    return () => window.clearTimeout(t);
  }, [act, activeHintIdx, tomokoOpen, locale, voiceEnabled, spokenText]);

  if (!tomokoOpen) return null;

  const isSpeakingNow = speaking || speech.active;
  const toggleVoice = () => {
    const next = !voiceEnabled;
    if (next) {
      if (activeHintIdx !== null) setActiveHintIdx(null);
      const started = speech.speakNow(guide.greeting[locale]);
      setVoiceEnabled(started);
      writeStringStorage("ephemeris:tomoko:voice", started ? "1" : "0");
    } else {
      setVoiceEnabled(false);
      writeStringStorage("ephemeris:tomoko:voice", "0");
      speech.stop();
    }
  };

  return (
    <aside
      id="tomoko-narrator-panel"
      data-hud-role="tomoko"
      data-testid="tomoko-narrator-panel"
      aria-label={tomokoUi.name}
      className={["obs-panel bg-canvas/95 pointer-events-auto mt-auto flex h-auto max-h-[31.9dvh] w-full min-h-0",
        "min-w-0 max-w-full flex-col overflow-y-auto rounded-sharp border-amber/30 p-3 text-ink-primary md:w-[356px]"].join(" ")}
    >
      {/* Living Museum 4:5 Portrait + Persona Header (zero AI circle, zero animate-pulse) */}
      <div className="flex shrink-0 items-center gap-3.5">
        <div className="obs-tomoko-frame relative shrink-0">
          <TomokoLivePortrait
            speaking={isSpeakingNow}
            mood={guide.mood}
            size="lg"
            ariaLabel={`${tomokoUi.name} — ${tomokoUi.subtitle}`}
            className="rounded-none"
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <h2
              className="truncate text-subtitle text-ink-primary"
              style={{ fontVariationSettings: '"wght" 560' }}
            >
              {tomokoUi.name}
            </h2>
            <div className="flex shrink-0 items-center gap-0.5">
              {speech.supported && (
                <button
                  type="button"
                  data-testid="tomoko-voice-button"
                  aria-pressed={voiceEnabled}
                  onClick={toggleVoice}
                  title={voiceEnabled ? tomokoUi.voiceOn : tomokoUi.voiceOff}
                  aria-label={voiceEnabled ? tomokoUi.voiceOn : tomokoUi.voiceOff}
                  className={`obs-touch-target flex shrink-0 items-center justify-center rounded-sharp p-1.5 transition ${
                    voiceEnabled
                      ? "border border-amber/50 text-amber-bright"
                      : "text-ink-secondary hover:text-ink-primary"
                  }`}
                >
                  {voiceEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                </button>
              )}
              <button
                type="button"
                data-testid="tomoko-close-button"
                onClick={() => setTomokoOpen(false)}
                title={tomokoUi.closeButton}
                aria-label={tomokoUi.closeButton}
                className="obs-touch-target flex shrink-0 items-center justify-center rounded-sharp p-1.5 text-ink-secondary transition hover:text-ink-primary"
              >
                <X size={15} />
              </button>
            </div>
          </div>
          <p className="truncate text-caption leading-snug text-ink-secondary">
            {tomokoUi.subtitle}
          </p>

          {/* Thematic sections (Основы / Модели / Наука) — hairline underline tabs */}
          <div
            role="group"
            aria-label={ui.depthGroupLabel}
            className="mt-2 flex items-center gap-4 border-b border-white/10"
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
                  className={`border-b-[1.5px] pb-1.5 font-mono-tabular text-caption transition ${
                    active
                      ? "border-amber-bright font-medium text-amber-bright"
                      : "border-transparent text-ink-secondary hover:text-ink-primary"
                  }`}
                >
                  {ui.depthLabels[lvl].short}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Scrollable Narration Body: Flat Editorial Column (Zero Nested Box Soup) */}
      <div
        tabIndex={0}
        className={["obs-scroll mt-2 min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain pb-2 pr-1",
          "text-label leading-relaxed text-ink-primary focus-visible:outline-2 focus-visible:outline-amber"].join(" ")}
      >
        {/* Calm Museum Audio-Guide Strip (or Silent Scene Note indicator when viewing a hint) */}
        <div className="flex items-center justify-between gap-2 text-micro font-mono-tabular text-ink-secondary">
          {activeHintIdx === null ? (
            <>
              <span className="shrink-0 uppercase tracking-wider text-amber/90">
                {tomokoUi.audioGuideLabel} · {currentAct.index}
              </span>
              {speech.active && speech.duration > 0 ? (
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="h-[2px] flex-1 overflow-hidden rounded-full bg-white/12">
                    <span
                      className="block h-full bg-amber-bright transition-[width] duration-150"
                      style={{ width: `${Math.round(speech.progress * 100)}%` }}
                    />
                  </span>
                  <span className="shrink-0 text-micro text-amber-bright">
                    {`${Math.floor(speech.currentTime)}s / ${Math.round(speech.duration)}s`}
                  </span>
                </div>
              ) : speech.supported ? (
                <button
                  type="button"
                  onClick={() => {
                    const started = speech.speakNow(guide.greeting[locale]);
                    if (started) {
                      setVoiceEnabled(true);
                      writeStringStorage("ephemeris:tomoko:voice", "1");
                    }
                  }}
                  className="text-micro text-amber-bright/90 transition hover:text-amber-bright"
                >
                  ▶ {tomokoUi.voiceOff}
                </button>
              ) : null}
            </>
          ) : (
            <>
              <span className="shrink-0 uppercase tracking-wider text-cyan/85">
                {tomokoUi.silentNoteLabel}
              </span>
              <button
                type="button"
                onClick={() => setActiveHintIdx(null)}
                className="text-micro text-amber-bright/90 underline decoration-amber/40 underline-offset-2 hover:text-amber-bright"
              >
                ← {tomokoUi.audioGuideLabel}
              </button>
            </>
          )}
        </div>

        {/* Tomoko Spoken Line — single warm accent bar, no nested border card */}
        <blockquote
          data-testid="tomoko-speech"
          aria-live="polite"
          className={`border-l-2 pl-3 py-0.5 text-label leading-relaxed text-ink-strong ${
            guide.mood === "warning"
              ? "border-red-400/70"
              : guide.mood === "elegy"
                ? "border-sky-400/70"
                : guide.mood === "cosmos"
                  ? "border-cyan/70"
                  : "border-amber/75"
          }`}
        >
          <p>{spokenText}</p>
          {activeHintIdx !== null && guide.hints[activeHintIdx]?.action && (
            <button
              type="button"
              data-testid="tomoko-hint-action"
              onClick={() => {
                const actObj = guide.hints[activeHintIdx]?.action;
                if (actObj) runTomokoHintAction(actObj);
                if (window.matchMedia("(max-width: 767px)").matches) {
                  setTomokoOpen(false);
                }
              }}
              className={["mt-2 inline-flex items-center gap-1.5 rounded-lg border border-amber/45",
                "bg-amber/14 px-2.5 py-1 text-caption font-medium text-amber-bright transition hover:bg-amber/24"].join(" ")}
            >
              <Eye size={12} aria-hidden="true" />
              <span>{tomokoUi.showAction}</span>
            </button>
          )}
        </blockquote>

        {/* Interactive Contextual Hints */}
        <div className="flex flex-wrap gap-1.5">
          {guide.hints.map((hint, idx) => {
            const selected = activeHintIdx === idx;
            return (
              <button
                key={hint.id}
                type="button"
                data-testid={`tomoko-hint-${idx}`}
                aria-expanded={selected}
                onClick={() => setActiveHintIdx(selected ? null : idx)}
                className={`inline-flex min-h-[32px] max-w-full items-center gap-1 rounded-lg border px-2.5 py-1 text-left text-caption font-medium transition ${
                  selected
                    ? "border-amber/65 bg-amber/18 text-amber-bright"
                    : "border-white/14 bg-white/5 text-ink-body hover:border-accent/45 hover:text-white"
                }`}
              >
                <span className="truncate">{hint.label[locale]}</span>
                {selected ? (
                  <ChevronUp size={12} className="shrink-0" />
                ) : (
                  <ChevronDown size={12} className="shrink-0" />
                )}
              </button>
            );
          })}
        </div>

        {/* Scientific Theory, Equations & 2026 Citations — flat hairline rhythm */}
        <section
          data-hud-section="theory"
          className="space-y-2 border-t border-white/10 pt-2.5"
        >
          <p className="text-label leading-relaxed text-ink-body">
            {currentAct.storyMotif[spoilerTier][locale]}
          </p>

          {depth === "L1" && (
            <>
              <h3 className="pt-1 text-body font-semibold leading-snug text-amber-bright">
                {currentAct.l1.hook[locale]}
              </h3>
              <p className="text-label leading-relaxed text-ink-primary">
                {currentAct.l1.copy[locale]}
              </p>
              <p className="border-l-2 border-accent/55 pl-3 py-0.5 text-label leading-relaxed text-accent-strong">
                {currentAct.l1.tryAction[locale]}
              </p>
            </>
          )}

          {depth === "L2" && (
            <>
              <div className="text-label leading-relaxed text-ink-primary">
                <RichInline text={currentAct.l2.copy[locale]} />
              </div>
              {currentAct.l2.equations.map((eq, idx) => (
                <MathFormula
                  key={idx}
                  latex={eq}
                  className="obs-card rounded-xl px-2.5 py-1.5 text-xs"
                />
              ))}
            </>
          )}

          {depth === "L3" && (
            <>
              <div className="text-label leading-relaxed text-ink-primary">
                <RichInline text={currentAct.l3.copy[locale]} />
              </div>
              {currentAct.l3.equations.map((eq, idx) => (
                <MathFormula
                  key={idx}
                  latex={eq}
                  className="obs-card rounded-xl px-2.5 py-1.5 text-xs"
                />
              ))}
              {currentAct.l3.citations.length > 0 && (
                <div className="border-t border-white/10 pt-2">
                  <div className="mb-1 text-xs font-semibold tracking-wider uppercase text-ink-muted">
                    {ui.citationsTitle}
                  </div>
                  <ul className="space-y-1 text-label text-ink-primary">
                    {currentAct.l3.citations.map((cit, idx) => (
                      <li key={idx}>
                        <a
                          href={cit.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-baseline gap-1 text-accent transition hover:text-accent-paper hover:underline"
                        >
                          <ExternalLink
                            size={11}
                            className="shrink-0 translate-y-0.5"
                          />
                          <span>
                            {cit.label} ({cit.year})
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {hudCollapsed && (
        <div className="mt-2 flex shrink-0 justify-end border-t border-white/10 pt-2">
          <button
            type="button"
            data-testid="hud-expand-button"
            onClick={toggleHudCollapsed}
            aria-expanded={!hudCollapsed}
            aria-label={`${consoleLabel} (C)`}
            title={`${consoleLabel} (C)`}
            className={["obs-touch-target inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-accent/35",
              "bg-accent/8 px-2.5 py-1 text-caption text-accent-strong transition hover:border-accent/70 hover:text-white"].join(" ")}
          >
            <SlidersHorizontal size={12} aria-hidden="true" className="hidden shrink-0 md:inline" />
            <span aria-hidden="true" className="md:hidden">⌃</span>
            <span>{consoleLabel}</span>
            <kbd className="hidden rounded border border-accent/30 bg-accent/10 px-1 font-mono-tabular text-micro leading-tight text-accent md:inline">
              C
            </kbd>
          </button>
        </div>
      )}
    </aside>
  );
}
