import { describe, expect, it } from "vitest";
import { buildChatImageMessage } from "@/lib/chat-image";
import { estimateTokens } from "@/lib/tokens";
import { estimateVisionInputTokens } from "@/lib/ocr";

describe("buildChatImageMessage", () => {
  it("puts the original image bytes in a multimodal user message", () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x01]);
    const { message, tokens } = buildChatImageMessage("photo.jpg", bytes, "image/jpeg");

    expect(message.role).toBe("user");
    if (message.role !== "user" || !Array.isArray(message.content)) {
      throw new Error("expected multimodal user content");
    }

    expect(message.content[0]).toEqual({
      type: "text",
      text: "[Attached image: photo.jpg. Inspect the original image directly and answer the user's question.]",
    });
    expect(message.content[1]).toEqual({
      type: "image_url",
      image_url: { url: `data:image/jpeg;base64,${Buffer.from(bytes).toString("base64")}` },
    });
    expect(tokens).toBe(
      estimateTokens((message.content[0] as { text: string }).text) +
        4 +
        estimateVisionInputTokens(bytes),
    );
  });
});
