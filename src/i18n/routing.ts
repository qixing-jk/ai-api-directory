import { defineRouting } from "next-intl/routing";
import { DEFAULT_LOCALE_CODE, locales } from "./locales";

export const routing = defineRouting({
  locales: locales.map((locale) => locale.urlCode),
  defaultLocale: DEFAULT_LOCALE_CODE,
  localePrefix: "always",
  pathnames: {
    "/": "/",
    "/compare": "/compare",
    "/sites/[slug]": "/sites/[slug]",
    "/models": "/models",
    "/models/[modelKey]": "/models/[modelKey]",
  },
});
