import type { Language } from "./language";

/**
 * Ang mga pangalang ginagamit sa paghahambing ng scan. Kapag iba-iba ang
 * itinakda ng AI kada scan ("acne" vs "Acne vulgaris" vs "tigyawat"), walang
 * matitirang common at hindi maihahambing ang average — kaya naka-pin ito.
 */
export const CANONICAL_CHARACTERISTICS = [
  "acne",
  "redness",
  "dark_spots",
  "pores",
  "texture",
  "fine_lines",
  "oiliness",
  "dryness",
  "uneven_tone",
  "sensitivity",
] as const;

export type CanonicalCharacteristic = (typeof CANONICAL_CHARACTERISTICS)[number];

const LABELS: Record<CanonicalCharacteristic, { en: string; fil: string }> = {
  acne: { en: "Acne", fil: "Tigyawat" },
  redness: { en: "Redness", fil: "Pamumula" },
  dark_spots: { en: "Dark spots", fil: "Itim na batik" },
  pores: { en: "Pores", fil: "Butas ng balat" },
  texture: { en: "Texture", fil: "Tekstura" },
  fine_lines: { en: "Fine lines", fil: "Pinong guhit" },
  oiliness: { en: "Oiliness", fil: "Kaolang" },
  dryness: { en: "Dryness", fil: "Katuyuan" },
  uneven_tone: { en: "Uneven tone", fil: "Hindi pantay na kulay" },
  sensitivity: { en: "Sensitivity", fil: "Pagkasensitibo" },
};

/** Kasama ang Filipino dahil nakasulat sa wika ng user ang mga lumang ulat. */
const ALIASES: Record<CanonicalCharacteristic, string[]> = {
  acne: ["acne vulgaris", "pimple", "pimples", "blemish", "blemishes", "breakout", "breakouts", "tigyawat", "tagihawat"],
  redness: ["erythema", "red patch", "red patches", "pamumula", "pula", "mapula"],
  dark_spots: ["dark spot", "hyperpigmentation", "pigmentation", "spot", "spots", "itim na batik", "mantsa", "batik"],
  pores: ["enlarged pores", "visible pores", "butas ng balat", "butas"],
  texture: ["rough texture", "roughness", "bumpy texture", "tekstura", "pagkakayod"],
  fine_lines: ["fine line", "wrinkle", "wrinkles", "lines", "pinong guhit", "kulubot", "gatla"],
  oiliness: ["oily skin", "excess oil", "shine", "kaolang", "malangis", "langis"],
  dryness: ["dry skin", "dry patch", "dry patches", "flaking", "dehydration", "katuyuan", "tuyo", "nagbabalat"],
  uneven_tone: ["uneven skin tone", "unevenness", "dullness", "hindi pantay na kulay", "di pantay ang kulay"],
  sensitivity: ["irritation", "reactive skin", "pagkasensitibo", "pangangati"],
};

function normalize(value: string) {
  return (value ?? "")
    .trim()
    .toLocaleLowerCase("fil-PH")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const aliasIndex = new Map<string, CanonicalCharacteristic>();
for (const key of CANONICAL_CHARACTERISTICS) {
  aliasIndex.set(normalize(key), key);
  for (const alias of ALIASES[key]) aliasIndex.set(normalize(alias), key);
}

/**
 * Isinasalin ang anumang pangalan (Ingles, Filipino, o may dagdag na salita)
 * sa canonical key. Kung talagang hindi kilala, ibinabalik ang nilinis na
 * orihinal — para hindi mawala ang datos ng lumang ulat.
 */
export function canonicalCharacteristic(raw: string): string {
  const normalized = normalize(raw);
  if (!normalized) return "";

  const exact = aliasIndex.get(normalized);
  if (exact) return exact;

  for (const word of normalized.split(" ")) {
    const hit = aliasIndex.get(word);
    if (hit) return hit;
  }

  return normalized;
}

export function characteristicLabel(name: string, language: Language): string {
  const label = LABELS[canonicalCharacteristic(name) as CanonicalCharacteristic];
  if (!label) return name;
  return language === "en" ? label.en : label.fil;
}
