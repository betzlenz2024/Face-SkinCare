import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPABASE_SHIM } from "../helpers/supabase-shim";

const BUNDLE = fs.readFileSync(path.join(process.cwd(), "supabase", "RUN_ALL.sql"), "utf8");
const TRIAL_USER = "11111111-1111-1111-1111-111111111111";

type Flags = {
  max_chars: number;
  max_input_tokens: number;
  max_output_tokens: number;
  report: boolean;
  reasoning: boolean;
  daily_chat_limit: number | null;
  images_per_period: number | null;
};

let db: PGlite;

async function latest(planCode: string) {
  const row = await db.query<{ version: number; price_php_centavos: number; credits: number; feature_flags: Flags }>(
    `select version, price_php_centavos, credits, feature_flags
       from public.plan_versions where plan_code = $1 order by version desc limit 1`,
    [planCode],
  );
  return row.rows[0];
}

describe("0041 — parehong allowance sa lahat ng plan, credits ang hangganan", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_SHIM);
    await db.exec(BUNDLE);
    await db.exec(`insert into auth.users (id) values ('${TRIAL_USER}')`);
  });

  afterAll(async () => {
    await db.close();
  });

  it("buong report na ang kaya ng trial: 32,000 chars, 8,192 output, tables", async () => {
    const trial = await latest("trial");
    // Itinaas ng 0048 ang input at output.
    expect(trial.feature_flags).toMatchObject({
      max_chars: 32_000,
      max_input_tokens: 65_536,
      max_output_tokens: 8_192,
      report: true,
      reasoning: false,
    });
  });

  it("hindi nagbago ang presyo at credits", async () => {
    expect(await latest("trial")).toMatchObject({ price_php_centavos: 0, credits: 30 });
    expect(await latest("basic")).toMatchObject({ price_php_centavos: 4_900, credits: 150 });
    expect(await latest("plus")).toMatchObject({ price_php_centavos: 9_900, credits: 300 });
    expect(await latest("pro")).toMatchObject({ price_php_centavos: 39_900, credits: 1_200 });
  });

  it("lahat may 8,192 output; Pro lang ang may reasoning", async () => {
    expect((await latest("pro")).feature_flags).toMatchObject({
      max_output_tokens: 8_192,
      reasoning: true,
      report: true,
    });
    expect((await latest("plus")).feature_flags.max_output_tokens).toBe(8_192);
    expect((await latest("plus")).feature_flags.reasoning).toBe(false);
  });

  it("trial lang ang may isang image kada period, at walang daily cap", async () => {
    const trial = (await latest("trial")).feature_flags;
    // Ang 10 kada araw ay tinanggal ng 0045.
    expect(trial.daily_chat_limit ?? null).toBeNull();
    expect(trial.images_per_period).toBe(1);
    expect((await latest("basic")).feature_flags.daily_chat_limit).toBeNull();
    expect((await latest("basic")).feature_flags.images_per_period).toBeNull();
  });

  it("hindi na-touch ang mga lumang version, kaya ganoon pa rin ang binili ng subscribers", async () => {
    const versions = await db.query<{ version: number; price_php_centavos: number; credits: number }>(
      `select version, price_php_centavos, credits from public.plan_versions
        where plan_code = 'pro' order by version`,
    );
    // Ang v3 ay mula sa 0048 (mas malaking input/output), hindi sa 0041.
    expect(versions.rows.map((r) => r.version)).toEqual([1, 2, 3]);
    expect(versions.rows[0]).toMatchObject({ price_php_centavos: 19_900, credits: 600 });
    expect(versions.rows[1]).toMatchObject({ price_php_centavos: 39_900, credits: 1_200 });
    expect(versions.rows[2]).toMatchObject({ price_php_centavos: 39_900, credits: 1_200 });
  });

  it("ang effective_plan ay bagong limits sa lumang credits", async () => {
    await db.exec(`
      insert into public.subscriptions (user_id, plan_version_id, status, starts_at, ends_at)
      select '${TRIAL_USER}', id, 'active', now(), now() + interval '20 days'
        from public.plan_versions where plan_code = 'pro' and version = 1;
    `);
    const plan = await db.query<{ p: { credits_total: number; price_php_centavos: number; flags: Flags } }>(
      `select public.effective_plan('${TRIAL_USER}') as p`,
    );
    expect(plan.rows[0].p.credits_total).toBe(600);
    expect(plan.rows[0].p.price_php_centavos).toBe(19_900);
    expect(plan.rows[0].p.flags.max_chars).toBe(32_000);
  });

  it("kayang habulin ng trial ang isang buong report sa credits", async () => {
    const rate = await db.query<{ id: string }>(
      `select id from public.model_rates
        where provider = 'openrouter' and model = 'deepseek/deepseek-v4.1-flash-1017'
        order by version desc limit 1`,
    );
    await db.exec(`select public.grant_trial_for('${TRIAL_USER}'::uuid)`);
    const reserved = await db.query<{ body: Record<string, unknown> }>(
      `select public.reserve_credits('${TRIAL_USER}'::uuid, '${rate.rows[0].id}'::uuid, 2000, 4096, 'report-key') as body`,
    );
    const body = reserved.rows[0].body;
    expect(body.ok).toBe(true);
    // Isang buong report = 1-3 credits lang sa 30.
    expect(Number(body.reserved_units)).toBeGreaterThan(0);
    expect(Number(body.reserved_units)).toBeLessThanOrEqual(4);
  });
});
