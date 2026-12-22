"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MessageSquare, MessageSquarePlus, Pencil, Trash2 } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";

type Conversation = { id: string; title: string; updated_at: string };

async function fetchConversations(): Promise<Conversation[] | null> {
  try {
    const res = await fetch("/api/chat/conversations", { cache: "no-store" });
    if (!res.ok) return null;
    const json = (await res.json()) as { conversations?: Conversation[] };
    return json.conversations ?? [];
  } catch {
    return null;
  }
}

/**
 * Ang listahan ng usapan ay bahagi na ng menu, hindi ng chat panel — isang
 * lugar lang ang pinipindot para lumipat ng usapan, sa desktop at mobile.
 */
export function ConversationMenu() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { language } = useLanguage();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    const list = await fetchConversations();
    if (list) setConversations(list);
  };

  useEffect(() => {
    if (pathname !== "/assistant") return;
    let cancelled = false;

    const run = async () => {
      const list = await fetchConversations();
      if (!cancelled && list) setConversations(list);
    };

    void run();
    // Ang chat hook ang nagpapadala nito kapag may bagong usapan.
    const onChange = () => void run();
    window.addEventListener("conversations:changed", onChange);
    return () => {
      cancelled = true;
      window.removeEventListener("conversations:changed", onChange);
    };
  }, [pathname]);

  if (pathname !== "/assistant") return null;

  const wantsNew = searchParams.get("new") === "1";
  const activeId = wantsNew ? null : searchParams.get("c") ?? conversations[0]?.id ?? null;

  const rename = async (id: string) => {
    const title = renameValue.trim();
    setRenamingId(null);
    if (!title) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/chat/conversations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (res.ok) {
        await reload();
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    if (
      !window.confirm(
        localized(
          language,
          "Delete this conversation and its messages?",
          "Burahin ang usapan na ito at ang mga mensahe?",
        ),
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/chat/conversations/${id}`, { method: "DELETE" });
      if (!res.ok) return;
      await reload();
      if (id === activeId) router.push("/assistant?new=1");
      else router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 min-h-0 flex-1 overflow-y-auto">
      <Link
        href="/assistant?new=1"
        aria-current={wantsNew ? "page" : undefined}
        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
          wantsNew
            ? "border-primary/30 bg-primary/10 text-foreground"
            : "border-border hover:bg-muted"
        }`}
      >
        <MessageSquarePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
        {localized(language, "New chat", "Bagong chat")}
      </Link>

      <ul className="mt-2 space-y-0.5">
        {conversations.map((conversation) => {
          const active = conversation.id === activeId;
          return (
            <li key={conversation.id} className="group flex items-center gap-1">
              <Link
                href={`/assistant?c=${conversation.id}`}
                aria-current={active ? "page" : undefined}
                title={conversation.title}
                className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-sm transition-colors ${
                  active
                    ? "bg-primary/10 font-medium text-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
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
                        void rename(conversation.id);
                      } else if (event.key === "Escape") {
                        event.preventDefault();
                        setRenamingId(null);
                      }
                    }}
                    onBlur={() => void rename(conversation.id)}
                    aria-label={localized(language, "Chat title", "Pamagat ng usapan")}
                    className="min-w-0 flex-1 rounded border border-border bg-background px-1.5 py-0.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                ) : (
                  <span className="truncate">{conversation.title}</span>
                )}
              </Link>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setRenamingId(conversation.id);
                  setRenameValue(conversation.title);
                }}
                aria-label={localized(language, "Rename chat", "Palitan ang pamagat")}
                className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:bg-muted focus-visible:opacity-100"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void remove(conversation.id)}
                aria-label={localized(language, "Delete conversation", "Burahin ang usapan")}
                className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive focus-visible:opacity-100"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
