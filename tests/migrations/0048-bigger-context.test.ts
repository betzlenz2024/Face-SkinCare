import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPABASE_SHIM } from "./../helpers/supabase-shim";

const BUNDLE = fs.readFileSync(path.join(process.cwd(), "supabase", "RUN_ALL.sql"), "utf8");
const FILE = path.join(process.cwd(), "supabase", "migrations", "0048_student_ai_bigger_context.sql");

let db: PGlite;

async function latest(plan: string) {
  const result = await db.query<{ version: number; credits: number; price_php_centavos: number; feature_flags: Record<string, unknown> }>(
    `select version, credits, price_php_centavos, feature_flags
       from public.plan_versions where plan_code = $1 order by version desc limit 1`,
    [plan],
  );
  return result.rows[0];
}

describe("0048 — mas malaking input at output", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_SHIM);
    await db.exec(BUNDLE);
  });

  afterAll(async () => {
    await db.close();
  });

  it("64,000 input at 8,192 output sa lahat ng plan", async () => {
    for (const plan of ["trial", "basic", "plus", "pro"]) {
      const flags = (await latest(plan)).feature_flags;
      expect(flags.max_input_tokens, plan).toBe(65_536);
      expect(flags.max_output_tokens, plan).toBe(8_192);
    }
  });

  it("hindi ginagalaw ang message characters", async () => {
    for (const plan of ["trial", "basic", "plus", "pro"]) {
      expect((await latest(plan)).feature_flags.max_chars, plan).toBe(32_000);
    }
  });

  it("walang binago sa presyo at credits", async () => {
    expect(await latest("trial")).toMatchObject({ credits: 30, price_php_centavos: 0 });
    expect(await latest("basic")).toMatchObject({ credits: 150, price_php_centavos: 4_900 });
    expect(await latest("plus")).toMatchObject({ credits: 300, price_php_centavos: 9_900 });
    expect(await latest("pro")).toMatchObject({ credits: 1_200, price_php_centavos: 39_900 });
  });

  it("napanatili ang dating flags", async () => {
    expect((await latest("pro")).feature_flags).toMatchObject({ reasoning: true, report: true });
    expect((await latest("trial")).feature_flags).toMatchObject({ images_per_period: 1 });
    expect((await latest("trial")).feature_flags.daily_chat_limit ?? null).toBeNull();
  });

  it("hindi nadadagdagan ang version kapag inulit", async () => {
    const before = await db.query<{ n: number }>(`select count(*)::int as n from public.plan_versions`);
    const sql = fs.readFileSync(FILE, "utf8");

    await db.exec(sql);
    await db.exec(sql);

    const after = await db.query<{ n: number }>(`select count(*)::int as n from public.plan_versions`);
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });
});
