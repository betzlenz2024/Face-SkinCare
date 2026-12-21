import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asUser, makeDb, migration, seedUsers, USER_A } from "../helpers/db";

type Result = {
  ok: boolean;
  reason?: string;
  usage_id?: string;
  reserved_units?: number;
  cap_php_micros?: number;
  actual_units?: number;
  required_units?: number;
  replay?: boolean;
};

describe("0030 — image generation sa parehong reservation", () => {
  let db: Awaited<ReturnType<typeof makeDb>>;
  let imageRateId: string;
  let textRateId: string;
  let lotId: string;

  const reserveImage = (key: string, images = 1) =>
    asUser(db, USER_A, async () => {
      const r = await db.query<{ r: Result }>(
        `select public.reserve_image_credits('${USER_A}', '${imageRateId}', ${images}, '${key}') as r`,
      );
      return r.rows[0].r;
    });

  const available = async () =>
    ((await db.query(`select public.lot_available('${lotId}') as a`)).rows[0] as { a: number }).a;

  beforeAll(async () => {
    db = await makeDb();
    await db.exec(migration("0025_student_ai_ledger.sql"));
    await db.exec(migration("0026_student_ai_payments.sql"));
    await db.exec(migration("0027_student_ai_reserve.sql"));
    await db.exec(migration("0028_student_ai_credit_summary.sql"));
    await db.exec(migration("0030_student_ai_images.sql"));
    await seedUsers(db, [USER_A]);

    imageRateId = (
      (await db.query(`select id from public.model_rates where kind = 'image'`)).rows[0] as { id: string }
    ).id;
    textRateId = (
      (await db.query(`select id from public.model_rates where kind = 'text'`)).rows[0] as { id: string }
    ).id;
  });

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    await db.exec(`
      delete from public.usage_requests;
      delete from public.credit_entries;
      delete from public.credit_lots;
      delete from public.trial_grants;
      delete from public.budget_entries;
      delete from public.budget_periods;

      update public.platform_settings
      set value = '2000000000'::jsonb
      where key = 'global_monthly_budget_php_micros';

      insert into public.trial_grants (user_id, campaign_id, plan_version_id, expires_at)
      select '${USER_A}', 'pilot-2026', id, now() + interval '7 days'
      from public.plan_versions where plan_code = 'trial';

      insert into public.credit_lots (user_id, trial_grant_id, granted, expires_at)
      select '${USER_A}', id, 30, now() + interval '7 days'
      from public.trial_grants where user_id = '${USER_A}';
    `);
    lotId = (
      (await db.query(`select id from public.credit_lots where user_id = '${USER_A}'`)).rows[0] as { id: string }
    ).id;
    await db.exec(`
      insert into public.credit_entries (lot_id, kind, units, idempotency_key)
      values ('${lotId}', 'grant', 30, 'grant-${lotId}');
    `);
  });

  it("may image rate na may takdang halaga kada larawan", async () => {
    const row = await db.query(`select image_usd_max, kind from public.model_rates where id = '${imageRateId}'`);
    expect(row.rows[0]).toMatchObject({ image_usd_max: "0.040000", kind: "image" });
  });

  it("isang larawan = 30 credits sa placeholder na rate", async () => {
    const r = await reserveImage("img-1");
    expect(r.ok).toBe(true);
    expect(r.cap_php_micros).toBe(3000000);
    expect(r.reserved_units).toBe(30);
    expect(await available()).toBe(0);
  });

  it("hindi kasya ang dalawang larawan sa trial", async () => {
    const r = await reserveImage("img-2", 2);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("insufficient_credits");
    expect(r.required_units).toBe(60);
    expect(await available()).toBe(30);
  });

  it("ang settle ng larawan ay nasingil ang buong halaga, hindi 1 credit", async () => {
    const r = await reserveImage("img-3");
    const settled = (
      (await db.query(
        `select public.settle_credits('${r.usage_id}', 0, 0, 'img-prov-1') as r`,
      )).rows[0] as { r: Result }
    ).r;

    expect(settled.ok).toBe(true);
    expect(settled.actual_units).toBe(30);
    expect(await available()).toBe(0);
  });

  it("hindi na makakagawa ng larawan kapag naubos", async () => {
    const r = await reserveImage("img-4");
    await db.exec(`select public.settle_credits('${r.usage_id}', 0, 0, null)`);
    const next = await reserveImage("img-5");
    expect(next.ok).toBe(false);
    expect(next.reason).toBe("insufficient_credits");
  });

  it("hindi kayang mag-reserve ng larawan para sa ibang user", async () => {
    const other = "22222222-2222-2222-2222-222222222222";
    await expect(
      asUser(db, other, () =>
        db.query(`select public.reserve_image_credits('${USER_A}', '${imageRateId}', 1, 'steal-img')`),
      ),
    ).rejects.toThrow(/user mismatch/i);
  });

  it("buhay pa rin ang text reservation pagkatapos ng refactor", async () => {
    const r = (
      (await db.query(
        `select public.reserve_credits('${USER_A}', '${textRateId}', 1000, 500, 'txt-1') as r`,
      )).rows[0] as { r: Result }
    ).r;
    expect(r.ok).toBe(true);
    expect(r.reserved_units).toBe(1);
    expect(await available()).toBe(29);
  });
});
