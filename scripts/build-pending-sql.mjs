import fs from "node:fs";
import path from "node:path";

const MIGRATIONS = path.join(process.cwd(), "supabase", "migrations");
const OUTPUT = path.join(process.cwd(), "supabase", "RUN_PENDING.sql");

const SECTIONS = [
  { file: "0019_single_welcome_credit.sql", title: "0019 — welcome credit: 2 → 1" },
  { file: "0020_profile_update_column_grants.sql", title: "0020 — profiles: column-level update grants" },
  { file: "0021_web_search_usage.sql", title: "0021 — search_usage + claim_web_search(): 3 kada araw" },
  { file: "0022_web_search_limit_5.sql", title: "0022 — search limit: 3 -> 5 kada araw" },
  { file: "0023_openai_scan_images.sql", title: "0023 — private storage para sa OpenAI front photo" },
  { file: "0024_student_ai_reset.sql", title: "0024 — Student AI: alisin ang skincare tables at columns" },
  { file: "0025_student_ai_ledger.sql", title: "0025 — Student AI: plans, trial, subscriptions, credit ledger" },
  { file: "0026_student_ai_payments.sql", title: "0026 — Student AI: payment orders, GCash, G$ quotes, chat data" },
  { file: "0027_student_ai_reserve.sql", title: "0027 — Student AI: reserve, settle, release, trial claim" },
  { file: "0028_student_ai_credit_summary.sql", title: "0028 — Student AI: credit_summary() para sa UI" },
  { file: "0029_student_ai_gcash.sql", title: "0029 — Student AI: GCash order, receipt, approval" },
  { file: "0030_student_ai_images.sql", title: "0030 — Student AI: image generation sa parehong reservation" },
  { file: "0031_student_ai_finance.sql", title: "0031 — Student AI: finance_summary() para sa admin" },
  { file: "0032_student_ai_restore_chat.sql", title: "0032 — Ibalik ang chat_messages kung na-drop" },
  { file: "0033_student_ai_plans_v2.sql", title: "0033 — Student AI: plan v2 (Pro 399/1200) at per-plan limits" },
  { file: "0034_student_ai_accounting.sql", title: "0034 — Student AI: totoong gastos, variance, at service-role-only RPC" },
  { file: "0035_student_ai_gooddollar.sql", title: "0035 — Student AI: GoodDollar sa bagong schema (naka-disable)" },
  { file: "0036_student_ai_finance_v2.sql", title: "0036 — Student AI: finance_summary() v2 (kita kada plan, variance)" },
  { file: "0037_student_ai_openrouter_image_rate.sql", title: "0037 — Student AI: rate row para sa OpenRouter image model" },
  { file: "0038_student_ai_groq_rate.sql", title: "0038 — Student AI: rate row para sa Groq (gpt-oss-120b)" },
  { file: "0039_student_ai_token_usage.sql", title: "0039 — Student AI: token usage sa ledger + ai_usage_summary()" },
  { file: "0040_student_ai_verified_rates.sql", title: "0040 — Student AI: verified na OpenRouter rate card" },
  { file: "0041_student_ai_uniform_limits.sql", title: "0041 — Student AI: parehong allowance sa lahat ng plan" },
  { file: "0042_student_ai_stale_reservations.sql", title: "0042 — Student AI: reaper para sa naiwang reservation" },
  { file: "0043_student_ai_conversations.sql", title: "0043 — Student AI: listahan ng usapan" },
  { file: "0044_student_ai_documents.sql", title: "0044 — Student AI: PDF na kalakip" },
  { file: "0045_student_ai_trial_no_daily_limit.sql", title: "0045 — Trial: walang daily cap (30 credits kahit isang araw)" },
  { file: "0046_student_ai_files_for_all_plans.sql", title: "0046 — File analysis sa lahat ng plan (kasama ang trial)" },
  { file: "0047_student_ai_document_chunks.sql", title: "0047 — Chunks ng file para mabasa ang buo" },
  { file: "0048_student_ai_bigger_context.sql", title: "0048 — 64,000 input at 8,192 output sa lahat ng plan" },
  { file: "0049_student_ai_chunk_notes.sql", title: "0049 — Note kada pahina para mabasa ang buong file" },
  { file: "0050_student_ai_ocr_rate.sql", title: "0050 — Bayad sa OCR (vision model rates)" },
  { file: "0051_student_ai_groq_vision_model.sql", title: "0051 — Tamang vision model ng Groq" },
  { file: "0052_student_ai_antseed_rates.sql", title: "0052 — Antseed rate card" },
  { file: "0053_student_ai_pinned_conversations.sql", title: "0053 — Pin ang mga usapan sa taas" },
  { file: "0054_student_ai_chat_image_storage.sql", title: "0054 — Private storage para maipasa ang orihinal na chat image" },
];

