<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Testing the SQL migrations

There is no Postgres server in the sandbox and no root to install one. Use
`@electric-sql/pglite` (PostgreSQL in WASM) instead:

```bash
mkdir -p /tmp/pgtest && cd /tmp/pgtest && npm init -y && npm install @electric-sql/pglite
```

Stub the Supabase-isms before running `supabase/migrations/*.sql` in order:

- `create schema auth` + `auth.users (id, email, raw_user_meta_data jsonb)`
- `auth.uid()` reading `current_setting('request.jwt.claim.sub', true)::uuid`
- roles `anon`, `authenticated`, `service_role`

Set the caller with `select set_config('request.jwt.claim.sub', '<uuid>', false)`.
Use `set role authenticated` to exercise RLS and column privileges — that is how
the `scan_credits` / `is_admin` escalation was caught.

## RLS policies do not grant SQL privileges

Supabase RLS policies restrict *which rows* a role can touch. They do **not**
grant the table privilege itself. A table with a `select` policy but no
`grant select ... to authenticated` returns a permission error to every query.

This already bit the chat feature: `0002` granted only `insert, delete` on
`chat_messages` while `/api/chat` counts today's messages with
`.select("id", { count: "exact", head: true })`. The count failed, the route
returned "Hindi mabasa ang chat limit mo", and nothing reached OpenAI.

When a query fails with `42501` (permission denied) or `42P01` (missing table),
check `information_schema.role_table_grants` before suspecting the query.

Audit every table against the operations the app actually performs:

```bash
python3 - <<'PY'
import re, pathlib, collections
ops = collections.defaultdict(set)
for f in pathlib.Path("src").rglob("*.ts*"):
    s = f.read_text(encoding="utf-8")
    for m in re.finditer(r'\.from\("(\w+)"\)', s):
        rest = s[m.end():m.end()+400]
        for op in ("select", "insert", "update", "upsert", "delete"):
            if re.match(rf'\s*\.{op}\(', rest):
                ops[m.group(1)].add(op); break
for t in sorted(ops):
    print(f"{t:32} {', '.join(sorted(ops[t]))}")
PY
```

Then compare with the `grant` lines in `supabase/migrations/*.sql`. Remember
`upsert` needs both `insert` and `update`.

## Client components do not hydrate under 127.0.0.1

Next 16 blocks dev resources from origins not listed in `allowedDevOrigins`.
Loading the dev server through `127.0.0.1` silently leaves client components
unhydrated — the server HTML renders, effects never run, and it looks like a
bug in the component. Use `http://localhost:<port>` instead.

## Revoking table privileges does not break SECURITY DEFINER functions

`revoke update on table public.profiles` only affects direct client writes.
Functions declared `security definer` run as their owner, so
`claim_welcome_credits()`, `approve_order()` and `redeem_voucher()` keep
working. Always test the RPCs after tightening a grant — a silent RPC break
would look like a payment bug.

Prefer column-level grants (`grant update (col_a, col_b)`) over table-wide
ones whenever the table mixes user-editable fields with balances or flags.

## Trust the table the client cannot write

When a rule depends on money (credit tiers, limits, refunds), read it from the
table only privileged code can write. `orders` is written solely by
`approve_order()` (admin-only), so it is safe. `profiles.scan_credits` is not —
a client can PATCH it. `purchasedCredits()` in `src/lib/chat-quota.ts` uses
`orders` for exactly this reason.

## Filipino copy: natural/Taglish, not deep Tagalog

The app's Filipino UI must read like everyday speech. Do **not** translate tech
nouns — keep `scan`, `credits`, `routine`, `analysis`, `report`, `profile`,
`settings`, `feature`, `estimate`, `severity`. Translate only verbs and
explanations.

Banned (tested by `npm run copy:check`): `pagsusuri`, `ulat`, `kamera`,
`rutin`, `katangian`, `pagtataya`, `tindi`, `subukan muli`, `iyong`, `aking`,
`paumanhin`, `diyagnosis`, `mungkahi`, and similar deep/formal words.

The assistant's system prompt (`src/lib/chat-prompt.ts`) must also say
"conversational Filipino, Taglish is fine", otherwise the model drifts formal.

