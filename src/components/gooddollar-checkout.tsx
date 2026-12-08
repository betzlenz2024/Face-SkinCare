"use client";

import { useRef, useState } from "react";
import { Check, Loader2, Wallet } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  encodeFunctionData,
  formatUnits,
  getAddress,
  stringToHex,
  type Address,
} from "viem";

const CELO_CHAIN_ID = 42220;
const CELO_RPC_URL = "https://forno.celo.org";
const TOKEN_ADDRESS = "0x62B8B11039FcfE5aB0C56E502b1C372A3d2a9c7A" as Address;
const TOKEN_ABI = [{
  type: "function",
  name: "transfer",
  stateMutability: "nonpayable",
  inputs: [{ name: "to", type: "address" }, { name: "amount", type: "uint256" }],
  outputs: [{ name: "", type: "bool" }],
}] as const;

type WalletConnectProvider = Awaited<ReturnType<(typeof import("@walletconnect/ethereum-provider"))["EthereumProvider"]["init"]>>;
type Quote = {
  phpPrice: number;
  phpPerG: number;
  rateUpdatedAt: string;
  requiredAmountWei: string;
  sendAmountWei: string;
  estimatedFeeWei: string;
  senderPaysFee: boolean;
  requiredAmountG: string;
  sendAmountG: string;
  estimatedFeeG: string;
  receiverAddress: Address;
  expiresAt: string;
};
type Topup = {
  quoteId: string;
  requiredAmountWei: string;
  sendAmountWei: string;
  estimatedFeeWei: string;
  senderPaysFee: boolean;
  expiresAt: string;
};
type ActiveTransaction = { hash: `0x${string}`; topupQuoteId?: string };
type VerifyResult = {
  status: "paid" | "confirming" | "underpaid";
  confirmations?: number;
  requiredConfirmations?: number;
  receivedAmountWei?: string;
  remainingAmountWei?: string;
  credits?: number;
  error?: string;
};
type Props = { packId: string; pricePhp: number; credits: number; onPaid: (credits: number) => void };

