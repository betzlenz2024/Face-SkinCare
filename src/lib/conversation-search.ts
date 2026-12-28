export type Searchable = { title: string };

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/**
 * Bawat salita sa hinahanap ay dapat lumabas sa pamagat — kaya ang
 * "chapter 8" ay tugma sa "Chapter 8: Photosynthesis" kahit anong order.
 */
export function filterConversations<T extends Searchable>(
  conversations: readonly T[],
  query: string,
): T[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return conversations.slice();
  return conversations.filter((conversation) => {
    const title = fold(conversation.title);
    return words.every((word) => title.includes(word));
  });
}
