// GET (no JWT: Withings redirects the browser here; verify_jwt = false in supabase/config.toml). Verifies the signed
// state, exchanges the code, stores the connection, imports the whole weight history, then sends the browser back to the app.
import { siteUrl, requiredEnv } from '../_shared/env.ts';
import { serviceDb } from '../_shared/db.ts';
import { loadConnection, saveTokens, saveWeighIns } from '../_shared/connections.ts';
import { callbackUrl, exchangeCode, fetchMeasureGroups, weightRecords } from '../_shared/withings.ts';
import { verifyState } from '../_shared/withings-map.js';

const back = (result: 'ok' | 'error') => Response.redirect(`${siteUrl()}/#/connections?withings=${result}`, 302);

Deno.serve(async (req) => {
  // Withings checks the registered URL with a HEAD/POST and expects a 200: answer it without touching anything.
  if (req.method === 'HEAD' || req.method === 'POST') return new Response('ok', { status: 200 });
  if (req.method !== 'GET') return new Response('Method not allowed', { status: 405 });
  const params = new URL(req.url).searchParams;
  const code = params.get('code');
  const token = params.get('state');
  if (params.has('error') || !code || !token) return back('error');

  try {
    const { uid } = (await verifyState(token, requiredEnv('STATE_SECRET'))) as { uid: string };
    const tokens = await exchangeCode(code, callbackUrl());
    const db = serviceDb();
    const now = new Date().toISOString();
    const previous = await loadConnection(db, uid);
    /* last_sync_at stays empty until the history is imported: if the import below fails, the next sync fetches everything. */
    await saveTokens(db, uid, tokens, { connected_at: previous ? previous.connected_at : now, last_sync_at: null, imported_count: 0 });

    const groups = await fetchMeasureGroups(tokens.accessToken, 0);
    const written = await saveWeighIns(db, uid, weightRecords(groups));
    await db.update('connections', { user_id: `eq.${uid}`, provider: 'eq.withings' }, { imported_count: written, last_sync_at: now });
    return back('ok');
  } catch (e) {
    console.error('withings callback', e instanceof Error ? e.message : 'unknown error');
    return back('error');
  }
});
