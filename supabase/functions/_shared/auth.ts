/* Caller check for the authenticated functions: the Supabase Auth API verifies the access token (signature and expiry),
   then the `app_access` claim must include the `food` app. */
import { requiredEnv } from './env.ts';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function bearerToken(req: Request): string {
  const match = (req.headers.get('Authorization') ?? '').match(/^Bearer\s+(.+)$/i);
  if (!match) throw new HttpError(401, 'not_signed_in');
  return match[1];
}

/* Payload of a JWT. Only read after the Auth API has accepted the token. */
export function jwtPayload(token: string): Record<string, unknown> {
  const body = token.split('.')[1];
  if (!body) throw new HttpError(401, 'invalid_token');
  const padded = body.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(body.length / 4) * 4, '=');
  try {
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))));
  } catch {
    throw new HttpError(401, 'invalid_token');
  }
}

/* Same rule as public.has_app(): the claim is an object keyed by app id (or a list of ids). */
export function hasApp(claims: unknown, app: string): boolean {
  if (Array.isArray(claims)) return claims.includes(app);
  return !!claims && typeof claims === 'object' && Object.prototype.hasOwnProperty.call(claims, app);
}

/* Returns the user id of a signed-in user of the food app; throws HttpError otherwise. */
export async function requireFoodUser(req: Request): Promise<string> {
  const token = bearerToken(req);
  const res = await fetch(`${requiredEnv('SUPABASE_URL').replace(/\/$/, '')}/auth/v1/user`, {
    headers: { apikey: requiredEnv('SUPABASE_ANON_KEY'), Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new HttpError(401, 'session_expired');
  const user = await res.json();
  if (!user?.id) throw new HttpError(401, 'session_expired');
  if (!hasApp(jwtPayload(token).app_access, 'food')) throw new HttpError(403, 'no_access');
  return String(user.id);
}
