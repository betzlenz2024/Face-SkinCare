"use client";

import { usePathname } from "next/navigation";

/**
 * Ang chat ay may sariling hamburger (isang drawer para sa usapan, credits at
 * menu). Kapag dalawa ang hamburger sa isang screen, hindi malinaw kung alin
 * ang bubuksan — kaya wala nang app header doon.
 */
export function MobileHeader({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/assistant") return null;

  return (
    <header className="sticky top-0 z-10 border-b border-border bg-background/90 px-4 py-3 backdrop-blur lg:hidden">
      <div className="flex items-center justify-between gap-3">{children}</div>
    </header>
  );
}
