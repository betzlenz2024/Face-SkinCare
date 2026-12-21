"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";

/**
 * Pansamantalang naka-disable. Ang dating flow ay umaasa sa wallet signature
 * at sa isang shared receiver address — hindi sapat para malaman kung kanino
 * ang isang transfer. Mananatili itong notice hanggang may natatanging
 * deposit address kada order.
 */
export function GoodDollarCheckout() {
  const { language } = useLanguage();

  return (
    <div className="flex items-start gap-2 rounded-xl border border-border bg-card p-4 text-sm">
      <AlertTriangle className="mt-0.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
      <div className="space-y-1">
        <p className="font-medium">
          {localized(language, "GoodDollar is temporarily unavailable", "Pansamantalang hindi available ang GoodDollar")}
        </p>
        <p className="text-muted-foreground">
          {localized(
            language,
            "We are not accepting GoodDollar payments yet. Please pay with GCash — your plan is activated after we verify the receipt.",
            "Hindi pa kami tumatanggap ng bayad sa GoodDollar. Mag-GCash na lang — maa-activate ang plan mo pagkatapos ma-verify ang resibo.",
          )}
        </p>
        <Link href="/buy" className="inline-block font-medium underline underline-offset-2">
          {localized(language, "Pay with GCash", "Magbayad gamit ang GCash")}
        </Link>
      </div>
    </div>
  );
}
