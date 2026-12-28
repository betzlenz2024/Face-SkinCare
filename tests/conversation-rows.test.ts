import { describe, expect, it } from "vitest";
import { normalizeConversationRows } from "@/lib/conversation-rows";

describe("normalizeConversationRows", () => {
  it("ginagawang false ang kulang o null na pinned", () => {
    const rows = normalizeConversationRows([
      { id: "a", title: "Gi" },
      { id: "b", title: "El Fili", pinned: null },
    ]);

    expect(rows.map((row) => row.pinned)).toEqual([false, false]);
  });

  it("pinapanatili ang totoong pinned", () => {
    const rows = normalizeConversationRows([{ id: "a", title: "Gi", pinned: true }]);

    expect(rows[0].pinned).toBe(true);
  });

  it("hindi binabago ang ibang field", () => {
    const rows = normalizeConversationRows([
      { id: "a", title: "Gi", updated_at: "2026-03-10T00:00:00.000Z" },
    ]);

    expect(rows[0]).toMatchObject({
      id: "a",
      title: "Gi",
      updated_at: "2026-03-10T00:00:00.000Z",
    });
  });
});