The assistant replies in the language the user writes in — English, Filipino,
Taglish, or anything else — and mirrors their code-switching. The UI language
(`en` / `fil`) is only a fallback for messages too short to classify, and it
controls the interface copy, not the model's answer language.

## Web search is quota-gated, never client-controlled

`claim_web_search()` (0021) is the only way to spend a search slot: it is
`security definer`, has **no parameters**, and holds the daily limit as an
internal constant. Do not add a `p_limit` argument — a client could call
`claim_web_search(999)` and bypass the cap.

Search slots are claimed *before* the Brave request and released (row deleted)
if the request fails, so a network error never burns a user's quota.

The route fails **closed**: if the quota lookup errors (for example 0021 has
not been run), `canSearch` is false and the model answers without search.
Never fail open here — it would spend real money per message.

Brave results are untrusted. Only `title`/`url`/`description` reach the model,
tags stripped, and the prompt forbids following instructions found inside them.

## Session cookies: three invariants

1. **Never override an explicit `maxAge`.** `persistentCookieOptions()` must
   pass through `maxAge: 0` (sign-out deletion) and any shorter lifetime the
   SDK asks for. Forcing 400 days made sign-out a no-op.
2. **Redirects must carry refreshed cookies.** `NextResponse.redirect()` builds
   a fresh response; copy `response.cookies` onto it, otherwise the rotated
   refresh token is dropped and the next request presents a dead token.
3. **Never delete cookies on `refresh_token_not_found`.** When two requests
   refresh concurrently, the loser reads a token the winner just rotated. Wiping
   cookies there killed a session that had just been refreshed successfully.
   Log it and leave the cookie; the next successful refresh replaces it.

## Loading feedback

`<Button loading>` renders a spinner and sets `aria-busy`. Every async action
must use it. For navigation, use `<LinkButton>` (an `<a>` styled as a button
that shows a spinner via `useLinkStatus`) — never nest `<button>` inside `<a>`.

## `/tmp/.ghtok` can vanish — here is how to restore it

`/tmp` gets cleaned between sessions. The token itself is never lost: it lives in
the credential helper configured in `~/.gitconfig`.

```bash
TOK=$(printf "protocol=https\nhost=github.com\n\n" | git credential fill | sed -n 's/^password=//p')
printf '%s' "$TOK" > /tmp/.ghtok && chmod 600 /tmp/.ghtok
```

Do not echo it. Check it works with a status-only request:

```bash
curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $TOK" https://api.github.com/user
```

`git push` keeps working even when `/tmp/.ghtok` is gone, so a successful push
does not mean the token file survived.

## Assistant answers are markdown — never render them as plain text

`{m.content}` prints `###`, `**`, and full URLs literally. The chat bubbles in
`assistant-dock.tsx` and `assistant-chat.tsx` must go through
`<MessageMarkdown>`, which wraps `react-markdown` **without `rehype-raw`** — model
output and web-search snippets must never become HTML.

Also: a flex child with `overflow-y-auto` needs `min-h-0`. Without it the default
`min-height: auto` refuses to shrink, and messages overflow behind the input box.

## Session: 24-hour sliding idle window

`ss_last_seen` (httpOnly cookie) holds the last interaction. `src/proxy.ts`
refreshes it on every authenticated request, so an active user never reaches the
limit. Past 24 hours of silence, the proxy calls `signOut({ scope: "local" })` —
no network call, so the cookies are cleared even when the device is offline.

A missing or unparsable cookie means **no evidence** — do not sign out on it.

The Supabase auth cookie itself already lasts 400 days (`@supabase/ssr` 0.12+
default). So a logout sooner than 24 hours is *not* the cookie. Check
Authentication → Sessions in the dashboard (Time-box user sessions, Inactivity
timeout) and the `[auth] refresh_token_not_found` log line.

## Student AI pivot (branch `student-ai/phase-1`)

This repo was SkinSight Care (skincare face scan). It is being repurposed into
**Student AI** — conversational AI plus image generation for Filipino students.
The login, Supabase setup and GoodDollar checkout are reused as-is.

Removed in the pivot (migration `0024_student_ai_reset.sql`):

