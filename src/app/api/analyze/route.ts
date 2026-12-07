import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getOpenAI, OPENAI_MODEL } from "@/lib/openai";

export const maxDuration = 60;

const imageSchema = z.object({
  angle: z.enum(["front", "left", "right", "upper", "lower"]),
  dataUrl: z
    .string()
    .regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/i)
    .max(2_500_000, "Masyadong malaki ang larawan"),
});

const bodySchema = z.object({
  images: z.array(imageSchema).min(1).max(6),
});

const reportJsonSchema = {
  name: "skin_report",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: [
      "overall_summary",
      "skin_type_guess",
      "areas",
      "characteristics",
      "recommendations",
      "morning_routine",
      "evening_routine",
      "disclaimer",
    ],
    properties: {
      overall_summary: { type: "string" },
      skin_type_guess: { type: "string" },
      areas: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["area", "observations"],
          properties: {
            area: { type: "string" },
            observations: { type: "array", items: { type: "string" } },
          },
        },
      },
      characteristics: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "severity", "confidence"],
          properties: {
            name: { type: "string" },
            severity: {
              type: "string",
              enum: ["none", "mild", "moderate", "noticeable"],
            },
            confidence: { type: "number" },
          },
        },
      },
      recommendations: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["ingredient", "why"],
          properties: {
            ingredient: { type: "string" },
            why: { type: "string" },
          },
        },
      },
      morning_routine: { type: "array", items: { type: "string" } },
      evening_routine: { type: "array", items: { type: "string" } },
      disclaimer: { type: "string" },
    },
  },
};

const SYSTEM_PROMPT = `Ikaw ang SkinSight AI by Bebet, isang maingat na katulong sa pagsusuri ng kosmetikong kalagayan ng balat. Makakatanggap ka ng ilang larawan ng mukha ng iisang tao mula sa iba't ibang anggulo.

Mga tuntunin:
- Sumagot at isulat ang LAHAT ng tekstong makikita ng gumagamit sa natural at malinaw na Filipino, kabilang ang buod, obserbasyon, rekomendasyon, mga hakbang sa rutin, at paalala. Panatilihin sa orihinal na baybay ang mga pangalan ng sangkap at terminong teknikal kung mas malinaw ito.
- Ilarawan lamang ang mga nakikitang kosmetikong katangian ng balat (hal. tigyawat, pamumula, pores, tekstura, pinong kulubot, maiitim na batik, posibleng pagkatuyo o pagiging mamantika).
- Huwag tukuyin ang tao, o maghinuha ng pagkakakilanlan, edad, kasarian, etnisidad, o sensitibong katangian.
- Huwag magbigay ng medikal na diyagnosis. Ilarawan ang lahat bilang biswal na pagtataya na may kawalang-katiyakan.
- Maging maingat at balanse; huwag takutin ang gumagamit.
- Ang confidence ay numerong 0 hanggang 1.
- Magrekomenda lamang ng mga pangkalahatang sangkap sa pangangalaga ng balat (hindi mga produktong may tatak), ipaliwanag ang posibleng pakinabang ng bawat isa, at iwasang pagsabay-sabayin ang maraming matapang na aktibong sangkap.
- Isama ang gabay sa paunang pagsubok ng produkto at imungkahing magpatingin sa dermatologist para sa nagpapatuloy o malulubhang alalahanin.
Ibalik ang JSON na eksaktong sumusunod sa ibinigay na iskema. Ang mga pangalan ng field at halagang enum ay kailangang manatiling eksaktong gaya ng iskema, ngunit Filipino ang lahat ng tekstong ilalagay sa mga field.`;

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Hindi awtorisado ang pag-access" }, { status: 401 });
  }

  let parsed;
  try {
    parsed = bodySchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Hindi wastong laman ng kahilingan" }, { status: 400 });
  }

  const encodedImageBytes = parsed.images.reduce((total, image) => total + image.dataUrl.length, 0);
  if (encodedImageBytes > 8_000_000) {
    return NextResponse.json({ error: "Masyadong malaki ang kabuuang laki ng mga larawan" }, { status: 413 });
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("allergies")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    console.error("analysis profile lookup error:", profileError);
    return NextResponse.json({ error: "Hindi mabasa ang profile mo. Pakisubukan muli." }, { status: 500 });
  }

  let openai;
  try {
    openai = getOpenAI();
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 },
    );
  }

  const { data: scanAllowed, error: limitError } = await supabase.rpc("claim_skin_scan");
  if (limitError) {
    console.error("scan limit check error:", limitError);
    return NextResponse.json(
      { error: "Hindi pa naka-configure ang scan protection. Patakbuhin ang Supabase migration 0003_scan_rate_limit.sql." },
      { status: 503 },
    );
  }
  if (!scanAllowed) {
    return NextResponse.json(
      { error: "Naabot mo na ang limit na 3 pagsusuri sa loob ng 24 oras. Subukan muli kapag may lumang request nang lumampas sa 24 oras." },
      { status: 429 },
    );
  }

  const angleList = parsed.images.map((i) => i.angle).join(", ");
  const allergyContext = profile?.allergies?.trim()
    ? `Nabanggit ng gumagamit ang mga allergy o sangkap na iniiwasan: ${profile.allergies.trim()}. HUWAG irekomenda ang mga sangkap na ito o mga sangkap na karaniwang kaugnay nito. Banggitin kung kailangang tiyakin sa label ng produkto ang buong ingredient list.`
    : "Walang nakatalang allergy sa profile. Huwag ipagpalagay na walang allergy ang gumagamit; paalalahanan siyang suriin ang ingredient list at mag-patch test.";
  const userContent = [
    {
      type: "text" as const,
      text: `Suriin ang nakikitang balat ng mukha sa ${parsed.images.length} larawang ito (mga anggulo: ${angleList}). Gumawa ng organisadong ulat na ang lahat ng tekstong mababasa ng gumagamit ay nasa Filipino. ${allergyContext}`,
    },
    ...parsed.images.map((img) => ({
      type: "image_url" as const,
      image_url: { url: img.dataUrl, detail: "low" as const },
    })),
  ];

  try {
    const completion = await openai.chat.completions.create({
      model: OPENAI_MODEL,
      temperature: 0.2,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userContent as never },
      ],
      response_format: {
        type: "json_schema",
        json_schema: reportJsonSchema,
      },
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) throw new Error("Walang natanggap na resulta mula sa pagsusuri.");

    const report = JSON.parse(content);

    const { data: scan, error: scanError } = await supabase
      .from("scans")
      .insert({
        user_id: user.id,
        status: "completed",
        image_count: parsed.images.length,
      })
      .select("id")
      .single();

    if (scanError) throw scanError;

    const { data: savedReport, error: reportError } = await supabase
      .from("reports")
      .insert({
        scan_id: scan.id,
        user_id: user.id,
        summary: report.overall_summary ?? null,
        data: report,
        model: OPENAI_MODEL,
      })
      .select("id")
      .single();

    if (reportError) throw reportError;

    return NextResponse.json({
      scanId: scan.id,
      reportId: savedReport.id,
      report,
    });
  } catch (error) {
    console.error("analyze route error:", error);
    return NextResponse.json(
      { error: "Hindi nagtagumpay ang pagsusuri. Pakisubukan muli pagkalipas ng ilang sandali." },
      { status: 500 },
    );
  }
}
