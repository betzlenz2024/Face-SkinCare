# SkinSight AI

**Intelligent Facial Skin Analysis & Personalized Skincare Assistant**

> See Your Skin. Understand Your Skin. Care Smarter.

SkinSight AI is an AI-powered skincare web app. Users complete a guided
30-second, multi-angle facial scan, receive a structured visual skin analysis, get
a personalized morning/evening routine, can ask an AI skincare assistant
questions, and can track visible changes over time.

> **Not a medical device.** All observations are visual estimates, not medical
> diagnoses. For persistent or severe concerns, consult a dermatologist.

## Features

- **Accounts** — signup with username, full name, email, and password (18+ only),
  secure login/logout, session persistence, and protected routes.
- **Guided scan** — 5 timed angles (front, left, right, upper, lower) with a face
  guide, countdown, and progress.
- **AI analysis** — secure server-side OpenAI vision call returning observations
  by area, cautious severity, confidence indicators, and ingredient suggestions.
- **Personalized routine** — morning and evening steps with reasons and patch-test
  guidance.
- **AI assistant** — chat that can use your latest analysis as context.
- **Progress tracker** — scan timeline with cautious summaries.
- **Privacy** — RLS on all user data, consent, and delete-your-data controls.

## Tech stack

Next.js 16 (App Router) · React 19 · Tailwind CSS v4 · Supabase (Auth + Postgres +
RLS) · OpenAI `gpt-4o-mini`.

## Quick start

```bash
cp .env.example .env.local   # fill in Supabase + OpenAI values
npm install
npm run dev
```

Then open http://localhost:3000.

See **[docs/SETUP.md](docs/SETUP.md)** for Supabase project setup, running the SQL
migration, auth configuration, and deployment (Vercel / Railway).

## Documentation

- [docs/DECISIONS.md](docs/DECISIONS.md) — product/technical decisions and rationale
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — system design, data model, security
- [docs/SETUP.md](docs/SETUP.md) — setup, deployment, verification checklist
- [supabase/migrations/0001_init.sql](supabase/migrations/0001_init.sql) — database schema + RLS

## Project structure

```
src/
  app/
    (auth)/login, (auth)/signup     # auth pages
    (app)/dashboard, scan, analysis # protected app shell + pages
    api/analyze, api/chat           # server-side OpenAI routes
    auth/callback, auth/signout     # session routes
  components/                       # UI + nav + scan/chat components
  lib/supabase/                     # browser, server, proxy clients
  lib/openai.ts, lib/types.ts       # server AI client + shared types
  proxy.ts                          # Next 16 auth proxy (was middleware)
supabase/migrations/                # SQL schema + RLS
docs/                               # decisions, architecture, setup
```

## Status

Core foundation implemented: auth, DB schema + RLS, secure AI analysis and chat
routes, guided scan, and all main pages (dashboard, analysis, routine, assistant,
progress, profile, settings) with the premium botanical theme.

To make it fully live you must supply your own Supabase project (URL + anon key)
and OpenAI API key, then run the SQL migration. See `docs/SETUP.md`.
