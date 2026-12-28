import { z } from "zod";
import { conversationTitle } from "./conversations";

/**
 * Isang file na kayang i-import pabalik. Ang hugis ay sadyang simple at
 * nakabasa-ng-tao: walang id, walang user, walang credits — kaya walang
 * mababago sa account kapag na-edit ang file.
 */

export const EXPORT_FORMAT = "skinsight-chat-export";
export const EXPORT_VERSION = 1;

export const MAX_IMPORT_CONVERSATIONS = 200;
export const MAX_IMPORT_MESSAGES = 2000;
export const MAX_MESSAGE_CHARS = 20000;

export type ExportedMessage = {
  role: "user" | "assistant";
  content: string;
  created_at?: string;
};

export type ExportedConversation = {
  title?: string;
  updated_at?: string;
  messages: ExportedMessage[];
};

export type ChatExport = {
  format: typeof EXPORT_FORMAT;
  version: number;
  exported_at: string;
  conversations: ExportedConversation[];
};

const messageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(MAX_MESSAGE_CHARS),
  created_at: z.string().optional(),
});

const conversationSchema = z.object({
  title: z.string().max(400).optional(),
  updated_at: z.string().optional(),
  messages: z.array(messageSchema).max(MAX_IMPORT_MESSAGES),
});

const exportSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  version: z.number().int().min(1).max(EXPORT_VERSION),
  exported_at: z.string().optional(),
  conversations: z.array(conversationSchema).max(MAX_IMPORT_CONVERSATIONS),
});

export function buildChatExport(
  conversations: ExportedConversation[],
  now: Date = new Date(),
): ChatExport {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exported_at: now.toISOString(),
    conversations,
  };
}

/** Ang pamagat ay galing sa unang tanong kapag wala sa file. */
export function exportTitle(conversation: ExportedConversation): string {
  const given = conversation.title?.trim();
  if (given) return given.slice(0, 60);
  const firstQuestion = conversation.messages.find((message) => message.role === "user");
  return conversationTitle(firstQuestion?.content ?? "");
}

export type ParseResult =
  | { ok: true; conversations: ExportedConversation[] }
  | { ok: false; error: string };

export function parseChatExport(raw: unknown): ParseResult {
  const parsed = exportSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const path = first?.path.join(".") || "file";
    return { ok: false, error: `${path}: ${first?.message ?? "invalid"}` };
  }

  const conversations = parsed.data.conversations
    .map((conversation) => ({
      ...conversation,
      messages: conversation.messages.filter((message) => message.content.trim().length > 0),
    }))
    .filter((conversation) => conversation.messages.length > 0);

  if (conversations.length === 0) {
    return { ok: false, error: "conversations: walang mensaheng maki-import" };
  }

  return { ok: true, conversations };
}

/** Tinatanggap lang ang petsang kayang basahin; kung hindi, ngayon ang gamit. */
export function safeTimestamp(value: string | undefined, now: number): string {
  if (!value) return new Date(now).toISOString();
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? new Date(now).toISOString() : new Date(parsed).toISOString();
}
