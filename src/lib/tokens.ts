/**
 * Konserbatibong tantya ng token. Ang totoong ratio ay ~4 character kada
 * token sa English, pero mas maikli ang Filipino at mas marami ang
 * punctuation sa code, kaya 3.2 ang gamit — sobra ang tantiya kaysa kulang.
 */
export const CHARS_PER_TOKEN = 3.2;

const MESSAGE_OVERHEAD_TOKENS = 4;

export type TokenMessage = { role: string; content: string };

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

export function estimateMessagesTokens(messages: TokenMessage[]): number {
  return messages.reduce(
    (total, message) => total + estimateTokens(message.content) + MESSAGE_OVERHEAD_TOKENS,
    0,
  );
}

/**
 * Pinipili ang pinakabagong messages na kasya sa budget. Hindi hinahati ang
 * usapan: kapag hindi kasya ang isang message, hindi na isasama at doon na
 * titigil. Laging user ang huling natitira.
 */
export function trimHistory<T extends TokenMessage>(
  messages: T[],
  budgetTokens: number,
): { messages: T[]; dropped: number } {
  const kept: T[] = [];
  let used = 0;

  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const cost = estimateTokens(messages[i].content) + MESSAGE_OVERHEAD_TOKENS;
    if (used + cost > budgetTokens) break;
    kept.unshift(messages[i]);
    used += cost;
  }

  while (kept.length > 1 && kept[0].role !== "user") kept.shift();

  return { messages: kept, dropped: messages.length - kept.length };
}
