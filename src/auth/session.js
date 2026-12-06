/* The app's sign-in state: the Hub kit's createAuth (`hub/kit`) with this app's id in the Hub and its OAuth storage key.
   The app works without an account; signing in turns on the sync. Access comes from the token's `app_access` claim. */
import { createAuth as createHubAuth, DEFAULT_HUB_URL } from 'hub/kit';

/* This app's id on the Hub: the token lists it in `app_access` ({"food":"member"}). */
export const APP_ID = 'food';
/* sessionStorage key of the pending sign-in (the PKCE verifier and state), shared with auth/callback.html (config.js). */
export const OAUTH_STORAGE_KEY = 'food-tracking.oauth';

export function createAuth(client, { hubUrl = DEFAULT_HUB_URL, base = '/', ...options } = {}) {
  return createHubAuth(client, { appId: APP_ID, hubUrl, base, oauthStorageKey: OAUTH_STORAGE_KEY, ...options });
}
