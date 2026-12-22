"use client";

import { useEffect, useState } from "react";
import { Bell, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { saveSubscriptionRow, urlBase64ToUint8Array } from "@/lib/push-client";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const DISMISS_KEY = "studentai-notification-prompt-dismissed-at";
const ASK_AGAIN_MS = 7 * 24 * 60 * 60 * 1000;

type State = "checking" | "hidden" | "ask" | "saving" | "error";

async function activeRegistration() {
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return existing;
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
  ]);
}

function isIOS() {
  const { userAgent, platform, maxTouchPoints } = window.navigator;
  return /iPad|iPhone|iPod/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);
}

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

export function NotificationPrompt() {
  const { language } = useLanguage();
  const [state, setState] = useState<State>("checking");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (
        !VAPID_PUBLIC_KEY ||
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)
      ) {
        if (!cancelled) setState("hidden");
        return;
      }

      // Sa iPhone, ang web push ay gumagana lang kapag naka-install ang app.
      if (isIOS() && !isStandalone()) {
        if (!cancelled) setState("hidden");
        return;
      }

      if (Notification.permission !== "default") {
        if (!cancelled) setState("hidden");
        return;
      }

      const dismissedAt = Number(window.localStorage.getItem(DISMISS_KEY) ?? 0);
      if (dismissedAt && Date.now() - dismissedAt < ASK_AGAIN_MS) {
        if (!cancelled) setState("hidden");
        return;
      }

      const registration = await activeRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (cancelled) return;
      setState(subscription ? "hidden" : "ask");
    })().catch(() => {
      if (!cancelled) setState("hidden");
    });

    return () => {
      cancelled = true;
    };
  }, []);

  async function enable() {
    if (!VAPID_PUBLIC_KEY) return;
    setError(null);
    setState("saving");

    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        if (permission === "denied") {
          setState("hidden");
          return;
        }
        setState("error");
        setError(
          localized(
            language,
            "Your browser did not allow notifications. Allow them for this site to get notifications.",
            "Hindi pinayagan ng browser ang notification. Payagan ito sa site na ito para makatanggap ng notification.",
          ),
        );
        return;
      }

      const registration = await activeRegistration();
      if (!registration) throw new Error("no service worker");

      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });

      await saveSubscriptionRow(createClient(), subscription, language);
      setState("hidden");
    } catch {
      setState("error");
      setError(
        localized(
          language,
          "Could not turn on notifications. Please try again.",
          "Hindi na-on ang notifications. Subukan ulit.",
        ),
      );
    }
  }

  function dismiss() {
    window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setState("hidden");
  }

  if (state !== "ask" && state !== "saving" && state !== "error") return null;

  return (
    <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-primary/25 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10">
          <Bell className="h-5 w-5 text-primary" aria-hidden="true" />
        </span>
        <div>
          <p className="font-semibold">
            {localized(language, "Turn on notifications", "I-on ang notifications")}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {localized(
              language,
              "Get a notification when your payment is confirmed and your credits are ready.",
              "Makatanggap ng notification kapag na-confirm ang bayad mo at ready na ang credits.",
            )}
          </p>
          {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button onClick={enable} disabled={state === "saving"}>
          {state === "saving" && <Loader2 className="h-4 w-4 animate-spin" />}
          {localized(language, "Turn on", "I-on")}
        </Button>
        <Button variant="ghost" size="sm" onClick={dismiss} aria-label={localized(language, "Not now", "Mamaya na")}>
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
