import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { estimateTokens } from "@/lib/tokens";
import { estimateVisionInputTokens, imageDataUrl } from "@/lib/ocr";

export function buildChatImageMessage(
  filename: string,
  bytes: Uint8Array,
  mime: string,
): { message: ChatCompletionMessageParam; tokens: number } {
  const label = `[Attached image: ${filename}. Inspect the original image directly and answer the user's question.]`;
  return {
    message: {
      role: "user",
      content: [
        { type: "text", text: label },
        { type: "image_url", image_url: { url: imageDataUrl(bytes, mime) } },
      ],
    },
    tokens: estimateTokens(label) + 4 + estimateVisionInputTokens(bytes),
  };
}
