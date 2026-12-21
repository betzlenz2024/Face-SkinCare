import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeDb, migration, seedUsers, USER_A } from "../helpers/db";

describe("0035 — GoodDollar sa bagong schema", () => {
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
      "0033_student_ai_plans_v2.sql",
      "0035_student_ai_gooddollar.sql",
    ]) {
      await db.exec(migration(file));
    }
    await seedUsers(db, [USER_A]);
  });

  afterAll(async () => {
    await db.close();
  });

  it("hindi ito nagpapanggap na bayad: disabled ang default", async () => {
    await db.exec(`select set_config('request.jwt.claim.sub', '${USER_A}', false)`);
    const result = (
      (await db.query(`select public.create_gooddollar_order('pro') as r`)).rows[0] as {
        r: { ok: boolean; reason?: string };
      }
    ).r;

    expect(result).toMatchObject({ ok: false, reason: "disabled" });

    const orders = (
      (await db.query(`select count(*)::int as n from public.payment_orders`)).rows[0] as { n: number }
    ).n;
    expect(orders).toBe(0);
  });

  it("kapag pinagana pero walang deposit address, hindi pa rin tumatanggap", async () => {
    await db.exec(`
      update public.platform_settings set value = 'true'::jsonb where key = 'gooddollar_enabled';
      update public.platform_settings set value = '0.25'::jsonb where key = 'gooddollar_php_per_token';
    `);

    const result = (
      (await db.query(`select public.create_gooddollar_order('pro') as r`)).rows[0] as {
        r: { ok: boolean; reason?: string };
      }
    ).r;

    expect(result).toMatchObject({ ok: false, reason: "no_deposit_address" });
  });
});
