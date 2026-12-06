// POST → { imported, lastSyncAt }: pulls the weigh-ins changed since the last sync (one hour of overlap for safety).
import { json, preflight } from '../_shared/cors.ts';
import { requireFoodUser, HttpError } from '../_shared/auth.ts';
import { errorResponse } from '../_shared/errors.ts';
import { serviceDb } from '../_shared/db.ts';
import { freshAccessToken, loadConnection, saveWeighIns } from '../_shared/connections.ts';
import { fetchMeasureGroups, weightRecords, WithingsError } from '../_shared/withings.ts';

const OVERLAP_SECONDS = 3600;

Deno.serve(async (req) => {
  const preflightResponse = preflight(req);
  if (preflightResponse) return preflightResponse;
  if (req.method !== 'POST') return json(req, { error: 'method_not_allowed' }, 405);
  try {
    const userId = await requireFoodUser(req);
    const db = serviceDb();
    const conn = await loadConnection(db, userId);
    if (!conn) throw new HttpError(404, 'not_connected');

    let accessToken: string;
    try {
      accessToken = await freshAccessToken(db, conn);
    } catch (e) {
      if (e instanceof WithingsError) throw new HttpError(409, 'reconnect_required');
      throw e;
    }
    const countImported = async () => (await db.select('records', { user_id: `eq.${userId}`, deleted: 'eq.false', id: 'like.weight:withings:*' }, 'id')).length;
    /* Nothing imported yet (the first import at connection time may have failed): fetch the whole history, not just the changes. */
    const since = conn.last_sync_at && (await countImported()) > 0 ? Math.max(0, Math.floor(Date.parse(conn.last_sync_at) / 1000) - OVERLAP_SECONDS) : 0;
    const groups = await fetchMeasureGroups(accessToken, since);
    const records = weightRecords(groups);
    const imported = await saveWeighIns(db, userId, records);
    console.log(`withings-sync: since=${since} groups=${groups.length} weightRecords=${records.length} written=${imported}`);

    /* The total of imported weigh-ins, not just this run's (an incremental run usually writes none). */
    const total = await countImported();
    const lastSyncAt = new Date().toISOString();
    await db.update('connections', { user_id: `eq.${userId}`, provider: 'eq.withings' }, { last_sync_at: lastSyncAt, imported_count: total });
    return json(req, { imported, lastSyncAt });
  } catch (e) {
    return errorResponse(req, e);
  }
});
