/* Connections to other services (Withings). The browser never sees a token: it asks the Edge Functions (supabase/functions)
   to start, sync or drop a connection, and reads back what the database exposes through `food_tracking.my_connections()`.
   Only two calls of the platform client are used: `client.rest(path, { method, body, schema })` and
   `client.functions(name, { method, body })`, which return parsed JSON and throw an Error on a non-2xx answer. */

const WITHINGS_AUTHORIZE_PREFIX = 'https://account.withings.com/';

const notConnected = () => ({ connected: false, connectedAt: null, lastSyncAt: null, importedCount: 0 });

export function createConnections({ client }) {
  return {
    /* { withings: { connected, connectedAt, lastSyncAt, importedCount } } for the signed-in user. */
    async status() {
      const rows = await client.rest('/rest/v1/rpc/my_connections', { method: 'POST', body: {}, schema: 'food_tracking' });
      const row = (Array.isArray(rows) ? rows : []).find((r) => r.provider === 'withings');
      return {
        withings: row
          ? { connected: true, connectedAt: row.connected_at ?? null, lastSyncAt: row.last_sync_at ?? null, importedCount: Number(row.imported_count) || 0 }
          : notConnected(),
      };
    },

    /* The Withings consent page. The caller navigates there; the callback sends the browser back to the app. */
    async connectWithings() {
      const { url } = await client.functions('withings-authorize', { method: 'POST', body: {} });
      if (typeof url !== 'string' || !url.startsWith(WITHINGS_AUTHORIZE_PREFIX)) throw new Error('Unexpected authorization URL');
      return url;
    },

    /* Imports the weigh-ins changed since the last sync: { imported, lastSyncAt }. */
    syncWithings() {
      return client.functions('withings-sync', { method: 'POST', body: {} });
    },

    /* Forgets the Withings connection on the server. The weigh-ins already imported stay. */
    async disconnectWithings() {
      await client.functions('withings-disconnect', { method: 'POST', body: {} });
      return { ok: true };
    },
  };
}