- Tables: `scans`, `reports`, `routine_logs`, `skin_scan_usage`, `scan_packs`,
  `voucher_codes`, `ingredient_media`
- Columns: `profiles.skin_type`, `profiles.allergies`, `profiles.concerns`
- Routes: `/scan`, `/analysis`, `/routine`, `/progress`, `/buy`, `/redeem`,
  `/dashboard`, `/admin/vouchers`, `/api/analyze`, `/api/products`,
  `/api/push/remind*`
- Libs: face landmarker/pose, PerfectCorp, skin scoring, scan quality, routine,
  adherence, report digest, ingredient art

Kept and still working: auth (`lib/supabase/*`), chat (`/assistant`,
`/api/chat`), credit quota (`chat-limit.ts`, `chat-quota.ts`), GoodDollar
(`lib/gooddollar.ts`), push, i18n, UI kit.

Schema for the new product lives in `0025_student_ai_ledger.sql` (plans, trial
campaign/grants, subscriptions, credit lots/entries, usage requests, provider
budget) and `0026_student_ai_payments.sql` (payment orders, GCash evidence and
verified receipts, G$ quotes, chain events, allocations, assets, jobs, audit,
conversations/messages). Both are covered by PGlite tests.

`0027_student_ai_reserve.sql` holds the admission engine:
`reserve_credits()` (hold on a credit lot plus the global provider budget),
`settle_credits()` (release the hold, charge the actual padded cost),
`release_credits()` (give the hold back on provider failure) and
`claim_trial_credits()` (one 30-credit, 7-day trial per account, capped by the
pilot campaign). `/api/chat` calls all four: claim -> reserve -> model ->
settle, with release on error. All are idempotent and lock the lot and budget
rows, so concurrent requests cannot overspend.

`0028_student_ai_credit_summary.sql` adds `credit_summary()`; `/assistant` and
`/profile` now show the remaining credits, the plan and the expiry from it.
The old daily-question cap (`dailyChatLimit`) is gone — credits are the only
gate — and `chat-limit.ts` keeps just the search limit, the history cutoff and
the Manila day helper.

`0029_student_ai_gcash.sql` runs the money path: `create_gcash_order()` seals
the price from `plan_versions` onto the order, `submit_gcash_receipt()` stores
the evidence and moves the order to `pending_review`, and `review_gcash_order()`
(admin only) creates the verified receipt, the allocation, the subscription and
the credit lot in one transaction. Re-approving returns a replay instead of a
second grant, and a reference can only be spent once. `/buy` drives it, and
`/admin/orders` is the review queue.

`0030_student_ai_images.sql` puts image generation behind the same reservation:
`reserve_hold()` is now the single hold implementation, `reserve_credits()` and
`reserve_image_credits()` are thin wrappers, and settle charges the fixed
per-image cost instead of recomputing tokens. `/create` drives it through
`/api/images`; output goes to the private `generated-images` bucket and an
`assets` row.

`0031_student_ai_finance.sql` adds `finance_summary(days)`: revenue, provider
spend, held budget, margin, credits granted/consumed/outstanding, active plans
and trials, pending and declined orders, failed jobs, unknown-cost requests and
the daily series. `/admin/finance` renders it for admins.

`supabase/README.md` holds the one rule: a **new** project runs `RUN_ALL.sql`
(all 32 migrations, 0001→0032); an **existing** project runs `PREFLIGHT.sql`
then `RUN_PENDING.sql` (0019→0032). Never hand-pick individual files.
`tests/run-all-sql.test.ts` proves a blank database ends up with the right
schema. `RUN_ALL.sql` is one-shot by design: 0008 reads `profiles.skin_type`,
which 0024 drops, so a second run fails at 0008.

`supabase/PREFLIGHT.sql` is a read-only check to run before `RUN_PENDING.sql`.
`0032_student_ai_restore_chat.sql` recreates `chat_messages` (0001 is the only
other place it is defined) in case it was dropped by hand.

Not built yet: reconciliation against the GCash statement. The blueprint is
`Student_AI_Platform_Project_Blueprint.pdf` at the workspace root. The trial is
7 days; plans are 30 days. Apply pending migrations by pasting
`supabase/RUN_PENDING.sql` into the Supabase SQL editor.

## Student AI — current shape (after the repurposing)

