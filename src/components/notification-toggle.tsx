"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/components/language-provider";
import { localized, type Language } from "@/lib/language";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

type Status = "loading" | "unsupported" | "denied" | "off" | "on" | "saving";

function urlBase64ToUint8Array(base64String: string) {
  const padded = base64String.padEnd(base64String.length + ((4 - (base64String.length % 4)) % 4), "=");
  const base64 = padded.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

async function saveSubscriptionRow(
  client: ReturnType<typeof createClient>,
  subscription: PushSubscription,
  language: Language,
) {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new Error("no session");

  const json = subscription.toJSON();
  const { error } = await client.from("push_subscriptions").upsert(
    {
      user_id: user.id,
      endpoint: json.endpoint,
      p256dh: json.keys?.p256dh,
      auth: json.keys?.auth,
      language,
    },
    { onConflict: "endpoint" },
  );
  if (error) throw error;
}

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
          setError(localized(language, "Your browser did not allow notifications. Allow them for this site to get reminders.", "Hindi pinayagan ng browser ang notification. Payagan ito para sa site na ito para makatanggap ng paalala."));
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
      setError(localized(language, "Could not turn on reminders. Please try again.", "Hindi na-on ang mga paalala. Subukan muli."));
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
      setError(localized(language, "Could not turn off reminders. Please try again.", "Hindi na-off ang mga paalala. Subukan muli."));
    }
  }

  if (status === "loading") {
    return <p className="text-sm text-muted-foreground">{localized(language, "Checking reminder settings…", "Sinusuri ang mga paalala…")}</p>;
  }

  if (status === "unsupported") {
    return (
      <p className="text-sm text-muted-foreground">
        {localized(language, "Reminders are not available in this browser. Install the app first for the best experience.", "Walang paalala sa browser na ito. I-install muna ang app para sa pinakamagandang karanasan.")}
      </p>
    );
  }

  if (status === "denied") {
    return (
      <p className="text-sm text-muted-foreground">
        {localized(language, "Notifications are blocked for this site. Allow them in your browser settings to get reminders.", "Naka-block ang mga notification sa site na ito. Payagan sa settings ng browser para makatanggap ng paalala.")}
      </p>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant={status === "on" ? "secondary" : "primary"} onClick={status === "on" ? disable : enable} disabled={status === "saving"}>
          {status === "saving" ? <Loader2 className="h-4 w-4 animate-spin" /> : status === "on" ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
          {status === "on"
            ? localized(language, "Turn off reminders", "I-off ang mga paalala")
            : localized(language, "Turn on reminders", "I-on ang mga paalala")}
        </Button>
        <span className="text-sm text-muted-foreground">
          {status === "on"
            ? localized(language, "On — around 7:00 AM and 7:00 PM", "Naka-on — mga 7:00 AM at 7:00 PM")
            : localized(language, "Off", "Naka-off")}
        </span>
      </div>
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
    </div>
  );
}
