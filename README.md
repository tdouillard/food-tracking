# Food Tracking

[![Hub](https://img.shields.io/badge/listed%20on-Hub-5b6cff)](https://tdouillard.github.io/hub/)
[![tests](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Ftdouillard%2Ffood-tracking%2Fbadges%2Ftests.json)](https://github.com/tdouillard/food-tracking/actions/workflows/ci.yml)
[![coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Ftdouillard%2Ffood-tracking%2Fbadges%2Fcoverage.json)](https://github.com/tdouillard/food-tracking/actions/workflows/ci.yml)
[![CI](https://github.com/tdouillard/food-tracking/actions/workflows/ci.yml/badge.svg)](https://github.com/tdouillard/food-tracking/actions/workflows/ci.yml)

Track what you eat and your weight, and stay motivated on the way to your goal. An offline-first PWA (vanilla JS + Vite, no framework) with the [Pebble](https://github.com/tdouillard/shared-style-lib) design system. You sign in through the platform [Hub](https://github.com/tdouillard/hub).

**Live:** https://food.tdouillard.fr/

## Screenshots

| Today | Weight | Progress |
|---|---|---|
| ![Today](screenshots/today.png) | ![Weight](screenshots/weight.png) | ![Progress](screenshots/progress.png) |

## Features

- **Plan**: a short onboarding turns age, height, weight, goal and activity into a daily calorie target (Mifflin-St Jeor, 7 700 kcal per kg of fat) and protein / carbs / fat targets. You pick the pace (0.25 to 1 kg per week). It is capped at 1% of body weight per week, and the target never goes below a safe floor (1 200 kcal women, 1 500 kcal men).
- **Log**: search OpenFoodFacts or paste a barcode, re-use a recent food in one tap, or type a quick entry. Meals are grouped as breakfast / lunch / dinner / snacks, for any day.
- **Stay motivated**: a daily coaching message that encourages and never guilts. Streaks count days logged and days *on target* (75–105% of the target: undereating is not a win). There are 14 badges, a smoothed weight **trend**, the pace in kg/week, the **estimated goal date**, and 7 / 30 day calorie charts against your target.
- **Withings** (optional): imports your weigh-ins (weight, plus fat and muscle mass when present) and keeps them in sync.
- **Offline and sync**: data lives in IndexedDB and the service worker keeps the app available without a connection. Signing in with a Hub account adds sync between devices. English and French, light and dark.

This is a general estimate, not medical advice.

## Getting started

### Prerequisites

- Node 22+
- Yarn 1 (classic; CI uses Yarn with `yarn.lock`)

### Setup

```sh
git clone https://github.com/tdouillard/food-tracking.git
cd food-tracking
yarn install
```

### Run

```sh
yarn dev          # http://localhost:5173/
yarn build        # → dist/, served from the root of https://food.tdouillard.fr/
yarn preview      # serve dist/ locally
```

Without an account the app works fully on one device. Choose *Continue on this device only* on the welcome screen.

### Test

```sh
yarn test:run     # unit tests (vitest + jsdom)
yarn coverage     # unit tests with coverage (text + coverage/lcov.info)
yarn test:ci      # what CI runs: coverage/lcov.info + junit.xml for the Hub test badges
yarn test         # watch mode
yarn lint         # ESLint
```

### Configuration

The browser app needs no env vars. `public/config.js` holds **public values only** (the Supabase project URL, its publishable key, the Hub OAuth client id, the Hub URL, and storage keys). While `oauthClientId` is empty, sign-in shows a "not configured" note and the app stays local.

`.env` (copied from `.env.example`, never committed) is only used by `yarn db:setup` (`scripts/setup-db.js`):

| Variable | Required | Description |
|---|---|---|
| `SUPABASE_URL` | yes | URL of the shared platform Supabase project |
| `SUPABASE_DB_PASSWORD` | yes | Database password |
| `SUPABASE_PUBLISHABLE_KEY` | no | Publishable key (listed in `.env.example`) |
| `SUPABASE_DB_HOST` | no | Pooler host, or `host:port` (CI) |
| `SUPABASE_DB_PORT` | no | Pooler port |
| `SUPABASE_DB_USER` | no | Pooler user, `postgres.<project-ref>` |

The Withings Edge Functions use their own Supabase secrets (`WITHINGS_CLIENT_ID`, `WITHINGS_CLIENT_SECRET`, `STATE_SECRET`, `SITE_URL`), see [Withings](#withings).

## Hub sign-in and sync

- **Sign-in**: OAuth 2.1 + PKCE through the Supabase OAuth server, with the Hub as consent page, using the Hub kit (`hub`, tag `kit-v0.4.2`; see `src/auth/session.js` and `src/services/supabase.js`). `auth/callback.html` is the kit's callback page. There is no password form: accounts live on the Hub, and signing out goes through the Hub's sign-out page.
- **Access**: the token's `app_access` claim needs a `food` entry, otherwise the app stays local and says so in Settings.
- **Sync** (`src/services/sync.js`): each record (meal, weigh-in, profile) carries an `updatedAt`. A sync pulls what is newer, merges (newest wins, deletions travel as tombstones) and pushes local changes.
- **Remote storage**: table `food_tracking.records` (`supabase/schema.sql`), with row-level security (own rows, and `food` in `app_access`).

## Platform setup

The app has no Supabase project of its own: it lives in the shared platform project, one schema per app (`food_tracking`).

1. Apply the platform schema to the project once, from the platform repo (`schema.sql` checks that `public.has_app` and `public.app_role` exist).
2. Create `.env` from `.env.example` (see [Configuration](#configuration)), then run `yarn db:setup`. It is idempotent; `--dry-run` only prints the file. CI runs it on pushes to `dev` touching `supabase/**` (`.github/workflows/db.yml`, environment `core-db`).
3. Add `food_tracking` to *Settings → API → Exposed schemas*.
4. In the platform repo run `app:add food`, then grant the `food` entry in `app_access` to the allowed users.
5. Register the Hub OAuth client with the redirect URIs `https://food.tdouillard.fr/auth/callback.html` and `http://localhost:5173/auth/callback.html`, and put its public id in `public/config.js`.

Tables and functions in `food_tracking`:

- `records`: synced data.
- `connections`: Withings tokens. RLS is on, with no policy and no grants to the browser roles; only the Edge Functions read it, with the service role.
- `my_connections()`: what the Connections screen reads (no tokens).
- `keepalive()` / `delete_account_data(uid)`: called by the platform.

### Withings

Everything runs in Edge Functions (`supabase/functions/`, see [its README](supabase/functions/README.md)), so no secret reaches the browser. Disconnecting keeps what was imported.

1. In the Withings developer portal, create the app (scope `user.metrics`) with the redirect URI `https://<project-ref>.supabase.co/functions/v1/withings-callback`.
2. Set the function secrets on the project: `WITHINGS_CLIENT_ID`, `WITHINGS_CLIENT_SECRET`, `STATE_SECRET` (any long random string), `SITE_URL` (`https://food.tdouillard.fr`).
3. Deploy with `supabase functions deploy`, or set the repository variable `DEPLOY_FUNCTIONS` to `true` for CI (with the `core-db` secrets `SUPABASE_PROJECT_REF` and `SUPABASE_ACCESS_TOKEN`).

## Deployment

- `.github/workflows/ci.yml`: lint, unit tests with coverage (the tests and coverage badges come from the Hub's `test-badges` action) and build, on pushes to `dev` and on PRs.
- `.github/workflows/deploy-gh-pages.yml`: on every push to `dev`, builds and publishes `dist/` to the `gh-pages` branch. It is served at https://food.tdouillard.fr/ (`public/CNAME`).
- `.github/workflows/db.yml`: applies the schema and, if enabled, deploys the Edge Functions (see above).

## Project structure

```
index.html, auth/callback.html   entry points (the callback finishes the Hub sign-in)
public/                          config.js, manifest, service worker, icons, CNAME
src/
  core/        pure logic, no DOM: dates, nutrition, goals, weight trend, motivation, insights, i18n
  services/    repository (IndexedDB records), sync, Supabase client (Hub kit), OpenFoodFacts, connections
  auth/        the Hub kit's sign-in state for this app (app id, storage keys)
  ui/          screens (today, weight, progress, connections, settings, welcome), add-food sheet, SVG charts
  i18n/        en*.js, fr*.js
supabase/      schema.sql (records, connections, RLS, functions) and functions/ (Withings, Deno)
scripts/       setup-db.js (yarn db:setup), env.js
tests/unit/    vitest
screenshots/   README screenshots
```

Notes:

- All text goes into the page through `textContent` (`src/ui/dom.js`): OpenFoodFacts product names are untrusted.
- Data from the previous version (`meal_*` keys, or its JSON export) is migrated on first start and can still be imported.

## Contributing

1. Create a branch: `feat/<topic>` or `fix/<topic>`.
2. `yarn lint` and `yarn coverage` pass, and coverage does not drop.
3. Commits follow Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`).
4. Open a PR against `dev` with a short description, and a screenshot for UI changes.

Details in [CONTRIBUTING.md](CONTRIBUTING.md). Versions and what changed: [CHANGELOG.md](CHANGELOG.md). Coding agents: see [AGENTS.md](AGENTS.md).

## License

No license file in this repo (`package.json` declares `ISC`, but no `LICENSE` file is included).
