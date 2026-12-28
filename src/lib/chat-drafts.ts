const KEY = "skinsight:drafts";
const MAX_DRAFT_CHARS = 20_000;

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function sessionStore(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** Ang bagong chat ay may sariling draft, kaya may pangalan siya. */
export function draftKey(conversationId: string | null): string {
  return conversationId ?? "new";
}

function readAll(store: StorageLike): Record<string, string> {
  try {
    const raw = store.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function writeAll(store: StorageLike, drafts: Record<string, string>): void {
  try {
    if (Object.keys(drafts).length === 0) store.removeItem(KEY);
    else store.setItem(KEY, JSON.stringify(drafts));
  } catch {
    // Puno ang storage o naka-off — hindi dapat masira ang pagta-type.
  }
}

/** sessionStorage, hindi localStorage: hindi ito dapat manatili sa shared PC. */
export function readDraft(
  conversationId: string | null,
  store: StorageLike | null = sessionStore(),
): string {
  if (!store) return "";
  return readAll(store)[draftKey(conversationId)] ?? "";
}

export function saveDraft(
  conversationId: string | null,
  text: string,
  store: StorageLike | null = sessionStore(),
): void {
  if (!store) return;
  const drafts = readAll(store);
  const key = draftKey(conversationId);
  const trimmed = text.slice(0, MAX_DRAFT_CHARS);
  if (!trimmed.trim()) delete drafts[key];
  else drafts[key] = trimmed;
  writeAll(store, drafts);
}

/** Kapag nag-log out, wala nang dapat maiwan para sa susunod na gagamit. */
export function forgetDrafts(store: StorageLike | null = sessionStore()): void {
  if (!store) return;
  try {
    store.removeItem(KEY);
  } catch {
    // Walang magagawa — hindi ito dapat harangan ang pag-log out.
  }
}

export function clearDraft(
  conversationId: string | null,
  store: StorageLike | null = sessionStore(),
): void {
  if (!store) return;
  const drafts = readAll(store);
  delete drafts[draftKey(conversationId)];
  writeAll(store, drafts);
}
