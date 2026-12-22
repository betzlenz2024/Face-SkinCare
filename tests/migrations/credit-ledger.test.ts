import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPABASE_SHIM } from "../helpers/supabase-shim";

const BUNDLE = fs.readFileSync(path.join(process.cwd(), "supabase", "RUN_ALL.sql"), "utf8");
const USER = "11111111-1111-1111-1111-111111111111";

let db: PGlite;
let rateId: string;

async function rpc<T = Record<string, unknown>>(sql: string): Promise<T> {
  await db.exec(`set role service_role;`);
  try {
    const result = await db.query<T>(sql);
    return result.rows[0];
  } finally {
    await db.exec(`reset role;`);
  }
}

async function reserve(key: string, input = 1_000, output = 512) {
  const row = await rpc<{ body: Record<string, unknown> }>(
    `select public.reserve_credits('${USER}'::uuid, '${rateId}'::uuid, ${input}, ${output}, '${key}') as body`,
  );
  return row.body;
}

async function available(): Promise<number> {
  const row = await db.query<{ n: number }>(
    `select coalesce(sum(public.lot_available(id)), 0)::int as n
       from public.credit_lots where user_id = '${USER}'`,
  );
  return row.rows[0].n;
}

describe("credit ledger — reserve, settle, release, unknown", () => {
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
    await rpc(`select public.grant_trial_for('${USER}'::uuid)`);
  });

  afterAll(async () => {
    await db.close();
  });

  it("30 credits ang trial grant", async () => {
    expect(await available()).toBe(30);
  });

  it("isa lang ang reservation para sa parehong idempotency key", async () => {
    const first = await reserve("retry-key");
    const second = await reserve("retry-key");

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(second.usage_id).toBe(first.usage_id);

    const rows = await db.query<{ n: number }>(
      `select count(*)::int as n from public.usage_requests where user_id = '${USER}'`,
    );
    expect(rows.rows[0].n).toBe(1);
  });

  it("isang billable request lang ang sabay", async () => {
    const second = await reserve("second-key");
    expect(second).toMatchObject({ ok: false, reason: "too_many_in_flight" });
  });

  it("ibinabalik ng release ang hold", async () => {
    const usage = await db.query<{ id: string }>(
      `select id from public.usage_requests where idempotency_key = 'retry-key'`,
    );
    await rpc(`select public.release_credits('${usage.rows[0].id}'::uuid, 'test')`);
    expect(await available()).toBe(30);

    const status = await db.query<{ status: string }>(
      `select status from public.usage_requests where id = '${usage.rows[0].id}'`,
    );
    expect(status.rows[0].status).toBe("released");
  });

  it("tinatanggihan ang request na kulang ang credits", async () => {
    const huge = await reserve("huge-key", 1_000_000, 100_000);
    expect(huge).toMatchObject({ ok: false, reason: "insufficient_credits" });
    expect(await available()).toBe(30);
  });

  it("hindi libre ang hindi tiyak na usage", async () => {
    const reserved = await reserve("unknown-key");
    expect(reserved.ok).toBe(true);

    const usage = await db.query<{ id: string }>(
      `select id from public.usage_requests where idempotency_key = 'unknown-key'`,
    );
    const body = await rpc<{ body: Record<string, unknown> }>(
      `select public.mark_usage_unknown('${usage.rows[0].id}'::uuid, 'timeout') as body`,
    );

    expect(body.body).toMatchObject({ ok: true, status: "unknown" });
    // Nananatiling naka-hold ang credits — kailangan pa ng reconciliation.
    expect(await available()).toBeLessThan(30);
  });

  it("hindi bumababa sa zero ang balanse kahit mahal ang totoong gastos", async () => {
    const balanceBefore = await available();
    const usage = await db.query<{ id: string }>(
      `select id from public.usage_requests where idempotency_key = 'unknown-key'`,
    );
    // Sobrang mahal kumpara sa hold: 1M output tokens.
    const body = await rpc<{ body: Record<string, unknown> }>(
      `select public.settle_credits_usd('${usage.rows[0].id}'::uuid, 9000000, 100000, 1000000, 1, 'req-x', 'provider_reported') as body`,
    );
    expect(body.body).toMatchObject({ ok: true });
    expect(await available()).toBeGreaterThanOrEqual(0);
    expect(await available()).toBeLessThanOrEqual(balanceBefore);

    const variance = await db.query<{ variance_units: number }>(
      `select variance_units from public.usage_requests where id = '${usage.rows[0].id}'`,
    );
    expect(variance.rows[0].variance_units).toBeGreaterThan(0);

    const paused = await db.query<{ value: boolean }>(
      `select (value)::text::boolean as value from public.platform_settings where key = 'ai_paused'`,
    );
    expect(paused.rows[0].value).toBe(true);
  });
});
