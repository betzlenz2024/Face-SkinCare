import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, makeDb, migration, seedUsers, USER_A } from "../helpers/db";

describe("0020 — column-level update grants sa profiles", () => {
  let db: Awaited<ReturnType<typeof makeDb>>;

  beforeAll(async () => {
    db = await makeDb();
    await seedUsers(db, [USER_A]);
  });

  afterAll(async () => {
    await db.close();
  });

  it("BAGO ang migration: kayang i-edit ng user ang sariling scan_credits (ang butas)", async () => {
    await db.exec("grant update on table public.profiles to authenticated;");

    await asUser(db, USER_A, () =>
      db.exec(`update public.profiles set scan_credits = 999999 where id = '${USER_A}'`),
    );

    const row = (await db.query(`select scan_credits from public.profiles where id = '${USER_A}'`)).rows[0] as { scan_credits: number };
    expect(row.scan_credits).toBe(999999);
  });

  it("naipatakbo ang migration", async () => {
    await db.exec(migration("0020_profile_update_column_grants.sql"));
    await db.exec(`update public.profiles set scan_credits = 0 where id = '${USER_A}'`);
  });

  it("PAGKATAPOS: hindi na kayang i-edit ang scan_credits", async () => {
    await expect(
      asUser(db, USER_A, () =>
        db.exec(`update public.profiles set scan_credits = 999999 where id = '${USER_A}'`),
      ),
    ).rejects.toThrow(/permission denied/i);

    const row = (await db.query(`select scan_credits from public.profiles where id = '${USER_A}'`)).rows[0] as { scan_credits: number };
    expect(row.scan_credits).toBe(0);
  });

  it("hindi rin kayang i-reset ang welcome_credits_claimed", async () => {
    await db.exec(`update public.profiles set welcome_credits_claimed = true where id = '${USER_A}'`);

    await expect(
      asUser(db, USER_A, () =>
        db.exec(`update public.profiles set welcome_credits_claimed = false where id = '${USER_A}'`),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("pero kayang i-edit ang apat na settings column", async () => {
    await asUser(db, USER_A, () =>
      db.exec(
        `update public.profiles set full_name = 'Ana', skin_type = 'oily', concerns = 'acne', allergies = 'fragrance' where id = '${USER_A}'`,
      ),
    );

    const row = (await db.query(
      `select full_name, skin_type, concerns, allergies from public.profiles where id = '${USER_A}'`,
    )).rows[0] as Record<string, string>;

    expect(row).toEqual({ full_name: "Ana", skin_type: "oily", concerns: "acne", allergies: "fragrance" });
  });

  it("idempotent — kaya ulitin", async () => {
    await expect(db.exec(migration("0020_profile_update_column_grants.sql"))).resolves.not.toThrow();
  });
});
