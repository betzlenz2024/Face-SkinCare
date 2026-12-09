import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, makeDb, migration, seedUsers, USER_A, USER_B } from "../helpers/db";

describe("0023 — private OpenAI scan images", () => {
  let db: Awaited<ReturnType<typeof makeDb>>;

  beforeAll(async () => {
    db = await makeDb();
    await db.exec(`
      create schema storage;
      create table storage.buckets (
        id text primary key,
        name text not null,
        public boolean not null,
        file_size_limit bigint,
        allowed_mime_types text[]
      );
      create table storage.objects (
        id bigint generated always as identity primary key,
        bucket_id text not null,
        name text not null
      );
      create or replace function storage.foldername(object_name text)
      returns text[] language sql immutable as $$
        select string_to_array(object_name, '/')
      $$;
      alter table storage.objects enable row level security;
      grant usage on schema storage to authenticated;
      grant select, insert, delete on storage.objects to authenticated;
    `);
    await db.exec(migration("0023_openai_scan_images.sql"));
    await seedUsers(db, [USER_A, USER_B]);
  });

  afterAll(async () => {
    await db.close();
  });

  it("creates a private bucket limited to supported image formats", async () => {
    const result = await db.query<{ public: boolean; file_size_limit: number; allowed_mime_types: string[] }>(
      "select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'scan-images'",
    );
    expect(result.rows[0]).toEqual({
      public: false,
      file_size_limit: 2500000,
      allowed_mime_types: ["image/jpeg", "image/png", "image/webp"],
    });
  });

  it("allows upload, read, and delete only inside the authenticated user's folder", async () => {
    await asUser(db, USER_A, () =>
      db.exec("insert into storage.objects (bucket_id, name) values ('scan-images', '11111111-1111-1111-1111-111111111111/scan-a/front.jpg')"),
    );
    await asUser(db, USER_B, () =>
      db.exec("insert into storage.objects (bucket_id, name) values ('scan-images', '22222222-2222-2222-2222-222222222222/scan-b/front.jpg')"),
    );

    const visibleToA = await asUser(db, USER_A, () =>
      db.query<{ name: string }>("select name from storage.objects where bucket_id = 'scan-images' order by name"),
    );
    expect(visibleToA.rows.map((row) => row.name)).toEqual([
      "11111111-1111-1111-1111-111111111111/scan-a/front.jpg",
    ]);

    await expect(
      asUser(db, USER_A, () =>
        db.exec("insert into storage.objects (bucket_id, name) values ('scan-images', '22222222-2222-2222-2222-222222222222/forged/front.jpg')"),
      ),
    ).rejects.toThrow(/row-level security/i);

    await asUser(db, USER_A, () =>
      db.exec("delete from storage.objects where bucket_id = 'scan-images' and name = '11111111-1111-1111-1111-111111111111/scan-a/front.jpg'"),
    );
    const remaining = await db.query<{ count: number }>("select count(*) as count from storage.objects where bucket_id = 'scan-images'");
    expect(remaining.rows[0].count).toBe(1);
  });

  it("is idempotent", async () => {
    await expect(db.exec(migration("0023_openai_scan_images.sql"))).resolves.not.toThrow();
  });
});
