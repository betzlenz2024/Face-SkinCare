"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MessageSquarePlus } from "lucide-react";
import { ConversationList, type ConversationRow } from "@/components/conversation-list";
import { UndoToast } from "@/components/undo-toast";
import { useUndoDelete } from "@/lib/use-undo-delete";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";

async function fetchConversations(): Promise<ConversationRow[] | null> {
  try {
    const res = await fetch("/api/chat/conversations", { cache: "no-store" });
    if (!res.ok) return null;
    const json = (await res.json()) as { conversations?: ConversationRow[] };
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
  const [conversations, setConversations] = useState<ConversationRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const reload = async () => {
    const list = await fetchConversations();
    if (list) {
      setConversations(list);
      setLoadFailed(false);
    } else {
      setLoadFailed(true);
    }
  };

  useEffect(() => {
    if (pathname !== "/assistant") return;
    let cancelled = false;

    const run = async () => {
      const list = await fetchConversations();
      if (cancelled) return;
      if (list) {
        setConversations(list);
        setLoadFailed(false);
      } else {
        setLoadFailed(true);
      }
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

  const wantsNew = searchParams.get("new") === "1";
  const activeId = wantsNew ? null : searchParams.get("c") ?? conversations[0]?.id ?? null;

  const rename = async (id: string, title: string) => {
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

  const togglePin = async (id: string, pinned: boolean) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/chat/conversations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pinned }),
      });
      if (res.ok) {
        await reload();
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const bulkDelete = async (ids: string[]) => {
    setBusy(true);
    try {
      const res = await fetch("/api/chat/conversations", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) return;
      await reload();
      if (activeId && ids.includes(activeId)) router.push("/assistant?new=1");
      else router.refresh();
    } finally {
      setBusy(false);
    }
  };

  // Burahin agad sa listahan, pero may 5 segundo para bawiin.
  const { pending, hiddenIds, requestDelete, undo } = useUndoDelete(remove);

  if (pathname !== "/assistant") return null;

  return (
    <div className="mt-3 flex min-h-0 flex-1 flex-col">
      <Link
        href="/assistant?new=1"
        aria-current={wantsNew ? "page" : undefined}
        className={`flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
          wantsNew
            ? "border-primary/30 bg-primary/10 text-foreground"
            : "border-border hover:bg-muted"
        }`}
      >
        <MessageSquarePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
        {localized(language, "New chat", "Bagong chat")}
      </Link>

      <div className="mt-2 flex min-h-0 flex-1 flex-col">
        <ConversationList
          conversations={conversations.filter((conversation) => !hiddenIds.includes(conversation.id))}
          activeId={activeId}
          disabled={busy}
          hrefFor={(id) => `/assistant?c=${id}`}
          onRename={rename}
          onDelete={requestDelete}
          onTogglePin={togglePin}
          onBulkDelete={bulkDelete}
          loadError={loadFailed}
          onRetry={() => void reload()}
        />
      </div>

      {pending && <UndoToast title={pending.title} onUndo={undo} />}
    </div>
  );
}
