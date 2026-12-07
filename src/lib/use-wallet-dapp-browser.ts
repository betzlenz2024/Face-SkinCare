"use client";

import { useSyncExternalStore } from "react";

const subscribeToNothing = () => () => {};
const WALLET_APP_USER_AGENT = /MetaMask|Trust\s?Wallet|TokenPocket|imToken|OKX|CoinbaseWallet|Coinbase\s?Wallet|BitKeep|Bitget|SafePal|Rainbow|OneKey|MathWallet|GoodWallet|Binance.*Web3|Web3.*Binance/i;
const MOBILE_USER_AGENT = /Android|iPhone|iPad|iPod/i;

const WALLET_PROVIDER_FLAGS = [
  "isMetaMask",
  "isTrust",
  "isTrustWallet",
  "isTokenPocket",
  "isImToken",
  "isOKXWallet",
  "isCoinbaseWallet",
  "isBitKeep",
  "isBitget",
  "isSafePal",
  "isRainbow",
  "isOneKey",
  "isMathWallet",
] as const;

type InjectedWalletProvider = Partial<Record<(typeof WALLET_PROVIDER_FLAGS)[number], boolean>> & {
  providers?: InjectedWalletProvider[];
};

type WalletWindow = Window & {
  ethereum?: InjectedWalletProvider;
  trustwallet?: unknown;
  okxwallet?: unknown;
  coinbaseWalletExtension?: unknown;
  BinanceChain?: unknown;
  bitkeep?: unknown;
  goodwallet?: unknown;
};

export function detectWalletDappBrowser(): boolean {
  const { userAgent, platform, maxTouchPoints } = window.navigator;
  if (WALLET_APP_USER_AGENT.test(userAgent)) return true;

  const isMobile = MOBILE_USER_AGENT.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);
  if (!isMobile) return false;

  const walletWindow = window as WalletWindow;
  const providers = walletWindow.ethereum?.providers ?? (walletWindow.ethereum ? [walletWindow.ethereum] : []);
  const hasInjectedWallet = providers.some((provider) =>
    WALLET_PROVIDER_FLAGS.some((flag) => provider[flag] === true),
  );

  return Boolean(
    hasInjectedWallet ||
      walletWindow.trustwallet ||
      walletWindow.okxwallet ||
      walletWindow.coinbaseWalletExtension ||
      walletWindow.BinanceChain ||
      walletWindow.bitkeep ||
      walletWindow.goodwallet,
  );
}

/**
 * Detects wallet-app dapp browsers without mistaking desktop wallet extensions
 * for an in-app browser. The server snapshot hides install-only UI until the
 * browser context is known, preventing a flash inside wallet webviews.
 */
export function useIsWalletDappBrowser() {
  return useSyncExternalStore(subscribeToNothing, detectWalletDappBrowser, () => true);
}
