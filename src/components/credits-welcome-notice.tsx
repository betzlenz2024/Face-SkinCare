"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Gift, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type ClaimResult = {
  ok: boolean;
  reason?: string;
  credits?: number;
  balance?: number;
};

type Props = { canClaim: boolean };

export function CreditsWelcomeNotice({ canClaim }: Props) {
  const router = useRouter();
  const { language } = useLanguage();
  const supabase = createClient();
  const [claiming, setClaiming] = useState(false);
  const [claimed, setClaimed] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [balance, setBalance] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function claimCredits() {
    setClaiming(true);
    setError(null);
    try {
      const { data, error: claimError } = await supabase.rpc("claim_welcome_credits");
      if (claimError) throw claimError;
      const result = data as ClaimResult;
      if (!result.ok) {
        if (result.reason === "already_claimed") {
          router.refresh();
          return;
        }
        throw new Error(result.reason || "claim_failed");
      }

      setBalance(typeof result.balance === "number" ? result.balance : null);
      setClaimed(true);
      router.refresh();
    } catch (cause) {
      console.error("Could not claim welcome credits", cause);
      setError(localized(
        language,
        "We couldn't add the credits right now. Please try again.",
        "Hindi maidagdag ang credits ngayon. Subukan ulit.",
      ));
    } finally {
      setClaiming(false);
    }
  }

  if (dismissed || (!canClaim && !claimed)) return null;

  return (
    <Card
      role="status"
      aria-live="polite"
      className="border-primary/30 bg-primary/10 shadow-sm"
    >
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/15 text-primary">
          {claimed ? <Check className="h-5 w-5" aria-hidden="true" /> : <Gift className="h-5 w-5" aria-hidden="true" />}
        </span>
        <div className="flex-1">
          {claimed ? (
            <>
              <p className="font-display text-lg font-semibold text-foreground">
                {localized(language, "You claimed 2 free credits", "Na-claim mo na ang 2 libreng credit")}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {balance === null
                  ? localized(language, "They've been added to your balance. You can use them for a face scan.", "Naidagdag na ang mga ito sa balance mo at magagamit sa face scan.")
                  : localized(language, `Your balance is now ${balance} credits.`, `Ang balance mo ngayon ay ${balance} credits.`)}
              </p>
              <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => {
                setDismissed(true);
                router.refresh();
              }}>
                {localized(language, "Done", "Tapos na")}
              </Button>
            </>
          ) : (
            <>
              <p className="font-display text-lg font-semibold text-foreground">
                {localized(language, "Your 2 free welcome credits are ready", "Nakahanda na ang 2 libreng welcome credit mo")}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {localized(
                  language,
                  "Claim them to add them to your balance. Each credit can be used for a face scan.",
                  "I-claim ang mga ito para maidagdag sa balance mo. Magagamit ang bawat credit para sa face scan.",
                )}
              </p>
              {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
              <Button type="button" className="mt-3" disabled={claiming} onClick={claimCredits}>
                {claiming ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Gift className="size-4" aria-hidden="true" />}
                {claiming
                  ? localized(language, "Adding credits…", "Idinadagdag ang credits…")
                  : localized(language, "Claim 2 free credits", "I-claim ang 2 libreng credit")}
              </Button>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}
