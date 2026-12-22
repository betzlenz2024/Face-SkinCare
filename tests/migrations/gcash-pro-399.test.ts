import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPABASE_SHIM } from "../helpers/supabase-shim";

const BUNDLE = fs.readFileSync(path.join(process.cwd(), "supabase", "RUN_ALL.sql"), "utf8");
const BUYER = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";
const ADMIN = "99999999-9999-9999-9999-999999999999";

let db: PGlite;

async function asUser<T>(id: string, run: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${id}', false);`);
  try {
    return await run();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

async function order(code: string) {
  const result = await asUser(BUYER, () =>
    db.query<Record<string, unknown>>(`select public.create_gcash_order('${code}') as body`),
  );
  return result.rows[0].body as Record<string, unknown>;
}

async function receipt(orderId: string, reference: string) {
  const result = await asUser(BUYER, () =>
    db.query<Record<string, unknown>>(
      `select public.submit_gcash_receipt('${orderId}'::uuid, '${reference}', 'proof/${reference}.png', md5('${reference}') || md5('${reference}')) as body`,
    ),
  );
  return result.rows[0].body as Record<string, unknown>;
}

async function review(orderId: string, decision: string, reference: string | null = null) {
  const ref = reference ? `'${reference}'` : "null";
  const result = await asUser(ADMIN, () =>
    db.query<Record<string, unknown>>(
      `select public.review_gcash_order('${orderId}'::uuid, '${decision}', ${ref}) as body`,
    ),
  );
  return result.rows[0].body as Record<string, unknown>;
}

describe("GCash — Student Pro sa PHP 399 / 1,200 credits", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_SHIM);
    await db.exec(BUNDLE);
    await db.exec(`
      insert into auth.users (id) values ('${BUYER}'), ('${OTHER}'), ('${ADMIN}');
      insert into public.profiles (id, username, is_admin)
        values ('${BUYER}', 'buyer', false), ('${OTHER}', 'other', false), ('${ADMIN}', 'admin', true)
      on conflict (id) do update set is_admin = excluded.is_admin;
      insert into public.platform_settings (key, value)
        values ('gcash_receiver', '{"name":"Student AI","number":"09170000000"}'::jsonb)
      on conflict (key) do update set value = excluded.value;
    `);
  });

  afterAll(async () => {
    await db.close();
  });

  it("nasa pinakabagong plan version ang PHP 399 at 1,200 credits", async () => {
    const latest = await db.query<{ price_php_centavos: number; credits: number; ttl_days: number }>(
      `select price_php_centavos, credits, ttl_days from public.plan_versions
        where plan_code = 'pro' order by version desc limit 1`,
    );
    expect(latest.rows[0]).toEqual({ price_php_centavos: 39_900, credits: 1_200, ttl_days: 30 });

    const v1 = await db.query<{ price_php_centavos: number; credits: number }>(
      `select price_php_centavos, credits from public.plan_versions
        where plan_code = 'pro' order by version asc limit 1`,
    );
    expect(v1.rows[0]).toEqual({ price_php_centavos: 19_900, credits: 600 });
  });

  it("PHP 399 ang checkout at 1,200 credits ang naibibigay", async () => {
    const created = await order("pro");
    expect(created.ok).toBe(true);
    expect(created.amount_php_centavos).toBe(39_900);
    expect(created.credits).toBe(1_200);

    const orderId = created.order_id as string;
    expect(await receipt(orderId, "GC-399-0001")).toMatchObject({ ok: true, status: "pending_review" });

    const approved = await review(orderId, "approve", "GC-399-0001");
    expect(approved.ok).toBe(true);

    const lot = await db.query<{ granted: number }>(
      `select l.granted from public.credit_lots l
         join public.subscriptions s on s.id = l.subscription_id
        where s.user_id = '${BUYER}'`,
    );
    expect(lot.rows[0].granted).toBe(1_200);
  });

  it("hindi naulit ang grant kapag in-approve muli", async () => {
    const created = await order("basic");
    const orderId = created.order_id as string;
    await receipt(orderId, "GC-BASIC-0001");

    const first = await review(orderId, "approve", "GC-BASIC-0001");
    const second = await review(orderId, "approve", "GC-BASIC-0001");

    expect(first).toMatchObject({ ok: true });
    expect(second).toMatchObject({ ok: true, replay: true });

    const subs = await db.query<{ n: number }>(
      `select count(*)::int as n from public.subscriptions
        where user_id = '${BUYER}' and payment_order_id = '${orderId}'::uuid`,
    );
    expect(subs.rows[0].n).toBe(1);
  });

  it("hindi pwedeng gamitin muli ang reference ng ibang order", async () => {
    const created = await order("plus");
    const duplicate = await receipt(created.order_id as string, "GC-399-0001");
    expect(duplicate).toMatchObject({ ok: false, reason: "duplicate_receipt" });
  });

  it("hindi pwedeng mag-approve ang ordinaryong user", async () => {
    const created = await order("plus");
    await expect(
      asUser(OTHER, () =>
        db.query(`select public.review_gcash_order('${created.order_id}'::uuid, 'approve')`),
      ),
    ).rejects.toThrow(/admin only/i);
  });

  it("nananatili ang lumang Pro terms ng existing subscriber", async () => {
    const oldPlan = await db.query<{ id: string }>(
      `select id from public.plan_versions where plan_code = 'pro' order by version asc limit 1`,
    );
    await db.exec(`
      insert into public.subscriptions (user_id, plan_version_id, status, starts_at, ends_at)
      values ('${OTHER}', '${oldPlan.rows[0].id}'::uuid, 'active', now(), now() + interval '20 days');
    `);

    const plan = await db.query<Record<string, unknown>>(
      `select public.effective_plan('${OTHER}'::uuid) as body`,
    );
    const body = plan.rows[0].body as Record<string, unknown>;
    expect(body.plan_code).toBe("pro");
    expect(body.credits_total).toBe(600);
    expect(body.price_php_centavos).toBe(19_900);
    // Ang limits ay mula sa pinakabagong flags.
    expect((body.flags as Record<string, unknown>).max_output_tokens).toBe(8_192);
  });
});
