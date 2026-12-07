"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { Download, Share, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";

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
  return /iPad|iPhone|iPod/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);
}

function getAndroidState() {
  return /Android/i.test(window.navigator.userAgent);
}

export function HomeInstallGate({ children }: { children: React.ReactNode }) {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [showInstructions, setShowInstructions] = useState(false);
  const [message, setMessage] = useState("");
  const isIOS = useSyncExternalStore(subscribeToNothing, getIOSState, serverSnapshot);
  const isAndroid = useSyncExternalStore(subscribeToNothing, getAndroidState, serverSnapshot);
  const isInstalled = useSyncExternalStore(
    subscribeToInstallState,
    getInstallState,
    serverSnapshot,
  );

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setMessage("");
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
      setShowInstructions(true);
      return;
    }

    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "dismissed") {
        setMessage("Hindi natuloy ang pag-install. Sundin ang gabay sa ibaba para subukan muli.");
        setShowInstructions(true);
      }
    } catch (error) {
      console.error("Hindi naumpisahan ang pag-install ng app:", error);
      setMessage("Hindi naumpisahan ang pag-install. Maaari mong gamitin ang gabay sa ibaba.");
      setShowInstructions(true);
    } finally {
      setInstallPrompt(null);
    }
  }

  if (isInstalled) return <>{children}</>;

  return (
    <section
      aria-label="Pag-install ng SkinSight AI by Bebet"
      aria-modal="true"
      className="fixed inset-0 z-[100] flex min-h-[100dvh] items-center justify-center overflow-y-auto bg-[#faf8f2] px-4 py-8 text-[#263a33]"
      role="dialog"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-[#a8bfae]/40 blur-3xl" />
        <div className="absolute -bottom-28 -right-20 h-80 w-80 rounded-full bg-[#e8c9c2]/45 blur-3xl" />
      </div>

      <div className="relative w-full max-w-xl rounded-[2rem] border border-[#e4e0d3] bg-white/95 p-6 shadow-2xl shadow-[#17483d]/10 sm:p-10">
        <div className="flex flex-col items-center text-center">
          <div className="mb-5 grid h-20 w-20 place-items-center overflow-hidden rounded-3xl bg-[#17483d]/10 ring-1 ring-[#17483d]/10">
            <Image
              src="/icons/doctor-avatar-192.png"
              alt=""
              width={80}
              height={80}
              priority
              className="h-20 w-20 object-contain"
            />
          </div>
          <p className="text-sm font-semibold tracking-wide text-[#17483d]">SkinSight AI by Bebet</p>
          <h1 className="mt-3 font-display text-3xl font-semibold leading-tight sm:text-4xl">
            I-install ang app para magpatuloy
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-[#5c6b62] sm:text-base">
            Para makita ang homepage, idagdag muna ang SkinSight AI by Bebet sa iyong device. Kapag
            nabuksan mo na ang naka-install na app, awtomatikong lalabas ang homepage.
          </p>

          <Button
            type="button"
            size="lg"
            className="mt-7 min-h-12 w-full max-w-sm"
            onClick={installApp}
          >
            <Download className="h-5 w-5" />
            {installPrompt ? "I-install ang app" : "Tingnan ang gabay sa pag-install"}
          </Button>

          {message && (
            <p role="status" className="mt-4 max-w-sm text-sm text-[#5c6b62]">
              {message}
            </p>
          )}

          <div className="mt-7 w-full max-w-sm rounded-2xl border border-[#e4e0d3] bg-[#faf8f2] p-4 text-left">
            <div className="flex items-center gap-2 font-semibold text-[#17483d]">
              {isIOS ? <Share className="h-4 w-4" /> : <Smartphone className="h-4 w-4" />}
              <h2 className="text-sm">Paano i-install</h2>
            </div>
            {isIOS ? (
              <p className="mt-2 text-sm leading-relaxed text-[#5c6b62]">
                Sa Safari, pindutin ang <Share className="inline h-4 w-4 align-text-bottom" aria-label="Ibahagi" />
                {" "}Ibahagi, piliin ang “Idagdag sa Home Screen,” at buksan ang bagong icon.
              </p>
            ) : isAndroid ? (
              <p className="mt-2 text-sm leading-relaxed text-[#5c6b62]">
                Sa Chrome, pindutin ang menu na ⋮ at piliin ang “I-install ang app” o “Idagdag sa Home Screen.”
                Pagkatapos, buksan ang bagong icon.
              </p>
            ) : (
              <p className="mt-2 text-sm leading-relaxed text-[#5c6b62]">
                Gamitin ang install icon sa address bar, o buksan ang menu ng browser at piliin ang
                “I-install ang app” o “Idagdag sa Home Screen.” Pagkatapos, buksan ang bagong icon.
              </p>
            )}
            {showInstructions && (
              <p className="mt-3 border-t border-[#e4e0d3] pt-3 text-xs leading-relaxed text-[#5c6b62]">
                Kung hindi lumalabas ang opsiyong pag-install, buksan ang pahinang ito sa Safari o Chrome
                at tiyaking may koneksiyon ka sa internet.
              </p>
            )}
          </div>
          <p className="mt-5 text-xs text-[#5c6b62]">
            Isang beses lang itong kailangan sa bawat device.
          </p>
        </div>
      </div>
    </section>
  );
}
