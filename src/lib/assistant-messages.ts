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

export function assistantGreeting(
  language: "en" | "fil",
  name: string | null,
  hasReport: boolean,
): string {
  const who = name?.trim() || null;

  if (!hasReport) {
    return localized(
      language,
      "Hello! I'm your SkinSight AI by Bebet assistant. Ask me about your skin or routine. I can explain, but I'm not a dermatologist and can't diagnose.",
      "Kumusta! Ako ang AI assistant mo sa SkinSight AI by Bebet. Magtanong ka lang tungkol sa balat o routine mo. Kaya kong magpaliwanag, pero hindi ako dermatologist at hindi ako makakapag-diagnose.",
    );
  }

  return localized(
    language,
    `How can I help you with this result${who ? `, ${who}` : ""}? You can ask me anything — I'll explain it in simple terms. I'm not a dermatologist, so I can't diagnose.`,
    `Paano kita matutulungan sa resultang ito${who ? `, ${who}` : ""}? Magtanong ka lang ng kahit ano — ipapaliwanag ko ito sa simpleng paraan. Hindi ako dermatologist, kaya hindi ako makapagbibigay ng diyagnosis.`,
  );
}
