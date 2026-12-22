"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { HOME_PATH } from "@/lib/routes";
import { Button } from "@/components/ui/button";

const CELO_CHAIN_ID = 42220;
const CELO_RPC_URL = "https://forno.celo.org";
type WalletConnectProvider = Awaited<ReturnType<(typeof import("@walletconnect/ethereum-provider"))["EthereumProvider"]["init"]>>;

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
  const [status, setStatus] = useState<"connecting" | "signing" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function onConnect() {
    setErrorMessage(null);
    if (!ageConfirmed) {
      setErrorMessage(t("Please confirm that you are at least 18 years old.", "Kumpirmahin na 18 pataas ka."));
      return;
    }

    const projectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;
    if (!projectId) {
      setErrorMessage(t("WalletConnect is not configured yet. Add NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID and restart the app.", "Hindi pa naka-configure ang WalletConnect. Idagdag ang NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID at i-restart ang app."));
      return;
    }

    setLoading(true);
    setStatus("connecting");

    let provider: WalletConnectProvider | null = null;
    let stage: "provider" | "wallet" | "signing" | "profile" = "provider";
    try {
      const { EthereumProvider } = await import("@walletconnect/ethereum-provider");
      provider = await EthereumProvider.init({
        projectId,
        chains: [CELO_CHAIN_ID],
        optionalChains: [CELO_CHAIN_ID],
        // Reown AppKit provides one cohesive wallet picker with recommended wallet
        // providers and the WalletConnect QR fallback. The package is installed as
        // a direct dependency so the Ethereum provider can open this modal.
        showQrModal: true,
        rpcMap: { [CELO_CHAIN_ID]: CELO_RPC_URL },
        metadata: {
          name: "Student AI",
          description: "Sign in to your Student AI account",
          url: window.location.origin,
          icons: [`${window.location.origin}/icon.png`],
        },
      });

      // EthereumProvider restores its last WalletConnect session from local
      // storage. If the user disconnected from the wallet app, that restored
      // session can still contain the old account and make enable() jump
      // straight to SIWE signing. Always start this explicit login action with
      // a fresh pairing so the wallet picker/QR flow reflects the current peer.
      if (provider.session) {
        await provider.disconnect().catch(() => undefined);
      }

      // enable() is WalletConnect's complete EIP-1193 connection flow: it
      // opens AppKit's wallet picker, waits for the selected wallet or QR
      // approval, and then requests the wallet accounts.
      stage = "wallet";
      const accounts = await provider.enable();

      const chain = await provider.request({ method: "eth_chainId" });
      const chainId = typeof chain === "string" ? Number.parseInt(chain, chain.startsWith("0x") ? 16 : 10) : Number(chain);
      if (chainId !== CELO_CHAIN_ID) {
        throw new Error(t("Connect to Celo Mainnet (chain ID 42220) in your wallet and try again.", "Kumonekta sa Celo Mainnet (chain ID 42220) sa wallet tapos subukan ulit."));
      }
      if (!Array.isArray(accounts) || typeof accounts[0] !== "string") {
        throw new Error("WalletConnect did not return a wallet account.");
      }

      // Supabase only needs the EIP-1193 request method for SIWE. Keep the
      // adapter deliberately small instead of passing WalletConnect's class
      // instance through its incompatible event typings.
      const wallet = {
        request: (args: { method: string; params?: unknown[] | object }) => provider!.request(args),
      };
      stage = "signing";
      setStatus("signing");
      // Supabase validates the EIP-4361 message after the wallet signs it.
      // Supply a fresh nonce explicitly because the SDK option is optional,
      // while the SIWE standard requires a nonce for replay protection. Use a
      // stable origin URI instead of forwarding query strings from the login
      // page into Supabase's redirect-URL validation.
      const siweNonce = crypto.randomUUID().replaceAll("-", "");
      const siweUrl = `${window.location.origin}/`;
      const credentials = {
        chain: "ethereum",
        wallet,
        statement: "I confirm that I am 18 years or older and want to sign in to Student AI on Celo Mainnet (chain ID 42220).",
        options: {
          url: siweUrl,
          signInWithEthereum: { chainId: CELO_CHAIN_ID, nonce: siweNonce },
        },
      } as unknown as Parameters<typeof supabase.auth.signInWithWeb3>[0];
      const { data, error } = await supabase.auth.signInWithWeb3(credentials);
      if (error) throw error;
      if (!data.user || !data.session) throw new Error("Wallet sign-in did not create a session.");

      stage = "profile";
      const { error: profileError } = await supabase.rpc("confirm_wallet_age");
      if (profileError) {
        await supabase.auth.signOut();
        throw new Error(t("Your account profile could not be prepared. Apply the latest Supabase migration and try again.", "Hindi na-set up ang profile. I-run ang pinakabagong Supabase migration tapos subukan ulit."));
      }

      router.replace(HOME_PATH);
      router.refresh();
    } catch (error) {
      console.error("WalletConnect sign-in failed", {
        stage,
        message: error instanceof Error ? error.message : String(error),
      });
      if (errorCode(error) === 4001) {
        setErrorMessage(t("Wallet request was cancelled.", "Kinansela mo ang request sa wallet."));
      } else if (error instanceof Error && (error.message.startsWith("Connect to Celo") || error.message.startsWith("Kumonekta sa Celo"))) {
        setErrorMessage(error.message);
      } else if (error instanceof Error && (error.message.startsWith("Your account profile") || error.message.startsWith("Hindi naihanda"))) {
        setErrorMessage(error.message);
      } else if (stage === "signing") {
        setErrorMessage(t("The wallet approved the message, but Supabase could not create the sign-in session. Please try again or contact support.", "Inaprubahan ng wallet ang message, pero hindi nakagawa ng sign-in session ang Supabase. Subukan ulit o i-message ang support."));
      } else {
        setErrorMessage(t("Could not connect or sign in. Check your WalletConnect project settings and Supabase Web3 Wallet provider, then try again.", "Hindi nakonekta o nakapag-sign in. Check ang WalletConnect project settings at Supabase Web3 Wallet provider, tapos subukan ulit."));
      }
      if (provider) await provider.disconnect().catch(() => undefined);
    } finally {
      setLoading(false);
      setStatus(null);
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
      <Button type="button" className="w-full" loading={loading} onClick={onConnect}>
        <Wallet aria-hidden="true" className="h-4 w-4" />
        {status === "connecting"
          ? t("Waiting for wallet approval…", "Naghihintay sa approval ng wallet…")
          : status === "signing"
            ? t("Approve the sign-in message…", "I-approve ang sign-in message…")
            : t("Login using WalletConnect", "Mag-login gamit ang WalletConnect")}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        {t("Celo Mainnet · Chain ID 42220 · No transaction is sent", "Celo Mainnet · Chain ID 42220 · Walang transaction na ipapadala")}
      </p>
    </div>
  );
}
