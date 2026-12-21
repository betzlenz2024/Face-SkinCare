import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

export const MIGRATIONS = path.join(process.cwd(), "supabase", "migrations");

/** Minimal na Supabase: auth.uid(), roles, at profiles na may lahat ng column. */
export async function makeDb() {
  const db = new PGlite();
  await db.exec(`
    create schema auth;
    create table auth.users (id uuid primary key);
    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    do $$ begin
      if not exists (select 1 from pg_roles where rolname='authenticated') then
        create role authenticated;
      end if;
      if not exists (select 1 from pg_roles where rolname='anon') then
        create role anon;
      end if;
      if not exists (select 1 from pg_roles where rolname='service_role') then
        create role service_role;
      end if;
    end $$;

    create table public.profiles (
      id uuid primary key references auth.users(id) on delete cascade,
      username text not null,
      full_name text,
      skin_type text,
      concerns text,
      allergies text,
      scan_credits integer not null default 0,
      welcome_credits_claimed boolean not null default false,
      is_admin boolean not null default false
    );
    alter table public.profiles enable row level security;
    create policy "profiles_select_own" on public.profiles
      for select to authenticated using (auth.uid() = id);
    create policy "profiles_update_own" on public.profiles
      for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
    grant select on table public.profiles to authenticated;
  `);
  return db;
}

export function migration(name: string): string {
  return fs.readFileSync(path.join(MIGRATIONS, name), "utf8");
}

/** Patakbuhin ang query bilang isang naka-log in na user. */
export async function asUser<T>(db: PGlite, userId: string, run: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${userId}', false);`);
  try {
    return await run();
  } finally {
    // Ibalik din ang claim: kung hindi, mananatili ang huling user sa session
    // at makakaapekto sa susunod na test na tumatakbo bilang postgres.
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

export async function seedUsers(db: PGlite, ids: string[]) {
  for (const id of ids) {
    await db.exec(`insert into auth.users (id) values ('${id}');
      insert into public.profiles (id, username) values ('${id}', 'u_${id.slice(0, 4)}');`);
  }
}

export const USER_A = "11111111-1111-1111-1111-111111111111";
export const USER_B = "22222222-2222-2222-2222-222222222222";
