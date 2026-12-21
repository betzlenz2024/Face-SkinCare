import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeDb, migration, seedUsers, USER_A } from "../helpers/db";

const BASE = [
  "0025_student_ai_ledger.sql",
  "0026_student_ai_payments.sql",
  "0027_student_ai_reserve.sql",
  "0028_student_ai_credit_summary.sql",
  "0029_student_ai_gcash.sql",
  "0030_student_ai_images.sql",
  "0031_student_ai_finance.sql",
  "0032_student_ai_restore_chat.sql",
];

const NEW = [
  "0033_student_ai_plans_v2.sql",
  "0034_student_ai_accounting.sql",
  "0035_student_ai_gooddollar.sql",
  "0036_student_ai_finance_v2.sql",
];

describe("upgrade path — lumang DB na may Pro v1", () => {
  let db: Awaited<ReturnType<typeof makeDb>>;

  beforeAll(async () => {
    db = await makeDb();
    for (const file of BASE) await db.exec(migration(file));
    await seedUsers(db, [USER_A]);

    // Existing Pro subscriber sa v1, may 600 credits at bayad na order.
    await db.exec(`
      insert into public.payment_orders (user_id, plan_version_id, method, status, amount_php_centavos)
      select '${USER_A}', id, 'gcash', 'activated', 19900
        from public.plan_versions where plan_code = 'pro' and version = 1;

      insert into public.subscriptions (user_id, plan_version_id, payment_order_id, ends_at)
      select '${USER_A}', id, (select id from public.payment_orders where user_id = '${USER_A}'),
             now() + interval '20 days'
        from public.plan_versions where plan_code = 'pro' and version = 1;

      insert into public.credit_lots (user_id, subscription_id, granted, expires_at)
      select '${USER_A}', id, 600, now() + interval '20 days'
        from public.subscriptions where user_id = '${USER_A}';

      insert into public.credit_entries (lot_id, kind, units, idempotency_key)
      select id, 'grant', 600, 'sub-grant:' || id
        from public.credit_lots where user_id = '${USER_A}';
    `);

    for (const file of NEW) await db.exec(migration(file));
  });

  afterAll(async () => {
    await db.close();
  });

  it("hindi nawala ang data at hindi nabago ang bayad", async () => {
    const order = (
      (await db.query(`select amount_php_centavos, status from public.payment_orders`)).rows[0] as {
        amount_php_centavos: number;
        status: string;
      }
    );
    expect(order).toEqual({ amount_php_centavos: 19900, status: "activated" });

    const sub = (
      (await db.query(
        `select pv.version from public.subscriptions s
           join public.plan_versions pv on pv.id = s.plan_version_id`,
      )).rows[0] as { version: number }
    );
    expect(sub.version).toBe(1);
  });

  it("dating 600 credits pa rin, pero bagong limits", async () => {
    const plan = (
      (await db.query(`select public.effective_plan('${USER_A}') as p`)).rows[0] as {
        p: { plan_code: string; credits_total: number; flags: { max_chars: number } };
      }
    ).p;
    expect(plan.plan_code).toBe("pro");
    expect(plan.credits_total).toBe(600);
    expect(plan.flags.max_chars).toBe(32000);
  });

  it("available credits ay hindi nagbago", async () => {
    const available = (
      (await db.query(
        `select coalesce(sum(e.units),0)::int as a
           from public.credit_lots l left join public.credit_entries e on e.lot_id = l.id
          where l.user_id = '${USER_A}'`,
      )).rows[0] as { a: number }
    ).a;
    expect(available).toBe(600);
  });

  it("ang susunod na order ay ₱399 na", async () => {
    await db.exec(`select set_config('request.jwt.claim.sub', '${USER_A}', false)`);
    const result = (
      (await db.query(`select public.create_gcash_order('pro') as o`)).rows[0] as {
        o: { ok: boolean; reused: boolean; amount_php_centavos: number };
      }
    ).o;
    // May pending order na? Kung wala, bagong ₱399.
    expect(result.ok).toBe(true);
    expect(result.amount_php_centavos).toBe(39900);
  });
});
