import atlas from "../data/saga-atlas.v1.json" with { type: "json" };
import type { Locale } from "../state/observatoryStore";
export const TOMOKO_UI = atlas.tomokoUi as unknown as Record<Locale, {
  name: string;
  subtitle: string;
  openButton: string;
  closeButton: string;
  controlsHeading: string;
  hintsHeading: string;
  voiceOn: string;
  voiceOff: string;
  audioGuideLabel: string;
  silentNoteLabel: string;
  showAction: string;
}>;
