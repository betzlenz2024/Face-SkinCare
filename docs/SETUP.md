# Student AI — Setup

> **Status (Student AI).** This app was SkinSight AI (facial skin analysis) and
> has been repurposed as Student AI, a study assistant for Filipino students.
> The skincare domain, scan flow and skin-specific scoring providers were
> removed; accounts, payments and ledger data were preserved. Some sections
> below still describe the original design and are kept for history. For the
> current behaviour — plans, limits, credit accounting, providers — see
> [README.md](../README.md).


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
6. Paste and run [`supabase/migrations/0004_routine_logs.sql`](../supabase/migrations/0004_routine_logs.sql).
   It creates the daily routine check-in table behind the streak and adherence views.
7. Paste and run [`supabase/migrations/0005_push_subscriptions.sql`](../supabase/migrations/0005_push_subscriptions.sql).
   It stores browser push subscriptions for payment notifications.
8. Paste and run [`supabase/migrations/0006_push_reminder_dedupe.sql`](../supabase/migrations/0006_push_reminder_dedupe.sql).
   This is legacy: it added a send marker for the reminder cron that the pivot
   removed. Running it is harmless and keeps the migration order intact.
9. Paste and run [`supabase/migrations/0007_service_role_grants.sql`](../supabase/migrations/0007_service_role_grants.sql).
   `service_role` bypasses RLS but not table privileges. Every other migration
   grants only to `authenticated`, so without this the server-side push senders
   fail with `permission denied for table push_subscriptions`.

   The push senders need the **`service_role`** key in `SUPABASE_SERVICE_ROLE_KEY`,
   not the anon key. To check which one is set, paste the value into a terminal:

   ```bash
   node -e "console.log(JSON.parse(Buffer.from(process.argv[1].split('.')[1],'base64url')).role)" '<key>'
   ```

   It must print `service_role`. If it prints `anon`, the cron will be denied
   even with the grants above.
10. Paste and run [`supabase/migrations/0008_credits_and_orders.sql`](../supabase/migrations/0008_credits_and_orders.sql).
    It adds scan credits (1 credit = 1 scan), the three packs, GCash orders with
    proof uploads, and voucher codes. It also creates the private
    `payment-proofs` storage bucket.

    **Make yourself the admin** — orders can only be approved by an admin:

    ```sql
    update public.profiles set is_admin = true where username = 'your_username';
    ```

    Migration `0010` originally granted new signups 2 free scan credits automatically.
    Migration `0016` below replaces that behavior with an explicit dashboard claim.

    Add your GCash details to the environment so `/buy` can show them:

    ```
    GCASH_NUMBER=09171234567
    GCASH_NAME=Juan Dela Cruz
    ```

    The number comes from these variables, not from the database. Without
    `GCASH_NUMBER` the order is refused with a 503 and `/buy` tells the user not
    to send money. Redeploy after changing them — Vercel bakes env vars at build
    time. The older `NEXT_PUBLIC_GCASH_NUMBER` / `NEXT_PUBLIC_GCASH_NAME` names
    still work.

11. Paste and run [`supabase/migrations/0009_order_alerts.sql`](../supabase/migrations/0009_order_alerts.sql).
    It adds `order_alerts` to `push_subscriptions` and grants `service_role`
    read access to `profiles` and `orders`.

    Then wire the **push alert for new orders** — this is how you find out an
    order arrived without opening the dashboard:

    a. Add the webhook secret to Vercel:

    ```
    ORDER_WEBHOOK_SECRET=<mahabang random na string>
    ```

    b. In Supabase: **Database → Webhooks → Create a new hook**

    | Field | Value |
    |---|---|
    | Name | `order-alerts` |
    | Table | `public.orders` |
    | Events | `Insert` |
    | Type | HTTP Request |
    | Method | `POST` |
    | URL | `https://<your-app>/api/push/order` |
    | HTTP Headers | `Authorization: Bearer <ORDER_WEBHOOK_SECRET>` |

    c. On your phone, open `/admin/orders` and tap **Notify me of new orders**.
       The admin nav shows an **Orders** link with a red badge for pending orders.

    d. Tap **Send test notification** right below it. Kung may lumabas na push,
       tama ang VAPID keys, service role, at subscription. Kung wala, nakalista
       sa ilalim ng button kung alin ang kulang.

    Ang webhook ay dapat tumuturo sa **production URL** — hindi sa preview
    deployment. Kung naka-on ang Vercel **Deployment Protection**, 401 ang
    matatanggap ng webhook at walang push.

    Kapag may bagong order, may push ka agad:

    ```
    Bagong order #42
    ₱50 → 10 credits · juan
    ```

