export type VisualFrame = {
  id: string;
  act: string;
  mode: string;
  viewport: string;
  width: number;
  height: number;
  t: number;
  overlay: string;
  labels: boolean;
  tier: string;
  extraQuery: string;
  fileBase: string;
};

export const ACTS: readonly string[];
export const VIEWPORTS: Record<string, { width: number; height: number }>;
export const REQUIRED_MODES: Record<string, readonly string[]>;
export const REQUIRED_VARIANTS: readonly Record<string, unknown>[];
export const VISUAL_MATRIX: { readonly pr: readonly VisualFrame[]; readonly release: readonly VisualFrame[] };
export function framesForTier(tier?: string): VisualFrame[];
export function validateVisualMatrix(matrix?: unknown): string[];
