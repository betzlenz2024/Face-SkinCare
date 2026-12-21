import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MIGRATIONS } from "./helpers/db";

const BUNDLE = path.join(process.cwd(), "supabase", "RUN_ALL.sql");
const bundle = fs.readFileSync(BUNDLE, "utf8");

/** Kasing-todo ng Supabase: auth, roles, at storage. */
const SUPABASE_SHIM = `
  create schema auth;
  create table auth.users (
    id uuid primary key,
    email text,
    raw_user_meta_data jsonb default '{}'::jsonb
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;

  create role anon;
  create role authenticated;
  create role service_role;

  create schema storage;
  create table storage.buckets (
    id text primary key,
    name text,
    public boolean default false,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text,
    name text,
    owner uuid
  );
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select string_to_array(name, '/')
  $$;
`;

describe("RUN_ALL.sql — bagong Supabase project", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_SHIM);
    await db.exec(bundle);
  });

  afterAll(async () => {
    await db.close();
  });

  it("nasa loob ang lahat ng migration, verbatim", () => {
    for (const file of fs.readdirSync(MIGRATIONS).filter((n) => n.endsWith(".sql"))) {
      const sql = fs.readFileSync(path.join(MIGRATIONS, file), "utf8").trim();
      expect(bundle, `${file} ay wala o lipas na — patakbuhin: npm run sql:all`).toContain(sql);
    }
  });

  it("wala na ang skincare tables", async () => {
    const rows = await db.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_schema = 'public' and table_type = 'BASE TABLE'`,
    );
    const names = rows.rows.map((r) => r.table_name);
    for (const gone of [
      "scans",
      "reports",
      "routine_logs",
      "skin_scan_usage",
      "scan_packs",
      "voucher_codes",
      "ingredient_media",
    ]) {
      expect(names, `${gone} ay dapat wala na`).not.toContain(gone);
    }
  });

  it("nandiyan ang core tables ng Student AI", async () => {
    const rows = await db.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_schema = 'public' and table_type = 'BASE TABLE'`,
    );
    const names = rows.rows.map((r) => r.table_name);
    for (const needed of [
      "profiles",
      "chat_messages",
      "push_subscriptions",
      "search_usage",
      "plan_versions",
      "subscriptions",
      "credit_lots",
      "credit_entries",
      "usage_requests",
      "payment_orders",
      "payment_allocations",
      "gcash_evidence",
      "gcash_receipts",
      "budget_periods",
      "budget_entries",
      "platform_settings",
      "model_rates",
      "assets",
    ]) {
      expect(names, `${needed} ay kulang`).toContain(needed);
    }
  });

  it("nandiyan ang lahat ng RPC na kailangan ng app", async () => {
    const rows = await db.query<{ proname: string }>(
      `select p.proname
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'`,
    );
    const names = new Set(rows.rows.map((r) => r.proname));
    for (const fn of [
      "is_admin",
      "handle_new_user",
      "claim_web_search",
      "claim_trial_credits",
      "reserve_credits",
      "settle_credits",
      "release_credits",
      "credit_summary",
      "create_gcash_order",
      "submit_gcash_receipt",
      "review_gcash_order",
      "reserve_image_credits",
      "finance_summary",
    ]) {
      expect(names, `${fn}() ay kulang`).toContain(fn);
    }
  });

  it("nakalikha ng mga bucket na ginagamit ng app", async () => {
    const rows = await db.query<{ id: string }>("select id from storage.buckets order by id");
    const ids = rows.rows.map((r) => r.id);
    expect(ids).toContain("payment-proofs");
    expect(ids).toContain("generated-images");
  });

  it("may plan at rate card pagkatapos ng install", async () => {
    const plans = await db.query<{ n: number }>(
      "select count(*)::int as n from public.plan_versions",
    );
    expect(plans.rows[0].n).toBeGreaterThanOrEqual(4);

    const rates = await db.query<{ n: number }>(
      "select count(*)::int as n from public.model_rates",
    );
    expect(rates.rows[0].n).toBeGreaterThanOrEqual(2);
  });
});
