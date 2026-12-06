import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(join(process.cwd(), 'supabase', 'schema.sql'), 'utf8');
/* SQL comments removed, so assertions do not match text in comments. */
const code = sql.replace(/--[^\n]*/g, '');

/* Each `create [or replace] function` block, from its header to the next `$$;` end. */
function functionBlocks(text) {
  const blocks = [];
  const re = /create\s+(?:or\s+replace\s+)?function\s+([\w.]+)\s*\(([\s\S]*?)\$\$;/gi;
  let m;
  while ((m = re.exec(text))) blocks.push({ name: m[1], body: m[0] });
  return blocks;
}

describe('supabase/schema.sql', () => {
  it('guards on the platform schema first', () => {
    expect(code.indexOf("to_regprocedure('public.has_app(text)')")).toBeGreaterThan(-1);
    expect(code.indexOf("to_regprocedure('public.app_role(text)')")).toBeGreaterThan(-1);
    expect(code.indexOf('raise exception')).toBeLessThan(code.indexOf('create schema if not exists food_tracking'));
  });

  it('keeps the records table and its checks', () => {
    expect(code).toMatch(/create table if not exists food_tracking\.records/);
    expect(code).toMatch(/check \(kind in \('meal', 'weight', 'profile'\)\)/);
    expect(code).toMatch(/primary key \(user_id, id\)/);
    expect(code).toMatch(/create index if not exists records_user_updated_idx/);
  });

  it('gates the records policy on has_app(food), not on the raw JWT', () => {
    expect(code).toMatch(/drop policy if exists "own records" on food_tracking\.records/);
    expect(code).toMatch(/public\.has_app\('food'\)/);
    expect(code).not.toMatch(/auth\.jwt\(\)/);
    expect(code).not.toMatch(/food-tracking/);
  });

  it('connections is closed to the browser roles: RLS on, no policy, all privileges revoked', () => {
    expect(code).toMatch(/alter table food_tracking\.connections enable row level security/);
    expect(code).not.toMatch(/create policy[^;]*food_tracking\.connections/);
    expect(code).toMatch(/revoke all on food_tracking\.connections from anon, authenticated/);
    expect(code).toMatch(/grant select, insert, update, delete on food_tracking\.connections to service_role/);
    expect(code).not.toMatch(/grant[^;]*on food_tracking\.connections to (anon|authenticated)/);
  });

  it('connections keeps the columns and the provider check', () => {
    for (const column of ['provider_user_id', 'access_token', 'refresh_token', 'expires_at', 'scope', 'connected_at', 'last_sync_at', 'imported_count']) {
      expect(code).toMatch(new RegExp(`\\b${column}\\b`));
    }
    expect(code).toMatch(/provider\s+text\s+not null check \(provider in \('withings'\)\)/);
    expect(code).toMatch(/primary key \(user_id, provider\)/);
  });

  it('my_connections is security definer with an empty search_path, scoped to the caller, and granted to authenticated only', () => {
    const block = functionBlocks(code).find((f) => f.name === 'food_tracking.my_connections');
    expect(block).toBeDefined();
    expect(block.body).toMatch(/security definer/);
    expect(block.body).toMatch(/set search_path = ''/);
    expect(block.body).toMatch(/public\.has_app\('food'\)/);
    expect(block.body).toMatch(/c\.user_id = \(select auth\.uid\(\)\)/);
    expect(block.body).toMatch(/returns table \(provider text, connected_at timestamptz, last_sync_at timestamptz, imported_count int\)/);
    expect(code).toMatch(/revoke all on function food_tracking\.my_connections\(\) from public, anon/);
    expect(code).toMatch(/grant execute on function food_tracking\.my_connections\(\) to authenticated/);
  });

  it('keepalive exists and is callable without a sign-in', () => {
    expect(code).toMatch(/create or replace function food_tracking\.keepalive\(\)/);
    expect(code).toMatch(/grant execute on function food_tracking\.keepalive\(\) to anon, authenticated/);
  });

  it('delete_account_data removes the user rows and is not callable by browser roles', () => {
    const block = functionBlocks(code).find((f) => f.name === 'food_tracking.delete_account_data');
    expect(block).toBeDefined();
    expect(block.body).toMatch(/security definer/);
    expect(block.body).toMatch(/set search_path = ''/);
    expect(block.body).toMatch(/delete from food_tracking\.connections where user_id = uid/);
    expect(block.body).toMatch(/delete from food_tracking\.records where user_id = uid/);
    expect(code).toMatch(/revoke all on function food_tracking\.delete_account_data\(uuid\) from public, anon, authenticated/);
  });

  it('every SECURITY DEFINER function sets an empty search_path', () => {
    const definers = functionBlocks(code).filter((f) => /security\s+definer/i.test(f.body));
    expect(definers.length).toBeGreaterThanOrEqual(2);
    for (const f of definers) {
      expect(f.body, f.name).toMatch(/set search_path = ''/);
    }
  });

  it('is written to be safe to re-run', () => {
    expect(code).toMatch(/create schema if not exists/);
    expect(code).toMatch(/create table if not exists food_tracking\.connections/);
    expect(code).toMatch(/drop policy if exists/);
  });
});
