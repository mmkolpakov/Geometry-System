import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { ABSTRACT_CLARITY_ACTS, ABSTRACT_CLARITY_SPECS, resolveClarityPhase } from "../../content/abstractClarity";
import { useObservatoryStore } from "../../state/observatoryStore";

export function SceneClarityPassport() {
  const { act, locale, hudCollapsed, tomokoOpen, presentationMode, activeModal, clarityReplayCounter, replayClarityCycle } = useObservatoryStore(useShallow((s) => ({
    act: s.act,
    locale: s.locale,
    hudCollapsed: s.hudCollapsed,
    tomokoOpen: s.tomokoOpen,
    presentationMode: s.presentationMode,
    activeModal: s.activeModal,
    clarityReplayCounter: s.clarityReplayCounter,
    replayClarityCycle: s.replayClarityCycle,
  })));
  type Phase = "object" | "process" | "scale";
  const actRef = useRef(act);
  const phaseRef = useRef<Phase>("object");
  const [phase, setPhase] = useState<Phase>("object");
  useEffect(() => {
    let raf = 0;
    const actChanged = actRef.current !== act;
    actRef.current = act;
    if (actChanged) {
      phaseRef.current = "object";
      setPhase("object");
    }
    const read = () => {
      const beat = window.__EPHEMERIS_AUDIT__?.clarityBeat;
      if (beat?.act === act) {
        const nextPhase = resolveClarityPhase(beat.elapsedSec);
        if (nextPhase !== phaseRef.current) {
          phaseRef.current = nextPhase;
          setPhase(nextPhase);
        }
        if (nextPhase === "scale") return;
      }
      raf = requestAnimationFrame(read);
    };
    raf = requestAnimationFrame(read);
    return () => cancelAnimationFrame(raf);
  }, [act, clarityReplayCounter]);
  if (!(ABSTRACT_CLARITY_ACTS as readonly string[]).includes(act) || !hudCollapsed || tomokoOpen || presentationMode || activeModal !== "none") return null;
  const spec = ABSTRACT_CLARITY_SPECS[act as keyof typeof ABSTRACT_CLARITY_SPECS];
  const headings = {
    ru: { physical: "масштаб", topological: "топология", replay: "Повторить цикл ясности", passport: "Паспорт ясности сцены" },
    en: { physical: "scale", topological: "topology", replay: "Replay clarity cycle", passport: "Scene clarity passport" },
    "zh-CN": { physical: "尺度", topological: "拓扑", replay: "重播清晰循环", passport: "场景清晰护照" },
  }[locale];
  return (
    <section data-testid="scene-clarity-passport" data-phase={phase} aria-label={headings.passport} className="clarity-passport">
      <div className="clarity-header">
        <div className="clarity-kicker">{spec.scaleKind === "topological" ? headings.topological : headings.physical}</div>
        <button type="button" data-testid="scene-clarity-replay" onClick={replayClarityCycle} className="clarity-replay" aria-label={headings.replay} title={headings.replay}>
          ↺
        </button>
      </div>
      <div className="clarity-scale">
        {(Object.keys(spec.phases) as Array<"object" | "process" | "scale">).map((key, index) => (
          <div key={key} className={`clarity-cell${key === phase ? " clarity-cell-active" : ""}`} aria-current={key === phase ? "step" : undefined}>
            <span className="clarity-index">0{index + 1}</span>
            <span data-testid="scene-clarity-phase-label" className="clarity-label-text"><span className="clarity-label-copy">{spec.phases[key][locale]}</span></span>
          </div>
        ))}
      </div>
    </section>
  );
}
