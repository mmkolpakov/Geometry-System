import type { ActId, SoundtrackTrackId } from "./actTypes";

export interface ActManifestEntry {
  id: ActId;
  index: string;
  code: string;
  book: 1 | 2 | 3 | 4;
  defaultTrack: SoundtrackTrackId;
  medallionSrc: string;
  urlAliases?: readonly string[];
}

export const ACT_MANIFEST = [
  { id: "red-coast", index: "01", code: "S01", book: 1, defaultTrack: "kino-pulse", medallionSrc: "images/chapters/red-coast.webp" },
  { id: "three-suns", index: "02", code: "S02", book: 1, defaultTrack: "glass-minimal", medallionSrc: "images/chapters/three-suns.webp" },
  { id: "surface-sky", index: "03", code: "S03", book: 1, defaultTrack: "red-coast-elegy", medallionSrc: "images/chapters/surface-sky.webp" },
  { id: "droplet-qcd", index: "04", code: "S04", book: 1, defaultTrack: "droplet-menace", medallionSrc: "images/chapters/droplet-qcd.webp" },
  { id: "dark-forest", index: "05", code: "S05", book: 2, defaultTrack: "bunker-requiem", medallionSrc: "images/chapters/dark-forest.webp" },
  { id: "photoid-time", index: "06", code: "S06", book: 3, defaultTrack: "interstellar", medallionSrc: "images/chapters/photoid-time.webp" },
  { id: "geometry-cosmos", index: "07", code: "S07", book: 3, defaultTrack: "vangelis-cosmos", medallionSrc: "images/chapters/geometry-cosmos.webp" },
  { id: "dimensions", index: "08", code: "S08", book: 3, defaultTrack: "glass-minimal", medallionSrc: "images/chapters/dimensions.webp" },
  { id: "pocket-universe", index: "09", code: "S09", book: 3, defaultTrack: "solaris-80s", medallionSrc: "images/chapters/pocket-universe.webp" },
  { id: "redemption-time", index: "10", code: "S10", book: 4, defaultTrack: "arrival-eternity", medallionSrc: "images/chapters/redemption-time.webp" },
] as const satisfies readonly ActManifestEntry[];

export const ACT_IDS = ACT_MANIFEST.map(({ id }) => id) as readonly ActId[];

export const ACT_MANIFEST_BY_ID: Readonly<Record<ActId, ActManifestEntry>> =
  Object.fromEntries(ACT_MANIFEST.map((entry) => [entry.id, entry])) as Record<ActId, ActManifestEntry>;

export function getActManifestEntry(id: ActId): ActManifestEntry {
  return ACT_MANIFEST_BY_ID[id];
}

export const ACT_DEFAULT_TRACK: Readonly<Record<ActId, SoundtrackTrackId>> =
  Object.fromEntries(ACT_MANIFEST.map(({ id, defaultTrack }) => [id, defaultTrack])) as Record<ActId, SoundtrackTrackId>;

export const ACT_MEDALLION_MAP: Readonly<Record<ActId, string>> =
  Object.fromEntries(ACT_MANIFEST.map(({ id, medallionSrc }) => [id, medallionSrc])) as Record<ActId, string>;
