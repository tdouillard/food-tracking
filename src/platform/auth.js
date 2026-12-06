/* Sign-in state of an app that uses the Hub account (vendored platform code). The app works without any account (data stays on
   the device); signing in through the Hub switches on the cross-device sync. */
import { appAccessOf, hasAppAccess } from './access.js';
import { DEFAULT_HUB_URL, accountUrlFor, beginSignIn } from './oauth.js';

export function createAuth(client, { location = globalThis.location, sessionStore = globalThis.sessionStorage, hubUrl = DEFAULT_HUB_URL, base = '/', appId } = {}) {
  if (!appId) throw new Error('createAuth: the appId of the app is required');
  return {
    hubUrl,
    appId,

    /* "Sign in with your account" is offered only when this app has an OAuth client id on the Hub. */
    get ssoEnabled() { return Boolean(client.oauthClientId); },
    get user() { return client.user; },
    get signedIn() { return Boolean(client.user); },
    get displayName() {
      const meta = client.user?.user_metadata || {};
      return meta.username || (client.user?.email || '').split('@')[0];
    },
    /* Signed in AND the token lists this app: otherwise the sync stays off. */
    get hasAccess() { return this.signedIn && hasAppAccess(client.session?.access_token, appId); },
    /* The Hub's account page; it comes back to `returnTo`. */
    accountUrl(returnTo = location?.href ?? base) { return accountUrlFor(hubUrl, returnTo); },
    appAccess: () => appAccessOf(client.session?.access_token),

    /* Redirects to the Hub's sign-in (the Supabase authorize endpoint), which comes back to auth/callback.html. */
    async signIn() {
      const returnTo = location.pathname + location.search + location.hash;
      location.assign(await beginSignIn({ supabaseUrl: client.url, clientId: client.oauthClientId, origin: location.origin, base, returnTo, storage: sessionStore }));
    },

    async signOut() { await client.signOut(); },
  };
}
