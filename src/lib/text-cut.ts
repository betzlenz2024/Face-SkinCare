/** Huminto sa dulo ng linya o salita, hindi sa gitna ng salita. */
export function cutAtBreak(text: string, limit: number): string {
  const slice = text.slice(0, Math.max(0, limit));
  const newline = slice.lastIndexOf("\n");
  if (newline > limit * 0.8) return slice.slice(0, newline).trimEnd();
  const space = slice.lastIndexOf(" ");
  return (space > limit * 0.8 ? slice.slice(0, space) : slice).trimEnd();
}
