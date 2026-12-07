"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { CheckCircle2, Download, LoaderCircle, Share, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/components/language-provider";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

type InstallStatus =
  | "idle"
  | "waiting"
  | "installing"
  | "installed"
  | "unconfirmed"
  | "dismissed"
  | "error";

// `userChoice` resolves the moment the user taps "Install", but the browser
// then downloads, unpacks and registers the app in the background — and some
// browsers fire `appinstalled` while that is still running. The progress bar
// therefore stays up for this long no matter how early the event arrives, so
// the button never claims "installed" while the device is still working.
const MIN_INSTALL_MS = 20_000;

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
  const { language } = useLanguage();
  const isEnglish = language === "en";
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [showInstructions, setShowInstructions] = useState(false);
  const [installStatus, setInstallStatus] = useState<InstallStatus>("idle");
  const installStartedAt = useRef<number | null>(null);
  const installConfirmed = useRef(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isIOS = useSyncExternalStore(subscribeToNothing, getIOSState, serverSnapshot);
  const isAndroid = useSyncExternalStore(subscribeToNothing, getAndroidState, serverSnapshot);
  const isInstalled = useSyncExternalStore(
    subscribeToInstallState,
    getInstallState,
    serverSnapshot,
  );

  // Dito nagtatapos ang progress: "installed" kung kinumpirma ng browser,
  // "unconfirmed" kung hindi — pero hindi bago matapos ang MIN_INSTALL_MS.
  const settleInstall = useCallback(() => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    const startedAt = installStartedAt.current;
    const elapsed = startedAt === null ? MIN_INSTALL_MS : Date.now() - startedAt;
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      if (installConfirmed.current) {
        setInstallStatus("installed");
      } else {
        setInstallStatus("unconfirmed");
        setShowInstructions(true);
      }
    }, Math.max(0, MIN_INSTALL_MS - elapsed));
  }, []);

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      installConfirmed.current = true;
      setInstallPrompt(null);
      settleInstall();
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      if (settleTimer.current) clearTimeout(settleTimer.current);
    };
  }, [settleInstall]);

  async function installApp() {
    if (!installPrompt) {
      setShowInstructions(true);
      return;
    }

    installStartedAt.current = Date.now();
    installConfirmed.current = false;
    setInstallStatus("waiting");
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome !== "accepted") {
        installStartedAt.current = null;
        setInstallStatus("dismissed");
        setShowInstructions(true);
        return;
      }

      setInstallStatus("installing");
      settleInstall();
    } catch (error) {
      console.error(isEnglish ? "Could not start app installation:" : "Hindi naumpisahan ang pag-install ng app:", error);
      setInstallStatus("error");
      setShowInstructions(true);
    } finally {
      setInstallPrompt(null);
    }
  }

  if (isInstalled) return <>{children}</>;

  return (
    <section
      aria-label={isEnglish ? "Install SkinSight AI by Bebet" : "Pag-install ng SkinSight AI by Bebet"}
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
            {isEnglish ? "Install the app to continue" : "I-install ang app para magpatuloy"}
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-[#5c6b62] sm:text-base">
            {isEnglish
              ? "To view the homepage, first add SkinSight AI by Bebet to your device. Once you open the installed app, the homepage will appear automatically."
              : "Para makita ang homepage, idagdag muna ang SkinSight AI by Bebet sa iyong device. Kapag nabuksan mo na ang naka-install na app, awtomatikong lalabas ang homepage."}
          </p>

          <Button
            type="button"
            size="lg"
            className="mt-7 min-h-12 w-full max-w-sm"
            onClick={installApp}
            disabled={
              installStatus === "waiting" ||
              installStatus === "installing" ||
              installStatus === "installed"
            }
          >
            {installStatus === "waiting" || installStatus === "installing" ? (
              <LoaderCircle className="h-5 w-5 animate-spin" />
            ) : installStatus === "installed" ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : (
              <Download className="h-5 w-5" />
            )}
            {installStatus === "waiting"
              ? isEnglish ? "Waiting for confirmation..." : "Hinihintay ang kumpirmasyon..."
              : installStatus === "installing"
                ? isEnglish ? "Installing..." : "Ini-install..."
                : installStatus === "installed"
                  ? isEnglish ? "App installed" : "Na-install na ang app"
                  : installPrompt
                    ? isEnglish ? "Install app" : "I-install ang app"
                    : isEnglish ? "View installation guide" : "Tingnan ang gabay sa pag-install"}
          </Button>

          {installStatus !== "idle" && (
            <div
              role="status"
              aria-live="polite"
              className="mt-4 max-w-sm rounded-2xl border border-[#e4e0d3] bg-white px-4 py-3 text-sm leading-relaxed text-[#5c6b62]"
            >
              {installStatus === "waiting" &&
                (isEnglish
                  ? "Respond to your browser’s pop-up. After you choose “Install,” confirmation will appear here."
                  : "Tumugon sa pop-up ng browser. Kapag pinili mo ang “I-install,” ipapakita rito ang kumpirmasyon.")}
              {installStatus === "installing" && (
                <>
                  <span>
                    {isEnglish
                      ? "Your device is installing the app in the background. This may take a few seconds—please wait and keep this tab open."
                      : "Ini-install na ng device ang app sa background. Maaaring tumagal ito ng ilang segundo — hintayin lang at huwag isara ang tab."}
                  </span>
                  <span className="mt-3 block h-1.5 w-full overflow-hidden rounded-full bg-[#e4e0d3]">
                    <span className="animate-install-progress block h-full w-full origin-left rounded-full bg-[#17483d]" />
                  </span>
                  <span className="mt-2 block text-xs text-[#5c6b62]">
                    {isEnglish
                      ? "This takes up to 20 seconds. Please don’t close this page."
                      : "Hanggang 20 segundo ito. Huwag isara ang pahinang ito."}
                  </span>
                </>
              )}
              {installStatus === "unconfirmed" &&
                (isEnglish
                  ? "We haven’t received confirmation from your device yet. If a new icon is on your Home Screen, open it. If not, follow the guide below."
                  : "Hindi pa namin natanggap ang kumpirmasyon ng device. Kung may bagong icon na sa Home Screen, buksan iyon. Kung wala, sundin ang gabay sa ibaba.")}
              {installStatus === "installed" &&
                (isEnglish
                  ? "Your browser confirmed the installation. Open the new SkinSight AI by Bebet icon from your Home Screen or device menu."
                  : "Kinumpirma ng browser ang pag-install. Buksan ang bagong icon ng SkinSight AI by Bebet sa Home Screen o sa menu ng iyong device.")}
              {installStatus === "dismissed" &&
                (isEnglish
                  ? "The app hasn’t been installed yet. Choose “Install” in your browser pop-up, or follow the guide below."
                  : "Hindi pa na-install ang app. Piliin ang “I-install” sa pop-up ng browser, o sundin ang gabay sa ibaba.")}
              {installStatus === "error" &&
                (isEnglish
                  ? "Installation couldn’t be started. You can try again using the guide below."
                  : "Hindi naumpisahan ang pag-install. Maaari mong subukan muli gamit ang gabay sa ibaba.")}
            </div>
          )}

          <div className="mt-7 w-full max-w-sm rounded-2xl border border-[#e4e0d3] bg-[#faf8f2] p-4 text-left">
            <div className="flex items-center gap-2 font-semibold text-[#17483d]">
              {isIOS ? <Share className="h-4 w-4" /> : <Smartphone className="h-4 w-4" />}
              <h2 className="text-sm">{isEnglish ? "How to install" : "Paano i-install"}</h2>
            </div>
            {isIOS ? (
              <p className="mt-2 text-sm leading-relaxed text-[#5c6b62]">
                {isEnglish ? "In Safari, tap " : "Sa Safari, pindutin ang "}
                <Share className="inline h-4 w-4 align-text-bottom" aria-label={isEnglish ? "Share" : "Ibahagi"} />
                {isEnglish ? " Share, choose “Add to Home Screen,” then open the new icon." : " Ibahagi, piliin ang “Idagdag sa Home Screen,” at buksan ang bagong icon."}
              </p>
            ) : isAndroid ? (
              <p className="mt-2 text-sm leading-relaxed text-[#5c6b62]">
                {isEnglish
                  ? "In Chrome, tap the ⋮ menu and choose “Install app” or “Add to Home Screen.” Then open the new icon."
                  : "Sa Chrome, pindutin ang menu na ⋮ at piliin ang “I-install ang app” o “Idagdag sa Home Screen.” Pagkatapos, buksan ang bagong icon."}
              </p>
            ) : (
              <p className="mt-2 text-sm leading-relaxed text-[#5c6b62]">
                {isEnglish
                  ? "Use the install icon in the address bar, or open your browser menu and choose “Install app” or “Add to Home Screen.” Then open the new icon."
                  : "Gamitin ang install icon sa address bar, o buksan ang menu ng browser at piliin ang “I-install ang app” o “Idagdag sa Home Screen.” Pagkatapos, buksan ang bagong icon."}
              </p>
            )}
            {showInstructions && (
              <p className="mt-3 border-t border-[#e4e0d3] pt-3 text-xs leading-relaxed text-[#5c6b62]">
                {isEnglish
                  ? "If the install option doesn’t appear, open this page in Safari or Chrome and make sure you’re connected to the internet."
                  : "Kung hindi lumalabas ang opsiyong pag-install, buksan ang pahinang ito sa Safari o Chrome at tiyaking may koneksiyon ka sa internet."}
              </p>
            )}
          </div>
          <p className="mt-5 text-xs text-[#5c6b62]">
            {isEnglish ? "You only need to do this once per device." : "Isang beses lang itong kailangan sa bawat device."}
          </p>
        </div>
      </div>
    </section>
  );
}
