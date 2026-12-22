"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Loader2,
  Lock,
  FileText,
  MessageSquare,
  MessageSquarePlus,
  PanelLeft,
  Paperclip,
  Pencil,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { planLabel } from "@/lib/credits";
import { MessageMarkdown } from "@/components/message-markdown";
import {
  assistantGreeting,
  useAssistantChat,
  type ChatMode,
  type ChatMsg,
  type ChatQuota,
  type ChatDocument,
  type Conversation,
} from "@/components/assistant/use-assistant-chat";

export function AssistantChat({
  initialQuestion,
  initialMessages,
  initialQuota,
  initialConversations,
  initialConversationId,
  initialDocument,
  conversationsUnavailable,
  userName,
}: {
  initialQuestion: string | null;
  initialMessages: ChatMsg[];
  initialQuota: ChatQuota | null;
  initialConversations: Conversation[];
  initialConversationId: string | null;
  initialDocument: ChatDocument | null;
  /** True kapag hindi mabasa ang listahan — malamang hindi pa naka-run ang 0043. */
  conversationsUnavailable: boolean;
  userName: string | null;
}) {
  const { language } = useLanguage();
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<ChatMode>("standard");
  const endRef = useRef<HTMLDivElement>(null);
  const {
    messages,
    send,
    loading,
    streaming,
    error,
    notice,
    quota,
    lastCharge,
    conversations,
    activeId,
    switching,
    newChat,
    openConversation,
    deleteConversation,
    renameConversation,
    document,
    attaching,
    attachDocument,
    removeDocument,
  } = useAssistantChat({
    initialMessages,
    initialQuota,
    initialConversations,
    initialConversationId,
    initialDocument,
  });
  const [showList, setShowList] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const canPdf = quota?.plan?.pdf === true;
  /** Walang naka-save na thread: ito ang draft na "Bagong chat". */
  const isNewChat = activeId === null;

  const startNewChat = () => {
    newChat();
    setInput("");
    setShowList(false);
    // Agad na nakatuon ang cursor, para malinaw na may bagong usapan.
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const greeting = assistantGreeting(language, userName);
  const maxChars = quota?.plan?.maxChars ?? null;
  const overLimit = maxChars !== null && input.length > maxChars;
  const canReport = quota?.plan?.report === true;

  const askedInitial = useRef(false);
  useEffect(() => {
    if (askedInitial.current || !initialQuestion) return;
    askedInitial.current = true;
    void send(initialQuestion);
  }, [initialQuestion, send]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const submit = () => {
    if (!input.trim() || loading || overLimit) return;
    void send(input, mode);
    setInput("");
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-8rem)] max-w-5xl gap-4">
      <aside
        className={`${showList ? "flex" : "hidden"} w-full shrink-0 flex-col lg:flex lg:w-64`}
        aria-label={localized(language, "Conversations", "Mga usapan")}
      >
        <Button
          variant="outline"
          className="justify-start gap-2"
          onClick={startNewChat}
          disabled={loading}
        >
          <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
          {localized(language, "New chat", "Bagong chat")}
        </Button>

        <nav className="card-surface mt-3 min-h-0 flex-1 overflow-y-auto p-2">
          {conversationsUnavailable && (
            <p className="mb-2 rounded-lg bg-amber-500/10 px-2 py-2 text-xs text-amber-700 dark:text-amber-400">
              {localized(
                language,
                "Could not load your chats. If this is a new deployment, run the 0043 migration.",
                "Hindi ma-load ang mga usapan. Kung bagong deploy ito, patakbuhin ang 0043 migration.",
              )}
            </p>
          )}

          {/* Ang draft ay hindi pa naka-save sa DB — pero dapat may makita ang
              user na bagong usapan pagkatapos pindutin ang "Bagong chat". */}
          {isNewChat && (
            <div className="mb-1 flex items-center gap-2 rounded-lg bg-primary/10 px-2 py-2 text-sm font-medium">
              <MessageSquarePlus className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate">
                {localized(language, "New chat", "Bagong chat")}
              </span>
            </div>
          )}

          {conversations.length === 0 ? (
            !isNewChat && (
              <p className="px-2 py-3 text-xs text-muted-foreground">
                {localized(
                  language,
                  "No conversations yet. Ask something to start one.",
                  "Wala pang usapan. Magtanong para makapagsimula.",
                )}
              </p>
            )
          ) : (
            <ul className="space-y-1">
              {conversations.map((conversation) => {
                const active = conversation.id === activeId;
                return (
                  <li key={conversation.id} className="group flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        void openConversation(conversation.id);
                        setShowList(false);
                      }}
                      disabled={loading || switching}
                      className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-left text-sm ${
                        active ? "bg-primary/10 font-medium text-foreground" : "text-muted-foreground hover:bg-muted"
                      }`}
                      title={conversation.title}
                    >
                      <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {renamingId === conversation.id ? (
                        <input
                          autoFocus
                          value={renameValue}
                          onChange={(event) => setRenameValue(event.target.value)}
                          onClick={(event) => event.stopPropagation()}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              void renameConversation(conversation.id, renameValue);
                              setRenamingId(null);
                            } else if (event.key === "Escape") {
                              event.preventDefault();
                              setRenamingId(null);
                            }
                          }}
                          onBlur={() => {
                            void renameConversation(conversation.id, renameValue);
                            setRenamingId(null);
                          }}
                          aria-label={localized(language, "Chat title", "Pamagat ng usapan")}
                          className="min-w-0 flex-1 rounded border border-border bg-background px-1.5 py-0.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                      ) : (
                        <span className="truncate">{conversation.title}</span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingId(conversation.id);
                        setRenameValue(conversation.title);
                      }}
                      disabled={loading}
                      aria-label={localized(language, "Rename chat", "Palitan ang pamagat")}
                      className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:bg-muted focus-visible:opacity-100"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          window.confirm(
                            localized(
                              language,
                              "Delete this conversation and its messages?",
                              "Burahin ang usapan na ito at ang mga mensahe?",
                            ),
                          )
                        ) {
                          void deleteConversation(conversation.id);
                        }
                      }}
                      disabled={loading}
                      aria-label={localized(language, "Delete conversation", "Burahin ang usapan")}
                      className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive focus-visible:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowList((open) => !open)}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted lg:hidden"
              aria-label={localized(language, "Show conversations", "Ipakita ang mga usapan")}
              aria-expanded={showList}
            >
              <PanelLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <h1 className="font-display text-3xl font-semibold">
              {localized(language, "AI assistant", "AI assistant")}
            </h1>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {localized(
              language,
              "Ask anything. Each answer uses credits from your plan.",
              "Magtanong ng kahit ano. Bawat sagot ay gumagamit ng credits mula sa plan mo.",
            )}
          </p>
        </div>
        {quota && (
          <div className="flex flex-wrap items-center gap-2">
            <p
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                quota.available === 0 ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground"
              }`}
            >
              {localized(language, `${quota.available} credits left`, `${quota.available} credits ang natitira`)}
              {quota.planCode ? ` · ${planLabel(quota.planCode)}` : ""}
            </p>
            {typeof quota.searchRemaining === "number" && typeof quota.searchLimit === "number" && (
              <p
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  quota.searchRemaining === 0 ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground"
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
                {streaming && i === messages.length - 1 && m.role === "assistant" && (
                  <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-primary align-middle" aria-hidden="true" />
                )}
              </div>
            </div>
          ))}

          {loading && !streaming && (
            <div className="flex justify-start">
              <div className="flex items-center gap-2 rounded-2xl bg-muted px-4 py-2.5 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{" "}
                {localized(language, "Thinking…", "Nag-iisip…")}
              </div>
            </div>
          )}

          {messages.length === 0 && (
            <p className="px-1 text-xs text-muted-foreground">
              {localized(
                language,
                "New conversation. Ask anything, or attach a PDF.",
                "Bagong usapan. Magtanong ng kahit ano, o maglakip ng PDF.",
              )}
            </p>
          )}

          <div ref={endRef} />
        </div>

        {notice && (
          <div
            className={`mx-5 mb-2 flex items-start gap-2 rounded-lg px-3 py-2 text-xs ${
              notice.kind === "upgrade"
                ? "bg-primary/10 text-foreground"
                : "bg-amber-500/10 text-amber-700 dark:text-amber-400"
            }`}
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <p>{notice.message}</p>
              {notice.kind === "upgrade" && (
                <Link href="/buy" className="inline-flex items-center gap-1 font-medium underline">
                  {localized(language, "See plans", "Tingnan ang plans")}
                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
        )}

        {error && <p className="px-5 pb-2 text-sm text-destructive">{error}</p>}

        <div className="border-t border-border p-3">
          <div className="mb-2 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMode("standard")}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                mode === "standard" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
              }`}
            >
              {localized(language, "Standard", "Standard")}
            </button>
            <button
              type="button"
              onClick={() => canReport && setMode("extended")}
              disabled={!canReport}
              title={
                canReport
                  ? undefined
                  : localized(language, "Report mode is part of Student Pro", "Ang report mode ay para sa Student Pro")
              }
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium ${
                mode === "extended" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
              } ${canReport ? "" : "opacity-50"}`}
            >
              {!canReport && <Lock className="h-3 w-3" aria-hidden="true" />}
              {localized(language, "Report", "Report")}
            </button>
          </div>

          {document && (
            <div className="mb-2 flex items-center gap-2 rounded-lg bg-muted px-2 py-1.5 text-xs">
              <FileText className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{document.filename}</span>
              <span className="shrink-0 text-muted-foreground">
                {document.pages} {localized(language, "pages", "pahina")}
              </span>
              <button
                type="button"
                onClick={() => void removeDocument()}
                aria-label={localized(language, "Remove the PDF", "Alisin ang PDF")}
                className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-destructive"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <input
            ref={fileRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void attachDocument(file);
              event.target.value = "";
            }}
          />

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            className="flex items-end gap-2"
          >
            <div className="flex-1">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    submit();
                  }
                }}
                rows={3}
                disabled={loading}
                placeholder={localized(
                  language,
                  "Paste your question, essay draft, or code…",
                  "I-paste ang tanong, draft ng essay, o code mo…",
                )}
                aria-label={localized(language, "Your message", "Mensahe mo")}
                className={`w-full resize-y rounded-lg border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  overLimit ? "border-destructive" : "border-border"
                }`}
              />
              {maxChars !== null && (
                <p
                  className={`mt-1 flex items-center justify-between gap-2 text-xs ${
                    overLimit ? "text-destructive" : "text-muted-foreground"
                  }`}
                >
                  <span>
                    {lastCharge !== null
                      ? localized(
                          language,
                          `${lastCharge} credit${lastCharge === 1 ? "" : "s"} used for the last answer`,
                          `${lastCharge} credit ang nagamit sa huling sagot`,
                        )
                      : ""}
                  </span>
                  <span>
                    {input.length.toLocaleString()} / {maxChars.toLocaleString()}
                  </span>
                </p>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              className="shrink-0"
              onClick={() => fileRef.current?.click()}
              disabled={loading || attaching || !canPdf}
              title={
                canPdf
                  ? localized(language, "Attach a PDF", "Maglakip ng PDF")
                  : localized(
                      language,
                      "PDF analysis is not part of your plan",
                      "Ang PDF analysis ay hindi kasama sa plan mo",
                    )
              }
              aria-label={localized(language, "Attach a PDF", "Maglakip ng PDF")}
            >
              {attaching ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Paperclip className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
            <Button
              type="submit"
              className="shrink-0"
              loading={loading}
              disabled={!input.trim() || overLimit}
              aria-label={localized(language, "Send", "I-send")}
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </Button>
          </form>
        </div>
      </div>
      </div>
    </div>
  );
}
