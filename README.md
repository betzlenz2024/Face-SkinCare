# Student AI

**An affordable AI study assistant for Filipino students.**

Student AI answers homework questions, explains lessons step by step, helps with
essays and code, and generates images for schoolwork. Usage is paid in credits
so that API spending stays predictable: every request reserves its maximum cost
before it is sent, and the actual cost is settled afterwards.

The app was previously SkinSight AI (facial skin analysis). The skincare domain
has been removed; historical data and payment records were preserved.

## Features

- **Accounts** — email/password signup and login through Supabase Auth, protected
  routes, session handling.
- **AI chat** — server-side chat with web search and Markdown rendering. The
  plan's character limit, input-token budget and output-token cap are enforced
  in `/api/chat` and passed to the provider as `max_tokens`; the frontend only
  displays them.
- **Image generation** — one image at a time, charged in credits before the
  request is sent. It lives on `/create`, not in the chat: the chat prompt tells
  the assistant to hand the user a prompt for Create and never to recommend an
  outside generator. A plan with `images_per_period = 0` gets a note pointing at
  `/buy` instead of a promise.
- **Credits** — a ledger with lots, holds, settlement and expiry. One credit
  represents at most PHP 0.10 of budgeted provider cost.
- **GCash payments** — manual review: choose a plan, upload the receipt, enter
  the reference, admin approves, then the plan activates.
- **Admin dashboard** — orders, receipt review, and finance (revenue by plan,
  actual provider spend, variance, outstanding credits).

## Plans

| Plan | Price | Credits | Validity | Message chars | Input tokens | Output tokens |
|---|---:|---:|---|---:|---:|---:|
| Free Trial | ₱0 | 30 | 7 days | 32,000 | 65,536 | 8,192 |
| Student Basic | ₱49 | 150 | 30 days | 32,000 | 65,536 | 8,192 |
| Student Plus | ₱99 | 300 | 30 days | 32,000 | 65,536 | 8,192 |
| Student Pro | ₱399 | 1,200 | 30 days | 32,000 | 65,536 | 8,192 |

Trial is 30 credits with no daily cap — they can all be spent in one day — and
one image for the whole trial.
Long-form report mode and HD images are Pro features. File analysis — a PDF or
a screenshot — is available on every plan, including the free trial.

Limits live in `plan_versions.feature_flags` and are enforced by the server, not
by hidden UI. `plan_versions` is append-only: new prices are new versions, so
existing subscribers keep the terms they bought.

**Credits are the real limit.** Every request reserves credits before the
provider is called and returns the unused part, so a plan's exposure is its
credit balance — not the length of one answer. That is why every plan gets the
same allowance (`0041`):

| Allowance | Trial · Basic · Plus · Pro |
|---|---:|
| Message characters | 32,000 |
| Input tokens | 65,536 (provider budget: 64,000) |
| Output tokens | 8,192 (~6,000 words) |
| Report mode (headings, tables) | ✅ |
| Deep reasoning | Pro only |
| HD images | Pro only |
| Credits | 30 / 150 / 300 | 1,200 |

What still differs is anti-abuse pacing, not capability: the trial has a daily
request cap (10) and one image per period.

| Check | Where |
|---|---|
| Message characters | `checkUserMessage()` on the newest user message only |
| Total input tokens | `planChat()` — system prompt + tool schema + history + messages |
| Output tokens | `max_tokens` on every provider call |
| Daily chat requests (trial) | `chat_requests_today()` before reserving |
| Report mode, HD images, reasoning | `flags.report` / `flags.image_quality` / `flags.reasoning` |
| Images per period (trial) | `images_used()` in `/api/images` |

Historical assistant replies are never checked against the character limit —
only the message the user is sending now.

## Credit model

```
budgeted PHP = provider USD cost × exchange rate × (1 + 0.25 safety allowance)
credits      = max(1, ceil(budgeted PHP / ₱0.10))
```

- The maximum cost is reserved **before** the provider is called.
- Settlement uses the provider's reported `usage.cost` when available, otherwise
  a conservative token estimate. Costs of every model call in a request (tool
  rounds included) are summed, and reasoning tokens are billed as output.
- Unused reservation is released. A balance can never go negative.
- If a verified cost exceeds its reservation, the variance is recorded, the AI is
  paused, and an admin must clear `platform_settings.ai_paused`.
- If usage cannot be determined, the request stays `unknown` and is **not**
  treated as free.