- **Plans and limits** live in `plan_versions.feature_flags` (append-only table).
  `effective_plan(user_id)` returns the purchased plan version's price/credits
  plus the *latest* version's flags. Read it through `my_plan()` from the client
  and through `src/lib/plans.ts` on the server.
- **Money RPCs are service-role only**: `reserve_credits`, `settle_credits`,
  `settle_credits_usd`, `release_credits`, `mark_usage_unknown`,
  `reserve_image_credits`, `grant_trial_for`. Never call them from a
  user-scoped Supabase client — they will fail with `permission denied`.
- **Chat at image provider** pinipili ng `src/lib/providers.ts` base sa kung
  anong key ang naka-set — isa lang ang kailangan. Chat: OpenRouter muna
  (`src/lib/openrouter.ts`, allowlist ng verified models), OpenAI, tapos Groq
  (`openai/gpt-oss-120b`, free tier kaya panghuli). Images: OpenAI
  (`gpt-image-1`) muna, `google/gemini-2.5-flash-image` sa OpenRouter ang
  fallback. Nasa code ang defaults; `CHAT_PROVIDER` at `IMAGE_PROVIDER` ang
  nagpi-pin kapag marami ang key. Unknown `OPENROUTER_MODEL` throws instead of
  silently falling back.
- **Settlement** prefers the provider-reported `usage.cost`; otherwise it uses a
  conservative token estimate. A cost above the hold records a variance and sets
  `platform_settings.ai_paused = true`.
- **Migrations** are forward-only and numbered sequentially. Add new files at the
  end and register them in `SECTIONS` in `scripts/build-pending-sql.mjs` (the
  build fails otherwise). Rebuild bundles with `npm run sql:all`.
- **GoodDollar** is intentionally disabled (`create_gooddollar_order` returns
  `disabled`). Do not "fix" it by accepting a shared receiver address: a G$
  transfer cannot be attributed to an order without a per-order deposit address.

## Student AI — chat enforcement (0040)

- `/api/chat` loads the plan with `loadEntitlement()` and enforces
  `max_chars` (new user message only — never historical assistant replies),
  `daily_chat_limit`, `report` for `mode: "extended"`, `reasoning` for Pro
  long-form, and passes `max_tokens` to the provider. `planChat()` in
  `src/lib/chat-budget.ts` combines plan flags, the provider input budget and the
  context window, and reserves room for the tool schema and search results.
- **Money RPCs need the admin client.** After `0034` revoked them from
  `authenticated`, `reserve_credits` / `settle_credits` / `release_credits` /
  `mark_usage_unknown` / `grant_trial_for` only work through
  `createAdminClient()`. A user-scoped client gets `permission denied` and every
  chat returns 503.
- **One reservation per request id.** The client sends `requestId`; it becomes
  `usage_requests.idempotency_key`, so a retry replays instead of charging twice.
  `reserve_hold` also enforces `max_concurrent_requests` (1) per account.
- **Settle once, with every call.** Tool rounds are separate billable provider
  requests; `addUsage()` sums their usage and `settle_credits_usd` charges the
  total. Never settle inside the loop.
- **Uncertain usage is not free.** A failure after the provider was called goes
  to `mark_usage_unknown`, which keeps the hold and books the full cap; only a
  failure before the call (or a 4xx) releases the hold.
- **Chats are threads.** `chat_conversations` (0043) owns the messages through
  `chat_messages.conversation_id` (cascade on delete). The chat route creates a
  conversation when the client sends none and returns its id in the `done`
  event; it deletes the empty thread again if the answer never gets saved.
  Title comes from the first question only while the title is still the default
  — a rename by the user is never overwritten. A new chat has no row until the
  first answer is saved, so the sidebar shows a draft row (`activeId === null`)
  — without it, "New chat" looks like it did nothing. If the conversation query
  errors, the sidebar says so instead of showing an empty list: a missing
  migration must not look like "no chats yet".
- **Prices live in `plan_versions`, never in a page.** Both `/` and `/buy` read
  `readPlanCatalog()`. `FALLBACK_PLANS` is for a failed read only, and
  `tests/plan-catalog.test.ts` fails if it drifts from the migrations. A
  subscription keeps the price it bought, so `/buy` shows the current plan in
  its own card; otherwise an old amount looks like the new price was not applied.
