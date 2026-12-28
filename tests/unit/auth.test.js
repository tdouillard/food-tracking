import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HUB_URL, appAccessOf, base64url, beginSignIn, challengeFor, createState, createVerifier, decodeJwtPayload,
  handleCallback, hasApp, redirectUriFor, safeReturnTo,
} from 'hub/kit';
import { APP_ID, OAUTH_STORAGE_KEY, createAuth } from '../../src/auth/session.js';
import { SESSION_KEY, SupabaseClient } from '../../src/services/supabase.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), m };
};
const json = (status, body) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });
const jwt = (payload) => `h.${btoa(JSON.stringify(payload)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}.s`;
const readRepoFile = (path) => readFileSync(resolve(import.meta.dirname, '../..', path), 'utf8');

describe('PKCE', () => {
  it('matches the RFC 7636 example', async () => {
    expect(await challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });
  it('makes url-safe verifiers and states', () => {
    expect(createVerifier()).toMatch(/^[A-Za-z0-9_-]{86}$/);
    expect(createState()).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(base64url(new Uint8Array([251, 255]))).toBe('-_8');
  });
});

describe('Hub sign-in', () => {
  const origin = 'https://food.tdouillard.fr';
  const base = '/';

  it('builds the redirect URI at the root of the app', () => {
    expect(redirectUriFor(origin, base)).toBe('https://food.tdouillard.fr/auth/callback.html');
  });

  it('only returns to same-site paths', () => {
    expect(safeReturnTo('/#/weight', base)).toBe('/#/weight');
    for (const bad of ['https://evil.test', '//evil.test', '/\\evil', undefined, 5]) expect(safeReturnTo(bad, base)).toBe(base);
  });

  it('starts a sign-in under the app key: stores verifier and state, sends only the challenge', async () => {
    const storage = memory();
    const url = new URL(await beginSignIn({ supabaseUrl: 'https://p.supabase.co/', clientId: 'cid', origin, base, returnTo: '/#/log', storage, storageKey: OAUTH_STORAGE_KEY }));
    const pending = JSON.parse(storage.getItem(OAUTH_STORAGE_KEY));
    expect(url.origin + url.pathname).toBe('https://p.supabase.co/auth/v1/oauth/authorize');
    expect(url.searchParams.get('client_id')).toBe('cid');
    expect(url.searchParams.get('redirect_uri')).toBe(redirectUriFor(origin, base));
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('state')).toBe(pending.state);
    expect(url.searchParams.get('code_challenge')).toBe(await challengeFor(pending.verifier));
    expect(url.toString()).not.toContain(pending.verifier);
    expect(pending.returnTo).toBe('/#/log');
  });

  const setup = async (exchange) => {
    const storage = memory();
    await beginSignIn({ supabaseUrl: 'https://p.supabase.co', clientId: 'cid', origin, base, storage, storageKey: OAUTH_STORAGE_KEY });
    const pending = JSON.parse(storage.getItem(OAUTH_STORAGE_KEY));
    const client = { exchangeCode: exchange || (async () => ({})) };
    return { storage, pending, client };
  };
  const finish = (s, params) => handleCallback({ params, client: s.client, storage: s.storage, redirectUri: 'r', base, storageKey: OAUTH_STORAGE_KEY });

  it('exchanges the code with the verifier and clears the pending sign-in', async () => {
    let args;
    const s = await setup(async (a) => { args = a; });
    const result = await finish(s, new URLSearchParams({ code: 'abc', state: s.pending.state }));
    expect(result).toMatchObject({ ok: true, returnTo: base });
    expect(args).toEqual({ code: 'abc', verifier: s.pending.verifier, redirectUri: 'r' });
    expect(s.storage.getItem(OAUTH_STORAGE_KEY)).toBeNull();
  });

  it('refuses a wrong or missing state before contacting the server', async () => {
    let called = false;
    const s = await setup(async () => { called = true; });
    expect((await finish(s, new URLSearchParams({ code: 'abc', state: 'other' }))).reason).toBe('state');
    expect((await finish(s, new URLSearchParams({ code: 'abc' }))).reason).toBe('state');
    expect(called).toBe(false);
  });

  it('reports a refusal by the Hub and other failures', async () => {
    let s = await setup();
    expect((await finish(s, new URLSearchParams({ error: 'access_denied', state: s.pending.state }))).reason).toBe('denied');
    s = await setup();
    expect(await finish(s, new URLSearchParams({ error: 'server_error', error_description: 'boom', state: s.pending.state }))).toMatchObject({ reason: 'error', message: 'boom' });
    s = await setup(async () => { throw new Error('bad code'); });
    expect(await finish(s, new URLSearchParams({ code: 'x', state: s.pending.state }))).toMatchObject({ ok: false, reason: 'error', message: 'bad code' });
  });

  it('brings the user back to the page the sign-in started on', async () => {
    const storage = memory();
    await beginSignIn({ supabaseUrl: 'https://p.supabase.co', clientId: 'cid', origin, base, returnTo: '/#/weight', storage, storageKey: OAUTH_STORAGE_KEY });
    const { state } = JSON.parse(storage.getItem(OAUTH_STORAGE_KEY));
    const result = await handleCallback({ params: `?code=c&state=${state}`, client: { exchangeCode: async () => ({}) }, storage, redirectUri: 'r', base, storageKey: OAUTH_STORAGE_KEY });
    expect(result).toMatchObject({ ok: true, returnTo: '/#/weight' });
  });

  it('keeps the app config and the callback page on the storage keys the app reads', () => {
    const win = {};
    new Function('window', readRepoFile('public/config.js'))(win);
    expect(win.APP_CONFIG).toMatchObject({
      oauthClientId: 'f0912f0f-2278-49bd-aaf7-b19a6e62c6f8',
      hubUrl: DEFAULT_HUB_URL,
      storageKey: SESSION_KEY,
      oauthStorageKey: OAUTH_STORAGE_KEY,
    });
    const callback = readRepoFile('auth/callback.html');
    expect(callback).toContain("from 'hub/kit'");
    expect(callback).toContain('handleCallback(');
    expect(callback).toContain('../config.js');
    expect(callback).not.toMatch(/await import\(/);
  });
});

describe('app access', () => {
  it('reads the app_access claim and tolerates garbage', () => {
    expect(APP_ID).toBe('food');
    expect(decodeJwtPayload('nope')).toBeNull();
    expect(appAccessOf('a.b')).toEqual({});
    expect(appAccessOf(jwt({ app_access: ['food'] }))).toEqual({});
    expect(hasApp(jwt({ app_access: { food: 'member' } }), APP_ID)).toBe(true);
    expect(hasApp(jwt({ app_access: { expenses: 'member' } }), APP_ID)).toBe(false);
  });
});

describe('Supabase client (Hub session)', () => {
  const make = (handler, session) => {
    const calls = [];
    const storage = memory();
    const c = new SupabaseClient({ url: 'https://p.supabase.co', key: 'pk', oauthClientId: 'cid', storage, now: () => 1_000_000, fetchFn: async (url, opts) => { calls.push({ url, opts }); return handler(url, opts); } });
    if (session) c.session = session;
    return { c, calls, storage };
  };

  it('uses the app schema and the app session key by default', () => {
    const { c } = make(() => json(200, []));
    expect(c.schema).toBe('food_tracking');
    expect(c.storageKey).toBe(SESSION_KEY);
  });

  it('exchanges the code at the OAuth token endpoint and keeps an OAuth session', async () => {
    const { c, calls, storage } = make(() => json(200, { access_token: 'a', refresh_token: 'r', expires_in: 900, user: { id: 'u1' } }));
    await c.exchangeCode({ code: 'code', verifier: 'ver', redirectUri: 'https://x/auth/callback.html' });
    expect(calls[0].url).toBe('https://p.supabase.co/auth/v1/oauth/token');
    expect(Object.fromEntries(new URLSearchParams(calls[0].opts.body))).toEqual({ grant_type: 'authorization_code', code: 'code', client_id: 'cid', redirect_uri: 'https://x/auth/callback.html', code_verifier: 'ver' });
    expect(c.user).toEqual({ id: 'u1' });
    expect(JSON.parse(storage.getItem('food-tracking.session'))).toMatchObject({ via: 'oauth', access_token: 'a' });
  });

  it('refreshes an expired token with the client id, and drops the session on a rejected refresh', async () => {
    const { c, calls } = make(() => json(200, { access_token: 'new', refresh_token: 'r2', expires_in: 900 }), { access_token: 'old', refresh_token: 'r1', expires_at: 1010, user: { id: 'u1' } });
    expect(await c.accessToken()).toBe('new');
    expect(Object.fromEntries(new URLSearchParams(calls[0].opts.body))).toEqual({ grant_type: 'refresh_token', refresh_token: 'r1', client_id: 'cid' });

    const bad = make(() => json(400, { error_description: 'invalid grant' }), { access_token: 'old', refresh_token: 'r1', expires_at: 1, user: { id: 'u1' } });
    await expect(bad.c.accessToken()).rejects.toThrow('invalid grant');
    expect(bad.c.user).toBeNull();
  });

  it('takes the session another tab renewed, instead of sending the old refresh token again', async () => {
    const { c, calls, storage } = make(() => json(400, { error_description: 'Invalid Refresh Token' }), { access_token: 'old', refresh_token: 'r1', expires_at: 1010, user: { id: 'u1' } });
    storage.setItem(SESSION_KEY, JSON.stringify({ access_token: 'other', refresh_token: 'r2', expires_at: 9e9, user: { id: 'u1' } }));
    expect(await c.accessToken()).toBe('other');
    expect(calls.filter((x) => x.url.includes('/oauth/token'))).toHaveLength(0);
    expect(c.user).toEqual({ id: 'u1' });
  });

  it('calls PostgREST in its schema and retries once after a 401', async () => {
    let n = 0;
    const { c, calls } = make((url) => {
      if (url.includes('/oauth/token')) return json(200, { access_token: 'fresh', refresh_token: 'r2', expires_in: 900 });
      return n++ === 0 ? json(401, { message: 'JWT expired' }) : json(200, [{ id: 'x' }]);
    }, { access_token: 'tok', refresh_token: 'r1', expires_at: 5000, user: { id: 'u1' } });
    expect(await c.rest('/records?select=id')).toEqual([{ id: 'x' }]);
    expect(calls[0].opts.headers['Accept-Profile']).toBe('food_tracking');
    expect(calls.at(-1).opts.headers.Authorization).toBe('Bearer fresh');
    await c.rest('/records', { method: 'POST', body: [] });
    expect(calls.at(-1).opts.headers['Content-Profile']).toBe('food_tracking');
  });

  it('takes a REST path under /rest/v1, and a schema per call', async () => {
    const session = { access_token: 'tok', refresh_token: 'r', expires_at: 9e9, user: { id: 'u1' } };
    const { c, calls } = make(() => json(200, []), session);
    await c.rest('/records?select=id');
    await c.rest('/rpc/my_connections', { method: 'POST', body: {}, schema: 'other' });
    expect(calls[0].url).toBe('https://p.supabase.co/rest/v1/records?select=id');
    expect(calls[1].url).toBe('https://p.supabase.co/rest/v1/rpc/my_connections');
    expect(calls[1].opts.headers['Content-Profile']).toBe('other');
    expect(JSON.parse(calls[1].opts.body)).toEqual({});
  });

  it('calls an Edge Function under /functions/v1 with the user token', async () => {
    const session = { access_token: 'tok', refresh_token: 'r', expires_at: 9e9, user: { id: 'u1' } };
    const { c, calls } = make(() => json(200, { ok: true }), session);
    expect(await c.functions('withings-sync', { method: 'POST', body: { a: 1 } })).toEqual({ ok: true });
    expect(calls[0].url).toBe('https://p.supabase.co/functions/v1/withings-sync');
    expect(calls[0].opts.headers.Authorization).toBe('Bearer tok');
    expect(JSON.parse(calls[0].opts.body)).toEqual({ a: 1 });
  });

  it('turns a network failure into a readable error', async () => {
    const c = new SupabaseClient({ url: 'https://p', key: 'k', storage: memory(), fetchFn: async () => { throw new TypeError('fail'); } });
    c.session = { access_token: 't', refresh_token: 'r', expires_at: 9e9, user: {} };
    await expect(c.rest('/x')).rejects.toMatchObject({ code: 'network' });
    await expect(c.rest('/x')).rejects.toThrow(/network/i);
  });
});

describe('auth session', () => {
  const token = jwt({ app_access: { food: 'member' } });
  const clientWith = (session, oauthClientId = 'cid') => ({ url: 'https://p.supabase.co', oauthClientId, session, user: session?.user ?? null, signOut: async () => {} });

  it('has access only when signed in with the app in the token', () => {
    expect(createAuth(clientWith(null)).hasAccess).toBe(false);
    expect(createAuth(clientWith({ access_token: jwt({ app_access: {} }), user: { id: 'u' } })).hasAccess).toBe(false);
    expect(createAuth(clientWith({ access_token: token, user: { id: 'u' } })).hasAccess).toBe(true);
    expect(createAuth(clientWith({ access_token: jwt({ app_access: { food: 'admin' } }), user: { id: 'u' } })).role).toBe('admin');
  });

  it('offers the Hub sign-in only when a client id is configured', () => {
    expect(createAuth(clientWith(null, '')).ssoEnabled).toBe(false);
    expect(createAuth(clientWith(null)).ssoEnabled).toBe(true);
  });

  it('redirects to the authorize endpoint and returns to the current page afterwards', async () => {
    const storage = memory();
    let went = '';
    const auth = createAuth(clientWith(null), { location: { origin: 'https://food.tdouillard.fr', pathname: '/', search: '', hash: '#/weight', assign: (u) => { went = u; } }, sessionStore: storage, base: '/' });
    await auth.signIn();
    expect(went).toContain('https://p.supabase.co/auth/v1/oauth/authorize?');
    expect(JSON.parse(storage.getItem(OAUTH_STORAGE_KEY)).returnTo).toBe('/#/weight');
  });

  it('cannot start a sign-in without a client id', async () => {
    const auth = createAuth(clientWith(null, ''), { location: { origin: 'https://food.tdouillard.fr', pathname: '/', search: '', hash: '', assign: () => {} }, sessionStore: memory() });
    await expect(auth.signIn()).rejects.toThrow('no OAuth client id');
  });

  it('builds the Hub account page link, with the return path encoded', () => {
    const auth = createAuth(clientWith(null), { hubUrl: 'https://hub.tdouillard.fr', location: { origin: 'https://food.tdouillard.fr', pathname: '/', search: '', hash: '#/settings', assign: () => {} } });
    expect(auth.accountUrl()).toBe('https://hub.tdouillard.fr/account?return=' + encodeURIComponent('/#/settings'));
  });

  describe('signing out', () => {
    const SIGNED_IN = { access_token: token, refresh_token: 'r', expires_at: 9e9, user: { id: 'u1', email: 'a@b.c' } };
    const setupSignOut = ({ oauthClientId = 'cid', logoutFails = false } = {}) => {
      const storage = memory();
      const sessionStore = memory();
      const calls = [];
      const client = new SupabaseClient({
        url: 'https://p.supabase.co',
        key: 'pk',
        oauthClientId,
        storage,
        now: () => 1_000_000,
        fetchFn: async (url) => {
          calls.push(url);
          if (logoutFails) throw new TypeError('offline');
          return json(200, {});
        },
      });
      client.session = SIGNED_IN;
      storage.setItem(SESSION_KEY, JSON.stringify(SIGNED_IN));
      const visits = [];
      const auth = createAuth(client, {
        hubUrl: 'https://hub.tdouillard.fr',
        location: { origin: 'https://food.tdouillard.fr', pathname: '/', search: '', hash: '#/settings', assign: (u) => visits.push(u) },
        sessionStore,
      });
      return { auth, client, storage, sessionStore, calls, visits };
    };

    it('ends the session here, then sends the browser to the Hub sign-out page, which returns to the app sign-in', async () => {
      const { auth, storage, sessionStore, calls, visits } = setupSignOut();
      expect(auth.hasAccess).toBe(true);
      await auth.signOut();

      expect(auth.signedIn).toBe(false);
      expect(storage.getItem(SESSION_KEY)).toBeNull();
      /* Hub kit 0.4.1: the server ends this browser's session only (scope=local), not every session of the account. */
      expect(calls).toEqual(['https://p.supabase.co/auth/v1/logout?scope=local']);

      expect(visits).toHaveLength(1);
      const target = new URL(visits[0]);
      expect(target.origin + target.pathname).toBe('https://hub.tdouillard.fr/signout/');
      const next = new URL(target.searchParams.get('return'));
      expect(next.origin + next.pathname).toBe('https://p.supabase.co/auth/v1/oauth/authorize');
      expect(next.searchParams.get('redirect_uri')).toBe('https://food.tdouillard.fr/auth/callback.html');
      expect(JSON.parse(sessionStore.getItem(OAUTH_STORAGE_KEY)).returnTo).toBe('/');
    });

    it('never sends the browser to the Hub home after signing out', async () => {
      const { auth, visits } = setupSignOut();
      await auth.signOut();
      expect(visits.map((u) => new URL(u).origin + new URL(u).pathname)).not.toContain('https://hub.tdouillard.fr/');
      expect(visits.some((u) => /^https:\/\/hub\.tdouillard\.fr\/?$/.test(u))).toBe(false);
    });

    it('still signs out here when the server cannot be reached', async () => {
      const { auth, storage, visits } = setupSignOut({ logoutFails: true });
      await auth.signOut();
      expect(storage.getItem(SESSION_KEY)).toBeNull();
      expect(visits).toHaveLength(1);
    });

    it('without a client id it only clears the session, with no redirect', async () => {
      const { auth, storage, visits } = setupSignOut({ oauthClientId: '' });
      await auth.signOut();
      expect(auth.signedIn).toBe(false);
      expect(storage.getItem(SESSION_KEY)).toBeNull();
      expect(visits).toHaveLength(0);
    });
  });
});