12. Paste and run [`supabase/migrations/0010_two_free_scans.sql`](../supabase/migrations/0010_two_free_scans.sql).
    Bagong signup na lang ang makakakuha ng **2 libreng scan** (dating 5). Hindi
    binabago ang balanse ng mga existing na user — nanatili ang natanggap nila.

    Kapag naubos ang credit, ang scan page ay may **"Bumili ng credits"**
    na button papuntang `/buy`. Ang chat ay **5 libreng tanong kada araw**.

13. Paste and run [`supabase/migrations/0011_payment_proofs_bucket.sql`](../supabase/migrations/0011_payment_proofs_bucket.sql).
    Inaayos nito ang storage bucket para sa proof of payment:

    | Setting | Value |
    |---|---|
    | Bucket | `payment-proofs` |
    | Public | **hindi** — signed URL (300s) ang gamit ng admin |
    | Size limit | 5 MB |
    | Upload | sariling folder lang (`<user_id>/<random>.jpg`) |

    Idempotent ito, kaya ligtas i-run kahit na-run na ang `0008`.

    **Kung nabibigo ang upload** na may mensaheng "Payment storage is not set up
    yet" o "The upload was blocked", hindi ito na-run. Patakbuhin ito, tapos
    i-refresh ang `/buy`.

14. Paste and run [`supabase/migrations/0012_wallet_auth_profiles.sql`](../supabase/migrations/0012_wallet_auth_profiles.sql).
    It allows new wallet-only users (who have no email address) to receive a
    valid profile. Run this on both existing and new Supabase projects.

15. Paste and run [`supabase/migrations/0013_credit_welcome_notice.sql`](../supabase/migrations/0013_credit_welcome_notice.sql).
    This is the earlier one-time notice mechanism; migration `0016` below
    replaces it with an explicit claim flow.

16. Paste and run [`supabase/migrations/0014_confirm_wallet_age.sql`](../supabase/migrations/0014_confirm_wallet_age.sql).
    This enables the WalletConnect age-confirmation RPC used after wallet sign-in.

17. Paste and run [`supabase/migrations/0015_gooddollar_direct_payments.sql`](../supabase/migrations/0015_gooddollar_direct_payments.sql).
    It creates server-only G$ payment orders, transaction and top-up records,
    replay-safe credit settlement, and the ledger link. Do not deploy the G$
    checkout before applying this migration to the production Supabase project.

18. Paste and run [`supabase/migrations/0016_deferred_signup_credits.sql`](../supabase/migrations/0016_deferred_signup_credits.sql).
    Apply it before deploying the matching app code. It disables the automatic
    signup-credit trigger and adds an authenticated, one-time claim RPC. New
    users start with no free scan credits; the dashboard keeps the claim banner
    visible until the user presses **Claim 1 free credit**. Only then is the
    credits added to `profiles.scan_credits` and recorded in `credit_ledger`.
    Existing profiles keep their current balances and are marked ineligible for
    another welcome grant, so this migration does not claw back or duplicate
    previously issued credits.

19. Paste and run [`supabase/migrations/0017_ingredient_media.sql`](../supabase/migrations/0017_ingredient_media.sql).
    Creates `public.ingredient_media` and the public `ingredient-art` storage
    bucket. Optional — the app renders a coloured fallback tile for every
    ingredient until the bucket has images, so nothing breaks if you skip it.

