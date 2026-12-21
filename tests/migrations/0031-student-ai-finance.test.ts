import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, makeDb, migration, seedUsers, USER_A, USER_B } from "../helpers/db";

type Summary = {
  ok: boolean;
  revenue_centavos: number;
  spend_micros: number;
  margin_micros: number;
  orders_activated: number;
  orders_pending: number;
  orders_declined: number;
  credits_granted: number;
  credits_consumed: number;
  credits_outstanding: number;
  active_subscriptions: number;
  active_trials: number;
  failed_jobs: number;
  unknown_usage: number;
  budget_limit_micros: number | null;
  budget_committed_micros: number;
  revenue_series: { day: string; value: number }[];
  spend_series: { day: string; value: number }[];
};

describe("0031 — finance_summary()", () => {
  let db: Awaited<ReturnType<typeof makeDb>>;
  let textRateId: string;

  const summary = (userId: string) =>
    asUser(db, userId, async () => {
      const r = await db.query<{ r: Summary }>("select public.finance_summary(30) as r");
      return r.rows[0].r;
    });

  const createOrder = (plan: string) =>
    asUser(db, USER_B, async () => {
      const r = await db.query<{ r: { order_id: string } }>(
        `select public.create_gcash_order('${plan}') as r`,
      );
      return r.rows[0].r.order_id;
    });

  const submitAndApprove = async (plan: string, ref: string) => {
    const orderId = await createOrder(plan);
    await asUser(db, USER_B, () =>
      db.query(
        `select public.submit_gcash_receipt('${orderId}', '${ref}', '${USER_B}/r.jpg', 'hash-${ref}')`,
      ),
    );
    await asUser(db, USER_A, () =>
      db.query(`select public.review_gcash_order('${orderId}', 'approve', null, null)`),
    );
    return orderId;
  };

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
    ]) {
      await db.exec(migration(file));
    }
    await seedUsers(db, [USER_A, USER_B]);
    await db.exec(`update public.profiles set is_admin = true where id = '${USER_A}'`);

    textRateId = (
      (await db.query(`select id from public.model_rates where kind = 'text'`)).rows[0] as { id: string }
    ).id;
  });

  afterAll(async () => {
    await db.close();
  });

  it("admin lang ang makakabasa", async () => {
    await expect(summary(USER_B)).rejects.toThrow(/admin only/i);
  });

  it("zero ang lahat sa simula", async () => {
    const s = await summary(USER_A);
    expect(s.revenue_centavos).toBe(0);
    expect(s.spend_micros).toBe(0);
    expect(s.margin_micros).toBe(0);
    expect(s.orders_pending).toBe(0);
    expect(s.credits_outstanding).toBe(0);
  });

  it("pending ang order bago ang approval", async () => {
    const orderId = await createOrder("basic");
    await asUser(db, USER_B, () =>
      db.query(
        `select public.submit_gcash_receipt('${orderId}', 'REF-PENDING', '${USER_B}/p.jpg', 'hash-pending')`,
      ),
    );

    const s = await summary(USER_A);
    expect(s.orders_pending).toBe(1);
    expect(s.revenue_centavos).toBe(0);
  });

  it("kita, credits at subscription pagkatapos ng approval", async () => {
    await submitAndApprove("basic", "REF-APPROVED");

    const s = await summary(USER_A);
    expect(s.orders_activated).toBe(1);
    expect(s.revenue_centavos).toBe(4900);
    expect(s.active_subscriptions).toBe(1);
    expect(s.credits_granted).toBe(150);
    expect(s.credits_outstanding).toBe(150);
    expect(s.margin_micros).toBe(4900 * 10000);
    expect(s.revenue_series.length).toBe(1);
    expect(s.revenue_series[0].value).toBe(4900);
  });

  it("gastos at pagkonsumo pagkatapos ng chat", async () => {
    const r = (
      (await db.query(
        `select public.reserve_credits('${USER_B}', '${textRateId}', 1000, 500, 'fin-1') as r`,
      )).rows[0] as { r: { usage_id: string; cap_php_micros: number } }
    ).r;

    await db.exec(`select public.settle_credits('${r.usage_id}', 400, 200, 'prov-fin')`);

    const s = await summary(USER_A);
    expect(s.spend_micros).toBeGreaterThan(0);
    expect(s.spend_micros).toBeLessThanOrEqual(r.cap_php_micros);
    expect(s.credits_consumed).toBe(1);
    expect(s.credits_outstanding).toBe(149);
    expect(s.margin_micros).toBe(4900 * 10000 - s.spend_micros);
    expect(s.spend_series.length).toBe(1);
  });

  it("hindi binibilang ang declined na order sa kita", async () => {
    const orderId = await createOrder("plus");
    await asUser(db, USER_B, () =>
      db.query(
        `select public.submit_gcash_receipt('${orderId}', 'REF-DECLINED', '${USER_B}/d.jpg', 'hash-declined')`,
      ),
    );
    await asUser(db, USER_A, () =>
      db.query(`select public.review_gcash_order('${orderId}', 'decline', null, 'no payment')`),
    );

    const s = await summary(USER_A);
    expect(s.orders_declined).toBe(1);
    expect(s.revenue_centavos).toBe(4900);
  });

  it("nakikita ang budget at ang natitirang trial", async () => {
    await asUser(db, USER_B, () => db.query("select public.claim_trial_credits()"));

    const s = await summary(USER_A);
    expect(s.budget_limit_micros).toBe(2000000000);
    expect(s.budget_committed_micros).toBeGreaterThan(0);
    expect(s.active_trials).toBe(1);
  });

  it("binibilang ang failed jobs at unknown usage", async () => {
    await db.exec(`
      insert into public.jobs (job_key, kind, state) values ('job-1', 'email', 'failed');
      insert into public.usage_requests (user_id, model_rate_id, kind, status, reserved_units, cap_php_micros, idempotency_key)
      values ('${USER_B}', '${textRateId}', 'text', 'unknown', 1, 1000, 'unknown-1');
    `);

    const s = await summary(USER_A);
    expect(s.failed_jobs).toBe(1);
    expect(s.unknown_usage).toBe(1);
  });
});
