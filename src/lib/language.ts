export type Language = "en" | "fil";

export const LANGUAGE_COOKIE = "student-ai-language";

export function normalizeLanguage(value: unknown): Language {
  return value === "fil" ? "fil" : "en";
}

export function localized(language: Language, english: string, filipino: string): string {
  return language === "en" ? english : filipino;
}