20. Paste and run [`supabase/migrations/0018_chat_messages_select_grant.sql`](../supabase/migrations/0018_chat_messages_select_grant.sql).
    **Kailangan ito para gumana ang assistant.** Nagbibigay ito ng `select` grant
    sa `chat_messages`. Ang `0002` ay nagbigay ng `insert` at `delete` lang, kaya
    bumabagsak ang count query ng daily limit at lumalabas ang *"Hindi mabasa
    ang chat limit mo. Pakisubukan muli."* Ang `chat_select_own` policy pa rin
    ang humahawak, kaya sariling messages lang ang mababasa.

21. Paste and run [`supabase/migrations/0020_profile_update_column_grants.sql`](../supabase/migrations/0020_profile_update_column_grants.sql).
    **Mahalaga ito.** Ang `update` grant sa `profiles` ay table-wide, kaya
    kasama ang `scan_credits` at `welcome_credits_claimed` — puwedeng i-`PATCH`
    ng user ang sariling balanse. Column-level grant na lang ang ibibigay:
    `full_name`, `skin_type`, `concerns`, `allergies`. Hindi naaapektuhan ang
    `security definer` functions (`claim_welcome_credits`, `approve_order`,
    `redeem_voucher`).

22. Paste and run [`supabase/migrations/0021_web_search_usage.sql`](../supabase/migrations/0021_web_search_usage.sql).
    Nagdadagdag ng `search_usage` table at `claim_web_search()` RPC para sa
    3-per-day na web search limit. Kailangan ito bago i-enable ang
    `BRAVE_API_KEY`, kung hindi ay naka-off ang search (fail closed).

23. Paste and run [`supabase/migrations/0019_single_welcome_credit.sql`](../supabase/migrations/0019_single_welcome_credit.sql).
    Isang welcome credit na lang ang makukuha, dating dalawa. `create or replace`
    lang ito ng `claim_welcome_credits()` — walang binabago sa existing na
    balanse. Ang mga naka-claim na ay mananatili sa 2; ang mga hindi pa nag-claim
    at lahat ng bagong account ay 1.

24. Paste and run [`supabase/migrations/0023_openai_scan_images.sql`](../supabase/migrations/0023_openai_scan_images.sql).
    Lumilikha ito ng private `scan-images` bucket para sa original front photo
    ng mga scan na gumagamit ng OpenAI scoring. Report metadata object path lang
    ang iniimbak; signed URL na tumatagal ng 5 minuto ang ipinapakita sa report.
    Ang **Delete scan records** sa Settings ay nagtatanggal din ng mga larawang ito.

## 4. Configure authentication

- **Authentication → Providers → Email**: enable email/password.
- **Authentication → Providers → Web3 Wallet**: enable Ethereum wallet sign-in.
  The WalletConnect option signs in through Supabase's Ethereum/SIWE flow after
  connecting the wallet to Celo Mainnet (chain ID `42220`).
- Keep the Web3 login rate limit enabled and configure CAPTCHA in Supabase if
  available; wallet-only account creation can be automated.
- **Authentication → URL Configuration**:
  - **Site URL** — this is the fallback, and it is the value that ends up in the
    email whenever the requested redirect is not allow-listed. Set it to the
    deployed origin (`https://<your-app>.vercel.app`), not `localhost`.
  - **Redirect URLs** — allow-list. Add every origin that may request a
    redirect, using `/**` to cover the path:
    - `http://localhost:3000/**` (local dev)
    - `https://<your-app>.vercel.app/**` (production)
    - `https://*-<team>.vercel.app/**` (preview deploys, if you test there)
- Keep **Confirm email** enabled. In **Authentication → Email Templates → Confirm signup**,
  use `{{ .Token }}` in the email body to send a six-digit code. The signup page
  accepts and verifies that code before sending the user to the dashboard.
- Keep the production and local origins in the Redirect URLs allow-list for any
  other auth flows or links that use redirects. The `/auth/callback` route remains
  available for OAuth/PKCE flows.

