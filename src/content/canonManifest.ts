import rawManifest from "../data/canon-manifest.v1.json" with { type: "json" };
import type { ActId, Locale } from "../state/observatoryStore";

export interface DirectorCameraPreset {
  id: string;
  label: Record<Locale, string>;
  position: readonly [number, number, number];
  target: readonly [number, number, number];
  fov?: number;
  trackSubject?: string;
  trackOffset?: readonly [number, number, number];
}

export interface ActCanonEntry {
  actId: ActId;
  book: 1 | 2 | 3 | 4;
  eraLabel: Record<Locale, string>;
  titleCardSub: Record<Locale, string>;
  chronometer: Record<Locale, string>;
  kicker: Record<Locale, string>;
  heroPrefix: Record<Locale, string>;
  heroHighlight: Record<Locale, string>;
  heroSuffix: Record<Locale, string>;
  ctaLabel: Record<Locale, string>;
  postFormula: Record<Locale, string>;
  postSub: Record<Locale, string>;
  entryMetaTop: Record<Locale, string>;
  entryMetaBottom: Record<Locale, string>;
  auRodLabel?: Record<Locale, string>;
  silenceLeadIn?: boolean;
  animationCanonNote: string;
  cameraPresets: readonly DirectorCameraPreset[];
}

export const CANON_MANIFEST = rawManifest as unknown as Record<ActId, ActCanonEntry>;
