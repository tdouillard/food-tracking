# AGENTS.md

## Commands
- Install: `yarn install` (Yarn 1, `yarn.lock`; don't add a `package-lock.json`)
- Run: `yarn dev` (port 5173); build: `yarn build` (→ `dist/`)
- Test: `yarn test:run`, or `yarn coverage` for coverage (must pass before every commit); `yarn test:ci` is what CI runs (also writes `junit.xml` for the Hub test badges)
- Lint / format: `yarn lint` (`yarn lint:fix` to fix)
- Database schema: `yarn db:setup --dry-run` (no connection); `yarn db:setup` applies `supabase/schema.sql` and needs `.env`

## Stack and layout
- Vanilla JS + Vite 7, no framework; Pebble design system (`shared-style-lib`); Hub kit (`hub#kit-v0.5.0`) for sign-in and the changelog panel.
- Offline-first PWA: IndexedDB (`idb-keyval`) + service worker (`public/sw.js`); optional sync to Supabase (`food_tracking` schema of the shared platform project).
- `src/core/` pure logic, no DOM; `src/services/` storage, sync, Supabase, OpenFoodFacts; `src/ui/` screens; `src/i18n/` en + fr.
- `supabase/schema.sql` and `supabase/functions/` (Withings, Deno Edge Functions).
- Tests: `tests/unit/*.test.js` (vitest + jsdom).

## Conventions
- Default branch is `dev`: branch from `dev`, open PRs into `dev` (there is no `main`).
- Conventional Commits, one topic per PR.
- Every change users can notice adds a version at the top of `CHANGELOG.md` in the same commit or PR (feature = minor, fix = patch; docs, CI and internal changes need none) and sets it in `package.json`. The app is translated, so each new entry is also translated into `CHANGELOG.fr.md` in the same commit or PR (same versions, dates, sections and item count; the CI check reads them).
- No new dependency without a reason in the PR.
- Put text in the page with `textContent` (`src/ui/dom.js`), never `innerHTML`: OpenFoodFacts data is untrusted.
- Every user-facing string goes in both `src/i18n/en*.js` and `fr*.js`.
- Schema changes stay idempotent (`yarn db:setup` runs again on every push to `dev` that touches `supabase/**`).

## Don't
- Don't remove the Hub badge from the README: it lists the repo on the Hub.
- Don't commit secrets: `.env` stays local, Withings and database secrets live in Supabase / GitHub environments. `public/config.js` holds public values only.
- Don't give the browser roles access to `food_tracking.connections` (tokens).

## Verification
- After a UI change: refresh `screenshots/`.
- `yarn lint`, `yarn coverage` and `yarn build` pass (that is what CI runs).
