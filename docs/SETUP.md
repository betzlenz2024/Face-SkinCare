# SkinSight AI — Setup

## 1. Prerequisites

- Node.js 20.9+ (this project was built with Node 24)
- A [Supabase](https://supabase.com) project
- An OpenAI API key with a small budget (default model `gpt-4o-mini`)

## 2. Create the Supabase project

1. Create a new project at https://supabase.com/dashboard.
2. Go to **Project Settings → API** and copy:
   - **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - **anon / publishable key** → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - (Optional) **service_role key** → `SUPABASE_SERVICE_ROLE_KEY` (server only)

## 3. Run the database migrations

1. Open **SQL Editor** in Supabase.
2. Paste the contents of [`supabase/migrations/0001_init.sql`](../supabase/migrations/0001_init.sql)
   and run it.
3. This creates `profiles`, `scans`, `reports`, `chat_messages`, the RLS policies,
   the `handle_new_user` trigger, and the `is_username_available` RPC.
4. Paste the contents of [`supabase/migrations/0002_authenticated_table_grants.sql`](../supabase/migrations/0002_authenticated_table_grants.sql)
   and run it as well. It grants the signed-in app role the table privileges it
   needs while keeping row-level security enabled.
5. Paste and run [`supabase/migrations/0003_scan_rate_limit.sql`](../supabase/migrations/0003_scan_rate_limit.sql).
   It enables an atomic quota of 3 analysis requests per user per rolling 24 hours.

   If the initial migration has already been run on an existing project, run
   only `0002_authenticated_table_grants.sql` in the SQL Editor to add the
   missing privileges; do not rerun the initial migration.
   Existing deployments should also run `0003_scan_rate_limit.sql` once to enable
   the scan endpoint's database-backed usage protection.

## 4. Configure authentication

- **Authentication → Providers → Email**: enable email/password.
- **Authentication → URL Configuration**:
  - **Site URL** — this is the fallback, and it is the value that ends up in the
    email whenever the requested redirect is not allow-listed. Set it to the
    deployed origin (`https://<your-app>.vercel.app`), not `localhost`.
  - **Redirect URLs** — allow-list. Add every origin that may request a
    redirect, using `/**` to cover the path:
    - `http://localhost:3000/**` (local dev)
    - `https://<your-app>.vercel.app/**` (production)
    - `https://*-<team>.vercel.app/**` (preview deploys, if you test there)
- Optional: keep "Confirm email" on. The signup flow handles the confirmation
  message and the `/auth/callback` route exchanges the code for a session.

> **The trap.** Supabase does not error when `redirect_to` is not allow-listed —
> it **silently substitutes the Site URL**. The app sends
> `${NEXT_PUBLIC_SITE_URL}/auth/callback` (falling back to the browser origin),
> so if the allow-list only has `localhost`, every confirmation email points at
> `http://localhost:3000` no matter what the deployed app asked for. Links that
> already went out keep that address; resend the confirmation after fixing the
> dashboard (Authentication → Users → pick the user → *Resend*).

## 5. Environment variables

```bash
cp .env.example .env.local
```

Fill in `.env.local`:

```
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o-mini
```

## 6. Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

> Camera access requires a secure context. `localhost` is treated as secure, so the
> scan works in local dev. On other hosts you must use HTTPS.

## 7. Deploy

### Vercel (recommended)

1. Push the repo to GitHub.
2. Import it in Vercel.
3. Add the environment variables from `.env.local` in **Settings → Environment Variables**.
4. Deploy. The `/api/analyze` route uses `maxDuration = 60`; ensure your Vercel plan
   allows that duration (Fluid Compute). If not, reduce image count/size or move
   analysis to a worker.

### Railway (optional)

Railway can host a long-running analysis worker if you later move AI calls out of
the serverless function (e.g., a queue-based pipeline). Not required for the MVP.

## 8. Verification checklist

- [ ] Sign up with username, full name, email, password (18+ checked).
- [ ] Confirm email (if enabled) and log in.
- [ ] Session persists on refresh; protected routes redirect to `/login` when logged out.
- [ ] Camera permission prompt appears on `/scan`; 5 angles are captured.
- [ ] Analysis returns a report and appears on Dashboard/Analysis.
- [ ] Assistant answers and stores messages.
- [ ] Settings: update skin profile; delete scan history.
- [ ] RLS: a second account cannot read the first account's rows.

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| "OPENAI_API_KEY is not configured" | Add the key to `.env.local` / Vercel env vars and restart. |
| Camera does not start | Use HTTPS or localhost; allow camera permission; check browser support. |
| Signup says username taken | Usernames are unique (case-insensitive). Pick another. |
| "Invalid API key" from Supabase | Re-copy the anon key; ensure no trailing spaces. |
| Analysis times out | Fewer/smaller images, or move to a worker on Railway. |
| Confirmation email links to `localhost` | The Site URL is still `localhost` and/or the deployed origin is missing from Redirect URLs, so Supabase discarded the app's `redirect_to`. Fix both in Authentication → URL Configuration, then resend. |
