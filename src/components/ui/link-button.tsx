"use client";

import type { ReactNode } from "react";
import Link, { useLinkStatus } from "next/link";
import { Loader2 } from "lucide-react";
import { buttonClasses, type Size, type Variant } from "@/components/ui/button";

function LinkContent({
  pendingLabel,
  children,
}: {
  pendingLabel: ReactNode;
  children: ReactNode;
}) {
  const { pending } = useLinkStatus();
  if (!pending) return <>{children}</>;
  return (
    <>
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      <span>{pendingLabel}</span>
    </>
  );
}

/**
 * Link na mukhang Button. Nagpapakita ng spinner habang tumatagal ang
 * navigation, para may feedback agad sa click kahit mabagal ang page.
 *
 * `<a>` ang ginagamit sa halip na `<button>` sa loob ng `<a>` — bawal ang
 * interactive na elemento sa loob ng isa pang interactive.
 */
export function LinkButton({
  href,
  variant,
  size,
  className,
  pendingLabel,
  children,
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  className?: string;
  pendingLabel: ReactNode;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={buttonClasses({ variant, size, className })}>
      <LinkContent pendingLabel={pendingLabel}>{children}</LinkContent>
    </Link>
  );
}
