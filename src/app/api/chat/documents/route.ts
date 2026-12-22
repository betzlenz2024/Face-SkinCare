import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadEntitlement } from "@/lib/plans";
import { MAX_PDF_BYTES, PdfError, extractPdf } from "@/lib/pdf";

export const runtime = "nodejs";
export const maxDuration = 60;

const FAILURE_COPY: Record<PdfError["reason"], { en: string; fil: string }> = {
  invalid: {
    en: "That file could not be read as a PDF. Try exporting it again.",
    fil: "Hindi mabasa ang file na iyon bilang PDF. I-export muli at subukan.",
  },
  too_many_pages: {
    en: "That PDF has too many pages. Send at most 60 pages at a time.",
    fil: "Sobra sa haba ang PDF na iyon. Hanggang 60 pahina lang kada send.",
  },
  no_text: {
    en: "No text was found in that PDF. Scanned pages need OCR first.",
    fil: "Walang text na nakita sa PDF na iyon. Kailangan muna ng OCR ang scanned na pahina.",
  },
};

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const admin = createAdminClient();
  const entitlement = await loadEntitlement(admin, user.id);
  if (!entitlement.flags.pdf) {
    return NextResponse.json(
      {
        error: "PDF analysis is not part of your plan.",
        message: "Ang PDF analysis ay hindi kasama sa plan mo.",
        code: "upgrade_required",
      },
      { status: 403 },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "missing file" }, { status: 400 });
  }

  if (file.size > MAX_PDF_BYTES) {
    return NextResponse.json(
      {
        error: "That PDF is larger than 10 MB.",
        message: "Lampas 10 MB ang PDF na iyon.",
        code: "too_large",
      },
      { status: 413 },
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const isPdf =
    bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // %PDF
  if (!isPdf) {
    return NextResponse.json(
      { error: FAILURE_COPY.invalid.en, message: FAILURE_COPY.invalid.fil, code: "invalid_pdf" },
      { status: 400 },
    );
  }

  let extracted;
  try {
    extracted = await extractPdf(bytes);
  } catch (error) {
    if (error instanceof PdfError) {
      const copy = FAILURE_COPY[error.reason];
      return NextResponse.json(
        { error: copy.en, message: copy.fil, code: error.reason },
        { status: 400 },
      );
    }
    console.error("pdf extraction error:", error);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }

  const filename = file.name.replace(/[^\w.\-() ]+/g, "_").slice(0, 200) || "document.pdf";

  const { data, error } = await supabase
    .from("chat_documents")
    .insert({
      user_id: user.id,
      filename,
      pages: extracted.pages,
      chars: extracted.chars,
      content: extracted.text,
    })
    .select("id, filename, pages, chars")
    .single();

  if (error || !data) {
    console.error("document insert error:", error);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }

  return NextResponse.json(
    { document: data, truncated: extracted.truncated },
    { status: 201 },
  );
}
