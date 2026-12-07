"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { Button } from "@/components/ui/button";

const CELO_CHAIN_ID = 42220;
const CELO_RPC_URL = "https://forno.celo.org";

function errorCode(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === "number" ? code : undefined;
}

export function WalletConnectCeloSignIn() {
  const { language } = useLanguage();
  const t = (english: string, filipino: string) => localized(language, english, filipino);
  const router = useRouter();
  const supabase = createClient();
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function onConnect() {
    setErrorMessage(null);
    if (!ageConfirmed) {
      setErrorMessage(t("Please confirm that you are at least 18 years old.", "Kumpirmahing 18 taong gulang ka pataas."));
      return;
    }

    const projectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;
    if (!projectId) {
      setErrorMessage(t("WalletConnect is not configured yet. Add NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID and restart the app.", "Hindi pa naka-configure ang WalletConnect. Idagdag ang NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID at i-restart ang app."));
      return;
    }

    setLoading(true);
    let provider: Awaited<ReturnType<(typeof import("@walletconnect/ethereum-provider"))["EthereumProvider"]["init"]>> | null = null;
    try {
      const { EthereumProvider } = await import("@walletconnect/ethereum-provider");
      provider = await EthereumProvider.init({
        projectId,
        chains: [CELO_CHAIN_ID],
        optionalChains: [CELO_CHAIN_ID],
        showQrModal: true,
        rpcMap: { [CELO_CHAIN_ID]: CELO_RPC_URL },
        metadata: {
          name: "SkinSight AI by Bebet",
          description: "Sign in to your skincare account",
          url: window.location.origin,
          icons: [`${window.location.origin}/icon.png`],
        },
      });

      await provider.connect({ chains: [CELO_CHAIN_ID] });
      const chain = await provider.request({ method: "eth_chainId" });
      const chainId = typeof chain === "string" ? Number.parseInt(chain, chain.startsWith("0x") ? 16 : 10) : Number(chain);
      if (chainId !== CELO_CHAIN_ID) {
        throw new Error(t("Connect to Celo Mainnet (chain ID 42220) in your wallet and try again.", "Kumonekta sa Celo Mainnet (chain ID 42220) sa wallet at subukan muli."));
      }
      const accounts = await provider.request({ method: "eth_requestAccounts" });
      if (!Array.isArray(accounts) || typeof accounts[0] !== "string") {
        throw new Error("WalletConnect did not return a wallet account.");
      }
      const wallet = Object.assign(provider, { address: accounts[0] });

      // Both packages implement EIP-1193; their typed event maps differ, while
      // Supabase's sign-in call only uses request() after this point.
      const credentials = {
        chain: "ethereum",
        wallet,
        statement: "I confirm that I am 18 years or older and want to sign in to SkinSight AI on Celo Mainnet (chain ID 42220).",
      } as unknown as Parameters<typeof supabase.auth.signInWithWeb3>[0];
      const { data, error } = await supabase.auth.signInWithWeb3(credentials);
      if (error) throw error;
      if (!data.user || !data.session) throw new Error("Wallet sign-in did not create a session.");

      const { error: profileError } = await supabase
        .from("profiles")
        .update({ age_confirmed: true })
        .eq("id", data.user.id);
      if (profileError) {
        await supabase.auth.signOut();
        throw new Error(t("Your account profile could not be prepared. Apply the latest Supabase migration and try again.", "Hindi naihanda ang profile ng account. Ilapat ang pinakabagong Supabase migration at subukan muli."));
      }

      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      if (errorCode(error) === 4001) {
        setErrorMessage(t("Wallet request was cancelled.", "Kinansela ang kahilingan sa wallet."));
      } else if (error instanceof Error && (error.message.startsWith("Connect to Celo") || error.message.startsWith("Kumonekta sa Celo"))) {
        setErrorMessage(error.message);
      } else if (error instanceof Error && (error.message.startsWith("Your account profile") || error.message.startsWith("Hindi naihanda"))) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage(t("Could not connect or sign in. Check your WalletConnect project settings and Supabase Web3 Wallet provider, then try again.", "Hindi nakonekta o nakapag-sign in. Suriin ang WalletConnect project settings at Supabase Web3 Wallet provider, saka subukan muli."));
      }
      if (provider?.connected) await provider.disconnect().catch(() => undefined);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2 text-sm text-muted-foreground">
        <input
          id="walletconnect-age-confirmed"
          type="checkbox"
          checked={ageConfirmed}
          onChange={(event) => setAgeConfirmed(event.target.checked)}
          className="mt-1 h-4 w-4 rounded border-border accent-primary"
        />
        <label htmlFor="walletconnect-age-confirmed">
          {t("I confirm that I am 18 years old or older.", "Kinukumpirma kong 18 taong gulang ako o pataas.")}
        </label>
      </div>
      {errorMessage && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{errorMessage}</p>}
      <Button type="button" className="w-full" disabled={loading} onClick={onConnect}>
        <Wallet aria-hidden="true" className="h-4 w-4" />
        {loading ? t("Opening WalletConnect…", "Binubuksan ang WalletConnect…") : t("Login using WalletConnect", "Mag-login gamit ang WalletConnect")}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        {t("Celo Mainnet · Chain ID 42220 · No transaction is sent", "Celo Mainnet · Chain ID 42220 · Walang transaksyong ipapadala")}
      </p>
    </div>
  );
}
