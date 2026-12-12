import tr from "./tr.json";
import en from "./en.json";

export type Language = "tr" | "en";
export type Preference = Language | "system";
const catalogs: Record<Language, typeof tr> = { tr, en };
const storageKey = "updateflow.language";

export function readPreference(): Preference {
  try {
    const value = localStorage.getItem(storageKey);
    if (value === "en" || value === "tr") return value;
  } catch {
    /* Depolama kapalıysa sistem diline dön. */
  }
  return "system";
}

export function resolveLanguage(choice: Preference, locale = navigator.language): Language {
  return choice === "system" ? (/^tr(-|$)/i.test(locale) ? "tr" : "en") : choice;
}

export let language = resolveLanguage(readPreference());
export function applyLanguage(choice: Preference, persist = false) {
  if (persist) {
    try {
      localStorage.setItem(storageKey, choice);
    } catch {
      /* Tercih yalnızca oturum boyunca geçerli. */
    }
  }
  language = resolveLanguage(choice);
  document.documentElement.lang = language;
  document.title = t("appTitle");
  return language;
}

export function t(key: keyof typeof tr, ...values: unknown[]): string {
  return catalogs[language][key].replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)]));
}