### Conversations

Each chat is its own thread (`chat_conversations`, `0043`). A new chat is only
written to the database when the first answer is saved, and the first question
becomes the title (60 characters, cut at a word boundary). Deleting a thread
cascades to its messages. Messages from before `0043` were folded into one
thread titled "Mga dating usapan" so nothing disappears.

`GET/POST /api/chat/conversations` list and create; `GET/PATCH/DELETE
/api/chat/conversations/:id` load, rename and delete. All of it runs under RLS,
and the insert policy on `chat_messages` refuses a `conversation_id` that
belongs to someone else.

### Prices

One source: `plan_versions` (latest version per code). The homepage and
`/buy` both read it through `readPlanCatalog()`, so they cannot disagree.
`FALLBACK_PLANS` in `src/lib/plan-catalog.ts` is only used when the read fails,
and a test asserts it matches the latest migration — a price in code without a
migration would advertise an amount that `/api/orders` never charges.

A subscription keeps the price and credits of the version it bought. `/buy`
shows that plan in its own card so the older amount does not look like a bug.

### File analysis

Attach a file in the composer (`POST /api/chat/documents`, multipart): a PDF or
an image. Text is extracted server-side and stored in `chat_documents` — the
file itself is not kept. Every later turn of that conversation re-sends the
text, so follow-up questions work, and deleting the chat or the account deletes
it too.

| Input | How the text is read |
|---|---|
| PDF | `unpdf`, text layer only |
| PNG / JPG / WEBP / GIF | A vision model from whichever key exists: `OPENROUTER_API_KEY` (`google/gemini-2.5-flash`), then `OPENAI_API_KEY` (`gpt-4o-mini`), then `GROQ_API_KEY` (`qwen/qwen3.8-27b` — Scout still answers text on Groq but no longer accepts images) |
| HEIC (iPhone photo) | Rejected with a clear message — take a screenshot or export as JPG |
| Anything else | Rejected before extraction |

| Limit | Value | Why |
|---|---|---|
| File size | 4 MB | Vercel rejects a larger request body before it reaches us |
| Pages | 200 | Extraction time inside the 60s function limit |
| Stored text | 2,000,000 chars | Storage only; what is sent per turn is much smaller |
| Scanned PDFs | Rejected | No text layer — send a screenshot instead |
| Images with no text | Rejected | Nothing to send to the model |
| Reading an image | Charged | A vision call costs real money (~₱0.10); settled from its tokens. A failure costs nothing |

### Chunks and retrieval

A 600-page book is 120,000 tokens — more than the 64,000-token input budget.
Sending the whole thing would either fail or be cut after the first half.

So the text is split on upload into ~700-token chunks (`0047`), each carrying
its page range. Every question scores the chunks with BM25 — keyword overlap,
no embeddings, no extra provider call — and sends the best ones that fit.

```
200 pages → ~140 chunks → score against the question → pages 41–46 → 8k tokens
```

| Property | Effect |
|---|---|
| Same budget per turn | A long file is no longer truncated at the front |
| Fewer tokens | A 30k selection costs less than a 64k dump |
| Page labels | The model can cite "pahina 41–46" |
| Local scoring | No embedding cost, no second provider |
| No keyword match | Falls back to the start of the file |

Uploads from before `0047` have no chunks; they are split in memory on first
use, so nothing needs backfilling.

The chosen chunks are part of the reservation, so a long attachment costs
credits — it is not free context.

### When image reading says "unavailable"

Three things must all be true: a key, a verified rate, and a provider that
answers. The student sees one sentence either way, so the owner needs the
detail:

```
GET /api/chat/documents/vision-check        # config only, free
GET /api/chat/documents/vision-check?probe=1  # + one tiny paid call
```

Admin only (`is_admin()`). It reports which keys exist, whether each provider
has a rate row in `model_rates`, and — with `probe` — the real answer from the
provider. A 1×1 image returning `unreadable` means the pipeline works.

The upload itself logs `vision read failed: <reason> · <provider, status, body>`
so Vercel logs name the cause: `no_key`, `auth`, `model`, `quota`,
`rate_limit`, `upstream`, `network`. A failure in the first provider falls
through to the next one that has a key.

### When chat says "The AI assistant is not configured right now"

That sentence means `getChatProvider()` threw — no provider could be resolved.
It is never about credits, the plan, or the database. Three causes:

| Cause | What to check |
|---|---|
| No key at all | `OPENROUTER_API_KEY`, `OPENAI_API_KEY`, `GROQ_API_KEY`, `ANTSEED_API_KEY` |
| `CHAT_PROVIDER` names a provider without a usable key | A forced provider with no key leaves nothing to fall back to |
| `ANTSEED_API_KEY` without a valid `ANTSEED_BASE_URL` | Antseed needs the host too, and it must start with `http://` or `https://` |

```
GET /api/chat/provider-check
```

Reports the resolved chat and image provider, their models, which key
environment variables exist, the Antseed base-URL problem if any, and whether
each model has a rate row. No provider call, no secret, no cost.

### Taking the chats with you

```
GET  /api/chat/export    → isang JSON file ng lahat ng usapan at mensahe
POST /api/chat/import    → binabalik iyon bilang mga bagong usapan
```

Ang file ay may `format`, `version`, at `conversations[].messages[]` — walang id,
walang user, walang credits. Kaya kahit i-edit ito sa Notepad, walang mababago
sa account: bagong id ang itinatakda ng server sa bawat import, at ang bawat
mensahe ay dumadaan sa parehong validation.

| Limitasyon | Halaga |
|---|---|
| Usapan bawat export | 200 |
| Mensahe bawat usapan | 2,000 |
| Haba ng isang mensahe | 20,000 characters |
| Laki ng file | 20 MB |

Ang mga blangkong mensahe ay hinuhulog, at ang usapang walang natirang mensahe ay
hindi ini-import. Kapag may nasira sa gitna, sinasabi ng sagot kung ilan ang
naipasok na bago tumigil.

### Reading the whole file

Retrieval answers "what does Chapter 8 say". It cannot answer "summarise the
whole thesis", because 200 pages never fit in one request. So the user can pay
to have every page read once:

```
6 chunks per request  →  one short note per chunk  →  stored in `note` (0049)
                         ~120 tokens per page
```

| | Value |
|---|---|
| Batch | 6 chunks per request, inside the 60s limit |
| Estimate shown before starting | `ceil(chunks / 6)` credits (~24 for 200 pages) |
| Charged | Actual tokens, settled per batch |
| After it finishes | Every question uses the notes — full coverage, cheaper than retrieval |

The client drives the loop (`POST /api/chat/documents/:id/read`), so a long read
is resumable: closing the tab keeps the notes already written, and the next
click continues from the first page without one.

Image reading needs `OPENROUTER_API_KEY`. Without it the endpoint answers
`image_unavailable` and the UI tells the student to send the text or a PDF.

### Keyboard and touch

| Aksyon | Paano |
|---|---|
| Mag-send | Enter |
| Bagong linya | Shift + Enter |
| Itigil ang sagot | Esc, o ang square button |
| Bumalik sa pinakabago | "Bagong sagot" button, o i-scroll pababa |
| Mga opsyon sa usapan | ang `⋯` sa tabi ng pamagat |

Ang scroll ay sumusunod lang kapag ang estudyante mismo ang nasa ilalim. Kapag
nag-scroll siya pataas para magbasa, hindi hinahatak pabalik sa bawat token —
may "Bagong sagot" button sa halip. Ang `⋯` ay laging nakikita; ang dating
rename/delete ay lumalabas lang kapag may mouse, kaya hindi ito makikita sa phone.

### Streaming

`/api/chat` answers over SSE: `{"type":"delta"}` frames carry text as the
provider produces it, and a final `{"type":"done"}` carries the charge, token
count and truncation flag. The UI renders a typing cursor and keeps whatever
arrived.

Streaming does not extend `maxDuration` (60s). What changes is the failure
mode: if the function is stopped mid-answer, the user keeps the text they
already saw and gets an error, instead of a blank 504. A client that walks away
aborts the stream; the route stops reading, settles what was generated, and
skips saving the chat. If the process dies before settling, `0042` releases the
reservation.

## Tech stack

Next.js 16 (App Router) · React 19 · Tailwind CSS v4 · Supabase (Auth + Postgres +
RLS + Storage) · OpenRouter at OpenAI (chat at images — kung anong key ang
naka-set, iyon ang gagamitin).

## Quick start

```bash
cp .env.example .env.local   # fill in the values below
npm install
npm run dev
```

