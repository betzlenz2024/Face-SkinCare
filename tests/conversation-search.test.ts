import { describe, expect, it } from "vitest";
import { filterConversations } from "@/lib/conversation-search";

const chats = [
  { id: "1", title: "Chapter 8: Photosynthesis" },
  { id: "2", title: "Kabanata 3: El Filibusterismo" },
  { id: "3", title: "Photosynthesis vs respiration" },
];

describe("filterConversations", () => {
  it("walang hinahanap, lahat ibinabalik", () => {
    expect(filterConversations(chats, "")).toHaveLength(3);
    expect(filterConversations(chats, "   ")).toHaveLength(3);
  });

  it("hindi sensitibo sa malaking titik", () => {
    expect(filterConversations(chats, "PHOTOSYNTHESIS").map((c) => c.id)).toEqual(["1", "3"]);
  });

  it("kailangan lahat ng salita", () => {
    expect(filterConversations(chats, "chapter photosynthesis").map((c) => c.id)).toEqual(["1"]);
    expect(filterConversations(chats, "chapter respiration")).toHaveLength(0);
  });

  it("hindi sensitibo sa order ng salita", () => {
    expect(filterConversations(chats, "photosynthesis chapter").map((c) => c.id)).toEqual(["1"]);
  });

  it("hindi sensitibo sa accent", () => {
    expect(filterConversations([{ id: "x", title: "Kabanátá 3" }], "kabanata")).toHaveLength(1);
  });

  it("walang tugma, walang ibinabalik", () => {
    expect(filterConversations(chats, "physics")).toHaveLength(0);
  });

  it("hindi ginalaw ang orihinal", () => {
    const original = chats.slice();
    filterConversations(chats, "chapter");
    expect(chats).toEqual(original);
  });
});
