/**
 * Fixed-capacity, zero-allocation-per-frame runtime lifecycle trace ring (<= 64 KB heap).
 * Records ONLY discrete lifecycle & state transition spans — never per-frame rAF ticks.
 * Exposed via `window.__EPHEMERIS_TRACE__(opts?)` for deep automated verification & debugging.
 */

export type TraceSpanKind =
  | "act:enter"
  | "act:load"
  | "act:exit"
  | "asset:glb"
  | "asset:fallback"
  | "config:apply"
  | "audio:switch"
  | "scene:diag"
  | "error";

export interface TraceSpan {
  seq: number;
  tsMs: number;
  kind: TraceSpanKind;
  act: string;
  label: string;
  durationMs: number;
  ok: boolean;
  geometriesDelta: number;
  texturesDelta: number;
  detail: string;
}

export interface DrsSummary {
  steps: number;
  minScale: number;
  maxScale: number;
  lastScale: number;
  lastP90Ms: number;
}

export interface TraceCounters {
  totalEmitted: number;
  capacity: number;
  buffered: number;
  dropped: number;
  errorCount: number;
  fallbackCount: number;
  byKind: Record<TraceSpanKind, number>;
}

export interface TraceSnapshot {
  version: "ephemeris.trace.v1";
  counters: TraceCounters;
  drs: DrsSummary;
  spans: TraceSpan[];
}

export interface TraceQueryOptions {
  sinceSeq?: number | undefined;
  kind?: TraceSpanKind | undefined;
  act?: string | undefined;
  limit?: number | undefined;
}

const DEFAULT_CAPACITY = 512;

function createEmptyKindCounts(): Record<TraceSpanKind, number> {
  return {
    "act:enter": 0,
    "act:load": 0,
    "act:exit": 0,
    "asset:glb": 0,
    "asset:fallback": 0,
    "config:apply": 0,
    "audio:switch": 0,
    "scene:diag": 0,
    error: 0,
  };
}

export class RuntimeTraceRing {
  readonly capacity: number;
  private readonly slots: TraceSpan[];
  private writeCursor = 0;
  private buffered = 0;
  private totalEmitted = 0;
  private dropped = 0;
  private errorCount = 0;
  private fallbackCount = 0;
  private readonly byKind: Record<TraceSpanKind, number> = createEmptyKindCounts();
  private drs: DrsSummary = {
    steps: 0,
    minScale: 1.0,
    maxScale: 1.0,
    lastScale: 1.0,
    lastP90Ms: 0,
  };

  constructor(capacity = DEFAULT_CAPACITY) {
    this.capacity = Math.max(16, Math.min(2048, Math.trunc(capacity)));
    this.slots = new Array<TraceSpan>(this.capacity);
    for (let i = 0; i < this.capacity; i++) {
      this.slots[i] = {
        seq: 0,
        tsMs: 0,
        kind: "act:enter",
        act: "",
        label: "",
        durationMs: 0,
        ok: true,
        geometriesDelta: 0,
        texturesDelta: 0,
        detail: "",
      };
    }
  }

  emit(span: {
    kind: TraceSpanKind;
    act: string;
    label: string;
    durationMs?: number | undefined;
    ok?: boolean | undefined;
    geometriesDelta?: number | undefined;
    texturesDelta?: number | undefined;
    detail?: string | undefined;
    tsMs?: number | undefined;
  }): number {
    this.totalEmitted++;
    if (this.buffered === this.capacity) {
      this.dropped++;
    } else {
      this.buffered++;
    }
    const slot = this.slots[this.writeCursor];
    this.writeCursor = (this.writeCursor + 1) % this.capacity;

    const ok = span.ok ?? true;
    slot.seq = this.totalEmitted;
    slot.tsMs = Number((span.tsMs ?? performance.now()).toFixed(2));
    slot.kind = span.kind;
    slot.act = span.act;
    slot.label = span.label;
    slot.durationMs = Number((span.durationMs ?? 0).toFixed(2));
    slot.ok = ok;
    slot.geometriesDelta = span.geometriesDelta ?? 0;
    slot.texturesDelta = span.texturesDelta ?? 0;
    slot.detail = span.detail ? span.detail.slice(0, 160) : "";

    this.byKind[span.kind]++;
    if (span.kind === "error" || !ok) this.errorCount++;
    if (span.kind === "asset:fallback") this.fallbackCount++;
    return slot.seq;
  }

  recordDrsStep(scale: number, p90Ms: number): void {
    this.drs.steps++;
    if (scale < this.drs.minScale) this.drs.minScale = scale;
    if (scale > this.drs.maxScale) this.drs.maxScale = scale;
    this.drs.lastScale = scale;
    this.drs.lastP90Ms = Number(p90Ms.toFixed(2));
  }

  getCounters(): TraceCounters {
    return {
      totalEmitted: this.totalEmitted,
      capacity: this.capacity,
      buffered: this.buffered,
      dropped: this.dropped,
      errorCount: this.errorCount,
      fallbackCount: this.fallbackCount,
      byKind: { ...this.byKind },
    };
  }

  snapshot(opts?: TraceQueryOptions): TraceSnapshot {
    const out: TraceSpan[] = [];
    const startIdx =
      this.buffered < this.capacity ? 0 : this.writeCursor;
    for (let i = 0; i < this.buffered; i++) {
      const slot = this.slots[(startIdx + i) % this.capacity];
      if (opts?.sinceSeq !== undefined && slot.seq <= opts.sinceSeq) continue;
      if (opts?.kind !== undefined && slot.kind !== opts.kind) continue;
      if (opts?.act !== undefined && slot.act !== opts.act) continue;
      out.push({ ...slot });
    }
    const limit = opts?.limit;
    const spans =
      limit !== undefined && limit >= 0 && out.length > limit
        ? out.slice(out.length - limit)
        : out;
    return {
      version: "ephemeris.trace.v1",
      counters: this.getCounters(),
      drs: { ...this.drs },
      spans,
    };
  }

  reset(): void {
    this.writeCursor = 0;
    this.buffered = 0;
    this.totalEmitted = 0;
    this.dropped = 0;
    this.errorCount = 0;
    this.fallbackCount = 0;
    for (const k of Object.keys(this.byKind) as TraceSpanKind[]) {
      this.byKind[k] = 0;
    }
    this.drs = {
      steps: 0,
      minScale: 1.0,
      maxScale: 1.0,
      lastScale: 1.0,
      lastP90Ms: 0,
    };
  }
}

export const runtimeTrace = new RuntimeTraceRing(DEFAULT_CAPACITY);
