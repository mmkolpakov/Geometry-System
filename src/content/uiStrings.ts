import type { Locale } from "../state/observatoryStore";
import { EN_STRINGS } from "./locales/en";
import { RU_STRINGS } from "./locales/ru";
import type { SolarBodyId, UIStringsSchema } from "./locales/schema";
import { ZH_CN_STRINGS } from "./locales/zhCN";

export type { SolarBodyId, UIStringsSchema };

export const UI_STRINGS: Record<Locale, UIStringsSchema> = {
  ru: RU_STRINGS,
  en: EN_STRINGS,
  "zh-CN": ZH_CN_STRINGS,
};
