"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Loader2, MessageCircle, Send, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { MessageMarkdown } from "@/components/message-markdown";
import { assistantGreeting, useAssistantChat } from "@/components/assistant/use-assistant-chat";

const TEASER_KEY = "assistant-teaser-seen";

export function AssistantDock({
  reportId,
  userName,
}: {
  reportId: string | null;
  userName: string | null;
}) {
  const { language } = useLanguage();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [teaser, setTeaser] = useState(false);
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const { messages, send, loading, error, quota, refreshQuota } = useAssistantChat({ reportId });

  const greeting = assistantGreeting(language, userName, Boolean(reportId));

  useEffect(() => {
    if (!reportId || sessionStorage.getItem(TEASER_KEY)) return;
    const timer = setTimeout(() => setTeaser(true), 1200);
    return () => clearTimeout(timer);
  }, [reportId]);

  useEffect(() => {
    if (!open) return;
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [open, messages, loading]);

  function rememberSeen() {
    setTeaser(false);
    try {
      sessionStorage.setItem(TEASER_KEY, "1");
    } catch {
      // Private mode — hindi kritikal.
    }
  }

  function openChat() {
    rememberSeen();
    setOpen(true);
    void refreshQuota();
  }

  // Lumabas lang pagkatapos ng scan — walang resulta, walang dock.
  // Huwag sa /scan (nakakasagabal sa camera) at /assistant (duplicate).
  if (!reportId) return null;
  if (pathname.startsWith("/scan") || pathname.startsWith("/assistant")) return null;

  return (
    <>
      {open && (
        <div
          role="dialog"
          aria-label={localized(language, "AI assistant", "AI assistant")}
          className="fixed inset-x-3 bottom-20 z-50 flex max-h-[70vh] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl sm:inset-x-auto sm:right-4 sm:w-[24rem]"
        >
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
            <p className="text-sm font-semibold">
              {localized(language, "AI assistant", "AI assistant")}
            </p>
            {quota && (
              <span
                className={`flex-1 text-xs ${
                  quota.remaining === 0 ? "text-destructive" : "text-muted-foreground"
                }`}
              >
                {localized(
                  language,
                  `${quota.remaining} of ${quota.limit} left today`,
                  `${quota.remaining} sa ${quota.limit} natitira ngayon`,
                )}
              </span>
            )}
            <Link
              href={reportId ? `/assistant?report=${reportId}` : "/assistant"}
              className="text-xs font-medium text-primary underline-offset-2 hover:underline"
            >
              {localized(language, "Open full", "Buksan")}
            </Link>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={localized(language, "Close assistant", "Isara ang assistant")}
              className="rounded-full p-1 text-muted-foreground hover:bg-muted"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* min-h-0: kung wala ito, hindi lumiliit ang flex child at
              umaapaw ang mensahe sa ilalim ng input box. */}
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
            <div className="flex justify-start">
              <div className="max-w-[90%] rounded-2xl bg-muted px-3 py-2 text-sm leading-relaxed text-foreground">
                <Sparkles className="mb-1 inline h-3.5 w-3.5 text-primary" aria-hidden="true" /> {greeting}
              </div>
            </div>

            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[90%] rounded-2xl px-3 py-2 text-sm leading-relaxed ${
                    m.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
                  }`}
                >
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
                <div className="flex items-center gap-2 rounded-2xl bg-muted px-3 py-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {localized(language, "Thinking…", "Nag-iisip…")}
                </div>
              </div>
            )}

            {error && <p className="text-sm text-destructive">{error}</p>}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
              setInput("");
            }}
            className="flex items-center gap-2 border-t border-border p-2"
          >
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={localized(language, "Ask about this result…", "Itanong tungkol sa result na ito…")}
              disabled={loading}
              aria-label={localized(language, "Your question", "Tanong mo")}
            />
            <Button
              type="submit"
              size="sm"
              className="h-9 w-9 shrink-0 px-0"
              loading={loading}
              disabled={!input.trim()}
              aria-label={localized(language, "Send", "I-send")}
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </Button>
          </form>
        </div>
      )}

      {teaser && !open && (
        <div className="fixed bottom-24 right-4 z-50 max-w-[17rem] rounded-2xl border border-border bg-card p-3 shadow-xl sm:bottom-24">
          <button
            type="button"
            onClick={openChat}
            className="text-left text-sm leading-relaxed text-foreground"
          >
            {greeting}
          </button>
          <button
            type="button"
            onClick={rememberSeen}
            aria-label={localized(language, "Dismiss", "Isara")}
            className="absolute -right-1 -top-1 rounded-full border border-border bg-card p-1 text-muted-foreground shadow"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => (open ? setOpen(false) : openChat())}
        aria-expanded={open}
        aria-label={localized(language, "Ask the AI assistant", "Tanungin ang AI assistant")}
        className="fixed bottom-5 right-4 z-50 flex items-center gap-2 rounded-full bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        {open ? <X className="h-5 w-5" aria-hidden="true" /> : <MessageCircle className="h-5 w-5" aria-hidden="true" />}
        <span className="hidden sm:inline">
          {open
            ? localized(language, "Close", "Isara")
            : localized(language, "Ask about my result", "Itanong ang result")}
        </span>
      </button>
    </>
  );
}
