# SkinSight AI — Architecture

> **Status (Student AI).** This app was SkinSight AI (facial skin analysis) and
> has been repurposed as Student AI, a study assistant for Filipino students.
> The skincare domain, scan flow and skin-specific scoring providers were
> removed; accounts, payments and ledger data were preserved. Some sections
> below still describe the original design and are kept for history. For the
> current behaviour — plans, limits, credit accounting, providers — see
> [README.md](../README.md).


## Stack

| Layer | Choice |
|-------|--------|
| Framework | Next.js 16 (App Router, Turbopack) + React 19 |
| Styling | Tailwind CSS v4 (CSS-first `@theme` tokens) |
| Auth | Supabase Auth (email + password) via `@supabase/ssr` |
| Database | Supabase Postgres with Row Level Security |
| AI | OpenAI `gpt-4o-mini` (vision + chat), server-side only |
| Hosting | Vercel (app) · Railway (optional worker) |

## High-level flow

```mermaid
flowchart TD
  U[Browser] -->|signup / login| SA[Supabase Auth]
  U -->|guided 30s scan| CAM[Camera + canvas capture]
  CAM -->|5 compressed JPEG frames| API[/POST /api/analyze/]
  API -->|server-side| OAI[OpenAI vision model]
  API -->|insert scan + report| DB[(Supabase Postgres + RLS)]
  U -->|read reports| DB
  U -->|chat| CHAT[/POST /api/chat/]
  CHAT --> OAI
  CHAT -->|insert messages| DB
```

## Authentication & session

- `src/lib/supabase/client.ts` — browser client (`createBrowserClient`).
- `src/lib/supabase/server.ts` — server client using async `cookies()` (Next 16).
- `src/lib/supabase/proxy.ts` + `src/proxy.ts` — refreshes the session on each
  request and guards protected routes. **Next 16 renamed `middleware.ts` to `proxy.ts`.**
- Signup collects **username, full name, email, password** and an 18+ confirmation.
  A database trigger (`handle_new_user`) creates the linked `profiles` row from the
  signup metadata, enforcing case-insensitive username uniqueness at the DB level.
- `is_username_available(text)` is a `security definer` RPC so the signup form can
  check availability without exposing other users' rows.

## Data model

```
profiles(id → auth.users, username unique-ci, full_name, age_confirmed,
         skin_type, concerns[], allergies, created_at, updated_at)
scans(id, user_id → auth.users, status, image_count, created_at)
reports(id, scan_id → scans, user_id → auth.users, summary, data jsonb, model, created_at)
chat_messages(id, user_id → auth.users, role, content, created_at)
```

- **RLS on all tables**: a user can only select/insert/update/delete rows where
  `user_id = auth.uid()` (profiles keyed on `id = auth.uid()`).
- The `reports.data` column stores the structured JSON report (summary, areas,
  characteristics, recommendations, routines, disclaimer).

## Scan pipeline

1. `getUserMedia` starts the front camera (requires HTTPS).
2. The client walks through 5 timed angles (front, left, right, upper, lower) from
   `src/lib/scan-config.ts`, capturing one downscaled JPEG frame per angle.
3. Frames are POSTed to `/api/analyze` (base64 data URLs, ~640px, JPEG q0.72).
4. The route authenticates the user, calls OpenAI with a strict JSON schema, then
   inserts a `scan` + `report` row (RLS-scoped) and returns the report id.

> **Why one request, not a queue?** It keeps the MVP simple and cheap. Each scan is
> ~5 low-detail images to `gpt-4o-mini`, comfortably inside the 60s serverless limit.
> If analysis later exceeds the limit, move step 4 to a Railway worker and poll.

## Cost controls

- `gpt-4o-mini`, `detail: "low"`, ~640px JPEG, 5 frames per scan.
- `temperature: 0.2` for consistency; one vision call returns analysis + routine.
- Chat is text-only (no images). Model configurable via `OPENAI_MODEL`.
- Recommended free-tier limits (enforce in UI/route before launch): e.g. 1 scan /
  7 days and a daily chat cap.

## Security

- OpenAI + service-role keys are server-only env vars.
- All user data is RLS-protected and tested by ownership.
- Delete controls in Settings remove reports, scans, and chat messages.
- No raw image persistence by default (privacy + cost); storage bucket is opt-in.

## Responsible AI

- Prompts forbid identity inference and medical diagnosis.
- Reports include confidence indicators and a disclaimer.
- The assistant is explicitly not a dermatologist.
