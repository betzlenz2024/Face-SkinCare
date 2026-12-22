import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPABASE_SHIM } from "./../helpers/supabase-shim";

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

describe("0047 — chunks ng file", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_SHIM);
    await db.exec(BUNDLE);
    await db.exec(`insert into auth.users (id) values ('${USER_A}'), ('${USER_B}')`);
  });

  afterAll(async () => {
    await db.close();
  });

  it("nakikita ng may-ari ang sariling chunk lang", async () => {
    const document = await asUser(USER_A, () =>
      db.query<{ id: string }>(
        `insert into public.chat_documents (user_id, filename, pages, chars, content)
         values ('${USER_A}', 'thesis.pdf', 12, 900, 'nilalaman ng thesis')
         returning id`,
      ),
    );
    const documentId = document.rows[0].id;

    await asUser(USER_A, () =>
      db.query(
        `insert into public.chat_document_chunks (document_id, user_id, idx, page_from, page_to, content, tokens)
         values ('${documentId}', '${USER_A}', 0, 1, 2, 'kabanata uno', 12)`,
      ),
    );

    const mine = await asUser(USER_A, () =>
      db.query<{ n: number }>(`select count(*)::int as n from public.chat_document_chunks`),
    );
    const theirs = await asUser(USER_B, () =>
      db.query<{ n: number }>(`select count(*)::int as n from public.chat_document_chunks`),
    );

    expect(mine.rows[0].n).toBe(1);
    expect(theirs.rows[0].n).toBe(0);
  });

  it("hindi makapaglagay ng chunk sa file ng iba", async () => {
    const other = await db.query<{ id: string }>(
      `insert into public.chat_documents (user_id, filename, pages, chars, content)
       values ('${USER_B}', 'b.pdf', 1, 10, 'text')
       returning id`,
    );

    await expect(
      asUser(USER_A, () =>
        db.query(
          `insert into public.chat_document_chunks (document_id, user_id, idx, content)
           values ('${other.rows[0].id}', '${USER_A}', 0, 'hindi akin')`,
        ),
      ),
    ).rejects.toThrow();
  });

  it("nabubura ang chunk kasama ng file", async () => {
    const document = await db.query<{ id: string }>(
      `insert into public.chat_documents (user_id, filename, pages, chars, content)
       values ('${USER_A}', 'burado.pdf', 1, 10, 'text')
       returning id`,
    );
    const id = document.rows[0].id;

    await db.query(
      `insert into public.chat_document_chunks (document_id, user_id, idx, content)
       values ('${id}', '${USER_A}', 0, 'mawawala')`,
    );
    await db.query(`delete from public.chat_documents where id = '${id}'`);

    const left = await db.query<{ n: number }>(
      `select count(*)::int as n from public.chat_document_chunks where document_id = '${id}'`,
    );
    expect(left.rows[0].n).toBe(0);
  });

  it("isa lang ang chunk kada idx sa isang file", async () => {
    const document = await db.query<{ id: string }>(
      `insert into public.chat_documents (user_id, filename, pages, chars, content)
       values ('${USER_A}', 'dupe.pdf', 1, 10, 'text')
       returning id`,
    );
    const id = document.rows[0].id;

    await db.query(
      `insert into public.chat_document_chunks (document_id, user_id, idx, content)
       values ('${id}', '${USER_A}', 0, 'una')`,
    );

    await expect(
      db.query(
        `insert into public.chat_document_chunks (document_id, user_id, idx, content)
         values ('${id}', '${USER_A}', 0, 'pangalawa')`,
      ),
    ).rejects.toThrow();
  });
});
