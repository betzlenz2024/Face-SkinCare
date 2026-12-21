import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asUser, makeDb, migration, seedUsers, USER_A, USER_B } from "../helpers/db";

type Result = {
  ok: boolean;
  reason?: string;
  order_id?: string;
  reused?: boolean;
  amount_php_centavos?: number;
  status?: string;
  replay?: boolean;
  subscription_id?: string;
  subscription_status?: string;
  credits?: number;
  available?: number;
};

describe("0029 — GCash order, receipt, approval", () => {
  let db: Awaited<ReturnType<typeof makeDb>>;

  const call = (userId: string, sql: string) =>
    asUser(db, userId, async () => {
      const r = await db.query<{ r: Result }>(`select ${sql} as r`);
      return r.rows[0].r;
    });

  const createOrder = (userId: string, plan: string) =>
    call(userId, `public.create_gcash_order('${plan}')`);

  const submit = (userId: string, orderId: string, ref: string, hash: string) =>
    call(
      userId,
      `public.submit_gcash_receipt('${orderId}', '${ref}', '${userId}/r.jpg', '${hash}')`,
    );

  const review = (userId: string, orderId: string, decision: string, ref: string | null = null) =>
    call(
      userId,
      `public.review_gcash_order('${orderId}', '${decision}', ${ref ? `'${ref}'` : "null"}, 'test')`,
    );

  beforeAll(async () => {
    db = await makeDb();
    await db.exec(migration("0025_student_ai_ledger.sql"));
    await db.exec(migration("0026_student_ai_payments.sql"));
    await db.exec(migration("0027_student_ai_reserve.sql"));
    await db.exec(migration("0028_student_ai_credit_summary.sql"));
    await db.exec(migration("0029_student_ai_gcash.sql"));
    await seedUsers(db, [USER_A, USER_B]);
    await db.exec(`update public.profiles set is_admin = true where id = '${USER_A}'`);
  });

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    await db.exec(`
      delete from public.payment_allocations;
      delete from public.gcash_evidence;
      delete from public.gcash_receipts;
      delete from public.credit_entries;
      delete from public.credit_lots;
      delete from public.subscriptions;
      delete from public.payment_orders;
    `);
  });

  it("gumagawa ng order na may selyadong presyo", async () => {
    const r = await createOrder(USER_B, "basic");
    expect(r.ok).toBe(true);
    expect(r.amount_php_centavos).toBe(4900);
    expect(r.status).toBe("created");

    const row = await db.query(
      `select amount_php_centavos, method, status from public.payment_orders where id = '${r.order_id}'`,
    );
    expect(row.rows[0]).toMatchObject({ amount_php_centavos: 4900, method: "gcash", status: "created" });
  });

  it("hindi nagdodoble ng order para sa parehong plan", async () => {
    const first = await createOrder(USER_B, "basic");
    const second = await createOrder(USER_B, "basic");
    expect(second.reused).toBe(true);
    expect(second.order_id).toBe(first.order_id);
  });

  it("walang order para sa trial", async () => {
    const r = await createOrder(USER_B, "trial");
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("unknown_plan");
  });

  it("tumatanggap ng receipt at naghihintay ng review", async () => {
    const order = await createOrder(USER_B, "basic");
    const r = await submit(USER_B, order.order_id!, "Ref 123 456", "hash-1");
    expect(r.ok).toBe(true);
    expect(r.status).toBe("pending_review");

    const row = await db.query(`select status from public.payment_orders where id = '${order.order_id}'`);
    expect((row.rows[0] as { status: string }).status).toBe("pending_review");
  });

  it("hindi matanggap ang parehong larawan nang dalawang beses", async () => {
    const order = await createOrder(USER_B, "basic");
    expect((await submit(USER_B, order.order_id!, "Ref 111", "hash-1")).ok).toBe(true);
    const again = await submit(USER_B, order.order_id!, "Ref 222", "hash-1");
    expect(again.ok).toBe(false);
    expect(again.reason).toBe("duplicate_receipt");
  });

  it("hindi matanggap ang masyadong maikling reference", async () => {
    const order = await createOrder(USER_B, "basic");
    const r = await submit(USER_B, order.order_id!, "12", "hash-x");
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("invalid_reference");
  });

  it("hindi kayang mag-upload sa order ng iba", async () => {
    const order = await createOrder(USER_B, "basic");
    const r = await submit(USER_A, order.order_id!, "Ref 999", "hash-y");
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("not_found");
  });

  it("admin lang ang makaka-approve", async () => {
    const order = await createOrder(USER_B, "basic");
    await submit(USER_B, order.order_id!, "Ref 555", "hash-2");
    await expect(review(USER_B, order.order_id!, "approve")).rejects.toThrow(/admin only/i);
  });

  it("ang approval ay gumagawa ng subscription at credits", async () => {
    const order = await createOrder(USER_B, "basic");
    await submit(USER_B, order.order_id!, "Ref 777", "hash-3");
    const r = await review(USER_A, order.order_id!, "approve");

    expect(r.ok).toBe(true);
    expect(r.status).toBe("activated");
    expect(r.credits).toBe(150);
    expect(r.subscription_status).toBe("active");

    const summary = await call(USER_B, "public.credit_summary()");
    expect(summary.available).toBe(150);

    const alloc = await db.query(
      `select amount_php_centavos, source_type from public.payment_allocations where order_id = '${order.order_id}'`,
    );
    expect(alloc.rows[0]).toMatchObject({ amount_php_centavos: 4900, source_type: "gcash_receipt" });
  });

  it("idempotent ang approval: walang dobleng credits", async () => {
    const order = await createOrder(USER_B, "basic");
    await submit(USER_B, order.order_id!, "Ref 888", "hash-4");
    await review(USER_A, order.order_id!, "approve");
    const again = await review(USER_A, order.order_id!, "approve");

    expect(again.replay).toBe(true);
    const lots = await db.query(`select count(*)::int as n from public.credit_lots where user_id = '${USER_B}'`);
    expect((lots.rows[0] as { n: number }).n).toBe(1);
  });

  it("hindi kayang gamitin ang parehong reference sa dalawang order", async () => {
    const first = await createOrder(USER_B, "basic");
    await submit(USER_B, first.order_id!, "Ref 999888", "hash-5");
    expect((await review(USER_A, first.order_id!, "approve")).ok).toBe(true);

    const second = await createOrder(USER_B, "plus");
    await submit(USER_B, second.order_id!, "Ref 999888", "hash-6");
    const r = await review(USER_A, second.order_id!, "approve");

    expect(r.ok).toBe(false);
    expect(r.reason).toBe("duplicate_reference");

    const row = await db.query(`select status from public.payment_orders where id = '${second.order_id}'`);
    expect((row.rows[0] as { status: string }).status).toBe("pending_review");
  });

  it("ang decline ay walang credits", async () => {
    const order = await createOrder(USER_B, "basic");
    await submit(USER_B, order.order_id!, "Ref 123321", "hash-7");
    const r = await review(USER_A, order.order_id!, "decline");

    expect(r.ok).toBe(true);
    expect(r.status).toBe("declined");

    const lots = await db.query(`select count(*)::int as n from public.credit_lots where user_id = '${USER_B}'`);
    expect((lots.rows[0] as { n: number }).n).toBe(0);
  });

  it("queued ang renewal kapag may active pa", async () => {
    const first = await createOrder(USER_B, "basic");
    await submit(USER_B, first.order_id!, "Ref 100001", "hash-8");
    await review(USER_A, first.order_id!, "approve");

    const second = await createOrder(USER_B, "plus");
    await submit(USER_B, second.order_id!, "Ref 100002", "hash-9");
    const r = await review(USER_A, second.order_id!, "approve");

    expect(r.subscription_status).toBe("queued");

    const sub = await db.query(`
      select s.status, s.starts_at > now() as starts_later
      from public.subscriptions s
      where s.payment_order_id = '${second.order_id}'
    `);
    expect(sub.rows[0]).toMatchObject({ status: "queued", starts_later: true });
  });
});
