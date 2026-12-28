"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  RotateCcw,
  ArrowUpRight,
  Check,
  FileText,
  Loader2,
  Lock,
  Menu,
  MessageSquarePlus,
  Paperclip,
  Plus,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AppNav } from "@/components/app-nav";
import { CreditsBadge } from "@/components/credits-badge";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { creditsLevel, shouldShowCharCounter, shouldShowSend } from "@/lib/assistant-ui";
import { isNearBottom } from "@/lib/chat-scroll";
import { displayTitle } from "@/lib/conversations";
import { estimateReadCredits } from "@/lib/full-read";
import { imageDeliveryMode } from "@/lib/image-delivery";
import { MessageMarkdown } from "@/components/message-markdown";
import { ConversationList } from "@/components/conversation-list";
import { UndoToast } from "@/components/undo-toast";
import { useUndoDelete } from "@/lib/use-undo-delete";
import { CopyButton } from "@/components/copy-button";
import { useFocusTrap } from "@/lib/use-focus-trap";
import { clearDraft, readDraft, saveDraft } from "@/lib/chat-drafts";
import {
  assistantGreeting,
  useAssistantChat,
  type ChatDocument,
  type ChatMode,
  type ChatMsg,
  type ChatQuota,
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
  const [input, setInput] = useState(() => readDraft(initialConversationId));
  const [mode, setMode] = useState<ChatMode>("standard");
  const {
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
    conversations,
    activeId,
    newChat,
    openConversation,
    deleteConversation,
    togglePin,
    bulkDelete,
    renameConversation,
    document,
    attaching,
    attachmentProgress,
    attachDocument,
    removeDocument,
    reading,
    readWholeDocument,
  } = useAssistantChat({
    initialMessages,
    initialQuota,
    initialConversations,
    initialConversationId,
    initialDocument,
  });

  const {
    pending: pendingDelete,
    hiddenIds,
    requestDelete,
    undo: undoDelete,
  } = useUndoDelete(deleteConversation);

  const [showList, setShowList] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(true);
  const [announcement, setAnnouncement] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const [plusMenu, setPlusMenu] = useState(false);
  /** Dalawang tapag bago gumastos: "basahin ang buong file" ay maraming credits. */
  const [confirmRead, setConfirmRead] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const greeting = assistantGreeting(language, userName);
  const maxChars = quota?.plan?.maxChars ?? null;
  const overLimit = maxChars !== null && input.length > maxChars;
  const canReport = quota?.plan?.report === true;
  const canAttach = quota?.plan?.pdf === true;
  /** Walang naka-save na thread: ito ang draft na "Bagong chat". */
  const isNewChat = activeId === null;
  const credits = quota ? creditsLevel(quota.available, null) : "ok";

  // Pamagat sa itaas ng chatbox. Habang wala pang usapan sa server (o lumang
  // usapan na hindi pa napapangalanan), ang unang tanong ang pinapakita —
  // kaya agad lumalabas ang "hi" sa halip na "Bagong chat".
  const storedTitle = conversations.find((conversation) => conversation.id === activeId)?.title ?? null;
  const firstQuestion = messages.find((message) => message.role === "user")?.content ?? null;
  const headerTitle = displayTitle(storedTitle, firstQuestion);

  // Habang sumasagot, nakapako sa itaas ang tanong — kapag nag-scroll pataas
  // ang estudyante sa gitna ng mahabang sagot, alam pa rin niya ang sinasagot.
  const lastQuestion = messages.reduce<string | null>(
    (found, message) => (message.role === "user" ? message.content : found),
    null,
  );

  const startNewChat = () => {
    newChat();
    setInput(readDraft(null));
    setShowList(false);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const askedInitial = useRef(false);
  useEffect(() => {
    if (askedInitial.current || !initialQuestion) return;
    askedInitial.current = true;
    void send(initialQuestion);
  }, [initialQuestion, send]);

  // Sumusunod lang kapag ang estudyante mismo ang nasa ilalim. Kapag nag-scroll
  // siya pataas para magbasa, hindi natin hinahatak pabalik sa bawat token.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element || !pinned) return;
    element.scrollTop = element.scrollHeight;
  }, [messages, pinned]);

  // Esc = itigil ang sagot, para hindi kailanganin ang mouse.
  useEffect(() => {
    if (!loading) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (showList) return;
      event.preventDefault();
      stop();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [loading, stop, showList]);

  // Isang linya kapag blangko, umaangat hanggang limang linya.
  useEffect(() => {
    const element = inputRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 160)}px`;
  }, [input]);

  const submit = () => {
    if (!input.trim() || loading || overLimit) return;
    // Para sa screen reader: may naririnig habang sumasagot, at kapag tapos na.
    setAnnouncement(localized(language, "Writing the answer…", "Ginagawa ang sagot…"));
    void send(input, mode).finally(() => {
      setAnnouncement(localized(language, "Answer finished.", "Tapos na ang sagot."));
    });
    setInput("");
    // Naipadala na — huwag nang bumalik ang lumang draft.
    clearDraft(activeId);
    clearDraft(null);
    setPlusMenu(false);
    inputRef.current?.focus();
  };

  // Drawer: nakakulong ang focus sa loob, Esc ay nagsasara, at bumabalik ang
  // focus sa button na nagbukas nito.
  useFocusTrap(showList, drawerRef, () => setShowList(false));

  const conversationList = (
    <>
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
          <span className="truncate">{localized(language, "New chat", "Bagong chat")}</span>
        </div>
      )}

      {conversations.length === 0
        ? !isNewChat && (
            <p className="px-2 py-3 text-xs text-muted-foreground">
              {localized(
                language,
                "No conversations yet. Ask something to start one.",
                "Wala pang usapan. Magtanong para makapagsimula.",
              )}
            </p>
          )
        : (
          <ConversationList
            conversations={conversations.filter((conversation) => !hiddenIds.includes(conversation.id))}
            activeId={activeId}
            disabled={loading}
            onOpen={(id) => {
              setInput(readDraft(id));
              setPinned(true);
              void openConversation(id);
              setShowList(false);
            }}
            onRename={renameConversation}
            onDelete={requestDelete}
            onTogglePin={togglePin}
            onBulkDelete={bulkDelete}
          />
        )}
    </>
  );

  return (
    <div className="mx-auto flex h-[calc(100dvh-5rem)] max-w-5xl gap-4 lg:h-[calc(100vh-8rem)]">
      {showList && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={localized(language, "Chats and menu", "Mga usapan at menu")}
        >
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            aria-label={localized(language, "Close menu", "Isara ang menu")}
            className="absolute inset-0 bg-black/40"
            onClick={() => setShowList(false)}
          />
          <div
            ref={drawerRef}
            className="absolute inset-y-0 left-0 flex w-[85%] max-w-xs flex-col overflow-y-auto bg-card p-3 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <CreditsBadge />
              <button
                type="button"
                onClick={() => setShowList(false)}
                aria-label={localized(language, "Close menu", "Isara ang menu")}
                className="grid h-11 w-11 place-items-center rounded-full text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <Button
              variant="outline"
              className="mt-2 justify-start gap-2"
              onClick={() => {
                setPinned(true);
                startNewChat();
              }}
              disabled={loading}
            >
              <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
              {localized(language, "New chat", "Bagong chat")}
            </Button>

            <nav className="mt-3 min-h-0 flex-1 overflow-y-auto">{conversationList}</nav>

            <div className="mt-3 border-t border-border pt-2">
              <AppNav />
            </div>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 pb-2">
          {credits !== "ok" && (
            <Link
              href="/buy"
              className="rounded-full bg-destructive/10 px-3 py-1 text-xs font-medium text-destructive"
            >
              {credits === "empty"
                ? localized(language, "No credits left", "Wala nang credits")
                : localized(language, "Almost out of credits", "Malapit nang maubos ang credits")}
            </Link>
          )}

          <button
            type="button"
            onClick={() => setShowList(true)}
            className="ml-auto grid h-11 w-11 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted lg:hidden"
            aria-label={localized(language, "Open menu", "Buksan ang menu")}
            aria-expanded={showList}
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <p role="status" aria-live="polite" className="sr-only">
          {announcement}
        </p>

        <div className="card-surface flex flex-1 flex-col overflow-hidden p-0">
          {headerTitle && (
            <div className="flex items-center gap-2 border-b border-border px-5 py-2.5">
              <h1 className="truncate font-display text-sm font-semibold" title={headerTitle}>
                {headerTitle}
              </h1>
            </div>
          )}

          <div className="relative min-h-0 flex-1">
            <div
              ref={scrollRef}
              onScroll={(event) => {
                const element = event.currentTarget;
                setPinned(
                  isNearBottom({
                    scrollTop: element.scrollTop,
                    scrollHeight: element.scrollHeight,
                    clientHeight: element.clientHeight,
                  }),
                );
              }}
              className="h-full space-y-4 overflow-y-auto p-5 [scrollbar-gutter:stable]"
            >
              {streaming && lastQuestion && (
                <div className="sticky top-0 z-10 -mx-5 -mt-5 mb-1 flex items-baseline gap-2 border-b border-border bg-card/95 px-5 py-2 backdrop-blur">
                  <span className="shrink-0 text-xs font-medium text-muted-foreground">
                    {localized(language, "Answering:", "Sinasagot:")}
                  </span>
                  <span className="truncate text-xs text-foreground">{lastQuestion}</span>
                </div>
              )}

              {messages.length === 0 && (
                <div className="flex justify-start">
                  <div className="max-w-[85%] rounded-2xl bg-muted px-4 py-2.5 text-sm leading-relaxed text-foreground">
                    <Sparkles className="mb-1 inline h-3.5 w-3.5 text-primary" aria-hidden="true" />{" "}
                    {greeting}
                  </div>
                </div>
              )}

              {messages.map((m, i) => (
                <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div className="group max-w-[85%]">
                    <div
                      className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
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
                      <span
                        className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-primary align-middle"
                        aria-hidden="true"
                      />
                    )}
                    </div>

                    {m.content.trim() && !(streaming && i === messages.length - 1) && (
                      <div className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                        <CopyButton text={m.content} />
                      </div>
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

            </div>

            {!pinned && messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const element = scrollRef.current;
                  if (element) element.scrollTop = element.scrollHeight;
                  setPinned(true);
                }}
                className="absolute bottom-4 right-4 flex items-center gap-1.5 rounded-full bg-foreground px-3 py-2 text-xs font-medium text-background shadow-lg transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                {streaming || loading
                  ? localized(language, "New answer", "Bagong sagot")
                  : localized(language, "Go to the bottom", "Pumunta sa dulo")}
              </button>
            )}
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

          {error && (
            <div className="flex items-start justify-between gap-3 px-5 pb-2">
              <p className="text-sm text-destructive">{error}</p>
              {retryable && (
                <button
                  type="button"
                  onClick={retry}
                  className="flex shrink-0 items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  {localized(language, "Try again", "Ulitin")}
                </button>
              )}
            </div>
          )}

          <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {attachmentProgress && (
              <div
                className="mb-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs"
                role="status"
                aria-live="polite"
              >
                <div className="flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" aria-hidden="true" />
                  <span className="flex-1">
                    {attachmentProgress.stage === "preparing"
                      ? localized(language, "Preparing file…", "Inihahanda ang file…")
                      : attachmentProgress.stage === "uploading"
                        ? localized(language, "Uploading file…", "Ipinapadala ang file…")
                        : localized(language, "Upload complete. Reading and saving the file…", "Na-upload na. Binabasa at ini-save ang file…")}
                  </span>
                  {attachmentProgress.stage === "uploading" && <span>{attachmentProgress.percent}%</span>}
                </div>
                {attachmentProgress.stage === "uploading" && (
                  <div
                    className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
                    role="progressbar"
                    aria-label={localized(language, "Upload progress", "Progreso ng pag-upload")}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={attachmentProgress.percent}
                  >
                    <div
                      className="h-full rounded-full bg-primary transition-[width] duration-150"
                      style={{ width: `${attachmentProgress.percent}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            {document && (
              <div className="mb-2 flex items-center gap-2 rounded-lg bg-muted px-2 py-1.5 text-xs">
                <FileText className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{document.filename}</span>
                <span className="shrink-0 text-muted-foreground">
                  {document.pages > 0
                    ? `${document.pages} ${localized(language, "pages", "pahina")}`
                    : localized(language, "image", "larawan")}
                </span>
                <button
                  type="button"
                  onClick={() => void removeDocument()}
                  aria-label={localized(language, "Remove the file", "Alisin ang file")}
                  className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-destructive"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {document && document.pages === 0 && (
              (() => {
                const delivery = imageDeliveryMode(document.imageStatus);
                const copy = {
                  direct: localized(
                    language,
                    "The original image will be sent with each question while attached.",
                    "Ipapadala ang mismong larawan kasama ng bawat tanong habang naka-attach.",
                  ),
                  ocr_only: localized(
                    language,
                    "OCR text only will be sent. This chat model cannot receive the original image.",
                    "OCR text lang ang ipapadala. Hindi kayang tumanggap ng mismong larawan ang kasalukuyang model.",
                  ),
                  reupload: localized(
                    language,
                    "The original image is unavailable. Remove this attachment and upload the image again; OCR text alone may be used.",
                    "Wala ang orihinal na larawan. Alisin ang attachment at i-upload muli; OCR text lang ang maaaring magamit.",
                  ),
                  unknown: localized(
                    language,
                    "Image delivery is unverified. Do not assume the original image will be sent; only extracted text may be available.",
                    "Hindi pa beripikado ang pagpapadala ng larawan. Huwag ipagpalagay na maipapadala ang orihinal; maaaring extracted text lang ang magamit.",
                  ),
                }[delivery];
                return (
                  <p
                    className={`mb-2 rounded-md px-2 py-1.5 text-xs ${
                      delivery === "direct"
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                        : "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                    }`}
                    role="status"
                    aria-live="polite"
                  >
                    {copy}
                  </p>
                );
              })()
            )}

            {document && !document.notesComplete && (document.chunks ?? 0) > 1 && (
              <div className="mb-2 flex flex-wrap items-center gap-2 px-1 text-xs text-muted-foreground">
                {reading ? (
                  <span>
                    {localized(language, "Reading the whole file", "Binabasa ang buong file")} ·{" "}
                    {reading.notes}/{reading.total}
                  </span>
                ) : confirmRead ? (
                  <>
                    <span>
                      {localized(language, "Read every page? About", "Basahin ang lahat ng pahina? Mga")}{" "}
                      {estimateReadCredits(document.chunks ?? 0)}{" "}
                      {localized(language, "credits", "credits")}.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmRead(false);
                        void readWholeDocument();
                      }}
                      className="rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary hover:bg-primary/20"
                    >
                      {localized(language, "Start", "Simulan")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRead(false)}
                      className="rounded-full px-2 py-0.5 hover:bg-muted"
                    >
                      {localized(language, "Cancel", "Huwag")}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmRead(true)}
                    className="rounded-full bg-muted px-2 py-0.5 hover:bg-primary/10 hover:text-primary"
                  >
                    {localized(language, "Read the whole file", "Basahin ang buong file")} · ~
                    {estimateReadCredits(document.chunks ?? 0)}{" "}
                    {localized(language, "credits", "credits")}
                  </button>
                )}
              </div>
            )}

            {mode === "extended" && (
              <div className="mb-2 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-1 text-xs font-medium text-foreground">
                {localized(language, "Report mode", "Report mode")}
                <button
                  type="button"
                  onClick={() => setMode("standard")}
                  aria-label={localized(language, "Turn off report mode", "Isara ang report mode")}
                  className="rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            )}

            <input
              ref={fileRef}
              type="file"
              accept="application/pdf,.pdf,image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void attachDocument(file);
                event.target.value = "";
              }}
            />

            <form
              onSubmit={(event) => {
                event.preventDefault();
                submit();
              }}
              className={`relative rounded-[1.75rem] border bg-background p-2 transition-colors ${
                overLimit ? "border-destructive" : "border-border"
              }`}
            >
              {/* Mataas ang chatbox at nasa loob ang lahat ng kontrol: ang send
                  ay nasa kanang sulok sa ilalim, hindi sa labas ng kahon. */}
              <textarea
                ref={inputRef}
                value={input}
                onChange={(event) => {
                  setInput(event.target.value);
                  saveDraft(activeId, event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    submit();
                  }
                }}
                rows={3}
                disabled={loading}
                placeholder={localized(language, "Ask anything…", "Magtanong ng kahit ano…")}
                aria-label={localized(language, "Your message", "Mensahe mo")}
                className="block max-h-40 min-h-20 w-full resize-none bg-transparent px-2 py-1.5 text-sm outline-none placeholder:text-muted-foreground"
              />

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPlusMenu((open) => !open)}
                  aria-label={localized(language, "More options", "Karagdagang opsyon")}
                  aria-expanded={plusMenu}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted"
                >
                  <Plus
                    className={`h-5 w-5 transition-transform ${plusMenu ? "rotate-45" : ""}`}
                    aria-hidden="true"
                  />
                </button>

                <div className="ml-auto flex items-center gap-1">
                  {loading ? (
                    <button
                      type="button"
                      onClick={stop}
                      aria-label={localized(language, "Stop the answer", "Itigil ang sagot")}
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-foreground text-background transition-opacity hover:opacity-80"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    </button>
                  ) : shouldShowSend(input) ? (
                    <Button
                      type="submit"
                      className="h-9 w-9 shrink-0 px-0"
                      disabled={overLimit}
                      aria-label={localized(language, "Send", "I-send")}
                    >
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  ) : null}
                </div>
              </div>

              {plusMenu && (
                <>
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-hidden="true"
                    className="fixed inset-0 z-10 cursor-default"
                    onClick={() => setPlusMenu(false)}
                  />
                  <div className="absolute bottom-full left-0 z-20 mb-2 w-64 rounded-2xl border border-border bg-card p-1.5 shadow-xl">
                    <button
                      type="button"
                      onClick={() => {
                        fileRef.current?.click();
                        setPlusMenu(false);
                      }}
                      disabled={!canAttach || attaching}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm hover:bg-muted disabled:opacity-50"
                    >
                      {attaching ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : canAttach ? (
                        <Paperclip className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Lock className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span className="flex-1">
                        {localized(language, "Attach a file", "Maglakip ng file")}
                        {!canAttach && (
                          <span className="block text-xs text-muted-foreground">
                            {localized(language, "Not in your plan", "Wala sa plan mo")}
                          </span>
                        )}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode((current) => (current === "extended" ? "standard" : "extended"));
                        setPlusMenu(false);
                      }}
                      disabled={!canReport}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm hover:bg-muted disabled:opacity-50"
                    >
                      {canReport ? (
                        <FileText className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Lock className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span className="flex-1">
                        {localized(language, "Report mode", "Report mode")}
                      </span>
                      {mode === "extended" && (
                        <Check className="h-4 w-4 text-primary" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </>
              )}
            </form>

            {maxChars !== null && shouldShowCharCounter(input.length, maxChars) && (
              <p
                className={`mt-1 text-right text-xs ${
                  overLimit ? "text-destructive" : "text-muted-foreground"
                }`}
              >
                {input.length.toLocaleString()} / {maxChars.toLocaleString()}
              </p>
            )}
          </div>
        </div>
      </div>

      {pendingDelete && <UndoToast title={pendingDelete.title} onUndo={undoDelete} />}
    </div>
  );
}
