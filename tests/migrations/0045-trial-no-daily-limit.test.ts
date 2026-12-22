import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPABASE_SHIM } from "./../helpers/supabase-shim";

const BUNDLE = fs.readFileSync(path.join(process.cwd(), "supabase", "RUN_ALL.sql"), "utf8");

type Flags = {
  daily_chat_limit?: number | null;
  images_per_period?: number | null;
  max_chars: number;
};

let db: PGlite;

async function latest(planCode: string) {
  const row = await db.query<{
    version: number;
    price_php_centavos: number;
    credits: number;
    ttl_days: number;
    feature_flags: Flags;
  }>(
    `select version, price_php_centavos, credits, ttl_days, feature_flags
       from public.plan_versions where plan_code = $1 order by version desc limit 1`,
    [planCode],
  );
  return row.rows[0];
}

describe("0045 — walang daily cap ang trial", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_SHIM);
    await db.exec(BUNDLE);
  });

  afterAll(async () => {
    await db.close();
  });

  it("walang daily_chat_limit ang pinakabagong trial", async () => {
    const trial = await latest("trial");
    expect(trial.feature_flags.daily_chat_limit ?? null).toBeNull();
  });

  it("hindi nagbago ang 30 credits, libre, at 7 araw", async () => {
    const trial = await latest("trial");
    expect(trial.price_php_centavos).toBe(0);
    expect(trial.credits).toBe(30);
    expect(trial.ttl_days).toBe(7);
  });

  it("nananatili ang ibang limitasyon ng trial", async () => {
    const trial = await latest("trial");
    expect(trial.feature_flags.images_per_period).toBe(1);
    expect(trial.feature_flags.max_chars).toBe(32_000);
  });

  it("hindi ginagalaw ang lumang version na may 10 kada araw", async () => {
    const row = await db.query<{ feature_flags: Flags }>(
      `select feature_flags from public.plan_versions where plan_code = 'trial' and version = 3`,
    );
    expect(row.rows[0].feature_flags.daily_chat_limit).toBe(10);
  });

  it("walang daily cap din ang mga bayad na plan", async () => {
    for (const code of ["basic", "plus", "pro"]) {
      const plan = await latest(code);
      expect(plan.feature_flags.daily_chat_limit ?? null).toBeNull();
    }
  });
});
