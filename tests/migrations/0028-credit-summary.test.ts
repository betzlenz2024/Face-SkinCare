import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, makeDb, migration, seedUsers, USER_A, USER_B } from "../helpers/db";

type Summary = {
  ok: boolean;
  available: number;
  plan_code: string | null;
  plan_credits: number | null;
  is_trial: boolean;
  expires_at: string | null;
};

describe("0028 — credit_summary()", () => {
  let db: Awaited<ReturnType<typeof makeDb>>;
  let rateId: string;

  const summary = (userId: string) =>
    asUser(db, userId, async () => {
      const r = await db.query<{ r: Summary }>("select public.credit_summary() as r");
      return r.rows[0].r;
    });

  beforeAll(async () => {
    db = await makeDb();
    await db.exec(migration("0025_student_ai_ledger.sql"));
    await db.exec(migration("0026_student_ai_payments.sql"));
    await db.exec(migration("0027_student_ai_reserve.sql"));
    await db.exec(migration("0028_student_ai_credit_summary.sql"));
    await seedUsers(db, [USER_A, USER_B]);

    rateId = (
      (await db.query(`select id from public.model_rates where model = 'gpt-4o-mini'`)).rows[0] as { id: string }
    ).id;
  });

  afterAll(async () => {
    await db.close();
  });

  it("bago mag-claim: walang credits, walang plan", async () => {
    const s = await summary(USER_A);
    expect(s).toMatchObject({ ok: true, available: 0, plan_code: null, is_trial: false });
  });

  it("pagkatapos ng trial claim: 30 credits, trial", async () => {
    await asUser(db, USER_A, () => db.query("select public.claim_trial_credits()"));

    const s = await summary(USER_A);
    expect(s.available).toBe(30);
    expect(s.plan_code).toBe("trial");
    expect(s.plan_credits).toBe(30);
    expect(s.is_trial).toBe(true);
    expect(s.expires_at).not.toBeNull();
  });

  it("bumababa ang available pagkatapos ng reserve", async () => {
    const r = (
      (await db.query(
        `select public.reserve_credits('${USER_A}', '${rateId}', 1000, 500, 'summary-1') as r`,
      )).rows[0] as { r: { usage_id: string } }
    ).r;

    expect((await summary(USER_A)).available).toBe(29);

    await db.exec(`select public.release_credits('${r.usage_id}', 'test')`);
    expect((await summary(USER_A)).available).toBe(30);
  });

  it("aktibong subscription ang mas mataas na priority kaysa trial", async () => {
    await db.exec(`
      insert into public.subscriptions (user_id, plan_version_id, ends_at)
      select '${USER_A}', id, now() + interval '30 days'
      from public.plan_versions where plan_code = 'plus'
    `);

    const s = await summary(USER_A);
    expect(s.plan_code).toBe("plus");
    expect(s.is_trial).toBe(false);
  });

  it("hindi nakikita ang credits ng ibang user", async () => {
    const s = await summary(USER_B);
    expect(s.available).toBe(0);
    expect(s.plan_code).toBeNull();
  });

  it("walang user = hindi ok", async () => {
    const r = await db.query<{ r: { ok: boolean } }>("select public.credit_summary() as r");
    expect(r.rows[0].r.ok).toBe(false);
  });
});
