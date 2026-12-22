import { ChevronDown, ChevronUp, ExternalLink, Eye, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { OBSERVATORY_ACTS } from "../../content/acts";
import {
  runTomokoHintAction,
  TOMOKO_ACT_GUIDES,
  TOMOKO_UI,
  type TomokoMood,
} from "../../content/tomokoGuide";
import { UI_STRINGS } from "../../content/uiStrings";
import { useTomokoSpeech } from "../../hooks/useTomokoSpeech";
import { readStringStorage, writeStringStorage } from "../../state/storage";
import {
  DEPTH_LEVELS,
  useObservatoryStore,
} from "../../state/observatoryStore";
import { MathFormula } from "../MathFormula";
import { RichInline } from "../RichInline";
import { TomokoLivePortrait } from "./TomokoLivePortrait";

const MOOD_RINGS: Record<TomokoMood, string> = {
  "tea-ceremony": "ring-amber/70 shadow-[0_0_18px_rgba(245,158,11,0.22)]",
  warning: "ring-red-400/75 shadow-[0_0_18px_rgba(248,113,113,0.24)]",
  elegy: "ring-sky-400/70 shadow-[0_0_18px_rgba(56,189,248,0.22)]",
  cosmos: "ring-cyan/75 shadow-[0_0_18px_rgba(34,211,238,0.24)]",
};

const MOOD_ACCENTS: Record<TomokoMood, string> = {
  "tea-ceremony": "border-amber/45 bg-amber/8",
  warning: "border-red-400/45 bg-red-500/8",
  elegy: "border-sky-400/45 bg-sky-500/8",
  cosmos: "border-cyan/45 bg-cyan/8",
};

export function TomokoNarratorPanel() {
  const {
    locale,
    depth,
    spoilerTier,
    act,
    tomokoOpen,
    setDepth,
    setTomokoOpen,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      depth: s.depth,
      spoilerTier: s.spoilerTier,
      act: s.act,
      tomokoOpen: s.tomokoOpen,
      setDepth: s.setDepth,
      setTomokoOpen: s.setTomokoOpen,
    })),
  );

  const [hintState, setHintState] = useState<{ act: typeof act; idx: number } | null>(null);
  const activeHintIdx = hintState?.act === act ? hintState.idx : null;
  const setActiveHintIdx = (idx: number | null) =>
    setHintState(idx === null ? null : { act, idx });
  const [speaking, setSpeaking] = useState(true);
  const [voiceNotice, setVoiceNotice] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(
    () => readStringStorage("ephemeris:tomoko:voice") === "1",
  );

  const ui = UI_STRINGS[locale];
  const tomokoUi = TOMOKO_UI[locale];
  const currentAct =
    OBSERVATORY_ACTS.find((a) => a.id === act) ?? OBSERVATORY_ACTS[0];
  const guide = TOMOKO_ACT_GUIDES[currentAct.id];

  const spokenText =
    activeHintIdx !== null
      ? guide.hints[activeHintIdx].tip[locale]
      : guide.greeting[locale];

  const speech = useTomokoSpeech({
    locale,
    text: spokenText,
    enabled: tomokoOpen && voiceEnabled,
    actId: currentAct.id,
    isGreeting: activeHintIdx === null,
  });

  // Trigger organic speech cadence on act/depth change or opening
  useEffect(() => {
    if (!tomokoOpen) return;
    setSpeaking(true);
    const t = window.setTimeout(() => setSpeaking(false), 3800);
    return () => window.clearTimeout(t);
  }, [act, depth, activeHintIdx, tomokoOpen, locale]);

  // Show honest notice ONLY if synthesis / audio playback actually fails after user click
  useEffect(() => {
    if (voiceEnabled && speech.status === "no-voices" && (!speech.bundledAvailable || activeHintIdx !== null)) {
      setVoiceEnabled(false);
      writeStringStorage("ephemeris:tomoko:voice", "0");
      setVoiceNotice(true);
      const t = window.setTimeout(() => setVoiceNotice(false), 4500);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [voiceEnabled, speech.status, speech.bundledAvailable, activeHintIdx]);

  if (!tomokoOpen) return null;

  const isSpeakingNow = speaking || speech.active;
  const toggleVoice = () => {
    const next = !voiceEnabled;
    setVoiceNotice(false);
    setVoiceEnabled(next);
    writeStringStorage("ephemeris:tomoko:voice", next ? "1" : "0");
    if (next) {
      // Synchronous user-gesture invocation works on mobile Safari/Chrome even when getVoices() is initially empty
      const started = speech.speakNow(spokenText);
      if (!started) {
        setVoiceEnabled(false);
        writeStringStorage("ephemeris:tomoko:voice", "0");
        setVoiceNotice(true);
        window.setTimeout(() => setVoiceNotice(false), 4500);
      }
    } else {
      speech.stop();
    }
  };

  return (
    <aside
      id="tomoko-narrator-panel"
      data-hud-role="tomoko"
      data-testid="tomoko-narrator-panel"
      aria-label={tomokoUi.name}
      className="obs-panel pointer-events-auto flex max-h-[50dvh] w-full min-w-0 max-w-full flex-col overflow-hidden rounded-2xl p-3 text-ink-primary md:max-h-full md:w-[286px] md:p-3 lg:w-[308px] xl:w-[324px]"
    >
      {/* Living Portrait + Persona Header */}
      <div className="flex shrink-0 items-center gap-3">
        <div
          className={`relative shrink-0 rounded-2xl p-0.5 ring-2 ${MOOD_RINGS[guide.mood]}`}
        >
          <TomokoLivePortrait
            speaking={isSpeakingNow}
            mood={guide.mood}
            size="lg"
            ariaLabel={`${tomokoUi.name} — ${tomokoUi.subtitle}`}
            className="rounded-[14px]"
          />
          <span
            aria-hidden="true"
            className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-surface ${
              isSpeakingNow ? "animate-pulse bg-amber-bright" : "bg-cyan"
            }`}
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <h2 className="truncate font-editorial text-base font-semibold text-ink-primary">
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
                  className={`obs-touch-target flex shrink-0 items-center justify-center rounded-lg p-1.5 transition ${
                    voiceEnabled
                      ? "bg-amber/18 text-amber-bright"
                      : "text-ink-muted hover:bg-white/10 hover:text-white"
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
                className="obs-touch-target flex shrink-0 items-center justify-center rounded-lg p-1.5 text-ink-muted transition hover:bg-white/10 hover:text-white"
              >
                <X size={15} />
              </button>
            </div>
          </div>
          <p className="truncate text-[11px] text-cyan">{tomokoUi.subtitle}</p>

          {/* Explanation Depth Selector (L1 / L2 / L3) owned by Tomoko */}
          <div
            role="group"
            aria-label={ui.depthGroupLabel}
            className="mt-2 grid grid-cols-3 gap-0.5 rounded-xl border border-white/10 bg-white/5 p-0.5"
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
                  className={`min-h-[30px] rounded-lg px-1.5 py-1 text-center text-[11px] font-medium transition ${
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
      </div>

      {/* Scrollable Narration Body: Tomoko Voice + Hints + L1/L2/L3 Theory */}
      <div
        tabIndex={0}
        className="obs-scroll mt-2.5 min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain pr-1 text-sm leading-relaxed focus-visible:outline-2 focus-visible:outline-amber"
      >
        {/* Tomoko Spoken Line (direct voice, zero redundant role badge) */}
        <blockquote
          data-testid="tomoko-speech"
          aria-live="polite"
          className={`rounded-xl border px-3 py-2 text-xs leading-relaxed text-ink-primary ${MOOD_ACCENTS[guide.mood]}`}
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
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-amber/45 bg-amber/14 px-2.5 py-1 text-[11px] font-medium text-amber-bright transition hover:bg-amber/24"
            >
              <Eye size={12} aria-hidden="true" />
              <span>{tomokoUi.showAction}</span>
            </button>
          )}
          {voiceNotice && (
            <p className="mt-1.5 text-[11px] text-amber-bright/90">
              {tomokoUi.noVoiceHint}
            </p>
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
                className={`inline-flex min-h-[32px] max-w-full items-center gap-1 rounded-lg border px-2.5 py-1 text-left text-[11px] font-medium transition ${
                  selected
                    ? "border-amber/65 bg-amber/18 text-amber-bright"
                    : "border-white/12 bg-white/5 text-ink-secondary hover:border-cyan/45 hover:text-white"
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

        {/* Scientific Theory, Equations & 2026 Citations */}
        <section
          data-hud-section="theory"
          className="space-y-2.5 border-t border-white/10 pt-2.5"
        >
          <p className="rounded-xl border border-white/8 bg-white/4 px-3 py-2 text-xs leading-relaxed text-ink-secondary">
            {currentAct.storyMotif[spoilerTier][locale]}
          </p>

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
              <div className="text-xs leading-relaxed text-ink-primary">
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
              <div className="text-xs leading-relaxed text-ink-primary">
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
                  <ul className="space-y-1 text-xs">
                    {currentAct.l3.citations.map((cit, idx) => (
                      <li key={idx}>
                        <a
                          href={cit.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-baseline gap-1 text-cyan transition hover:text-cyan-bright hover:underline"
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
    </aside>
  );
}