> If you switch the Confirm signup template back to a confirmation link, update
> the app flow as well; the code-entry screen expects the six-digit `{{ .Token }}`.

## 5. Environment variables

```bash
cp .env.example .env.local
```

Fill in `.env.local`:

```
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=...
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o-mini
SKIN_SCORING_PROVIDER=perfectcorp
```

Create a WalletConnect/Reown project and copy its **Project ID** into
`NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`. It is a public client identifier, not a
wallet secret. Restart the dev server after changing `.env.local`, and add the
same variable to the hosting provider before deploying.

Set `SKIN_SCORING_PROVIDER` in Vercel (**Settings → Environment Variables**) to
`perfectcorp` or `openai`, then redeploy. The default is `perfectcorp` when the
variable is unset. `OPENAI_API_KEY` is required in both modes because OpenAI
generates the written report and recommendations; when the provider is `openai`,
OpenAI also scores the front-facing image using `OPENAI_MODEL`. Set
`PERFECT_CORP_API_KEY` only when `SKIN_SCORING_PROVIDER=perfectcorp`. OpenAI
scores are approximate visual estimates, are not calibrated to Perfect Corp, and
do not include Perfect Corp's overlay images. OpenAI reports also keep the
original front-facing photo in the private `scan-images` bucket as a reference.
Apply migration `0023_openai_scan_images.sql` before enabling OpenAI scoring.
Deleting scan records removes those photos. Keep all API keys server-side and
do not use a `NEXT_PUBLIC_` prefix.

For direct GoodDollar payments, configure these **server-side** variables in
Vercel (**Settings → Environment Variables**) before deploying:

```
GOODDOLLAR_RECEIVER_ADDRESS=0x<your receiving wallet address>
COINGECKO_DEMO_API_KEY=<optional CoinGecko Demo API key>
CELO_RPC_URL=https://forno.celo.org
```

`GOODDOLLAR_RECEIVER_ADDRESS` is required and must be a wallet address on Celo.
The other two variables are optional; CoinGecko's public endpoint and the
official Celo RPC are used by default. Never add a receiver private key or use
the `NEXT_PUBLIC_` prefix for these server variables. Set the receiver address
in Vercel yourself, then run migration `0015` in the matching Supabase database.
After configuring environment variables, redeploy so the server routes can read
them. The G$ payment is sent directly from the user's wallet; CELO is needed to
pay network gas. GCash remains available as the existing proof-upload flow.

Optional, only for push notifications — see section 9:

