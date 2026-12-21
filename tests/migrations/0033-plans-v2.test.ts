import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeDb, migration, seedUsers, USER_A, USER_B } from "../helpers/db";

type Plan = {
  plan_code: string;
  credits_total: number;
  price_php_centavos: number;
  is_trial: boolean;
  flags: Record<string, unknown>;
};

describe("0033 — plan v2 at entitlements", () => {
  let db: Awaited<ReturnType<typeof makeDb>>;

  const plan = async (userId: string) =>
    (
      (await db.query(`select public.effective_plan('${userId}') as p`)).rows[0] as { p: Plan }
    ).p;

  beforeAll(async () => {
    db = await makeDb();
    for (const file of [
      "0025_student_ai_ledger.sql",
      "0026_student_ai_payments.sql",
      "0027_student_ai_reserve.sql",
      "0028_student_ai_credit_summary.sql",
      "0029_student_ai_gcash.sql",
      "0030_student_ai_images.sql",
      "0033_student_ai_plans_v2.sql",
    ]) {
      await db.exec(migration(file));
    }
    await seedUsers(db, [USER_A, USER_B]);
  });

  afterAll(async () => {
    await db.close();
  });

  it("Pro v2 ay ₱399 at 1,200 credits, at buo pa rin ang v1", async () => {
    const rows = (
      await db.query(
        `select version, price_php_centavos, credits, feature_flags
           from public.plan_versions where plan_code = 'pro' order by version`,
      )
    ).rows as { version: number; price_php_centavos: number; credits: number; feature_flags: Plan["flags"] }[];

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ version: 1, price_php_centavos: 19900, credits: 600 });
    expect(rows[1]).toMatchObject({ version: 2, price_php_centavos: 39900, credits: 1200 });
    expect(rows[1].feature_flags).toMatchObject({
      max_chars: 32000,
      max_input_tokens: 32768,
      max_output_tokens: 8192,
      report: true,
    });
  });

  it("hinihigpitan pa rin ang plan_versions — update ay hindi pwede", async () => {
    await expect(
      db.exec(`update public.plan_versions set credits = 99999 where plan_code = 'pro'`),
    ).rejects.toThrow(/immutable row/);
  });

  it("bagong order ay ₱399; ang lumang order ay nananatiling ₱199", async () => {
    await db.exec(`select set_config('request.jwt.claim.sub', '${USER_A}', false)`);
    const fresh = (
      (await db.query(`select public.create_gcash_order('pro') as o`)).rows[0] as {
        o: { ok: boolean; order_id: string; amount_php_centavos: number };
      }
    ).o;
    expect(fresh).toMatchObject({ ok: true, amount_php_centavos: 39900 });

    const planCredits = (
      (await db.query(
        `select pv.credits, pv.version
           from public.payment_orders po
           join public.plan_versions pv on pv.id = po.plan_version_id
          where po.id = '${fresh.order_id}'`,
      )).rows[0] as { credits: number; version: number }
    );
    expect(planCredits).toMatchObject({ credits: 1200, version: 2 });

    // Ang lumang order na gawa sa v1 ay hindi nabago.
    await db.exec(`
      insert into public.payment_orders (user_id, plan_version_id, method, status, amount_php_centavos)
      select '${USER_B}', id, 'gcash', 'activated', 19900
      from public.plan_versions where plan_code = 'pro' and version = 1;
    `);
    const legacy = (
      (await db.query(
        `select amount_php_centavos from public.payment_orders where user_id = '${USER_B}'`,
      )).rows[0] as { amount_php_centavos: number }
    ).amount_php_centavos;
    expect(legacy).toBe(19900);
  });

  it("ang existing subscriber ay may dating credits pero bagong limits", async () => {
    await db.exec(`
      insert into public.subscriptions (user_id, plan_version_id, ends_at)
      select '${USER_B}', id, now() + interval '20 days'
      from public.plan_versions where plan_code = 'pro' and version = 1;
    `);

    const current = await plan(USER_B);
    expect(current.plan_code).toBe("pro");
    expect(current.credits_total).toBe(600);
    expect(current.price_php_centavos).toBe(19900);
    expect(current.flags.max_chars).toBe(32000);
  });

  it("trial flags ang ipapatupad kapag walang aktibong plan", async () => {
    await db.exec(`delete from public.subscriptions where user_id = '${USER_B}'`);
    const fallback = await plan(USER_B);
    expect(fallback.plan_code).toBe("trial");
    expect(fallback.is_trial).toBe(true);
    expect(fallback.flags).toMatchObject({ max_chars: 2000, daily_chat_limit: 10, images_per_period: 1 });
  });

  it("isang concurrent request kada account", async () => {
    const value = (
      (await db.query(
        `select value from public.platform_settings where key = 'max_concurrent_requests'`,
      )).rows[0] as { value: number }
    ).value;
    expect(value).toBe(1);
  });
});
