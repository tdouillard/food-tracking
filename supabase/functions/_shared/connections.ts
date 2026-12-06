/* Server side of the Withings connection: the stored tokens, their refresh, and writing the weigh-ins to the records. */
import { type ServiceDb } from './db.ts';
import { refreshTokens, type Tokens } from './withings.ts';

export type Connection = {
  user_id: string;
  provider: string;
  provider_user_id: string;
  access_token: string;
  refresh_token: string;
  expires_at: string | null;
  scope: string;
  connected_at: string;
  last_sync_at: string | null;
  imported_count: number;
};

const REFRESH_MARGIN_MS = 5 * 60 * 1000;

export async function loadConnection(db: ServiceDb, userId: string): Promise<Connection | null> {
  const rows = await db.select('connections', { user_id: `eq.${userId}`, provider: 'eq.withings' });
  return (rows[0] as Connection | undefined) ?? null;
}

/* Inserts or replaces the connection row (service role; the user id is explicit because there is no JWT here). */
export async function saveTokens(db: ServiceDb, userId: string, tokens: Tokens, extra: Partial<Connection> = {}) {
  await db.upsert('connections', [{
    user_id: userId,
    provider: 'withings',
    provider_user_id: tokens.providerUserId,
    access_token: tokens.accessToken,
    refresh_token: tokens.refreshToken,
    expires_at: tokens.expiresAt,
    scope: tokens.scope,
    ...extra,
  }], 'user_id,provider');
}

/* A usable access token. Withings rotates the refresh token on every refresh, so the new pair is saved before use. */
export async function freshAccessToken(db: ServiceDb, conn: Connection): Promise<string> {
  const expires = conn.expires_at ? Date.parse(conn.expires_at) : 0;
  if (conn.access_token && expires - REFRESH_MARGIN_MS > Date.now()) return conn.access_token;
  const tokens = await refreshTokens(conn.refresh_token);
  await db.update('connections', { user_id: `eq.${conn.user_id}`, provider: 'eq.withings' }, {
    access_token: tokens.accessToken,
    refresh_token: tokens.refreshToken,
    expires_at: tokens.expiresAt,
    scope: tokens.scope,
  });
  conn.access_token = tokens.accessToken;
  return tokens.accessToken;
}

/* Writes weigh-ins as records dated now, so every device pulls them on its next sync (sync reads by updated_at).
   A weigh-in the user deleted on a device stays deleted: its tombstone is not overwritten. Returns the number written. */
export async function saveWeighIns(db: ServiceDb, userId: string, records: { id: string; kind: string; data: unknown; deleted: boolean }[]): Promise<number> {
  if (!records.length) return 0;
  const tombstones = new Set((await db.select('records', { user_id: `eq.${userId}`, deleted: 'eq.true', id: 'like.weight:withings:*' }, 'id'))
    .map((row) => String(row.id)));
  const now = new Date().toISOString();
  const rows = records
    .filter((r) => !tombstones.has(r.id))
    .map((r) => ({ user_id: userId, id: r.id, kind: r.kind, data: r.data, updated_at: now, deleted: false }));
  for (let i = 0; i < rows.length; i += 200) {
    await db.upsert('records', rows.slice(i, i + 200), 'user_id,id');
  }
  return rows.length;
}
