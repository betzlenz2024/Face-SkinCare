import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, makeDb, migration, seedUsers, USER_A, USER_B } from "../helpers/db";

describe("0025 — plans, trial, subscriptions at credit ledger", () => {
  let db: Awaited<ReturnType<typeof makeDb>>;
  let trialPlanId: string;
  let basicPlanId: string;

  beforeAll(async () => {
    db = await makeDb();
    await db.exec(migration("0025_student_ai_ledger.sql"));
    await seedUsers(db, [USER_A, USER_B]);

    const plans = await db.query(
      `select id, plan_code from public.plan_versions where version = 1`,
    );
    trialPlanId = (plans.rows.find((r) => (r as { plan_code: string }).plan_code === "trial") as { id: string }).id;
    basicPlanId = (plans.rows.find((r) => (r as { plan_code: string }).plan_code === "basic") as { id: string }).id;
  });

  afterAll(async () => {
    await db.close();
  });

  it("naka-seed ang apat na plan; 7 araw at 30 credits ang trial", async () => {
    const { rows } = await db.query(
      `select plan_code, price_php_centavos, credits, ttl_days from public.plan_versions order by plan_code`,
    );
    expect(rows).toEqual([
      { plan_code: "basic", price_php_centavos: 4900, credits: 150, ttl_days: 30 },
      { plan_code: "plus", price_php_centavos: 9900, credits: 300, ttl_days: 30 },
      { plan_code: "pro", price_php_centavos: 19900, credits: 600, ttl_days: 30 },
      { plan_code: "trial", price_php_centavos: 0, credits: 30, ttl_days: 7 },
    ]);
  });

  it("isang trial kada account", async () => {
    await db.exec(`
      insert into public.trial_grants (user_id, campaign_id, plan_version_id, expires_at)
      values ('${USER_A}', 'pilot-2026', '${trialPlanId}', now() + interval '7 days');
    `);
    await expect(
      db.exec(`
        insert into public.trial_grants (user_id, campaign_id, plan_version_id, expires_at)
        values ('${USER_A}', 'pilot-2026', '${trialPlanId}', now() + interval '7 days');
      `),
    ).rejects.toThrow(/duplicate key|unique/i);
  });

  it("isang active na subscription kada user", async () => {
    await db.exec(`
      insert into public.subscriptions (user_id, plan_version_id, ends_at)
      values ('${USER_B}', '${basicPlanId}', now() + interval '30 days');
    `);
    await expect(
      db.exec(`
        insert into public.subscriptions (user_id, plan_version_id, ends_at)
        values ('${USER_B}', '${basicPlanId}', now() + interval '60 days');
      `),
    ).rejects.toThrow(/duplicate key|unique/i);

    // Ang queued renewal ay pinapayagan.
    await db.exec(`
      insert into public.subscriptions (user_id, plan_version_id, ends_at, status)
      values ('${USER_B}', '${basicPlanId}', now() + interval '60 days', 'queued');
    `);
  });

  it("kailangan ng eksaktong isang pinagmulan ang credit lot", async () => {
    const trial = await db.query(
      `select id from public.trial_grants where user_id = '${USER_A}'`,
    );
    const trialId = (trial.rows[0] as { id: string }).id;

    await expect(
      db.exec(`
        insert into public.credit_lots (user_id, granted, expires_at)
        values ('${USER_A}', 30, now() + interval '7 days');
      `),
    ).rejects.toThrow(/check constraint/i);

    await db.exec(`
      insert into public.credit_lots (user_id, trial_grant_id, granted, expires_at)
      values ('${USER_A}', '${trialId}', 30, now() + interval '7 days');
    `);
  });

  it("hindi maaaring i-update ang ledger history", async () => {
    const lots = await db.query(`select id from public.credit_lots where user_id = '${USER_A}'`);
    const lotId = (lots.rows[0] as { id: string }).id;
    await db.exec(`
      insert into public.credit_entries (lot_id, kind, units, idempotency_key)
      values ('${lotId}', 'grant', 30, 'grant-${USER_A}');
    `);
    await expect(
      db.exec(`update public.credit_entries set units = 999 where lot_id = '${lotId}'`),
    ).rejects.toThrow(/immutable/i);
  });

  it("hindi maaaring i-update ang plan version", async () => {
    await expect(
      db.exec(`update public.plan_versions set price_php_centavos = 1 where id = '${basicPlanId}'`),
    ).rejects.toThrow(/immutable/i);
  });

  it("nakikita ng user ang sariling lot, hindi ang iba", async () => {
    const lots = await db.query(`select id from public.credit_lots where user_id = '${USER_A}'`);
    const lotId = (lots.rows[0] as { id: string }).id;

    const own = await asUser(db, USER_A, () =>
      db.query(`select id from public.credit_lots where id = '${lotId}'`),
    );
    expect(own.rows).toHaveLength(1);

    const others = await asUser(db, USER_B, () =>
      db.query(`select id from public.credit_lots where id = '${lotId}'`),
    );
    expect(others.rows).toHaveLength(0);
  });

  it("hindi makakapagsulat ang user sa ledger", async () => {
    const lots = await db.query(`select id from public.credit_lots where user_id = '${USER_A}'`);
    const lotId = (lots.rows[0] as { id: string }).id;

    await expect(
      asUser(db, USER_A, () =>
        db.exec(`insert into public.credit_entries (lot_id, kind, units) values ('${lotId}', 'adjust', 1000)`),
      ),
    ).rejects.toThrow(/permission denied|row-level security/i);
  });
});
