export type RetryMessage = { role: "user" | "assistant"; content: string };

/**
 * Bago ulitin ang tanong, inaalis ang huling sagot (bahagya man o blangko) at
 * ang tanong nito — kung hindi, doble ang tanong sa usapan.
 */
export function dropLastExchange<T extends RetryMessage>(messages: readonly T[]): T[] {
  const list = messages.slice();
  while (list.length > 0 && list[list.length - 1].role === "assistant") list.pop();
  if (list.length > 0 && list[list.length - 1].role === "user") list.pop();
  return list;
}
