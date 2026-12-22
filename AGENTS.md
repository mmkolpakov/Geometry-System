# Ephemeris Observatory engineering rules

This file is the repository source of truth for implementation and verification.

- Keep `dist/` at or below 22.00 MB and each shipped GLB at or below 420 KB.
- Preserve the 20/20 visual and 100/100 quality gates.
- Visual invariants include neutral deep space, photographic Act 09, Jupiter's GRS, Planet Blue distinct from Earth, and zero Blender overlaps.
- Audio invariants are -14 LUFS for tracks and -16 LUFS for each of the 30 voices. True peak must stay at or below -1 dBTP.
- Credit co-authors `Колпаков М.М.` and `Колпаков Ф.М.`.
- UI, README, and release text contain no AI markers.
- Required checks are `npm run typecheck`, `npx vitest run`, `npm run audit:matrix`, `npm run build`, `npm run validate:assets`, `npm run audit:audio`, and `npm run audit:render`.
- Public static-build observability: read-only `?testMode=1` URL params and `window.__EPHEMERIS_AUDIT__` telemetry (non-sensitive render counters and camera/act metadata only; zero secrets/eval) are intentionally enabled in `dist/` for reproducible auditing.
