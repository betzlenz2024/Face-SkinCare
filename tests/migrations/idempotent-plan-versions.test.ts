import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPABASE_SHIM } from "./../helpers/supabase-shim";

const ALL = fs.readFileSync(path.join(process.cwd(), "supabase", "RUN_ALL.sql"), "utf8");
const PENDING = fs.readFileSync(path.join(process.cwd(), "supabase", "RUN_PENDING.sql"), "utf8");

let db: PGlite;

async function versionCounts() {
  const row = await db.query<{ plan_code: string; max_version: number; rows: number }>(
    `select plan_code, max(version)::int as max_version, count(*)::int as rows
       from public.plan_versions group by plan_code order by plan_code`,
  );
  return row.rows;
}

describe("mga plan version — hindi dumadami kapag inulit", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_SHIM);
    await db.exec(ALL);
  });

  afterAll(async () => {
    await db.close();
  });

  it("hindi nagdadagdag ng version ang pangalawang run", async () => {
    const before = await versionCounts();
    await db.exec(PENDING);

    expect(await versionCounts()).toEqual(before);
  });

  it("hindi nagdadagdag kahit apat na beses pang ulitin", async () => {
    const before = await versionCounts();
    await db.exec(PENDING);
    await db.exec(PENDING);
    await db.exec(PENDING);

    expect(await versionCounts()).toEqual(before);
  });

  it("ang pinakabagong trial ay walang daily cap", async () => {
    const row = await db.query<{ no_cap: boolean }>(
      `select feature_flags->'daily_chat_limit' is null as no_cap
         from public.plan_versions where plan_code = 'trial'
        order by version desc limit 1`,
    );
    expect(row.rows[0].no_cap).toBe(true);
  });
});
