import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPABASE_SHIM } from "../helpers/supabase-shim";

const BUNDLE = fs.readFileSync(path.join(process.cwd(), "supabase", "RUN_ALL.sql"), "utf8");
const USER = "11111111-1111-1111-1111-111111111111";

let db: PGlite;

describe("GoodDollar — disabled hangga't walang per-order deposit address", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_SHIM);
    await db.exec(BUNDLE);
    await db.exec(`insert into auth.users (id) values ('${USER}')`);
  });

  afterAll(async () => {
    await db.close();
  });

  it("hindi nagbubukas ng order kapag naka-off ang feature", async () => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${USER}', false);`);
    try {
      const result = await db.query<{ body: Record<string, unknown> }>(
        `select public.create_gooddollar_order('pro') as body`,
      );
      expect(result.rows[0].body).toMatchObject({ ok: false, reason: "disabled" });
    } finally {
      await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
    }
  });

  it("wala pa ring receiver address at quote na naka-commit", async () => {
    const settings = await db.query<{ key: string; value: unknown }>(
      `select key, value from public.platform_settings
        where key in ('gooddollar_enabled', 'gooddollar_receiver', 'gooddollar_php_per_token')`,
    );
    const map = new Map(settings.rows.map((r) => [r.key, r.value]));
    expect(map.get("gooddollar_enabled")).toBe(false);
    expect(map.get("gooddollar_php_per_token")).toBeNull();
  });

  it("nananatili ang historical na GoodDollar tables", async () => {
    const tables = await db.query<{ table_name: string }>(
      `select table_name from information_schema.tables
        where table_schema = 'public'
          and table_name in ('crypto_quotes', 'chain_events', 'payment_allocations', 'payment_orders')
        order by table_name`,
    );
    expect(tables.rows.map((r) => r.table_name)).toEqual([
      "chain_events",
      "crypto_quotes",
      "payment_allocations",
      "payment_orders",
    ]);
  });
});
