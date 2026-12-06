[![CI](https://github.com/tdouillard/food-tracking/actions/workflows/ci.yml/badge.svg)](https://github.com/tdouillard/food-tracking/actions/workflows/ci.yml)

# 🍎 Food Tracking

Track what you eat and your weight, and stay motivated on the way to your goal. An offline-first PWA (vanilla JS + Vite, no framework) that signs in through the platform **Hub**.

![Today screen](docs/today.jpg)

## What it does

**Plan.** A short onboarding turns your age, height, weight, goal and activity into a daily calorie target (Mifflin-St Jeor, 7 700 kcal per kg of fat) and protein / carbs / fat targets. The pace is yours (0.25 to 1 kg per week) but capped at 1% of body weight per week, and the target never goes below a safe floor (1 200 kcal women, 1 500 kcal men).

**Log.** Search OpenFoodFacts (or paste a barcode), re-use a recent food in one tap, or type a quick entry. Meals are grouped as breakfast / lunch / dinner / snacks and you can go back to any day.

**Stay motivated.**
- A coaching message every day, written to encourage logging and consistency, never guilt. A bad day gets perspective, a very low day gets a nudge to eat enough.
- Streaks: consecutive days logged, and consecutive days *on target* (75–105% of the target: undereating is not a win).
- 14 badges (logging streaks, on-target streaks, weigh-ins, 1/3/5/10 kg lost, goal reached).
- Weight **trend** (exponentially smoothed) next to the raw weigh-ins, the pace in kg/week and the **estimated goal date**, so one heavy morning does not discourage you.
- 7 / 30 day calorie charts against your target.

**Everything offline.** Data lives in IndexedDB; the service worker keeps the app available without a connection. English and French, light and dark.

## Hub sign-in and sync

Without an account the app works fully, on one device. Signing in with your Hub account turns on the sync between devices.

The sign-in is the same as in the other apps of the platform: OAuth 2.1 authorization code + PKCE (S256) through the Supabase OAuth server, whose consent page is the Hub. The app uses the Hub kit (`hub`, pinned to the release tag `kit-v0.2.0`, see `src/auth/session.js` and `src/services/supabase.js`); `auth/callback.html` is the kit's callback page, and `public/config.js` gives it the app's values. Signing out ends the session here and goes through the Hub's sign-out page, which shows the Hub's sign-in card and brings the user back to the app. The access rule is the token's `app_access` claim: the app needs a `food` entry, otherwise the app stays local and says so in Settings. There is no password form here: accounts live on the Hub.

Sync (`src/services/sync.js`): each record (meal, weigh-in, profile) carries an `updatedAt`; a sync pulls what is newer on the server, merges (newest wins, deletions travel as tombstones) and pushes the local changes. Remote storage is the `food_tracking.records` table of `supabase/schema.sql`, protected by row-level security (own rows only, and the `food` app in `app_access`).

### Database and platform setup

Food Tracking has no project of its own: it lives in the **shared platform Supabase project**, one schema per app. Its schema `food_tracking` is created by `supabase/schema.sql`, which is idempotent and checks first that the platform schema (`public.has_app`, `public.app_role`) is there.

1. Make sure the platform schema is applied to the project (done once, from the platform repo).
2. Create `.env` from `.env.example` (`SUPABASE_URL`, `SUPABASE_DB_PASSWORD`, and `SUPABASE_DB_HOST` / `SUPABASE_DB_USER` if you use the pooler), then run:
   ```bash
   yarn db:setup              # applies supabase/schema.sql
   yarn db:setup --dry-run    # only prints which file would be applied (no .env needed)
   ```
   The same runs in CI (`.github/workflows/db.yml`, on a push to `dev` that touches `supabase/**`, environment `core-db`).
3. Expose the schema: *Settings → API → Exposed schemas* → add `food_tracking`.
4. Register the app in the platform registry: an entry `food`. From the platform repo run `app:add food`, then give the `food` entry in `app_access` to the users allowed to use it.
5. Register the Hub OAuth client with the redirect URIs below. Its public id goes into the app configuration (see `public/config.js`); while it is empty the sign-in shows a "not configured" note.

Tables and functions in `food_tracking`:

- `records`: the synced data above (RLS: own rows and the `food` app).
- `connections`: the Withings tokens. Closed to the browser (RLS on, no policy, no grants to `anon` or `authenticated`); only the Edge Functions use it with the service role.
- `my_connections()`: what the Connections screen reads (no tokens).
- `keepalive()` and `delete_account_data(uid)`: called by the platform (keep-alive, and account deletion).

Redirect URIs to register:

- `https://food.tdouillard.fr/auth/callback.html`
- `http://localhost:5173/auth/callback.html` (`yarn dev`)

`public/config.js` holds public values only (project URL, publishable key, client id, Hub URL).

### Withings (weight import)

The connection is optional. Connecting Withings imports the whole weigh-in history (weight, and fat and muscle mass when present) as records, and keeps them in sync; disconnecting keeps what was imported. Everything runs in Edge Functions (`supabase/functions/`, see its README), so no secret reaches the browser.

One-time setup:

1. In the Withings developer portal, create the app (scope `user.metrics`) with this redirect URI, exactly:
   `https://<project-ref>.supabase.co/functions/v1/withings-callback`
2. Set the function secrets on the project (never in the repo):
   `WITHINGS_CLIENT_ID`, `WITHINGS_CLIENT_SECRET`, `STATE_SECRET` (any long random string), `SITE_URL` (`https://food.tdouillard.fr`).
3. Deploy the functions: `supabase functions deploy`, or let CI do it by setting the repository variable `DEPLOY_FUNCTIONS` to `true` (with the `core-db` secrets `SUPABASE_PROJECT_REF` and `SUPABASE_ACCESS_TOKEN`).

## Development

```bash
yarn install
yarn dev          # http://localhost:5173/
yarn lint
yarn test:run     # unit tests (vitest + jsdom)
yarn build        # → dist/, served from the root of https://food.tdouillard.fr/
```

### Layout

```
index.html, auth/callback.html   entry points (the callback finishes the Hub sign-in)
public/                          config.js, manifest, service worker, icons
src/
  core/        pure logic, no DOM: dates, nutrition, goals, weight trend, motivation, insights, i18n
  services/    repository (IndexedDB records), sync, Supabase client (Hub kit), OpenFoodFacts
  auth/        session: the Hub kit's sign-in state for this app (app id, storage keys)
  ui/          screens (today, log, weight, progress, settings, welcome) + dom helper + SVG charts
  i18n/        en.js, fr.js
supabase/schema.sql              food_tracking schema: records, connections, RLS, functions
supabase/functions/              Withings Edge Functions (Deno) + shared code
scripts/                         setup-db.js (yarn db:setup), env.js
tests/unit/                      vitest
```

Design notes:
- All text goes into the page through `textContent` (`src/ui/dom.js`): product names from OpenFoodFacts are untrusted.
- Data written by the previous version (`meal_*` keys, or its JSON export) is migrated on first start and still importable.
- This is a general estimate, not medical advice.
