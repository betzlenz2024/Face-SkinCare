export type GcashReceiver = {
  name: string;
  number: string;
  note: string | null;
};

type Env = Record<string, string | undefined>;

/**
 * Ang receiver ay galing sa env, hindi sa database: iisa lang ang pinagmulan
 * ng numerong ipinapakita sa user at ng nire-review ng admin.
 *
 * Tinatanggap ang dalawang pangalan dahil nakasulat sa docs ang
 * `NEXT_PUBLIC_*` na bersyon, at may gumagamit ng server-only na pangalan.
 */
export function readGcashReceiver(env: Env = process.env): GcashReceiver | null {
  const number = (env.GCASH_NUMBER ?? env.NEXT_PUBLIC_GCASH_NUMBER ?? "").trim();
  if (!number) return null;

  const name = (env.GCASH_NAME ?? env.NEXT_PUBLIC_GCASH_NAME ?? "").trim();
  const note = (env.GCASH_NOTE ?? "").trim();

  return {
    name: name || "GCash",
    number,
    note: note || null,
  };
}
