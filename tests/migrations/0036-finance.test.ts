import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeDb, migration, seedUsers, USER_A } from "../helpers/db";

describe("0036 — finance summary", () => {
  let db: Awaited<ReturnType<typeof makeDb>>;

  beforeAll(async () => {
    db = await makeDb();
    for (const file of [
      "0025_student_ai_ledger.sql",
      "0026_student_ai_payments.sql",
      "0027_student_ai_reserve.sql",
      "0028_student_ai_credit_summary.sql",
      "0029_student_ai_gcash.sql",
      "0030_student_ai_images.sql",
      "0031_student_ai_finance.sql",
      "0033_student_ai_plans_v2.sql",
      "0034_student_ai_accounting.sql",
      "0036_student_ai_finance_v2.sql",
    ]) {
      await db.exec(migration(file));
    }
    await seedUsers(db, [USER_A]);
    await db.exec(`
      update public.profiles set is_admin = true where id = '${USER_A}';

      insert into public.payment_orders (user_id, plan_version_id, method, status, amount_php_centavos)
      select '${USER_A}', id, 'gcash', 'activated', 39900
        from public.plan_versions where plan_code = 'pro' and version = 2;

      insert into public.payment_orders (user_id, plan_version_id, method, status, amount_php_centavos)
      select '${USER_A}', id, 'gcash', 'activated', 4900
        from public.plan_versions where plan_code = 'basic' and version = 2;

      select set_config('request.jwt.claim.sub', '${USER_A}', false);
    `);
  });

  afterAll(async () => {
    await db.close();
  });

  it("may kita kada plan at kada paraan", async () => {
    const summary = (
      (await db.query(`select public.finance_summary(30) as s`)).rows[0] as {
        s: {
          ok: boolean;
          revenue_centavos: number;
          revenue_gcash_centavos: number;
          revenue_gooddollar_centavos: number;
          revenue_by_plan: { plan_code: string; centavos: number }[];
          unknown_usage: number;
          budget_limit_micros: number | null;
        };
      }
    ).s;

    expect(summary.ok).toBe(true);
    expect(summary.revenue_centavos).toBe(44800);
    expect(summary.revenue_gcash_centavos).toBe(44800);
    expect(summary.revenue_gooddollar_centavos).toBe(0);
    expect(summary.revenue_by_plan.map((p) => p.plan_code).sort()).toEqual(["basic", "pro"]);
    expect(summary.revenue_by_plan.find((p) => p.plan_code === "pro")?.centavos).toBe(39900);
    // Mga dating key na inaasahan ng page.
    expect(summary.unknown_usage).toBe(0);
    expect(summary.budget_limit_micros).not.toBeUndefined();
  });

  it("hindi ito tumatakbo para sa hindi admin", async () => {
    await db.exec(`update public.profiles set is_admin = false where id = '${USER_A}'`);
    await expect(db.query(`select public.finance_summary(30)`)).rejects.toThrow(/admin only/);
    await db.exec(`update public.profiles set is_admin = true where id = '${USER_A}'`);
  });
});
