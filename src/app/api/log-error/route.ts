import { NextResponse } from "next/server";

const MAX_BYTES = 4000;

type ClientError = { message?: unknown; digest?: unknown; path?: unknown; stack?: unknown };

/**
 * Client errors (error boundaries) papuntang server log, para makita sa
 * Vercel Runtime Logs. Walang DB at walang auth — kaya limitado lang ang
 * tinatanggap: maikling payload, at walang ibinabalik na detalye.
 */
export async function POST(request: Request) {
  const body = await request.text();
  if (body.length > MAX_BYTES) {
    return NextResponse.json({ ok: false }, { status: 413 });
  }

  let parsed: ClientError;
  try {
    parsed = JSON.parse(body) as ClientError;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  console.error("[client-error]", {
    message: String(parsed.message ?? "").slice(0, 500),
    digest: String(parsed.digest ?? "").slice(0, 100),
    path: String(parsed.path ?? "").slice(0, 300),
    stack: String(parsed.stack ?? "").slice(0, 1500),
  });

  return NextResponse.json({ ok: true });
}
