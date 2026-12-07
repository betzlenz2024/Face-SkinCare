"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { ArrowLeft, AtSign, Mail, Wallet, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { WalletConnectCeloSignIn } from "@/components/walletconnect-celo-sign-in";
import { LoginForm } from "@/app/(auth)/login/page";
import { SignupForm } from "@/app/(auth)/signup/page";

type AuthMethod = "email" | "wallet" | null;
type EmailMode = "login" | "signup";

export function AuthMethodPicker() {
  const { language } = useLanguage();
  const t = (english: string, filipino: string) => localized(language, english, filipino);
  const [selectedMethod, setSelectedMethod] = useState<AuthMethod>(null);
  const [emailMode, setEmailMode] = useState<EmailMode>("login");

  function openEmail() {
    setEmailMode("login");
    setSelectedMethod("email");
  }

  return (
    <>
      <section className="card-surface w-full max-w-md p-7 sm:p-9">
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          {t("Back to home", "Bumalik sa home")}
        </Link>

        <div className="mt-7 text-center">
          <h1 className="font-display text-2xl font-semibold">{t("Welcome to SkinSight AI", "Maligayang pagdating sa SkinSight AI")}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{t("Choose how you want to continue.", "Piliin kung paano magpapatuloy.")}</p>
        </div>

        <div className="mt-7 space-y-3">
          <Button type="button" size="lg" className="w-full justify-start gap-3" onClick={openEmail}>
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-primary-foreground/15">
              <AtSign aria-hidden="true" className="h-5 w-5" />
            </span>
            <span className="flex-1 text-left">{t("Use Email", "Gumamit ng Email")}</span>
          </Button>
          <Button type="button" variant="outline" size="lg" className="w-full justify-start gap-3" onClick={() => setSelectedMethod("wallet")}>
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-secondary/40 text-primary">
              <Wallet aria-hidden="true" className="h-5 w-5" />
            </span>
            <span className="flex-1 text-left">WalletConnect</span>
          </Button>
        </div>

        <p className="mt-5 text-center text-xs text-muted-foreground">
          {t("For adults 18+. Wallet login signs a message only; no transaction is sent.", "Para sa mga nasa hustong gulang (18+). Login message lang ang pipirmahan; walang transaksyong ipapadala.")}
        </p>
      </section>

      {selectedMethod && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedMethod(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-method-dialog-title"
            className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl"
          >
            <div className="absolute right-3 top-3 z-10">
              <Button type="button" variant="ghost" size="sm" className="h-9 w-9 px-0" aria-label={t("Close", "Isara")} onClick={() => setSelectedMethod(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <h2 id="auth-method-dialog-title" className="sr-only">
              {selectedMethod === "email" ? t("Continue with email", "Magpatuloy gamit ang email") : t("Connect with WalletConnect", "Kumonekta gamit ang WalletConnect")}
            </h2>

            {selectedMethod === "email" ? (
              <div className="space-y-3">
                <div className="flex justify-center gap-2 px-12 pt-3">
                  <Button type="button" size="sm" variant={emailMode === "login" ? "primary" : "outline"} onClick={() => setEmailMode("login")}>
                    <AtSign aria-hidden="true" className="h-4 w-4" />
                    {t("Log in", "Mag-log in")}
                  </Button>
                  <Button type="button" size="sm" variant={emailMode === "signup" ? "primary" : "outline"} onClick={() => setEmailMode("signup")}>
                    <Mail aria-hidden="true" className="h-4 w-4" />
                    {t("Create account", "Gumawa ng account")}
                  </Button>
                </div>
                {emailMode === "login" ? (
                  <Suspense fallback={<div className="card-surface w-full p-8 text-center text-sm text-muted-foreground">{t("Loading…", "Naglo-load…")}</div>}>
                    <LoginForm onSwitchToSignup={() => setEmailMode("signup")} />
                  </Suspense>
                ) : (
                  <SignupForm onSwitchToLogin={() => setEmailMode("login")} />
                )}
              </div>
            ) : (
              <div className="card-surface w-full p-6 pt-12 sm:p-8 sm:pt-12">
                <div className="mb-5 text-center">
                  <h3 className="font-display text-xl font-semibold">{t("Connect your Celo wallet", "Ikonekta ang Celo wallet mo")}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{t("Celo Mainnet · Chain ID 42220", "Celo Mainnet · Chain ID 42220")}</p>
                </div>
                <WalletConnectCeloSignIn />
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}
