import { beforeAll, describe, expect, it } from "vitest";

type FileSystemModule = {
  readFileSync(path: URL, encoding: "utf8"): string;
  readdirSync(path: URL): string[];
  statSync(path: URL): { isDirectory(): boolean };
};

let fsMod: FileSystemModule;
let stylesSource = "";
let uiText: Array<{ file: string; source: string }> = [];
let themeBlock = "";
let rootBlock = "";

function collectSources(directory: URL, label: string): Array<{ file: string; source: string }> {
  return fsMod.readdirSync(directory).flatMap((name) => {
    const path = new URL(name, directory);
    const file = `${label}/${name}`;
    if (fsMod.statSync(path).isDirectory()) return collectSources(new URL(`${name}/`, directory), file);
    if (!name.endsWith(".tsx") || name.endsWith(".test.tsx")) return [];
    return [{ file, source: fsMod.readFileSync(path, "utf8") }];
  });
}

beforeAll(async () => {
  const fsSpec = "node:fs";
  fsMod = await import(/* @vite-ignore */ fsSpec);
  stylesSource = fsMod.readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  uiText = [
    ...collectSources(new URL("./", import.meta.url), "src/ui"),
    { file: "src/App.tsx", source: fsMod.readFileSync(new URL("../App.tsx", import.meta.url), "utf8") },
  ];
  themeBlock = stylesSource.match(/@theme\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  rootBlock = stylesSource.match(/:root\s*\{([\s\S]*?)\n\s*\}/)?.[1] ?? "";
});

const colorTokens = {
  canvas: "#07090d",
  surface: "#0b0e15",
  elevated: "#121722",
  inset: "#07090d",
  "ink-primary": "#f3f0ea",
  "ink-body": "#dde2e7",
  "ink-secondary": "#c6ced6",
  "ink-muted": "#b5bcc5",
  amber: "#d7ad70",
  "amber-bright": "#f7cf8d",
  cyan: "#7cc9e6",
  "cyan-bright": "#8be0ff",
  "cta-paper": "#f1ede5",
  "cta-ink": "#0a0c10",
  violet: "#b69ef8",
  danger: "#ffb878",
  ok: "#6ee7a8",
  panel: "#0c0a08",
  "panel-bar": "#0b0a09",
  "panel-card": "#0e0c0a",
  "panel-raised": "#15120f",
  "panel-sunken": "#070605",
  accent: "#e8cfa0",
  "accent-strong": "#f2ddb2",
  "accent-muted": "#e5d5b5",
  "accent-paper": "#f6e7c6",
  "cta-warm": "#f2e2be",
  "cta-key-end": "#e7ce99",
  "ink-warm": "#f5f0e6",
  "ink-strong": "#fffaf0",
  "ink-warm-body": "#dfd7c8",
  "ink-warm-muted": "#d7cbb8",
};

const textTokens = {
  micro: ["0.6875rem", "1.35"],
  caption: ["0.75rem", "1.4"],
  label: ["0.8125rem", "1.45"],
  body: ["0.875rem", "1.5"],
  lead: ["1rem", "1.55"],
  subtitle: ["1.125rem", "1.35"],
  title: ["1.375rem", "1.25"],
  display: ["clamp(2.25rem, 1.5rem + 2vw, 2.875rem)", "1.06"],
};

const trackingTokens = { label: "0.14em", caps: "0.06em", tight: "-0.02em", display: "-0.024em" };
const leadingTokens = { ui: "1.3", body: "1.5", display: "1.06" };
const radiusTokens = { sharp: "2px", control: "0.5rem", card: "0.75rem", pill: "9999px" };
const zTokens = { labels: "10", hud: "20", tour: "25", modal: "30", popover: "40", toast: "50" };

function declarations(values: Record<string, string>, prefix: string): string[] {
  return Object.entries(values).map(([name, value]) => `--${prefix}-${name}: ${value};`);
}

function report(matches: Array<{ file: string; line: number; match: string }>): string {
  return matches.slice(0, 15).map(({ file, line, match }) => `${file}:${line} -> ${match}`).join("\n");
}

function violations(pattern: RegExp): Array<{ file: string; line: number; match: string }> {
  return uiText.flatMap(({ file, source }) => {
    const result: Array<{ file: string; line: number; match: string }> = [];
    for (const match of source.matchAll(new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`))) {
      result.push({ file, line: source.slice(0, match.index).split("\n").length, match: match[0] });
    }
    return result;
  });
}

function apcaContrast(fgHex: string, bgHex: string): number {
  const toY = (hex: string) => {
    const channels = hex.slice(1).match(/.{2}/g)!.map((channel) => Number.parseInt(channel, 16) / 255);
    const linear = channels.map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    return 0.2126729 * linear[0] + 0.7151522 * linear[1] + 0.072175 * linear[2];
  };
  const blkThrs = 0.022;
  const blkClmp = 1.414;
  const normBG = 0.56;
  const normTXT = 0.57;
  const revBG = 0.65;
  const revTXT = 0.62;
  const scaleBoW = 1.14;
  const scaleWoB = 1.14;
  const loBoWoffset = 0.027;
  const loWoBoffset = 0.027;
  const deltaYmin = 0.0005;
  const loClip = 0.1;
  const yBg = toY(bgHex);
  const yTxt = toY(fgHex);
  const softClamp = (y: number) => y < blkThrs ? y + (blkThrs - y) ** blkClmp : y;
  const bg = softClamp(yBg);
  const txt = softClamp(yTxt);
  if (Math.abs(bg - txt) < deltaYmin) return 0;
  if (bg > txt) {
    const sapc = (bg ** normBG - txt ** normTXT) * scaleBoW;
    const output = sapc < loClip ? 0 : (sapc - loBoWoffset) * 100;
    return output;
  }
  const sapc = (bg ** revBG - txt ** revTXT) * scaleWoB;
  const output = sapc > -loClip ? 0 : (sapc + loWoBoffset) * 100;
  return output;
}

describe("design system token oracle", () => {
  it("implements the APCA-W3 0.0.98G-4g control point", () => {
    expect(apcaContrast("#f3f0ea", "#07090d")).toBeCloseTo(-98.1, 0);
  });

  it("contains the complete semantic token contract", () => {
    const missing = [
      ...declarations(colorTokens, "color"),
      ...Object.entries(textTokens).flatMap(([name, [size, lineHeight]]) => [
        `--text-${name}: ${size};`, `--text-${name}--line-height: ${lineHeight};`,
      ]),
      ...declarations(trackingTokens, "tracking"),
      ...declarations(leadingTokens, "leading"),
      ...declarations(radiusTokens, "radius"),
    ].filter((declaration) => !themeBlock.includes(declaration));
    const missingZ = declarations(zTokens, "z").filter((declaration) => !rootBlock.includes(declaration));
    expect([...missing, ...missingZ], `Missing token declarations\n${[...missing, ...missingZ].join("\n")}`).toEqual([]);
  });

  it("keeps required APCA contrast margins", () => {
    const strong = ["ink-primary", "ink-body", "ink-secondary", "ink-warm", "ink-strong", "ink-warm-body", "ink-warm-muted", "accent", "accent-strong", "accent-muted", "accent-paper", "amber-bright", "cyan-bright"];
    const secondary = ["ink-muted", "amber", "cyan", "danger", "ok"];
    const token = (name: string) => themeBlock.match(new RegExp(`--color-${name}\\s*:\\s*(#[0-9a-fA-F]{6})`))?.[1] ?? "#000000";
    for (const name of strong) for (const background of ["canvas", "panel"]) {
      expect(Math.abs(apcaContrast(token(name), token(background))), `${name} on ${background}`).toBeGreaterThanOrEqual(75);
    }
    for (const name of secondary) for (const background of ["canvas", "panel"]) {
      expect(Math.abs(apcaContrast(token(name), token(background))), `${name} on ${background}`).toBeGreaterThanOrEqual(60);
    }
    for (const background of ["cta-paper", "cta-warm"]) {
      expect(apcaContrast(token("cta-ink"), token(background)), `cta-ink on ${background}`).toBeGreaterThanOrEqual(85);
    }
  });

  it("reports every raw-style violation in UI sources", () => {
    const checks: Array<[string, RegExp]> = [
      ["arbitrary hex colors", /\[#[0-9a-fA-F]{3,8}\]/g],
      ["rgb()/rgba() calls", /\brgba?\(/g],
      ["arbitrary text sizes", /text-\[[^\]]+\]/g],
      ["arbitrary z-index", /z-\[[^\]]+\]/g],
      ["arbitrary radii", /rounded-\[[^\]]+\]/g],
      ["inline colors", /style=\{\{(?=[^{}]*(?:#[0-9a-fA-F]{3,8}|\brgba?\())[^{}]*\}\}/g],
    ];
    const failures = checks.flatMap(([label, pattern]) => {
      const found = violations(pattern);
      return found.length ? [`${label}: ${found.length}\n${report(found)}`] : [];
    });
    const outsideTheme = stylesSource.replace(/@theme\s*\{[\s\S]*?\n\}/, "");
    const rawStyles = [...outsideTheme.matchAll(/#[0-9a-fA-F]{3,8}/g)].map((match) => ({
      file: "src/styles.css", line: outsideTheme.slice(0, match.index).split("\n").length, match: match[0],
    }));
    if (rawStyles.length) failures.push(`raw hex outside @theme: ${rawStyles.length}\n${report(rawStyles)}`);
    expect(failures, failures.join("\n\n")).toEqual([]);
  });
});