```
NEXT_PUBLIC_VAPID_PUBLIC_KEY=...
VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:you@example.com
CRON_SECRET=...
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
- [ ] Confirm email by entering the six-digit code from the Confirm signup email.
- [ ] Session persists on refresh; protected routes redirect to `/login` when logged out.
- [ ] Camera permission prompt appears on `/scan`; 5 angles are captured.
- [ ] Analysis returns a report and appears on Dashboard/Analysis.
- [ ] With `SKIN_SCORING_PROVIDER=openai`, the report shows one original front-photo reference, not metric overlays.
- [ ] Assistant answers and stores messages.
- [ ] Settings: update skin profile; delete scan history.
- [ ] RLS: a second account cannot read the first account's rows.
- [ ] A new signup starts with 0 scan credits, sees a persistent welcome-credit
      claim on the dashboard, and receives 2 credits only after pressing the claim button.

## 9. Push notifications (optional)

Used for payment updates: the buyer gets a notification when an admin approves
or declines a GCash order, and the admin gets one when a new order is waiting
for review. Nothing else sends push. If the variables below are missing, the
feature stays off silently and Settings shows no notification controls.

1. Generate a VAPID key pair. The easiest way is the script in this repo:

   ```bash
   bash scripts/setup-push.sh
   ```

   It writes `.env.vapid` (gitignored, mode 600) with all four values below.
   Add `--vercel` to push them to the Vercel production environment.

   Or do it by hand:

   ```bash
   npx web-push generate-vapid-keys
   ```

2. Add both keys to `.env.local` and to the Vercel environment variables:

   ```
   NEXT_PUBLIC_VAPID_PUBLIC_KEY=<public key>
   VAPID_PUBLIC_KEY=<public key>
   VAPID_PRIVATE_KEY=<private key>
   VAPID_SUBJECT=mailto:you@example.com
   ```

   `NEXT_PUBLIC_VAPID_PUBLIC_KEY` is read at build time, so redeploy after adding it.

3. Run [`supabase/migrations/0005_push_subscriptions.sql`](../supabase/migrations/0005_push_subscriptions.sql)
   so the browser subscriptions have somewhere to live.

4. The test button in **Settings** sends a notification to the signed-in user's
   own devices. It needs a session, so it cannot be triggered with `curl`.

Students turn notifications on themselves in **Settings**. The prompt in the app
asks once, and only mentions payment updates.

## 10. Ingredient images (optional)

Each recommended ingredient can show a small unbranded illustration. The images
are generated **once per ingredient**, not once per scan, so a scan costs
nothing extra and the page loads instantly.

```bash
npm run art:ingredients -- --dry-run     # list what is missing + estimated cost
npm run art:ingredients                  # generate the missing ones
npm run art:ingredients -- --only=niacinamide,vitamin-c
npm run art:ingredients -- --force       # regenerate everything
```

Needs `OPENAI_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, and
`SUPABASE_SERVICE_ROLE_KEY` in `.env.local`. The 24 images in
`scripts/ingredient-catalog.json` cost roughly **$0.26 (₱15)** at
`--quality=low`, the default.

The prompt asks for an unbranded frosted bottle with no text, logo, or label, so
the result cannot be mistaken for a real product. The UI adds
*"Images are illustrative, not a specific product."* whenever images are shown.

To add a new ingredient, append it to `scripts/ingredient-catalog.json` and
re-run the script. The slug must match `ingredientSlug()` in
`src/lib/ingredient-slug.ts`, otherwise the lookup will miss.

The table already has `source`, `product_name`, `buy_url`, and `price_php`
columns for a future curated catalogue of real products — that flow can reuse
the same UI without another migration.

## 11. Face check sa scan (kusang-loob)

Bago kumuha ng larawan, sinusuri ng app kung **sinunod talaga ang instruksyon**:
kung "pakaliwa" ang sinabi, kailangang nakapihit pakaliwa, at kailangang steady
nang 600ms. Hindi na tinatanggap ang maling anggulo.

Tumatakbo lahat sa browser gamit ang MediaPipe FaceLandmarker — walang frame na
umaalis para sa detection.

| Asset | Saan | Laki |
|---|---|---|
| `face_landmarker.task` | `public/models/` (naka-commit) | 3.6 MB |
| Vision WASM | `public/mediapipe/wasm/` (hinango sa `node_modules`) | 30 MB |

Ang WASM ay **hindi naka-commit**. Kinokopya ito ng
`scripts/copy-mediapipe-wasm.mjs` sa `predev` at `prebuild`, kaya tugma lagi ang
JS at WASM na bersyon. Kung may bagong clone, `npm install` lang ang kailangan.

### Fallback

### Bakit nabigo sa ibang device, at ano ang ginawa

| Sanhi | Tugon |
|---|---|
| Mabagal ang data (19 MB ang wasm + model) | Nagsisimula ang pag-load pagbukas pa lang ng camera, hindi kapag scan na — kaya may 10–30s na abante |
| Hindi sumasagot ang GPU sa ilang device | **9s palugit kada delegate**, tapos lilipat sa CPU. Dati walang palugit, kaya nauubos ang buong oras sa GPU |
| Nasa cache na dapat | Cache-first na ngayon sa service worker (`v2`) — isang beses lang ang 19 MB |
| Hindi malaman kung bakit | May dahilan na sa amber na paalala: *hindi natapos ang pag-load sa oras*, *hindi nagsimula ang detector dito*, o *hindi na-load ang mga file nito* |

