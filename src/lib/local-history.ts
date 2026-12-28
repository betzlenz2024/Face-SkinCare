import { deleteRows, dropAllDatabases, localDbAvailable, putRows, readRows } from "./local-db";

/**
 * Lokal na kopya ng nilalaman ng estudyante: usapan, mensahe, at dokumento.
 * Ito ang unang binabasa; ang server ang nagpapanatili ng katotohanan kapag
 * may koneksyon, at siya rin ang fallback kapag wala pang lokal na kopya.
 */

export type LocalConversation = { id: string; title: string; updated_at: string };
export type LocalMessage = { role: "user" | "assistant"; content: string };
export type LocalDocument = { id: string; filename: string; pages: number };

type StoredMessage = LocalMessage & {
  key: string;
  conversationId: string;
  position: number;
};

export const MAX_CONVERSATIONS = 50;
export const MAX_MESSAGES = 200;

export async function replaceConversations(
  owner: string,
  rows: LocalConversation[],
): Promise<void> {
  if (!localDbAvailable()) return;

  const keep = rows.slice(0, MAX_CONVERSATIONS);
  const keepIds = new Set(keep.map((row) => row.id));
  const cached = await readRows<LocalConversation>(owner, "conversations");
  const stale = cached.filter((row) => !keepIds.has(row.id)).map((row) => row.id);

  await deleteRows(owner, "conversations", stale);
  await putRows(owner, "conversations", keep);
}

export async function loadConversations(owner: string): Promise<LocalConversation[]> {
  const rows = await readRows<LocalConversation>(owner, "conversations");
  return rows.sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
}

export async function replaceMessages(
  owner: string,
  conversationId: string,
  messages: LocalMessage[],
): Promise<void> {
  if (!localDbAvailable()) return;

  const cached = await readRows<StoredMessage>(owner, "messages");
  const stale = cached
    .filter((row) => row.conversationId === conversationId)
    .map((row) => row.key);
  await deleteRows(owner, "messages", stale);

  const keep = messages.slice(-MAX_MESSAGES);
  await putRows(
    owner,
    "messages",
    keep.map((message, position) => ({
      key: `${conversationId}:${String(position).padStart(6, "0")}`,
      conversationId,
      position,
      role: message.role,
      content: message.content,
    })),
  );
}

export async function loadMessages(
  owner: string,
  conversationId: string,
): Promise<LocalMessage[]> {
  const rows = await readRows<StoredMessage>(owner, "messages");
  return rows
    .filter((row) => row.conversationId === conversationId)
    .sort((a, b) => a.position - b.position)
    .map(({ role, content }) => ({ role, content }));
}

export async function saveDocument(owner: string, document: LocalDocument): Promise<void> {
  await putRows(owner, "documents", [document]);
}

export async function loadDocuments(owner: string): Promise<LocalDocument[]> {
  return readRows<LocalDocument>(owner, "documents");
}

type DocumentLink = { key: string; documentId: string };

/** Ang dokumentong naka-attach sa usapan, para makita rin ito offline. */
export async function saveConversationDocument(
  owner: string,
  conversationId: string,
  document: LocalDocument | null,
): Promise<void> {
  if (!localDbAvailable()) return;

  const key = `doc:${conversationId}`;
  if (!document) {
    await deleteRows(owner, "meta", [key]);
    return;
  }
  await putRows(owner, "documents", [document]);
  await putRows(owner, "meta", [{ key, documentId: document.id }]);
}

export async function loadConversationDocument(
  owner: string,
  conversationId: string,
): Promise<LocalDocument | null> {
  const links = await readRows<DocumentLink>(owner, "meta");
  const link = links.find((row) => row.key === `doc:${conversationId}`);
  if (!link) return null;

  const documents = await readRows<LocalDocument>(owner, "documents");
  return documents.find((row) => row.id === link.documentId) ?? null;
}

export async function forgetDocument(owner: string, id: string): Promise<void> {
  await deleteRows(owner, "documents", [id]);
}

export async function forgetLocalData(): Promise<void> {
  await dropAllDatabases();
}
