import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadEntitlement } from "@/lib/plans";
import { PdfError, extractPdf } from "@/lib/pdf";
import {
  ImageTextError,
  MAX_OCR_OUTPUT_TOKENS,
  estimateVisionInputTokens,
  extractImageText,
  visionProvider,
} from "@/lib/ocr";
import { MAX_UPLOAD_BYTES, imageMime, sniffFile } from "@/lib/file-kind";
import { chunkPages } from "@/lib/chunks";
import { getChatProvider } from "@/lib/providers";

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
  if (!admin) {
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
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
  let originalImage: { bytes: Uint8Array; mime: string } | null = null;
  try {
    if (kind === "pdf") {
      const pdf = await extractPdf(bytes);
      extracted = { ...pdf };
    } else {
      originalImage = { bytes, mime: imageMime(bytes, file.type) };
      // Ang OCR ay totoong model call: ₱0.10 kada larawan. Dumaan sa
      // reserve/settle gaya ng chat, at kung mabigo, ibalik ang hold.
      const vision = visionProvider();
      const { data: rate } = vision
        ? await admin
            .from("model_rates")
            .select("id")
            .eq("provider", vision.name)
            .eq("model", vision.model)
            .order("version", { ascending: false })
            .limit(1)
            .maybeSingle()
        : { data: null };

      if (!vision || !rate) {
        console.error(
          "no verified rate for the vision model:",
          vision ? `${vision.name}/${vision.model}` : "no provider",
          "— patakbuhin ang migration 0050",
        );
        return NextResponse.json(
          {
            error: "Image reading is unavailable right now. Send the text, or upload a PDF.",
            message: "Hindi magamit ang pagbasa ng larawan sa ngayon. Ipadala ang text, o mag-upload ng PDF.",
            code: "no_vision_rate",
          },
          { status: 503 },
        );
      }

      await admin.rpc("reap_stale_reservations", { p_user_id: user.id });
      const reservation = (
        await admin.rpc("reserve_credits", {
          p_user_id: user.id,
          p_rate_id: rate.id,
          p_input_tokens: estimateVisionInputTokens(bytes, vision.name),
          p_max_output_tokens: MAX_OCR_OUTPUT_TOKENS,
          p_idempotency_key: randomUUID(),
        })
      ).data as { ok: boolean; reason?: string; usage_id?: string } | null;

      if (!reservation?.ok) {
        const insufficient = reservation?.reason === "insufficient_credits";
        return NextResponse.json(
          {
            error: insufficient ? "Not enough credits to read that image." : "Image reading is unavailable right now.",
            message: insufficient
              ? "Kulang ang credits mo para basahin ang larawan. Magpadala ng PDF, o magtanong muna."
              : "Hindi magamit ang pagbasa ng larawan sa ngayon. Ipadala ang text, o mag-upload ng PDF.",
            code: insufficient ? "insufficient_credits" : "image_unavailable",
          },
          { status: insufficient ? 402 : 503 },
        );
      }

      let image: Awaited<ReturnType<typeof extractImageText>>;
      try {
        image = await extractImageText(bytes, imageMime(bytes, file.type), fetch, {
          maxOutputTokens: MAX_OCR_OUTPUT_TOKENS,
        });
      } catch (error) {
        // Walang nabasa, walang babayaran.
        await admin.rpc("settle_credits", {
          p_usage_id: reservation.usage_id,
          p_actual_input_tokens: 0,
          p_actual_output_tokens: 0,
          p_provider_request_id: null,
          p_reasoning_tokens: 0,
        });
        throw error;
      }

      await admin.rpc("settle_credits", {
        p_usage_id: reservation.usage_id,
        p_actual_input_tokens: image.usage?.input ?? estimateVisionInputTokens(bytes),
        p_actual_output_tokens: image.usage?.output ?? 0,
        p_provider_request_id: null,
        p_reasoning_tokens: 0,
      });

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
      // Ang dahilan ay nasa log, hindi sa mukha ng estudyante.
      console.error("vision read failed:", error.reason, "·", error.detail ?? "walang detalye");
      return NextResponse.json(
        {
          error: "Image reading is unavailable right now. Send the text, or upload a PDF.",
          message: "Hindi magamit ang pagbasa ng larawan sa ngayon. Ipadala ang text, o mag-upload ng PDF.",
          code: error.reason === "no_key" ? "no_vision_key" : `vision_${error.reason}`,
          reason: error.reason,
        },
        { status: 502 },
      );
    }
    console.error("document extraction error:", error);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }

  const fallbackName = kind === "pdf" ? "document.pdf" : "larawan.png";
  const filename = file.name.replace(/[^\w.\-() ]+/g, "_").slice(0, 200) || fallbackName;
  let imagePath: string | null = null;

  if (originalImage) {
    const extByMime: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif",
    };
    imagePath = `${user.id}/${randomUUID()}.${extByMime[originalImage.mime] ?? "img"}`;
    const { error: storageError } = await admin.storage.from("chat-images").upload(imagePath, originalImage.bytes, {
      contentType: originalImage.mime,
      upsert: false,
    });
    if (storageError) {
      console.error("chat image storage upload error:", storageError);
      return NextResponse.json(
        {
          error: "The image was read but could not be saved for chat. Please try uploading it again.",
          message: "Nabasa ang larawan pero hindi ito naitabi para maipadala sa chat. Subukan itong i-upload muli.",
          code: "image_storage_unavailable",
        },
        { status: 503 },
      );
    }
  }

  const { data, error } = await supabase
    .from("chat_documents")
    .insert({
      user_id: user.id,
      filename,
      pages: extracted.pages,
      chars: extracted.chars,
      content: extracted.text,
      image_path: imagePath,
      image_mime: originalImage?.mime ?? null,
    })
    .select("id, filename, pages, chars")
    .single();

  if (error || !data) {
    console.error("document insert error:", error);
    if (imagePath) {
      const { error: cleanupError } = await admin.storage.from("chat-images").remove([imagePath]);
      if (cleanupError) console.error("orphan chat image cleanup error:", cleanupError);
    }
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

  let document: typeof data & {
    imageStatus?: { originalStored: boolean; modelSupportsImages: boolean | null };
  } = data;
  if (kind === "image") {
    let modelSupportsImages: boolean | null = null;
    try {
      modelSupportsImages = getChatProvider().supportsImages;
    } catch {
      // Keep the mode unknown when the chat provider cannot be resolved.
    }
    document = {
      ...data,
      imageStatus: { originalStored: Boolean(imagePath), modelSupportsImages },
    };
  }

  return NextResponse.json(
    { document, truncated: extracted.truncated, kind, chunks: chunks.length },
    { status: 201 },
  );
}
