import fs from "node:fs";
import path from "node:path";

const MIGRATIONS = path.join(process.cwd(), "supabase", "migrations");
const OUTPUT = path.join(process.cwd(), "supabase", "RUN_ALL.sql");

const files = fs
  .readdirSync(MIGRATIONS)
  .filter((name) => name.endsWith(".sql"))
  .sort();

const header = `-- ============================================================================
--  RUN_ALL.sql — para sa BAGONG Supabase project
-- ============================================================================
--
--  Ito ang LAHAT ng migration, 0001 hanggang ${files.at(-1)?.slice(0, 4)}, sa tamang
--  pagkakasunod-sunod. Isang paste lang.
--
--  PAANO GAMITIN
--    1. Bagong Supabase project
--    2. SQL Editor -> New query
--    3. I-paste ang BUONG file na ito
--    4. Run
--
--  HUWAG gamitin ito sa existing project na may data. Doon, PREFLIGHT.sql
--  muna, tapos RUN_PENDING.sql.
--
--  Bakit kasama ang luma: ang 0001-0023 ang nagtatag ng profiles, chat,
--  push, search, at ng payment-proofs bucket na ginagamit pa rin. Ang 0024
--  ang nagtatanggal ng skincare. Kaya tama pa rin ang dulo.
--
--  Ligtas ulitin. Idempotent lahat.
-- ============================================================================

`;

const parts = files.map((file) => {
  const sql = fs.readFileSync(path.join(MIGRATIONS, file), "utf8").trim();
  const bar = "=".repeat(74);
  return `-- ${bar}\n-- ${file}\n-- ${bar}\n\n${sql}\n`;
});

fs.writeFileSync(OUTPUT, header + parts.join("\n"));
const lines = fs.readFileSync(OUTPUT, "utf8").split("\n").length;
console.log(`✅ supabase/RUN_ALL.sql — ${lines} linya, ${files.length} migration`);
