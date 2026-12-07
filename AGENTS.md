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
