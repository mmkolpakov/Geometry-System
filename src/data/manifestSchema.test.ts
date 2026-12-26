// @ts-expect-error Vitest's Node runtime provides these modules while the app tsconfig omits Node types.
import { existsSync } from "node:fs";
// @ts-expect-error Vitest's Node runtime provides these modules while the app tsconfig omits Node types.
import { resolve } from "node:path";
import * as v from "valibot";
import { describe, expect, it } from "vitest";
import epochLifecycleRaw from "./epoch-lifecycle.v1.json" with { type: "json" };
import {
  BUILTIN_STAR_SYSTEM_PRESETS,
  listStarSystemPresets,
} from "./starSystems";
import { ACT_MANIFEST } from "../content/acts.manifest";
import { SOLAR_ERA_RANGES } from "../domain/constants";
import { AUDIO_THEME_IDS, SOLAR_ERA_IDS } from "../state/observatoryTypes";

const SAFE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/i;
const SAFE_TEX_RE = /^[a-z0-9][a-z0-9_.-]{0,63}\.(?:webp|jpg|jpeg|png)$/i;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MEDALLION_PATH_RE = /^images\/chapters\/[a-z0-9-]+\.webp$/;

const FiniteNumber = v.pipe(v.number(), v.finite());
const PositiveFiniteNumber = v.pipe(v.number(), v.finite(), v.gtValue(0));
const NonNegativeFiniteNumber = v.pipe(v.number(), v.finite(), v.minValue(0));
const EccentricitySchema = v.pipe(
  v.number(),
  v.finite(),
  v.minValue(0),
  v.ltValue(1),
);
const NonEmptyText = v.pipe(v.string(), v.trim(), v.nonEmpty());
const SafeIdSchema = v.pipe(v.string(), v.regex(SAFE_ID_RE));
const LocalizedTextSchema = v.object({
  ru: NonEmptyText,
  en: NonEmptyText,
  "zh-CN": NonEmptyText,
});
const Vec3Schema = v.strictTuple([FiniteNumber, FiniteNumber, FiniteNumber]);

// ── 1. Epoch Lifecycle Manifest Schema (`src/data/epoch-lifecycle.v1.json`) ──

const EPOCH_KINDS = [
  "station",
  "shuttle",
  "satellite",
  "constellation",
  "probe",
  "megastructure",
  "fleet",
] as const;

const EPOCH_ACCURACIES = ["real", "projected", "novel-canon"] as const;

const HISTORICAL_MODEL_KINDS = [
  "sputnik",
  "sputnik-2",
  "explorer",
  "vanguard",
  "vostok",
  "mercury",
  "salyut",
  "skylab",
  "mir",
  "buran",
  "shuttle",
  "hubble",
  "molniya",
  "apollo",
  "gateway",
  "lunar-city",
  "space-city",
] as const;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?Z)?$/;

const EpochSiteSchema = v.object({
  name: LocalizedTextSchema,
  latDeg: v.pipe(FiniteNumber, v.minValue(-90), v.maxValue(90)),
  lonDeg: v.pipe(FiniteNumber, v.minValue(-180), v.maxValue(180)),
});

const EpochProvenanceSchema = v.object({
  catalog: NonEmptyText,
  cosparId: NonEmptyText,
  noradId: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
  launchIso: v.pipe(v.string(), v.regex(ISO_DATE_RE)),
  endIso: v.optional(v.nullable(v.pipe(v.string(), v.regex(ISO_DATE_RE)))),
  durationLabel: LocalizedTextSchema,
  launchSite: EpochSiteSchema,
  endSite: v.optional(EpochSiteSchema),
});

const ORBITAL_PARENT_BODIES = ["moon", "earth-moon"] as const;

