"use client";

import { useState } from "react";
import { Copy, Download, Loader2, Ticket } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";

export default function AdminVouchersPage() {
  const supabase = createClient();
  const { language } = useLanguage();
  const [count, setCount] = useState("10");
  const [credits, setCredits] = useState("10");
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function generate() {
    setBusy(true);
    setError(null);
    setCodes([]);
    const { data, error: rpcError } = await supabase.rpc("create_voucher_batch", {
      p_count: Number(count),
      p_credits: Number(credits),
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    const rows = (data ?? []) as { out_code: string }[];
    setCodes(rows.map((row) => row.out_code));
  }

  function download() {
    const blob = new Blob([codes.join("\n")], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `vouchers-${credits}scan-${Date.now()}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function copy() {
    await navigator.clipboard.writeText(codes.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold">{localized(language, "Voucher codes", "Mga voucher code")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {localized(language, "Generate codes for sales outside the app. Each code can be used once.", "Gumawa ng code para sa benta sa labas ng app. Isang gamit lang ang bawat code.")}
        </p>
      </div>

      <Card className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="count">{localized(language, "How many codes?", "Ilang code?")}</Label>
            <Input id="count" type="number" min={1} max={500} value={count} onChange={(event) => setCount(event.target.value)} className="mt-1" />
          </div>
          <div>
            <Label htmlFor="credits">{localized(language, "Scans per code", "Scan kada code")}</Label>
            <Input id="credits" type="number" min={1} value={credits} onChange={(event) => setCredits(event.target.value)} className="mt-1" />
          </div>
        </div>

        {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

        <Button onClick={generate} disabled={busy} className="w-full">
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Ticket className="size-4" aria-hidden="true" />}
          {localized(language, "Generate", "Gumawa")}
        </Button>
      </Card>

      {codes.length > 0 && (
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium">{codes.length} {localized(language, "codes generated", "code ang nagawa")}</p>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={copy}>
                <Copy className="size-4" aria-hidden="true" />
                {copied ? localized(language, "Copied", "Nakopya") : localized(language, "Copy all", "Kopyahin lahat")}
              </Button>
              <Button size="sm" variant="outline" onClick={download}>
                <Download className="size-4" aria-hidden="true" />
                {localized(language, "Download", "I-download")}
              </Button>
            </div>
          </div>
          <pre className="max-h-80 overflow-auto rounded-lg border border-border bg-muted/60 p-3 font-mono text-xs leading-relaxed">
            {codes.join("\n")}
          </pre>
          <p className="text-xs text-muted-foreground">
            {localized(
              language,
              "Save these now — the list is only shown once. Codes stay valid until redeemed.",
              "I-save mo na ngayon — isang beses lang ipinapakita ang listahan. Balido ang code hangga't hindi na-redeem.",
            )}
          </p>
        </Card>
      )}
    </div>
  );
}
