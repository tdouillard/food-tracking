// POST → { ok: true }: forgets the Withings connection (tokens included). The weigh-ins already imported are kept.
import { json, preflight } from '../_shared/cors.ts';
import { requireFoodUser } from '../_shared/auth.ts';
import { errorResponse } from '../_shared/errors.ts';
import { serviceDb } from '../_shared/db.ts';
import { loadConnection } from '../_shared/connections.ts';
import { revokeAccess } from '../_shared/withings.ts';

Deno.serve(async (req) => {
  const preflightResponse = preflight(req);
  if (preflightResponse) return preflightResponse;
  if (req.method !== 'POST') return json(req, { error: 'method_not_allowed' }, 405);
  try {
    const userId = await requireFoodUser(req);
    const db = serviceDb();
    const conn = await loadConnection(db, userId);
    if (conn?.access_token) await revokeAccess(conn.access_token);
    await db.remove('connections', { user_id: `eq.${userId}`, provider: 'eq.withings' });
    return json(req, { ok: true });
  } catch (e) {
    return errorResponse(req, e);
  }
});