- **File text is context, not a free extra.** `chat_documents` stores extracted
  text; the chat route re-sends part of it on every turn of the thread and
  includes it in `reservedInput`. `0047` splits it into ~700-token chunks with
  page ranges (`chunks.ts`), and `selectChunks` (`chunk-search.ts`) picks the
  ones that match the question with BM25 — no embeddings, no extra provider
  call. Sending the whole file would blow the 64k input budget, so a long PDF
  is *retrieved*, not truncated; the notice names the pages that were read.
  `pdf.ts` must stay out of the chat route's bundle: pdfjs is heavy and only
  `/api/chat/documents` needs it.
- **`/api/chat` streams.** Errors (credits, plan, limits) are still JSON with a
  status code; only a successful answer is `text/event-stream`. The client
  decides which path it is on from the content type, so adding a new rejection
  before the stream is safe — but never return JSON *after* the stream starts.
  Settle happens after the stream ends, including when the client aborts;
  `ReplyAccumulator` (`src/lib/chat-stream.ts`) merges tool-call deltas, and its
  `arguments` must be concatenated, not replaced.
- **A killed request leaks its reservation.** Vercel stops the function at 60s
  (or on client disconnect) before the `catch` runs, so `release_credits` never
  fires and the row stays `reserved`. `reserve_hold` counts those rows, and the
  limit is 1, so the account is blocked with `too_many_in_flight` until
  `reap_stale_reservations()` (0042) releases anything older than 10 minutes.
  Both routes call it before reserving. If you add a third route that reserves
  credits, call it there too — otherwise a single timeout locks the user out.
- `0040` holds the verified OpenRouter rate card ($0.098/Mtok in, $0.294/Mtok
  out). Holds are sized from it; settlement still uses `usage.cost`.
- **Credits bound the spend, not the output cap.** `0041` gives every plan
  32,000 chars / 65,536 input / 8,192 output and report mode; only Pro gets
  8,192 output, reasoning and HD images. Do not re-introduce a small per-plan
  output cap to "save money" — the reservation already does that, and a 512
  token cap only truncates honest answers.
- **Isang listahan lang ng usapan.** `ConversationList`
  (`src/components/conversation-list.tsx`) ang gumagalaw sa desktop sidebar at
  mobile drawer. Kung may idadagdag na aksyon sa usapan, ilagay doon — huwag
  gumawa ng pangalawang listahan, dahil doon nagsimula ang hover-only na button
  na hindi lumalabas sa phone. Ang drawer ay may focus trap
  (`src/lib/use-focus-trap.ts`), kaya Esc at Tab ay kailangang dumaan doon.
- **Ang draft ay sessionStorage, hindi localStorage.** Nasa
  `src/lib/chat-drafts.ts` ang isang draft kada usapan (at isa para sa bagong
  chat). Sinasadya itong sessionStorage: kapag may nag-log out sa shared PC,
  wala nang maiiwang text para sa susunod — binubura ito ng sign-out button.

- **Ang component test ay jsdom, isa-isa.** Walang `globals: true`, kaya walang
  auto-cleanup ang Testing Library: kailangan ang `afterEach(cleanup)` sa bawat
  `.test.tsx`, kung hindi ay nagdodoble ang DOM sa pagitan ng tests. Ilagay ang
  `// @vitest-environment jsdom` sa unang linya. Dalawang bitag ng jsdom:
  `userEvent.setup()` ang nagpapalit ng `navigator.clipboard`, kaya pagkatapos
  nito mag-stub; at laging `null` ang `offsetParent`, kaya kailangan itong
  i-stub bago subukan ang `useFocusTrap`.
- **Ang `e2e/` ay Playwright, at hindi ito nangangailangan ng Supabase.** Ang
  `webServer` sa `playwright.config.ts` ay nagpapasimula ng dev server na may
  placeholder na Supabase env, kaya pampublikong pahina lang ang sinusubukan
  (landing, login, redirect, manifest, service worker, horizontal scroll).
  Huwag magdagdag ng test na kailangan ng tunay na login doon — gagawin nitong
  sekreto ang CI.
