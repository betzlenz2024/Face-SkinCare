import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, makeDb, migration, seedUsers, USER_A } from "../helpers/db";

type Claim = { ok: boolean; reason?: string; remaining?: number; used?: number; limit?: number };

describe("0022 — 5 web searches kada araw", () => {
  let db: Awaited<ReturnType<typeof makeDb>>;

  const claim = () =>
    asUser(db, USER_A, async () => {
      const res = await db.query<{ r: Claim }>("select public.claim_web_search() as r");
      return res.rows[0].r;
    });

  beforeAll(async () => {
    db = await makeDb();
    await db.exec(migration("0021_web_search_usage.sql"));
    await db.exec(migration("0022_web_search_limit_5.sql"));
    await seedUsers(db, [USER_A]);
  });

  afterAll(async () => {
    await db.close();
  });

  it("lima ang pinapayagan, at 5 ang isinasagot na limit", async () => {
    for (let i = 1; i <= 5; i += 1) {
      expect(await claim()).toMatchObject({ ok: true, used: i, limit: 5 });
    }
  });

  it("pang-anim ay hinarang — hindi 6", async () => {
    expect(await claim()).toMatchObject({ ok: false, reason: "limit_reached", used: 5, limit: 5 });
  });

  it("hindi pa rin kayang taasan ng client sa pamamagitan ng parameter", async () => {
    await expect(
      asUser(db, USER_A, () => db.exec("select public.claim_web_search(999)")),
    ).rejects.toThrow(/function/i);
  });

  it("idempotent — kaya i-run ulit", async () => {
    await expect(db.exec(migration("0022_web_search_limit_5.sql"))).resolves.not.toThrow();
  });
});
