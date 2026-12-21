import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, makeDb, migration, seedUsers, USER_A, USER_B } from "../helpers/db";

describe("0032 — ibalik ang chat_messages", () => {
  let db: Awaited<ReturnType<typeof makeDb>>;

  beforeAll(async () => {
    db = await makeDb();
    await seedUsers(db, [USER_A, USER_B]);
    // Dalawang beses: dapat idempotent.
    await db.exec(migration("0032_student_ai_restore_chat.sql"));
    await db.exec(migration("0032_student_ai_restore_chat.sql"));
  });

  afterAll(async () => {
    await db.close();
  });

  it("nabuo ang table at ang index", async () => {
    const table = await db.query(
      `select 1 from information_schema.tables where table_schema = 'public' and table_name = 'chat_messages'`,
    );
    expect(table.rows.length).toBe(1);

    const index = await db.query(
      `select 1 from pg_indexes where schemaname = 'public' and indexname = 'chat_messages_user_created_idx'`,
    );
    expect(index.rows.length).toBe(1);
  });

  it("nakakapag-insert at nakakabasa ng sariling mensahe", async () => {
    await asUser(db, USER_A, () =>
      db.query(
        `insert into public.chat_messages (user_id, role, content)
         values ('${USER_A}', 'user', 'Ano ang water cycle?')`,
      ),
    );

    const own = await asUser(db, USER_A, () =>
      db.query(`select content from public.chat_messages where user_id = '${USER_A}'`),
    );
    expect(own.rows.length).toBe(1);

    const others = await asUser(db, USER_B, () =>
      db.query(`select id from public.chat_messages`),
    );
    expect(others.rows.length).toBe(0);
  });

  it("hindi matanggap ang ibang role", async () => {
    await expect(
      db.exec(
        `insert into public.chat_messages (user_id, role, content)
         values ('${USER_A}', 'admin', 'hindi dapat')`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);
  });
});
