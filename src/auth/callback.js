/* auth/callback.html: the redirect target of the Hub sign-in. The logic is in src/platform/callback.js; this page only shows
   the outcome (or goes back to the app). */
import 'shared-style-lib/pebble/styles.css';
import '../app.css';
import { initLanguage, t } from '../core/i18n.js';
import { completeSignIn } from '../platform/callback.js';
import { DEFAULT_HUB_URL } from '../platform/oauth.js';
import { initAppTheme } from '../ui/theme.js';
import { SupabaseClient } from '../services/supabase.js';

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
  initAppTheme();
  initLanguage();
  const { supabaseUrl, supabaseKey, oauthClientId = '', hubUrl } = window.APP_CONFIG || {};
  document.title = t('app.title');
  $('sso-app').textContent = '🍎 ' + t('app.title');
  $('sso-title').textContent = t('sso.loading');

  const client = new SupabaseClient({ url: supabaseUrl, key: supabaseKey, oauthClientId });
  const outcome = await completeSignIn({
    client,
    params: new URLSearchParams(location.search),
    storage: sessionStorage,
    origin: location.origin,
    base: BASE,
    hubUrl: hubUrl || DEFAULT_HUB_URL,
    t,
  });
  if (outcome.redirect) location.replace(outcome.redirect);
  else show(outcome.title, outcome.text, outcome.link);
}

main();
