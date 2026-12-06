import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/* Minimal .env reader: KEY=value, optional surrounding quotes, # comments. Process env wins. */
export function loadEnv(file = join(ROOT, '.env')) {
  const out = {};
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (m && !line.trim().startsWith('#')) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  return { ...out, ...process.env };
}

/* Server-side settings for the database scripts. Throws with the missing names, so nothing runs half-configured. */
export function requireDbEnv(env = loadEnv()) {
  const missing = ['SUPABASE_URL', 'SUPABASE_DB_PASSWORD'].filter((name) => !env[name]);
  if (missing.length) throw new Error(`Missing ${missing.join(', ')} (set them in .env or the environment; see .env.example)`);
  return env;
}

/* Direct Postgres connection to the shared Supabase project. The host defaults to db.<project-ref>.supabase.co. */
export async function connectDb(env = requireDbEnv()) {
  const { default: pg } = await import('pg');
  const ref = new URL(env.SUPABASE_URL).hostname.split('.')[0];
  const [host, hostPort] = (env.SUPABASE_DB_HOST || `db.${ref}.supabase.co`).split(':');
  const client = new pg.Client({
    host,
    port: Number(env.SUPABASE_DB_PORT) || Number(hostPort) || 5432,
    user: env.SUPABASE_DB_USER || 'postgres',
    password: env.SUPABASE_DB_PASSWORD,
    database: 'postgres',
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();
  return client;
}
