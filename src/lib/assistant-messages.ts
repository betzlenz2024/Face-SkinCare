import { localized } from "@/lib/language";

export interface ChatMsg {
  role: "user" | "assistant";
  content: string;
}

/** Ang schema ng /api/chat ay tumatanggap ng 20 lang. */
export const MAX_REQUEST_MESSAGES = 16;

/** Pinakabagong messages lang ang ipapadala, at dapat user ang una. */
export function toRequestMessages(all: ChatMsg[]): ChatMsg[] {
  const recent = all.slice(-MAX_REQUEST_MESSAGES);
  while (recent.length > 1 && recent[0].role !== "user") recent.shift();
  return recent;
}

export function assistantGreeting(language: "en" | "fil", name: string | null): string {
  const who = name?.trim() || null;

  return localized(
    language,
    `Hi${who ? `, ${who}` : ""}! I'm your Student AI assistant. Ask about homework, a subject you're stuck on, an essay, or code — I'll explain it step by step.`,
    `Kumusta${who ? `, ${who}` : ""}! Ako ang Student AI assistant mo. Magtanong ka tungkol sa homework, subject na mahirap, essay, o code — ipapaliwanag ko nang step by step.`,
  );
}

/** Mga halimbawang tanong sa bagong chat. */
export const CHAT_SUGGESTIONS: [string, string][] = [
  ["Explain this like I'm reviewing for a quiz", "Ipaliwanag mo na parang nagre-review ako para sa quiz"],
  ["Help me outline an essay", "Tulungan mo akong gumawa ng outline ng essay"],
  ["Why is my code not working?", "Bakit hindi gumagana ang code ko?"],
];