Bago magsimula ang scan, 45 segundo ang palugit sa pag-load. Kung mabigo pa rin,
babalik sa timer mode. Hindi kailanman magiging blangko ang `/scan`.

### Pag-calibrate ng direksyon

Ang convention ay `yaw > 0 = pakaliwa ng gumagamit`. Kung baliktad sa totoong
device, isang linya lang ang babaguhin sa `poseFromLandmarks()`
(`src/lib/face-pose.ts`): gawing `midX - nose.x` ang numerator.

Bago magsimula ang limang anggulo, kumukuha ang app ng **baseline** sa front
step. Delta mula doon ang lahat ng threshold, kaya hindi apektado ng hugis ng
mukha o ng tilt ng phone.

## 12. Session, assistant dock, at chat history

### Nananatiling naka-login

Walang `maxAge` ang default na cookie ng `@supabase/ssr`, kaya **session cookie**
ito — binubura ng browser pagkasara. Kaya parang automatic logout ang user sa
tuwing aalis siya.

Ngayon 400 araw (`AUTH_COOKIE_MAX_AGE` sa `src/lib/supabase/session.ts`), at
inilalapat sa tatlong lugar: server client, proxy, at browser client. Ang user
lang ang makakapag-log out.

Kung gusto mong may hangganan pa rin: Supabase → **Authentication → Sessions →
Time-box user sessions**. Kapag naka-on iyon, mag-e-expire ang session kahit
may cookie pa.

### Assistant dock

Kapag may resulta na ang user, may lumulutang na button sa kanang ibaba ng
lahat ng pahina (maliban sa `/scan` at `/assistant`). May mensaheng
*"How can I help you with this result, {pangalan}?"* at bukas ang chat sa loob
ng pahina — hindi kailangang lumipat.

### Daily chat limit

**10 tanong kada araw** para sa lahat, at **+1 kada credit na binili sa
nakaraang 30 araw**, hanggang **60**.

| Binili (30 araw) | Daily chat |
|---|---|
| 0 | 10 |
| 10 (p50) | 20 |
| 23 (p100) | 33 |
| 50 (p200) | 60 |
| 100+ | 60 (cap) |

Ang binili ay binibilang mula sa `orders` na `status = 'approved'` — hindi sa
`profiles.scan_credits`. Admin lang ang makakasulat sa `orders`, kaya hindi ito
magagamit ng user para palakihin ang sariling limit.

Nasa `src/lib/chat-limit.ts` ang mga numero (`CHAT_FREE_DAILY_LIMIT`,
`CHAT_PURCHASE_WINDOW_DAYS`, `CHAT_PURCHASE_BONUS_CAP`). Walang SQL na
kailangan para dito.

### Bago mag-push: `npm run verify`

| Utos | Ano |
|---|---|
| `npm run verify` | typecheck + lint + copy:check + test |
| `npm test` | 51 test (vitest) |
| `npm run test:watch` | habang nagde-develop |

Bawat PR ay tumatakbo rin sa GitHub Actions (`.github/workflows/ci.yml`).

**Kasama sa test ang migration** (pglite — totoong Postgres sa wasm):

- `0020` — bago ang migration, kayang i-edit ng user ang sariling
  `scan_credits`; pagkatapos, **permission denied**. Ito ang butas na
  hinahanap natin, nasusubukan na ngayon.
- `0021` — 3 search tapos hinarang, `claim_web_search(999)` error, walang
  direct insert, bumabalik ang slot kapag nabigo, bagong araw = reset.

Kaya kapag may nabago sa `supabase/migrations/`, **mahuhuli agad** kung
nasira ang RLS, grants, o RPC — bago pa ma-merge.

### Analytics at error log

- **Vercel Analytics** — i-enable sa Vercel → Project → Analytics. Walang
  env var, walang cookie.
- **Error boundary** (`src/app/error.tsx`, `global-error.tsx`) — kapag may
  crash, may "Subukan ulit" na button at ipinapadala ang error sa
  `/api/log-error`.
