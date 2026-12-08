"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Wallet } from "lucide-react";
import { toDataURL } from "qrcode";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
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
  const [connectionUri, setConnectionUri] = useState<string | null>(null);
  const [qrImage, setQrImage] = useState<string | null>(null);
  const [qrError, setQrError] = useState(false);
  const [copied, setCopied] = useState(false);
  const activeProvider = useRef<WalletConnectProvider | null>(null);
  const pairingUriRef = useRef<string | null>(null);
  const cancelledRef = useRef(false);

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

    cancelledRef.current = false;
    pairingUriRef.current = null;
    setConnectionUri(null);
    setQrImage(null);
    setQrError(false);
    setCopied(false);
    setLoading(true);
    setStatus("connecting");

    let provider: WalletConnectProvider | null = null;
    let onDisplayUri: ((uri: string) => void) | null = null;
    try {
      const { EthereumProvider } = await import("@walletconnect/ethereum-provider");
      provider = await EthereumProvider.init({
        projectId,
        chains: [CELO_CHAIN_ID],
        optionalChains: [CELO_CHAIN_ID],
        // The QR is rendered in this component from WalletConnect's display_uri event.
        showQrModal: false,
        rpcMap: { [CELO_CHAIN_ID]: CELO_RPC_URL },
        metadata: {
          name: "SkinSight AI by Bebet",
          description: "Sign in to your skincare account",
          url: window.location.origin,
          icons: [`${window.location.origin}/icon.png`],
        },
      });
      activeProvider.current = provider;

      onDisplayUri = (uri: string) => {
        pairingUriRef.current = uri;
        setConnectionUri(uri);
        setQrImage(null);
        setQrError(false);
        void toDataURL(uri, {
          width: 256,
          margin: 2,
          errorCorrectionLevel: "M",
          color: { dark: "#111827", light: "#ffffff" },
        }).then((dataUrl) => {
          if (pairingUriRef.current === uri) setQrImage(dataUrl);
        }).catch(() => {
          if (pairingUriRef.current === uri) setQrError(true);
        });
      };
      provider.on("display_uri", onDisplayUri);

      // enable() is WalletConnect's complete EIP-1193 connection flow: it
      // waits for the QR approval and then requests the wallet accounts. This
      // avoids leaving the page waiting after the pairing has been approved.
      const accounts = await provider.enable();
      if (onDisplayUri) provider.removeListener("display_uri", onDisplayUri);
      pairingUriRef.current = null;
      setConnectionUri(null);
      setQrImage(null);

      const chain = await provider.request({ method: "eth_chainId" });
      const chainId = typeof chain === "string" ? Number.parseInt(chain, chain.startsWith("0x") ? 16 : 10) : Number(chain);
      if (chainId !== CELO_CHAIN_ID) {
        throw new Error(t("Connect to Celo Mainnet (chain ID 42220) in your wallet and try again.", "Kumonekta sa Celo Mainnet (chain ID 42220) sa wallet at subukan muli."));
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
      const credentials = {
        chain: "ethereum",
        wallet,
        statement: "I confirm that I am 18 years or older and want to sign in to SkinSight AI on Celo Mainnet (chain ID 42220).",
        options: {
          url: window.location.href,
          signInWithEthereum: { chainId: CELO_CHAIN_ID },
        },
      } as unknown as Parameters<typeof supabase.auth.signInWithWeb3>[0];
      setStatus("signing");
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
      if (!cancelledRef.current) {
        if (errorCode(error) === 4001) {
          setErrorMessage(t("Wallet request was cancelled.", "Kinansela ang kahilingan sa wallet."));
        } else if (error instanceof Error && (error.message.startsWith("Connect to Celo") || error.message.startsWith("Kumonekta sa Celo"))) {
          setErrorMessage(error.message);
        } else if (error instanceof Error && (error.message.startsWith("Your account profile") || error.message.startsWith("Hindi naihanda"))) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage(t("Could not connect or sign in. Check your WalletConnect project settings and Supabase Web3 Wallet provider, then try again.", "Hindi nakonekta o nakapag-sign in. Suriin ang WalletConnect project settings at Supabase Web3 Wallet provider, saka subukan muli."));
        }
      }
      if (provider && onDisplayUri) provider.removeListener("display_uri", onDisplayUri);
      pairingUriRef.current = null;
      setConnectionUri(null);
      setQrImage(null);
      if (provider) await provider.disconnect().catch(() => undefined);
    } finally {
      activeProvider.current = null;
      setLoading(false);
      setStatus(null);
    }
  }

  async function cancelConnection() {
    cancelledRef.current = true;
    pairingUriRef.current = null;
    setConnectionUri(null);
    setQrImage(null);
    const provider = activeProvider.current;
    if (provider) await provider.disconnect().catch(() => undefined);
    setStatus(null);
  }

  async function copyUri() {
    if (!connectionUri) return;
    try {
      await navigator.clipboard.writeText(connectionUri);
      setCopied(true);
    } catch {
      setCopied(false);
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
        {status === "connecting"
          ? t("Waiting for wallet approval…", "Naghihintay sa approval ng wallet…")
          : status === "signing"
            ? t("Approve the sign-in message…", "I-approve ang sign-in message…")
            : t("Login using WalletConnect", "Mag-login gamit ang WalletConnect")}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        {t("Celo Mainnet · Chain ID 42220 · No transaction is sent", "Celo Mainnet · Chain ID 42220 · Walang transaksyong ipapadala")}
      </p>

      {connectionUri && (
        <div role="dialog" aria-modal="true" aria-labelledby="walletconnect-dialog-title" className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
          <div className="w-full max-w-sm space-y-4 rounded-2xl border bg-background p-5 shadow-xl">
            <div className="space-y-1 text-center">
              <h2 id="walletconnect-dialog-title" className="text-lg font-semibold">{t("Connect your wallet", "Ikonekta ang iyong wallet")}</h2>
              <p className="text-sm text-muted-foreground">{t("Scan this QR code with your wallet app, or copy the connection URI.", "I-scan ang QR code gamit ang wallet app o kopyahin ang connection URI.")}</p>
            </div>
            <div className="mx-auto flex min-h-64 w-64 items-center justify-center rounded-xl bg-white p-2">
              {qrImage ? (
                <Image src={qrImage} alt={t("WalletConnect pairing QR code", "WalletConnect pairing QR code")} width={256} height={256} unoptimized className="h-60 w-60" />
              ) : qrError ? (
                <p className="px-4 text-center text-sm text-gray-700">{t("QR display failed. Copy the URI below into your wallet app.", "Hindi naipakita ang QR. Kopyahin ang URI sa ibaba papunta sa wallet app.")}</p>
              ) : (
                <p className="text-sm text-gray-600">{t("Preparing QR code…", "Inihahanda ang QR code…")}</p>
              )}
            </div>
            <div className="space-y-2">
              <code className="block max-h-20 overflow-auto break-all rounded-lg bg-muted p-2 text-xs">{connectionUri}</code>
              <Button type="button" variant="outline" className="w-full" onClick={copyUri}>
                {copied ? t("URI copied", "Nakopya ang URI") : t("Copy connection URI", "Kopyahin ang connection URI")}
              </Button>
            </div>
            <Button type="button" variant="ghost" className="w-full" onClick={() => void cancelConnection()}>
              {t("Cancel", "Kanselahin")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
