import { describe, expect, it } from 'vitest';
import { APP_ID, appAccessOf, decodeJwtPayload, hasAppAccess } from '../../src/auth/access.js';
import { OAUTH_KEY, beginSignIn, finishSignIn, redirectUriFor, safeReturnTo } from '../../src/auth/oauth.js';
import { base64url, challengeFor, createState, createVerifier } from '../../src/auth/pkce.js';
import { createAuth } from '../../src/auth/session.js';
import { completeSignIn } from '../../src/platform/callback.js';
import { createPrefs } from '../../src/platform/prefs.js';
import { SupabaseClient } from '../../src/services/supabase.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), m };
};
const json = (status, body) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });
const jwt = (payload) => `h.${btoa(JSON.stringify(payload)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}.s`;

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

  it('starts a sign-in: stores verifier and state, sends only the challenge', async () => {
    const storage = memory();
    const url = new URL(await beginSignIn({ supabaseUrl: 'https://p.supabase.co/', clientId: 'cid', origin, base, returnTo: '/#/log', storage }));
    const pending = JSON.parse(storage.getItem(OAUTH_KEY));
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
    await beginSignIn({ supabaseUrl: 'https://p.supabase.co', clientId: 'cid', origin, base, storage });
    const pending = JSON.parse(storage.getItem(OAUTH_KEY));
    const client = { exchangeCode: exchange || (async () => ({})) };
    return { storage, pending, client };
  };

  it('exchanges the code with the verifier and clears the pending sign-in', async () => {
    let args;
    const { storage, pending, client } = await setup(async (a) => { args = a; });
    const result = await finishSignIn({ params: new URLSearchParams({ code: 'abc', state: pending.state }), client, storage, redirectUri: 'r', base });
    expect(result).toEqual({ ok: true, returnTo: base });
    expect(args).toEqual({ code: 'abc', verifier: pending.verifier, redirectUri: 'r' });
    expect(storage.getItem(OAUTH_KEY)).toBeNull();
  });

  it('refuses a wrong or missing state before contacting the server', async () => {
    let called = false;
    const { storage, client } = await setup(async () => { called = true; });
    expect((await finishSignIn({ params: new URLSearchParams({ code: 'abc', state: 'other' }), client, storage, redirectUri: 'r', base })).reason).toBe('state');
    expect((await finishSignIn({ params: new URLSearchParams({ code: 'abc' }), client, storage, redirectUri: 'r', base })).reason).toBe('state');
    expect(called).toBe(false);
  });

  it('reports a refusal by the Hub and other failures', async () => {
    let s = await setup();
    expect((await finishSignIn({ params: new URLSearchParams({ error: 'access_denied', state: s.pending.state }), client: s.client, storage: s.storage, redirectUri: 'r', base })).reason).toBe('denied');
    s = await setup();
    expect(await finishSignIn({ params: new URLSearchParams({ error: 'server_error', error_description: 'boom', state: s.pending.state }), client: s.client, storage: s.storage, redirectUri: 'r', base })).toMatchObject({ reason: 'error', message: 'boom' });
    s = await setup(async () => { throw new Error('bad code'); });
    expect(await finishSignIn({ params: new URLSearchParams({ code: 'x', state: s.pending.state }), client: s.client, storage: s.storage, redirectUri: 'r', base })).toMatchObject({ reason: 'error', message: 'bad code' });
  });

  it('turns the outcome into a redirect or a message with a link', async () => {
    const t = (key) => key;
    const storage = memory();
    const client = { exchangeCode: async () => ({}) };
    await beginSignIn({ supabaseUrl: 'https://p.supabase.co', clientId: 'cid', origin, base, returnTo: '/#/weight', storage });
    const state = JSON.parse(storage.getItem(OAUTH_KEY)).state;
    const ok = await completeSignIn({ client, params: new URLSearchParams({ code: 'c', state }), storage, origin, base, t });
    expect(ok).toEqual({ redirect: '/#/weight' });

    const deniedStorage = memory();
    await beginSignIn({ supabaseUrl: 'https://p.supabase.co', clientId: 'cid', origin, base, storage: deniedStorage });
    const deniedState = JSON.parse(deniedStorage.getItem(OAUTH_KEY)).state;
    const denied = await completeSignIn({ client, params: new URLSearchParams({ error: 'access_denied', state: deniedState }), storage: deniedStorage, origin, base, hubUrl: 'https://hub.tdouillard.fr/', t });
    expect(denied.link).toEqual({ href: 'https://hub.tdouillard.fr/', label: 'sso.backToHub' });
    expect(denied.title).toBe('sso.deniedTitle');
  });
});

describe('app access', () => {
  it('reads the app_access claim and tolerates garbage', () => {
    expect(APP_ID).toBe('food');
    expect(decodeJwtPayload('nope')).toBeNull();
    expect(appAccessOf('a.b')).toEqual({});
    expect(appAccessOf(jwt({ app_access: ['food'] }))).toEqual({});
    expect(hasAppAccess(jwt({ app_access: { food: 'member' } }))).toBe(true);
    expect(hasAppAccess(jwt({ app_access: { expenses: 'member' } }))).toBe(false);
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

  it('takes a REST path with or without the /rest/v1 prefix, and a schema per call', async () => {
    const session = { access_token: 'tok', refresh_token: 'r', expires_at: 9e9, user: { id: 'u1' } };
    const { c, calls } = make(() => json(200, []), session);
    await c.rest('/records?select=id');
    await c.rest('/rest/v1/rpc/my_connections', { method: 'POST', body: {}, schema: 'other' });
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
    expect(JSON.parse(storage.getItem(OAUTH_KEY)).returnTo).toBe('/#/weight');
  });

  it('builds the Hub account page link, with the return address encoded', () => {
    const auth = createAuth(clientWith(null), { hubUrl: 'https://hub.tdouillard.fr', location: { href: 'https://food.tdouillard.fr/#/settings' } });
    expect(auth.accountUrl()).toBe('https://hub.tdouillard.fr/account?return=' + encodeURIComponent('https://food.tdouillard.fr/#/settings'));
  });
});

describe('preferences', () => {
  it('stores language and theme under the keys the app gives', () => {
    const storage = memory();
    const prefs = createPrefs({ storage, langKey: 'food-tracking.lang', themeKey: 'food-tracking.theme' });
    expect(prefs.getLang()).toBeNull();
    prefs.setLang('fr');
    prefs.setTheme('dark');
    expect(storage.getItem('food-tracking.lang')).toBe('fr');
    expect(prefs.getTheme()).toBe('dark');
  });
});
