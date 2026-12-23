import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ImageTextError, extractImageText, visionProviders } from "@/lib/ocr";

export const runtime = "nodejs";
export const maxDuration = 60;

/** 1×1 na PNG — walang text, kaya `unreadable` ang tamang sagot kapag gumagana. */
const TINY_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

/**
 * Bakit hindi nagbabasa ng larawan? Sinusuri ang tatlong kailangan: key,
 * rate row, at totoong sagot ng provider. `?probe=1` ang gumagawa ng bayad na
 * tawag (maliit), kaya hindi ito kusang tumatakbo.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const { data: isAdmin } = await supabase.rpc("is_admin");
  const wantsProbe = new URL(request.url).searchParams.get("probe") === "1";
  // Ang probe ay gumagastos ng totoong tawag, kaya admin lang. Ang config
  // mismo ay walang sekreto — provider at boolean lang — kaya kahit sino.
  if (wantsProbe && isAdmin !== true) {
    return NextResponse.json({ error: "forbidden", hint: "Admin lang ang ?probe=1." }, { status: 403 });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "unavailable" }, { status: 503 });

  const providers = visionProviders();
  const rates = [];

  for (const provider of providers) {
    const { data } = await admin
      .from("model_rates")
      .select("version, max_output_tokens")
      .eq("provider", provider.name)
      .eq("model", provider.model)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    rates.push({
      provider: provider.name,
      model: provider.model,
      defaultModel: provider.defaultModel,
      rate: data ?? null,
    });
  }

  const missingKeys = ["OPENROUTER_API_KEY", "OPENAI_API_KEY", "GROQ_API_KEY"].filter(
    (name) => !process.env[name]?.trim(),
  );

  let probe: { ok: boolean; detail: string } | null = null;
  if (wantsProbe) {
    try {
      const result = await extractImageText(TINY_PNG, "image/png");
      probe = { ok: true, detail: `nabasa: ${result.text.slice(0, 40)}` };
    } catch (error) {
      if (error instanceof ImageTextError && error.reason === "unreadable") {
        probe = { ok: true, detail: "gumagana — walang text sa test image, gaya ng inaasahan" };
      } else if (error instanceof ImageTextError) {
        probe = { ok: false, detail: `${error.reason} · ${error.detail ?? ""}` };
      } else {
        probe = { ok: false, detail: String(error) };
      }
    }
  }

  return NextResponse.json({
    ok: providers.length > 0 && rates.every((row) => row.rate !== null),
    providers: providers.map((provider) => ({ provider: provider.name, model: provider.model })),
    missingKeys,
    rates,
    probe,
    hint: [
      providers.length === 0 && "Walang vision key. Maglagay ng OPENROUTER_API_KEY, OPENAI_API_KEY o GROQ_API_KEY.",
      rates.some((row) => row.rate === null) &&
        "Walang rate row. Patakbuhin ang supabase/RUN_PENDING.sql (0050 at 0051).",
      !probe && "Idagdag ang ?probe=1 para subukan ang totoong tawag.",
    ].filter(Boolean),
  });
}
