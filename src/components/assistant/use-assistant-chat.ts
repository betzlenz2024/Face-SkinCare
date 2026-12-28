"use client";

import { useCallback, useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { dropLastExchange } from "@/lib/chat-retry";
import { SseParser, type ChatEvent } from "@/lib/sse";
import { toRequestMessages, type ChatMsg } from "@/lib/assistant-messages";
import { sanitizeTitle } from "@/lib/conversations";
import { compressImage } from "@/lib/compress-image";
import { MAX_UPLOAD_BYTES } from "@/lib/file-kind";
import { uploadChatDocument, type DocumentUploadProgress } from "@/lib/chat-document-upload";

export type { ChatMsg } from "@/lib/assistant-messages";
export { assistantGreeting } from "@/lib/assistant-messages";

export type ChatMode = "standard" | "extended";

export interface Conversation {
  id: string;
  title: string;
  updated_at: string;
  pinned?: boolean;
}

export interface ChatDocument {
  id: string;
  filename: string;
  pages: number;
  imageStatus?: { originalStored: boolean; modelSupportsImages: boolean | null };
  /** Ilang chunk ang nabuo — batayan ng tantya sa "basahin ang buong file". */
  chunks?: number;
  /** Kumpleto na ang note ng lahat ng pahina. */
  notesComplete?: boolean;
}

export interface PlanInfo {
  code: string;
  maxChars: number;
  maxInputTokens: number;
  maxOutputTokens: number;
  report: boolean;
  pdf: boolean;
  imageQuality: "standard" | "hd";
  dailyChatLimit: number | null;
  imagesPerPeriod: number | null;
}

export interface ChatQuota {
  available: number;
  planCode: string | null;
  isTrial: boolean;
  expiresAt: string | null;
  searchLimit?: number;
  searchRemaining?: number;
  plan: PlanInfo | null;
}

export interface ChatNotice {
  kind: "upgrade" | "limit" | "error";
  message: string;
}

type QuotaPayload = {
  credits?: {
    available?: number | null;
    plan_code?: string | null;
    is_trial?: boolean;
    expires_at?: string | null;
  } | null;
  plan?: {
    plan_code?: string;
    max_chars?: number;
    max_input_tokens?: number;
    max_output_tokens?: number;
    report?: boolean;
    pdf?: boolean;
    image_quality?: string;
    daily_chat_limit?: number | null;
    images_per_period?: number | null;
  } | null;
  searchLimit?: number;
  searchRemaining?: number;
};

function parseQuota(json: QuotaPayload): ChatQuota | null {
  const credits = json.credits;
  if (!credits || typeof credits.available !== "number") return null;

  const plan = json.plan
    ? {
        code: json.plan.plan_code ?? "trial",
        maxChars: json.plan.max_chars ?? 32000,
        maxInputTokens: json.plan.max_input_tokens ?? 32768,
        maxOutputTokens: json.plan.max_output_tokens ?? 4096,
        report: json.plan.report === true,
        pdf: json.plan.pdf === true,
        imageQuality: json.plan.image_quality === "hd" ? ("hd" as const) : ("standard" as const),
        dailyChatLimit: json.plan.daily_chat_limit ?? null,
        imagesPerPeriod: json.plan.images_per_period ?? null,
      }
    : null;

  return {
    available: credits.available,
    planCode: credits.plan_code ?? plan?.code ?? null,
    isTrial: Boolean(credits.is_trial),
    expiresAt: credits.expires_at ?? null,
    searchLimit: typeof json.searchLimit === "number" ? json.searchLimit : undefined,
    searchRemaining: typeof json.searchRemaining === "number" ? json.searchRemaining : undefined,
    plan,
  };
}

const UPGRADE_CODES = new Set(["upgrade_required", "insufficient_credits", "daily_limit_reached", "image_limit_reached"]);

export function useAssistantChat({
  initialMessages = [],
  initialQuota = null,
  initialConversations = [],
  initialConversationId = null,
  initialDocument = null,
}: {
  initialMessages?: ChatMsg[];
  initialQuota?: ChatQuota | null;
  initialConversations?: Conversation[];
  initialConversationId?: string | null;
  initialDocument?: ChatDocument | null;
}) {
  const { language } = useLanguage();
  const [messages, setMessages] = useState<ChatMsg[]>(initialMessages);
  const [loading, setLoading] = useState(false);
  /** True habang dumarating ang tokens — dito lumalabas ang typing cursor. */
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(false);
  const lastAttemptRef = useRef<{ text: string; mode: ChatMode } | null>(null);
  const [notice, setNotice] = useState<ChatNotice | null>(null);
  /** Progress ng "basahin ang buong file": ilang note na ang naitala. */
  const [reading, setReading] = useState<{ notes: number; total: number } | null>(null);
  const [quota, setQuota] = useState<ChatQuota | null>(initialQuota);
  /** Credits na aktwal na nabawas sa huling sagot. */
  const [lastCharge, setLastCharge] = useState<number | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>(initialConversations);
  /** PDF na ipapadala kasama ng bawat tanong sa usapang ito. */
  const [document, setDocument] = useState<ChatDocument | null>(initialDocument);
  const [attaching, setAttaching] = useState(false);
  const [attachmentProgress, setAttachmentProgress] = useState<
    { stage: "preparing" } | DocumentUploadProgress | null
  >(null);
  /** Null kapag bagong chat na wala pang naka-save na mensahe. */
  const [activeId, setActiveId] = useState<string | null>(initialConversationId);
  const [switching, setSwitching] = useState(false);

  const messagesRef = useRef<ChatMsg[]>(initialMessages);
  const loadingRef = useRef(false);
  const activeIdRef = useRef<string | null>(initialConversationId);

  const setActive = useCallback((id: string | null) => {
    activeIdRef.current = id;
    setActiveId(id);
  }, []);

  const refreshQuota = useCallback(async () => {
    try {
      const res = await fetch("/api/chat/quota", { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      const nextQuota = parseQuota(json);
      if (nextQuota) setQuota(nextQuota);
      // Ang badge sa menu ay nakikinig dito — isang pinagmulan ng bilang.
      window.dispatchEvent(new Event("credits:changed"));
    } catch {
      // Counter lang ito — hindi dapat humarang sa pag-chat.
    }
  }, []);

  const refreshConversations = useCallback(async () => {
    try {
      const res = await fetch("/api/chat/conversations", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { conversations?: Conversation[] };
      if (Array.isArray(json.conversations)) setConversations(json.conversations);
    } catch {
      // Ang listahan ay hindi kritikal sa pagsagot.
    }
  }, []);

  /** Bagong chat: walang mensahe at walang usapan sa DB hanggang sa unang tanong. */
  const newChat = useCallback(() => {
    messagesRef.current = [];
    setMessages([]);
    setDocument(null);
    setActive(null);
    setError(null);
    setNotice(null);
    setLastCharge(null);
  }, [setActive]);

  const openConversation = useCallback(
    async (id: string) => {
      if (loadingRef.current || id === activeIdRef.current) return;
      setSwitching(true);
      setError(null);
      setNotice(null);
      setLastCharge(null);
      try {
        const res = await fetch(`/api/chat/conversations/${id}`, { cache: "no-store" });
        if (!res.ok) {
          setError(
            localized(
              language,
              "Could not open that conversation. Please try again.",
              "Hindi mabuksan ang usapan na iyon. Subukan ulit.",
            ),
          );
          return;
        }
        const json = (await res.json()) as {
          messages?: { role: string; content: string }[];
          document?: ChatDocument | null;
        };
        const loaded: ChatMsg[] = (json.messages ?? [])
          .filter((m) => m.role === "user" || m.role === "assistant")
          .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

        messagesRef.current = loaded;
        setMessages(loaded);
        setDocument(json.document ?? null);
        setActive(id);
      } catch {
        setError(
          localized(language, "Could not open that conversation.", "Hindi mabuksan ang usapan."),
        );
      } finally {
        setSwitching(false);
      }
    },
    [language, setActive],
  );

  const deleteConversation = useCallback(
    async (id: string) => {
      const res = await fetch(`/api/chat/conversations/${id}`, { method: "DELETE" });
      if (!res.ok) {
        setError(
          localized(language, "Could not delete that conversation.", "Hindi mabura ang usapan."),
        );
        return;
      }
      setConversations((previous) => previous.filter((conversation) => conversation.id !== id));
      window.dispatchEvent(new Event("conversations:changed"));
      if (activeIdRef.current === id) newChat();
    },
    [language, newChat],
  );

  const togglePin = useCallback(
    async (id: string, pinned: boolean) => {
      setConversations((previous) =>
        previous.map((conversation) => (conversation.id === id ? { ...conversation, pinned } : conversation)),
      );
      const res = await fetch(`/api/chat/conversations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pinned }),
      });
      if (!res.ok) {
        setConversations((previous) =>
          previous.map((conversation) =>
            conversation.id === id ? { ...conversation, pinned: !pinned } : conversation,
          ),
        );
        setError(localized(language, "Could not pin that chat.", "Hindi ma-pin ang usapan."));
        return;
      }
      window.dispatchEvent(new Event("conversations:changed"));
    },
    [language],
  );

  const bulkDelete = useCallback(
    async (ids: string[]) => {
      const res = await fetch("/api/chat/conversations", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) {
        setError(localized(language, "Could not delete those chats.", "Hindi mabura ang mga usapan."));
        return;
      }
      setConversations((previous) => previous.filter((conversation) => !ids.includes(conversation.id)));
      if (activeIdRef.current && ids.includes(activeIdRef.current)) newChat();
      window.dispatchEvent(new Event("conversations:changed"));
    },
    [language, newChat],
  );

  /** Hinihinto ang kasalukuyang sagot; hindi ito itinuturing na error. */
  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  /** Nag-a-upload ng file (PDF o larawan) para sa susunod na tanong. */
  const attachDocument = useCallback(
    async (file: File) => {
      setAttaching(true);
      setAttachmentProgress({ stage: "preparing" });
      setError(null);
      setNotice(null);
      try {
        // Ang litrato ng phone ay 4–8 MB; paliitin muna bago umakyat sa server.
        const upload = file.type.startsWith("image/") ? await compressImage(file, 1600, 0.85) : file;
        // Sinusuri dito para hindi na umakyat ang file na tatanggihan din lang
        // ng platform bago pa umabot sa atin.
        if (upload.size > MAX_UPLOAD_BYTES) {
          setNotice({
            kind: "limit",
            message: localized(
              language,
              "That file is larger than 4 MB. Compress it, or send a smaller part.",
              "Lampas 4 MB ang file na iyon. I-compress, o magpadala ng mas maliit na bahagi.",
            ),
          });
          return;
        }
        const body = new FormData();
        body.append("file", upload);
        setAttachmentProgress({ stage: "uploading", percent: 0 });
        const response = await uploadChatDocument(body, setAttachmentProgress);
        const json = response.json as {
          document?: ChatDocument;
          truncated?: boolean;
          chunks?: number;
          error?: string;
          message?: string;
          code?: string;
        };

        if (!response.ok || !json.document) {
          // Nasa console ang teknikal na dahilan; nasa notice ang para sa user.
          console.warn("[vision]", json.code ?? response.status, json.error ?? "");
          const message =
            localized(language, json.message ?? json.error ?? "", json.message ?? json.error ?? "") ||
            localized(language, "Could not read that file.", "Hindi mabasa ang file na iyon.");
          if (json.code === "upgrade_required") setNotice({ kind: "upgrade", message });
          else setNotice({ kind: "limit", message });
          return;
        }

        setDocument({ ...json.document, chunks: json.chunks ?? 0, notesComplete: false });
        // May bayad ang OCR, kaya agad na ipakita ang bagong balanse.
        void refreshQuota();
        if (json.truncated) {
          setNotice({
            kind: "limit",
            message: localized(
              language,
              "This file is enormous — only part of it was stored. Split it into chapters for full coverage.",
              "Napakalaki ng file na ito — bahagi lang ang naitabi. Hatiin sa kabanata para mabasa ang buo.",
            ),
          });
        }
      } catch {
        setNotice({
          kind: "limit",
          message: localized(language, "Could not upload that file.", "Hindi ma-upload ang file na iyon."),
        });
      } finally {
        setAttaching(false);
        setAttachmentProgress(null);
      }
    },
    [language, refreshQuota],
  );

  /**
   * Binabasa ang buong file, anim na chunk kada request. Hindi kayang gawin
   * sa isang tawag: 200 pahina ay lampas sa 60s na limitasyon ng function.
   */
  const readWholeDocument = useCallback(async () => {
    if (!document) return;
    setReading({ notes: 0, total: document.chunks ?? 0 });
    setError(null);
    setNotice(null);

    try {
      for (let round = 0; round < 200; round += 1) {
        const res = await fetch(`/api/chat/documents/${document.id}/read`, { method: "POST" });
        const json = (await res.json().catch(() => ({}))) as {
          done?: boolean;
          processed?: number;
          notes?: number;
          total?: number;
          message?: string;
          code?: string;
        };

        if (!res.ok) {
          setNotice({
            kind: json.code === "insufficient_credits" ? "upgrade" : "limit",
            message:
              json.message ??
              localized(language, "Could not read the whole file.", "Hindi nabasa ang buong file."),
          });
          return;
        }

        setReading({ notes: json.notes ?? 0, total: json.total ?? 0 });

        if (json.done) {
          setDocument((current) => (current ? { ...current, notesComplete: true } : current));
          setNotice({
            kind: "limit",
            message: localized(
              language,
              "The whole file has been read. Every question now covers all of its pages.",
              "Nabasa na ang buong file. Saklaw na ng bawat tanong ang lahat ng pahina.",
            ),
          });
          return;
        }

        // Walang naiproseso: huwag mag-loop nang walang hanggan.
        if (!json.processed) return;
      }
    } catch {
      setNotice({
        kind: "limit",
        message: localized(language, "Could not read the whole file.", "Hindi nabasa ang buong file."),
      });
    } finally {
      setReading(null);
      void refreshQuota();
    }
  }, [document, language, refreshQuota]);

  const removeDocument = useCallback(async () => {
    const current = document;
    setDocument(null);
    if (!current) return;
    await fetch(`/api/chat/documents/${current.id}`, { method: "DELETE" }).catch(() => {});
  }, [document]);

  /** Palitan ang pamagat; agad na lumalabas sa listahan bago pa sumagot ang server. */
  const renameConversation = useCallback(
    async (id: string, title: string) => {
      const cleaned = sanitizeTitle(title);
      if (!cleaned) return;

      setConversations((previous) =>
        previous.map((conversation) =>
          conversation.id === id ? { ...conversation, title: cleaned } : conversation,
        ),
      );

      const res = await fetch(`/api/chat/conversations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: cleaned }),
      });
      if (!res.ok) {
        setError(localized(language, "Could not rename that chat.", "Hindi mapalitan ang pamagat."));
        void refreshConversations();
      }
    },
    [language, refreshConversations],
  );

  const send = useCallback(
    async (text: string, mode: ChatMode = "standard") => {
      const trimmed = text.trim();
      if (!trimmed || loadingRef.current) return;

      const maxChars = quota?.plan?.maxChars;
      if (maxChars && trimmed.length > maxChars) {
        setNotice({
          kind: "limit",
          message: localized(
            language,
            `Your message is ${trimmed.length.toLocaleString()} characters. The limit for your plan is ${maxChars.toLocaleString()}.`,
            `${trimmed.length.toLocaleString()} characters ang mensahe mo. Ang limit para sa plan mo ay ${maxChars.toLocaleString()}.`,
          ),
        });
        return;
      }

      loadingRef.current = true;
      lastAttemptRef.current = { text: trimmed, mode };
      setRetryable(false);
      setError(null);
      setNotice(null);
      setLastCharge(null);
      setLoading(true);

      const next: ChatMsg[] = [...messagesRef.current, { role: "user", content: trimmed }];
      messagesRef.current = next;
      setMessages(next);

      /** Inaalis ang placeholder kapag walang na-generate na text. */
      const dropUnanswered = (withPlaceholder: boolean) => {
        messagesRef.current = messagesRef.current.slice(0, withPlaceholder ? -2 : -1);
        setMessages(messagesRef.current);
      };

      const replaceLast = (content: string) => {
        const list = messagesRef.current.slice();
        list[list.length - 1] = { role: "assistant", content };
        messagesRef.current = list;
        setMessages(list);
      };

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            messages: toRequestMessages(next),
            language,
            mode,
            requestId: crypto.randomUUID(),
            ...(activeIdRef.current ? { conversationId: activeIdRef.current } : {}),
            ...(document ? { documentIds: [document.id] } : {}),
          }),
        });

        // Ang mga tanggihan (credits, plan, limit) ay JSON pa rin; ang sagot
        // lang ang naka-stream.
        const contentType = res.headers.get("content-type") ?? "";
        if (!res.ok || !contentType.includes("text/event-stream") || !res.body) {
          const json = (await res.json().catch(() => ({}))) as QuotaPayload & {
            error?: string;
            code?: string;
          };
          const nextQuota = parseQuota(json);
          if (nextQuota) setQuota(nextQuota);

          const code = typeof json.code === "string" ? json.code : "";
          const message =
            json.error || localized(language, "Something went wrong", "May problema");
          if (UPGRADE_CODES.has(code)) {
            setNotice({ kind: "upgrade", message });
          } else {
            setError(message);
            setRetryable(true);
          }
          // Huwag itago ang tanong na hindi nasagot — bawiin ito.
          dropUnanswered(false);
          return;
        }

        // May stream: maglagay muna ng bakanteng sagot na pupunuin.
        messagesRef.current = [...messagesRef.current, { role: "assistant", content: "" }];
        setMessages(messagesRef.current);

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        const parser = new SseParser();

        let assistant = "";
        let streamError: string | null = null;
        let charged: number | null = null;
        let truncated = false;
        let outputLimit: number | undefined;

        setStreaming(true);

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const events: ChatEvent[] = parser.push(decoder.decode(value, { stream: true }));
          for (const event of events) {
            if (event.type === "delta") {
              assistant += event.text;
              replaceLast(assistant);
            } else if (event.type === "notice") {
              setNotice({ kind: event.kind, message: event.message });
            } else if (event.type === "done") {
              charged = typeof event.credits.charged === "number" ? event.credits.charged : null;
              truncated = event.truncated === true;
              outputLimit = event.outputLimit;
              if (typeof event.credits.available === "number") {
                const available = event.credits.available;
                setQuota((previous) => (previous ? { ...previous, available } : previous));
              }
              // Ang server ang gumagawa ng usapan kapag wala pa — dito natin
              // nakukuha ang id at ang pamagat mula sa unang tanong.
              if (event.conversationId) {
                const id = event.conversationId;
                const title = event.conversationTitle ?? "";
                setActive(id);
                setConversations((previous) => {
                  const rest = previous.filter((conversation) => conversation.id !== id);
                  return [
                    { id, title, updated_at: new Date().toISOString() },
                    ...rest,
                  ];
                });
                window.dispatchEvent(new Event("conversations:changed"));
              }
            } else if (event.type === "error") {
              streamError = event.message;
            }
          }
        }

        setStreaming(false);

        if (streamError) {
          // Kung may na-generate na, itago iyon at ipakita ang error sa ibaba.
          if (!assistant) dropUnanswered(true);
          setError(streamError);
          setRetryable(true);
        }

        if (charged !== null) setLastCharge(charged);

        if (truncated) {
          setNotice({
            kind: "limit",
            message: localized(
              language,
              `This answer reached the output limit for your plan (${outputLimit ?? "—"} tokens). Ask for the next part, or upgrade for longer answers.`,
              `Naabot ng sagot na ito ang output limit ng plan mo (${outputLimit ?? "—"} tokens). Hilingin ang susunod na bahagi, o mag-upgrade para sa mas mahabang sagot.`,
            ),
          });
        }

        void refreshQuota();
      } catch (e) {
        const last = messagesRef.current[messagesRef.current.length - 1];
        // Kung may na-generate na, itago iyon; kung bakante pa lang, bawiin.
        if (last?.role === "assistant" && !last.content) dropUnanswered(true);

        if (controller.signal.aborted) {
          // Hinarang ng user. Ang nagenerate lang ang sisingilin, kaya sinasabi
          // natin ito sa halip na itago na parang walang nangyari.
          setNotice({
            kind: "limit",
            message: localized(
              language,
              "Answer stopped. Only the part that was already generated is charged.",
              "Hininto mo ang sagot. Ang bahaging nagenerate na lang ang sisingilin.",
            ),
          });
        } else {
          setError(
            (e as Error).message ||
              localized(language, "Something went wrong. Please try again.", "May problema. Subukan ulit."),
          );
          setRetryable(true);
        }
      } finally {
        abortRef.current = null;
        loadingRef.current = false;
        setLoading(false);
        setStreaming(false);
        void refreshQuota();
      }
    },
    [language, quota?.plan?.maxChars, refreshQuota, setActive, document],
  );

  /**
   * Inuulit ang huling tanong pagkatapos ng error — hindi na kailangang
   * i-type muli, at hindi dumodoble ang tanong sa usapan.
   */
  const retry = useCallback(() => {
    const last = lastAttemptRef.current;
    if (!last || loadingRef.current) return;
    const trimmed = dropLastExchange(messagesRef.current);
    messagesRef.current = trimmed;
    setMessages(trimmed);
    setError(null);
    void send(last.text, last.mode);
  }, [send]);

  return {
    messages,
    send,
    stop,
    loading,
    streaming,
    error,
    retryable,
    retry,
    notice,
    quota,
    lastCharge,
    refreshQuota,
    conversations,
    activeId,
    switching,
    newChat,
    openConversation,
    deleteConversation,
    togglePin,
    bulkDelete,
    refreshConversations,
    renameConversation,
    reading,
    readWholeDocument,
    document,
    attaching,
    attachmentProgress,
    attachDocument,
    removeDocument,
  };
}
