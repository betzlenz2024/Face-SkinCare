import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FALLBACK_PLANS, catalogDrift } from "@/lib/plan-catalog";
import { SUPABASE_SHIM } from "./helpers/supabase-shim";

const BUNDLE = fs.readFileSync(path.join(process.cwd(), "supabase", "RUN_ALL.sql"), "utf8");

let db: PGlite;

type Row = {
  plan_code: string;
  version: number;
  price_php_centavos: number;
  credits: number;
  ttl_days: number;
};

describe("presyo sa code at sa migration", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_SHIM);
    await db.exec(BUNDLE);
  });

  afterAll(async () => {
    await db.close();
  });

  it("tugma ang FALLBACK_PLANS sa pinakabagong plan_versions", async () => {
    const { rows } = await db.query<Row>(
      `select distinct on (plan_code) plan_code, version, price_php_centavos, credits, ttl_days
         from public.plan_versions
        order by plan_code, version desc`,
    );

    const latest = rows.map((row) => ({
      code: row.plan_code,
      priceCentavos: row.price_php_centavos,
      credits: row.credits,
      ttlDays: row.ttl_days,
    }));

    // Kung pumalya ito, may presyo sa code na walang migration: ang homepage
    // ay magpapakita ng presyong hindi sisingilin ng /api/orders.
    expect(latest).toEqual(
      [...FALLBACK_PLANS].sort((a, b) => a.code.localeCompare(b.code)),
    );
  });

  it("walang drift kapag tugma ang lahat", () => {
    expect(catalogDrift(FALLBACK_PLANS)).toEqual([]);
  });

  it("nakikita ang plan na hindi tugma ang presyo", () => {
    const drifted = FALLBACK_PLANS.map((plan) =>
      plan.code === "pro" ? { ...plan, priceCentavos: 19_900, credits: 600 } : plan,
    );
    expect(catalogDrift(drifted).map((plan) => plan.code)).toEqual(["pro"]);
  });

  it("hindi binabago ng drift ang ibang plan", () => {
    const drifted = FALLBACK_PLANS.map((plan) =>
      plan.code === "plus" ? { ...plan, credits: 999 } : plan,
    );
    expect(catalogDrift(drifted).map((plan) => plan.code)).toEqual(["plus"]);
  });
});
