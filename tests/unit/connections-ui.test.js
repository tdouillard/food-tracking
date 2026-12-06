import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../../src/core/i18n.js';
import { renderConnections } from '../../src/ui/connections.js';

const TODAY = '2026-12-06';
const RECENT = new Date().toISOString();
const OLD = '2020-01-01T00:00:00Z';
const URL_WITHINGS = 'https://account.withings.com/oauth2_user/authorize2?state=abc';
const base = { sex: 'female', birthYear: 1990, heightCm: 168, activity: 'light', goalWeightKg: 65, weeklyLossKg: 0.5, startWeightKg: 75 };
const flush = () => new Promise((r) => setTimeout(r, 10));

const connected = (over = {}) => ({ withings: { connected: true, connectedAt: '2026-01-01T00:00:00Z', lastSyncAt: RECENT, importedCount: 42, ...over } });
const notConnected = () => ({ withings: { connected: false, connectedAt: null, lastSyncAt: null, importedCount: 0 } });

/* A fake of services/connections.js: the same four methods, each a spy. */
const fakeService = (over = {}) => ({
  status: vi.fn(async () => connected({ importedCount: 45 })),
  connectWithings: vi.fn(async () => URL_WITHINGS),
  syncWithings: vi.fn(async () => ({ imported: 3, lastSyncAt: RECENT })),
  disconnectWithings: vi.fn(async () => ({ ok: true })),
  ...over,
});

function mountConnections(options = {}) {
  const {
    signedIn = true,
    hasAccess = true,
    ssoEnabled = true,
    service = fakeService(),
    weights = [{ date: TODAY, kg: 85.9, source: 'withings' }],
  } = options;
  /* `status: undefined` (still loading) is a value of its own, so it is read from the options, not defaulted. */
  const status = 'status' in options ? options.status : connected();
  const ctx = {
    state: { profile: base, meals: [], weights, connections: status, connectionsError: '', connectionsBusy: null },
    auth: { signedIn, hasAccess, ssoEnabled, hubUrl: 'https://hub.example/', signIn: vi.fn(async () => {}) },
    connections: signedIn && hasAccess ? service : null,
    win: { location: { assign: vi.fn() } },
    toast: vi.fn(),
    openSheet: vi.fn(),
    closeSheet: vi.fn(),
    setHeader: vi.fn(),
    syncNow: vi.fn(async () => ({ pulled: 0, pushed: 0 })),
    today: () => TODAY,
  };
  const root = document.createElement('div');
  document.body.append(root);
  /* As in app.js: a reload or a rerender draws the screen again from ctx.state. */
  ctx.rerender = () => renderConnections(root, ctx);
  ctx.reload = async () => ctx.rerender();
  ctx.rerender();
  return { ctx, root, service };
}

const findButton = (root, text) => [...root.querySelectorAll('button')].find((b) => b.textContent.includes(text));
const pill = (root) => root.querySelector('.pb-status').textContent.trim();
const inSheet = (ctx) => ctx.openSheet.mock.calls.at(-1)[0];

afterEach(() => {
  document.body.replaceChildren();
  setLanguage('en');
});

describe('connections: states', () => {
  it('not connected: the description, and Connect Withings enabled when signed in with access', () => {
    const { root } = mountConnections({ status: notConnected() });
    expect(pill(root)).toBe('Not connected');
    expect(root.textContent).toContain('Import weigh-ins automatically');
    expect(findButton(root, 'Connect Withings').disabled).toBe(false);
  });

  it('signed out (local only): everything shows, Connect is disabled, and the Hub sign-in is offered', () => {
    const { ctx, root } = mountConnections({ signedIn: false, hasAccess: false, status: notConnected() });
    expect(findButton(root, 'Connect Withings').disabled).toBe(true);
    expect(root.textContent).toContain('Sign in with Hub to connect a service.');
    expect(root.textContent).toContain('Coming soon');
    findButton(root, 'Sign in with Hub').click();
    expect(ctx.auth.signIn).toHaveBeenCalledTimes(1);
  });

  it('without the Hub sign-in configured, the local alert has no sign-in button', () => {
    const { root } = mountConnections({ signedIn: false, hasAccess: false, ssoEnabled: false, status: notConnected() });
    expect(findButton(root, 'Sign in with Hub')).toBeUndefined();
  });

  it('connecting: skeletons while the status is still loading', () => {
    const { root } = mountConnections({ status: undefined });
    expect(pill(root)).toBe('Connecting');
    expect(root.querySelectorAll('.skeleton')).toHaveLength(2);
  });

  it('connected: last sync, the weigh-ins imported, and what is shared with the app', () => {
    const { root } = mountConnections();
    expect(pill(root)).toBe('Connected');
    expect(root.querySelector('.kv-grid').textContent).toContain('Weigh-ins imported');
    expect(root.querySelector('.kv-grid').textContent).toContain('42');
    const scopes = [...root.querySelectorAll('.scopes li')].map((li) => li.textContent);
    expect(scopes).toEqual(['Weight', 'Body composition (read only)']);
  });

  it('lists the services coming soon and the latest weight with its source', () => {
    const { root } = mountConnections();
    expect(root.querySelectorAll('.soon-row')).toHaveLength(3);
    expect(root.textContent).toContain('Garmin Connect');
    expect(root.textContent).toContain('Latest weight in the app: 85.9 kg, from Withings.');
  });

  it('a status error from the service is shown inline', () => {
    const { ctx, root } = mountConnections({ status: null });
    ctx.state.connectionsError = 'permission denied';
    ctx.rerender();
    const alert = root.querySelector('.pb-alert--bad');
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent).toContain('permission denied');
  });

  it('renders in French too', () => {
    setLanguage('fr');
    const { root } = mountConnections({ status: notConnected() });
    expect(root.textContent).toContain('Connecter Withings');
    expect(root.textContent).not.toMatch(/\{\w+\}|undefined|NaN/);
  });
});

