"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { isReviewable, orderStatusLabel, reviewErrorMessage } from "@/lib/order-review";

export type ReviewRow = {
  id: string;
  username: string;
  planCode: string;
  credits: number;
  amountCentavos: number;
  status: string;
  reference: string | null;
  createdAt: string;
};

export function GcashReview({ rows }: { rows: ReviewRow[] }) {
  const router = useRouter();
  const { language } = useLanguage();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [declining, setDeclining] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  const pesos = (centavos: number) => `₱${(centavos / 100).toLocaleString("en-PH")}`;

  async function openReceipt(id: string) {
    setError(null);
    const res = await fetch(`/api/admin/proof?id=${id}`);
    const json = await res.json();
    if (!res.ok || !json?.url) {
      setError(json?.error ?? "no receipt");
      return;
    }
    window.open(json.url, "_blank", "noopener,noreferrer");
  }

  async function review(id: string, decision: "approve" | "decline") {
    setBusy(id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/orders/${id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, reason: decision === "decline" ? reason : undefined }),
      });
      const json = await res.json();
      if (!res.ok || json?.ok === false) {
        throw new Error(reviewErrorMessage(json?.reason ?? json?.error, json?.status, language));
      }
      setDeclining(null);
      setReason("");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  if (rows.length === 0) {
    return (
      <Card>
        <p className="text-sm text-muted-foreground">
          {localized(language, "No payments waiting for review.", "Walang bayad na naghihintay ng review.")}
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {error && <p className="text-sm text-destructive">{error}</p>}

      {rows.map((row) => (
        <Card key={row.id} className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-medium">
                @{row.username} · <span className="capitalize">{row.planCode}</span> ·{" "}
                {row.credits} credits
              </p>
              <p className="text-sm text-muted-foreground">
                {pesos(row.amountCentavos)} · ref{" "}
                <span className="font-mono">{row.reference ?? "—"}</span> ·{" "}
                {new Date(row.createdAt).toLocaleString(language === "en" ? "en-US" : "fil-PH")}
              </p>
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                {orderStatusLabel(row.status, language)}
              </p>
            </div>
            {isReviewable(row.status) && (
              <Button variant="outline" size="sm" onClick={() => openReceipt(row.id)}>
                {localized(language, "View receipt", "Tingnan ang resibo")}
              </Button>
            )}
          </div>

          {!isReviewable(row.status) ? (
            <p className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">
              {localized(
                language,
                "Waiting for the student to submit proof. Approve opens once the receipt is in.",
                "Naghihintay pa ng proof mula sa estudyante. Mabubuksan ang Approve kapag may resibo na.",
              )}
            </p>
          ) : declining === row.id ? (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={localized(language, "Reason for declining", "Dahilan ng pagtanggi")}
                className="max-w-sm"
              />
              <Button
                variant="danger"
                size="sm"
                disabled={busy === row.id}
                onClick={() => review(row.id, "decline")}
              >
                {busy === row.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                {localized(language, "Confirm decline", "Kumpirmahin ang tanggi")}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setDeclining(null)}>
                {localized(language, "Cancel", "Kanselahin")}
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy === row.id} onClick={() => review(row.id, "approve")}>
                {busy === row.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {localized(language, "Approve and add credits", "I-approve at idagdag ang credits")}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setDeclining(row.id)}>
                <X className="h-4 w-4" /> {localized(language, "Decline", "Tanggihan")}
              </Button>
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}
