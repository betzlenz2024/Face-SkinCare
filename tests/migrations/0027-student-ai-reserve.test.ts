import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asUser, makeDb, migration, seedUsers, USER_A, USER_B } from "../helpers/db";

type ReserveResult = {
  ok: boolean;
  reason?: string;
  usage_id?: string;
  reserved_units?: number;
  cap_php_micros?: number;
  required_units?: number;
  replay?: boolean;
};

describe("0027 — reserve, settle at release", () => {
  let db: Awaited<ReturnType<typeof makeDb>>;
  let rateId: string;
  let lotId: string;

  const reserve = async (key: string, input: number, output: number) =>
    (
      (await db.query(
        `select public.reserve_credits('${USER_A}', '${rateId}', ${input}, ${output}, '${key}') as r`,
      )).rows[0] as { r: ReserveResult }
    ).r;

  const available = async () =>
    ((await db.query(`select public.lot_available('${lotId}') as a`)).rows[0] as { a: number }).a;

  beforeAll(async () => {
    db = await makeDb();
    await db.exec(migration("0025_student_ai_ledger.sql"));
    await db.exec(migration("0026_student_ai_payments.sql"));
    await db.exec(migration("0027_student_ai_reserve.sql"));
    await seedUsers(db, [USER_A, USER_B]);

    rateId = (
      (await db.query(`select id from public.model_rates where model = 'gpt-4o-mini'`)).rows[0] as { id: string }
    ).id;
  });

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    // Bagong trial lot na 30 credits kada test.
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

  it("nagre-reserve bago ang request: hold sa credits at budget", async () => {
    const r = await reserve("req-1", 1000, 500);
    expect(r.ok).toBe(true);
    expect(r.reserved_units).toBe(1);
    expect(await available()).toBe(29);

    const budget = await db.query(`
      select coalesce(sum(php_micros), 0)::bigint as committed from public.budget_entries
    `);
    expect(Number((budget.rows[0] as { committed: string }).committed)).toBe(r.cap_php_micros);

    const usage = await db.query(`select status from public.usage_requests where id = '${r.usage_id}'`);
    expect((usage.rows[0] as { status: string }).status).toBe("reserved");
  });

  it("hindi tumatanggap kapag kulang ang credits", async () => {
    const r = await reserve("req-big", 100000, 50000);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("insufficient_credits");
    expect(r.required_units).toBe(34);
    expect(await available()).toBe(30);
  });

  it("ini-settle ang totoong gastos at ibinabalik ang sobra", async () => {
    const r = await reserve("req-2", 100000, 50000);
    expect(r.ok).toBe(false); // 34 credits > 30, kaya hindi ito ang gagamitin

    const small = await reserve("req-2b", 1000, 500);
    expect(small.ok).toBe(true);
    const settled = (
      (await db.query(
        `select public.settle_credits('${small.usage_id}', 400, 200, 'prov-1') as r`,
      )).rows[0] as { r: { ok: boolean; actual_units: number; variance: boolean } }
    ).r;

    expect(settled.ok).toBe(true);
    expect(settled.actual_units).toBe(1);
    expect(settled.variance).toBe(false);
    expect(await available()).toBe(29);

    const budget = await db.query(`select coalesce(sum(php_micros), 0)::bigint as c from public.budget_entries`);
    expect(Number((budget.rows[0] as { c: string }).c)).toBeGreaterThan(0);
  });

  it("ini-release ang lahat kapag nabigo ang provider", async () => {
    const r = await reserve("req-3", 1000, 500);
    expect(await available()).toBe(29);

    await db.exec(`select public.release_credits('${r.usage_id}', 'provider_error')`);

    expect(await available()).toBe(30);
    const budget = await db.query(`select coalesce(sum(php_micros), 0)::bigint as c from public.budget_entries`);
    expect(Number((budget.rows[0] as { c: string }).c)).toBe(0);

    const usage = await db.query(`select status from public.usage_requests where id = '${r.usage_id}'`);
    expect((usage.rows[0] as { status: string }).status).toBe("released");
  });

  it("idempotent: parehong key, isang hold lang", async () => {
    const first = await reserve("req-4", 1000, 500);
    const second = await reserve("req-4", 1000, 500);

    expect(second.replay).toBe(true);
    expect(second.usage_id).toBe(first.usage_id);
    expect(await available()).toBe(29);
  });

  it("hindi lumalampas sa concurrency limit", async () => {
    expect((await reserve("req-5a", 1000, 500)).ok).toBe(true);
    expect((await reserve("req-5b", 1000, 500)).ok).toBe(true);
    const third = await reserve("req-5c", 1000, 500);
    expect(third.ok).toBe(false);
    expect(third.reason).toBe("too_many_in_flight");
  });

  it("hindi lumalampas sa budget ng provider", async () => {
    await db.exec(`
      update public.platform_settings
      set value = '1000'::jsonb
      where key = 'global_monthly_budget_php_micros'
    `);
    const r = await reserve("req-6", 1000, 500);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("budget_exhausted");
    expect(await available()).toBe(30);
  });

  it("hindi kayang mag-reserve para sa ibang user", async () => {
    await expect(
      asUser(db, USER_B, () =>
        db.query(`select public.reserve_credits('${USER_A}', '${rateId}', 1000, 500, 'steal')`),
      ),
    ).rejects.toThrow(/user mismatch/i);
  });

  it("ang settle ay idempotent", async () => {
    const r = await reserve("req-7", 1000, 500);
    await db.exec(`select public.settle_credits('${r.usage_id}', 400, 200, 'prov-7')`);
    const again = (
      (await db.query(`select public.settle_credits('${r.usage_id}', 400, 200, 'prov-7') as r`)).rows[0] as {
        r: { replay: boolean };
      }
    ).r;
    expect(again.replay).toBe(true);
    expect(await available()).toBe(29);
  });

  it("isang trial kada account: 30 credits, 7 araw", async () => {
    const claim = () =>
      asUser(db, USER_B, async () => {
        const r = await db.query<{ r: { ok: boolean; reason?: string; credits?: number } }>(
          "select public.claim_trial_credits() as r",
        );
        return r.rows[0].r;
      });

    const first = await claim();
    expect(first.ok).toBe(true);
    expect(first.credits).toBe(30);

    const second = await claim();
    expect(second.ok).toBe(false);
    expect(second.reason).toBe("already_claimed");

    const lots = await db.query(`
      select granted,
             expires_at > now() + interval '6 days' as at_least_6,
             expires_at < now() + interval '8 days' as at_most_8
      from public.credit_lots where user_id = '${USER_B}'
    `);
    expect(lots.rows).toHaveLength(1);
    expect(lots.rows[0]).toMatchObject({ granted: 30, at_least_6: true, at_most_8: true });

    const slots = await db.query(`select slots_used from public.trial_campaigns where id = 'pilot-2026'`);
    expect((slots.rows[0] as { slots_used: number }).slots_used).toBe(1);
  });

  it("hindi na makakapag-reserve kapag naubos ang credits", async () => {
    const all = await reserve("req-all", 160000, 25000);
    expect(all.ok).toBe(true);
    expect(all.reserved_units).toBe(30);
    expect(await available()).toBe(0);

    await db.exec(`select public.release_credits('${all.usage_id}', 'done')`);
    await db.exec(`
      insert into public.credit_entries (lot_id, kind, units, idempotency_key)
      values ('${lotId}', 'consume', -30, 'burn-${lotId}')
    `);

    const next = await reserve("req-after", 1000, 500);
    expect(next.ok).toBe(false);
    expect(next.reason).toBe("insufficient_credits");
  });
});
