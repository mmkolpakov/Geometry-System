import templates from "../../data/importer-templates.v1.json" with { type: "json" };
import {
  ccsdsOmmImporter, cosmologyCplImporter, ephemerisBundleImporter,
  gaiaIvoaImporter, noradTleImporter, reboundNBodyImporter,
} from "./parsers";
import type { ConfigImporter, ImportContext, ImportFormatId, ImportResult } from "./types";

class ImporterRegistry {
  private readonly adapters = new Map<ImportFormatId, ConfigImporter>();
  register(importer: ConfigImporter): void { this.adapters.set(importer.id, importer); }
  list(): ConfigImporter[] { return [...this.adapters.values()]; }
  get(id: ImportFormatId): ConfigImporter | undefined { return this.adapters.get(id); }
  detect(rawText: string, filename?: string): ConfigImporter | undefined {
    return [...this.adapters.values()].find((adapter) => adapter.canImport(rawText, filename));
  }
  parseAuto(rawText: string, ctx?: ImportContext): ImportResult {
    if (!rawText.trim()) return failure("Input is empty. Paste a configuration or pick one of the 1-click templates above.");
    const adapter = this.detect(rawText, ctx?.filename);
    return adapter?.parse(rawText, ctx) ?? failure(
      "Unrecognized format. Supported: EphemerisConfigV1 JSON, StarSystemV1 JSON, MissionPackV1 JSON, CCSDS OMM JSON, NORAD TLE/3LE, REBOUND N-body JSON/CSV, Gaia/IVOA CSV, FLRW/CPL Cosmology JSON.",
    );
  }
}
const failure = (message: string): ImportResult => ({ ok: false, warnings: [], errors: [{ path: "$", message }] });
export const importerRegistry = new ImporterRegistry();
for (const importer of [ephemerisBundleImporter, ccsdsOmmImporter, noradTleImporter, cosmologyCplImporter, reboundNBodyImporter, gaiaIvoaImporter]) {
  importerRegistry.register(importer);
}
export const defaultImporterRegistry = importerRegistry;

export interface ImportTemplate {
  id: string;
  formatId: ImportFormatId;
  filename: string;
  title: { ru: string; en: string; "zh-CN": string };
  badge: string;
  sampleText: string;
  content: string;
}
export const BUILTIN_TEMPLATES = templates.templates as unknown as readonly ImportTemplate[];
export const IMPORT_TEMPLATES = BUILTIN_TEMPLATES;
export function parseAuto(rawText: string, ctx?: ImportContext): ImportResult {
  return importerRegistry.parseAuto(rawText, ctx);
}