describe('connections: consent and the redirect to Withings', () => {
  it('Connect opens the consent sheet; Allow asks the server for the page and goes there', async () => {
    const { ctx, root, service } = mountConnections({ status: notConnected() });
    findButton(root, 'Connect Withings').click();
    expect(ctx.openSheet).toHaveBeenCalledTimes(1);
    const sheet = inSheet(ctx);
    expect(sheet.textContent).toContain('Allow access to Withings');
    expect(sheet.textContent).toContain('Body composition (fat and muscle mass)');

    findButton(sheet, 'Allow access').click();
    await flush();
    expect(ctx.closeSheet).toHaveBeenCalled();
    expect(service.connectWithings).toHaveBeenCalledTimes(1);
    expect(ctx.win.location.assign).toHaveBeenCalledWith(URL_WITHINGS);
  });

  it('Cancel in the consent sheet does nothing', async () => {
    const { ctx, root, service } = mountConnections({ status: notConnected() });
    findButton(root, 'Connect Withings').click();
    findButton(inSheet(ctx), 'Cancel').click();
    await flush();
    expect(service.connectWithings).not.toHaveBeenCalled();
    expect(ctx.win.location.assign).not.toHaveBeenCalled();
  });

  it('a failed start shows an inline error and a toast, and stays on the page', async () => {
    const service = fakeService({ connectWithings: vi.fn(async () => { throw new Error('Unexpected authorization URL'); }) });
    const { ctx, root } = mountConnections({ status: notConnected(), service });
    findButton(root, 'Connect Withings').click();
    findButton(inSheet(ctx), 'Allow access').click();
    await flush();
    expect(ctx.win.location.assign).not.toHaveBeenCalled();
    expect(ctx.toast).toHaveBeenLastCalledWith('Could not start the Withings connection. Try again.', 'error');
    expect(root.textContent).toContain('Something went wrong: Unexpected authorization URL');
  });
});

describe('connections: sync', () => {
  it('shows the spinner and waits while syncing, then reports the new weigh-ins', async () => {
    let finish;
    const service = fakeService({ syncWithings: vi.fn(() => new Promise((resolve) => { finish = resolve; })) });
    const { ctx, root } = mountConnections({ service });

    findButton(root, 'Sync now').click();
    await flush();
    const busy = findButton(root, 'Syncing');
    expect(busy.disabled).toBe(true);
    expect(busy.querySelector('.pb-spinner')).not.toBeNull();

    finish({ imported: 3, lastSyncAt: RECENT });
    await flush();
    expect(ctx.syncNow).toHaveBeenCalled();
    expect(ctx.toast).toHaveBeenLastCalledWith('Synced. 3 new weigh-ins.');
    expect(service.status).toHaveBeenCalled();
    expect(findButton(root, 'Sync now').disabled).toBe(false);
  });

  it('says so when there is nothing new', async () => {
    const service = fakeService({ syncWithings: vi.fn(async () => ({ imported: 0, lastSyncAt: RECENT })) });
    const { ctx, root } = mountConnections({ service });
    findButton(root, 'Sync now').click();
    await flush();
    expect(ctx.toast).toHaveBeenLastCalledWith('Synced. No new weigh-ins.');
  });

  it('a failed sync shows an error toast and the message inline', async () => {
    const service = fakeService({ syncWithings: vi.fn(async () => { throw new Error('reconnect_required'); }) });
    const { ctx, root } = mountConnections({ service });
    findButton(root, 'Sync now').click();
    await flush();
    expect(ctx.toast).toHaveBeenLastCalledWith('Sync failed. Try again in a moment.', 'error');
    expect(root.querySelector('.pb-alert--bad').textContent).toContain('reconnect_required');
  });

  it('syncs once, quietly, when the last sync is over a day old', async () => {
    const service = fakeService();
    const { ctx } = mountConnections({ service, status: connected({ lastSyncAt: OLD }) });
    await flush();
    await flush();
    expect(service.syncWithings).toHaveBeenCalledTimes(1);
    expect(ctx.toast).not.toHaveBeenCalled();
  });

  it('does not sync on open when the last sync is recent', async () => {
    const service = fakeService();
    mountConnections({ service });
    await flush();
    expect(service.syncWithings).not.toHaveBeenCalled();
  });
});

describe('connections: disconnect', () => {
  it('asks first, then disconnects; the imported weigh-ins stay', async () => {
    const service = fakeService({ status: vi.fn(async () => notConnected()) });
    const { ctx, root } = mountConnections({ service });

    findButton(root, 'Disconnect').click();
    expect(service.disconnectWithings).not.toHaveBeenCalled();
    const sheet = inSheet(ctx);
    expect(sheet.textContent).toContain('Disconnect Withings?');
    expect(sheet.textContent).toContain('Your 42 imported weigh-ins stay in the app');

    findButton(sheet, 'Disconnect').click();
    await flush();
    expect(service.disconnectWithings).toHaveBeenCalledTimes(1);
    expect(ctx.toast).toHaveBeenLastCalledWith('Withings disconnected. Your weigh-ins stay in the app.');
    expect(pill(root)).toBe('Not connected');
  });

  it('Keep connected leaves the connection alone', async () => {
    const { ctx, root, service } = mountConnections();
    findButton(root, 'Disconnect').click();
    findButton(inSheet(ctx), 'Keep connected').click();
    await flush();
    expect(service.disconnectWithings).not.toHaveBeenCalled();
    expect(pill(root)).toBe('Connected');
  });
});
