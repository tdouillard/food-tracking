-- Food Tracking: remote copy of the user's records, for the sync between devices (see src/services/sync.js).
-- Run once in the Supabase SQL editor of the platform project, then:
--   1. Expose the schema: Settings → API → Exposed schemas → add `food_tracking`.
--   2. Register the app on the Hub (OAuth client + `food-tracking` in the app_access claim of the users who may use it).
-- Each row belongs to one user; row level security keeps users apart AND requires the `food-tracking` entry in the token's app_access claim.

create schema if not exists food_tracking;

create table if not exists food_tracking.records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id         text        not null,                      -- 'meal:<id>' | 'weight:<YYYY-MM-DD>' | 'profile:me'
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
  using (
    user_id = (select auth.uid())
    and (select auth.jwt()) -> 'app_access' ? 'food-tracking'
  )
  with check (
    user_id = (select auth.uid())
    and (select auth.jwt()) -> 'app_access' ? 'food-tracking'
  );

grant usage on schema food_tracking to authenticated;
grant select, insert, update, delete on food_tracking.records to authenticated;
