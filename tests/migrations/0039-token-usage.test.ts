import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPABASE_SHIM } from "../helpers/supabase-shim";

const BUNDLE = fs.readFileSync(path.join(process.cwd(), "supabase", "RUN_ALL.sql"), "utf8");
const USER = "11111111-1111-1111-1111-111111111111";
const ADMIN = "99999999-9999-9999-9999-999999999999";

let db: PGlite;

async function asRole<T>(role: string, run: () => Promise<T>, sub: string | null = null): Promise<T> {
  await db.exec(
    `set role ${role}; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false);`,
  );
  try {
    return await run();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

describe("0039 — token usage, settlement at RPC grants", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_SHIM);
    await db.exec(BUNDLE);
    await db.exec(`
      insert into auth.users (id) values ('${USER}'), ('${ADMIN}');
      insert into public.profiles (id, username, is_admin)
        values ('${USER}', 'user', false), ('${ADMIN}', 'admin', true)
      on conflict (id) do update set is_admin = excluded.is_admin;
    `);
  });

  afterAll(async () => {
    await db.close();
  });

  it("may token columns ang usage_requests", async () => {
    const cols = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema = 'public' and table_name = 'usage_requests'
          and column_name in ('input_tokens', 'output_tokens', 'reasoning_tokens')
        order by column_name`,
    );
    expect(cols.rows.map((r) => r.column_name)).toEqual([
      "input_tokens",
      "output_tokens",
      "reasoning_tokens",
    ]);
  });

  it("ini-record ang tokens at kasama ang reasoning sa bayad", async () => {
    // Ang model_rates ay may RLS para sa authenticated lang; basahin ito
    // bilang postgres bago pumasok sa service_role.
    const rate = await db.query<{ id: string }>(
      `select id from public.model_rates
        where provider = 'openrouter' and model = 'deepseek/deepseek-v4.1-flash-1017'
        order by version desc limit 1`,
    );
    const rateId = rate.rows[0].id;

    const reserved = await asRole("service_role", async () => {
      await db.query(`select public.grant_trial_for('${USER}'::uuid)`);
      const row = await db.query<{ reserved: string }>(
        `select public.reserve_credits('${USER}'::uuid, '${rateId}'::uuid, 1000, 4096, 'test-key-1')->>'reserved_units' as reserved`,
      );
      return row.rows[0].reserved;
    });

    const usage = await db.query<{ id: string }>(
      `select id from public.usage_requests where idempotency_key = 'test-key-1'`,
    );
    const usageId = usage.rows[0].id;

    await asRole("service_role", () =>
      db.query(`select public.settle_credits('${usageId}'::uuid, 1000, 3000, 'req_1', 500)`),
    );

    const stored = await db.query<{
      input_tokens: number;
      output_tokens: number;
      reasoning_tokens: number;
      actual_php_micros: string;
    }>(
      `select input_tokens, output_tokens, reasoning_tokens, actual_php_micros
         from public.usage_requests where id = '${usageId}'`,
    );

    expect(stored.rows[0].input_tokens).toBe(1000);
    expect(stored.rows[0].output_tokens).toBe(3000);
    expect(stored.rows[0].reasoning_tokens).toBe(500);
    // Verified rate (0040): $0.098/Mtok input, $0.294/Mtok output.
    // (1000 × 0.098 + 3500 × 0.294) / 1e6 USD × 60 × 1.25 = PHP 0.084525
    expect(Number(stored.rows[0].actual_php_micros)).toBe(84_525);
    expect(Number(reserved)).toBeGreaterThanOrEqual(1);
  });

  it("hindi kayang tawagan ng ordinaryong user ang money RPCs", async () => {
    const calls = [
      `select public.reserve_credits('${USER}'::uuid, gen_random_uuid(), 10, 10, 'x')`,
      `select public.settle_credits(gen_random_uuid(), 1, 1)`,
      `select public.settle_credits_usd(gen_random_uuid(), 1, 1, 1)`,
      `select public.release_credits(gen_random_uuid(), 'x')`,
      `select public.mark_usage_unknown(gen_random_uuid(), 'x')`,
      `select public.grant_trial_for('${USER}'::uuid)`,
    ];

    for (const sql of calls) {
      await expect(asRole("authenticated", () => db.query(sql), USER)).rejects.toThrow(/permission denied/i);
    }
  });

  it("admin lang ang makakabasa ng ai_usage_summary", async () => {
    await expect(
      asRole("authenticated", () => db.query(`select public.ai_usage_summary(30)`), USER),
    ).rejects.toThrow(/admin only/i);

    const ok = await asRole(
      "authenticated",
      () => db.query<Record<string, unknown>>(`select public.ai_usage_summary(30) as body`),
      ADMIN,
    );
    const body = ok.rows[0].body as Record<string, unknown>;
    expect(body.ok).toBe(true);
    expect(Number(body.input_tokens)).toBeGreaterThanOrEqual(1000);
    expect(Number(body.reasoning_tokens)).toBeGreaterThanOrEqual(500);
  });
});