const HistoricalOrbitalSchema = v.pipe(
  v.object({
    center: v.optional(v.picklist(ORBITAL_PARENT_BODIES)),
    modelKind: v.picklist(HISTORICAL_MODEL_KINDS),
    perigeeKm: NonNegativeFiniteNumber,
    apogeeKm: NonNegativeFiniteNumber,
    inclinationDeg: v.pipe(FiniteNumber, v.minValue(0), v.maxValue(180)),
    raanDeg: v.pipe(FiniteNumber, v.minValue(0), v.maxValue(360)),
    meanMotionRevPerDay: PositiveFiniteNumber,
    eccentricity: EccentricitySchema,
    argPericenterDeg: v.pipe(FiniteNumber, v.minValue(0), v.maxValue(360)),
  }),
  v.forward(
    v.check(
      (orb) => orb.apogeeKm >= orb.perigeeKm,
      "apogeeKm must be >= perigeeKm",
    ),
    ["apogeeKm"],
  ),
);

const EpochLifecycleEntrySchema = v.pipe(
  v.object({
    id: SafeIdSchema,
    kind: v.picklist(EPOCH_KINDS),
    accuracy: v.picklist(EPOCH_ACCURACIES),
    startYear: v.pipe(FiniteNumber, v.minValue(1950), v.maxValue(3000)),
    endYear: v.nullable(v.pipe(FiniteNumber, v.minValue(1950), v.maxValue(3000))),
    displayWindowYears: v.optional(
      v.pipe(
        v.strictTuple([FiniteNumber, FiniteNumber]),
        v.check(
          ([start, end]) => end >= start,
          "displayWindowYears[1] must be >= displayWindowYears[0]",
        ),
      ),
    ),
    eras: v.pipe(v.array(v.picklist(SOLAR_ERA_IDS)), v.minLength(1)),
    name: LocalizedTextSchema,
    lifecycleNote: LocalizedTextSchema,
    provenance: v.optional(EpochProvenanceSchema),
    historicalOrbital: v.optional(HistoricalOrbitalSchema),
  }),
  v.forward(
    v.check(
      (entry) => entry.endYear === null || entry.endYear >= entry.startYear,
      "endYear must be >= startYear",
    ),
    ["endYear"],
  ),
);

const EpochLifecycleManifestSchema = v.pipe(
  v.object({
    schemaVersion: v.literal("epoch-lifecycle.v1"),
    entries: v.pipe(v.array(EpochLifecycleEntrySchema), v.minLength(1)),
  }),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return;
    const seen = new Set<string>();
    dataset.value.entries.forEach((entry, index) => {
      if (seen.has(entry.id)) {
        addIssue({
          message: `Duplicate epoch entry id "${entry.id}"`,
          path: [
            {
              type: "object",
              origin: "value",
              input: dataset.value,
              key: "entries",
              value: dataset.value.entries,
            },
            {
              type: "array",
              origin: "value",
              input: dataset.value.entries,
              key: index,
              value: entry,
            },
            {
              type: "object",
              origin: "value",
              input: entry,
              key: "id",
              value: entry.id,
            },
          ],
        });
      }
      seen.add(entry.id);
    });
  }),
);

// ── 2. Star System Preset Schema (`src/data/starSystems.ts`) ──

const SafeTexSchema = v.pipe(
  v.string(),
  v.regex(SAFE_TEX_RE),
  v.check((s) => !s.includes(".."), "Texture filename must not traverse paths"),
);

const BodyVisualSchema = v.object({
  overviewRadius: PositiveFiniteNumber,
  physicalRadius: PositiveFiniteNumber,
  obliquityDeg: v.pipe(FiniteNumber, v.minValue(0), v.maxValue(180)),
  poleInclinationDeg: v.optional(
    v.pipe(FiniteNumber, v.minValue(0), v.maxValue(180)),
  ),
  poleRaanDeg: v.pipe(FiniteNumber, v.minValue(0), v.maxValue(360)),
  poleDirectionOverride: v.optional(Vec3Schema),
  texFile: v.optional(SafeTexSchema),
  normalFile: v.optional(SafeTexSchema),
  isGas: v.optional(v.boolean()),
  roughness: v.pipe(FiniteNumber, v.minValue(0), v.maxValue(1)),
  atmo: v.optional(
    v.object({
      radiusMult: v.pipe(FiniteNumber, v.gtValue(1), v.maxValue(1.5)),
      rgb: Vec3Schema,
      intensity: NonNegativeFiniteNumber,
    }),
  ),
});

