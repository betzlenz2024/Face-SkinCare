import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPABASE_SHIM } from "../helpers/supabase-shim";

const BUNDLE = fs.readFileSync(path.join(process.cwd(), "supabase", "RUN_ALL.sql"), "utf8");
const MIGRATION = fs.readFileSync(
  path.join(process.cwd(), "supabase", "migrations", "0043_student_ai_conversations.sql"),
  "utf8",
);

const USER_A = "11111111-1111-1111-1111-111111111111";
const USER_B = "22222222-2222-2222-2222-222222222222";
const USER_C = "33333333-3333-3333-3333-333333333333";

let db: PGlite;

async function asUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${userId}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

describe("0043 — listahan ng usapan", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_SHIM);
    await db.exec(BUNDLE);
    await db.exec(
      `insert into auth.users (id) values ('${USER_A}'), ('${USER_B}'), ('${USER_C}')`,
    );
  });

  afterAll(async () => {
    await db.close();
  });

  it("nakikita ng may-ari ang sariling usapan lang", async () => {
    await asUser(USER_A, () =>
      db.query(`insert into public.chat_conversations (user_id, title) values ('${USER_A}', 'Thesis')`),
    );

    const mine = await asUser(USER_A, () =>
      db.query<{ n: number }>(`select count(*)::int as n from public.chat_conversations`),
    );
    const theirs = await asUser(USER_B, () =>
      db.query<{ n: number }>(`select count(*)::int as n from public.chat_conversations`),
    );

    expect(mine.rows[0].n).toBe(1);
    expect(theirs.rows[0].n).toBe(0);
  });

  it("hindi makakasulat sa usapan ng iba", async () => {
    const conversation = await asUser(USER_A, () =>
      db.query<{ id: string }>(`select id from public.chat_conversations limit 1`),
    );
    const id = conversation.rows[0].id;

    await expect(
      asUser(USER_B, () =>
        db.query(
          `insert into public.chat_messages (user_id, role, content, conversation_id)
           values ('${USER_B}', 'user', 'pakikialam', '${id}')`,
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("umuusog ang usapan kapag may bagong mensahe", async () => {
    const conversation = await asUser(USER_A, () =>
      db.query<{ id: string }>(`select id from public.chat_conversations limit 1`),
    );
    const id = conversation.rows[0].id;

    await asUser(USER_A, () =>
      db.query(
        `update public.chat_conversations set updated_at = now() - interval '1 hour' where id = '${id}'`,
      ),
    );

    await asUser(USER_A, () =>
      db.query(
        `insert into public.chat_messages (user_id, role, content, conversation_id)
         values ('${USER_A}', 'user', 'kumusta', '${id}')`,
      ),
    );

    const row = await asUser(USER_A, () =>
      db.query<{ recent: boolean }>(
        `select updated_at > now() - interval '5 minutes' as recent
           from public.chat_conversations where id = '${id}'`,
      ),
    );
    expect(row.rows[0].recent).toBe(true);
  });

  it("pagbukas ng usapan, burado rin ang mga mensahe", async () => {
    const conversation = await asUser(USER_A, () =>
      db.query<{ id: string }>(`select id from public.chat_conversations limit 1`),
    );
    const id = conversation.rows[0].id;

    await asUser(USER_A, () =>
      db.query(
        `insert into public.chat_messages (user_id, role, content, conversation_id)
         values ('${USER_A}', 'assistant', 'sagot', '${id}')`,
      ),
    );

    const before = await asUser(USER_A, () =>
      db.query<{ n: number }>(
        `select count(*)::int as n from public.chat_messages where conversation_id = '${id}'`,
      ),
    );
    expect(before.rows[0].n).toBeGreaterThan(0);

    await asUser(USER_A, () => db.query(`delete from public.chat_conversations where id = '${id}'`));

    const after = await asUser(USER_A, () =>
      db.query<{ n: number }>(
        `select count(*)::int as n from public.chat_messages where conversation_id = '${id}'`,
      ),
    );
    expect(after.rows[0].n).toBe(0);
  });

  it("isang usapan lang ang ginagawa para sa mga dating mensahe", async () => {
    // Legacy: mensahe na walang conversation_id (galing sa flat history).
    await db.exec(`
      insert into public.chat_messages (user_id, role, content)
      values ('${USER_C}', 'user', 'lumang tanong'), ('${USER_C}', 'assistant', 'lumang sagot');
    `);

    await db.exec(MIGRATION);
    await db.exec(MIGRATION);

    const conversations = await db.query<{ id: string; title: string; n: number }>(`
      select c.id, c.title, count(m.id)::int as n
        from public.chat_conversations c
        left join public.chat_messages m on m.conversation_id = c.id
       where c.user_id = '${USER_C}'
       group by c.id, c.title
    `);

    expect(conversations.rows).toHaveLength(1);
    expect(conversations.rows[0].title).toBe("Mga dating usapan");
    expect(conversations.rows[0].n).toBe(2);
  });

  it("hindi makakabasa ng mensahe ng iba", async () => {
    const rows = await asUser(USER_B, () =>
      db.query<{ n: number }>(
        `select count(*)::int as n from public.chat_messages where user_id = '${USER_C}'`,
      ),
    );
    expect(rows.rows[0].n).toBe(0);
  });
});
