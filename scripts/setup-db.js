import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, connectDb, requireDbEnv } from './env.js';

/* Creates the food_tracking tables, helpers, policies and functions on the shared Supabase project (schema.sql).
   The platform schema (ciam.sql, shared.sql) must already be applied; the guard at the top of schema.sql says so if not.
   `--dry-run` only prints the file that would be applied. */
const SCHEMA_FILE = join(ROOT, 'supabase', 'schema.sql');

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  if (dryRun) {
    console.log(`Dry run: would apply ${SCHEMA_FILE}`);
    return;
  }
  requireDbEnv();
  console.log(`Applying ${SCHEMA_FILE} ...`);
  const db = await connectDb();
  try {
    await db.query(readFileSync(SCHEMA_FILE, 'utf8'));
    const { rows } = await db.query(
      "select count(*)::int as policies from pg_policies where schemaname = 'food_tracking' and tablename in ('records', 'connections')"
    );
    console.log(`Schema food_tracking ready (${rows[0].policies} policies on records and connections)`);
  } finally {
    await db.end();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
