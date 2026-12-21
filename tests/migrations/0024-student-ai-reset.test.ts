import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeDb, migration } from "../helpers/db";

const SKIN_TABLES = [
  "ingredient_media",
  "routine_logs",
  "reports",
  "scans",
  "skin_scan_usage",
  "scan_packs",
  "voucher_codes",
];

describe("0024 — alisin ang skincare domain", () => {
  let db: Awaited<ReturnType<typeof makeDb>>;

  beforeAll(async () => {
    db = await makeDb();
    await db.exec(`
      create table public.scans (id bigint generated always as identity primary key);
      create table public.reports (id bigint generated always as identity primary key);
      create table public.routine_logs (id bigint generated always as identity primary key);
      create table public.skin_scan_usage (id bigint generated always as identity primary key);
      create table public.scan_packs (id text primary key);
      create table public.voucher_codes (code text primary key);
      create table public.ingredient_media (id bigint generated always as identity primary key);
      create table public.chat_messages (
        id bigint generated always as identity primary key,
        user_id uuid,
        role text,
        content text,
        created_at timestamptz not null default now()
      );
      create table public.orders (
        id bigint generated always as identity primary key,
        pack_id text not null references public.scan_packs (id),
        status text not null default 'pending'
      );
    `);
  });

  afterAll(async () => {
    await db.close();
  });

  it("BAGO: nandiyan ang skin tables at skin columns", async () => {
    for (const table of SKIN_TABLES) {
      const { rows } = await db.query(`select to_regclass('public.${table}') as t`);
      expect((rows[0] as { t: string | null }).t, table).not.toBeNull();
    }
    const { rows } = await db.query(`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles'
        and column_name in ('skin_type', 'allergies', 'concerns')
    `);
    expect(rows).toHaveLength(3);
  });

  it("naipatakbo ang migration", async () => {
    await db.exec(migration("0024_student_ai_reset.sql"));
  });

  it("PAGKATAPOS: wala na ang skin tables", async () => {
    for (const table of SKIN_TABLES) {
      const { rows } = await db.query(`select to_regclass('public.${table}') as t`);
      expect((rows[0] as { t: string | null }).t, table).toBeNull();
    }
  });

  it("PAGKATAPOS: wala na ang skin columns sa profiles", async () => {
    const { rows } = await db.query(`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles'
        and column_name in ('skin_type', 'allergies', 'concerns')
    `);
    expect(rows).toHaveLength(0);
  });

  it("PAGKATAPOS: buhay pa ang chat_messages at orders", async () => {
    for (const table of ["chat_messages", "orders"]) {
      const { rows } = await db.query(`select to_regclass('public.${table}') as t`);
      expect((rows[0] as { t: string | null }).t, table).not.toBeNull();
    }
  });

  it("PAGKATAPOS: hindi na required ang orders.pack_id", async () => {
    const { rows } = await db.query(`
      select is_nullable from information_schema.columns
      where table_schema = 'public' and table_name = 'orders' and column_name = 'pack_id'
    `);
    expect((rows[0] as { is_nullable: string }).is_nullable).toBe("YES");
  });

  it("ligtas ulitin", async () => {
    await db.exec(migration("0024_student_ai_reset.sql"));
  });
});
