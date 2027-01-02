import type { Locale } from "../state/observatoryStore";
import enStrings from "./locales/en.json" with { type: "json" };
import ruStrings from "./locales/ru.json" with { type: "json" };
import type { UIStringsSchema } from "./locales/schema";
import zhCNStrings from "./locales/zh-CN.json" with { type: "json" };

export const UI_STRINGS: Record<Locale, UIStringsSchema> = {
  ru: ruStrings,
  en: enStrings,
  "zh-CN": zhCNStrings,
};

export async function loadLocaleStrings(locale: Locale): Promise<UIStringsSchema> {
  const loaders: Record<Locale, () => Promise<{ default: UIStringsSchema }>> = {
    ru: () => import("./locales/ru.json", { with: { type: "json" } }),
    en: () => import("./locales/en.json", { with: { type: "json" } }),
    "zh-CN": () => import("./locales/zh-CN.json", { with: { type: "json" } }),
  };
  return (await loaders[locale]()).default;
}
