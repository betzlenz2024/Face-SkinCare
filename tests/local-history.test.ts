import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  MAX_CONVERSATIONS,
  forgetLocalData,
  loadConversations,
  loadDocuments,
  loadMessages,
  replaceConversations,
  replaceMessages,
  saveDocument,
} from "@/lib/local-history";

const pedro = "user-pedro";
const maria = "user-maria";

const conversation = (id: string, updatedAt = "2026-12-01T00:00:00Z") => ({
  id,
  title: `Usapan ${id}`,
  updated_at: updatedAt,
});

beforeEach(async () => {
  await forgetLocalData();
});

describe("lokal na kopya ng usapan", () => {
  it("binabalik ang mga naka-save, pinakabago muna", async () => {
    await replaceConversations(pedro, [
      conversation("a", "2026-12-01T00:00:00Z"),
      conversation("b", "2026-12-02T00:00:00Z"),
    ]);

    const rows = await loadConversations(pedro);
    expect(rows.map((row) => row.id)).toEqual(["b", "a"]);
  });

  it("hindi naghahalo ang dalawang estudyante sa isang device", async () => {
    await replaceConversations(pedro, [conversation("a")]);
    await replaceConversations(maria, [conversation("b")]);

    expect((await loadConversations(pedro)).map((row) => row.id)).toEqual(["a"]);
    expect((await loadConversations(maria)).map((row) => row.id)).toEqual(["b"]);
  });

  it("tinatanggal ang usapang wala na sa server", async () => {
    await replaceConversations(pedro, [conversation("a"), conversation("b")]);
    await replaceConversations(pedro, [conversation("b")]);

    expect((await loadConversations(pedro)).map((row) => row.id)).toEqual(["b"]);
  });

  it("pinapanatili ang limitasyon ng listahan", async () => {
    const many = Array.from({ length: MAX_CONVERSATIONS + 10 }, (_, index) =>
      conversation(`c${index}`),
    );
    await replaceConversations(pedro, many);

    expect(await loadConversations(pedro)).toHaveLength(MAX_CONVERSATIONS);
  });
});

describe("lokal na kopya ng mensahe", () => {
  it("binabalik sa tamang ayos", async () => {
    await replaceMessages(pedro, "conv-1", [
      { role: "user", content: "una" },
      { role: "assistant", content: "ikalawa" },
      { role: "user", content: "ikatlo" },
    ]);

    const rows = await loadMessages(pedro, "conv-1");
    expect(rows.map((row) => row.content)).toEqual(["una", "ikalawa", "ikatlo"]);
  });

  it("hindi naghahalo ang mga usapan", async () => {
    await replaceMessages(pedro, "conv-1", [{ role: "user", content: "isa" }]);
    await replaceMessages(pedro, "conv-2", [{ role: "user", content: "dalawa" }]);

    expect((await loadMessages(pedro, "conv-1")).map((row) => row.content)).toEqual(["isa"]);
    expect((await loadMessages(pedro, "conv-2")).map((row) => row.content)).toEqual(["dalawa"]);
  });

  it("pinapalitan ang dating kopya, hindi dinaragdagan", async () => {
    await replaceMessages(pedro, "conv-1", [
      { role: "user", content: "una" },
      { role: "assistant", content: "ikalawa" },
    ]);
    await replaceMessages(pedro, "conv-1", [{ role: "user", content: "una" }]);

    expect(await loadMessages(pedro, "conv-1")).toHaveLength(1);
  });

  it("walang laman na usapan ay walang ibinabalik", async () => {
    expect(await loadMessages(pedro, "wala")).toEqual([]);
  });
});

describe("lokal na kopya ng dokumento", () => {
  it("naka-save at nababasa", async () => {
    await saveDocument(pedro, { id: "doc-1", filename: "thesis.pdf", pages: 120 });

    expect(await loadDocuments(pedro)).toEqual([
      { id: "doc-1", filename: "thesis.pdf", pages: 120 },
    ]);
  });
});

describe("paglilinis", () => {
  it("binubura ang lahat ng kopya sa sign out", async () => {
    await replaceConversations(pedro, [conversation("a")]);
    await replaceMessages(pedro, "a", [{ role: "user", content: "hi" }]);
    await replaceConversations(maria, [conversation("b")]);

    await forgetLocalData();

    expect(await loadConversations(pedro)).toEqual([]);
    expect(await loadMessages(pedro, "a")).toEqual([]);
    expect(await loadConversations(maria)).toEqual([]);
  });
});
