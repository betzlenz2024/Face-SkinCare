import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadEntitlement } from "@/lib/plans";
import { PdfError, extractPdf } from "@/lib/pdf";
import { ImageTextError, extractImageText, visionProvider } from "@/lib/ocr";
import { MAX_UPLOAD_BYTES, imageMime, sniffFile } from "@/lib/file-kind";
import { chunkPages } from "@/lib/chunks";

export const runtime = "nodejs";
export const maxDuration = 60;

const COPY = {
  invalid_pdf: {
    en: "That file could not be read as a PDF. Try exporting it again.",
    fil: "Hindi mabasa ang file na iyon bilang PDF. I-export muli at subukan.",
  },
  too_many_pages: {
    en: "That PDF has too many pages. Send at most 200 pages at a time.",
    fil: "Sobra sa haba ang PDF na iyon. Hanggang 200 pahina lang kada send.",
  },
  no_text: {
    en: "No text was found in that PDF. Scanned pages need OCR first — or send a screenshot instead.",
    fil: "Walang text na nakita sa PDF na iyon. Kailangan ng OCR ang scanned na pahina — o magpadala ng screenshot.",
  },
  invalid_file: {
    en: "Send a PDF or an image (PNG, JPG, WEBP).",
    fil: "Magpadala ng PDF o larawan (PNG, JPG, WEBP).",
  },
  heic: {
    en: "iPhone HEIC photos cannot be read here. Take a screenshot, or export the photo as JPG.",
    fil: "Hindi mabasa ang HEIC na litrato ng iPhone. Gumawa ng screenshot, o i-export ang litrato bilang JPG.",
  },
  too_large: {
    en: "That file is larger than 4 MB. Compress it, or send a smaller part.",
    fil: "Lampas 4 MB ang file na iyon. I-compress, o magpadala ng mas maliit na bahagi.",
  },
  image_unreadable: {
    en: "No readable text was found in that image. Try a clearer screenshot.",
    fil: "Walang mababasang text sa larawan na iyon. Subukan ang mas malinaw na screenshot.",
  },
  image_unavailable: {
    en: "Image reading is unavailable right now. Send the text, or upload a PDF.",
    fil: "Hindi magamit ang pagbasa ng larawan sa ngayon. Ipadala ang text, o mag-upload ng PDF.",
  },
} as const;

type CopyKey = keyof typeof COPY;

function fail(key: CopyKey, status: number) {
  const copy = COPY[key];
  return NextResponse.json({ error: copy.en, message: copy.fil, code: key }, { status });
}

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
        error: "File analysis is not part of your plan.",
        message: "Ang pagsusuri ng file ay hindi kasama sa plan mo.",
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

  if (file.size > MAX_UPLOAD_BYTES) return fail("too_large", 413);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffFile(bytes);
  if (kind === "heic") return fail("heic", 415);
  if (!kind) return fail("invalid_file", 400);

  // Kapag walang key sa kahit anong provider, walang magbabasa ng larawan.
  if (kind === "image" && !visionProvider()) {
    console.error("no vision provider configured: set OPENROUTER_API_KEY, OPENAI_API_KEY or GROQ_API_KEY");
    return fail("image_unavailable", 503);
  }

  let extracted: { text: string; chars: number; truncated: boolean; pages: number; pageTexts: string[] };
  try {
    if (kind === "pdf") {
      const pdf = await extractPdf(bytes);
      extracted = { ...pdf };
    } else {
      const image = await extractImageText(bytes, imageMime(bytes, file.type));
      extracted = {
        text: image.text,
        chars: image.text.length,
        truncated: image.truncated,
        pages: 0,
        pageTexts: [image.text],
      };
    }
  } catch (error) {
    if (error instanceof PdfError) {
      return fail(error.reason === "invalid" ? "invalid_pdf" : error.reason, 400);
    }
    if (error instanceof ImageTextError) {
      if (error.reason === "unreadable") return fail("image_unreadable", 400);
      console.error("vision provider call failed:", error.message);
      return fail("image_unavailable", 502);
    }
    console.error("document extraction error:", error);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }

  const fallbackName = kind === "pdf" ? "document.pdf" : "larawan.png";
  const filename = file.name.replace(/[^\w.\-() ]+/g, "_").slice(0, 200) || fallbackName;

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

  // Hinahati agad sa piraso na may tandang pahina: sa bawat tanong, ang
  // kaugnay na bahagi lang ang ipapadala, kaya nababasa ang buong file.
  const chunks = chunkPages(extracted.pageTexts);
  if (chunks.length) {
    const { error: chunkError } = await supabase.from("chat_document_chunks").insert(
      chunks.map((chunk) => ({
        document_id: data.id,
        user_id: user.id,
        idx: chunk.idx,
        page_from: chunk.pageFrom,
        page_to: chunk.pageTo,
        content: chunk.content,
        tokens: chunk.tokens,
      })),
    );
    // Kapag nabigo ito, buo pa rin ang `content` — mas mabagal lang ang pagbasa.
    if (chunkError) console.error("chunk insert error:", chunkError);
  }

  return NextResponse.json(
    { document: data, truncated: extracted.truncated, kind, chunks: chunks.length },
    { status: 201 },
  );
}
