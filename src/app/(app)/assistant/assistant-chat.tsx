"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Send, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";

interface Msg {
  role: "user" | "assistant";
  content: string;
}

const suggestions: [string, string][] = [
  ["How do I build a simple skincare routine?", "Paano gumawa ng simpleng skincare routine?"],
  ["What should I look for when choosing a moisturizer?", "Ano ang dapat kong hanapin kapag pumipili ng moisturizer?"],
  ["What can I do about visible pores?", "Ano ang maaari kong gawin tungkol sa nakikitang mga pores?"],
];

export function AssistantChat({
  reportId,
  initialQuestion,
}: {
  reportId: string | null;
  initialQuestion: string | null;
}) {
  const { language } = useLanguage();
  const [messages, setMessages] = useState<Msg[]>([
    {
      role: "assistant",
      content: localized(
        language,
        "Hello! I’m your SkinSight AI by Bebet assistant. Ask me about your skin analysis or general skincare. I can explain, but I’m not a dermatologist and can’t diagnose.",
        "Kumusta! Ako ang katulong mo sa SkinSight AI by Bebet. Magtanong tungkol sa pagsusuri sa balat mo o pangkalahatang pangangalaga rito. Makapagpapaliwanag ako, pero hindi ako dermatologist at hindi ako makapagbibigay ng diyagnosis.",
      ),
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  // Ang buong kasaysayan ay nasa ref para stable ang `send` — kailangan ito ng
  // auto-send effect sa ibaba nang hindi lumalabag sa exhaustive-deps.
  const messagesRef = useRef<Msg[]>(messages);
  const loadingRef = useRef(false);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || loadingRef.current) return;

      loadingRef.current = true;
      setError(null);
      setInput("");
      setLoading(true);

      const next: Msg[] = [...messagesRef.current, { role: "user", content: trimmed }];
      messagesRef.current = next;
      setMessages(next);

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: next.slice(1),
            language,
            reportId: reportId ?? undefined,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || localized(language, "Something went wrong", "Nagkaroon ng problema"));
        }
        const withReply: Msg[] = [...messagesRef.current, { role: "assistant", content: json.reply }];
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
        requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: "smooth" }));
      }
    },
    [language, reportId],
  );

  // Tanong na galing sa analysis page — ipadala agad, isang beses lang.
  const askedInitial = useRef(false);
  useEffect(() => {
    if (askedInitial.current || !initialQuestion) return;
    askedInitial.current = true;
    void send(initialQuestion);
  }, [initialQuestion, send]);

  return (
    <div className="mx-auto flex h-[calc(100vh-8rem)] max-w-3xl flex-col">
      <div className="mb-4">
        <h1 className="font-display text-3xl font-semibold">
          {localized(language, "AI skincare assistant", "Katulong na AI sa pangangalaga ng balat")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {localized(
            language,
            "Ask about your skin or routine. This is general guidance, not medical advice.",
            "Magtanong tungkol sa balat o rutin mo. Pangkalahatang gabay lamang ito, hindi payong medikal.",
          )}
        </p>
      </div>
      <div className="card-surface flex flex-1 flex-col overflow-hidden p-0">
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                  m.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
                }`}
              >
                {m.role === "assistant" && <Sparkles className="mb-1 inline h-3.5 w-3.5 text-primary" />} {m.content}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="flex items-center gap-2 rounded-2xl bg-muted px-4 py-2.5 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> {localized(language, "Thinking…", "Nag-iisip…")}
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>
        {messages.length === 1 && (
          <div className="flex flex-wrap gap-2 px-5 pb-3">
            {suggestions.map(([en, fil]) => {
              const label = localized(language, en, fil);
              return (
                <button
                  key={en}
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
          }}
          className="flex items-center gap-2 border-t border-border p-3"
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={localized(language, "Ask a question about your skin…", "Magtanong tungkol sa iyong balat…")}
            disabled={loading}
          />
          <Button type="submit" disabled={loading || !input.trim()} className="shrink-0">
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </div>
  );
}
