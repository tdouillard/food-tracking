-- Food Tracking data model, in schema `food_tracking` of the shared Supabase project (the platform project, one schema per app).
-- Needs the platform schema first (infra repo: supabase/ciam.sql, shared.sql): sign-in, app access and account deletion
-- live there, and access comes from the token claim `app_access` (public.has_app / public.app_role).
-- Every row belongs to the user who created it. Row Level Security restricts access to the owner, and only to users who
-- have the `food` app. Safe to run several times.
-- Apply with `npm run db:setup` (scripts/setup-db.js) or paste it in the Supabase SQL editor.

-- 0. Guard: fail early with a clear message when the platform schema is missing.
do $$
begin
  if to_regprocedure('public.has_app(text)') is null or to_regprocedure('public.app_role(text)') is null then
    raise exception 'apply the platform schema first (infra supabase/ciam.sql): public.has_app(text) does not exist';
  end if;
end $$;

create schema if not exists food_tracking;

-- 1. Records: the user's meals, weigh-ins and profile, synced between devices (see src/services/sync.js).
create table if not exists food_tracking.records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id         text        not null,                      -- 'meal:<id>' | 'weight:<YYYY-MM-DD>' | 'profile:me' | 'weight:withings:<grpid>'
  kind       text        not null check (kind in ('meal', 'weight', 'profile')),
  data       jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null,
  deleted    boolean     not null default false,        -- tombstone, so deletions reach the other devices
  primary key (user_id, id),
  check (id like kind || ':%'),
  check (pg_column_size(data) < 20000)
);

create index if not exists records_user_updated_idx on food_tracking.records (user_id, updated_at);

alter table food_tracking.records enable row level security;

drop policy if exists "own records" on food_tracking.records;
create policy "own records" on food_tracking.records
  for all to authenticated
  using (public.has_app('food') and user_id = (select auth.uid()))
  with check (public.has_app('food') and user_id = (select auth.uid()));

grant usage on schema food_tracking to authenticated;
grant select, insert, update, delete on food_tracking.records to authenticated;

-- 2. Connections to external services (Withings). Tokens live here, so the table is closed to the browser:
--    RLS is on with no policy for `authenticated`, and every privilege is revoked from anon and authenticated.
--    Only the service role (the Edge Functions in supabase/functions) reads and writes it.
create table if not exists food_tracking.connections (
  user_id        uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  provider       text        not null check (provider in ('withings')),
  provider_user_id text      not null default '',
  access_token   text        not null default '',
  refresh_token  text        not null default '',
  expires_at     timestamptz,
  scope          text        not null default '',
  connected_at   timestamptz not null default now(),
  last_sync_at   timestamptz,
  imported_count int         not null default 0,
  primary key (user_id, provider)
);

alter table food_tracking.connections enable row level security;
revoke all on food_tracking.connections from anon, authenticated;
grant usage on schema food_tracking to service_role;
grant select, insert, update, delete on food_tracking.connections to service_role;
/* The Withings Edge Functions write the imported weigh-ins to the records (service role bypasses RLS but still needs the privilege). */
grant select, insert, update, delete on food_tracking.records to service_role;

-- What the app shows on the Connections screen: no tokens, only the user's own rows, only for users of the app.
-- security definer because the table above is closed to `authenticated`; the filter on auth.uid() keeps it per user.
create or replace function food_tracking.my_connections()
returns table (provider text, connected_at timestamptz, last_sync_at timestamptz, imported_count int)
language sql
stable
security definer
set search_path = ''
as $$
  select c.provider, c.connected_at, c.last_sync_at, c.imported_count
  from food_tracking.connections c
  where public.has_app('food') and c.user_id = (select auth.uid())
$$;

revoke all on function food_tracking.my_connections() from public, anon;
grant execute on function food_tracking.my_connections() to authenticated;

-- 3. Keepalive: a cheap call the platform can make to keep the project awake. Callable without a sign-in.
create or replace function food_tracking.keepalive()
returns text
language sql
stable
set search_path = ''
as $$
  select 'ok'::text
$$;

revoke all on function food_tracking.keepalive() from public;
grant execute on function food_tracking.keepalive() to anon, authenticated;

-- 4. Account deletion hook: the platform's delete_my_account() calls this with the user's id. Removes the user's
--    connections and records. Not callable by the browser roles.
create or replace function food_tracking.delete_account_data(uid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from food_tracking.connections where user_id = uid;
  delete from food_tracking.records where user_id = uid;
end
$$;

revoke all on function food_tracking.delete_account_data(uuid) from public, anon, authenticated;
