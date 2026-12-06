/* auth/callback.html: the redirect target of the Hub sign-in. Checks the state, exchanges the code (PKCE), then returns to
   the page the user wanted. Every failure is shown here with a link back; nothing is sent to the server before the state check. */
import { t } from '../core/i18n.js';
import { SupabaseClient } from '../services/supabase.js';
import { DEFAULT_HUB_URL, finishSignIn, redirectUriFor } from './oauth.js';

const BASE = import.meta.env.BASE_URL;
const $ = (id) => document.getElementById(id);

function show(title, text, link) {
  $('sso-title').textContent = title;
  $('sso-text').textContent = text;
  if (link) {
    $('sso-link').href = link.href;
    $('sso-link').textContent = link.label;
  }
}

async function main() {
  const { supabaseUrl, supabaseKey, oauthClientId = '', hubUrl } = window.APP_CONFIG || {};
  document.title = t('app.title');
  $('sso-app').textContent = '🍎 ' + t('app.title');
  $('sso-title').textContent = t('sso.loading');

  const client = new SupabaseClient({ url: supabaseUrl, key: supabaseKey, oauthClientId });
  const result = await finishSignIn({
    params: new URLSearchParams(location.search),
    client,
    storage: sessionStorage,
    redirectUri: redirectUriFor(location.origin, BASE),
    base: BASE,
  });

  if (result.ok) location.replace(result.returnTo);
  else if (result.reason === 'denied') show(t('sso.deniedTitle'), t('sso.denied'), { href: hubUrl || DEFAULT_HUB_URL, label: t('sso.backToHub') });
  else if (result.reason === 'state') show(t('sso.failedTitle'), t('sso.stateError'), { href: BASE, label: t('sso.backToApp') });
  else show(t('sso.failedTitle'), t('sso.error', { message: result.message || '' }), { href: BASE, label: t('sso.backToApp') });
}

main();