const StarBodySchema = v.object({
  id: SafeIdSchema,
  name: NonEmptyText,
  color: v.pipe(v.string(), v.regex(HEX_COLOR_RE)),
  tempK: v.pipe(FiniteNumber, v.minValue(1200), v.maxValue(60000)),
  massSolar: PositiveFiniteNumber,
  luminositySolar: PositiveFiniteNumber,
  radiusKm: PositiveFiniteNumber,
  visual: BodyVisualSchema,
});

const PlanetBodySchema = v.object({
  id: SafeIdSchema,
  name: NonEmptyText,
  category: v.picklist(["major", "dwarf"]),
  ephemerisSource: v.picklist(["vsop87", "kepler"]),
  color: v.pipe(v.string(), v.regex(HEX_COLOR_RE)),
  semimajorAu: PositiveFiniteNumber,
  eccentricity: EccentricitySchema,
  inclinationDeg: v.pipe(FiniteNumber, v.minValue(0), v.maxValue(180)),
  periodYears: PositiveFiniteNumber,
  radiusKm: PositiveFiniteNumber,
  spinRateEarth: FiniteNumber,
  confirmedMoonCount: v.pipe(v.number(), v.integer(), v.minValue(0)),
  canonicalPhaseRad: FiniteNumber,
  kepler: v.optional(
    v.object({
      omDeg: v.pipe(FiniteNumber, v.minValue(0), v.maxValue(360)),
      wDeg: v.pipe(FiniteNumber, v.minValue(0), v.maxValue(360)),
      m0Deg: v.pipe(FiniteNumber, v.minValue(0), v.maxValue(360)),
    }),
  ),
  visual: BodyVisualSchema,
});

const MoonBodySchema = v.object({
  id: SafeIdSchema,
  parentId: SafeIdSchema,
  ephemerisSource: v.picklist(["elp2000", "galilean", "kepler"]),
  kepler: v.optional(
    v.object({
      periodDays: v.pipe(
        FiniteNumber,
        v.check((p) => p !== 0, "Moon periodDays must be non-zero"),
      ),
      inclinationDeg: v.pipe(FiniteNumber, v.minValue(0), v.maxValue(180)),
      raanDeg: v.pipe(FiniteNumber, v.minValue(0), v.maxValue(360)),
      raanRateDegPerYr: v.optional(FiniteNumber),
      meanAnomalyJ2000Deg: v.pipe(FiniteNumber, v.minValue(0), v.maxValue(360)),
    }),
  ),
  visual: v.object({
    texFile: SafeTexSchema,
    normalFile: v.optional(SafeTexSchema),
    radius: PositiveFiniteNumber,
    physicalRadius: PositiveFiniteNumber,
    orbitRadius: PositiveFiniteNumber,
    physicalOrbitRadius: PositiveFiniteNumber,
    physicalAu: PositiveFiniteNumber,
    hazeColor: v.optional(Vec3Schema),
  }),
});

const MinorBodySchema = v.object({
  id: SafeIdSchema,
  role: v.optional(v.picklist(["dwarf", "asteroid"])),
  aAu: PositiveFiniteNumber,
  e: EccentricitySchema,
  iDeg: v.pipe(FiniteNumber, v.minValue(0), v.maxValue(180)),
  omDeg: v.pipe(FiniteNumber, v.minValue(0), v.maxValue(360)),
  wDeg: v.pipe(FiniteNumber, v.minValue(0), v.maxValue(360)),
  m0Deg: v.pipe(FiniteNumber, v.minValue(0), v.maxValue(360)),
  periodDays: PositiveFiniteNumber,
});

const FramePresetEntrySchema = v.object({
  bodyId: v.optional(SafeIdSchema),
  pos: Vec3Schema,
  target: Vec3Schema,
  physicalOffset: PositiveFiniteNumber,
  overviewOffset: PositiveFiniteNumber,
});

