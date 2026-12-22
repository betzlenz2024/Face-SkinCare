import { localized } from "@/lib/language";

export interface ChatMsg {
  role: "user" | "assistant";
  content: string;
}

/** Ang schema ng /api/chat ay tumatanggap ng 40; ang Pro ang pinakanakinabang. */
export const MAX_REQUEST_MESSAGES = 40;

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
    `Hi${who ? `, ${who}` : ""}! I'm your AI assistant. Ask me anything — something to explain, write, plan, or fix.`,
    `Kumusta${who ? `, ${who}` : ""}! Ako ang AI assistant mo. Magtanong ka ng kahit ano — ipapaliwanag, isusulat, o aayusin natin.`,
  );
}
