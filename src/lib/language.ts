export type Language = "en" | "fil";

export const LANGUAGE_COOKIE = "skinsight-language";

export function normalizeLanguage(value: unknown): Language {
  return value === "en" ? "en" : "fil";
}

export function localized(language: Language, english: string, filipino: string): string {
  return language === "en" ? english : filipino;
}
