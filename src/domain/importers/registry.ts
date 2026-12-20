/**
 * Extensible ImporterRegistry + 6 offline-bundled industry-standard sample templates
 * so researchers, MIT lecturers, and students can test or export every format in 2 seconds.
 */

import {
  ccsdsOmmImporter,
  cosmologyCplImporter,
  ephemerisBundleImporter,
  gaiaIvoaImporter,
  noradTleImporter,
  reboundNBodyImporter,
} from "./parsers";
import type {
  ConfigImporter,
  ImportContext,
  ImportFormatId,
  ImportResult,
} from "./types";

export class ImporterRegistry {
  private readonly adapters = new Map<ImportFormatId, ConfigImporter>();

  register(importer: ConfigImporter): void {
    this.adapters.set(importer.id, importer);
  }

  list(): ConfigImporter[] {
    return Array.from(this.adapters.values());
  }

  get(id: ImportFormatId): ConfigImporter | undefined {
    return this.adapters.get(id);
  }

  detect(rawText: string, filename?: string): ConfigImporter | undefined {
    for (const adapter of this.adapters.values()) {
      if (adapter.canImport(rawText, filename)) return adapter;
    }
    return undefined;
  }

  parseAuto(rawText: string, ctx?: ImportContext): ImportResult {
    const adapter = this.detect(rawText, ctx?.filename);
    if (!adapter) {
      return {
        ok: false,
        warnings: [],
        errors: [
          {
            path: "$",
            message:
              "Unrecognized format. Supported: EphemerisConfigV1 JSON, CCSDS OMM JSON, NORAD TLE/3LE, REBOUND N-body JSON/CSV, Gaia/IVOA CSV, FLRW/CPL Cosmology JSON.",
          },
        ],
      };
    }
    return adapter.parse(rawText, ctx);
  }
}

export const defaultImporterRegistry = new ImporterRegistry();
// Registration order defines detection priority (explicit envelope first, then specialized standards)
defaultImporterRegistry.register(ephemerisBundleImporter);
defaultImporterRegistry.register(ccsdsOmmImporter);
defaultImporterRegistry.register(noradTleImporter);
defaultImporterRegistry.register(cosmologyCplImporter);
defaultImporterRegistry.register(reboundNBodyImporter);
defaultImporterRegistry.register(gaiaIvoaImporter);

export interface ImportTemplate {
  id: string;
  formatId: ImportFormatId;
  filename: string;
  title: { ru: string; en: string; "zh-CN": string };
  badge: string;
  content: string;
}

