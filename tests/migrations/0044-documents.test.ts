import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPABASE_SHIM } from "../helpers/supabase-shim";

const BUNDLE = fs.readFileSync(path.join(process.cwd(), "supabase", "RUN_ALL.sql"), "utf8");

const USER_A = "11111111-1111-1111-1111-111111111111";
const USER_B = "22222222-2222-2222-2222-222222222222";

let db: PGlite;

async function asUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${userId}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

describe("0044 — PDF na kalakip", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_SHIM);
    await db.exec(BUNDLE);
    await db.exec(`insert into auth.users (id) values ('${USER_A}'), ('${USER_B}')`);
  });

  afterAll(async () => {
    await db.close();
  });

  it("nakikita ng may-ari ang sariling PDF lang", async () => {
    await asUser(USER_A, () =>
      db.query(
        `insert into public.chat_documents (user_id, filename, pages, chars, content)
         values ('${USER_A}', 'thesis.pdf', 12, 900, 'nilalaman ng thesis')`,
      ),
    );

    const mine = await asUser(USER_A, () =>
      db.query<{ n: number }>(`select count(*)::int as n from public.chat_documents`),
    );
    const theirs = await asUser(USER_B, () =>
      db.query<{ n: number }>(`select count(*)::int as n from public.chat_documents`),
    );

    expect(mine.rows[0].n).toBe(1);
    expect(theirs.rows[0].n).toBe(0);
  });

  it("hindi makakabasa ng nilalaman ng PDF ng iba", async () => {
    const rows = await asUser(USER_B, () =>
      db.query<{ content: string }>(`select content from public.chat_documents`),
    );
    expect(rows.rows).toHaveLength(0);
  });

  it("hindi maikakabit ang PDF sa usapan ng iba", async () => {
    const conversation = await asUser(USER_A, () =>
      db.query<{ id: string }>(
        `insert into public.chat_conversations (user_id, title) values ('${USER_A}', 'Akin')
         returning id`,
      ),
    );
    const id = conversation.rows[0].id;

    await expect(
      asUser(USER_B, () =>
        db.query(
          `insert into public.chat_documents (user_id, conversation_id, filename, content)
           values ('${USER_B}', '${id}', 'b.pdf', 'text')`,
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("burahin ang usapan, burado rin ang PDF nito", async () => {
    const conversation = await asUser(USER_A, () =>
      db.query<{ id: string }>(`select id from public.chat_conversations limit 1`),
    );
    const id = conversation.rows[0].id;

    await asUser(USER_A, () =>
      db.query(`update public.chat_documents set conversation_id = '${id}' where user_id = '${USER_A}'`),
    );

    await asUser(USER_A, () => db.query(`delete from public.chat_conversations where id = '${id}'`));

    const left = await asUser(USER_A, () =>
      db.query<{ n: number }>(`select count(*)::int as n from public.chat_documents`),
    );
    expect(left.rows[0].n).toBe(0);
  });

  it("burahin ang account, burado rin ang PDF", async () => {
    await asUser(USER_B, () =>
      db.query(
        `insert into public.chat_documents (user_id, filename, content)
         values ('${USER_B}', 'b.pdf', 'text')`,
      ),
    );

    await db.exec(`delete from auth.users where id = '${USER_B}'`);

    const left = await db.query<{ n: number }>(
      `select count(*)::int as n from public.chat_documents where user_id = '${USER_B}'`,
    );
    expect(left.rows[0].n).toBe(0);
  });
});
