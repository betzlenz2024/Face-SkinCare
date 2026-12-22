import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPABASE_SHIM } from "../helpers/supabase-shim";

const BUNDLE = fs.readFileSync(path.join(process.cwd(), "supabase", "RUN_ALL.sql"), "utf8");
const USER = "11111111-1111-1111-1111-111111111111";

let db: PGlite;
let rateId: string;

async function reserve(key: string) {
  await db.exec(`set role service_role;`);
  try {
    const row = await db.query<{ body: Record<string, unknown> }>(
      `select public.reserve_credits('${USER}'::uuid, '${rateId}'::uuid, 1000, 1024, '${key}') as body`,
    );
    return row.rows[0].body;
  } finally {
    await db.exec(`reset role;`);
  }
}

async function reap(olderThan = "10 minutes") {
  const row = await db.query<{ n: number }>(
    `select public.reap_stale_reservations('${USER}'::uuid, '${olderThan}'::interval) as n`,
  );
  return row.rows[0].n;
}

async function available(): Promise<number> {
  const row = await db.query<{ n: number }>(
    `select coalesce(sum(public.lot_available(id)), 0)::int as n
       from public.credit_lots where user_id = '${USER}'`,
  );
  return row.rows[0].n;
}

describe("0042 — hindi permanenteng naka-block ang account", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_SHIM);
    await db.exec(BUNDLE);
    await db.exec(`insert into auth.users (id) values ('${USER}')`);
    const rate = await db.query<{ id: string }>(
      `select id from public.model_rates
        where provider = 'openrouter' and model = 'deepseek/deepseek-v4.1-flash-1017'
        order by version desc limit 1`,
    );
    rateId = rate.rows[0].id;
    await db.exec(`set role service_role;`);
    await db.exec(`select public.grant_trial_for('${USER}'::uuid)`);
    await db.exec(`reset role;`);
  });

  afterAll(async () => {
    await db.close();
  });

  it("pinipigilan pa rin ang totoong sabay na request", async () => {
    expect((await reserve("live-1")).ok).toBe(true);
    expect(await reserve("live-2")).toMatchObject({ ok: false, reason: "too_many_in_flight" });
    expect(await reap()).toBe(0);
  });

  it("binabalik ang reservation na pinatay ng platform", async () => {
    const before = await available();
    await db.exec(`
      update public.usage_requests
         set created_at = now() - interval '11 minutes'
       where user_id = '${USER}' and idempotency_key = 'live-1';
    `);

    expect(await reap()).toBe(1);

    const row = await db.query<{ status: string }>(
      `select status from public.usage_requests where idempotency_key = 'live-1'`,
    );
    expect(row.rows[0].status).toBe("released");
    expect(await available()).toBeGreaterThan(before);
  });

  it("hindi na naka-block ang susunod na mensahe", async () => {
    expect((await reserve("live-3")).ok).toBe(true);
  });

  it("hindi ginalaw ang bagong reservation", async () => {
    expect(await reap()).toBe(0);
    const row = await db.query<{ status: string }>(
      `select status from public.usage_requests where idempotency_key = 'live-3'`,
    );
    expect(row.rows[0].status).toBe("reserved");
  });

  it("hindi ginalaw ang settled na request", async () => {
    // RLS blocks service_role dito, kaya postgres ang kukuha ng id.
    const target = await db.query<{ id: string }>(
      `select id from public.usage_requests where idempotency_key = 'live-3'`,
    );
    await db.exec(`set role service_role;`);
    const settled = await db.query<{ body: Record<string, unknown> }>(
      `select public.settle_credits('${target.rows[0].id}'::uuid, 800, 200) as body`,
    );
    await db.exec(`reset role;`);
    expect(settled.rows[0].body).toMatchObject({ ok: true });
    await db.exec(`
      update public.usage_requests
         set created_at = now() - interval '3 hours'
       where idempotency_key = 'live-3';
    `);
    expect(await reap()).toBe(0);
    const row = await db.query<{ status: string }>(
      `select status from public.usage_requests where idempotency_key = 'live-3'`,
    );
    expect(row.rows[0].status).toBe("settled");
  });

  it("service_role lang ang pwedeng mag-reap", async () => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${USER}', false);`);
    try {
      await expect(
        db.query(`select public.reap_stale_reservations('${USER}'::uuid)`),
      ).rejects.toThrow(/permission denied/i);
    } finally {
      await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
    }
  });

  it("may bakas ang pag-reap para sa admin", async () => {
    const row = await db.query<{ reason: string }>(
      `select reason from public.credit_entries where reason = 'stale_reservation' limit 1`,
    );
    expect(row.rows[0].reason).toBe("stale_reservation");
  });
});
