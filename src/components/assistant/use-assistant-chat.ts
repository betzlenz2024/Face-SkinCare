"use client";

import { useCallback, useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { toRequestMessages, type ChatMsg } from "@/lib/assistant-messages";

export type { ChatMsg } from "@/lib/assistant-messages";
export { assistantGreeting } from "@/lib/assistant-messages";

export type ChatMode = "standard" | "extended";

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
        maxInputTokens: json.plan.max_input_tokens ?? 4096,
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
}: {
  initialMessages?: ChatMsg[];
  initialQuota?: ChatQuota | null;
}) {
  const { language } = useLanguage();
  const [messages, setMessages] = useState<ChatMsg[]>(initialMessages);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<ChatNotice | null>(null);
  const [quota, setQuota] = useState<ChatQuota | null>(initialQuota);
  /** Credits na aktwal na nabawas sa huling sagot. */
  const [lastCharge, setLastCharge] = useState<number | null>(null);

  const messagesRef = useRef<ChatMsg[]>(initialMessages);
  const loadingRef = useRef(false);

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
      setError(null);
      setNotice(null);
      setLastCharge(null);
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
            mode,
            requestId: crypto.randomUUID(),
          }),
        });
        const json = await res.json();
        const nextQuota = parseQuota(json);
        if (nextQuota) setQuota(nextQuota);

        if (!res.ok) {
          const code = typeof json.code === "string" ? json.code : "";
          const message = json.error || localized(language, "Something went wrong", "May problema");
          if (UPGRADE_CODES.has(code)) {
            setNotice({ kind: "upgrade", message });
          } else {
            setError(message);
          }
          // Huwag itago ang tanong na hindi nasagot — bawiin ito.
          messagesRef.current = messagesRef.current.slice(0, -1);
          setMessages(messagesRef.current);
          return;
        }

        const withReply: ChatMsg[] = [
          ...messagesRef.current,
          { role: "assistant", content: json.reply },
        ];
        messagesRef.current = withReply;
        setMessages(withReply);

        if (typeof json.credits?.charged === "number") {
          setLastCharge(json.credits.charged);
        }

        if (json.truncated === true) {
          setNotice({
            kind: "limit",
            message: localized(
              language,
              `This answer reached the output limit for your plan (${json.outputLimit ?? "—"} tokens). Ask for the next part, or upgrade for longer answers.`,
              `Naabot ng sagot na ito ang output limit ng plan mo (${json.outputLimit ?? "—"} tokens). Hilingin ang susunod na bahagi, o mag-upgrade para sa mas mahabang sagot.`,
            ),
          });
        }
      } catch (e) {
        messagesRef.current = messagesRef.current.slice(0, -1);
        setMessages(messagesRef.current);
        setError(
          (e as Error).message ||
            localized(language, "Something went wrong. Please try again.", "May problema. Subukan ulit."),
        );
      } finally {
        loadingRef.current = false;
        setLoading(false);
      }
    },
    [language, quota?.plan?.maxChars],
  );

  const refreshQuota = useCallback(async () => {
    try {
      const res = await fetch("/api/chat/quota", { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      const nextQuota = parseQuota(json);
      if (nextQuota) setQuota(nextQuota);
    } catch {
      // Counter lang ito — hindi dapat humarang sa pag-chat.
    }
  }, []);

  return { messages, send, loading, error, notice, quota, lastCharge, refreshQuota };
}
