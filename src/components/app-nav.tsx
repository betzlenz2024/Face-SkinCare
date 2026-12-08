"use client";

import { useEffect, useRef, useState } from "react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import {
  ClipboardList, LayoutDashboard, LineChart, Loader2, Menu, MessageCircle, ScanFace, Settings,
  Sparkles, Sun, Ticket, User, Wallet, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language-provider";
import { LanguageSelector } from "@/components/language-selector";
import { localized } from "@/lib/language";
import { createClient } from "@/lib/supabase/client";

type NavItem = {
  href: string;
  en: string;
  fil: string;
  icon: typeof LayoutDashboard;
  badge?: number;
};

const items: NavItem[] = [
  { href: "/dashboard", en: "Dashboard", fil: "Pangunahing Pahina", icon: LayoutDashboard },
  { href: "/scan", en: "Face scan", fil: "Kunan ng Larawan ang Mukha", icon: ScanFace },
  { href: "/analysis", en: "Skin analysis", fil: "Pagsusuri sa Balat", icon: Sparkles },
  { href: "/routine", en: "Skincare routine", fil: "Rutin sa Pangangalaga ng Balat", icon: Sun },
  { href: "/assistant", en: "AI assistant", fil: "Katulong na AI", icon: MessageCircle },
  { href: "/progress", en: "Skin progress", fil: "Pagbabago ng Balat", icon: LineChart },
  { href: "/buy", en: "Buy credits", fil: "Bumili ng Credits", icon: Wallet },
  { href: "/redeem", en: "Redeem code", fil: "Mag-redeem ng Code", icon: Ticket },
  { href: "/profile", en: "My profile", fil: "Aking Impormasyon", icon: User },
  { href: "/settings", en: "Settings", fil: "Mga Setting", icon: Settings },
];

type AppNavProps = { variant?: "sidebar" | "mobile-menu" };

/**
 * Kailangang nasa loob ng <Link> — doon lang gumagana ang useLinkStatus.
 * Ito ang nagpapakita na may pinindot ang user at may nangyayari.
 */
function NavPending() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />;
}

export function AppNav({ variant = "sidebar" }: AppNavProps) {
  const pathname = usePathname();
  const { language } = useLanguage();
  const [menuOpen, setMenuOpen] = useState(false);
  const [pendingOrders, setPendingOrders] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const isMobileMenu = variant === "mobile-menu";

  useEffect(() => {
    if (!menuOpen || !isMobileMenu) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isMobileMenu, menuOpen]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const { data: profile } = await supabase
        .from("profiles")
        .select("is_admin")
        .eq("id", user.id)
        .maybeSingle();
      if (!profile?.is_admin) return;

      const { count } = await supabase
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending");
      if (!cancelled) setPendingOrders(count ?? 0);
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleItems: NavItem[] =
    pendingOrders === null
      ? items
      : [
          ...items,
          { href: "/admin/orders", en: "Orders", fil: "Mga Order", icon: ClipboardList, badge: pendingOrders },
          { href: "/admin/vouchers", en: "Vouchers", fil: "Mga Voucher", icon: Ticket },
        ];

  const links = visibleItems.map((item) => {
    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        onClick={isMobileMenu ? () => setMenuOpen(false) : undefined}
        className={cn(
          "flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
          active ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="flex-1">{localized(language, item.en, item.fil)}</span>
        {item.badge !== undefined && item.badge > 0 && (
          <span className="rounded-full bg-destructive px-2 py-0.5 text-xs font-semibold text-white">{item.badge}</span>
        )}
        <NavPending />
      </Link>
    );
  });

  if (isMobileMenu) {
    return (
      <div ref={containerRef} className="relative">
        <button
          ref={triggerRef}
          type="button"
          aria-label={menuOpen ? localized(language, "Close page menu", "Isara ang talaan ng mga pahina") : localized(language, "Open page menu", "Buksan ang talaan ng mga pahina")}
          aria-expanded={menuOpen}
          aria-controls="mobile-page-menu"
          onClick={() => setMenuOpen((open) => !open)}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {menuOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Menu className="h-4 w-4" aria-hidden="true" />}
          <span>{localized(language, "Pages", "Mga Pahina")}</span>
        </button>
        {menuOpen && (
          <nav id="mobile-page-menu" aria-label={localized(language, "Pages", "Mga pahina")} className="absolute right-0 top-full z-50 mt-2 max-h-[calc(100dvh-5rem)] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-border bg-card p-2 shadow-xl">
            <div className="flex flex-col gap-1">{links}</div>
            <div className="mt-2 border-t border-border pt-2"><LanguageSelector compact /></div>
          </nav>
        )}
      </div>
    );
  }

  return (
    <>
      <nav className="mt-6 flex flex-col gap-1" aria-label={localized(language, "Main navigation", "Pangunahing nabigasyon")}>{links}</nav>
      <div className="mt-4"><LanguageSelector compact /></div>
    </>
  );
}
