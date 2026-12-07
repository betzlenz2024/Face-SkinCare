import Link from "next/link";
import { ArrowLeft, ArrowRight, AtSign, Mail, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WalletConnectCeloSignIn } from "@/components/walletconnect-celo-sign-in";
import { getLanguage } from "@/lib/language-server";

export default async function StartPage() {
  const language = await getLanguage();
  const isEnglish = language === "en";

  return (
    <div className="card-surface w-full max-w-xl p-7 sm:p-9">
      <Link href="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {isEnglish ? "Back to home" : "Bumalik sa home"}
      </Link>
      <div className="mt-6 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">
          <Wallet aria-hidden="true" className="h-6 w-6" />
        </span>
        <h1 className="mt-4 font-display text-2xl font-semibold">
          {isEnglish ? "Welcome to SkinSight AI" : "Maligayang pagdating sa SkinSight AI"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {isEnglish ? "Choose how you want to continue. New and returning wallet users use the same sign-in button." : "Piliin kung paano magpapatuloy. Iisa ang wallet sign-in para sa bago at dati nang users."}
        </p>
      </div>

      <section className="mt-7 rounded-2xl border border-border bg-background/70 p-5">
        <div className="mb-4 flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-secondary/40 text-primary">
            <Wallet aria-hidden="true" className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-semibold">{isEnglish ? "Use a wallet" : "Gumamit ng wallet"}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{isEnglish ? "Connect with WalletConnect on Celo Mainnet." : "Kumonekta gamit ang WalletConnect sa Celo Mainnet."}</p>
          </div>
        </div>
        <WalletConnectCeloSignIn />
      </section>

      <section className="mt-4 rounded-2xl border border-border bg-background/70 p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-secondary/40 text-primary">
            <AtSign aria-hidden="true" className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-semibold">{isEnglish ? "Use email" : "Gumamit ng email"}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{isEnglish ? "Choose sign up if you’re new, or log in if you already have an account." : "Pumili ng sign up kung bago ka, o mag-log in kung mayroon ka nang account."}</p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Link href="/signup" className="block">
            <Button variant="outline" className="w-full">
              <Mail aria-hidden="true" className="h-4 w-4" />
              {isEnglish ? "Create account" : "Gumawa ng account"}
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Button>
          </Link>
          <Link href="/login" className="block">
            <Button variant="outline" className="w-full">
              <AtSign aria-hidden="true" className="h-4 w-4" />
              {isEnglish ? "I already have an account" : "May account na ako"}
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </section>
      <p className="mt-5 text-center text-xs text-muted-foreground">
        {isEnglish ? "For adults 18+. Wallet login signs a message only; no transaction is sent." : "Para sa mga nasa hustong gulang (18+). Login message lang ang pipirmahan; walang transaksyong ipapadala."}
      </p>
    </div>
  );
}
