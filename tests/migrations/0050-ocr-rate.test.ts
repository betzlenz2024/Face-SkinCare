import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPABASE_SHIM } from "./../helpers/supabase-shim";

const BUNDLE = fs.readFileSync(path.join(process.cwd(), "supabase", "RUN_ALL.sql"), "utf8");

let db: PGlite;

describe("0050 — rate ng OCR", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_SHIM);
    await db.exec(BUNDLE);
  });

  afterAll(async () => {
    await db.close();
  });

  it("may rate ang bawat vision provider", async () => {
    const rows = await db.query<{ provider: string; model: string }>(
      `select provider, model from public.model_rates
        where model in ('google/gemini-2.5-flash', 'gpt-4o-mini', 'qwen/qwen3.8-27b')
        order by provider`,
    );
    const providers = rows.rows.map((row) => row.provider);
    expect(providers).toContain("openrouter");
    expect(providers).toContain("openai");
    expect(providers).toContain("groq");
  });

  it("2,048 ang max output ng vision model", async () => {
    const row = await db.query<{ max_output_tokens: number }>(
      `select max_output_tokens from public.model_rates
        where provider = 'openrouter' and model = 'google/gemini-2.5-flash'
        order by version desc limit 1`,
    );
    expect(Number(row.rows[0].max_output_tokens)).toBe(2_048);
  });

  it("idempotent — hindi dumadami ang row kapag inulit", async () => {
    const before = await db.query<{ count: string }>(`select count(*)::text from public.model_rates`);
    await db.exec(
      fs.readFileSync(
        path.join(process.cwd(), "supabase", "migrations", "0050_student_ai_ocr_rate.sql"),
        "utf8",
      ),
    );
    const after = await db.query<{ count: string }>(`select count(*)::text from public.model_rates`);
    expect(after.rows[0].count).toBe(before.rows[0].count);
  });

  it("may rate ang tamang Groq vision model", async () => {
    const row = await db.query<{ input_usd_per_mtok: string; output_usd_per_mtok: string }>(
      `select input_usd_per_mtok::text, output_usd_per_mtok::text from public.model_rates
        where provider = 'groq' and model = 'qwen/qwen3.8-27b'`,
    );
    expect(row.rows).toHaveLength(1);
    expect(Number(row.rows[0].input_usd_per_mtok)).toBe(0.8);
    expect(Number(row.rows[0].output_usd_per_mtok)).toBe(4);
  });

  it("token ang binabayaran, hindi image generation", async () => {
    const row = await db.query<{ kind: string }>(
      `select kind from public.model_rates where provider = 'openrouter' and model = 'google/gemini-2.5-flash'`,
    );
    expect(row.rows[0].kind).toBe("text");
  });
});
