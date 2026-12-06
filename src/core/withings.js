/* Pure helpers for the Withings connection in the app (no DOM, no network). The server side lives in
   supabase/functions/_shared/withings-map.js (mapping and signed state). */

export const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

/* The Withings callback sends the browser back to `#/connections?withings=ok` or `=error`. Returns 'ok', 'error' or null. */
export function parseWithingsReturn(hash) {
  const query = String(hash || '').split('?')[1] || '';
  const value = new URLSearchParams(query).get('withings');
  return value === 'ok' || value === 'error' ? value : null;
}

/* True when the last sync is missing or older than a day: the app then syncs Withings once when the screen opens. */
export function syncIsDue(lastSyncAt, now = Date.now()) {
  if (!lastSyncAt) return true;
  const at = Date.parse(lastSyncAt);
  return Number.isNaN(at) || now - at > STALE_AFTER_MS;
}
