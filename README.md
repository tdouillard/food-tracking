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

The sign-in is the same as in the other apps of the platform: OAuth 2.1 authorization code + PKCE (S256) through the Supabase OAuth server, whose consent page is the Hub (`src/auth/`). The access rule is the token's `app_access` claim: the app needs a `food-tracking` entry, otherwise the app stays local and says so in Settings. There is no password form here: accounts live on the Hub.

Sync (`src/services/sync.js`): each record (meal, weigh-in, profile) carries an `updatedAt`; a sync pulls what is newer on the server, merges (newest wins, deletions travel as tombstones) and pushes the local changes. Remote storage is the `food_tracking.records` table of `supabase/schema.sql`, protected by row-level security (own rows only, and `food-tracking` in `app_access`).

### One-time platform setup

1. Run `supabase/schema.sql` in the Supabase SQL editor, then add `food_tracking` to *Settings → API → Exposed schemas*.
2. Register the app on the Hub: an OAuth client with the redirect URIs below, and the `food-tracking` entry in the `app_access` claim of the users allowed to use it.
3. Put the client id (public) in `public/config.js` → `oauthClientId`. While it is empty the sign-in button is replaced by a "not configured" note.

Redirect URIs to register:

- `https://tdouillard.github.io/food-tracking/auth/callback.html`
- `http://localhost:5173/food-tracking/auth/callback.html` (`yarn dev`)

`public/config.js` holds public values only (project URL, publishable key, client id, Hub URL).

## Development

```bash
yarn install
yarn dev          # http://localhost:5173/food-tracking/
yarn lint
yarn test:run     # unit tests (vitest + jsdom)
yarn build        # → dist/, base path /food-tracking/
```

### Layout

```
index.html, auth/callback.html   entry points (the callback finishes the Hub sign-in)
public/                          config.js, manifest, service worker, icons
src/
  core/        pure logic, no DOM: dates, nutrition, goals, weight trend, motivation, insights, i18n
  services/    repository (IndexedDB records), sync, Supabase client, OpenFoodFacts
  auth/        PKCE, OAuth flow, access claim, session
  ui/          screens (today, log, weight, progress, settings, welcome) + dom helper + SVG charts
  i18n/        en.js, fr.js
supabase/schema.sql              remote table + RLS
tests/unit/                      vitest
```

Design notes:
- All text goes into the page through `textContent` (`src/ui/dom.js`): product names from OpenFoodFacts are untrusted.
- Data written by the previous version (`meal_*` keys, or its JSON export) is migrated on first start and still importable.
- This is a general estimate, not medical advice.