Open http://localhost:3000.

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Server-only; accounting RPCs and storage |
| `OPENROUTER_API_KEY` | yes* | Primary LLM gateway |
| `OPENROUTER_BASE_URL` | no | Defaults to `https://openrouter.ai/api/v1` |
| `OPENROUTER_MODEL` | no | Must be in the verified allowlist |
| `OPENAI_API_KEY` | yes* | Image generation; text fallback |
| `OPENAI_IMAGE_MODEL` | no | Defaults to `gpt-image-1` |
| `ANTSEED_API_KEY` | no | OpenAI-compatible gateway; last in the chat and image order |
| `ANTSEED_BASE_URL` | with the key | Required — no default, so a typo cannot send the key to another host |
| `ANTSEED_CHAT_MODEL` | no | Defaults to `deepseek-v4.1-flash` |
| `ANTSEED_IMAGE_MODEL` | no | Defaults to `gpt-image-2` |
| `BRAVE_SEARCH_API_KEY` | no | Enables web search |

Antseed joins both orders last, so adding its key never changes which provider
serves an existing request. Force it with `CHAT_PROVIDER=antseed` or
`IMAGE_PROVIDER=antseed`. Like every other model, it needs a rate row in
`model_rates` (migration `0052`) — an unrated model answers 503 rather than
spending money with no price on record.

\* At least one chat provider is required. `OPENROUTER_MODEL` is rejected if it
is not in `src/lib/openrouter.ts`'s allowlist — this prevents silent fallbacks to
unpriced models.

## Database

Migrations are forward-only and live in `supabase/migrations/`.

| File | Use |
|---|---|
| `supabase/RUN_ALL.sql` | **New** project: every migration, one paste |
| `supabase/RUN_PENDING.sql` | **Existing** project: migrations 0019 onward |
| `supabase/PREFLIGHT.sql` | Read-only check before upgrading |

```bash
npm run sql:all       # rebuild RUN_ALL.sql
npm run sql:pending   # rebuild RUN_PENDING.sql (fails if a migration is missing)
```

For an existing database, run only the migrations you have not applied. Never
rerun the old destructive SkinSight reset migration on a live project.

## Troubleshooting

**"An earlier answer is still marked as running."** One request is allowed in
flight per account. If the platform kills a function mid-request (60s timeout,
client disconnect, deploy), the reservation never reaches `release_credits`, so
the row stays `reserved` and the account looks busy forever. `reap_stale_reservations()`
runs at the start of every chat and image request and releases anything older
than 10 minutes, so it clears itself. To clear it immediately:

```sql
select public.reap_stale_reservations('<user-uuid>');
```

Rows cleared this way keep `credit_entries.reason = 'stale_reservation'` so the
admin can see how often it happens.

## Verification

```bash
npm run typecheck
npm run lint
npm run copy:check
npm run test
npm run verify
npm run build
```

## Known limitations

- **Image reading depends on one model.** Screenshots go through a single vision
  model over OpenRouter. Accuracy on handwritten notes and heavy Taglish is not
  verified; typed screenshots are the case it is tuned for.
- **One text model.** Plan flags describe `basic` / `advanced` / `reasoning`
  tiers, but the deployment serves a single allowlisted model. Deep reasoning is
  requested only for Pro in long-form mode.
- **GoodDollar is disabled.** A direct G$ transfer cannot be attributed to an
  order without a unique deposit address per order. Until an address-generation
  or custody service is in place, the checkout returns `disabled` rather than
  simulating a successful payment. Historical GoodDollar records are untouched.
- **OpenRouter rate card is verified, not contractual.** `0040` records
  $0.098/Mtok input and $0.294/Mtok output for
  `deepseek/deepseek-v4.1-flash-1017`, checked against
  `https://openrouter.ai/api/v1/models`. Re-check it when the provider changes
  prices; final charges always use the reported `usage.cost`.
- **HD images are priced provisionally** at two standard units until the real
  high-quality price is verified.
- **Chat responses are capped by the 60-second route limit.** Raising output
  beyond ~2,000 tokens requires a longer hosting limit.
- **Uploaded receipts are never deleted.** There is no retention job yet; GCash
  screenshots contain personal data.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — system design, data model, security
- [docs/DECISIONS.md](docs/DECISIONS.md) — product and technical decisions
- [docs/SETUP.md](docs/SETUP.md) — setup, deployment, verification
- [supabase/README.md](supabase/README.md) — which SQL file to run
