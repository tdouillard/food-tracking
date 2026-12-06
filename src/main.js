import { del, get, keys, set } from 'idb-keyval';
import './style.css';
import { createApp } from './app.js';
import { createAuth } from './auth/session.js';
import { DEFAULT_HUB_URL } from './auth/oauth.js';
import { initLanguage } from './core/i18n.js';
import { createOpenFoodFacts } from './services/openfoodfacts.js';
import { createRepository } from './services/repository.js';
import { SupabaseClient } from './services/supabase.js';
import { createSync } from './services/sync.js';
import { applyTheme } from './ui/settings.js';

const BASE = import.meta.env.BASE_URL;
const config = window.APP_CONFIG || {};

const lang = initLanguage();
applyTheme();

/* Without a Supabase config the app is simply local-only. */
const client = config.supabaseUrl && config.supabaseKey
  ? new SupabaseClient({ url: config.supabaseUrl, key: config.supabaseKey, oauthClientId: config.oauthClientId || '' })
  : { url: '', oauthClientId: '', user: null, session: null, signOut: async () => {} };

const auth = createAuth(client, { hubUrl: config.hubUrl || DEFAULT_HUB_URL, base: BASE });

let app = null;
const repo = createRepository({ get, set, del, keys }, { onChange: () => app?.scheduleSync() });
const sync = createSync({ repo, client, auth });

app = createApp({ root: document.getElementById('app'), repo, auth, sync, off: createOpenFoodFacts({ lang }) });
app.start();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register(`${BASE}sw.js`).catch(() => {});
}