const StarSystemPresetSchema = v.pipe(
  v.object({
    schemaVersion: v.literal("ephemeris.star-system.v1"),
    id: SafeIdSchema,
    name: LocalizedTextSchema,
    epoch: NonEmptyText,
    frame: v.picklist(["ECLIPTIC_J2000", "ICRS", "BARYCENTRIC"]),
    durationYears: PositiveFiniteNumber,
    propagator: v.picklist(["vsop87-hybrid", "kepler"]),
    scaleLaw: v.object({
      physicalAuScale: PositiveFiniteNumber,
      overviewBase: PositiveFiniteNumber,
      overviewLogCoeff: PositiveFiniteNumber,
      overviewLogScale: PositiveFiniteNumber,
      starPhysicalRadius: PositiveFiniteNumber,
    }),
    stars: v.pipe(v.array(StarBodySchema), v.minLength(1), v.maxLength(4)),
    planets: v.pipe(v.array(PlanetBodySchema), v.minLength(1), v.maxLength(24)),
    moons: v.array(MoonBodySchema),
    minorBodies: v.array(MinorBodySchema),
    comets: v.array(MinorBodySchema),
    probes: v.array(MinorBodySchema),
    belts: v.optional(
      v.object({
        mainBeltHostSemiMajorAu: PositiveFiniteNumber,
        outerHostSemiMajorAu: PositiveFiniteNumber,
        kirkwoodResonances: v.array(
          v.object({
            ratio: NonEmptyText,
            p: v.pipe(v.number(), v.integer(), v.minValue(1)),
            q: v.pipe(v.number(), v.integer(), v.minValue(1)),
            halfWidthAu: PositiveFiniteNumber,
          }),
        ),
      }),
    ),
    framePresets: v.object({
      inner: FramePresetEntrySchema,
      earth: FramePresetEntrySchema,
      outer: FramePresetEntrySchema,
      full: FramePresetEntrySchema,
    }),
  }),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return;
    const preset = dataset.value;
    const seenBodyIds = new Set<string>();
    const validParents = new Set<string>();

    const checkUnique = (
      collectionKey: "stars" | "planets" | "moons" | "minorBodies" | "comets" | "probes",
      items: readonly { id: string }[],
      registerAsParent: boolean,
    ) => {
      items.forEach((item, index) => {
        if (seenBodyIds.has(item.id)) {
          addIssue({
            message: `Duplicate body id "${item.id}"`,
            path: [
              { type: "object", origin: "value", input: preset, key: collectionKey, value: items },
              { type: "array", origin: "value", input: items, key: index, value: item },
              { type: "object", origin: "value", input: item, key: "id", value: item.id },
            ],
          });
        } else {
          seenBodyIds.add(item.id);
          if (registerAsParent) validParents.add(item.id);
        }
      });
    };

    checkUnique("stars", preset.stars, true);
    checkUnique("planets", preset.planets, true);
    checkUnique("moons", preset.moons, false);
    checkUnique("minorBodies", preset.minorBodies, false);
    checkUnique("comets", preset.comets, false);
    checkUnique("probes", preset.probes, false);

    preset.moons.forEach((moon, index) => {
      if (!validParents.has(moon.parentId)) {
        addIssue({
          message: `Moon "${moon.id}" references unknown parentId "${moon.parentId}"`,
          path: [
            { type: "object", origin: "value", input: preset, key: "moons", value: preset.moons },
            { type: "array", origin: "value", input: preset.moons, key: index, value: moon },
            { type: "object", origin: "value", input: moon, key: "parentId", value: moon.parentId },
          ],
        });
      }
    });

    for (const frameKey of ["inner", "earth", "outer", "full"] as const) {
      const frame = preset.framePresets[frameKey];
      if (frame.bodyId && !validParents.has(frame.bodyId)) {
        addIssue({
          message: `Frame preset "${frameKey}" references unknown bodyId "${frame.bodyId}"`,
          path: [
            { type: "object", origin: "value", input: preset, key: "framePresets", value: preset.framePresets },
            { type: "object", origin: "value", input: preset.framePresets, key: frameKey, value: frame },
            { type: "object", origin: "value", input: frame, key: "bodyId", value: frame.bodyId },
          ],
        });
      }
    }
  }),
);

// ── 3. Act Manifest Schema (`src/content/acts.manifest.ts`) ──

const SOUNDTRACK_TRACK_IDS = AUDIO_THEME_IDS.filter(
  (t): t is Exclude<(typeof AUDIO_THEME_IDS)[number], "auto"> => t !== "auto",
);

