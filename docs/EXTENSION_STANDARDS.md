# Ephemeris Observatory — Industry-Standard Extension & Import Points (`v33.13.0`)

Ephemeris Observatory provides a browser-native, zero-backend, declarative configuration import/export architecture (`src/domain/importers/`) backed by **JSON Schema Draft 2020-12** (`public/schemas/ephemeris-config-v1.schema.json`).

## 1. Supported Standards & Target Acts

| Extension Adapter (`id`) | Industry Standard | Target Acts | Validated Physics / Schema Invariants |
|---|---|---|---|
| `ccsds-omm-json` | **CCSDS 502.0-B-3** Orbit Mean-Elements Message JSON (CelesTrak / Space-Track) | Act 01 (`red-coast`) | `MEAN_MOTION ∈ (0.05, 17.5] rev/day`, `a = (μ/n²)^(1/3) >= R_E + 80 km`, `e ∈ [0, 0.98]`, TEME→J2000 obliquity transform |
| `norad-tle` | **NORAD 2LE / 3LE** Two-Line Elements | Act 01 (`red-coast`) | 69-char lines, matching catalog IDs, strict modulo-10 checksum (`digits + '-'`), 1957–2056 epoch pivot, decayed-orbit rejection |
| `rebound-nbody` | **REBOUND / AMUSE** N-Body State Vectors (JSON / CSV) | Acts 02–03 (`three-suns`, `surface-sky`) | 3–6 bodies (`G = M_☉ = 1`), automatic mass-weighted barycenter recentering (`Σ m r = 0`, `Σ m v = 0`), overlap & finite-bound guards, passive planet synthesis |
| `gaia-ivoa` | **IVOA / ESA Gaia DR3** Star Catalog (CSV / JSON) | Act 05 (`dark-forest`) | Parallax `mas → distLy = (1000/p)·3.26156`, rejects `p <= 0` unless valid explicit `distLy` is supplied, ICRS 3D projection |
| `cosmology-cpl` | **Cobaya / DESI / Planck** FLRW + CPL Parameter JSON | Act 07 (`geometry-cosmos`) | `H₀ > 0`, `Ω_m ≥ 0`, finite `w₀, w_a`, derived `Ω_k = 1 − Ω_m − Ω_Λ` |
| `ephemeris-config-v1` | **JSON Schema Draft 2020-12** (`ephemeris.config.v1`) + **Classroom `MissionPackV1`** | All 10 Acts + Lab | Multi-domain bundle import & 1-click snapshot export, allowlisted acts, safe relative deep-link queries |

## 2. Security & Architectural Guarantees
- **Zero Code Execution:** No `eval`, `new Function`, dynamic `<script>` injection, or remote URL fetching during import.
- **Prototype-Pollution & Size Caps:** `safeParseJson` strips `__proto__`, `constructor`, and `prototype` keys and enforces a hard `512 KB` ceiling (`DEFAULT_MAX_IMPORT_BYTES`).
- **Transactional Apply & 1-Click Canonical Reset:** Every import records `ImportProvenance` (`importerId`, `sourceFormat`, `epoch`, `frame`, `units`) and can be rolled back to canonical 2026 datasets with one click (`resetCanonicalConfig()`).
- **Adding a Custom Adapter:** Implement `ConfigImporter<NormalizedObservatoryImport>` in `src/domain/importers/` and register it on `defaultImporterRegistry.register(myAdapter)`.
