import { describe, expect, it } from "vitest";
import {
  ccsdsOmmImporter,
  computeTleChecksum,
  cosmologyCplImporter,
  ephemerisBundleImporter,
  exportObservatoryConfigV1,
  gaiaIvoaImporter,
  noradTleImporter,
  reboundNBodyImporter,
  semiMajorAxisKmFromMeanMotion,
} from "./parsers";
import { defaultImporterRegistry, IMPORT_TEMPLATES } from "./registry";

describe("Industry-standard configuration importers & extension registry", () => {
  it("parses all 7 built-in offline templates cleanly through auto-detection", () => {
    expect(IMPORT_TEMPLATES).toHaveLength(7);
    for (const tpl of IMPORT_TEMPLATES) {
      const res = defaultImporterRegistry.parseAuto(tpl.content, { filename: tpl.filename });
      expect(res.ok, `Template ${tpl.id} errors: ${JSON.stringify(res.errors)}`).toBe(true);
      expect(res.data?.provenance.importerId).toBe(tpl.formatId);
    }
    const kepler = IMPORT_TEMPLATES.find((t) => t.id === "tpl-star-system-kepler186")!;
    const parsedKepler = defaultImporterRegistry.parseAuto(kepler.content, { filename: kepler.filename });
    expect(parsedKepler.data?.starSystem?.id).toBe("kepler-186");
    expect(parsedKepler.data?.starSystem?.planets).toHaveLength(5);
    expect(parsedKepler.data?.starSystem?.planets[4].id).toBe("kepler-186f");
    expect(parsedKepler.data?.starSystem?.planets[4].semimajorAu).toBeCloseTo(0.410, 3);
    const kStarMass = parsedKepler.data!.starSystem!.stars[0].massSolar;
    for (const p of parsedKepler.data!.starSystem!.planets) {
      const ratio = (p.periodYears ** 2 * kStarMass) / (p.semimajorAu ** 3);
      expect(Math.abs(ratio - 1), `${p.id} Kepler ratio=${ratio}`).toBeLessThan(0.01);
    }
  });

  it("validates NORAD TLE checksum, satnum matching, epoch pivot, and semi-major axis", () => {
    const l1 = "1 25544U 98067A   26348.50000000  .00016717  00000-0  10270-3 0  9993";
    const l2 = "2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.49815350425382";
    expect(computeTleChecksum(l1)).toBe(3);
    expect(computeTleChecksum(l2)).toBe(2);

    const good = noradTleImporter.parse(`ISS\n${l1}\n${l2}`);
    expect(good.ok).toBe(true);
    expect(good.data?.orbitals?.[0].noradId).toBe(25544);
    expect(good.data?.orbitals?.[0].epoch.startsWith("2026-")).toBe(true);
    const aKm = semiMajorAxisKmFromMeanMotion(good.data!.orbitals![0].meanMotion);
    expect(aKm).toBeGreaterThan(6750);
    expect(aKm).toBeLessThan(6830);

    // Corrupt checksum rejected
    const badChecksum = noradTleImporter.parse(`ISS\n${l1.slice(0, 68)}9\n${l2}`);
    expect(badChecksum.ok).toBe(false);
    expect(badChecksum.errors[0].message).toContain("checksum");
  });

  it("parses CCSDS OMM JSON and rejects decayed orbits", () => {
    const decayed = ccsdsOmmImporter.parse(
      JSON.stringify({
        OBJECT_NAME: "CRASH",
        MEAN_MOTION: 17.4,
        ECCENTRICITY: 0.01,
        INCLINATION: 51,
        RA_OF_ASC_NODE: 10,
        ARG_OF_PERICENTER: 20,
        MEAN_ANOMALY: 30,
      }),
    );
    expect(decayed.ok).toBe(false);
    expect(decayed.errors[0].message).toContain("Decayed");
  });

  it("recenters REBOUND N-body imports to barycenter and rejects overlaps", () => {
    const tpl = IMPORT_TEMPLATES.find((t) => t.id === "tpl-rebound-triple")!;
    const res = reboundNBodyImporter.parse(tpl.content);
    expect(res.ok).toBe(true);
    const stars = res.data!.tripleSystem!.bodies.filter((b) => b.kind === "star");
    const cx = stars.reduce((acc, s) => acc + s.mass * s.pos[0], 0);
    const cvx = stars.reduce((acc, s) => acc + s.mass * s.vel[0], 0);
    expect(Math.abs(cx)).toBeLessThan(1e-9);
    expect(Math.abs(cvx)).toBeLessThan(1e-9);

    const overlapping = reboundNBodyImporter.parse(
      JSON.stringify({
        name: "Overlap",
        bodies: [
          { id: "a", kind: "star", mass: 1, pos: [0, 0, 0], vel: [0, 0, 0] },
          { id: "b", kind: "star", mass: 1, pos: [0.05, 0, 0], vel: [0, 0, 0] },
          { id: "c", kind: "star", mass: 1, pos: [3, 0, 0], vel: [0, 0, 0] },
        ],
      }),
    );
    expect(overlapping.ok).toBe(false);
    expect(overlapping.errors[0].message).toContain("overlap");
  });

  it("rejects non-positive Gaia parallax unless explicit distLy is provided", () => {
    const badCsv = "name,ra,dec,parallax_mas\nBadStar,120.0,15.0,-0.4";
    const bad = gaiaIvoaImporter.parse(badCsv);
    expect(bad.ok).toBe(false);

    const goodCsv = "name,ra,dec,parallax_mas,teff_gspphot\nProxima,217.42,-62.68,768.0665,3042";
    const good = gaiaIvoaImporter.parse(goodCsv);
    expect(good.ok).toBe(true);
    expect(good.data?.landmarks?.[0].distLy).toBeCloseTo(4.246, 2);
  });

  it("round-trips exportObservatoryConfigV1 -> ephemerisBundleImporter and strips prototype pollution", () => {
    const exported = exportObservatoryConfigV1({
      name: "Roundtrip Pack",
      cosmology: { name: "DESI", h0: 68, omegaM: 0.31, omegaL: 0.69, w0: -0.78, wa: -0.75 },
    });
    const reimported = ephemerisBundleImporter.parse(exported);
    expect(reimported.ok).toBe(true);
    expect(reimported.data?.cosmology?.w0).toBeCloseTo(-0.78, 2);

    const poisoned = '{"__proto__":{"polluted":true},"schemaVersion":"ephemeris.config.v1","cosmology":{"omegaM":0.3,"omegaL":0.7,"w0":-1,"wa":0}}';
    const safe = cosmologyCplImporter.parse(poisoned);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(safe.ok).toBe(false); // handled by ephemerisBundleImporter instead
    const safeBundle = ephemerisBundleImporter.parse(poisoned);
    expect(safeBundle.ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("round-trips declarative sceneProfiles overrides with safe scalar clamping", () => {
    const exported = exportObservatoryConfigV1({
      name: "Cinema Look Pack",
      sceneProfiles: {
        "red-coast": {
          camera: { pos: [0, 9, 18], target: [0, 0, 0], fov: 40 },
          environment: { selfLit: true, bloomStrength: 0.42, toneMappingExposure: 1.04 },
        },
      },
    });
    const reimported = ephemerisBundleImporter.parse(exported);
    expect(reimported.ok).toBe(true);
    expect(reimported.data?.sceneProfiles?.["red-coast"]?.camera?.fov).toBe(40);
    expect(reimported.data?.sceneProfiles?.["red-coast"]?.environment?.selfLit).toBe(true);
    expect(reimported.data?.sceneProfiles?.["red-coast"]?.environment?.bloomStrength).toBeCloseTo(0.42, 3);

    // Out-of-bounds scalars are clamped safely with warnings; unknown act keys are ignored.
    const clamped = ephemerisBundleImporter.parse(
      JSON.stringify({
        schemaVersion: "ephemeris.config.v1",
        sceneProfiles: {
          "unknown-act": { camera: { fov: 50 } },
          "droplet-qcd": {
            camera: { fov: 300 },
            environment: { bloomStrength: 99, toneMappingExposure: 0.01 },
          },
        },
      }),
    );
    expect(clamped.ok).toBe(true);
    expect(clamped.warnings.length).toBeGreaterThanOrEqual(4);
    expect(clamped.data?.sceneProfiles?.["droplet-qcd"]?.camera?.fov).toBe(110);
    expect(clamped.data?.sceneProfiles?.["droplet-qcd"]?.environment?.bloomStrength).toBe(1.5);
    expect(clamped.data?.sceneProfiles?.["droplet-qcd"]?.environment?.toneMappingExposure).toBe(0.25);
  });
});
