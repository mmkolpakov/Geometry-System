/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "Zero circular runtime dependencies in src/ (import type is erased and allowed via tsPreCompilationDeps: false).",
      from: { path: "^src/" },
      to: { circular: true },
    },
    {
      name: "domain-is-pure-physics",
      severity: "error",
      comment: "Pure physics/ephemeris kernels in src/domain/ must never depend on Three.js, React, DOM UI, or engine internals.",
      from: { path: "^src/domain/", pathNot: "\\.test\\.ts$" },
      to: { path: "^(node_modules/(three|react|react-dom)/|src/engine/|src/ui/)" },
    },
    {
      name: "content-is-framework-free",
      severity: "error",
      comment: "Narrative & canon data in src/content/ and src/data/ must stay decoupled from React UI and Three.js scenes.",
      from: { path: "^src/(content|data)/", pathNot: "\\.test\\.ts$" },
      to: { path: "^(node_modules/(three|react|react-dom)/|src/engine/scenes/|src/ui/)" },
    },
    {
      name: "ui-must-not-reach-into-scenes",
      severity: "error",
      comment: "React UI communicates through store/engine contracts, never directly importing internal 3D scene modules.",
      from: { path: "^src/ui/", pathNot: "\\.test\\.tsx?$" },
      to: { path: "^src/engine/scenes/" },
    },
    {
      name: "no-prod-importing-tests-or-scripts",
      severity: "error",
      comment: "Production code in src/ must never import test files or scripts/ (closes anti-shell-game test-suffix loophole).",
      from: { path: "^src/", pathNot: "\\.(?:test|spec)\\.[cm]?[jt]sx?$" },
      to: { path: "(?:\\.(?:test|spec)\\.[cm]?[jt]sx?$|^scripts/)" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: false,
    tsConfig: { fileName: "tsconfig.app.json" },
    exclude: { path: "\\.d\\.ts$" },
  },
};
