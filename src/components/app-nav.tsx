"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  LineChart,
  MessageCircle,
  ScanFace,
  Settings,
  Sparkles,
  Sun,
  User,
} from "lucide-react";
import { cn } from "@/lib/utils";

const items = [
  { href: "/dashboard", label: "Pangunahing Pahina", icon: LayoutDashboard },
  { href: "/scan", label: "Kunan ng Larawan ang Mukha", icon: ScanFace },
  { href: "/analysis", label: "Pagsusuri sa Balat", icon: Sparkles },
  { href: "/routine", label: "Rutin sa Pangangalaga ng Balat", icon: Sun },
  { href: "/assistant", label: "Katulong na AI", icon: MessageCircle },
  { href: "/progress", label: "Pagbabago ng Balat", icon: LineChart },
  { href: "/profile", label: "Aking Impormasyon", icon: User },
  { href: "/settings", label: "Mga Setting", icon: Settings },
];

export function AppNav({ variant = "sidebar" }: { variant?: "sidebar" | "bar" }) {
  const pathname = usePathname();

  return (
    <nav
      className={cn(
        variant === "sidebar"
          ? "mt-6 flex flex-col gap-1"
          : "flex gap-1 overflow-x-auto pb-1",
      )}
    >
      {items.map((item) => {
        const active =
          pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
              variant === "bar" && "whitespace-nowrap",
              active
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <item.icon className="h-4 w-4 shrink-0" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
