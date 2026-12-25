import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPABASE_SHIM } from "./../helpers/supabase-shim";

const BUNDLE = fs.readFileSync(path.join(process.cwd(), "supabase", "RUN_ALL.sql"), "utf8");

let db: PGlite;

describe("0052 — Antseed rate card", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_SHIM);
    await db.exec(BUNDLE);
  });

  afterAll(async () => {
    await db.close();
  });

  it("may text rate ang DeepSeek V4.1 Flash", async () => {
    const row = await db.query<{ kind: string; input_usd_per_mtok: string; output_usd_per_mtok: string }>(
      `select kind, input_usd_per_mtok::text, output_usd_per_mtok::text
         from public.model_rates
        where provider = 'antseed' and model = 'deepseek-v4.1-flash'`,
    );

    expect(row.rows).toHaveLength(1);
    expect(row.rows[0].kind).toBe("text");
    expect(Number(row.rows[0].input_usd_per_mtok)).toBe(0.098);
    expect(Number(row.rows[0].output_usd_per_mtok)).toBe(0.294);
  });

  it("may image rate ang GPT Image 2", async () => {
    const row = await db.query<{ kind: string; image_usd_max: string }>(
      `select kind, image_usd_max::text
         from public.model_rates
        where provider = 'antseed' and model = 'gpt-image-2'`,
    );

    expect(row.rows).toHaveLength(1);
    expect(row.rows[0].kind).toBe("image");
    expect(Number(row.rows[0].image_usd_max)).toBe(0.04);
  });

  it("₱0.10 kada credit, 25% buffer — gaya ng ibang provider", async () => {
    const row = await db.query<{ usd_to_php: string; buffer_ratio: string; php_per_credit_micros: string }>(
      `select usd_to_php::text, buffer_ratio::text, php_per_credit_micros::text
         from public.model_rates
        where provider = 'antseed'`,
    );

    expect(row.rows).toHaveLength(2);
    for (const rate of row.rows) {
      expect(Number(rate.usd_to_php)).toBe(60);
      expect(Number(rate.buffer_ratio)).toBe(0.25);
      expect(Number(rate.php_per_credit_micros)).toBe(100_000);
    }
  });
});
