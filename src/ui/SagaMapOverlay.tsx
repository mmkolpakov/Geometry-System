import { OBSERVATORY_ACTS } from "../content/acts";
import { SCENE_CONTRACTS } from "../content/sceneContracts";
import { UI_STRINGS } from "../content/uiStrings";
import {
  parseObservatoryQuery,
  useObservatoryStore,
} from "../state/observatoryStore";
import { CloseButton } from "./components/CloseButton";
import { ModalDialog } from "./components/ModalDialog";

export function SagaMapOverlay() {
  const activeModal = useObservatoryStore((s) => s.activeModal);
  const locale = useObservatoryStore((s) => s.locale);
  const currentAct = useObservatoryStore((s) => s.act);
  const closeModal = useObservatoryStore((s) => s.closeModal);
  const setAct = useObservatoryStore((s) => s.setAct);

  const ui = UI_STRINGS[locale];

  return (
    <ModalDialog
      open={activeModal === "saga-map"}
      onClose={closeModal}
      titleId="saga-map-title"
      testId="saga-map-overlay"
      maxWidthClass="max-w-4xl"
    >
      <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
        <div>
          <h2
            id="saga-map-title"
            className="font-editorial text-xl font-medium text-ink-primary"
          >
            {ui.sagaMapTitle}
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">{ui.click3dHint}</p>
        </div>
        <CloseButton onClick={closeModal} label={ui.close} />
      </div>

      <div className="space-y-4">
        {([1, 2, 3, 4] as const).map((bookNum) => {
          const items = OBSERVATORY_ACTS.filter((a) => a.book === bookNum);
          return (
            <section key={bookNum}>
              <h3 className="mb-2 text-xs font-semibold tracking-wider uppercase text-amber">
                {ui.bookNames[bookNum]}
              </h3>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((item) => {
                  const active = item.id === currentAct;
                  return (
                    <div
                      key={item.id}
                      className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                        active
                          ? "border-amber/60 bg-amber/12"
                          : "border-white/10 bg-white/4 hover:border-white/25 hover:bg-white/8"
                      }`}
                    >
                      <button
                        type="button"
                        aria-current={active ? "page" : undefined}
                        onClick={() => setAct(item.id)}
                        className="flex w-full flex-col items-start text-left"
                      >
                        <div className="flex w-full items-center justify-between text-xs">
                          <span className="font-mono-tabular text-amber">
                            {item.index}
                          </span>
                          <span className="text-ink-muted">
                            {ui.epistemic[item.epistemic]}
                          </span>
                        </div>
                        <div className="mt-1.5 text-sm font-medium text-ink-primary">
                          {item.title[locale]}
                        </div>
                        <div className="mt-1 line-clamp-2 text-xs text-ink-secondary">
                          {item.l1.hook[locale]}
                        </div>
                      </button>
                      {SCENE_CONTRACTS[item.id]?.storyBeats.length ? (
                        <div className="mt-2 flex w-full flex-wrap gap-1 border-t border-white/8 pt-1.5">
                          <span className="sr-only">{ui.storyBeatsLabel}</span>
                          {SCENE_CONTRACTS[item.id].storyBeats.map((beat) => (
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
                                setAct(item.id);
                                useObservatoryStore.getState().patch(parsed);
                                if (targetEra) {
                                  const st = useObservatoryStore.getState();
                                  st.patch({ solarYearsRev: st.solarYearsRev + 1 });
                                }
                                if (aimTarget) useObservatoryStore.getState().requestSurfaceAim(aimTarget);
                                closeModal();
                              }}
                              className="rounded-md border border-cyan/25 bg-cyan/8 px-2 py-0.5 text-[10px] font-medium text-cyan-bright transition hover:border-amber/55 hover:bg-amber/15 hover:text-amber-bright"
                            >
                              {beat.label[locale]}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </ModalDialog>
  );
}
