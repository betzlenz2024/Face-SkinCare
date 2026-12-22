"use client";

import { usePathname } from "next/navigation";
import { CreditsBadge } from "@/components/credits-badge";

/** Sa chat, nasa hanay ng mga usapan ang credits — hindi dalawang beses. */
export function SidebarCredits() {
  const pathname = usePathname();
  if (pathname === "/assistant") return null;
  return <CreditsBadge />;
}
