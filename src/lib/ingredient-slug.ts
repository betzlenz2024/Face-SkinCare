/**
 * Isang slug kada sangkap, para tugma ang "Vitamin C", "L-ascorbic acid", at
 * "vitamin c (ascorbic acid)" sa isang larawan lang.
 */
const ALIASES: Record<string, string> = {
  "vitamin c": "vitamin-c",
  "vitamin c ester": "vitamin-c",
  "ascorbic acid": "vitamin-c",
  "l ascorbic acid": "vitamin-c",
  "sodium ascorbyl phosphate": "vitamin-c",
  "magnesium ascorbyl phosphate": "vitamin-c",
  "vitamin e": "vitamin-e",
  tocopherol: "vitamin-e",
  "vitamin b3": "niacinamide",
  nicotinamide: "niacinamide",
  "vitamin b5": "panthenol",
  dexpanthenol: "panthenol",
  bha: "salicylic-acid",
  "betaine salicylate": "salicylic-acid",
  aha: "glycolic-acid",
  ha: "hyaluronic-acid",
  "sodium hyaluronate": "hyaluronic-acid",
  "hyaluronic acid sodium salt": "hyaluronic-acid",
  cica: "centella-asiatica",
  centella: "centella-asiatica",
  madecassoside: "centella-asiatica",
  aloe: "aloe-vera",
  "aloe barbadensis": "aloe-vera",
  "green tea": "green-tea",
  "green tea extract": "green-tea",
  "camellia sinensis": "green-tea",
  "alpha arbutin": "arbutin",
  ceramides: "ceramide",
  glycerol: "glycerin",
  retinoid: "retinol",
  "retinyl palmitate": "retinol",
  "tranexamic acid": "tranexamic-acid",
  "lactic acid": "lactic-acid",
  "mandelic acid": "mandelic-acid",
  "zinc oxide": "zinc-oxide",
  "zinc pca": "zinc",
  "benzoyl peroxide": "benzoyl-peroxide",
  "tea tree": "tea-tree",
  "tea tree oil": "tea-tree",
  "shea butter": "shea-butter",
  "sunflower oil": "sunflower-oil",
  "sweet almond oil": "almond-oil",
  spf: "sunscreen",
  "sunscreen filters": "sunscreen",
  "mineral sunscreen": "sunscreen",
};

export function ingredientSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");

  if (!base) return "";
  return ALIASES[base] ?? base.replace(/ /g, "-");
}
