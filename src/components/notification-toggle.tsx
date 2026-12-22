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

export function NotificationToggle() {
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

      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (cancelled) return;

      if (Notification.permission === "denied") {
        setStatus("denied");
        return;
      }

      if (!subscription) {
        setStatus("off");
        return;
      }

      // May subscription ang browser pero baka nabigo ang dating save —
      // i-save muli para tugma ang server sa aktwal na estado.
      try {
        await saveSubscriptionRow(createClient(), subscription, language);
        if (!cancelled) setStatus("on");
      } catch {
        if (!cancelled) setStatus("off");
      }
    })().catch(() => {
      if (!cancelled) setStatus("unsupported");
    });

    return () => {
      cancelled = true;
    };
    // `language` sa deps: kapag nagpalit ng wika, ma-update din ang row para
    // sa tamang wika ang susunod na paalala.
  }, [language]);

  async function enable() {
    if (!VAPID_PUBLIC_KEY) return;
    setError(null);
    setStatus("saving");

    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "off");
        if (permission === "default") {
          setError(localized(language, "Your browser did not allow notifications. Allow them for this site to get notifications.", "Hindi pinayagan ng browser ang notification. Payagan ito sa site na ito para makatanggap ng notification."));
        }
        return;
      }

      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) throw new Error("no service worker");

      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });

      await saveSubscriptionRow(createClient(), subscription, language);
      setStatus("on");
    } catch {
      setStatus("off");
      setError(localized(language, "Could not turn on notifications. Please try again.", "Hindi na-on ang notifications. Subukan ulit."));
    }
  }

  async function disable() {
    setError(null);
    setStatus("saving");

    try {
      const client = createClient();
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();

      if (subscription) {
        await client.from("push_subscriptions").delete().eq("endpoint", subscription.endpoint);
        await subscription.unsubscribe();
      }

      setStatus("off");
    } catch {
      setStatus("on");
      setError(localized(language, "Could not turn off notifications. Please try again.", "Hindi na-off ang notifications. Subukan ulit."));
    }
  }

  if (status === "loading") {
    return <p className="text-sm text-muted-foreground">{localized(language, "Checking notification settings…", "Sinusuri ang notifications…")}</p>;
  }

  if (status === "unsupported") {
    return (
      <p className="text-sm text-muted-foreground">
        {localized(language, "Notifications are not available in this browser. Install the app first for the best experience.", "Walang notification support ang browser na ito. I-install muna ang app para sa best experience.")}
      </p>
    );
  }

  if (status === "denied") {
    return (
      <p className="text-sm text-muted-foreground">
        {localized(language, "Notifications are blocked for this site. Allow them in your browser settings to get notifications.", "Naka-block ang notifications sa site na ito. Payagan sa browser settings para makatanggap ng notification.")}
      </p>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant={status === "on" ? "secondary" : "primary"} onClick={status === "on" ? disable : enable} disabled={status === "saving"}>
          {status === "saving" ? <Loader2 className="h-4 w-4 animate-spin" /> : status === "on" ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
          {status === "on"
            ? localized(language, "Turn off notifications", "I-off ang notifications")
            : localized(language, "Turn on notifications", "I-on ang notifications")}
        </Button>
        <span className="text-sm text-muted-foreground">
          {status === "on"
            ? localized(language, "On", "Naka-on")
            : localized(language, "Off", "Naka-off")}
        </span>
      </div>
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
    </div>
  );
}
