import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getChatProvider } from "@/lib/providers";
import { OPENROUTER_ROUTING } from "@/lib/openrouter";
import { normalizeLanguage } from "@/lib/language";
import { getLanguage } from "@/lib/language-server";
import { estimateTokens, trimHistory } from "@/lib/tokens";
import { buildSystemPrompt, imageLimitNote } from "@/lib/chat-prompt";
import { loadEntitlement } from "@/lib/plans";
import {
  MAX_TOOL_ROUNDS,
  TOOL_DEFINITION_TOKENS,
  addUsage,
  billableOutput,
  checkUserMessage,
  documentContextAllowance,
  emptyTotals,
  planChat,
  type TokenTotals,
} from "@/lib/chat-budget";
import { encodeEvent, type ChatEvent } from "@/lib/sse";
import { ReplyAccumulator } from "@/lib/chat-stream";
import { CHAT_SEARCH_DAILY_LIMIT, chatHistoryCutoff, startOfManilaDay } from "@/lib/chat-limit";
import { braveConfigured, braveSearch } from "@/lib/brave-search";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { readCreditSummary } from "@/lib/credits";
import { DEFAULT_CONVERSATION_TITLE, conversationTitle, isUntitled } from "@/lib/conversations";
import { chunkPages, type Chunk } from "@/lib/chunks";
import { selectChunks } from "@/lib/chunk-search";
import { notesComplete, notesText } from "@/lib/full-read";
import { buildChatImageMessage } from "@/lib/chat-image";
import { imageDeliveryWarning, type ImageDeliveryIssue } from "@/lib/chat-image-status";

export const maxDuration = 60;

type ReserveResult = {
  ok: boolean;
  reason?: string;
  usage_id?: string;
  reserved_units?: number;
  cap_php_micros?: number;
  required_units?: number;
};

const bodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(40_000),
      }),
    )
    .min(1)
    .max(40),
  language: z.enum(["en", "fil"]).optional(),
  mode: z.enum(["standard", "extended"]).optional(),
  /** Stable para sa retry: parehong id, parehong reservation. */
  requestId: z.string().uuid().optional(),
  /** Kung wala, gumagawa ng bagong usapan ang server. */
  conversationId: z.string().uuid().optional(),
  /** PDF na nakalakip sa tanong; hanggang dalawa kada send. */
  documentIds: z.array(z.string().uuid()).max(2).optional(),
});

type Db = Awaited<ReturnType<typeof createClient>>;

