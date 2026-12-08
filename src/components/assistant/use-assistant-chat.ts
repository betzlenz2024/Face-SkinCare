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

export function useAssistantChat({
  reportId,
  initialMessages = [],
}: {
  reportId: string | null;
  initialMessages?: ChatMsg[];
}) {
  const { language } = useLanguage();
  const [messages, setMessages] = useState<ChatMsg[]>(initialMessages);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        if (!res.ok) {
          throw new Error(
            json.error || localized(language, "Something went wrong", "Nagkaroon ng problema"),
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
            localized(language, "Something went wrong. Please try again.", "Nagkaroon ng problema. Pakisubukan muli."),
        );
      } finally {
        loadingRef.current = false;
        setLoading(false);
      }
    },
    [language, reportId],
  );

  return { messages, send, loading, error };
}