const ActManifestEntrySchema = v.object({
  id: SafeIdSchema,
  index: v.pipe(v.string(), v.regex(/^(?:0[1-9]|10)$/)),
  code: v.pipe(v.string(), v.regex(/^S(?:0[1-9]|10)$/)),
  book: v.picklist([1, 2, 3, 4]),
  defaultTrack: v.picklist(SOUNDTRACK_TRACK_IDS),
  medallionSrc: v.pipe(v.string(), v.regex(MEDALLION_PATH_RE)),
  urlAliases: v.optional(v.array(NonEmptyText)),
});

const ActManifestSchema = v.pipe(
  v.array(ActManifestEntrySchema),
  v.length(10),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return;
    const seenIds = new Set<string>();
    const seenIndices = new Set<string>();
    const seenCodes = new Set<string>();

    dataset.value.forEach((entry, index) => {
      if (seenIds.has(entry.id)) {
        addIssue({
          message: `Duplicate act id "${entry.id}"`,
          path: [
            { type: "array", origin: "value", input: dataset.value, key: index, value: entry },
            { type: "object", origin: "value", input: entry, key: "id", value: entry.id },
          ],
        });
      }
      seenIds.add(entry.id);

      if (seenIndices.has(entry.index)) {
        addIssue({
          message: `Duplicate act index "${entry.index}"`,
          path: [
            { type: "array", origin: "value", input: dataset.value, key: index, value: entry },
            { type: "object", origin: "value", input: entry, key: "index", value: entry.index },
          ],
        });
      }
      seenIndices.add(entry.index);

      if (seenCodes.has(entry.code)) {
        addIssue({
          message: `Duplicate act code "${entry.code}"`,
          path: [
            { type: "array", origin: "value", input: dataset.value, key: index, value: entry },
            { type: "object", origin: "value", input: entry, key: "code", value: entry.code },
          ],
        });
      }
      seenCodes.add(entry.code);
    });
  }),
);

function issuePaths(result: { success: false; issues: [v.BaseIssue<unknown>, ...v.BaseIssue<unknown>[]] }): string[] {
  return result.issues.map((issue) => v.getDotPath(issue) ?? "<root>");
}