function displayG(wei: string) {
  const [whole, fraction = ""] = formatUnits(BigInt(wei), 18).split(".");
  const shown = fraction.slice(0, 6).replace(/0+$/, "");
  return shown ? `${whole}.${shown}` : whole;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error || "Request failed");
  return payload;
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function GoodDollarCheckout({ packId, pricePhp, credits, onPaid }: Props) {
  const { language } = useLanguage();
  const t = (english: string, filipino: string) => localized(language, english, filipino);
  const providerRef = useRef<WalletConnectProvider | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quotePayer, setQuotePayer] = useState<Address | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [authorizationMessage, setAuthorizationMessage] = useState<string | null>(null);
  const [authorized, setAuthorized] = useState(false);
  const [topup, setTopup] = useState<Topup | null>(null);
  const [activeTransaction, setActiveTransaction] = useState<ActiveTransaction | null>(null);
  const [paid, setPaid] = useState(false);

  async function getWallet() {
    const projectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;
    if (!projectId) throw new Error("WalletConnect is not configured. Add NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID.");
    let provider = providerRef.current;
    if (!provider) {
      const { EthereumProvider } = await import("@walletconnect/ethereum-provider");
      provider = await EthereumProvider.init({
        projectId,
        chains: [CELO_CHAIN_ID],
        optionalChains: [CELO_CHAIN_ID],
        showQrModal: true,
        rpcMap: { [CELO_CHAIN_ID]: CELO_RPC_URL },
        metadata: {
          name: "SkinSight AI",
          description: "Pay for skincare credits with GoodDollar",
          url: window.location.origin,
          icons: [`${window.location.origin}/icon.png`],
        },
      });
      providerRef.current = provider;
    }

    let accounts = await provider.request({ method: "eth_accounts" }) as string[];
    if (!Array.isArray(accounts) || typeof accounts[0] !== "string") {
      accounts = await provider.enable();
    }
    if (!Array.isArray(accounts) || typeof accounts[0] !== "string") {
      throw new Error("WalletConnect did not return a wallet account.");
    }
    const payer = getAddress(accounts[0]);

    const chainValue = await provider.request({ method: "eth_chainId" });
    const chainId = typeof chainValue === "string"
      ? Number.parseInt(chainValue, chainValue.startsWith("0x") ? 16 : 10)
      : Number(chainValue);
    if (chainId !== CELO_CHAIN_ID) {
      try {
        await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0xa4ec" }] });
      } catch (switchError) {
        if (typeof switchError !== "object" || switchError === null || !("code" in switchError) || switchError.code !== 4902) {
          throw new Error("Switch your wallet to Celo Mainnet and try again.");
        }
        await provider.request({
          method: "wallet_addEthereumChain",
          params: [{
            chainId: "0xa4ec",
            chainName: "Celo Mainnet",
            nativeCurrency: { name: "CELO", symbol: "CELO", decimals: 18 },
            rpcUrls: [CELO_RPC_URL],
            blockExplorerUrls: ["https://celo.blockscout.com"],
          }],
        });
      }
    }
    return { provider, payer };
  }

  async function createQuote() {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const { payer } = await getWallet();
      const response = await postJson<{ orderId: string; authorizationMessage: string; quote: Quote }>(
        "/api/gooddollar/orders",
        { packId, payerAddress: payer },
      );
      setOrderId(response.orderId);
      setQuotePayer(payer);
      setAuthorizationMessage(response.authorizationMessage);
      setAuthorized(false);
      setQuote(response.quote);
      setTopup(null);
      setActiveTransaction(null);
      setMessage(t("Fresh G$ quote ready. Review the amount and expiry before paying.", "Handa na ang bagong G$ quote. Suriin ang halaga at expiration bago magbayad."));
    } catch (cause) {
      console.error("Could not create GoodDollar quote", cause);
      setError(cause instanceof Error ? cause.message : t("Could not create a G$ quote.", "Hindi nakagawa ng G$ quote."));
    } finally {
      setBusy(false);
    }
  }

  async function verifyTransaction(transaction: ActiveTransaction, selectedOrderId: string) {
    const result = await postJson<VerifyResult>("/api/gooddollar/orders/verify", {
      orderId: selectedOrderId,
      txHash: transaction.hash,
      ...(transaction.topupQuoteId ? { topupQuoteId: transaction.topupQuoteId } : {}),
    });
    if (result.status === "paid") {
      setPaid(true);
      setTopup(null);
      setMessage(t(`Payment verified. ${result.credits ?? credits} credits were added to your balance.`, `Na-verify ang bayad. Naidagdag ang ${result.credits ?? credits} credits sa balance mo.`));
      onPaid(result.credits ?? credits);
      return "paid" as const;
    }
    if (result.status === "underpaid") {
      const topupQuote = await postJson<Topup & { status?: string }>("/api/gooddollar/orders/topup", { orderId: selectedOrderId });
      if (topupQuote.status === "paid") {
        setPaid(true);
        setMessage(t(`Payment verified. ${credits} credits were added to your balance.`, `Na-verify ang bayad. Naidagdag ang ${credits} credits sa balance mo.`));
        onPaid(credits);
        return "paid" as const;
      }
      setTopup(topupQuote);
      setActiveTransaction(null);
      setMessage(t("A G$ transfer fee reduced the received amount. The next step will quote only the remaining amount.", "Binawasan ng G$ transfer fee ang natanggap. Ang susunod na quote ay para lamang sa kulang na halaga."));
      return "underpaid" as const;
    }
    setMessage(t(
      `Payment submitted; waiting for Celo confirmations (${result.confirmations ?? 0}/${result.requiredConfirmations ?? 5}).`,
      `Naipasa ang bayad; hinihintay ang Celo confirmations (${result.confirmations ?? 0}/${result.requiredConfirmations ?? 5}).`,
    ));
    return "confirming" as const;
  }

  async function pay(isTopup = false) {
    if (!orderId || !quote || !authorizationMessage) return;
    setError(null);
    setBusy(true);
    try {
      if (!isTopup && Date.parse(quote.expiresAt) <= Date.now()) {
        throw new Error("Payment quote expired. Request a new quote.");
      }
      const { provider, payer } = await getWallet();
      if (payer.toLowerCase() !== quotePayer?.toLowerCase()) {
        throw new Error("The connected wallet changed. Request a new G$ quote.");
      }
      let amountWei = quote.sendAmountWei;
      let topupQuoteId: string | undefined;

      if (isTopup) {
        if (!topup) throw new Error("Request a top-up quote first.");
        if (Date.parse(topup.expiresAt) <= Date.now()) {
          throw new Error("Top-up quote expired. Request a new quote.");
        }
        amountWei = topup.sendAmountWei;
        topupQuoteId = topup.quoteId;
      } else if (!authorized) {
        setMessage(t("Approve the one-time wallet authorization. It does not move tokens.", "Aprubahan ang isang beses na wallet authorization. Hindi ito paglilipat ng token."));
        const signature = await provider.request({
          method: "personal_sign",
          params: [stringToHex(authorizationMessage), payer],
        });
        if (typeof signature !== "string") throw new Error("Wallet did not return a signature.");
        await postJson("/api/gooddollar/orders/authorize", { orderId, signature });
        setAuthorized(true);
      }

      const calldata = encodeFunctionData({
        abi: TOKEN_ABI,
        functionName: "transfer",
        args: [quote.receiverAddress, BigInt(amountWei)],
      });
      setMessage(t("Confirm the G$ transfer in your wallet. Network gas is paid separately.", "Kumpirmahin ang G$ transfer sa wallet. Hiwalay ang network gas."));
      const hash = await provider.request({
        method: "eth_sendTransaction",
        params: [{ from: payer, to: TOKEN_ADDRESS, value: "0x0", data: calldata }],
      });
      if (typeof hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(hash)) {
        throw new Error("Wallet did not return a valid transaction hash.");
      }
      const transaction: ActiveTransaction = { hash: hash as `0x${string}`, ...(topupQuoteId ? { topupQuoteId } : {}) };
      setActiveTransaction(transaction);
      setMessage(t("Transfer sent. Verifying it on Celo…", "Naipadala ang transfer. Chine-check ito sa Celo…"));

      let result: "paid" | "confirming" | "underpaid" = "confirming";
      for (let attempt = 0; attempt < 8; attempt += 1) {
        if (attempt > 0) await wait(3_000);
        result = await verifyTransaction(transaction, orderId);
        if (result !== "confirming") break;
      }
      if (result === "confirming") {
        setMessage(t("Still waiting for Celo confirmations. Use Check payment status to retry verification.", "Hinihintay pa ang Celo confirmations. Pindutin ang Check payment status para subukang muli."));
      }
    } catch (cause) {
      console.error("GoodDollar checkout failed", cause);
      setError(cause instanceof Error ? cause.message : t("G$ payment could not be completed.", "Hindi nakumpleto ang G$ payment."));
    } finally {
      setBusy(false);
    }
  }

  async function checkStatus() {
    if (!orderId || !activeTransaction) return;
    setError(null);
    setBusy(true);
    try {
      await verifyTransaction(activeTransaction, orderId);
    } catch (cause) {
      console.error("Could not refresh GoodDollar payment status", cause);
      setError(cause instanceof Error ? cause.message : t("Could not check payment status.", "Hindi masuri ang status ng bayad."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="font-display text-lg font-semibold">
          {t(`Pay ₱${pricePhp} with GoodDollar`, `Magbayad ng ₱${pricePhp} gamit ang GoodDollar`)}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("Pay with G$ on Celo Mainnet. One credit is added only after the on-chain transfer is verified.", "Magbayad gamit ang G$ sa Celo Mainnet. Idadagdag lang ang credit kapag na-verify ang on-chain transfer.")}
        </p>
      </div>

      {quote && !paid && (
        <div className="space-y-2 rounded-xl border border-border bg-muted/50 p-4 text-sm">
          <p className="flex justify-between gap-2"><span>{t("Required G$ received", "G$ na kailangang matanggap")}</span><strong>{displayG(quote.requiredAmountWei)} G$</strong></p>
          <p className="flex justify-between gap-2"><span>{t("Send amount", "Halagang ipapadala")}</span><strong>{displayG(quote.sendAmountWei)} G$</strong></p>
          {BigInt(quote.estimatedFeeWei) > 0n && (
            <p className="flex justify-between gap-2 text-muted-foreground"><span>{t("Estimated token transfer fee", "Tinatayang transfer fee ng token")}</span><span>{displayG(quote.estimatedFeeWei)} G${quote.senderPaysFee ? t(" (extra from wallet balance)", " (dagdag sa balance ng wallet)") : ""}</span></p>
          )}
          <p className="flex justify-between gap-2"><span>{t("CoinGecko rate", "Rate mula sa CoinGecko")}</span><span>₱{quote.phpPerG.toPrecision(6)} / G$</span></p>
          <p className="text-xs text-muted-foreground">{t("Rate updated", "Na-update ang rate")}: {new Date(quote.rateUpdatedAt).toLocaleString()}</p>
          <p className="text-xs text-muted-foreground">{t("Quote expires", "Mag-e-expire ang quote")}: {new Date(quote.expiresAt).toLocaleString()}</p>
          <p className="break-all text-xs text-muted-foreground">{t("Receiver", "Tatanggap")}: {quote.receiverAddress}</p>
          <p className="text-xs text-muted-foreground">{t("Celo Mainnet · chain ID 42220 · 18 token decimals. CELO is needed for gas.", "Celo Mainnet · chain ID 42220 · 18 token decimals. Kailangan ng CELO para sa gas.")}</p>
        </div>
      )}

      {topup && !paid && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <p className="font-medium">{t("Top-up needed", "Kailangan ng dagdag na bayad")}</p>
          <p className="mt-1">{t("Send only the quoted top-up amount to complete this order:", "Ipadala lang ang naka-quote na top-up para makumpleto ang order na ito:")} <strong>{displayG(topup.sendAmountWei)} G$</strong></p>
        </div>
      )}

      {message && (
        <p role="status" className={`rounded-lg px-3 py-2 text-sm ${paid ? "bg-success/10 text-success" : "bg-secondary/30 text-muted-foreground"}`}>
          {paid && <Check className="mr-1 inline size-4" aria-hidden="true" />}{message}
        </p>
      )}
      {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      {quote && error && /expired/i.test(error) && !paid && (
        <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={createQuote}>
          {t("Request a fresh G$ quote", "Kumuha ng bagong G$ quote")}
        </Button>
      )}

      {!quote && !paid && (
        <Button type="button" className="w-full" disabled={busy} onClick={createQuote}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Wallet className="size-4" aria-hidden="true" />}
          {busy ? t("Connecting and getting quote…", "Kumokonekta at kumukuha ng quote…") : t("Connect wallet and get G$ quote", "Ikonekta ang wallet at kumuha ng G$ quote")}
        </Button>
      )}
      {quote && !paid && !activeTransaction && !topup && (
        <Button type="button" className="w-full" disabled={busy} onClick={() => pay(false)}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Wallet className="size-4" aria-hidden="true" />}
          {busy ? t("Waiting for wallet…", "Naghihintay sa wallet…") : authorized ? t("Retry G$ transfer", "Subukang muli ang G$ transfer") : t("Authorize and pay with G$", "I-authorize at magbayad gamit ang G$")}
        </Button>
      )}
      {topup && !paid && !activeTransaction && (
        <Button type="button" className="w-full" disabled={busy} onClick={() => pay(true)}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Wallet className="size-4" aria-hidden="true" />}
          {busy ? t("Waiting for wallet…", "Naghihintay sa wallet…") : t("Send G$ top-up", "Ipadala ang G$ top-up")}
        </Button>
      )}
      {activeTransaction && !paid && (
        <div className="space-y-2">
          <p className="break-all text-xs text-muted-foreground">{t("Transaction", "Transaction")}: {activeTransaction.hash}</p>
          <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={checkStatus}>
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {t("Check payment status", "Suriin ang status ng bayad")}
          </Button>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        {t("The rate is locked for this quote. Token transfers cannot be reversed; verify the amount and receiver before approving.", "Naka-lock ang rate para sa quote na ito. Hindi na mababawi ang token transfer; tiyakin muna ang halaga at tatanggap bago aprubahan.")}
      </p>
    </Card>
  );
}