const HEADER = `-- ============================================================================
--  RUN_PENDING.sql
--  Mga migration na hindi pa naipapatakbo sa Supabase.
-- ============================================================================
--
--  PAANO GAMITIN
--    1. Supabase Dashboard -> SQL Editor -> New query
--    2. I-paste ang BUONG file na ito
--    3. Run
--    4. Dapat lumabas: "Success. No rows returned"
--
--  Ligtas ulitin. Idempotent lahat (create or replace / if not exists /
--  drop policy if exists).
--
--  ANO ANG GINAGAWA
--    0019  welcome credit: 2 -> 1
--    0020  Isinasara ang butas sa profiles: dating kayang i-edit ng user ang
--          sariling scan_credits at i-reset ang welcome_credits_claimed.
--          Pagkatapos nito, apat na settings column lang ang kayang i-update.
--    0021  search_usage table + claim_web_search(): 3 web search kada araw.
--    0022  Itinaas ang search limit: 3 -> 5 kada araw. Function lang ang
--          pinapalitan; buhay pa rin ang table, policy, at grant ng 0021.
--    0023  Private scan-images bucket at owner-only upload/read/delete policies.
--    0024  Binubura ang skincare tables at profiles columns.
--    0025  Plans, trial campaign, subscriptions, credit lots/entries, usage
--          requests at provider budget. Ang ledger ay append-only.
--    0026  Payment orders, GCash evidence/receipts, G$ quotes, chain events,
--          allocations, assets, jobs, audit at conversations/messages.
--    0027  reserve_credits / settle_credits / release_credits at
--          claim_trial_credits. Bago magpadala ng AI request, may hold muna
--          sa credits at provider budget.
--    0028  credit_summary(): natitirang credits, plan at expiry para sa UI.
--    0029  create_gcash_order, submit_gcash_receipt, review_gcash_order:
--          order -> resibo -> review -> subscription + credits, isang txn.
--    0030  reserve_image_credits + generated-images bucket. Ang larawan ay
--          may takdang halaga kada piraso.
--    0031  finance_summary(): kita, gastos, margin, pending at alerts.
--    0032  ibalik ang chat_messages kung na-drop nang manu-mano.
--
--  HINDI ITO ANG MIGRATION SOURCE. Generated ito mula sa:
--    supabase/migrations/0019_single_welcome_credit.sql
--    supabase/migrations/0020_profile_update_column_grants.sql
--    supabase/migrations/0021_web_search_usage.sql
--    supabase/migrations/0022_web_search_limit_5.sql
--    supabase/migrations/0023_openai_scan_images.sql
--    supabase/migrations/0024_student_ai_reset.sql
--    supabase/migrations/0025_student_ai_ledger.sql
--    supabase/migrations/0026_student_ai_payments.sql
--    supabase/migrations/0027_student_ai_reserve.sql
--    supabase/migrations/0028_student_ai_credit_summary.sql
--    supabase/migrations/0029_student_ai_gcash.sql
--    supabase/migrations/0030_student_ai_images.sql
--    supabase/migrations/0031_student_ai_finance.sql
--    supabase/migrations/0032_student_ai_restore_chat.sql
--  I-regenerate: npm run sql:pending
-- ============================================================================
`;

/** Bawat migration mula 0019 pataas ay dapat nasa SECTIONS. */
export function missingFromPending() {
  const listed = new Set(SECTIONS.map((s) => s.file));
  return fs
    .readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith(".sql") && Number(name.slice(0, 4)) >= 19)
    .filter((name) => !listed.has(name))
    .sort();
}

export function buildPendingSql() {
  const parts = [HEADER];
  for (const section of SECTIONS) {
    const sql = fs.readFileSync(path.join(MIGRATIONS, section.file), "utf8").trim();
    parts.push(
      `\n-- ============================================================================\n-- ${section.title}\n-- ============================================================================\n\n${sql}\n`,
    );
  }
  return parts.join("");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const missing = missingFromPending();
  if (missing.length > 0) {
    console.error(
      `❌ May migration na wala sa SECTIONS ng build-pending-sql.mjs:\n` +
        missing.map((m) => `   - ${m}`).join("\n") +
        `\n   Idagdag ito (may title) bago muling buuin ang RUN_PENDING.sql.`,
    );
    process.exit(1);
  }

  const sql = buildPendingSql();
  fs.writeFileSync(OUTPUT, sql);
  console.log(`✅ ${path.relative(process.cwd(), OUTPUT)} — ${sql.split("\n").length} linya`);
}