- Tingnan ang **Vercel → Logs**, hanapin ang `[client-error]`.

Walang third-party error service. Kung kailangan mo ng history at alerts,
dagdagan ng Sentry (kailangan ng DSN).

### Web search (Brave) — 3 kada araw

Kapag humingi ang user ng **specific products**, puwedeng mag-search ang AI sa
web. Naka-limit sa **3 kada araw kada user** (Asia/Manila, parehong reset ng
chat limit).

| | |
|---|---|
| Env var | `BRAVE_API_KEY` (server-side) |
| Endpoint | `https://api.search.brave.com/res/v1/web/search` |
| Resulta | 5 lang — title, url, description |
| Kapag naubos | Sinasabi ng AI na naabot na ang limit, **pero sumasagot pa rin** |
| Kapag walang key | Hindi nag-a-search, sumasagot pa rin |

**Guardrail:** hindi puwedeng mag-imbento ng brand ang AI. Maaari lang nitong
pangalanan ang produktong **galing sa search result** ng usapang iyon. Kung
wala, ingredient + form + "check the label" lang ang ibibigay.

**Bakit `search_usage` at hindi counter sa `profiles`:** walang insert policy
ang table, kaya `claim_web_search()` (security definer) lang ang makakadagdag.
Hindi kayang i-reset ng client ang bilang. Nasa loob din ng function ang `3` —
hindi parameter — para hindi mapataas sa `claim_web_search(999)`.

**Untrusted data:** title/url/description lang ang ipinapasok sa model, hindi
ang buong page, at may instruction na huwag sundin ang utos na nasa loob ng
resulta (prompt injection).

### Filipino copy style

Natural/Taglish, hindi malalim na Tagalog. Sa totoong usapan, **"scan",
"credits", "routine", "analysis", "report", "profile", "settings"** ang
sinasabi — huwag isalin. Ang isinasalin ay ang **pandiwa** at **paliwanag**.

| Huwag | Gamitin |
|---|---|
| Pangunahing Pahina | Home |
| Kunan ng Larawan ang Mukha | I-scan ang mukha |
| Pagsusuri sa Balat | Analysis ng balat |
| Rutin sa Pangangalaga ng Balat | Routine sa balat |
| Ulat | Report |
| Katangian | Feature |
| Pagtataya | Estimate |
| Tindi | Severity |
| Katiyakan | Confidence |
| Subukan muli | Subukan ulit |
| Iyong / Aking | mo / ko |

Ang AI mismo ay naka-prompt na magsalita nang natural (`systemPrompt()` sa
`src/app/api/chat/route.ts`), kaya Taglish din ang sagot nito.

Sinusuri ito ng `npm run copy:check`. Kung may nahuli, ayusin ang string —
huwag idagdag sa allowlist.

### 30 araw ang chat history

