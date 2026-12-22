"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Coins } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { planLabel } from "@/lib/credits";
import { creditsLevel } from "@/lib/assistant-ui";

type Quota = { available: number; planCode: string | null; isTrial: boolean };

/** Ang natitirang credits, nasa menu — hindi sa ibabaw ng chat. */
export function CreditsBadge() {
  const { language } = useLanguage();
  const [quota, setQuota] = useState<Quota | null>(null);

  useEffect(() => {
    let alive = true;

    const load = async () => {
      try {
        const res = await fetch("/api/chat/quota", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as {
          credits?: { available?: number; plan_code?: string | null; is_trial?: boolean } | null;
        };
        if (!alive) return;
        setQuota({
          available: json.credits?.available ?? 0,
          planCode: json.credits?.plan_code ?? null,
          isTrial: json.credits?.is_trial === true,
        });
      } catch {
        // Badge lang ito; hindi dapat humarang sa pag-chat.
      }
    };

    void load();
    // Ang chat hook ang nagpapadala nito pagkatapos ng bawat sagot.
    const onChange = () => void load();
    window.addEventListener("credits:changed", onChange);
    return () => {
      alive = false;
      window.removeEventListener("credits:changed", onChange);
    };
  }, []);

  if (!quota) return null;

  const level = creditsLevel(quota.available, null);

  return (
    <Link
      href="/buy"
      className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm transition-colors hover:bg-muted"
    >
      <Coins
        className={`h-4 w-4 shrink-0 ${level === "ok" ? "text-primary" : "text-destructive"}`}
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1">
        <span
          className={`block font-medium ${level === "ok" ? "" : "text-destructive"}`}
        >
          {localized(
            language,
            `${quota.available} credits left`,
            `${quota.available} credits ang natitira`,
          )}
        </span>
        <span className="block text-xs text-muted-foreground">
          {quota.isTrial
            ? localized(language, "Free trial", "Free trial")
            : quota.planCode
              ? planLabel(quota.planCode)
              : localized(language, "No plan", "Walang plan")}
        </span>
      </span>
    </Link>
  );
}
