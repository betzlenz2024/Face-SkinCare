"use client";

import { useCallback, useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import {
  toRequestMessages,
  type ChatMsg,
} from "@/lib/assistant-messages";

export type { ChatMsg } from "@/lib/assistant-messages";
export { assistantGreeting } from "@/lib/assistant-messages";

export interface ChatQuota {
  limit: number;
  remaining: number;
  searchLimit?: number;
  searchRemaining?: number;
}

export function useAssistantChat({
  reportId,
  initialMessages = [],
  initialQuota = null,
}: {
  reportId: string | null;
  initialMessages?: ChatMsg[];
  initialQuota?: ChatQuota | null;
}) {
  const { language } = useLanguage();
  const [messages, setMessages] = useState<ChatMsg[]>(initialMessages);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quota, setQuota] = useState<ChatQuota | null>(initialQuota);

  const messagesRef = useRef<ChatMsg[]>(initialMessages);
  const loadingRef = useRef(false);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || loadingRef.current) return;

      loadingRef.current = true;
      setError(null);
      setLoading(true);

      const next: ChatMsg[] = [...messagesRef.current, { role: "user", content: trimmed }];
      messagesRef.current = next;
      setMessages(next);

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: toRequestMessages(next),
            language,
            reportId: reportId ?? undefined,
          }),
        });
        const json = await res.json();
        if (typeof json.limit === "number" && typeof json.remaining === "number") {
          setQuota({
            limit: json.limit,
            remaining: json.remaining,
            searchLimit: typeof json.searchLimit === "number" ? json.searchLimit : undefined,
            searchRemaining: typeof json.searchRemaining === "number" ? json.searchRemaining : undefined,
          });
        }
        if (!res.ok) {
          throw new Error(
            json.error || localized(language, "Something went wrong", "May problema"),
          );
        }
        const withReply: ChatMsg[] = [
          ...messagesRef.current,
          { role: "assistant", content: json.reply },
        ];
        messagesRef.current = withReply;
        setMessages(withReply);
      } catch (e) {
        setError(
          (e as Error).message ||
            localized(language, "Something went wrong. Please try again.", "May problema. Subukan ulit."),
        );
      } finally {
        loadingRef.current = false;
        setLoading(false);
      }
    },
    [language, reportId],
  );

  const refreshQuota = useCallback(async () => {
    try {
      const res = await fetch("/api/chat/quota", { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      if (typeof json.limit === "number" && typeof json.remaining === "number") {
        setQuota({
          limit: json.limit,
          remaining: json.remaining,
          searchLimit: typeof json.searchLimit === "number" ? json.searchLimit : undefined,
          searchRemaining: typeof json.searchRemaining === "number" ? json.searchRemaining : undefined,
        });
      }
    } catch {
      // Counter lang ito — hindi dapat humarang sa pag-chat.
    }
  }, []);

  return { messages, send, loading, error, quota, refreshQuota };
}
