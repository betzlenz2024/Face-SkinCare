"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, Share } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/components/language-provider";
import { detectWalletDappBrowser, useIsWalletDappBrowser } from "@/lib/use-wallet-dapp-browser";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

const standaloneQuery = "(display-mode: standalone)";
const serverSnapshot = () => false;
const subscribeToNothing = () => () => {};

function subscribeToInstallState(onChange: () => void) {
  const mediaQuery = window.matchMedia(standaloneQuery);
  mediaQuery.addEventListener("change", onChange);
  window.addEventListener("appinstalled", onChange);
  return () => {
    mediaQuery.removeEventListener("change", onChange);
    window.removeEventListener("appinstalled", onChange);
  };
}

function getInstallState() {
  return (
    window.matchMedia(standaloneQuery).matches ||
    ("standalone" in window.navigator &&
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone))
  );
}

function getIOSState() {
  const { userAgent, platform, maxTouchPoints } = window.navigator;
  return (
    /iPad|iPhone|iPod/.test(userAgent) ||
    (platform === "MacIntel" && maxTouchPoints > 1)
  );
}

export function PwaBootstrap() {
  const { language } = useLanguage();
  const isEnglish = language === "en";
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [showIOSHelp, setShowIOSHelp] = useState(false);
  const isWalletDappBrowser = useIsWalletDappBrowser();
  const isIOS = useSyncExternalStore(subscribeToNothing, getIOSState, serverSnapshot);
  const isInstalled = useSyncExternalStore(
    subscribeToInstallState,
    getInstallState,
    serverSnapshot,
  );

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch((error: unknown) => {
          console.error("Hindi nairehistro ang service worker:", error);
        });
    }

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      if (detectWalletDappBrowser()) {
        setInstallPrompt(null);
        return;
      }
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setShowIOSHelp(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function installApp() {
    if (!installPrompt) {
      setShowIOSHelp((visible) => !visible);
      return;
    }

    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } catch (error) {
      console.error("Hindi naumpisahan ang pag-install ng app:", error);
    } finally {
      setInstallPrompt(null);
    }
  }

  if (isWalletDappBrowser || isInstalled || (!installPrompt && !isIOS)) return null;

  return (
    <aside className="fixed bottom-4 right-4 z-50 flex max-w-[min(22rem,calc(100vw-2rem))] flex-col items-end gap-2">
      {isIOS && showIOSHelp && (
        <div className="rounded-2xl border border-border bg-card p-4 text-sm text-foreground shadow-lg">
            <p className="font-semibold">{isEnglish ? "Add to Home Screen" : "Idagdag sa Home Screen"}</p>
          <p className="mt-1 text-muted-foreground">
            {isEnglish ? (
              <>Tap <Share className="inline h-4 w-4 align-text-bottom" aria-label="Share" /> at the bottom of Safari, then choose “Add to Home Screen.”</>
            ) : (
              <>Pindutin ang <Share className="inline h-4 w-4 align-text-bottom" aria-label="Ibahagi" /> sa ibaba ng Safari, pagkatapos ay piliin ang “Idagdag sa Home Screen.”</>
            )}
          </p>
        </div>
      )}
      <Button
        type="button"
        size="sm"
        onClick={installApp}
        aria-expanded={isIOS ? showIOSHelp : undefined}
      >
        <Download className="h-4 w-4" />
        {isIOS
          ? isEnglish ? "Add to Home Screen" : "Idagdag sa Home Screen"
          : isEnglish ? "Install SkinSight AI by Bebet" : "I-install ang SkinSight AI by Bebet"}
      </Button>
    </aside>
  );
}
