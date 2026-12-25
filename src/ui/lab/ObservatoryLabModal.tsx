import {
  BookOpen,
  CheckCircle2,
  Circle,
  Compass,
  Download,
  FileCode2,
  FlaskConical,
  Play,
  RotateCcw,
  Scale,
  Upload,
  Video,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { CANON_VERDICT_LABELS, CANON_VS_REALITY } from "../../content/canonVsReality";
import {
  BUILTIN_CLASSROOM_MISSIONS,
  evaluateMissionStep,
  localizeBuiltinMission,
} from "../../content/classroomMissions";
import { exportObservatoryConfigV1 } from "../../domain/importers/parsers";
import {
  computeStarSystemHash,
  DEFAULT_STAR_SYSTEM_ID,
  getStarSystemPreset,
} from "../../data/starSystems";
import type { EphemerisObsSnapshot } from "../../engine/observability";
import { defaultImporterRegistry, IMPORT_TEMPLATES } from "../../domain/importers/registry";
import type { ImportResult } from "../../domain/importers/types";
import {
  useObservatoryStore,
  type LabTabId,
  type Locale,
} from "../../state/observatoryStore";
import { ModalDialog } from "../components/ModalDialog";
import { CinemaRecorderTab } from "./CinemaRecorderTab";
import { StarShareTab } from "./StarShareTab";

/** Localized ON/OFF toggle label for Lab modal switches. */
export function formatLabToggleLabel(active: boolean, locale: Locale): string {
  if (locale === "ru") return active ? "ВКЛ" : "ВЫКЛ";
  if (locale === "zh-CN") return active ? "开启" : "关闭";
  return active ? "ON" : "OFF";
}

const LAB_COPY: Record<
  Locale,
  {
    title: string;
    subtitle: string;
    close: string;
    tabs: Record<LabTabId, string>;
    importIntro: string;
    uploadFile: string;
    pastePlaceholder: string;
    validateBtn: string;
    applyBtn: string;
    exportBtn: string;
    schemaBtn: string;
    resetBtn: string;
    templatesHeading: string;
    appliedMsg: string;
    launchStep: string;
    showIn3d: string;
    canonLabel: string;
    realityLabel: string;
    truthSwitch: string;
    truthDesc: string;
  }
> = {
  ru: {
    title: "Лаборатория и расширения",
    subtitle: "Импорт конфигураций · Миссии 5×15 · Поиск звёзд · Канон vs Наука · Запись",
    close: "Закрыть",
    tabs: {
      import: "Импорт / API",
      missions: "Миссии 5×15",
      stars: "Звезда и открытка",
      compare: "Канон vs Наука",
      record: "Запись",
    },
    importIntro:
      "Точки расширения по стандартам индустрии: загрузите или вставьте CCSDS OMM JSON, NORAD 3LE/TLE, REBOUND N-body JSON/CSV, Gaia/IVOA CSV, FLRW/CPL космологию или EphemerisConfigV1 (JSON Schema 2020-12).",
    uploadFile: "Загрузить файл",
    pastePlaceholder: "Вставьте CCSDS OMM JSON, NORAD TLE, REBOUND N-body JSON/CSV, Gaia CSV или MissionPack JSON...",
    validateBtn: "Проверить",
    applyBtn: "Применить в сцену",
    exportBtn: "Экспорт .ephemeris.json",
    schemaBtn: "JSON Schema v1",
    resetBtn: "Сброс к канону 2026",
    templatesHeading: "Готовые шаблоны (1 клик)",
    appliedMsg: "Конфигурация применена в активную сцену.",
    launchStep: "Открыть шаг",
    showIn3d: "Показать в 3D",
    canonLabel: "Канон трилогии",
    realityLabel: "Астрофизика 2026",
    truthSwitch: "Режим «Наука» (без bloom + телеметрия)",
    truthDesc: "Отключает киношную засветку и выводит живые физические константы поверх 3D-сцены.",
  },
  en: {
    title: "Observatory Lab & Extensions",
    subtitle: "Config Import · 5×15 Missions · Star Finder · Canon vs Reality · Recorder",
    close: "Close",
    tabs: {
      import: "Import / API",
      missions: "5×15 Missions",
      stars: "Stars & Postcard",
      compare: "Canon vs Science",
      record: "Recorder",
    },
    importIntro:
      "Industry-standard extension points: drop or paste CCSDS OMM JSON, NORAD 3LE/TLE, REBOUND N-body JSON/CSV, Gaia/IVOA CSV, FLRW/CPL cosmology, or EphemerisConfigV1 (JSON Schema Draft 2020-12).",
    uploadFile: "Upload file",
    pastePlaceholder: "Paste CCSDS OMM JSON, NORAD TLE, REBOUND N-body JSON/CSV, Gaia CSV, or MissionPack JSON...",
    validateBtn: "Validate",
    applyBtn: "Apply to scene",
    exportBtn: "Export .ephemeris.json",
    schemaBtn: "JSON Schema v1",
    resetBtn: "Reset canonical 2026",
    templatesHeading: "1-click standard templates",
    appliedMsg: "Configuration applied to the live 3D scene.",
    launchStep: "Launch step",
    showIn3d: "Show in 3D",
    canonLabel: "Trilogy Canon",
    realityLabel: "2026 Astrophysics",
    truthSwitch: "Science Truth Overlay (bloom off + live telemetry)",
    truthDesc: "Disables cinematic bloom glare and displays exact live physical invariants.",
  },
  "zh-CN": {
    title: "实验室与扩展接口",
    subtitle: "配置导入 · 5×15实验任务 · 恒星明信片 · 设定与实证对比 · 录屏",
    close: "关闭",
    tabs: {
      import: "导入 / 接口",
      missions: "5×15 任务",
      stars: "恒星与明信片",
      compare: "原著 vs 实证",
      record: "录制视频",
    },
    importIntro:
      "支持行业标准配置扩展：导入或粘贴 CCSDS OMM JSON、NORAD 3LE/TLE、REBOUND 三体 JSON/CSV、Gaia CSV、CPL 宇宙学 JSON 或 EphemerisConfigV1。",
    uploadFile: "选择文件",
    pastePlaceholder: "粘贴 CCSDS OMM JSON、NORAD TLE、REBOUND N-body JSON/CSV、Gaia CSV 或任务包 JSON...",
    validateBtn: "校验格式",
    applyBtn: "应用到 3D 场景",
    exportBtn: "导出 .ephemeris.json",
    schemaBtn: "JSON Schema v1",
    resetBtn: "恢复2026标准数据",
    templatesHeading: "一键标准示例",
    appliedMsg: "配置已成功载入当前 3D 场景。",
    launchStep: "前往步骤",
    showIn3d: "在 3D 中演示",
    canonLabel: "三体原著设定",
    realityLabel: "2026 实证天体物理",
    truthSwitch: "科学模式（关闭辉光 + 实时参数条）",
    truthDesc: "关闭电影辉光并在画面顶部显示精确物理不变量。",
  },
};

export function ObservatoryLabModal({
  onCaptureWallpaper,
}: {
  onCaptureWallpaper?: (() => Promise<Blob | null>) | undefined;
}) {
  const state = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      activeModal: s.activeModal,
      labTab: s.labTab,
      truthOverlay: s.truthOverlay,
      customOrbitals: s.customOrbitals,
      customTripleSystem: s.customTripleSystem,
      customMissions: s.customMissions,
      customSceneProfiles: s.customSceneProfiles,
      activeStarSystemId: s.activeStarSystemId,
      customStarSystem: s.customStarSystem,
      importProvenance: s.importProvenance,
      omegaM: s.omegaM,
      omegaL: s.omegaL,
      w0: s.w0,
      wa: s.wa,
      curvatureK: s.curvatureK,
      openLab: s.openLab,
      patch: s.patch,
      closeModal: s.closeModal,
      toggleTruthOverlay: s.toggleTruthOverlay,
      applyImportedConfig: s.applyImportedConfig,
      resetCanonicalConfig: s.resetCanonicalConfig,
      applyDeepLinkQuery: s.applyDeepLinkQuery,
    })),
  );
  const [rawInput, setRawInput] = useState("");
  const [filename, setFilename] = useState<string | undefined>(undefined);
  const [parseResult, setParseResult] = useState<ImportResult | null>(null);
  const [appliedFlash, setAppliedFlash] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const open = state.activeModal === "lab";
  const copy = LAB_COPY[state.locale];
  const activePresetMeta = useMemo(() => {
    const preset = getStarSystemPreset(state.activeStarSystemId, state.customStarSystem);
    return {
      id: preset.id,
      hash: computeStarSystemHash(preset).slice(0, 8),
    };
  }, [state.activeStarSystemId, state.customStarSystem]);
  const runtimeSnap = useMemo<EphemerisObsSnapshot | null>(() => {
    if (!open || typeof window === "undefined") return null;
    const obsFn = (window as unknown as { __EPHEMERIS_OBS__?: () => EphemerisObsSnapshot })
      .__EPHEMERIS_OBS__;
    if (typeof obsFn !== "function") return null;
    try {
      return obsFn();
    } catch {
      return null;
    }
  }, [open, state.labTab]);

  const allMissions = useMemo(() => {
    const builtins = BUILTIN_CLASSROOM_MISSIONS.map((m) =>
      localizeBuiltinMission(m, state.locale),
    );
    return [...state.customMissions, ...builtins];
  }, [state.customMissions, state.locale]);

  const runValidate = (text = rawInput, fname = filename) => {
    setAppliedFlash(false);
    const res = defaultImporterRegistry.parseAuto(text, { filename: fname });
    setParseResult(res);
    return res;
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setRawInput(text);
    setFilename(file.name);
    runValidate(text, file.name);
  };

  const handleApplyImport = () => {
    const res = parseResult?.ok ? parseResult : runValidate();
    if (!res.ok || !res.data) return;
    state.applyImportedConfig(res.data);
    setAppliedFlash(true);
  };

  const handleExportSnapshot = () => {
    const json = exportObservatoryConfigV1({
      name: "Ephemeris Observatory Config",
      orbitals: state.customOrbitals.length ? state.customOrbitals : undefined,
      tripleSystem: state.customTripleSystem,
      cosmology: {
        name: "Active FLRW/CPL",
        omegaM: state.omegaM,
        omegaL: state.omegaL,
        w0: state.w0,
        wa: state.wa,
        curvatureK: state.curvatureK,
      },
      missions: state.customMissions.length ? state.customMissions : undefined,
      sceneProfiles:
        Object.keys(state.customSceneProfiles).length > 0
          ? state.customSceneProfiles
          : undefined,
      starSystem:
        state.customStarSystem || state.activeStarSystemId !== DEFAULT_STAR_SYSTEM_ID
          ? getStarSystemPreset(state.activeStarSystemId, state.customStarSystem)
          : undefined,
    });
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ephemeris-snapshot.ephemeris.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const tabMeta: Array<{ id: LabTabId; icon: typeof Upload }> = [
    { id: "import", icon: Upload },
    { id: "missions", icon: BookOpen },
    { id: "stars", icon: Compass },
    { id: "compare", icon: Scale },
    { id: "record", icon: Video },
  ];

  return (
    <ModalDialog
      open={open}
      onClose={state.closeModal}
      titleId="observatory-lab-title"
      testId="observatory-lab-modal"
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="observatory-lab-title"
              className="flex items-center gap-2 font-editorial text-lg font-semibold text-amber-bright"
            >
              <FlaskConical size={18} />
              <span>{copy.title}</span>
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">{copy.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={state.closeModal}
            aria-label={copy.close}
            className="rounded-lg p-1.5 text-ink-muted transition hover:bg-white/10 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        {/* Science Truth quick switch */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber/25 bg-amber/8 px-3 py-2">
          <div>
            <div className="text-xs font-medium text-amber-bright">{copy.truthSwitch}</div>
            <div className="text-[11px] text-ink-muted">{copy.truthDesc}</div>
          </div>
          <button
            type="button"
            data-testid="lab-truth-toggle"
            aria-pressed={state.truthOverlay}
            onClick={state.toggleTruthOverlay}
            className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              state.truthOverlay
                ? "border-amber/70 bg-amber/25 text-white"
                : "border-white/15 bg-white/5 text-ink-secondary hover:border-amber/50 hover:text-white"
            }`}
          >
            {formatLabToggleLabel(state.truthOverlay, state.locale)}
          </button>
        </div>

        {/* Tab strip */}
        <div
          role="tablist"
          className="flex flex-wrap gap-1.5 border-b border-white/10 pb-2.5"
        >
          {tabMeta.map(({ id, icon: Icon }) => {
            const active = state.labTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                data-testid={`lab-tab-${id}`}
                aria-selected={active}
                onClick={() => state.patch({ labTab: id })}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium outline-none focus-visible:ring-1 focus-visible:ring-amber ${
                  active
                    ? "border-amber/70 bg-amber/18 text-amber-bright"
                    : "border-white/10 bg-white/4 text-ink-secondary hover:border-white/25 hover:text-white"
                }`}
              >
                <Icon size={13} />
                <span>{copy.tabs[id]}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: Industry-Standard Config Importer & Extension Points */}
        {state.labTab === "import" && (
          <div className="space-y-3.5">
            <p className="text-xs leading-relaxed text-ink-secondary">{copy.importIntro}</p>

            {/* 7 1-click industry templates */}
            <div>
              <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
                {copy.templatesHeading}
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {IMPORT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    data-testid={`import-template-${tpl.id}`}
                    onClick={() => {
                      setRawInput(tpl.content);
                      setFilename(tpl.filename);
                      runValidate(tpl.content, tpl.filename);
                    }}
                    className="flex flex-col items-start rounded-xl border border-white/10 bg-white/4 px-3 py-2 text-left transition hover:border-amber/45 hover:bg-amber/8"
                  >
                    <span className="text-xs font-medium text-ink-primary">
                      {tpl.title[state.locale]}
                    </span>
                    <span className="mt-0.5 font-mono-tabular text-[10px] text-amber-bright">
                      {tpl.badge}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* File upload / paste box */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".json,.csv,.tle,.3le,.txt"
                  className="hidden"
                  onChange={(e) => void handleFileChange(e.target.files?.[0])}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-ink-primary hover:border-amber/50"
                >
                  <Upload size={13} />
                  <span>{copy.uploadFile}</span>
                </button>
                <button
                  type="button"
                  data-testid="export-config-button"
                  onClick={handleExportSnapshot}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-ink-primary hover:border-amber/50"
                >
                  <Download size={13} />
                  <span>{copy.exportBtn}</span>
                </button>
                <a
                  href="./schemas/ephemeris-config-v1.schema.json"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-ink-secondary hover:border-white/30 hover:text-white"
                >
                  <FileCode2 size={13} />
                  <span>{copy.schemaBtn}</span>
                </a>
                {state.importProvenance && (
                  <button
                    type="button"
                    data-testid="reset-canonical-button"
                    onClick={() => {
                      state.resetCanonicalConfig();
                      setAppliedFlash(false);
                    }}
                    className="ml-auto inline-flex items-center gap-1 rounded-xl border border-danger/45 bg-danger/10 px-2.5 py-1.5 text-xs text-danger hover:bg-danger/20"
                  >
                    <RotateCcw size={12} />
                    <span>{copy.resetBtn}</span>
                  </button>
                )}
              </div>

              <textarea
                rows={6}
                value={rawInput}
                onChange={(e) => {
                  setRawInput(e.target.value);
                  setAppliedFlash(false);
                }}
                placeholder={copy.pastePlaceholder}
                data-testid="import-raw-textarea"
                className="w-full rounded-xl border border-white/15 bg-slate-950/80 p-2.5 font-mono text-[11px] leading-relaxed text-ink-primary placeholder:text-ink-muted focus:border-amber/60 focus:outline-none"
              />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="import-validate-button"
                  onClick={() => runValidate()}
                  className="rounded-xl border border-white/20 bg-white/8 px-3 py-1.5 text-xs font-medium text-ink-primary hover:border-amber/60"
                >
                  {copy.validateBtn}
                </button>
                <button
                  type="button"
                  data-testid="import-apply-button"
                  disabled={!rawInput.trim()}
                  onClick={handleApplyImport}
                  className="rounded-xl border border-amber/60 bg-amber/20 px-3.5 py-1.5 text-xs font-semibold text-amber-bright transition hover:bg-amber/30 disabled:opacity-45"
                >
                  {copy.applyBtn}
                </button>
                {appliedFlash && (
                  <span className="text-xs font-medium text-ok">{copy.appliedMsg}</span>
                )}
              </div>

              {parseResult && (
                <div
                  className={`rounded-xl border p-2.5 text-xs ${
                    parseResult.ok
                      ? "border-ok/40 bg-ok/10 text-ok"
                      : "border-danger/40 bg-danger/10 text-danger"
                  }`}
                >
                  {parseResult.ok && parseResult.data ? (
                    <div className="space-y-1">
                      <div className="font-semibold">
                        ✓ {parseResult.data.provenance.sourceFormat} — {parseResult.data.name}
                      </div>
                      <div className="font-mono-tabular text-[11px] text-ink-primary">
                        {[
                          parseResult.data.orbitals?.length
                            ? `orbitals=${parseResult.data.orbitals.length}`
                            : null,
                          parseResult.data.tripleSystem
                            ? `nbody=${parseResult.data.tripleSystem.bodies.length} bodies`
                            : null,
                          parseResult.data.landmarks?.length
                            ? `stars=${parseResult.data.landmarks.length}`
                            : null,
                          parseResult.data.cosmology
                            ? `FLRW Ωm=${parseResult.data.cosmology.omegaM} w0=${parseResult.data.cosmology.w0}`
                            : null,
                          parseResult.data.missions?.length
                            ? `missions=${parseResult.data.missions.length}`
                            : null,
                          parseResult.data.starSystem
                            ? `starSystem=${parseResult.data.starSystem.id} (${parseResult.data.starSystem.planets.length} pl.)`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    </div>
                  ) : (
                    <ul className="list-disc space-y-0.5 pl-4">
                      {parseResult.errors.map((e, i) => (
                        <li key={i}>
                          <span className="font-mono">{e.path}</span>: {e.message}
                        </li>
                      ))}
                    </ul>
                  )}
                  {parseResult.warnings.length > 0 && (
                    <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-amber-bright">
                      {parseResult.warnings.map((w, i) => (
                        <li key={i}>
                          {w.path}: {w.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: Classroom 5x15 Missions (isolated subscriber so non-mission tabs skip 41.7Hz sim ticks) */}
        {state.labTab === "missions" && (
          <LabMissionsTab
            missions={allMissions}
            launchLabel={copy.launchStep}
            onLaunchStep={state.applyDeepLinkQuery}
          />
        )}

        {/* TAB 3: Star Finder & Shareable PNG Postcard */}
        {state.labTab === "stars" && (
          <StarShareTab onCaptureWallpaper={onCaptureWallpaper} />
        )}

        {/* TAB 4: Canon vs 2026 Reality Split-Compare */}
        {state.labTab === "compare" && (
          <div className="space-y-2.5">
            {CANON_VS_REALITY.map((item) => {
              const badgeCls =
                item.verdict === "real"
                  ? "border-ok/45 bg-ok/12 text-ok"
                  : item.verdict === "extrapolated"
                    ? "border-amber/45 bg-amber/12 text-amber-bright"
                    : "border-white/25 bg-white/8 text-ink-primary";
              return (
                <div
                  key={item.act}
                  className="space-y-2 rounded-xl border border-white/10 bg-white/4 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-ink-primary">
                      {item.title[state.locale]}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`rounded-lg border px-2 py-0.5 text-[10px] font-medium ${badgeCls}`}>
                        {CANON_VERDICT_LABELS[state.locale][item.verdict]}
                      </span>
                      <button
                        type="button"
                        onClick={() => state.applyDeepLinkQuery(item.demoQuery)}
                        className="rounded-lg border border-white/15 bg-white/6 px-2 py-0.5 text-[11px] text-amber-bright hover:border-amber/50"
                      >
                        {copy.showIn3d}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="rounded-lg border border-white/8 bg-slate-950/55 p-2 text-[11px] leading-relaxed">
                      <div className="mb-0.5 font-semibold text-amber">
                        {copy.canonLabel}
                      </div>
                      <div className="text-ink-secondary">{item.canon[state.locale]}</div>
                    </div>
                    <div className="rounded-lg border border-amber/20 bg-slate-950/55 p-2 text-[11px] leading-relaxed">
                      <div className="mb-0.5 font-semibold text-amber-bright">
                        {copy.realityLabel}
                      </div>
                      <div className="text-ink-primary">
                        {item.reality2026[state.locale]}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 5: Cinema Recorder (16:9 / 9:16 WebM) */}
        {state.labTab === "record" && <CinemaRecorderTab />}

        <div
          data-testid="lab-runtime-telemetry"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-inset/70 px-3 py-1.5 font-mono-tabular text-[11px] text-ink-secondary"
        >
          <span>
            WebGL2 · AgX ·{" "}
            <span className="text-amber-bright/90">
              WebGPU:{" "}
              {runtimeSnap?.render.webgpuGate?.computeReady
                ? `ready (${runtimeSnap.render.webgpuGate.adapterInfo ?? "hardware"})`
                : `fallback (${runtimeSnap?.render.webgpuGate?.reason ?? "idle"})`}
            </span>
          </span>
          <span className="text-ink-muted">
            {activePresetMeta.id} · #{activePresetMeta.hash}
          </span>
        </div>
      </div>
    </ModalDialog>
  );
}

function LabMissionsTab({
  missions,
  launchLabel,
  onLaunchStep,
}: {
  missions: ReturnType<typeof localizeBuiltinMission>[];
  launchLabel: string;
  onLaunchStep: (query: string) => void;
}) {
  const fullState = useObservatoryStore();
  return (
    <div className="space-y-3">
      {missions.map((mission) => {
        const doneCount = mission.steps.filter((st) =>
          evaluateMissionStep(st, fullState),
        ).length;
        return (
          <div
            key={mission.id}
            className="space-y-2 rounded-xl border border-white/10 bg-white/4 p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-ink-primary">
                  {mission.title}
                </div>
                <div className="text-[11px] text-ink-muted">
                  {mission.audience} · {mission.durationMin}{" "}
                  {fullState.locale === "ru" ? "мин" : fullState.locale === "zh-CN" ? "分钟" : "min"}
                </div>
              </div>
              <span className="rounded-lg border border-amber/35 bg-amber/10 px-2 py-0.5 font-mono-tabular text-[11px] text-amber-bright">
                {doneCount} / {mission.steps.length}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-ink-secondary">
              {mission.summary}
            </p>
            <div className="space-y-1.5 pt-1">
              {mission.steps.map((step) => {
                const done = evaluateMissionStep(step, fullState);
                return (
                  <div
                    key={step.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-white/8 bg-slate-950/55 px-2.5 py-2 text-xs"
                  >
                    <div className="flex items-start gap-2">
                      {done ? (
                        <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-ok" />
                      ) : (
                        <Circle size={14} className="mt-0.5 shrink-0 text-ink-muted" />
                      )}
                      <div>
                        <div className={done ? "text-ok" : "text-ink-primary"}>
                          {step.prompt}
                        </div>
                        {step.hint && (
                          <div className="mt-0.5 text-[11px] text-ink-muted">
                            {step.hint}
                          </div>
                        )}
                      </div>
                    </div>
                    {step.query && (
                      <button
                        type="button"
                        onClick={() => onLaunchStep(step.query!)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber/40 bg-amber/12 px-2 py-1 text-[11px] font-medium text-amber-bright hover:bg-amber/25"
                      >
                        <Play size={11} />
                        <span>{launchLabel}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
