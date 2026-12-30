import { ACTS, validateVisualMatrix } from "./visual-matrix.manifest.mjs";

/** Act 09 is valid only when the real GLB is ready and all scene invariants pass. */
export function act09AuditPasses(audit) {
  return Boolean(
    audit &&
      audit.act === "pocket-universe" &&
      audit.ready === true &&
      audit.glbLoaded === true &&
      audit.fallback !== true &&
      audit.invariantsFailed === 0,
  );
}

export function validateCoverageManifest(matrix) {
  const errors = validateVisualMatrix(matrix);
  const release = Array.isArray(matrix?.release) ? matrix.release : [];
  const seen = new Set(release.map((frame) => frame.act));
  for (const act of ACTS) {
    if (!seen.has(act)) errors.push(`coverage manifest missing act ${act}`);
  }
  return [...new Set(errors)];
}
