import "server-only";
import {
  createPublicClient,
  decodeFunctionData,
  decodeEventLog,
  formatUnits,
  getAddress,
  http,
  isAddress,
  parseAbi,
  recoverMessageAddress,
  type Address,
  type Hash,
} from "viem";
import { celo } from "viem/chains";

export const CELO_CHAIN_ID = 42220;
export const GOODDOLLAR_TOKEN_ADDRESS = getAddress(
  "0x62B8B11039FcfE5aB0C56E502b1C372A3d2a9c7A",
);
export const GOODDOLLAR_TOKEN_DECIMALS = 18;
export const PAYMENT_CONFIRMATIONS = 5;
export const QUOTE_LIFETIME_MS = 10 * 60 * 1000;
export const PAYMENT_GRACE_MS = 2 * 60 * 1000;

const TOKEN_ABI = parseAbi([
  "function transfer(address to, uint256 amount) returns (bool)",
  "function getFees(uint256 amount, address sender, address recipient) view returns (uint256 fee, bool senderPays)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);

const COINGECKO_API_URL =
  "https://api.coingecko.com/api/v3/simple/price?ids=gooddollar&vs_currencies=php&include_last_updated_at=true&precision=full";
const RATE_CACHE_MS = 30_000;
const MAX_RATE_AGE_SECONDS = 10 * 60;

let cachedRate: { phpPerG: number; updatedAt: number; fetchedAtMs: number } | null = null;

export type GoodDollarQuote = {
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

export function normalizeAddress(value: unknown): Address | null {
  if (typeof value !== "string" || !isAddress(value)) return null;
  return getAddress(value);
}

export function getReceiverAddress(): Address {
  const receiver = normalizeAddress(process.env.GOODDOLLAR_RECEIVER_ADDRESS);
  if (!receiver || receiver === GOODDOLLAR_TOKEN_ADDRESS) {
    throw new Error("GOODDOLLAR_RECEIVER_ADDRESS is missing or invalid");
  }
  return receiver;
}

export function getCeloClient() {
  const rpcUrl = process.env.CELO_RPC_URL || "https://forno.celo.org";
  return createPublicClient({
    chain: celo,
    transport: http(rpcUrl, { timeout: 10_000, retryCount: 1 }),
  });
}

async function getGoodDollarPhpRate() {
  if (cachedRate && Date.now() - cachedRate.fetchedAtMs < RATE_CACHE_MS) {
    return cachedRate;
  }

  const headers = new Headers({ accept: "application/json" });
  if (process.env.COINGECKO_DEMO_API_KEY) {
    headers.set("x-cg-demo-api-key", process.env.COINGECKO_DEMO_API_KEY);
  }

  const response = await fetch(COINGECKO_API_URL, {
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`CoinGecko returned HTTP ${response.status}`);

  const data: unknown = await response.json();
  if (typeof data !== "object" || data === null || !("gooddollar" in data)) {
    throw new Error("CoinGecko response did not include GoodDollar");
  }
  const record = (data as { gooddollar?: { php?: unknown; last_updated_at?: unknown } }).gooddollar;
  const phpPerG = record?.php;
  const updatedAt = record?.last_updated_at;
  if (typeof phpPerG !== "number" || !Number.isFinite(phpPerG) || phpPerG <= 0) {
    throw new Error("CoinGecko returned an invalid G$/PHP rate");
  }
  if (typeof updatedAt !== "number" || !Number.isFinite(updatedAt)) {
    throw new Error("CoinGecko response did not include a valid update timestamp");
  }
  const ageSeconds = Math.floor(Date.now() / 1000) - updatedAt;
  if (ageSeconds < -60 || ageSeconds > MAX_RATE_AGE_SECONDS) {
    throw new Error("CoinGecko G$/PHP rate is stale");
  }

  cachedRate = { phpPerG, updatedAt, fetchedAtMs: Date.now() };
  return cachedRate;
}

function decimalFraction(value: number): { numerator: bigint; denominator: bigint } {
  const text = value.toString().toLowerCase();
  const [coefficient, exponentText] = text.split("e");
  const exponent = exponentText ? Number(exponentText) : 0;
  const [whole, fraction = ""] = coefficient.split(".");
  const digits = `${whole}${fraction}`.replace(/^0+(?=\d)/, "");
  let numerator = BigInt(digits);
  const scale = fraction.length - exponent;
  if (scale <= 0) {
    numerator *= 10n ** BigInt(-scale);
    return { numerator, denominator: 1n };
  }
  return { numerator, denominator: 10n ** BigInt(scale) };
}

function ceilDiv(numerator: bigint, denominator: bigint) {
  return (numerator + denominator - 1n) / denominator;
}

export function getRequiredAmountWei(phpPrice: number, phpPerG: number): bigint {
  if (!Number.isSafeInteger(phpPrice) || phpPrice <= 0) throw new Error("Invalid PHP pack price");
  const { numerator, denominator } = decimalFraction(phpPerG);
  return ceilDiv(
    BigInt(phpPrice) * 10n ** BigInt(GOODDOLLAR_TOKEN_DECIMALS) * denominator,
    numerator,
  );
}

export async function getFeeAdjustedSendAmount(
  requiredAmountWei: bigint,
  payerAddress: Address,
  receiverAddress: Address,
) {
  const client = getCeloClient();
  let sendAmountWei = requiredAmountWei;
  let estimatedFeeWei = 0n;
  let senderPaysFee = false;

  // The official Celo G$ contract calculates fees from amount, sender and
  // recipient. Iterate until the expected net transfer covers the PHP quote.
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const [fee, senderPays] = await client.readContract({
      address: GOODDOLLAR_TOKEN_ADDRESS,
      abi: TOKEN_ABI,
      functionName: "getFees",
      args: [sendAmountWei, payerAddress, receiverAddress],
    });
    estimatedFeeWei = fee;
    senderPaysFee = senderPays;
    const expectedReceived = senderPays ? sendAmountWei : sendAmountWei - fee;
    if (expectedReceived >= requiredAmountWei) {
      return { sendAmountWei, estimatedFeeWei, senderPaysFee };
    }
    const deficit = requiredAmountWei - expectedReceived;
    sendAmountWei += deficit > 0n ? deficit : 1n;
  }

  throw new Error("Could not calculate a fee-adjusted G$ transfer amount");
}

export async function createGoodDollarQuote(input: {
  phpPrice: number;
  payerAddress: Address;
  now?: Date;
}): Promise<GoodDollarQuote> {
  const receiverAddress = getReceiverAddress();
  const rate = await getGoodDollarPhpRate();
  const requiredAmountWei = getRequiredAmountWei(input.phpPrice, rate.phpPerG);
  const feeQuote = await getFeeAdjustedSendAmount(
    requiredAmountWei,
    input.payerAddress,
    receiverAddress,
  );
  const expiresAt = new Date((input.now ?? new Date()).getTime() + QUOTE_LIFETIME_MS);

  return {
    phpPrice: input.phpPrice,
    phpPerG: rate.phpPerG,
    rateUpdatedAt: new Date(rate.updatedAt * 1000).toISOString(),
    requiredAmountWei: requiredAmountWei.toString(),
    sendAmountWei: feeQuote.sendAmountWei.toString(),
    estimatedFeeWei: feeQuote.estimatedFeeWei.toString(),
    senderPaysFee: feeQuote.senderPaysFee,
    requiredAmountG: formatUnits(requiredAmountWei, GOODDOLLAR_TOKEN_DECIMALS),
    sendAmountG: formatUnits(feeQuote.sendAmountWei, GOODDOLLAR_TOKEN_DECIMALS),
    estimatedFeeG: formatUnits(feeQuote.estimatedFeeWei, GOODDOLLAR_TOKEN_DECIMALS),
    receiverAddress,
    expiresAt: expiresAt.toISOString(),
  };
}

export function getPaymentAuthorizationMessage(order: {
  id: string;
  payer_address: string;
  receiver_address: string;
  send_amount_wei: string;
  expires_at: string;
}) {
  return [
    "SkinSight AI G$ payment authorization",
    `Order: ${order.id}`,
    `Network: Celo Mainnet (${CELO_CHAIN_ID})`,
    `Token: ${GOODDOLLAR_TOKEN_ADDRESS}`,
    `Payer: ${getAddress(order.payer_address)}`,
    `Receiver: ${getAddress(order.receiver_address)}`,
    `Amount (base units): ${order.send_amount_wei}`,
    `Expires: ${new Date(order.expires_at).toISOString()}`,
    "This signature authorizes this payment order only. It does not move tokens.",
  ].join("\n");
}

export async function recoverGoodDollarAuthorization(
  message: string,
  signature: `0x${string}`,
) {
  return getAddress(await recoverMessageAddress({ message, signature }));
}

export async function readGoodDollarPaymentTransfer(input: {
  transactionHash: Hash;
  payerAddress: Address;
  receiverAddress: Address;
  minimumSendAmountWei: bigint;
  minimumAmountWei: bigint;
}) {
  const client = getCeloClient();
  const chainId = await client.getChainId();
  if (chainId !== CELO_CHAIN_ID) throw new Error("Configured RPC is not Celo Mainnet");

  const [transaction, receipt, head] = await Promise.all([
    client.getTransaction({ hash: input.transactionHash }),
    client.getTransactionReceipt({ hash: input.transactionHash }),
    client.getBlockNumber(),
  ]);
  if (receipt.status !== "success") throw new Error("G$ payment transaction failed");
  if (transaction.from.toLowerCase() !== input.payerAddress.toLowerCase()) {
    throw new Error("Transaction sender does not match the authorized wallet");
  }
  if (!transaction.to || transaction.to.toLowerCase() !== GOODDOLLAR_TOKEN_ADDRESS.toLowerCase()) {
    throw new Error("Transaction did not call the official Celo G$ token contract");
  }
  if (transaction.value !== 0n) {
    throw new Error("G$ transfer transaction must not include native CELO value");
  }
  const call = decodeFunctionData({ abi: TOKEN_ABI, data: transaction.input });
  if (
    call.functionName !== "transfer" ||
    call.args[0].toLowerCase() !== input.receiverAddress.toLowerCase() ||
    call.args[1] < input.minimumSendAmountWei
  ) {
    throw new Error("Transaction calldata does not match the quoted G$ transfer");
  }
  const events = receipt.logs.flatMap((log) => {
    if (log.address.toLowerCase() !== GOODDOLLAR_TOKEN_ADDRESS.toLowerCase()) return [];
    try {
      const decoded = decodeEventLog({ abi: TOKEN_ABI, eventName: "Transfer", data: log.data, topics: log.topics, strict: true });
      if (
        decoded.args.from.toLowerCase() === input.payerAddress.toLowerCase() &&
        decoded.args.to.toLowerCase() === input.receiverAddress.toLowerCase()
      ) {
        return [{ amount: decoded.args.value, logIndex: log.logIndex }];
      }
    } catch {
      // Ignore non-Transfer logs and malformed event data from the token receipt.
    }
    return [];
  });
  const receivedAmountWei = events.reduce((sum, event) => sum + event.amount, 0n);
  if (receivedAmountWei === 0n) throw new Error("No G$ transfer from the authorized wallet to the receiver was found");

  const block = await client.getBlock({ blockNumber: receipt.blockNumber });
  const confirmations = Number(head - receipt.blockNumber + 1n);
  return {
    receivedAmountWei,
    confirmations,
    blockNumber: receipt.blockNumber,
    blockTimestamp: Number(block.timestamp),
    logIndexes: events.map((event) => event.logIndex),
    meetsMinimum: receivedAmountWei >= input.minimumAmountWei,
  };
}
