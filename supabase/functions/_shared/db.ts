/* Service-role access to the food_tracking schema through PostgREST, with plain fetch (no client library).
   Only the Edge Functions use it: the connections table is closed to browser roles. */
import { requiredEnv } from './env.ts';

export type Filter = Record<string, string>;

export class DbError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const SCHEMA = 'food_tracking';

function query(filters: Filter, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams({ ...filters, ...extra });
  return params.toString();
}

export function serviceDb() {
  const base = requiredEnv('SUPABASE_URL').replace(/\/$/, '') + '/rest/v1';
  const key = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');

  async function call(table: string, qs: string, { method = 'GET', body, prefer }: { method?: string; body?: unknown; prefer?: string } = {}) {
    const profile = method === 'GET' ? { 'Accept-Profile': SCHEMA } : { 'Content-Profile': SCHEMA };
    const res = await fetch(`${base}/${table}${qs ? '?' + qs : ''}`, {
      method,
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        ...profile,
        ...(prefer ? { Prefer: prefer } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new DbError(res.status, text.slice(0, 300) || `database error ${res.status}`);
    return text ? JSON.parse(text) : null;
  }

  return {
    select: (table: string, filters: Filter, columns = '*') =>
      call(table, query(filters, { select: columns })) as Promise<Record<string, unknown>[]>,
    /* Insert or replace rows by primary key. */
    upsert: (table: string, rows: Record<string, unknown>[], onConflict: string) =>
      rows.length ? call(table, `on_conflict=${onConflict}`, { method: 'POST', body: rows, prefer: 'resolution=merge-duplicates,return=minimal' }) : Promise.resolve(null),
    update: (table: string, filters: Filter, values: Record<string, unknown>) =>
      call(table, query(filters), { method: 'PATCH', body: values, prefer: 'return=minimal' }),
    remove: (table: string, filters: Filter) => call(table, query(filters), { method: 'DELETE', prefer: 'return=minimal' }),
  };
}

export type ServiceDb = ReturnType<typeof serviceDb>;