const SEARCH_TOOL = {
  type: "function" as const,
  function: {
    name: "web_search",
    description:
      "Search the web for current, verifiable information: references, statistics, news, or where to read more. Use it when the answer depends on facts that may have changed. Do not use it for general explanations.",
    parameters: {
      type: "object" as const,
      properties: {
        query: {
          type: "string",
          description: "Short search query. Add 'Philippines' when the answer depends on local context.",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
};

type SearchOutcome =
  | { ok: true; query: string; results: { title: string; url: string; description: string }[]; remaining: number }
  | { ok: false; error: string; limit_reached?: boolean };

/** Kinuha ang isang search slot bago mag-search; ibinabalik kung nabigo. */
async function runWebSearch(supabase: Db, rawQuery: string): Promise<SearchOutcome> {
  const query = rawQuery.trim().slice(0, 200);
  if (!query) return { ok: false, error: "empty query" };

  const { data: claim, error: claimError } = await supabase.rpc("claim_web_search");
  if (claimError) {
    console.error("web search claim error:", claimError);
    return { ok: false, error: "search is not available right now" };
  }

  const slot = claim as { ok?: boolean; id?: number; remaining?: number } | null;
  if (!slot?.ok) return { ok: false, error: "daily search limit reached", limit_reached: true };

  try {
    const results = await braveSearch(query);
    return { ok: true, query, results, remaining: slot.remaining ?? 0 };
  } catch (error) {
    console.error("brave search error:", error);
    // Ibalik ang slot para hindi masayang ang quota sa failed search.
    if (slot.id) await supabase.from("search_usage").delete().eq("id", slot.id);
    return { ok: false, error: "search failed, answer without it" };
  }
}

/** 4xx na sagot ng provider bago ito mag-bill; 5xx at timeout ay hindi tiyak. */
function failedBeforeCharge(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" && status >= 400 && status < 500 && status !== 408 && status !== 429;
}

export async function POST(request: Request) {
  const savedLanguage = await getLanguage();
  const savedEnglish = savedLanguage === "en";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: savedEnglish ? "You are not authorized to access this." : "Hindi awtorisado ang pag-access" },
      { status: 401 },
    );
  }

  let parsed;
  try {
    parsed = bodySchema.parse(await request.json());
  } catch {
    return NextResponse.json(
      { error: savedEnglish ? "The request is invalid." : "Hindi wastong laman ng kahilingan" },
      { status: 400 },
    );
  }

  const language = normalizeLanguage(parsed.language ?? savedLanguage);
  const english = language === "en";
  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: english ? "The assistant is not configured right now." : "Hindi pa naka-configure ang katulong sa ngayon." },
      { status: 503 },
    );
  }

  let provider;
  try {
    provider = getChatProvider();
  } catch (error) {
    console.error("chat model configuration error:", error);
    // Ang admin ang nag-aayos nito, kaya siya lang ang nakakakita ng dahilan —
    // kung hindi, generic na pangungusap lang ang makikita at walang susunod.
    const { data: isAdmin } = await supabase.rpc("is_admin");
    const detail = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      {
        error:
          (english
            ? "The AI assistant is not configured right now."
            : "Hindi pa naka-configure ang katulong na AI sa ngayon.") +
          (isAdmin === true ? ` — ${detail}` : ""),
      },
      { status: 500 },
    );
  }

  const entitlement = await loadEntitlement(admin, user.id);
  const flags = entitlement.flags;

  const { data: paused } = await admin
    .from("platform_settings")
    .select("value")
    .eq("key", "ai_paused")
    .maybeSingle();
  if (paused?.value === true) {
    return NextResponse.json(
      {
        error: english
          ? "The assistant is paused while an admin reviews usage. Please try again later."
          : "Naka-pause ang katulong habang nire-review ng admin ang usage. Subukan ulit mamaya.",
        code: "ai_paused",
      },
      { status: 503 },
    );
  }

  // Ang extended (report) mode ay sinusuri sa server, hindi lang sa UI.
  const mode = parsed.mode ?? "standard";
  if (mode === "extended" && !flags.report) {
    return NextResponse.json(
      {
        error: english
          ? "Long-form report mode is part of Student Pro. Upgrade to use it."
          : "Ang long-form report mode ay para sa Student Pro. Mag-upgrade para magamit.",
        code: "upgrade_required",
      },
      { status: 403 },
    );
  }

  // Ang character limit ay para sa bagong mensahe ng user lang — hindi sa
  // lumang sagot ng assistant.
  const lastUser = [...parsed.messages].reverse().find((message) => message.role === "user");
  if (!lastUser) {
    return NextResponse.json(
      { error: english ? "The request is invalid." : "Hindi wastong laman ng kahilingan" },
      { status: 400 },
    );
  }
  const messageCheck = checkUserMessage(lastUser.content, flags.max_chars);
  if (!messageCheck.ok) {
    return NextResponse.json(
      {
        error: english
          ? `Your message is ${messageCheck.length.toLocaleString()} characters. The limit for your plan is ${messageCheck.maxChars.toLocaleString()}.`
          : `${messageCheck.length.toLocaleString()} characters ang mensahe mo. Ang limit para sa plan mo ay ${messageCheck.maxChars.toLocaleString()}.`,
        code: "message_too_long",
        maxChars: messageCheck.maxChars,
      },
      { status: 413 },
    );
  }

  if (flags.daily_chat_limit !== null) {
    const { data: usedToday, error: usedError } = await admin.rpc("chat_requests_today", {
      p_user_id: user.id,
    });
    if (usedError) console.error("chat_requests_today error:", usedError);
    if (typeof usedToday === "number" && usedToday >= flags.daily_chat_limit) {
      return NextResponse.json(
        {
          error: english
            ? `Your plan allows ${flags.daily_chat_limit} chat requests per day. Upgrade for more, or continue tomorrow.`
            : `${flags.daily_chat_limit} chat request kada araw ang plan mo. Mag-upgrade para sa mas marami, o magpatuloy bukas.`,
          code: "daily_limit_reached",
          limit: flags.daily_chat_limit,
        },
        { status: 429 },
      );
    }
  }

  const { count: searchesUsed, error: searchQuotaError } = await supabase
    .from("search_usage")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .gte("created_at", startOfManilaDay());

  if (searchQuotaError) console.error("search quota lookup error:", searchQuotaError);

  // Fail closed: kung hindi mabasa ang quota, huwag hayaang mag-search.
  const searchesLeft = searchQuotaError
    ? 0
    : Math.max(0, CHAT_SEARCH_DAILY_LIMIT - (searchesUsed ?? 0));
  const canSearch = searchesLeft > 0 && braveConfigured();

  const searchLimitNote =
    !searchQuotaError && searchesLeft === 0
      ? `\n\nNote for you: the user has used all ${CHAT_SEARCH_DAILY_LIMIT} web searches for today. If they ask for something that needs a current source, tell them in their own language that they reached today's search limit, but that you can still explain from what you know. Do not promise a search.`
      : "";

  const { data: rate } = await admin
    .from("model_rates")
    .select("id")
    .eq("provider", provider.name)
    .eq("model", provider.model)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!rate) {
    return NextResponse.json(
      { error: english ? "The assistant is not configured right now." : "Hindi pa naka-configure ang katulong sa ngayon." },
      { status: 503 },
    );
  }

  // Isang trial kada account; wala nang mangyayari pagkatapos ng una.
  await admin.rpc("grant_trial_for", { p_user_id: user.id });

  // Sa extended mode lang pinapayagan ang mahabang report na may tables.
  const modeNote =
    mode === "extended"
      ? "\n\nLong-form mode: the user asked for a full report. Use a short heading, numbered sections, bullet lists and tables where they make the answer easier to read. These override the brevity and no-table rules above. Write as much as the output limit allows, and finish cleanly at the end of a section."
      : "";

  const system =
    buildSystemPrompt(language) + modeNote + searchLimitNote + imageLimitNote(flags.images_per_period);
  const systemTokens = estimateTokens(system);
  const budget = planChat({
    flags,
    systemTokens,
    providerContextWindow: provider.contextWindow,
    providerInputBudget: provider.inputBudgetTokens,
    providerMaxOutput: provider.maxOutputTokens,
    canSearch,
  });

  // Ang PDF ay kasama sa bawat tanong ng usapan, kaya kasama rin ito sa
  // budget at sa reservation — hindi libre ang muling pagbasa nito.
  const documentIds = parsed.documentIds ?? [];
  if (documentIds.length > 0 && !flags.pdf) {
    return NextResponse.json(
      {
        error: english
          ? "PDF analysis is not part of your plan."
          : "Ang PDF analysis ay hindi kasama sa plan mo.",
        code: "upgrade_required",
      },
      { status: 403 },
    );
  }

  const [{ data: documentRows, error: documentError }, { data: chunkRows }] = await Promise.all([
    documentIds.length
      ? supabase
          .from("chat_documents")
          .select("id, filename, pages, content, image_path, image_mime")
          .in("id", documentIds)
          .eq("user_id", user.id)
      : Promise.resolve({ data: [] as Record<string, unknown>[], error: null }),
    documentIds.length
      ? supabase
          .from("chat_document_chunks")
          .select("document_id, idx, page_from, page_to, content, tokens, note")
          .in("document_id", documentIds)
          .order("idx", { ascending: true })
      : Promise.resolve({ data: [] as Record<string, unknown>[], error: null }),
  ]);

  if (documentIds.length && (documentError || (documentRows ?? []).length !== new Set(documentIds).size)) {
    console.error("chat attachment lookup error:", documentError ?? "requested attachment not found");
    return NextResponse.json(
      {
        error: english
          ? "I couldn't load the attached file, so I haven't sent your question without it. Please try again; if this keeps happening, ask the administrator to apply database migration 0054."
          : "Hindi ko ma-load ang kalakip na file, kaya hindi ko ipinadala ang tanong mo nang wala ito. Subukan ulit; kung maulit, ipalapat sa administrator ang database migration 0054.",
        code: "attachment_unavailable",
      },
      { status: 503 },
    );
  }

  const chunksByDocument = new Map<string, Chunk[]>();
  for (const row of chunkRows ?? []) {
    const list = chunksByDocument.get(row.document_id as string) ?? [];
    list.push({
      idx: row.idx as number,
      pageFrom: row.page_from as number,
      pageTo: row.page_to as number,
      content: row.content as string,
      tokens: row.tokens as number,
      note: (row.note as string | null) ?? null,
    });
    chunksByDocument.set(row.document_id as string, list);
  }

  const loadedDocuments = (documentRows ?? []).map((document) => {
    const stored = chunksByDocument.get(document.id as string) ?? [];
    return {
      id: document.id as string,
      filename: document.filename as string,
      pages: document.pages as number,
      imagePath: (document.image_path as string | null) ?? null,
      imageMime: (document.image_mime as string | null) ?? null,
      // Lumang upload na walang chunk: hatiin ngayon sa memorya, walang
      // kailangang i-migrate na data.
      chunks: stored.length ? stored : chunkPages([document.content as string]),
    };
  });

  // Unahin ang kasalukuyang tanong at ang file/image; old conversation turns
  // ang puputulin sa ibaba kung kailangan ng dagdag na context space.
  const documentAllowance = documentContextAllowance(budget.historyBudget, lastUser.content);

  let left = documentAllowance;
  let documentTokens = 0;
  let trimmedDocuments = false;
  const pagesRead: string[] = [];
  const droppedDocuments: string[] = [];
  const imageDeliveryIssues: { filename: string; issue: ImageDeliveryIssue }[] = [];
  const documentMessages: ChatCompletionMessageParam[] = [];

  for (const document of loadedDocuments) {
    if (document.pages === 0) {
      if (!document.imagePath || !document.imageMime) {
        imageDeliveryIssues.push({ filename: document.filename, issue: "original_missing" });
      }
      if (!provider.supportsImages) {
        imageDeliveryIssues.push({ filename: document.filename, issue: "model_unsupported" });
      }
    }

    if (document.imagePath && document.imageMime && provider.supportsImages) {
      const { data: imageFile, error: imageError } = await admin.storage
        .from("chat-images")
        .download(document.imagePath);
      if (imageError || !imageFile) {
        console.error("chat image download error:", document.id, imageError);
        imageDeliveryIssues.push({ filename: document.filename, issue: "storage_unavailable" });
      } else {
        const bytes = new Uint8Array(await imageFile.arrayBuffer());
        const built = buildChatImageMessage(document.filename, bytes, document.imageMime);
        const messageTokens = built.tokens;
        if (messageTokens <= left) {
          left -= messageTokens;
          documentTokens += messageTokens;
          documentMessages.push(built.message);
          continue;
        }
        // Huwag palitan ng OCR ang mismong image kapag kulang ang context:
        // ipaalam sa user na hindi ito naipadala sa model.
        droppedDocuments.push(document.filename);
        continue;
      }
    }

    // Kumpleto na ang note ng lahat ng pahina ("basahin ang buong file"):
    // iyon ang gamitin, dahil may buong saklaw ito at mas mura sa tokens.
    if (notesComplete(document.chunks)) {
      const notes = notesText(document.chunks);
      const messageContent = `[Attached file: ${document.filename} (whole file, ${document.pages} pages, one note per page)]\n\n${notes}`;
      const messageTokens = estimateTokens(messageContent) + 4;
      if (messageTokens <= left) {
        left -= messageTokens;
        documentTokens += messageTokens;
        documentMessages.push({
          role: "user" as const,
          content: messageContent,
        });
        continue;
      }
    }

    const picked = selectChunks(document.chunks, lastUser.content, left);
    if (!picked.chunks.length) {
      // Walang naipasa — sabihin ito nang totoo, huwag ipagpalagay na may nabasa.
      droppedDocuments.push(document.filename);
      continue;
    }

    if (picked.trimmed) trimmedDocuments = true;

    const from = Math.min(...picked.chunks.map((chunk) => chunk.pageFrom));
    const to = Math.max(...picked.chunks.map((chunk) => chunk.pageTo));
    const where = document.pages > 0 ? `pages ${from}-${to} of ${document.pages}` : "image";
    if (picked.trimmed) pagesRead.push(document.pages > 0 ? `${from}-${to}` : document.filename);

    // Malinaw sa modelo kung ano ito: hindi siya "nakakakita" ng larawan, pero
    // binasa na ito ng app at narito ang laman.
    const heading =
      document.pages > 0
        ? `[Attached file: ${document.filename} (${where})]`
        : `[Attached image: ${document.filename} — the app already read this image. Its text and description follow.]`;

    const messageContent = `${heading}\n\n${picked.chunks.map((chunk) => chunk.content).join("\n\n")}`;
    const messageTokens = estimateTokens(messageContent) + 4;
    left -= messageTokens;
    documentTokens += messageTokens;
    documentMessages.push({
      role: "user" as const,
      content: messageContent,
    });
  }

  const { messages: history } = trimHistory(
    parsed.messages,
    Math.max(0, budget.historyBudget - documentTokens),
  );

  const messages: ChatCompletionMessageParam[] = [
    { role: "system", content: system },
    ...documentMessages,
    ...history,
  ];

  const reservedInput =
    systemTokens +
    documentTokens +
    history.reduce((total, message) => total + estimateTokens(message.content) + 4, 0) +
    (canSearch ? TOOL_DEFINITION_TOKENS : 0);

  // Kung may naiwang reservation mula sa pinatay na request (timeout,
  // disconnect, deploy), ibalik ito bago magbilang ng in-flight.
  await admin.rpc("reap_stale_reservations", { p_user_id: user.id });

  const idempotencyKey = parsed.requestId ?? randomUUID();
  const reservation = (
    await admin.rpc("reserve_credits", {
      p_user_id: user.id,
      p_rate_id: rate.id,
      p_input_tokens: reservedInput,
      p_max_output_tokens: budget.maxOutputTokens,
      p_idempotency_key: idempotencyKey,
    })
  ).data as ReserveResult | null;

  if (!reservation?.ok) {
    const reason = reservation?.reason ?? "unavailable";
    if (reason === "insufficient_credits") {
      return NextResponse.json(
        {
          error: english
            ? "You do not have enough credits for this request. Upgrade your plan to keep going."
            : "Kulang ang credits mo para sa request na ito. Mag-upgrade ng plan para makapagpatuloy.",
          code: "insufficient_credits",
          required: reservation?.required_units ?? null,
        },
        { status: 402 },
      );
    }
    if (reason === "too_many_in_flight") {
      return NextResponse.json(
        {
          error: english
            ? "An earlier answer is still marked as running. If it is not, it clears automatically within 10 minutes — then try again."
            : "May naunang sagot na naka-mark pa ring tumatakbo. Kung wala na, kusang mabubura ito sa loob ng 10 minuto — tapos subukan ulit.",
          code: "too_many_in_flight",
        },
        { status: 429 },
      );
    }
    console.error("reservation refused:", reason);
    return NextResponse.json(
      { error: english ? "The assistant cannot accept requests right now." : "Hindi tumatanggap ng request ang katulong sa ngayon." },
      { status: 503 },
    );
  }

  // Saan ise-save ang usapan. Kung wala pang usapan ang client (bagong chat),
  // dito ito ginagawa — isang request lang, walang extra round trip.
  let conversationId = parsed.conversationId ?? null;
  let savedTitle: string | null = null;
  let conversationCreated = false;

  if (conversationId) {
    const { data: existing } = await supabase
      .from("chat_conversations")
      .select("id, title")
      .eq("id", conversationId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (existing) savedTitle = existing.title;
    else conversationId = null;
  }

  if (!conversationId) {
    const { data: created, error: createError } = await supabase
      .from("chat_conversations")
      .insert({ user_id: user.id, title: DEFAULT_CONVERSATION_TITLE })
      .select("id, title")
      .single();
    if (createError || !created) {
      // Hindi dapat masira ang sagot dahil lang hindi maitala ang usapan.
      console.error("conversation create error:", createError);
    } else {
      conversationId = created.id;
      savedTitle = created.title;
      conversationCreated = true;
    }
  }

  // Ang unang tanong ang nagiging pamagat — agad, bago pa ang sagot. Kapag
  // itinigil ng user ang sagot, may pangalan pa rin ang usapan. Kapag
  // pinangalanan na ng user, hindi na ito ginagalaw.
  if (conversationId && isUntitled(savedTitle)) {
    savedTitle = conversationTitle(lastUser.content);
    const { error: titleError } = await supabase
      .from("chat_conversations")
      .update({ title: savedTitle })
      .eq("id", conversationId);
    if (titleError) console.error("conversation title error:", titleError);
  }

  // Ikabit ang PDF sa usapan para makita pa rin ito kapag binuksan muli ang
  // thread. Kung may sariling usapan na ang PDF, hindi ito inililipat.
  if (conversationId && loadedDocuments.length > 0) {
    const { error: attachError } = await supabase
      .from("chat_documents")
      .update({ conversation_id: conversationId })
      .in(
        "id",
        loadedDocuments.map((document) => document.id),
      )
      .is("conversation_id", null);
    if (attachError) console.error("document attach error:", attachError);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (event: ChatEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(encodeEvent(event)));
        } catch {
          // Iniwan na ng client ang stream; tapusin nang tahimik.
          closed = true;
        }
      };
      const close = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };

      let aborted = false;
      request.signal.addEventListener("abort", () => {
        aborted = true;
      });

      if (droppedDocuments.length) {
        send({
          type: "notice",
          kind: "limit",
          message: english
            ? `${droppedDocuments.join(", ")} was not attached — there was no room left for it in this answer. Ask a shorter question, or one page at a time.`
            : `Hindi naipadala ang ${droppedDocuments.join(", ")} — wala nang natirang espasyo para rito sa sagot na ito. Magtanong nang mas maikli, o isang pahina lang kada tanong.`,
        });
      }

      for (const { filename, issue } of imageDeliveryIssues) {
        send({
          type: "notice",
          kind: "limit",
          message: imageDeliveryWarning(filename, issue, language),
        });
      }

      if (trimmedDocuments) {
        const where = pagesRead.join(", ");
        send({
          type: "notice",
          kind: "limit",
          message: english
            ? `Long file, so only the most relevant part was read${where ? ` (${where})` : ""}. Ask about another section to read that part too.`
            : `Mahaba ang file, kaya ang pinaka-kaugnay na bahagi lang ang nabasa${where ? ` (${where})` : ""}. Magtanong tungkol sa ibang seksyon para mabasa rin iyon.`,
        });
      }

      let callsStarted = 0;
      let totals: TokenTotals = emptyTotals();
      let lastRequestId: string | null = null;
      let searchesDone = 0;
      let reply = "";
      let truncated = false;

      try {
        for (let round = 0; ; round++) {
          const withTools = canSearch && round < MAX_TOOL_ROUNDS;
          callsStarted += 1;

          // Walang auto-fallback sa mas mahal na modelo sa OpenRouter.
          const requestBody = {
            model: provider.model,
            temperature: 0.4,
            messages,
            max_tokens: budget.maxOutputTokens,
            stream: true as const,
            stream_options: { include_usage: true },
            ...(withTools ? { tools: [SEARCH_TOOL], tool_choice: "auto" as const } : {}),
            ...(provider.name === "openrouter" ? { provider: OPENROUTER_ROUTING } : {}),
            // Deep reasoning: Pro lang, at sa extended mode lang.
            ...(provider.name === "openrouter" && flags.reasoning && mode === "extended"
              ? { reasoning: { enabled: true } }
              : {}),
          };

          const completion = await provider.client.chat.completions.create(requestBody);

          const accumulator = new ReplyAccumulator();
          for await (const chunk of completion) {
            if (aborted) break;
            const text = accumulator.push(chunk);
            if (text) send({ type: "delta", text });
          }

          if (accumulator.lastId) lastRequestId = accumulator.lastId;

          // Kung walang usage ang provider (o naputol ang stream), tantiyahin
          // ang output mula sa haba ng na-generate — hindi ito libre.
          totals = addUsage(
            totals,
            accumulator.usage as never,
            reservedInput,
            estimateTokens(accumulator.text),
          );
          reply += accumulator.text;
          if (accumulator.finish === "length") truncated = true;

          if (aborted || !accumulator.hasToolCalls) break;

          // Isang billable request ang bawat tool round; kasama lahat sa totals.
          const toolCalls = accumulator.toolCalls.map((call, index) => ({
            id: call.id ?? `call_${round}_${index}`,
            type: "function" as const,
            function: { name: call.name ?? "web_search", arguments: call.arguments || "{}" },
          }));

          messages.push({
            role: "assistant",
            content: accumulator.text || null,
            tool_calls: toolCalls,
          });

          for (const call of toolCalls) {
            let query = "";
            try {
              query = String((JSON.parse(call.function.arguments) as { query?: unknown }).query ?? "");
            } catch {
              query = "";
            }
            const outcome = await runWebSearch(supabase, query);
            if (outcome.ok) searchesDone += 1;
            messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(outcome) });
          }
        }

        if (!reply.trim()) {
          reply = english
            ? "Sorry, I couldn't generate a response. Please try again."
            : "Pasensya, hindi ako nakasagot. Subukan ulit.";
          send({ type: "delta", text: reply });
        }

        const outputTokens = billableOutput(totals);
        // Kapag iniulat ng provider ang totoong gastos (OpenRouter), iyon ang
        // sinisingil. Kasama ang lahat ng model call sa request na ito.
        const reportedMicros = totals.usdMicros;

        const billed = (
          reportedMicros === null
            ? await admin.rpc("settle_credits", {
                p_usage_id: reservation.usage_id,
                p_actual_input_tokens: totals.input,
                p_actual_output_tokens: totals.output,
                p_provider_request_id: lastRequestId,
                p_reasoning_tokens: totals.reasoning,
              })
            : await admin.rpc("settle_credits_usd", {
                p_usage_id: reservation.usage_id,
                p_usd_micros: reportedMicros,
                p_input_tokens: totals.input,
                p_output_tokens: outputTokens,
                p_calls: Math.max(1, totals.calls),
                p_provider_request_id: lastRequestId,
                p_source: "provider_reported",
                p_reasoning_tokens: totals.reasoning,
              })
        ).data as { actual_units?: number; variance_units?: number } | null;

        const summary = await readCreditSummary(supabase);

        if (!aborted) {
          await supabase.from("chat_messages").insert([
            { user_id: user.id, role: "user", content: lastUser.content, conversation_id: conversationId },
            { user_id: user.id, role: "assistant", content: reply, conversation_id: conversationId },
          ]);

          // 30 araw lang ang itinatago. Isinasabay sa aktibong user para
          // hindi kailangan ng cron job.
          const { error: pruneError } = await supabase
            .from("chat_messages")
            .delete()
            .eq("user_id", user.id)
            .lt("created_at", chatHistoryCutoff());
          if (pruneError) console.error("chat history prune error:", pruneError);
        } else if (conversationCreated && conversationId) {
          // Iniwan ng user bago may naitala: huwag mag-iwan ng bakanteng thread.
          await supabase.from("chat_conversations").delete().eq("id", conversationId);
        }

        send({
          type: "done",
          truncated,
          outputLimit: budget.maxOutputTokens,
          credits: {
            reserved: reservation.reserved_units ?? null,
            charged: billed?.actual_units ?? null,
            variance: billed?.variance_units ?? 0,
            available: summary?.available ?? null,
            plan_code: summary?.plan_code ?? null,
            is_trial: summary?.is_trial ?? false,
          },
          usage: {
            input_tokens: totals.input,
            output_tokens: totals.output,
            reasoning_tokens: totals.reasoning,
            calls: totals.calls,
          },
          searchRemaining: Math.max(0, searchesLeft - searchesDone),
          conversationId,
          conversationTitle: savedTitle,
        });
      } catch (error) {
        console.error("chat route error:", error);

        // Kung hindi pa nakarating sa provider, walang gastos: ibalik ang
        // hold. Kung nakarating na at hindi tiyak ang usage, huwag ipagpalagay
        // na libre.
        if (callsStarted === 0 || failedBeforeCharge(error)) {
          await admin.rpc("release_credits", {
            p_usage_id: reservation.usage_id,
            p_reason: "provider_error",
          });
        } else {
          await admin.rpc("mark_usage_unknown", {
            p_usage_id: reservation.usage_id,
            p_reason: "provider_error_after_call",
          });
        }

        if (conversationCreated && conversationId) {
          await supabase.from("chat_conversations").delete().eq("id", conversationId);
        }

        send({
          type: "error",
          message: english
            ? "The assistant is unavailable right now. Please try again."
            : "Hindi available ang katulong sa ngayon. Pakisubukan muli.",
        });
      } finally {
        close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      // Huwag i-buffer ng proxy: kung hindi, isang bugso lang ang dating.
      "X-Accel-Buffering": "no",
    },
  });
}
