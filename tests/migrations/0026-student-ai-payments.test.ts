import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, makeDb, migration, seedUsers, USER_A, USER_B } from "../helpers/db";

describe("0026 — payment orders, GCash evidence, G$ quotes, chat data", () => {
  let db: Awaited<ReturnType<typeof makeDb>>;
  let basicPlanId: string;
  let orderA: string;
  let orderB: string;

  beforeAll(async () => {
    db = await makeDb();
    await db.exec(migration("0025_student_ai_ledger.sql"));
    await db.exec(migration("0026_student_ai_payments.sql"));
    await seedUsers(db, [USER_A, USER_B]);

    const plan = await db.query(`select id from public.plan_versions where plan_code = 'basic'`);
    basicPlanId = (plan.rows[0] as { id: string }).id;

    const orders = await db.query(`
      insert into public.payment_orders (user_id, plan_version_id, method, amount_php_centavos)
      values
        ('${USER_A}', '${basicPlanId}', 'gcash', 4900),
        ('${USER_B}', '${basicPlanId}', 'gooddollar', 4900)
      returning id, user_id
    `);
    orderA = (orders.rows.find((r) => (r as { user_id: string }).user_id === USER_A) as { id: string }).id;
    orderB = (orders.rows.find((r) => (r as { user_id: string }).user_id === USER_B) as { id: string }).id;
  });

  afterAll(async () => {
    await db.close();
  });

  it("tumanggap lang ng gcash o gooddollar", async () => {
    await expect(
      db.exec(`
        insert into public.payment_orders (user_id, plan_version_id, method, amount_php_centavos)
        values ('${USER_A}', '${basicPlanId}', 'paypal', 4900)
      `),
    ).rejects.toThrow(/check constraint/i);
  });

  it("hindi matanggap ang parehong receipt file nang dalawang beses", async () => {
    await db.exec(`
      insert into public.gcash_evidence (order_id, reference_raw, normalized_reference, object_key, file_sha256)
      values ('${orderA}', 'Ref 123', '123', 'receipts/a.jpg', 'sha-a')
    `);
    await expect(
      db.exec(`
        insert into public.gcash_evidence (order_id, reference_raw, normalized_reference, object_key, file_sha256)
        values ('${orderB}', 'Ref 123', '123', 'receipts/b.jpg', 'sha-a')
      `),
    ).rejects.toThrow(/duplicate key|unique/i);
  });

  it("isang verified receipt kada reference", async () => {
    await db.exec(`
      insert into public.gcash_receipts (receiver_id, normalized_reference, verified_amount_php_centavos, received_at)
      values ('gcash-main', '1234567', 4900, now())
    `);
    await expect(
      db.exec(`
        insert into public.gcash_receipts (receiver_id, normalized_reference, verified_amount_php_centavos, received_at)
        values ('gcash-main', '1234567', 4900, now())
      `),
    ).rejects.toThrow(/duplicate key|unique/i);
  });

  it("isang allocation kada source event", async () => {
    await db.exec(`
      insert into public.payment_allocations (order_id, source_type, source_id, amount_php_centavos)
      values ('${orderA}', 'chain_event', '33333333-3333-3333-3333-333333333333', 4900)
    `);
    await expect(
      db.exec(`
        insert into public.payment_allocations (order_id, source_type, source_id, amount_php_centavos)
        values ('${orderB}', 'chain_event', '33333333-3333-3333-3333-333333333333', 4900)
      `),
    ).rejects.toThrow(/duplicate key|unique/i);
  });

  it("isang chain event kada (chain, tx, log)", async () => {
    await db.exec(`
      insert into public.chain_events (chain_id, tx_hash, log_index, token_contract, sender, receiver, amount_atomic)
      values (42220, '0xabc', 3, '0x62B8', '0xsender', '0xreceiver', 21780000000000000000000)
    `);
    await expect(
      db.exec(`
        insert into public.chain_events (chain_id, tx_hash, log_index, token_contract, sender, receiver, amount_atomic)
        values (42220, '0xabc', 3, '0x62B8', '0xsender', '0xreceiver', 1)
      `),
    ).rejects.toThrow(/duplicate key|unique/i);
  });

  it("ang subscription ay naka-link sa order na nagbayad", async () => {
    await db.exec(`
      insert into public.subscriptions (user_id, plan_version_id, payment_order_id, ends_at)
      values ('${USER_A}', '${basicPlanId}', '${orderA}', now() + interval '30 days')
    `);
    await expect(
      db.exec(`
        insert into public.subscriptions (user_id, plan_version_id, payment_order_id, ends_at)
        values ('${USER_B}', '${basicPlanId}', '${orderA}', now() + interval '30 days')
      `),
    ).rejects.toThrow(/duplicate key|unique/i);
  });

  it("hindi makikita ng user ang order ng iba", async () => {
    const own = await asUser(db, USER_A, () =>
      db.query(`select id from public.payment_orders where id = '${orderA}'`),
    );
    expect(own.rows).toHaveLength(1);

    const others = await asUser(db, USER_B, () =>
      db.query(`select id from public.payment_orders where id = '${orderA}'`),
    );
    expect(others.rows).toHaveLength(0);
  });

  it("sariling conversation at messages lang ang kayang hawakan", async () => {
    const created = await asUser(db, USER_A, () =>
      db.query(`insert into public.conversations (owner_user_id, name) values ('${USER_A}', 'Math') returning id`),
    );
    const conversationId = (created.rows[0] as { id: string }).id;

    await asUser(db, USER_A, () =>
      db.exec(`insert into public.messages (conversation_id, role, content) values ('${conversationId}', 'user', 'hi')`),
    );

    const readByB = await asUser(db, USER_B, () =>
      db.query(`select id from public.messages where conversation_id = '${conversationId}'`),
    );
    expect(readByB.rows).toHaveLength(0);

    await expect(
      asUser(db, USER_B, () =>
        db.exec(`insert into public.messages (conversation_id, role, content) values ('${conversationId}', 'user', 'sneak')`),
      ),
    ).rejects.toThrow(/row-level security|permission denied/i);

    await expect(
      asUser(db, USER_B, () =>
        db.exec(`insert into public.conversations (owner_user_id) values ('${USER_A}')`),
      ),
    ).rejects.toThrow(/row-level security|permission denied/i);
  });
});
