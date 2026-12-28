# Contributing

## Setup

```sh
yarn install
yarn dev          # http://localhost:5173/
```

Node 22+ and Yarn 1. The app works without an account (*Continue on this device only*), so most changes need no Supabase access.

## Workflow

1. Branch from `dev` (the default branch; there is no `main`): `feat/<topic>`, `fix/<topic>` or `docs/<topic>`.
2. Keep one topic per PR.
3. Before pushing, run what CI runs:
   ```sh
   yarn lint
   yarn coverage     # unit tests with coverage; coverage must not drop
   yarn build
   ```
4. Commits follow [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `chore:`, `ci:`, `test:`, with an optional scope (`fix(withings): …`).
5. Open a PR against `dev` with a short description, and a screenshot for UI changes. Merging to `dev` deploys to https://food.tdouillard.fr/.
6. A change users can notice adds a version at the top of [CHANGELOG.md](CHANGELOG.md) (feature = minor, fix = patch) and sets the same version in `package.json`, in the same PR. Docs, CI and internal changes need none. Each new entry is also translated into [CHANGELOG.fr.md](CHANGELOG.fr.md) in the same commit: same versions, dates, sections and number of items. CI checks the changelog and its translation.

## Guidelines

- Logic without DOM goes in `src/core/` and gets unit tests in `tests/unit/`.
- User-facing text goes in both the English and French files of `src/i18n/`.
- Untrusted text (OpenFoodFacts) goes into the page with `textContent` only.
- Database changes go in `supabase/schema.sql` and must stay idempotent. They are applied by CI on `dev` (`db.yml`); check them with `yarn db:setup --dry-run`.
- New dependencies need a reason in the PR.
- After a UI change, refresh the PNGs in `screenshots/`.
- Never commit secrets: `.env` is git-ignored, and `public/config.js` holds public values only.
- Keep the Hub badge at the top of the README: it lists the repo on the Hub.
