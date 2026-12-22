import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPABASE_SHIM } from "./../helpers/supabase-shim";

const BUNDLE = fs.readFileSync(path.join(process.cwd(), "supabase", "RUN_ALL.sql"), "utf8");

let db: PGlite;

type Row = { plan_code: string; version: number; pdf: boolean; credits: number; price_php_centavos: number };

async function latestPlans() {
  const result = await db.query<Row>(
    `select distinct on (plan_code) plan_code, version,
            coalesce((feature_flags->>'pdf')::boolean, false) as pdf,
            credits, price_php_centavos
       from public.plan_versions
      order by plan_code, version desc`,
  );
  return result.rows;
}

describe("0046 — file analysis sa lahat ng plan", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_SHIM);
    await db.exec(BUNDLE);
  });

  afterAll(async () => {
    await db.close();
  });

  it("may kalakip na file ang apat na plan, kasama ang trial", async () => {
    const plans = await latestPlans();
    expect(plans.map((plan) => plan.plan_code).sort()).toEqual(["basic", "plus", "pro", "trial"]);
    for (const plan of plans) {
      expect(plan.pdf, `${plan.plan_code} v${plan.version}`).toBe(true);
    }
  });

  it("walang binago sa presyo at credits", async () => {
    const plans = await latestPlans();
    const trial = plans.find((plan) => plan.plan_code === "trial");
    const basic = plans.find((plan) => plan.plan_code === "basic");
    const pro = plans.find((plan) => plan.plan_code === "pro");

    expect(trial).toMatchObject({ credits: 30, price_php_centavos: 0 });
    expect(basic).toMatchObject({ credits: 150, price_php_centavos: 4_900 });
    expect(pro).toMatchObject({ credits: 1_200, price_php_centavos: 39_900 });
  });

  it("hindi nadadagdagan ang version kapag inulit", async () => {
    const before = await db.query<{ n: number }>(`select count(*)::int as n from public.plan_versions`);
    const file = path.join(process.cwd(), "supabase", "migrations", "0046_student_ai_files_for_all_plans.sql");
    const sql = fs.readFileSync(file, "utf8");

    await db.exec(sql);
    await db.exec(sql);

    const after = await db.query<{ n: number }>(`select count(*)::int as n from public.plan_versions`);
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });
});
