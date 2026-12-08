#!/usr/bin/env node
/**
 * Isang beses lang ito tatakbo — hindi kada scan.
 *
 *   npm run art:ingredients -- --dry-run          # tingnan lang ang gastos
 *   npm run art:ingredients                       # gawin ang kulang pa
 *   npm run art:ingredients -- --only=niacinamide,vitamin-c
 *   npm run art:ingredients -- --force            # gawin muli lahat
 *   npm run art:ingredients -- --quality=medium
 *
 * Kailangan: OPENAI_API_KEY, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUCKET = "ingredient-art";
const MODEL = "gpt-image-1";

const COST_PER_IMAGE = { low: 0.011, medium: 0.042, high: 0.167 };
const BACKGROUNDS = [
  "blush pink",
  "pale blue",
  "soft sage green",
  "warm cream",
  "soft lilac",
  "pale teal",
];

function loadEnvLocal() {
  const file = path.join(ROOT, ".env.local");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key]) continue;
    process.env[key] = rawValue.replace(/^["']|["']$/g, "");
  }
}

function parseArgs(argv) {
  const options = { dryRun: false, force: false, only: null, quality: "low" };
  for (const arg of argv) {
    if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--force") options.force = true;
    else if (arg.startsWith("--only=")) options.only = arg.slice(7).split(",").map((s) => s.trim()).filter(Boolean);
    else if (arg.startsWith("--quality=")) options.quality = arg.slice(10);
  }
  if (!COST_PER_IMAGE[options.quality]) {
    throw new Error(`Hindi kilalang quality: ${options.quality}. Pumili sa: ${Object.keys(COST_PER_IMAGE).join(", ")}`);
  }
  return options;
}

/** Pareho ang hash sa IngredientArt para tugma ang background ng fallback. */
function backgroundFor(slug) {
  let hash = 0;
  for (let index = 0; index < slug.length; index += 1) {
    hash = (hash * 31 + slug.charCodeAt(index)) >>> 0;
  }
  return BACKGROUNDS[hash % BACKGROUNDS.length];
}

function promptFor(name, slug) {
  return [
    `Minimal editorial still-life photograph of a single unbranded frosted glass skincare dropper bottle,`,
    `standing on a seamless ${backgroundFor(slug)} surface against a matching soft background.`,
    `Soft diffused studio light from the upper left, gentle natural shadow, premium cosmetic advertising aesthetic,`,
    `square composition, centered, generous negative space.`,
    `Absolutely no text, no letters, no numbers, no logo, no label, no branding anywhere in the image.`,
  ].join(" ");
}

async function main() {
  loadEnvLocal();
  const options = parseArgs(process.argv.slice(2));

  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts/ingredient-catalog.json"), "utf8"));
  const wanted = options.only ? catalog.filter((item) => options.only.includes(item.slug)) : catalog;
  if (!wanted.length) throw new Error("Walang tugmang slug sa --only");

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  const missing = [
    !url && "NEXT_PUBLIC_SUPABASE_URL",
    !serviceKey && "SUPABASE_SERVICE_ROLE_KEY",
    !openaiKey && "OPENAI_API_KEY",
  ].filter(Boolean);

  const supabase = url && serviceKey
    ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    : null;

  let existing = new Map();
  if (supabase) {
    const { data, error } = await supabase.from("ingredient_media").select("slug, image_path");
    if (error) {
      console.error(`Hindi mabasa ang ingredient_media: ${error.message}`);
      console.error("Patakbuhin muna ang supabase/migrations/0017_ingredient_media.sql.");
      process.exitCode = 1;
      return;
    }
    existing = new Map((data ?? []).map((row) => [row.slug, row.image_path]));
  }

  const todo = wanted.filter((item) => options.force || !existing.get(item.slug));
  const estimate = (todo.length * COST_PER_IMAGE[options.quality]).toFixed(2);

  console.log(`Katalogo: ${wanted.length} | gagawin: ${todo.length} | quality: ${options.quality}`);
  console.log(`Tantiyang gastos: $${estimate} (≈ ₱${(Number(estimate) * 58).toFixed(0)})`);

  if (options.dryRun) {
    for (const item of todo) console.log(`  - ${item.slug} (${backgroundFor(item.slug)})`);
    if (missing.length) console.log(`\nKulang na env (kailangan para tumakbo): ${missing.join(", ")}`);
    return;
  }

  if (missing.length) {
    console.error(`\nKulang na env: ${missing.join(", ")}`);
    process.exitCode = 1;
    return;
  }

  const openai = new OpenAI({ apiKey: openaiKey });
  let done = 0;
  let failed = 0;

  for (const item of todo) {
    process.stdout.write(`[${done + failed + 1}/${todo.length}] ${item.slug} … `);
    try {
      const result = await openai.images.generate({
        model: MODEL,
        prompt: promptFor(item.name, item.slug),
        size: "1024x1024",
        quality: options.quality,
        n: 1,
      });

      const base64 = result.data?.[0]?.b64_json;
      if (!base64) throw new Error("walang b64_json sa sagot");

      const objectPath = `${item.slug}.png`;
      const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(objectPath, Buffer.from(base64, "base64"), { contentType: "image/png", upsert: true });
      if (uploadError) throw uploadError;

      const { error: rowError } = await supabase.from("ingredient_media").upsert(
        {
          slug: item.slug,
          ingredient: item.name,
          image_path: objectPath,
          alt: `${item.name} illustration`,
          source: "generated",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "slug" },
      );
      if (rowError) throw rowError;

      done += 1;
      console.log("ok");
    } catch (error) {
      failed += 1;
      console.log(`BIGO — ${error?.message ?? error}`);
    }
  }

  console.log(`\nTapos: ${done} ok, ${failed} bigo. Gastos ≈ $${(done * COST_PER_IMAGE[options.quality]).toFixed(2)}`);
  if (failed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error?.message ?? error);
  process.exitCode = 1;
});
