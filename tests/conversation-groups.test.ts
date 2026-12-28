import { describe, expect, it } from "vitest";
import { groupByDay } from "@/lib/conversation-groups";

// Lunes, 10 Marso 2026, 12:00 lokal.
const now = new Date(2026, 2, 10, 12, 0, 0).getTime();
const at = (daysAgo: number, hour = 9) =>
  new Date(2026, 2, 10 - daysAgo, hour, 0, 0).toISOString();

describe("groupByDay", () => {
  it("hinihiwalay ang ngayon, kahapon, linggo at mas luma", () => {
    const groups = groupByDay(
      [
        { id: "a", updated_at: at(0) },
        { id: "b", updated_at: at(1) },
        { id: "c", updated_at: at(3) },
        { id: "d", updated_at: at(30) },
      ],
      now,
    );

    expect(groups.map((group) => group.key)).toEqual(["today", "yesterday", "week", "older"]);
    expect(groups[0].items.map((item) => item.id)).toEqual(["a"]);
  });

  it("hindi naglalabas ng walang laman na grupo", () => {
    const groups = groupByDay([{ id: "a", updated_at: at(2) }], now);

    expect(groups).toHaveLength(1);
    expect(groups[0].key).toBe("week");
  });

  it("pinapanatili ang ayos sa loob ng grupo", () => {
    const groups = groupByDay(
      [
        { id: "bago", updated_at: at(0, 11) },
        { id: "luma", updated_at: at(0, 8) },
      ],
      now,
    );

    expect(groups[0].items.map((item) => item.id)).toEqual(["bago", "luma"]);
  });

  it("inilalagay sa mas luma ang usapang walang oras", () => {
    const groups = groupByDay([{ id: "x" }, { id: "y", updated_at: null }], now);

    expect(groups[0].key).toBe("older");
    expect(groups[0].items).toHaveLength(2);
  });

  it("may Filipino at English na pamagat", () => {
    const groups = groupByDay([{ id: "a", updated_at: at(0) }], now);

    expect(groups[0].label).toEqual({ en: "Today", fil: "Ngayon" });
  });
});