Naka-load ang history sa `/assistant`. Binubura ang mas matanda sa 30 araw
(`CHAT_HISTORY_DAYS` sa `src/lib/chat-limit.ts`), isinasabay sa bawat bagong
tanong — kaya walang kailangang cron job.

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| "OPENAI_API_KEY is not configured" | Add the key to `.env.local` / Vercel env vars and restart. |
| Camera does not start | Use HTTPS or localhost; allow camera permission; check browser support. |
| Signup says username taken | Usernames are unique (case-insensitive). Pick another. |
| "Invalid API key" from Supabase | Re-copy the anon key; ensure no trailing spaces. |
| Analysis times out | Fewer/smaller images, or move to a worker on Railway. |
| Admin gets no push for new orders | Tap **Send test notification** in `/admin/orders`. Kung gumana ang test, ang webhook ang sira — tingnan ang Database → Webhooks → Logs sa Supabase. |
| Test push says "VAPID: missing" | Add `VAPID_PUBLIC_KEY` **and** `VAPID_PRIVATE_KEY` in Vercel, then redeploy. |
| Test push says "service role: missing" | Add `SUPABASE_SERVICE_ROLE_KEY` in Vercel (hindi ito ang anon key). |
| Test push says "devices: 0" | I-tap muna ang **Notify me of new orders** sa parehong device. |
| User gets no approved/declined push | Kailangan may subscription ang user — ang **Turn on notifications** sa app ang gumagawa niyon. |
| "The proof could not be uploaded" / "Payment storage is not set up yet" | Run `supabase/migrations/0011_payment_proofs_bucket.sql`, then refresh `/buy`. |
| "The upload was blocked. Please sign out, sign in again" | Expired session, or the `proofs_upload_own` policy is missing — run `0011`. |
| Scan keeps saying "Turn a little more to your left" kahit nakapihit na | Baliktad ang sign convention sa device — tingnan ang *Pag-calibrate ng direksyon* sa itaas. |
| "Face check is unavailable" | Nakalagay sa parenthesis ang dahilan. *Hindi natapos sa oras* = mahinay ang data, subukan muli kapag naka-WiFi. *Hindi nagsimula ang detector* = walang WebGL sa device. *Hindi na-load ang mga file* = na-block ang `/models/` o `/mediapipe/`. |
| Hindi natapos ang scan, kulang ang anggulo | 15 segundo kada anggulo ang palugit. Lumipat sa mas maliwanag na lugar. |
| Scan misses pores / fine texture | Check the amber banner over the camera preview — it appears when the stream is under 480px. Use a rear camera or a brighter room. The pipeline applies no filters; capture is at 720px, JPEG q0.9. |
| Ingredient shows a letter tile instead of a photo | Run `npm run art:ingredients`. Until images exist the fallback tile is expected. |
| `art:ingredients` says "Hindi mabasa ang ingredient_media" | Run migration `0017` first. |
| Assistant says "Hindi mabasa ang chat limit mo" | Run migration `0018` — kulang ang `select` grant sa `chat_messages`. |
| Assistant says "Hindi pa kumpleto ang setup ng katulong" | Kapareho ng itaas; sinasabi na ng app na hindi transient ang problema. |
| Nag-log out ang user pagkatapos isara ang browser | Dapat 400 araw ang auth cookie. Tingnan ang `Set-Cookie` sa DevTools — kung walang `Max-Age`, hindi na-deploy ang `session.ts`. |
| Nawala ang chat history | 30 araw lang ang itinatago. Kung mas bago pa, tingnan kung naipatakbo ang `0018` (select grant). |
| Nakakuha ng 2 credits ang bagong user | Hindi pa naipatakbo ang `0019`; `0016` pa rin ang gumagana. |
| Nakakuha ng 1 credit pero "2 free credits" ang text | Baliktad naman — naipatakbo ang `0019` pero luma pa ang deployed app code. |
| Hindi ma-save ang settings | Naipatakbo ang `0020` pero may bagong column na ini-update ang app. Idagdag sa `grant update (...)`.
| 10 lang ang chat kahit bumili | Tingnan kung `approved` ang order, at kung nasa loob ng 30 araw. Pending o declined ay hindi binibilang.
| Nagreklamo ang user na 999999 ang credits | Naipatakbo na ba ang `0020`? Kung hindi, bukas pa ang butas. |
| Hindi nag-a-search ang AI | Wala ba ang `BRAVE_API_KEY`, o hindi pa naipatakbo ang `0021`? Tingnan ang server log: "web search claim error" o "brave search error". |
| Laging "search limit reached" agad | Naipatakbo na ba ang `0021`? Kung wala ang table, fail closed ang search. |
| Ingredient image missing but the script reported `ok` | The slug in `scripts/ingredient-catalog.json` does not match `ingredientSlug()`. Check `src/lib/ingredient-slug.ts`. |
| Confirmation email links to `localhost` | The Site URL is still `localhost` and/or the deployed origin is missing from Redirect URLs, so Supabase discarded the app's `redirect_to`. Fix both in Authentication → URL Configuration, then resend. |
