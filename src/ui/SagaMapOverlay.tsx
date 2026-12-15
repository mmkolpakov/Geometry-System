import { X } from "lucide-react";
import { OBSERVATORY_ACTS } from "../content/acts";
import { UI_STRINGS } from "../content/uiStrings";
import { useObservatoryStore } from "../state/observatoryStore";

export function SagaMapOverlay() {
  const sagaMapOpen = useObservatoryStore((s) => s.sagaMapOpen);
  const locale = useObservatoryStore((s) => s.locale);
  const currentAct = useObservatoryStore((s) => s.act);
  const toggleSagaMap = useObservatoryStore((s) => s.toggleSagaMap);
  const setAct = useObservatoryStore((s) => s.setAct);

  if (!sagaMapOpen) return null;
  const ui = UI_STRINGS[locale];

  return (
    <div
      data-testid="saga-map-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="saga-map-title"
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#05070c]/75 p-4 backdrop-blur-md"
      onClick={toggleSagaMap}
    >
      <div
        className="obs-glass obs-scroll max-h-[86vh] w-full max-w-4xl overflow-y-auto rounded-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h2
              id="saga-map-title"
              className="font-editorial text-xl font-medium text-[#f5f8fd]"
            >
              {ui.sagaMapTitle}
            </h2>
            <p className="mt-0.5 text-xs text-[#9fb1c9]">{ui.click3dHint}</p>
          </div>
          <button
            type="button"
            onClick={toggleSagaMap}
            aria-label={ui.close}
            className="rounded-full bg-white/10 p-1.5 text-[#cdd9ea] hover:bg-white/20 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-4">
          {([1, 2, 3, 4] as const).map((bookNum) => {
            const items = OBSERVATORY_ACTS.filter((a) => a.book === bookNum);
            return (
              <section key={bookNum}>
                <h3 className="mb-2 text-[11px] font-semibold tracking-wider uppercase text-[#e3b469]">
                  {ui.bookNames[bookNum]}
                </h3>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((item) => {
                    const active = item.id === currentAct;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setAct(item.id)}
                        className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                          active
                            ? "border-[#e3b469]/60 bg-[#e3b469]/12"
                            : "border-white/10 bg-white/4 hover:border-white/25 hover:bg-white/8"
                        }`}
                      >
                        <div className="flex w-full items-center justify-between text-[10px]">
                          <span className="font-mono-tabular text-[#e3b469]">
                            {item.index}
                          </span>
                          <span className="text-[#9fb1c9]">
                            {ui.epistemic[item.epistemic]}
                          </span>
                        </div>
                        <div className="mt-1 text-xs font-medium text-[#f2f6fc]">
                          {item.title[locale]}
                        </div>
                        <div className="mt-1 line-clamp-2 text-[11px] text-[#aebdd2]">
                          {item.l1.hook[locale]}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
