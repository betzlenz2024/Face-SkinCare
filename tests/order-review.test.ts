import { describe, expect, it } from "vitest";
import { isReviewable, orderStatusLabel, reviewErrorMessage } from "@/lib/order-review";

describe("isReviewable", () => {
  it("pending_review lang ang maaaring i-approve", () => {
    expect(isReviewable("pending_review")).toBe(true);
    expect(isReviewable("created")).toBe(false);
    expect(isReviewable("declined")).toBe(false);
    expect(isReviewable("activated")).toBe(false);
  });
});

describe("orderStatusLabel", () => {
  it("isinasalin ang status para sa admin", () => {
    expect(orderStatusLabel("created", "fil")).toBe("Wala pang proof");
    expect(orderStatusLabel("pending_review", "fil")).toBe("Handa nang i-review");
    expect(orderStatusLabel("created", "en")).toBe("No proof yet");
  });

  it("hindi itinatago ang hindi kilalang status", () => {
    expect(orderStatusLabel("awaiting_transfer", "fil")).toBe("awaiting_transfer");
  });
});

describe("reviewErrorMessage", () => {
  it("ipinapaliwanag ang not_reviewable kapag wala pang resibo", () => {
    const message = reviewErrorMessage("not_reviewable", "created", "fil");

    expect(message).toContain("Wala pang resibo");
    expect(message).not.toContain("not_reviewable");
  });

  it("isinasama ang totoong status kapag iba ang dahilan", () => {
    expect(reviewErrorMessage("not_reviewable", "declined", "fil")).toContain("declined");
  });

  it("may sagot sa bawat kilalang dahilan", () => {
    for (const reason of ["not_found", "duplicate_receipt", "order_closed", "invalid_reference", "unauthenticated"]) {
      expect(reviewErrorMessage(reason, null, "fil")).not.toBe(reason);
    }
  });

  it("bumabalik sa hilaw na dahilan kung hindi kilala", () => {
    expect(reviewErrorMessage("kakaiba", null, "fil")).toBe("kakaiba");
  });
});
