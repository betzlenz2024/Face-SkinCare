/** Default na pamagat bago pa magkaroon ng unang tanong. */
export const DEFAULT_CONVERSATION_TITLE = "Bagong chat";
export const MAX_TITLE_LENGTH = 60;

/**
 * Pamagat mula sa unang tanong: isang linya, walang sobrang espasyo, at
 * pinutol sa salita — hindi sa gitna ng salita.
 */
export function conversationTitle(text: string, maxLength = MAX_TITLE_LENGTH): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (!flat) return DEFAULT_CONVERSATION_TITLE;
  if (flat.length <= maxLength) return flat;

  const cut = flat.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(" ");
  const trimmed = (lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd();
  return `${trimmed}…`;
}

/** Nililinis ang pamagat na itina-type ng user; null kapag blangko. */
export function sanitizeTitle(raw: string): string | null {
  const flat = raw.replace(/\s+/g, " ").trim();
  if (!flat) return null;
  return flat.length > MAX_TITLE_LENGTH
    ? conversationTitle(flat)
    : flat;
}

/** True kapag hindi pa pinangalanan ng user ang usapan. */
export function isUntitled(title: string | null | undefined): boolean {
  return !title || title === DEFAULT_CONVERSATION_TITLE;
}

/**
 * Pamagat na nakikita sa itaas ng chatbox: ang naka-save na pamagat, o ang
 * unang tanong kapag wala pa (bagong usapan, o lumang usapang "Bagong chat").
 */
export function displayTitle(
  storedTitle: string | null | undefined,
  firstQuestion: string | null | undefined,
): string | null {
  if (!isUntitled(storedTitle)) return storedTitle as string;
  return firstQuestion?.trim() ? conversationTitle(firstQuestion) : null;
}
