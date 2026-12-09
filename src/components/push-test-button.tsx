"use client";

import { useState } from "react";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";

type Result = {
  pushConfigured: boolean;
  serviceRole: boolean;
  webhookSecret: boolean;
  subscriptions?: number;
  orderAlerts?: boolean;
  sent?: number;
  failed?: number;
  removed?: number;
  error?: string;
};

function Chip({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={
        ok
          ? "rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400"
          : "rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive"
      }
    >
      {label}: {ok ? "ok" : "missing"}
    </span>
  );
}

export function PushTestButton() {
  const { language } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setMessage(null);
    setResult(null);

    try {
      const response = await fetch("/api/push/test", { method: "POST" });
      const body = (await response.json()) as Result;
      setResult(body);

      if (!response.ok) {
        setMessage(body.error ?? localized(language, "The test failed.", "Hindi natuloy ang test."));
      } else if (!body.pushConfigured) {
        setMessage(localized(language, "The VAPID keys are missing on the server.", "Kulang ang VAPID keys sa server."));
      } else if (!body.subscriptions) {
        setMessage(localized(language, "No device is saved yet. Turn on routine reminders first.", "Wala pang naka-save na device. I-on muna ang routine reminders."));
      } else if (body.sent) {
        setMessage(
          localized(
            language,
            `Sent to ${body.sent} device(s). Check your notification tray.`,
            `Naipadala sa ${body.sent} device. Tingnan ang notification tray.`,
          ),
        );
      } else {
        setMessage(
          localized(
            language,
            "Nothing was delivered. Turn reminders off and on again, then retry.",
            "Walang naipadala. I-off at i-on ulit ang reminders, tapos subukan ulit.",
          ),
        );
      }
    } catch {
      setMessage(localized(language, "The request failed. Check your connection.", "Hindi natuloy ang request. Tingnan ang connection."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" size="sm" onClick={send} disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
          {localized(language, "Send test notification", "Magpadala ng test notification")}
        </Button>
        <span className="text-xs text-muted-foreground">
          {localized(
            language,
            "Checks the whole push chain on this device.",
            "Sinusuri ang buong push chain sa device na ito.",
          )}
        </span>
      </div>

      {result && (
        <div className="flex flex-wrap gap-1.5">
          <Chip ok={result.pushConfigured} label="VAPID" />
          <Chip ok={result.serviceRole} label="service role" />
          <Chip ok={result.webhookSecret} label="webhook secret" />
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
            devices: {result.subscriptions ?? 0}
          </span>
          {typeof result.sent === "number" && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">sent: {result.sent}</span>
          )}
          {typeof result.failed === "number" && result.failed > 0 && (
            <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
              failed: {result.failed}
            </span>
          )}
        </div>
      )}

      {message && <p className="text-sm text-muted-foreground">{message}</p>}
    </div>
  );
}