export const IMPORT_TEMPLATES: readonly ImportTemplate[] = [
  {
    id: "tpl-omm-hubble",
    formatId: "ccsds-omm-json",
    filename: "hubble-hst.omm.json",
    badge: "CCSDS OMM · Act 01",
    title: {
      ru: "Телескоп «Хаббл» (CCSDS OMM JSON)",
      en: "Hubble Space Telescope (CCSDS OMM JSON)",
      "zh-CN": "哈勃望远镜 (CCSDS OMM JSON)",
    },
    content: JSON.stringify(
      [
        {
          OBJECT_NAME: "HST (HUBBLE)",
          OBJECT_ID: "1990-037B",
          EPOCH: "2026-12-14T12:00:00.000Z",
          MEAN_MOTION: 15.1462,
          ECCENTRICITY: 0.00028,
          INCLINATION: 28.469,
          RA_OF_ASC_NODE: 142.31,
          ARG_OF_PERICENTER: 88.45,
          MEAN_ANOMALY: 271.6,
          NORAD_CAT_ID: 20580,
        },
      ],
      null,
      2,
    ),
  },
  {
    id: "tpl-tle-pack",
    formatId: "norad-tle",
    filename: "leo-observatories.3le",
    badge: "NORAD 3LE · Act 01",
    title: {
      ru: "Спутники LEO (NORAD 3LE с контрольной суммой)",
      en: "LEO Observatories (NORAD 3LE with Checksum)",
      "zh-CN": "近地轨道天文台 (NORAD 3LE)",
    },
    content: [
      "ISS (ZARYA) DEMO",
      "1 25544U 98067A   26348.50000000  .00016717  00000-0  10270-3 0  9993",
      "2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.49815350425382",
      "HUBBLE DEMO",
      "1 20580U 90037B   26348.50000000  .00001234  00000-0  51200-4 0  9994",
      "2 20580  28.4690 142.3100 0002800  88.4500 271.6000 15.14620000100008",
    ].join("\n"),
  },
  {
    id: "tpl-rebound-triple",
    formatId: "rebound-nbody",
    filename: "hd188753-triple.nbody.json",
    badge: "REBOUND JSON · Acts 02–03",
    title: {
      ru: "Иерархическая тройная система (REBOUND JSON)",
      en: "Hierarchical Triple System (REBOUND JSON)",
      "zh-CN": "层级三合星系统 (REBOUND JSON)",
    },
    content: JSON.stringify(
      {
        name: "K-M-G Compact Triple (MIT Lab)",
        auPerUnit: 0.62,
        albedo: 0.28,
        softeningSq: 0.00001,
        bodies: [
          { id: "star-a", kind: "star", mass: 1.15, luminosity: 1.65, tempK: 6050, visualRadius: 0.14, pos: [-0.95, 0.0, -0.35], vel: [0.08, 0.04, -0.68] },
          { id: "star-b", kind: "star", mass: 0.82, luminosity: 0.55, tempK: 4700, visualRadius: 0.115, pos: [1.18, 0.05, -0.25], vel: [-0.06, -0.05, 0.78] },
          { id: "star-c", kind: "star", mass: 0.58, luminosity: 0.22, tempK: 3850, visualRadius: 0.095, pos: [0.05, -0.18, 3.15], vel: [0.42, 0.02, 0.04] },
          { id: "planet", kind: "planet", mass: 0, luminosity: 0, tempK: 258, visualRadius: 0.055, pos: [-4.6, 0.22, 0.65], vel: [-0.06, -0.03, -0.69] },
        ],
      },
      null,
      2,
    ),
  },
  {
    id: "tpl-gaia-csv",
    formatId: "gaia-ivoa",
    filename: "gaia-dr3-nearby.csv",
    badge: "IVOA / Gaia CSV · Act 05",
    title: {
      ru: "Каталог звёзд-ориентиров (Gaia DR3 CSV)",
      en: "Nearby Exoplanet Hosts (Gaia DR3 CSV)",
      "zh-CN": "近邻恒星目录 (Gaia DR3 CSV)",
    },
    content: [
      "# source: ESA Gaia DR3 public parallax catalog",
      "source_id,name,ra,dec,parallax_mas,teff_gspphot,spectral,absMag,note",
      "trappist-1,TRAPPIST-1,346.622,-5.041,80.451,2566,M8V,18.4,Seven temperate Earth-sized planets (40.5 ly)",
      "tau-ceti,Tau Ceti,26.017,-15.937,273.81,5344,G8V,5.69,Nearest single Sun-like G-dwarf (11.9 ly)",
      "epsilon-eri,Epsilon Eridani,53.233,-9.458,310.58,5084,K2V,6.19,Young K-dwarf with debris disks (10.5 ly)",
      "kepler-186,Kepler-186,298.653,43.955,5.602,3755,M1V,9.8,First Earth-size habitable-zone exoplanet (~582 ly)",
    ].join("\n"),
  },
  {
    id: "tpl-cosmology-cpl",
    formatId: "cosmology-cpl",
    filename: "desi-dr2-cpl.cosmo.json",
    badge: "CPL JSON · Act 07",
    title: {
      ru: "Космология DESI DR2 (динамическая тёмная энергия)",
      en: "DESI DR2 Dynamical Dark Energy (CPL JSON)",
      "zh-CN": "DESI DR2 动态暗能量模型 (CPL JSON)",
    },
    content: JSON.stringify(
      {
        name: "DESI DR2 + CMB + Pantheon+ (CPL)",
        H0: 67.9,
        Omega_m: 0.308,
        Omega_L: 0.692,
        w0: -0.75,
        wa: -0.82,
      },
      null,
      2,
    ),
  },
  {
    id: "tpl-mission-pack",
    formatId: "ephemeris-config-v1",
    filename: "mit-seminar-lab.ephemeris.json",
    badge: "MissionPackV1 · Lab",
    title: {
      ru: "Авторский лабораторный пакет (MissionPackV1)",
      en: "MIT Seminar Lab Pack (MissionPackV1)",
      "zh-CN": "自定义物理实验任务包 (MissionPackV1)",
    },
    content: JSON.stringify(
      {
        schemaVersion: "ephemeris.config.v1",
        name: "MIT 8.282 Seminar Pack",
        author: "Observatory Faculty",
        missions: [
          {
            id: "mit-lyapunov-quick",
            title: "Lyapunov Divergence & Symplectic Drift",
            summary: "Compare Yoshida-4 vs RK4 energy drift and trigger twin-orbit divergence.",
            audience: "University / MIT",
            act: "three-suns",
            durationMin: 10,
            steps: [
              {
                id: "step-perturb",
                prompt: "Switch to Act 02 and set velocity perturbation dv_x >= 0.005 to spawn the chaotic shadow twin.",
                query: "act=three-suns&preset=chaotic&depth=L3",
                checkKey: "perturbationVx",
                checkMin: 0.005,
              },
              {
                id: "step-rk4",
                prompt: "Switch integrator to RK4 to observe secular energy drift versus symplectic Yoshida-4.",
                query: "act=three-suns&preset=chaotic&depth=L3",
                checkKey: "integrator",
                checkEquals: "rk4",
              },
            ],
          },
        ],
      },
      null,
      2,
    ),
  },
];
