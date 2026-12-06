/* Withings Public API calls: the OAuth 2.0 authorization code flow and the measurement history.
   Withings answers HTTP 200 with a `status` field (0 = ok), so every response is checked on `status`. */
import { requiredEnv } from './env.ts';
import { mapMeasureGroups } from './withings-map.js';

export const AUTHORIZE_URL = 'https://account.withings.com/oauth2_user/authorize2';
export const API_URL = 'https://wbsapi.withings.net';
export const SCOPE = 'user.metrics';
/* Weight (1), fat mass (8), muscle mass (76). */
export const MEAS_TYPES = '1,8,76';

export class WithingsError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export type Tokens = {
  providerUserId: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  scope: string;
};

type Json = { status?: number; body?: any; error?: string };

async function readJson(res: Response): Promise<Json> {
  try {
    return await res.json();
  } catch {
    throw new WithingsError(res.status, 'Withings returned an unreadable response');
  }
}

function clientCredentials() {
  return { client_id: requiredEnv('WITHINGS_CLIENT_ID'), client_secret: requiredEnv('WITHINGS_CLIENT_SECRET') };
}

/* The redirect URI registered on the Withings developer app (must match exactly, both at authorize and token time). */
export function callbackUrl(): string {
  return requiredEnv('SUPABASE_URL').replace(/\/$/, '') + '/functions/v1/withings-callback';
}

export function authorizeUrl(state: string): string {
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: requiredEnv('WITHINGS_CLIENT_ID'),
    scope: SCOPE,
    redirect_uri: callbackUrl(),
    state,
  }).toString();
  return url.toString();
}

function tokensFrom(json: Json): Tokens {
  if (json.status !== 0 || !json.body) throw new WithingsError(json.status ?? 0, `Withings token request failed (status ${json.status})`);
  const b = json.body;
  return {
    providerUserId: b.userid !== undefined ? String(b.userid) : '',
    accessToken: String(b.access_token),
    refreshToken: String(b.refresh_token),
    expiresAt: new Date(Date.now() + Number(b.expires_in || 3600) * 1000).toISOString(),
    scope: String(b.scope || SCOPE),
  };
}

async function tokenRequest(params: Record<string, string>): Promise<Tokens> {
  const res = await fetch(`${API_URL}/v2/oauth2`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...clientCredentials(), action: 'requesttoken', ...params }),
  });
  return tokensFrom(await readJson(res));
}

export function exchangeCode(code: string, redirectUri: string): Promise<Tokens> {
  return tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri });
}

/* Withings rotates refresh tokens: the returned refreshToken replaces the old one and must be stored at once. */
export function refreshTokens(refreshToken: string): Promise<Tokens> {
  return tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken });
}

/* Best effort: the local disconnect does not depend on it. The action name follows the Withings reference
   ("OAuth 2.0 - Revoke user access"); not verified against a live account yet. */
export async function revokeAccess(accessToken: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/v2/oauth2`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ...clientCredentials(), action: 'revoke', token: accessToken }),
    });
    return (await readJson(res)).status === 0;
  } catch {
    return false;
  }
}

export type MeasureGroup = { grpid: number; date: number; created?: number; modified?: number; timezone?: string; measures: { value: number; type: number; unit: number }[] };

/* Every measure group changed since `lastUpdate` (unix seconds; 0 = the whole history), following `more`/`offset`. */
export async function fetchMeasureGroups(accessToken: string, lastUpdate = 0): Promise<MeasureGroup[]> {
  const groups: MeasureGroup[] = [];
  let offset: number | undefined;
  for (let page = 0; page < 1000; page++) {
    const params = new URLSearchParams({ action: 'getmeas', meastypes: MEAS_TYPES, category: '1', lastupdate: String(lastUpdate) });
    if (offset !== undefined) params.set('offset', String(offset));
    const res = await fetch(`${API_URL}/measure`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params,
    });
    const json = await readJson(res);
    if (json.status !== 0) throw new WithingsError(json.status ?? 0, `Withings measure request failed (status ${json.status})`);
    groups.push(...(json.body?.measuregrps ?? []));
    if (!json.body?.more) break;
    offset = Number(json.body.offset);
  }
  return groups;
}

/* Weight records of a set of measure groups, ready for food_tracking.records. */
export function weightRecords(groups: MeasureGroup[], tz = 'UTC') {
  return mapMeasureGroups(groups, { tz });
}
