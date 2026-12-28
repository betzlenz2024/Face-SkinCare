"use client";

import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import {
  CheckSquare,
  ListChecks,
  MessageSquare,
  MoreVertical,
  Pencil,
  Pin,
  PinOff,
  Search,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { filterConversations } from "@/lib/conversation-search";
import { groupByDay } from "@/lib/conversation-groups";
import { exactTime, relativeTime } from "@/lib/relative-time";

export type ConversationRow = {
  id: string;
  title: string;
  updated_at?: string | null;
  pinned?: boolean;
};

type Props = {
  conversations: ConversationRow[];
  activeId: string | null;
  disabled?: boolean;
  /** Kapag binigay, <Link> ang row; kung wala, <button> na tumatawag sa onOpen. */
  hrefFor?: (id: string) => string;
  onOpen?: (id: string) => void;
  onRename: (id: string, title: string) => void | Promise<void>;
  onDelete: (id: string, title: string) => void | Promise<void>;
  /** Kapag binigay, may "I-pin sa taas" sa ⋯ menu. */
  onTogglePin?: (id: string, pinned: boolean) => void | Promise<void>;
  /** Kapag binigay, may piliin-ng-marami na mode. */
  onBulkDelete?: (ids: string[]) => void | Promise<void>;
  /** Hindi nakarating ang listahan — huwag sabihing "walang usapan". */
  loadError?: boolean;
  onRetry?: () => void;
  /** Idinadagdag sa dulo ng ⋯ menu, hal. export at import. */
  menuExtras?: ReactNode;
};

/**
 * Isang listahan lang para sa desktop sidebar at mobile drawer, para hindi
 * nag-iiba ang ugali nila. Ang ⋯ ay laging nakikita — ang hover-only na icon
 * ay hindi lumalabas sa phone, kaya invisible pa rin ang rename at delete.
 */
export function ConversationList({
  conversations,
  activeId,
  disabled = false,
  hrefFor,
  onOpen,
  onRename,
  onDelete,
  onTogglePin,
  onBulkDelete,
  loadError = false,
  onRetry,
  menuExtras,
}: Props) {
  const { language } = useLanguage();
  const [menuId, setMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [query, setQuery] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const renameDone = useRef<string | null>(null);

  useEffect(() => {
    if (!menuId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenuId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuId]);

  // Isang save lang: ang Enter ay nag-trigger din ng blur sa ilang browser.
  const commitRename = (id: string) => {
    if (renameDone.current === id) return;
    renameDone.current = id;
    const title = renameValue.trim();
    setRenamingId(null);
    if (title) void onRename(id, title);
  };

  const cancelRename = (id: string) => {
    renameDone.current = id;
    setRenamingId(null);
  };

  const rowClass = (active: boolean) =>
    `flex min-w-0 flex-1 items-center gap-2 rounded-lg border-l-2 py-2 pl-2 pr-2 text-left text-sm transition-colors ${
      active
        ? "border-primary bg-primary/10 font-medium text-foreground"
        : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
    }`;

  const rowBody = (conversation: ConversationRow) => (
    <>
      {selectMode ? (
        selected.includes(conversation.id) ? (
          <CheckSquare className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
        ) : (
          <Square className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        )
      ) : conversation.pinned ? (
        <Pin className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
      ) : (
        <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      {renamingId === conversation.id ? (
        <input
          autoFocus
          value={renameValue}
          onChange={(event) => setRenameValue(event.target.value)}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commitRename(conversation.id);
            } else if (event.key === "Escape") {
              event.preventDefault();
              cancelRename(conversation.id);
            }
          }}
          onBlur={() => commitRename(conversation.id)}
          aria-label={localized(language, "Chat title", "Pamagat ng usapan")}
          className="min-w-0 flex-1 rounded border border-border bg-background px-1.5 py-0.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      ) : (
        <span className="min-w-0 flex-1 truncate">{conversation.title}</span>
      )}
      {renamingId !== conversation.id && conversation.updated_at && (
        <span
          className="shrink-0 text-[11px] tabular-nums text-muted-foreground"
          title={exactTime(conversation.updated_at, language)}
        >
          {relativeTime(conversation.updated_at, language)}
        </span>
      )}
    </>
  );

  const visible = filterConversations(conversations, query);
  // Sa ilang usapan lang sulit ang search box; sa lima, kalat lang.
  const showSearch = conversations.length > 4;
  type Group = { key: string; label: { en: string; fil: string } | null; items: ConversationRow[] };
  const pinned = visible.filter((conversation) => conversation.pinned);
  const unpinned = visible.filter((conversation) => !conversation.pinned);

  // Kapag naghahanap, patag ang resulta — mas madaling ihambing ang tugma.
  let groups: Group[];
  if (query) {
    groups = [{ key: "results", label: null, items: visible }];
  } else {
    groups = [];
    if (pinned.length > 0) {
      groups.push({ key: "pinned", label: { en: "Pinned", fil: "Naka-pin" }, items: pinned });
    }
    if (!unpinned.some((conversation) => conversation.updated_at)) {
      groups.push({ key: "rest", label: null, items: unpinned });
    } else {
      groups.push(...groupByDay(unpinned));
    }
  }

  const toggleSelected = (id: string) => {
    setSelected((ids) => (ids.includes(id) ? ids.filter((current) => current !== id) : [...ids, id]));
  };
  const searchRef = useRef<HTMLInputElement>(null);
  const rowRefs = useRef(new Map<string, HTMLLIElement>());

  // ⌘K / Ctrl+K / "/" — ang kamay ay nasa keyboard kapag maraming usapan.
  useEffect(() => {
    if (!showSearch) return;
    const onShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      const palette = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
      if (!palette && !(event.key === "/" && !typing)) return;
      event.preventDefault();
      searchRef.current?.focus();
      searchRef.current?.select();
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, [showSearch]);

  const focusRow = (index: number) => {
    if (visible.length === 0) return;
    const bounded = Math.max(0, Math.min(visible.length - 1, index));
    rowRefs.current.get(visible[bounded].id)?.querySelector<HTMLElement>("a,button")?.focus();
  };

  const onListKeyDown = (event: ReactKeyboardEvent<HTMLUListElement>) => {
    const target = event.target as HTMLElement;
    if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;

    const entry = Array.from(rowRefs.current.entries()).find(([, node]) =>
      node.contains(document.activeElement),
    );
    const index = entry ? visible.findIndex((conversation) => conversation.id === entry[0]) : -1;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusRow(index + 1);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      focusRow(index - 1);
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      focusRow(0);
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      focusRow(visible.length - 1);
      return;
    }
    if (index < 0) return;

    const row = visible[index];
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      void onDelete(row.id, row.title);
    } else if (event.key === "F2") {
      event.preventDefault();
      setMenuId(null);
      renameDone.current = null;
      setRenamingId(row.id);
      setRenameValue(row.title);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="sticky top-0 z-10 -mx-1 mb-1 flex items-center gap-1 bg-card/95 px-1 pb-1 backdrop-blur">
        {showSearch ? (
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  setQuery("");
                }
              }}
              placeholder={localized(language, "Search chats", "Hanapin sa mga usapan")}
              aria-label={localized(language, "Search chats", "Hanapin sa mga usapan")}
              className="h-9 w-full rounded-lg border border-border bg-background pl-7 pr-8 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={localized(language, "Clear the search", "Burahin ang hinahanap")}
                className="absolute right-0 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:bg-muted"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        ) : (
          <span className="min-w-0 flex-1" />
        )}

        {onBulkDelete && conversations.length > 1 && (
          <button
            type="button"
            onClick={() => {
              setSelectMode((open) => !open);
              setSelected([]);
            }}
            aria-pressed={selectMode}
            aria-label={
              selectMode
                ? localized(language, "Cancel selection", "Kanselahin ang pagpili")
                : localized(language, "Select several chats", "Pumili ng maraming usapan")
            }
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg transition-colors hover:bg-muted ${
              selectMode ? "bg-primary/10 text-primary" : "text-muted-foreground"
            }`}
          >
            {selectMode ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ListChecks className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      {visible.length === 0 && query && (
        <p className="px-2 py-3 text-xs text-muted-foreground">
          {localized(language, "No chat matches that.", "Walang usapang tugma diyan.")}
        </p>
      )}

      {visible.length === 0 && !query && loadError && (
        <div className="px-2 py-3 text-xs text-muted-foreground">
          <p>
            {localized(language, "Could not load your chats.", "Hindi ma-load ang mga usapan.")}
          </p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-1 rounded-lg px-2 py-1 text-xs font-semibold text-primary hover:bg-primary/10"
            >
              {localized(language, "Try again", "Subukan ulit")}
            </button>
          )}
        </div>
      )}

      {visible.length === 0 && !query && !loadError && (
        <p className="px-2 py-3 text-xs text-muted-foreground">
          {localized(
            language,
            "No conversations yet. Ask something to start one.",
            "Wala pang usapan. Magtanong para makapagsimula.",
          )}
        </p>
      )}

      <ul
        className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pb-1"
        onKeyDown={onListKeyDown}
      >
        {groups.map((group) => (
          <Fragment key={group.key}>
            {group.label && (
              <li className="sticky top-0 z-[5] -mx-1 bg-card/95 px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground backdrop-blur">
                {localized(language, group.label.en, group.label.fil)}
              </li>
            )}
            {group.items.map((conversation) => {
          const active = conversation.id === activeId;
          const open = () => {
            setMenuId(null);
            onOpen?.(conversation.id);
          };

          return (
            <li
              key={conversation.id}
              ref={(node) => {
                if (node) rowRefs.current.set(conversation.id, node);
                else rowRefs.current.delete(conversation.id);
              }}
              className="flex items-center gap-1"
            >
              {hrefFor && !selectMode ? (
                <Link
                  href={hrefFor(conversation.id)}
                  aria-current={active ? "page" : undefined}
                  title={conversation.title}
                  className={rowClass(active)}
                >
                  {rowBody(conversation)}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (selectMode) {
                      toggleSelected(conversation.id);
                      return;
                    }
                    open();
                  }}
                  disabled={disabled}
                  aria-current={active ? "true" : undefined}
                  aria-pressed={selectMode ? selected.includes(conversation.id) : undefined}
                  title={conversation.title}
                  className={rowClass(active)}
                >
                  {rowBody(conversation)}
                </button>
              )}

              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    setMenuId((current) => (current === conversation.id ? null : conversation.id));
                  }}
                  disabled={disabled}
                  aria-label={localized(language, "Chat options", "Mga opsyon sa usapan")}
                  aria-haspopup="menu"
                  aria-expanded={menuId === conversation.id}
                  className="grid h-11 w-11 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <MoreVertical className="h-4 w-4" aria-hidden="true" />
                </button>

                {menuId === conversation.id && (
                  <>
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-hidden="true"
                      className="fixed inset-0 z-10 cursor-default"
                      onClick={() => setMenuId(null)}
                    />
                    <div
                      role="menu"
                      aria-label={localized(language, "Chat options", "Mga opsyon sa usapan")}
                      className="absolute right-0 top-full z-20 mt-1 w-44 overflow-hidden rounded-xl border border-border bg-card py-1 shadow-xl"
                    >
                      {onTogglePin && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuId(null);
                            void onTogglePin(conversation.id, !conversation.pinned);
                          }}
                          className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-muted"
                        >
                          {conversation.pinned ? (
                            <PinOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Pin className="h-4 w-4" aria-hidden="true" />
                          )}
                          {conversation.pinned
                            ? localized(language, "Unpin", "Alisin sa pin")
                            : localized(language, "Pin to top", "I-pin sa taas")}
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuId(null);
                          renameDone.current = null;
                          setRenamingId(conversation.id);
                          setRenameValue(conversation.title);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-muted"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                        {localized(language, "Rename", "Palitan ang pamagat")}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuId(null);
                          void onDelete(conversation.id, conversation.title);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        {localized(language, "Delete", "Burahin")}
                      </button>
                      {menuExtras}
                    </div>
                  </>
                )}
              </div>
            </li>
          );
            })}
          </Fragment>
        ))}
      </ul>

      {selectMode && (
        <div className="mt-1 flex shrink-0 items-center gap-2 rounded-lg border border-border bg-card px-2 py-1.5">
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
            {localized(
              language,
              `${selected.length} selected`,
              `${selected.length} ang napili`,
            )}
          </span>
          <button
            type="button"
            disabled={selected.length === 0}
            onClick={() => {
              const ids = [...selected];
              setSelected([]);
              setSelectMode(false);
              void onBulkDelete?.(ids);
            }}
            className="rounded-lg px-2 py-1 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
          >
            {localized(language, "Delete", "Burahin")}
          </button>
          <button
            type="button"
            onClick={() => {
              setSelected([]);
              setSelectMode(false);
            }}
            className="rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted"
          >
            {localized(language, "Cancel", "Kanselahin")}
          </button>
        </div>
      )}
    </div>
  );
}