describe("valibot declarative manifest schema validation", () => {
  it("validates every entry in src/data/epoch-lifecycle.v1.json", () => {
    const parsed = v.safeParse(EpochLifecycleManifestSchema, epochLifecycleRaw);
    expect(parsed.success, parsed.success ? "" : JSON.stringify(parsed.issues, null, 2)).toBe(true);
    if (parsed.success) {
      expect(parsed.output.entries.length).toBeGreaterThanOrEqual(25);
    }
  });

  it("keeps novel-canon epoch windows reachable inside SOLAR_ERA_RANGES and Bunker Era chronology aligned to Yr 0 = 2333 CE", () => {
    const entries = epochLifecycleRaw.entries;
    for (const entry of entries) {
      const minEraYear = Math.min(
        ...entry.eras.map((era) => 2000 + SOLAR_ERA_RANGES[era as keyof typeof SOLAR_ERA_RANGES][0]),
      );
      const maxEraYear = Math.max(
        ...entry.eras.map((era) => 2000 + SOLAR_ERA_RANGES[era as keyof typeof SOLAR_ERA_RANGES][1]),
      );
      const entryEnd = entry.endYear ?? maxEraYear;
      expect(
        entryEnd >= minEraYear && entry.startYear <= maxEraYear,
        `${entry.id} [${entry.startYear}, ${entryEnd}] must overlap its eras [${minEraYear}, ${maxEraYear}]`,
      ).toBe(true);
      if (entry.accuracy === "novel-canon") {
        expect(
          entry.startYear,
          `novel-canon ${entry.id} startYear must be reachable inside ${entry.eras.join(",")}`,
        ).toBeGreaterThanOrEqual(minEraYear);
      }
    }

    const bunkerJupiter = entries.find((e) => e.id === "bunker-jupiter")!;
    const haloCity = entries.find((e) => e.id === "halo-city")!;
    const BUNKER_EPOCH_CE = 2333;
    expect(bunkerJupiter.startYear).toBe(BUNKER_EPOCH_CE);
    expect(haloCity.startYear - BUNKER_EPOCH_CE).toBe(5);
    expect(haloCity.endYear! - BUNKER_EPOCH_CE).toBe(11);
    for (const locale of ["ru", "en", "zh-CN"] as const) {
      expect(haloCity.lifecycleNote[locale]).toContain("5–11");
    }

    const sputnik1 = entries.find((e) => e.id === "sputnik-1")!;
    for (const locale of ["ru", "en", "zh-CN"] as const) {
      expect(sputnik1.lifecycleNote[locale]).toContain("91–92");
    }
  });

  it("validates every built-in star system preset in src/data/starSystems.ts", () => {
    const presets = listStarSystemPresets();
    expect(presets.length).toBe(Object.keys(BUILTIN_STAR_SYSTEM_PRESETS).length);
    expect(presets.length).toBeGreaterThanOrEqual(3);

    const seenSystemIds = new Set<string>();
    for (const preset of presets) {
      const parsed = v.safeParse(StarSystemPresetSchema, preset);
      expect(
        parsed.success,
        `Preset "${preset.id}" failed schema validation: ${
          parsed.success ? "" : JSON.stringify(parsed.issues, null, 2)
        }`,
      ).toBe(true);
      expect(seenSystemIds.has(preset.id)).toBe(false);
      seenSystemIds.add(preset.id);
    }
  });

  it("validates ACT_MANIFEST in src/content/acts.manifest.ts and verifies medallion assets exist", () => {
    const parsed = v.safeParse(ActManifestSchema, ACT_MANIFEST);
    expect(parsed.success, parsed.success ? "" : JSON.stringify(parsed.issues, null, 2)).toBe(true);
    if (parsed.success) {
      expect(parsed.output).toHaveLength(10);
      const cwd = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd();
      for (const act of parsed.output) {
        const absMedallion = resolve(cwd, "public", act.medallionSrc);
        expect(existsSync(absMedallion), `Missing medallion asset ${act.medallionSrc}`).toBe(true);
      }
    }
  });

  describe("negative / fuzz fixtures reject malformed manifests with field-specific paths", () => {
    it("rejects inverted epoch range, NaN launch year, duplicate IDs, and invalid parent center", () => {
      const base = structuredClone(epochLifecycleRaw) as typeof epochLifecycleRaw;

      // 1. Inverted launch/deorbit range (endYear < startYear)
      const inverted = structuredClone(base);
      inverted.entries[0].startYear = 2050;
      inverted.entries[0].endYear = 1990;
      const rInverted = v.safeParse(EpochLifecycleManifestSchema, inverted);
      expect(rInverted.success).toBe(false);
      if (!rInverted.success) {
        expect(issuePaths(rInverted)).toContain("entries.0.endYear");
      }

      // 2. NaN launch year
      const nanYear = structuredClone(base);
      nanYear.entries[1].startYear = Number.NaN;
      const rNan = v.safeParse(EpochLifecycleManifestSchema, nanYear);
      expect(rNan.success).toBe(false);
      if (!rNan.success) {
        expect(issuePaths(rNan)).toContain("entries.1.startYear");
      }

      // 3. Duplicate IDs
      const dupId = structuredClone(base);
      dupId.entries[1].id = dupId.entries[0].id;
      const rDup = v.safeParse(EpochLifecycleManifestSchema, dupId);
      expect(rDup.success).toBe(false);
      if (!rDup.success) {
        expect(issuePaths(rDup)).toContain("entries.1.id");
      }

      // 4. Invalid kind, invalid parent body center, blank localized name, and invalid provenance fields
      const invalidFields = structuredClone(base) as unknown as {
        schemaVersion: string;
        entries: Array<Record<string, unknown>>;
      };
      invalidFields.entries[0].kind = "death-star";
      invalidFields.entries[0].name = { ru: "Спутник-1", en: "   ", "zh-CN": "Sputnik-1" };
      (invalidFields.entries[0].historicalOrbital as Record<string, unknown>).center = "pluto";
      invalidFields.entries[0].provenance = {
        catalog: "CfA GCAT",
        cosparId: "1957 ALP 2",
        noradId: -5,
        launchIso: "Oct 4 1957",
        durationLabel: { ru: "92 сут", en: "92 d", "zh-CN": "92 天" },
        launchSite: { name: { ru: "Байконур", en: "Baikonur", "zh-CN": "拜科努尔" }, latDeg: 95, lonDeg: 63 },
      };
      const rInvalid = v.safeParse(EpochLifecycleManifestSchema, invalidFields);
      expect(rInvalid.success).toBe(false);
      if (!rInvalid.success) {
        const paths = issuePaths(rInvalid);
        expect(paths).toContain("entries.0.kind");
        expect(paths).toContain("entries.0.name.en");
        expect(paths).toContain("entries.0.historicalOrbital.center");
        expect(paths).toContain("entries.0.provenance.noradId");
        expect(paths).toContain("entries.0.provenance.launchIso");
        expect(paths).toContain("entries.0.provenance.launchSite.latDeg");
      }
    });

    it("rejects star system presets with NaN/out-of-range eccentricity, duplicate planet IDs, or broken parent references", () => {
      const solar = structuredClone(BUILTIN_STAR_SYSTEM_PRESETS["solar-j2000"]);

      // 1. Parabolic/hyperbolic eccentricity (e >= 1) and NaN semimajorAu
      const badOrbit = structuredClone(solar);
      badOrbit.planets[0].eccentricity = 1.0;
      badOrbit.planets[1].semimajorAu = Number.NaN;
      const rOrbit = v.safeParse(StarSystemPresetSchema, badOrbit);
      expect(rOrbit.success).toBe(false);
      if (!rOrbit.success) {
        const paths = issuePaths(rOrbit);
        expect(paths).toContain("planets.0.eccentricity");
        expect(paths).toContain("planets.1.semimajorAu");
      }

      // 2. Duplicate planet IDs
      const dupPlanet = structuredClone(solar);
      dupPlanet.planets[2].id = dupPlanet.planets[0].id;
      const rDup = v.safeParse(StarSystemPresetSchema, dupPlanet);
      expect(rDup.success).toBe(false);
      if (!rDup.success) {
        expect(issuePaths(rDup)).toContain("planets.2.id");
      }

      // 3. Moon with nonexistent parentId & framePreset referencing unknown body
      const badRef = structuredClone(solar);
      badRef.moons[0].parentId = "nibiru";
      badRef.framePresets.earth.bodyId = "missing-world";
      const rRef = v.safeParse(StarSystemPresetSchema, badRef);
      expect(rRef.success).toBe(false);
      if (!rRef.success) {
        const paths = issuePaths(rRef);
        expect(paths).toContain("moons.0.parentId");
        expect(paths).toContain("framePresets.earth.bodyId");
      }

      // 4. Missing required stars array
      const missingStars = structuredClone(solar) as unknown as Record<string, unknown>;
      delete missingStars.stars;
      const rMissing = v.safeParse(StarSystemPresetSchema, missingStars);
      expect(rMissing.success).toBe(false);
      if (!rMissing.success) {
        expect(issuePaths(rMissing)).toContain("stars");
      }
    });

    it("rejects malformed ACT_MANIFEST fixtures (wrong length, duplicate ID, path-traversal medallion)", () => {
      // 1. Truncated act list (9 instead of 10)
      const truncated = ACT_MANIFEST.slice(0, 9);
      const rTrunc = v.safeParse(ActManifestSchema, truncated);
      expect(rTrunc.success).toBe(false);

      // 2. Duplicate act ID & invalid medallion path
      const badActs = ACT_MANIFEST.map((a) => ({ ...a })) as Array<Record<string, unknown>>;
      badActs[1].id = badActs[0].id;
      badActs[2].medallionSrc = "../secrets/escape.webp";
      const rBad = v.safeParse(ActManifestSchema, badActs);
      expect(rBad.success).toBe(false);
      if (!rBad.success) {
        const paths = issuePaths(rBad);
        expect(paths).toContain("1.id");
        expect(paths).toContain("2.medallionSrc");
      }
    });
  });
});
