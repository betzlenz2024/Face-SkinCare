import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPABASE_SHIM } from "./../helpers/supabase-shim";

const BUNDLE = fs.readFileSync(path.join(process.cwd(), "supabase", "RUN_ALL.sql"), "utf8");
const USER = "33333333-3333-3333-3333-333333333333";

let db: PGlite;
let chunkId: string;

describe("0049 — note kada chunk", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_SHIM);
    await db.exec(BUNDLE);
    await db.exec(`insert into auth.users (id) values ('${USER}')`);

    const document = await db.query<{ id: string }>(
      `insert into public.chat_documents (user_id, filename, pages, chars, content)
       values ('${USER}', 'thesis.pdf', 12, 900, 'nilalaman')
       returning id`,
    );

    const chunk = await db.query<{ id: string }>(
      `insert into public.chat_document_chunks (document_id, user_id, idx, page_from, page_to, content, tokens)
       values ('${document.rows[0].id}', '${USER}', 0, 1, 2, 'kabanata uno', 12)
       returning id`,
    );
    chunkId = chunk.rows[0].id;
  });

  afterAll(async () => {
    await db.close();
  });

  it("blangko ang note ng bagong chunk", async () => {
    const row = await db.query<{ note: string | null; noted_at: string | null }>(
      `select note, noted_at from public.chat_document_chunks where id = '${chunkId}'`,
    );
    expect(row.rows[0].note).toBeNull();
    expect(row.rows[0].noted_at).toBeNull();
  });

  it("naitatago ang note", async () => {
    await db.query(
      `update public.chat_document_chunks set note = 'Buod ng kabanata uno', noted_at = now()
        where id = '${chunkId}'`,
    );
    const row = await db.query<{ note: string | null; noted_at: string | null }>(
      `select note, noted_at from public.chat_document_chunks where id = '${chunkId}'`,
    );
    expect(row.rows[0].note).toBe("Buod ng kabanata uno");
    expect(row.rows[0].noted_at).not.toBeNull();
  });

  it("may index para sa natitirang walang note", async () => {
    const index = await db.query<{ indexname: string }>(
      `select indexname from pg_indexes
        where tablename = 'chat_document_chunks' and indexname = 'chat_document_chunks_pending_idx'`,
    );
    expect(index.rows).toHaveLength(1);
  });
});
