import { t } from '../core/i18n.js';

const SESSION_KEY = 'food-tracking.session';
const EXPIRY_SKEW_SECONDS = 60;

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const messageOf = (data, status) => data?.msg || data?.message || data?.error_description || data?.error || `Error ${status}`;

/* PostgREST picks the schema from Accept-Profile (reads) or Content-Profile (writes and RPC calls). */
export function profileHeaders(method, schema) {
  if (!schema) return {};
  return method === 'GET' || method === 'HEAD' ? { 'Accept-Profile': schema } : { 'Content-Profile': schema };
}

/* Tiny Supabase client: the Hub (OAuth) session and PostgREST calls over fetch, with a persisted session.
   `schema` is the database schema of this app's tables. `oauthClientId` is the public client id of this app on the Hub:
   the session is obtained with it and refreshes with it. There is no password sign-in: accounts live on the Hub. */
export class SupabaseClient {
  constructor({ url, key, schema = 'food_tracking', oauthClientId = '', storage = globalThis.localStorage, fetchFn = (...a) => globalThis.fetch(...a), now = Date.now }) {
    Object.assign(this, { url: url.replace(/\/$/, ''), key, schema, oauthClientId, storage, fetchFn, now });
    this.session = this.#readSession();
  }

  get user() { return this.session?.user ?? null; }

  #readSession() {
    try { return JSON.parse(this.storage?.getItem(SESSION_KEY)) || null; } catch { return null; }
  }

  #writeSession(session) {
    this.session = session;
    if (!this.storage) return;
    if (session) this.storage.setItem(SESSION_KEY, JSON.stringify(session));
    else this.storage.removeItem(SESSION_KEY);
  }

  /* `form` sends an application/x-www-form-urlencoded body (the OAuth token endpoint takes that, not JSON). */
  async #call(path, { method = 'GET', body, form, token, headers = {} } = {}) {
    let res;
    try {
      res = await this.fetchFn(this.url + path, {
        method,
        headers: {
          apikey: this.key,
          'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json',
          Authorization: 'Bearer ' + (token || this.key),
          ...headers,
        },
        body: form ? new URLSearchParams(form).toString() : body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(t('error.network'));
    }
    const text = await res.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch { data = { message: text }; }
    }
    if (!res.ok) throw new ApiError(messageOf(data, res.status), res.status);
    return data;
  }

  #storeTokens(data) {
    const expiresAt = data.expires_at || Math.floor(this.now() / 1000) + (data.expires_in || 3600);
    this.#writeSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: expiresAt,
      user: data.user,
      via: 'oauth',
    });
  }

  /* Second half of the Hub sign-in: exchanges the authorization code (with the PKCE verifier) for this app's own session. */
  async exchangeCode({ code, verifier, redirectUri }) {
    const data = await this.#call('/auth/v1/oauth/token', {
      method: 'POST',
      form: { grant_type: 'authorization_code', code, client_id: this.oauthClientId, redirect_uri: redirectUri, code_verifier: verifier },
    });
    const user = data.user || await this.#call('/auth/v1/user', { token: data.access_token });
    this.#storeTokens({ ...data, user });
    return this.user;
  }

  async signOut() {
    const token = this.session?.access_token;
    this.#writeSession(null);
    if (token) await this.#call('/auth/v1/logout', { method: 'POST', token }).catch(() => {});
  }

  async refresh() {
    const refreshToken = this.session?.refresh_token;
    if (!refreshToken) throw new ApiError(t('error.sessionExpired'), 401);
    const previous = this.session;
    try {
      const data = await this.#call('/auth/v1/oauth/token', {
        method: 'POST',
        form: { grant_type: 'refresh_token', refresh_token: refreshToken, client_id: this.oauthClientId },
      });
      this.#storeTokens({ user: previous.user, ...data });
    } catch (e) {
      if (e.status >= 400 && e.status < 500) this.#writeSession(null);
      throw e;
    }
  }

  async accessToken() {
    if (!this.session) throw new ApiError(t('error.notSignedIn'), 401);
    if (this.session.expires_at - EXPIRY_SKEW_SECONDS <= this.now() / 1000) await this.refresh();
    return this.session.access_token;
  }

  /* PostgREST call authenticated as the signed-in user, in this client's schema. Refreshes the token once on a 401. */
  async rest(path, { schema = this.schema, method = 'GET', headers = {}, ...options } = {}) {
    const full = `/rest/v1${path}`;
    const withHeaders = { ...options, method, headers: { ...profileHeaders(method, schema), ...headers } };
    try {
      return await this.#call(full, { ...withHeaders, token: await this.accessToken() });
    } catch (e) {
      if (e.status !== 401 || !this.session) throw e;
      await this.refresh();
      return this.#call(full, { ...withHeaders, token: this.session.access_token });
    }
  }
}
