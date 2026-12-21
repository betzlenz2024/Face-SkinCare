import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asUser, makeDb, migration, seedUsers, USER_A, USER_B } from "../helpers/db";

type Settle = {
  ok: boolean;
  actual_units?: number;
  actual_php_micros?: number;
  variance_units?: number;
};

describe("0034 — totoong gastos at proteksyon", () => {
  let db: Awaited<ReturnType<typeof makeDb>>;
  let rateId: string;
  let lotId: string;

  const reserve = async (key: string, input = 1000, output = 3000) =>
    (
      (await db.query(
        `select public.reserve_credits('${USER_A}', '${rateId}', ${input}, ${output}, '${key}') as r`,
      )).rows[0] as { r: { ok: boolean; usage_id: string; reserved_units: number } }
    ).r;

  const settle = async (usageId: string, usdMicros: number) =>
    (
      (await db.query(
        `select public.settle_credits_usd('${usageId}', ${usdMicros}, 1000, 3000, 2, 'req_1', 'provider_reported') as r`,
      )).rows[0] as { r: Settle }
    ).r;

  const balance = async () =>
    (
      (await db.query(
        `select coalesce(sum(units),0) as b from public.credit_entries where lot_id = '${lotId}'`,
      )).rows[0] as { b: number }
    ).b;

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
      "0034_student_ai_accounting.sql",
    ]) {
      await db.exec(migration(file));
    }
    await seedUsers(db, [USER_A, USER_B]);

    rateId = (
      (await db.query(
        `select id from public.model_rates
          where provider = 'openrouter' and model = 'deepseek/deepseek-v4.1-flash-1017'`,
      )).rows[0] as { id: string }
    ).id;
  });

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    await db.exec(`
      delete from public.budget_entries;
      delete from public.budget_periods;
      delete from public.audit_events;
      delete from public.usage_requests;
      delete from public.credit_entries;
      delete from public.credit_lots;
      delete from public.trial_grants;

      insert into public.trial_grants (user_id, campaign_id, plan_version_id, expires_at)
      select '${USER_A}', c.id, pv.id, now() + interval '30 days'
        from public.trial_campaigns c,
             (select id from public.plan_versions
               where plan_code = 'trial' order by version desc limit 1) pv
       where c.active
       limit 1;

      insert into public.credit_lots (user_id, trial_grant_id, granted, expires_at)
      select '${USER_A}', id, 100, now() + interval '30 days'
        from public.trial_grants where user_id = '${USER_A}';
    `);
    lotId = (
      (await db.query(`select id from public.credit_lots where user_id = '${USER_A}'`)).rows[0] as {
        id: string;
      }
    ).id;
    await db.exec(`
      insert into public.credit_entries (lot_id, kind, units, idempotency_key)
      values ('${lotId}', 'grant', 100, 'grant:${lotId}');

      insert into public.platform_settings (key, value) values ('ai_paused', 'false'::jsonb)
      on conflict (key) do update set value = 'false'::jsonb;
    `);
  });

  it("halimbawa ng spec: 1,000 in + 3,000 out = 1 credit", async () => {
    const held = await reserve("k1");
    const result = await settle(held.usage_id, 806);

    // USD 0.000806 × 60 × 1.25 = ₱0.06045 → 1 credit
    expect(result.ok).toBe(true);
    expect(result.actual_units).toBe(1);
    expect(result.actual_php_micros).toBe(60450);
    expect(result.variance_units).toBe(0);
    expect(await balance()).toBe(99);
  });

  it("hindi bumababa sa zero ang balance", async () => {
    const held = await reserve("k2");
    // USD 10 → ₱750 → 7,500 credits, pero 100 lang ang laman.
    const result = await settle(held.usage_id, 10_000_000);
    expect(result.actual_units).toBe(100);
    expect(await balance()).toBe(0);
  });

  it("lumampas sa hold: may variance at naka-pause ang AI", async () => {
    const held = await reserve("k3", 10, 10);
    const result = await settle(held.usage_id, 5_000_000);

    expect(result.variance_units).toBeGreaterThan(0);
    const paused = (
      (await db.query(`select value from public.platform_settings where key = 'ai_paused'`)).rows[0] as {
        value: boolean;
      }
    ).value;
    expect(paused).toBe(true);

    const audit = (
      (await db.query(`select count(*)::int as n from public.audit_events where action = 'credit_variance'`))
        .rows[0] as { n: number }
    ).n;
    expect(audit).toBe(1);
  });

  it("hindi tiyak ang usage: nananatiling unknown, hindi libre", async () => {
    const held = await reserve("k4");
    const before = await balance();
    await db.exec(`select public.mark_usage_unknown('${held.usage_id}', 'timeout')`);

    const row = (
      (await db.query(
        `select status, usage_source, actual_php_micros from public.usage_requests where id = '${held.usage_id}'`,
      )).rows[0] as { status: string; usage_source: string; actual_php_micros: number }
    );
    expect(row.status).toBe("unknown");
    expect(row.usage_source).toBe("unknown");
    // Nananatiling naka-hold ang credits; hindi ito ibinalik.
    expect(await balance()).toBe(before);
  });

  it("hindi pwedeng tawagan ng authenticated ang money RPCs", async () => {
    await expect(
      asUser(db, USER_A, async () =>
        db.query(`select public.reserve_credits('${USER_A}', '${rateId}', 10, 10, 'hack')`),
      ),
    ).rejects.toThrow(/permission denied/i);

    await expect(
      asUser(db, USER_A, async () =>
        db.query(`select public.settle_credits_usd(gen_random_uuid(), 1, 1, 1, 1, 'x', 'provider_reported')`),
      ),
    ).rejects.toThrow(/permission denied/i);

    await expect(
      asUser(db, USER_A, async () => db.query(`select public.claim_trial_credits()`)),
    ).rejects.toThrow(/permission denied/i);
  });

  it("service role lang ang makakapag-grant ng trial", async () => {
    const first = (
      (await db.query(`select public.grant_trial_for('${USER_B}') as r`)).rows[0] as {
        r: { ok: boolean; credits?: number };
      }
    ).r;
    expect(first.ok).toBe(true);
    expect(first.credits).toBe(30);

    const second = (
      (await db.query(`select public.grant_trial_for('${USER_B}') as r`)).rows[0] as {
        r: { ok: boolean; reason?: string };
      }
    ).r;
    expect(second).toMatchObject({ ok: false, reason: "already_claimed" });
  });
});
