import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, makeDb, migration, seedUsers, USER_A, USER_B } from "../helpers/db";

type Claim = { ok: boolean; reason?: string; remaining?: number; used?: number; id?: number };

describe("0021 — 3 web searches kada araw", () => {
  let db: Awaited<ReturnType<typeof makeDb>>;

  const claimAs = (user: string) =>
    asUser(db, user, async () => {
      const res = await db.query<{ r: Claim }>("select public.claim_web_search() as r");
      return res.rows[0].r;
    });

  beforeAll(async () => {
    db = await makeDb();
    await db.exec(migration("0021_web_search_usage.sql"));
    await seedUsers(db, [USER_A, USER_B]);
  });

  afterAll(async () => {
    await db.close();
  });

  it("3 ang tinatanggap, ika-4 ay hinarang", async () => {
    const first = await claimAs(USER_A);
    expect(first.ok).toBe(true);
    expect(first.remaining).toBe(2);

    expect((await claimAs(USER_A)).remaining).toBe(1);
    expect((await claimAs(USER_A)).remaining).toBe(0);

    const fourth = await claimAs(USER_A);
    expect(fourth.ok).toBe(false);
    expect(fourth.reason).toBe("limit_reached");
    expect(fourth.used).toBe(3);
  });

  it("walang overload na may parameter — hindi kayang itaas ng client", async () => {
    const procs = await db.query<{ pronargs: number }>(
      "select pronargs from pg_proc where proname = 'claim_web_search'",
    );
    expect(procs.rows).toHaveLength(1);
    expect(Number(procs.rows[0].pronargs)).toBe(0);

    await expect(
      asUser(db, USER_A, () => db.exec("select public.claim_web_search(999)")),
    ).rejects.toThrow();
  });

  it("hindi makakapag-insert ng direkta", async () => {
    await expect(
      asUser(db, USER_A, () => db.exec(`insert into public.search_usage (user_id) values ('${USER_A}')`)),
    ).rejects.toThrow();
  });

  it("sariling quota lang ang nakikita", async () => {
    const b = await claimAs(USER_B);
    expect(b.ok).toBe(true);
    expect(b.remaining).toBe(2);

    const seenByB = await asUser(db, USER_B, async () => {
      const res = await db.query<{ n: number }>("select count(*)::int as n from public.search_usage");
      return res.rows[0].n;
    });
    const total = (await db.query<{ n: number }>("select count(*)::int as n from public.search_usage")).rows[0].n;
    expect(seenByB).toBeLessThan(total);
  });

  it("kapag nabigo ang search, maibabalik ang slot", async () => {
    const id = (await db.query<{ id: number }>(
      `select id from public.search_usage where user_id = '${USER_B}' order by id limit 1`,
    )).rows[0].id;

    await asUser(db, USER_B, () => db.exec(`delete from public.search_usage where id = ${id}`));

    const again = await claimAs(USER_B);
    expect(again.ok).toBe(true);
  });

  it("hindi binibilang ang lumang araw", async () => {
    await db.exec(`update public.search_usage set created_at = now() - interval '2 days' where user_id = '${USER_A}'`);
    const nextDay = await claimAs(USER_A);
    expect(nextDay.ok).toBe(true);
    expect(nextDay.remaining).toBe(2);
  });

  it("walang login → unauthenticated", async () => {
    await db.exec("set role authenticated; select set_config('request.jwt.claim.sub', '', false);");
    const res = await db.query<{ r: Claim }>("select public.claim_web_search() as r");
    await db.exec("reset role");
    expect(res.rows[0].r).toMatchObject({ ok: false, reason: "unauthenticated" });
  });

  it("idempotent — kaya ulitin", async () => {
    await expect(db.exec(migration("0021_web_search_usage.sql"))).resolves.not.toThrow();
  });
});
