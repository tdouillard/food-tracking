import 'shared-style-lib/pebble/styles.css';
import 'hub/kit/elements/changelog.css';
import './app.css';
import { del, get, keys, set } from 'idb-keyval';
import { createApp } from './app.js';
import { DEFAULT_HUB_URL } from 'hub/kit';
import { createAuth } from './auth/session.js';
import { initLanguage } from './core/i18n.js';
import { createOpenFoodFacts } from './services/openfoodfacts.js';
import { createRepository } from './services/repository.js';
import { SupabaseClient } from './services/supabase.js';
import { createSync } from './services/sync.js';
import { initAppTheme } from './ui/theme.js';
import { initDropdowns } from 'shared-style-lib/pebble';

const BASE = import.meta.env.BASE_URL;
const config = window.APP_CONFIG || {};

/* Before the first render: the theme (no flash of the wrong one) and the language. */
initAppTheme();
const lang = initLanguage();
initDropdowns();

/* Without a Supabase config the app is simply local-only. */
const client = config.supabaseUrl && config.supabaseKey
  ? new SupabaseClient({ url: config.supabaseUrl, key: config.supabaseKey, oauthClientId: config.oauthClientId || '' })
  : { url: '', oauthClientId: '', user: null, session: null, signOut: async () => {} };

const auth = createAuth(client, { hubUrl: config.hubUrl || DEFAULT_HUB_URL, base: BASE });

let app = null;
const repo = createRepository({ get, set, del, keys }, { onChange: () => app?.scheduleSync() });
const sync = createSync({ repo, client, auth });

app = createApp({ root: document.getElementById('app'), repo, auth, sync, client, off: createOpenFoodFacts({ lang }) });
app.start();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register(`${BASE}sw.js`).catch(() => {});
}
