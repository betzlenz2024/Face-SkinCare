"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Send, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { planLabel } from "@/lib/credits";
import { MessageMarkdown } from "@/components/message-markdown";
import {
  assistantGreeting,
  useAssistantChat,
  type ChatMsg,
  type ChatQuota,
} from "@/components/assistant/use-assistant-chat";

const suggestions: [string, string][] = [
  ["What does my result mean?", "Ano ang ibig sabihin ng resulta ko?"],
  ["What should I focus on first?", "Ano ang dapat kong unahin?"],
  ["How do I build a simple routine?", "Paano gumawa ng simpleng routine?"],
];

export function AssistantChat({
  reportId,
  initialQuestion,
  initialMessages,
  initialQuota,
  userName,
}: {
  reportId: string | null;
  initialQuestion: string | null;
  initialMessages: ChatMsg[];
  initialQuota: ChatQuota | null;
  userName: string | null;
}) {
  const { language } = useLanguage();
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const { messages, send, loading, error, quota } = useAssistantChat({
    reportId,
    initialMessages,
    initialQuota,
  });

  const greeting = assistantGreeting(language, userName, Boolean(reportId));

  // Tanong na galing sa analysis page — ipadala agad, isang beses lang.
  const askedInitial = useRef(false);
  useEffect(() => {
    if (askedInitial.current || !initialQuestion) return;
    askedInitial.current = true;
    void send(initialQuestion);
  }, [initialQuestion, send]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  return (
    <div className="mx-auto flex h-[calc(100vh-8rem)] max-w-3xl flex-col">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-3xl font-semibold">
            {localized(language, "AI study assistant", "AI study assistant")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {localized(
              language,
              "Ask about any subject. Each answer uses credits from your plan.",
              "Magtanong sa kahit anong subject. Bawat sagot ay gumagamit ng credits mula sa plan mo.",
            )}
          </p>
        </div>
        {quota && (
          <div className="flex flex-wrap items-center gap-2">
            <p
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                quota.available === 0
                  ? "bg-destructive/10 text-destructive"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {localized(
                language,
                `${quota.available} credits left`,
                `${quota.available} credits ang natitira`,
              )}
              {quota.planCode ? ` · ${planLabel(quota.planCode)}` : ""}
            </p>
            {typeof quota.searchRemaining === "number" && typeof quota.searchLimit === "number" && (
              <p
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  quota.searchRemaining === 0
                    ? "bg-destructive/10 text-destructive"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {localized(
                  language,
                  `${quota.searchRemaining} of ${quota.searchLimit} web searches left`,
                  `${quota.searchRemaining} sa ${quota.searchLimit} web search ang natitira`,
                )}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="card-surface flex flex-1 flex-col overflow-hidden p-0">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          <div className="flex justify-start">
            <div className="max-w-[85%] rounded-2xl bg-muted px-4 py-2.5 text-sm leading-relaxed text-foreground">
              <Sparkles className="mb-1 inline h-3.5 w-3.5 text-primary" aria-hidden="true" /> {greeting}
            </div>
          </div>

          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                  m.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
                }`}
              >
                {m.role === "assistant" && (
                  <Sparkles className="mb-1 inline h-3.5 w-3.5 text-primary" aria-hidden="true" />
                )}{" "}
                {m.role === "assistant" ? (
                  <MessageMarkdown content={m.content} />
                ) : (
                  <span className="whitespace-pre-wrap break-words">{m.content}</span>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex justify-start">
              <div className="flex items-center gap-2 rounded-2xl bg-muted px-4 py-2.5 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{" "}
                {localized(language, "Thinking…", "Nag-iisip…")}
              </div>
            </div>
          )}

          <div ref={endRef} />
        </div>

        {messages.length === 0 && !loading && (
          <div className="flex flex-wrap gap-2 px-5 pb-3">
            {suggestions.map(([en, fil]) => {
              const label = localized(language, en, fil);
              return (
                <button
                  key={en}
                  type="button"
                  onClick={() => send(label)}
                  className="rounded-full border border-border bg-background px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted"
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}

        {error && <p className="px-5 pb-2 text-sm text-destructive">{error}</p>}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
            setInput("");
          }}
          className="flex items-center gap-2 border-t border-border p-3"
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={localized(language, "Ask a question about your skin…", "Magtanong tungkol sa balat mo…")}
            disabled={loading}
            aria-label={localized(language, "Your question", "Tanong mo")}
          />
          <Button
            type="submit"
            className="shrink-0"
            loading={loading}
            disabled={!input.trim()}
            aria-label={localized(language, "Send", "I-send")}
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </Button>
        </form>
      </div>
    </div>
  );
}
