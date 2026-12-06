import { describe, expect, it, vi } from 'vitest';
import { createConnections } from '../../src/services/connections.js';

/* Fake of the platform client: records each call and answers from a script. */
const fakeClient = (answers = {}) => {
  const calls = [];
  return {
    calls,
    rest: vi.fn(async (path, options) => {
      calls.push({ kind: 'rest', path, options });
      return answers.rest?.(path, options);
    }),
    functions: vi.fn(async (name, options) => {
      calls.push({ kind: 'functions', name, options });
      return answers.functions?.(name, options);
    }),
  };
};

describe('connections service', () => {
  it('status reads my_connections in the food_tracking schema', async () => {
    const client = fakeClient({
      rest: () => [{ provider: 'withings', connected_at: '2026-01-01T00:00:00Z', last_sync_at: '2026-12-06T08:00:00Z', imported_count: '42' }],
    });
    const status = await createConnections({ client }).status();
    expect(client.rest).toHaveBeenCalledWith('/rest/v1/rpc/my_connections', { method: 'POST', body: {}, schema: 'food_tracking' });
    expect(status).toEqual({
      withings: { connected: true, connectedAt: '2026-01-01T00:00:00Z', lastSyncAt: '2026-12-06T08:00:00Z', importedCount: 42 },
    });
  });

  it('status reports not connected when there is no row', async () => {
    const client = fakeClient({ rest: () => [] });
    expect(await createConnections({ client }).status()).toEqual({
      withings: { connected: false, connectedAt: null, lastSyncAt: null, importedCount: 0 },
    });
  });

  it('status tolerates a null answer', async () => {
    const client = fakeClient({ rest: () => null });
    expect((await createConnections({ client }).status()).withings.connected).toBe(false);
  });

  it('status lets a platform error through', async () => {
    const client = fakeClient({ rest: () => { throw new Error('permission denied'); } });
    await expect(createConnections({ client }).status()).rejects.toThrow('permission denied');
  });

  it('connectWithings returns the Withings URL from withings-authorize', async () => {
    const url = 'https://account.withings.com/oauth2_user/authorize2?state=abc';
    const client = fakeClient({ functions: () => ({ url }) });
    expect(await createConnections({ client }).connectWithings()).toBe(url);
    expect(client.functions).toHaveBeenCalledWith('withings-authorize', { method: 'POST', body: {} });
  });

  it('connectWithings refuses any URL that is not Withings', async () => {
    const client = fakeClient({ functions: () => ({ url: 'https://evil.example/steal' }) });
    await expect(createConnections({ client }).connectWithings()).rejects.toThrow('Unexpected authorization URL');
    const missing = fakeClient({ functions: () => ({}) });
    await expect(createConnections({ client: missing }).connectWithings()).rejects.toThrow('Unexpected authorization URL');
  });

  it('syncWithings calls withings-sync and returns its answer', async () => {
    const answer = { imported: 3, lastSyncAt: '2026-12-06T10:00:00Z' };
    const client = fakeClient({ functions: () => answer });
    expect(await createConnections({ client }).syncWithings()).toEqual(answer);
    expect(client.functions).toHaveBeenCalledWith('withings-sync', { method: 'POST', body: {} });
  });

  it('syncWithings lets a function error through', async () => {
    const client = fakeClient({ functions: () => { throw new Error('reconnect_required'); } });
    await expect(createConnections({ client }).syncWithings()).rejects.toThrow('reconnect_required');
  });

  it('disconnectWithings calls withings-disconnect and reports ok', async () => {
    const client = fakeClient({ functions: () => ({ ok: true }) });
    expect(await createConnections({ client }).disconnectWithings()).toEqual({ ok: true });
    expect(client.functions).toHaveBeenCalledWith('withings-disconnect', { method: 'POST', body: {} });
  });

  it('uses only the two platform client methods', () => {
    const client = fakeClient();
    const service = createConnections({ client });
    expect(Object.keys(service).sort()).toEqual(['connectWithings', 'disconnectWithings', 'status', 'syncWithings']);
    expect(client.calls).toEqual([]);
  });
});
