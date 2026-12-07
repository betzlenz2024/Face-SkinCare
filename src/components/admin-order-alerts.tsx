"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { saveSubscriptionRow, urlBase64ToUint8Array } from "@/lib/push-client";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

type Status = "loading" | "unsupported" | "denied" | "off" | "on" | "saving";

export function AdminOrderAlerts() {
  const { language } = useLanguage();
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!VAPID_PUBLIC_KEY || !("serviceWorker" in navigator) || !("PushManager" in window)) {
        if (!cancelled) setStatus("unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        if (!cancelled) setStatus("denied");
        return;
      }

      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (cancelled) return;
      if (!subscription) {
        setStatus("off");
        return;
      }

      const { data } = await createClient()
        .from("push_subscriptions")
        .select("order_alerts")
        .eq("endpoint", subscription.endpoint)
        .maybeSingle();
      if (!cancelled) setStatus(data?.order_alerts ? "on" : "off");
    })().catch(() => {
      if (!cancelled) setStatus("unsupported");
    });

    return () => {
      cancelled = true;
    };
  }, []);

  async function enable() {
    if (!VAPID_PUBLIC_KEY) return;
    setError(null);
    setStatus("saving");

    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "off");
        return;
      }

      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) throw new Error("no service worker");

      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        }));

      await saveSubscriptionRow(createClient(), subscription, language, { orderAlerts: true });
      setStatus("on");
    } catch {
      setStatus("off");
      setError(localized(language, "Could not turn on order alerts. Please try again.", "Hindi na-on ang mga alerto sa order. Subukan muli."));
    }
  }

  async function disable() {
    setError(null);
    setStatus("saving");

    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (!subscription) {
        setStatus("off");
        return;
      }

      const { error: updateError } = await createClient()
        .from("push_subscriptions")
        .update({ order_alerts: false })
        .eq("endpoint", subscription.endpoint);
      if (updateError) throw updateError;

      setStatus("off");
    } catch {
      setStatus("on");
      setError(localized(language, "Could not turn off order alerts. Please try again.", "Hindi na-off ang mga alerto sa order. Subukan muli."));
    }
  }

  if (status === "loading") {
    return <p className="text-sm text-muted-foreground">{localized(language, "Checking alert settings…", "Sinusuri ang alerto…")}</p>;
  }

  if (status === "unsupported") {
    return (
      <p className="text-sm text-muted-foreground">
        {localized(language, "This browser cannot receive push alerts. Install the app first.", "Hindi makakatanggap ng push alert ang browser na ito. I-install muna ang app.")}
      </p>
    );
  }

  if (status === "denied") {
    return (
      <p className="text-sm text-muted-foreground">
        {localized(language, "Notifications are blocked. Allow them in your browser settings.", "Naka-block ang notification. Payagan sa settings ng browser.")}
      </p>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant={status === "on" ? "secondary" : "primary"}
          size="sm"
          onClick={status === "on" ? disable : enable}
          disabled={status === "saving"}
        >
          {status === "saving" ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : status === "on" ? (
            <BellOff className="size-4" aria-hidden="true" />
          ) : (
            <Bell className="size-4" aria-hidden="true" />
          )}
          {status === "on"
            ? localized(language, "Turn off order alerts", "I-off ang alerto sa order")
            : localized(language, "Notify me of new orders", "Abisuhan ako ng bagong order")}
        </Button>
        <span className="text-sm text-muted-foreground">
          {status === "on" ? localized(language, "On — you get a push for every new order", "Naka-on — may push ka sa bawat bagong order") : localized(language, "Off", "Naka-off")}
        </span>
      </div>
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
    </div>
  );
}
