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
];

const HEADER = `-- ============================================================================
--  RUN_PENDING.sql
--  Limang migration na hindi pa naipapatakbo sa Supabase.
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
--
--  HINDI ITO ANG MIGRATION SOURCE. Generated ito mula sa:
--    supabase/migrations/0019_single_welcome_credit.sql
--    supabase/migrations/0020_profile_update_column_grants.sql
--    supabase/migrations/0021_web_search_usage.sql
--    supabase/migrations/0022_web_search_limit_5.sql
--    supabase/migrations/0023_openai_scan_images.sql
--  I-regenerate: npm run sql:pending
-- ============================================================================
`;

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
  const sql = buildPendingSql();
  fs.writeFileSync(OUTPUT, sql);
  console.log(`✅ ${path.relative(process.cwd(), OUTPUT)} — ${sql.split("\n").length} linya`);
}
