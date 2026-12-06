# Edge Functions: Withings connection

Four Deno functions on the shared Supabase project. They link a user's Withings account and bring weigh-ins into
`food_tracking.records`, so every device gets them through the normal sync.

| Function | Method | Auth | What it does |
| --- | --- | --- | --- |
| `withings-authorize` | POST | user JWT | Returns `{ url }`, the Withings consent page with a signed `state` (10 minutes). |
| `withings-callback` | GET | none (`verify_jwt = false`) | Checks `state`, exchanges the code, stores the tokens, imports the whole weight history, redirects to `<SITE_URL>/#/connections?withings=ok` (or `=error`). |
| `withings-sync` | POST | user JWT | Refreshes the token if needed, pulls weigh-ins changed since the last sync, returns `{ imported, lastSyncAt }`. |
| `withings-disconnect` | POST | user JWT | Revokes at Withings (best effort), deletes the connection. Imported weigh-ins are kept. |

Callers must have the `food` entry in the `app_access` claim (same rule as the database).

Shared code lives in `_shared/`: `auth.ts` (JWT check through the Auth API), `db.ts` (service-role PostgREST, plain fetch),
`withings.ts` (OAuth and measurements), `connections.ts` (stored tokens, weigh-in writes), `withings-map.js` (pure mapping
and the signed state; unit tested in `tests/unit/withings.test.js`).

## Withings developer app

1. Create the app in the Withings developer portal (partner/customer API, scope `user.metrics`).
2. Redirect URI, exactly:
   `https://<project-ref>.supabase.co/functions/v1/withings-callback`
3. Copy the client id and secret.

## Secrets

Set once per project (never commit them):

```bash
supabase secrets set --project-ref <project-ref> \
  WITHINGS_CLIENT_ID=... \
  WITHINGS_CLIENT_SECRET=... \
  STATE_SECRET="$(openssl rand -base64 32)" \
  SITE_URL=https://food.tdouillard.fr
```

- `STATE_SECRET` signs the OAuth state. Changing it invalidates pending connections only.
- `SITE_URL` is where the callback sends the browser back (default `https://food.tdouillard.fr`).
- `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are provided by Supabase to every function.

## Deploy

- Manually: `supabase functions deploy --project-ref <project-ref>` (reads `supabase/config.toml`).
- In CI: `.github/workflows/db.yml`, job `functions`, runs when the repository variable `DEPLOY_FUNCTIONS` is `'true'`
  and the `core-db` environment has `SUPABASE_PROJECT_REF` and `SUPABASE_ACCESS_TOKEN`.

## Notes

- Withings rotates refresh tokens: every refresh stores the new pair before the next call.
- A weigh-in deleted on a device stays deleted after a later import or sync.
- The revoke call on disconnect follows the Withings reference (`action=revoke`) and is not yet checked against a live account.
  Disconnecting locally works either way; the user can also remove the app in their Withings account.
- The history import runs inside the callback. A very long history may hit the function time limit; the sync then catches up.
