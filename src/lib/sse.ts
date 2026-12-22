export type ChatEvent =
  | { type: "delta"; text: string }
  | { type: "notice"; kind: "limit" | "upgrade"; message: string; outputLimit?: number }
  | {
      type: "done";
      truncated: boolean;
      outputLimit: number;
      credits: {
        reserved: number | null;
        charged: number | null;
        variance: number;
        available: number | null;
        plan_code: string | null;
        is_trial: boolean;
      };
      usage: { input_tokens: number; output_tokens: number; reasoning_tokens: number; calls: number };
      searchRemaining: number;
      conversationId?: string | null;
      conversationTitle?: string | null;
    }
  | { type: "error"; message: string; code?: string };

/** Isang SSE frame kada event; JSON ang payload para hindi na kailangang i-parse ang text. */
export function encodeEvent(event: ChatEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

/**
 * Hinahati ang stream sa frames kahit pa pira-piraso ang chunk na dumating:
 * ang isang JSON ay pwedeng mahati sa dalawang `read()`.
 */
export class SseParser {
  private buffer = "";

  push(chunk: string): ChatEvent[] {
    this.buffer += chunk;
    const events: ChatEvent[] = [];

    let boundary = this.buffer.indexOf("\n\n");
    while (boundary !== -1) {
      const frame = this.buffer.slice(0, boundary);
      this.buffer = this.buffer.slice(boundary + 2);
      const event = parseFrame(frame);
      if (event) events.push(event);
      boundary = this.buffer.indexOf("\n\n");
    }

    return events;
  }

  /** Natitirang partial frame, kung mayroon. */
  get pending(): string {
    return this.buffer;
  }
}

function parseFrame(frame: string): ChatEvent | null {
  const data = frame
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trimStart())
    .join("\n")
    .trim();

  if (!data || data === "[DONE]") return null;

  try {
    const parsed = JSON.parse(data) as ChatEvent;
    return typeof parsed?.type === "string" ? parsed : null;
  } catch {
    return null;
  }
}
