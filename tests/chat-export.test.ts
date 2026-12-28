import { describe, expect, it } from "vitest";
import {
  EXPORT_FORMAT,
  MAX_IMPORT_CONVERSATIONS,
  MAX_MESSAGE_CHARS,
  buildChatExport,
  exportTitle,
  parseChatExport,
  safeTimestamp,
} from "@/lib/chat-export";

const conversation = {
  title: "Chapter 8",
  messages: [
    { role: "user" as const, content: "Ano ang Chapter 8?" },
    { role: "assistant" as const, content: "Ito ang tungkol sa…" },
  ],
};

describe("pag-export", () => {
  it("may pangalan at bersyon ang file", () => {
    const exported = buildChatExport([conversation], new Date("2026-12-12T00:00:00Z"));

    expect(exported.format).toBe(EXPORT_FORMAT);
    expect(exported.version).toBe(1);
    expect(exported.exported_at).toBe("2026-12-12T00:00:00.000Z");
    expect(exported.conversations).toHaveLength(1);
  });

  it("pamagat mula sa unang tanong kapag wala sa file", () => {
    expect(exportTitle({ messages: conversation.messages })).toBe("Ano ang Chapter 8?");
  });

  it("gumagamit ng ibinigay na pamagat", () => {
    expect(exportTitle(conversation)).toBe("Chapter 8");
  });
});

describe("pag-import", () => {
  it("tumatanggap ng export na gawa ng app", () => {
    const result = parseChatExport(buildChatExport([conversation]));

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.conversations[0].messages).toHaveLength(2);
  });

  it("tinatanggihan ang file na hindi galing sa app", () => {
    const result = parseChatExport({ conversations: [] });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/format/);
  });

  it("tinatanggihan ang maling role", () => {
    const result = parseChatExport({
      format: EXPORT_FORMAT,
      version: 1,
      conversations: [{ messages: [{ role: "system", content: "x" }] }],
    });

    expect(result.ok).toBe(false);
  });

  it("tinatanggihan ang sobrang habang mensahe", () => {
    const result = parseChatExport({
      format: EXPORT_FORMAT,
      version: 1,
      conversations: [
        { messages: [{ role: "user", content: "a".repeat(MAX_MESSAGE_CHARS + 1) }] },
      ],
    });

    expect(result.ok).toBe(false);
  });

  it("tinatanggihan ang sobrang daming usapan", () => {
    const result = parseChatExport({
      format: EXPORT_FORMAT,
      version: 1,
      conversations: Array.from({ length: MAX_IMPORT_CONVERSATIONS + 1 }, () => conversation),
    });

    expect(result.ok).toBe(false);
  });

  it("hinuhulog ang blangkong mensahe at usapan", () => {
    const result = parseChatExport({
      format: EXPORT_FORMAT,
      version: 1,
      conversations: [
        { messages: [{ role: "user", content: "   " }] },
        { title: "May laman", messages: [{ role: "user", content: "tanong" }] },
      ],
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.conversations).toHaveLength(1);
      expect(result.conversations[0].title).toBe("May laman");
    }
  });

  it("walang maki-import kapag lahat blangko", () => {
    const result = parseChatExport({
      format: EXPORT_FORMAT,
      version: 1,
      conversations: [{ messages: [{ role: "user", content: "  " }] }],
    });

    expect(result.ok).toBe(false);
  });
});

describe("safeTimestamp", () => {
  it("ginagamit ang petsa sa file", () => {
    expect(safeTimestamp("2026-01-02T03:04:05Z", Date.now())).toBe("2026-01-02T03:04:05.000Z");
  });

  it("bumabalik sa ngayon kapag basag ang petsa", () => {
    const now = Date.parse("2026-12-12T00:00:00Z");
    expect(safeTimestamp("hindi petsa", now)).toBe("2026-12-12T00:00:00.000Z");
    expect(safeTimestamp(undefined, now)).toBe("2026-12-12T00:00:00.000Z");
  });
});
