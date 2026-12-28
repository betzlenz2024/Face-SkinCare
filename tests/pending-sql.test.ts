import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, makeDb, MIGRATIONS, seedUsers, USER_A } from "./helpers/db";
import { missingFromPending } from "../scripts/build-pending-sql.mjs";

const PENDING_PATH = path.join(process.cwd(), "supabase", "RUN_PENDING.sql");
const pending = fs.readFileSync(PENDING_PATH, "utf8");

const SOURCES = [
  "0019_single_welcome_credit.sql",
  "0020_profile_update_column_grants.sql",
  "0021_web_search_usage.sql",
  "0022_web_search_limit_5.sql",
  "0023_openai_scan_images.sql",
];

describe("RUN_PENDING.sql", () => {
  it("walang migration mula 0019 pataas na nakalimutan", () => {
    expect(
      missingFromPending(),
      "may migration na wala sa RUN_PENDING.sql — idagdag sa SECTIONS at patakbuhin: npm run sql:pending",
    ).toEqual([]);
  });

  it("nasa loob ang bawat migration, verbatim", () => {
    for (const file of SOURCES) {
      const sql = fs.readFileSync(path.join(MIGRATIONS, file), "utf8").trim();
      expect(pending, `${file} ay wala o lipas na — patakbuhin: npm run sql:pending`).toContain(sql);
    }
  });

  it("tamang pagkakasunod-sunod: 0019 → 0020 → 0021 → 0022 → 0023", () => {
    const positions = SOURCES.map((f) => pending.indexOf(`-- ${f.slice(0, 4)}`));
    expect(positions.every((p) => p > -1)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });
});

describe("RUN_PENDING.sql — tumatakbo sa bagong DB", () => {
  let db: Awaited<ReturnType<typeof makeDb>>;

  beforeAll(async () => {
    db = await makeDb();
    // Galing sa naunang migration, kailangan ng 0019.
    await db.exec(`
      create table public.credit_ledger (
        id bigint generated always as identity primary key,
        user_id uuid not null references auth.users (id) on delete cascade,
        delta integer not null,
        reason text not null,
        balance_after integer not null,
        created_at timestamptz not null default now()
      );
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
    `);
    await db.exec(pending);
    await seedUsers(db, [USER_A]);
  });

  afterAll(async () => {
    await db.close();
  });

  it("0019: isang welcome credit lang", async () => {
    const res = await asUser(db, USER_A, async () => {
      const r = await db.query<{ r: { ok: boolean; credits: number; balance: number } }>(
        "select public.claim_welcome_credits() as r",
      );
      return r.rows[0].r;
    });
    expect(res).toMatchObject({ ok: true, credits: 1, balance: 1 });

    const again = await asUser(db, USER_A, async () => {
      const r = await db.query<{ r: { ok: boolean; reason: string } }>(
        "select public.claim_welcome_credits() as r",
      );
      return r.rows[0].r;
    });
    expect(again).toMatchObject({ ok: false, reason: "already_claimed" });
  });

  it("0020: hindi kayang i-edit ng user ang sariling scan_credits", async () => {
    await expect(
      asUser(db, USER_A, () =>
        db.exec(`update public.profiles set scan_credits = 999999 where id = '${USER_A}'`),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("0020: kayang i-edit ang full_name pagkatapos ng 0024", async () => {
    await asUser(db, USER_A, () =>
      db.exec(`update public.profiles set full_name = 'Ana' where id = '${USER_A}'`),
    );
    const row = (await db.query(
      `select full_name from public.profiles where id = '${USER_A}'`,
    )).rows[0] as Record<string, string>;
    expect(row).toEqual({ full_name: "Ana" });
  });

  it("0022: 5 search tapos hinarang (dating 3 sa 0021)", async () => {
    const claim = () =>
      asUser(db, USER_A, async () => {
        const r = await db.query<{ r: { ok: boolean; remaining?: number; reason?: string } }>(
          "select public.claim_web_search() as r",
        );
        return r.rows[0].r;
      });

    for (let i = 0; i < 5; i += 1) {
      expect((await claim()).ok).toBe(true);
    }
    expect(await claim()).toMatchObject({ ok: false, reason: "limit_reached" });
  });

  it("idempotent — kaya i-run ulit", async () => {
    await expect(db.exec(pending)).resolves.not.toThrow();
  });
});
