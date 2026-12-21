# SkinSight AI — Decisions Log

> **Status (Student AI).** This app was SkinSight AI (facial skin analysis) and
> has been repurposed as Student AI, a study assistant for Filipino students.
> The skincare domain, scan flow and skin-specific scoring providers were
> removed; accounts, payments and ledger data were preserved. Some sections
> below still describe the original design and are kept for history. For the
> current behaviour — plans, limits, credit accounting, providers — see
> [README.md](../README.md).


This file records the product and technical decisions made before implementation,
based on the Revised Project Proposal and the project owner's answers.

| # | Question | Decision | Rationale |
|---|----------|----------|-----------|
| 1 | Product vs ingredient recommendations | **Ingredient-level** for the MVP (generic ingredients, not brand SKUs) | Avoids product-catalog maintenance, affiliate/legal complexity, and stale pricing. Data model can add a product layer later. |
| 2 | OpenAI model | **`gpt-4o-mini`** by default (configurable via `OPENAI_MODEL`) | Supports vision, is inexpensive (~$0.15 / 1M input tokens), and fits the **$5 credit** budget. Images are downscaled to ~640px and sent with `detail: "low"` to control cost. |
| 3 | Hosting | **Vercel** for the Next.js app; **Railway** available for any future long-running worker | Next.js is first-class on Vercel. Analysis runs in a serverless route with `maxDuration = 60`. If analysis needs to exceed the serverless limit, move it to a Railway worker. |
| 4 | Pricing | **Free tier first**, with plan limits modeled for a future paid tier | Keep MVP free. Usage limits (e.g., scans per week) are enforced in the UI/route logic and can be upgraded to a `plans` model later. |
| 5 | Market | **Philippines only** for the MVP | English UI. Aligns with the **Data Privacy Act of 2012 (RA 10173)** — consent, privacy notice, deletion. |
| 6 | Age policy | **18+ only** | Facial scans of minors are highly sensitive. Enforced by a required age-confirmation checkbox at signup and stored as `age_confirmed`. |
| 7 | Image retention | **Do not persist raw images** in the MVP; keep only structured reports | Minimizes sensitive-data exposure and storage cost. The `scan-images` storage bucket is provided but commented out in the migration, ready to enable for the progress image comparison feature. |

## Security decisions

- Supabase **Auth** manages credentials; no plaintext passwords are stored by the app.
- **Row Level Security (RLS)** is enabled on every user-data table; policies restrict to `auth.uid()`.
- The **OpenAI key and Supabase service-role key live only on the server**, never in client code.
- Configuration is read from environment variables; only `.env.example` (placeholders) is committed.
- No `DATABASE_URL` / direct PostgreSQL connection — the app uses the Supabase client + APIs only.

## Responsible-AI decisions

- Analysis is framed as **visual estimates, not medical diagnoses**.
- Every report and the assistant carry disclaimers and recommend a dermatologist for persistent/severe concerns.
- The model is instructed not to infer identity or sensitive attributes.
