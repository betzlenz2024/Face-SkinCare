"use client";

import { useState } from "react";
import { Check, Loader2, Ticket, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";

type Result = { ok: boolean; reason?: string; credits?: number; balance?: number };

export default function RedeemPage() {
  const supabase = createClient();
  const { language } = useLanguage();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  async function redeem() {
    setBusy(true);
    setResult(null);
    const { data, error } = await supabase.rpc("redeem_voucher", { p_code: code });
    setBusy(false);
    if (error) {
      setResult({ ok: false, reason: "error" });
      return;
    }
    setResult(data as Result);
    if ((data as Result)?.ok) setCode("");
  }

  const messages: Record<string, [string, string]> = {
    invalid: ["That code was not found. Check the spelling and try again.", "Hindi mahanap ang code na iyon. Tiyakin ang baybay at subukan muli."],
    already_used: ["That code has already been used.", "Gamit na ang code na iyon."],
    unauthenticated: ["Please sign in first.", "Mag-login muna."],
    error: ["The code could not be checked. Please try again.", "Hindi masuri ang code. Pakisubukan muli."],
  };

  return (
    <div className="mx-auto max-w-md space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold">{localized(language, "Redeem a code", "I-redeem ang code")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {localized(language, "Enter the code you received after paying.", "Ilagay ang code na natanggap mo pagkatapos magbayad.")}
        </p>
      </div>

      <Card className="space-y-4">
        <div>
          <Label htmlFor="code">{localized(language, "Code", "Code")}</Label>
          <Input
            id="code"
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            placeholder="SKIN-7K2M-9QX4"
            className="mt-1 font-mono tracking-wider"
            autoComplete="off"
            spellCheck={false}
          />
        </div>

        {result && (
          <div
            className={`rounded-lg px-3 py-2 text-sm ${
              result.ok ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"
            }`}
          >
            {result.ok ? (
              <span className="flex items-center gap-2 font-medium">
                <Check className="size-4" aria-hidden="true" />
                {localized(
                  language,
                  `Added ${result.credits} scans. You now have ${result.balance}.`,
                  `Naidagdag ang ${result.credits} scan. May ${result.balance} ka na.`,
                )}
              </span>
            ) : (
              <span className="flex items-center gap-2">
                <X className="size-4 shrink-0" aria-hidden="true" />
                {localized(
                  language,
                  messages[result.reason ?? "error"]?.[0] ?? messages.error[0],
                  messages[result.reason ?? "error"]?.[1] ?? messages.error[1],
                )}
              </span>
            )}
          </div>
        )}

        <Button onClick={redeem} loading={busy} disabled={code.trim().length < 4} className="w-full">
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Ticket className="size-4" aria-hidden="true" />}
          {localized(language, "Redeem", "I-redeem")}
        </Button>
      </Card>
    </div>
  );
}
