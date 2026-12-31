-- val's hub: planner sync. Paste into Supabase → SQL Editor → New query → Run. Safe to run again.
--
-- One row per (person, planner slice). The site sends the whole slice each time, together with the version it
-- edited from (base_at). The server stamps every accepted write itself (updated_at), so device clocks never matter.
-- A write based on an older version is skipped; the site then merges both copies item by item and sends again.
-- Row-level security keeps every row readable and writable only by the signed-in person who owns it, which is
-- why the publishable key in the site's code is safe to be public.

create table if not exists public.planner_slices (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  slice      text        not null,
  data       jsonb       not null,
  updated_at timestamptz not null default date_trunc('milliseconds', now()),   -- set by the server on every write
  base_at    timestamptz,                                                         -- the version this write was based on
  primary key (user_id, slice),
  constraint planner_slices_data_size check (pg_column_size(data) < 2000000)   -- 2 MB per slice is plenty
);

-- which slices exist (re-run this file after adding one; 'links' = the useful links in each class folder,
-- 'calendars' = the imported calendar items Val deleted, 'workouts' = the fitness quilt)
alter table public.planner_slices drop constraint if exists planner_slices_slice_check;
alter table public.planner_slices add constraint planner_slices_slice_check
  check (slice in ('tasks', 'deadlines', 'blocks', 'pad', 'scratch', 'links', 'calendars', 'workouts'));

alter table public.planner_slices enable row level security;

-- only signed-in people, only their own rows; anonymous visitors get nothing
revoke all on public.planner_slices from anon;
grant select, insert, update, delete on public.planner_slices to authenticated;

drop policy if exists "read own slices" on public.planner_slices;
create policy "read own slices" on public.planner_slices
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "add own slices" on public.planner_slices;
create policy "add own slices" on public.planner_slices
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "change own slices" on public.planner_slices;
create policy "change own slices" on public.planner_slices
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "remove own slices" on public.planner_slices;
create policy "remove own slices" on public.planner_slices
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Versioning: an update only lands if it was based on the version that's stored now (base_at = updated_at).
-- Otherwise it's skipped (no row comes back), and the site merges and retries. The stamp is truncated to
-- milliseconds so it survives the round trip through JavaScript exactly.
alter table public.planner_slices add column if not exists base_at timestamptz;
drop trigger if exists planner_slices_keep_newest on public.planner_slices;
drop function if exists public.planner_slices_keep_newest();

create or replace function public.planner_slices_versioned()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.base_at is distinct from old.updated_at then
    return null;   -- written from a stale copy: keep the stored row
  end if;
  new.updated_at := date_trunc('milliseconds', clock_timestamp());
  return new;
end;
$$;

drop trigger if exists planner_slices_versioned on public.planner_slices;
create trigger planner_slices_versioned
  before insert or update on public.planner_slices
  for each row execute function public.planner_slices_versioned();

-- live updates: an edit on the phone shows up on the laptop without a reload
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'planner_slices'
  ) then
    alter publication supabase_realtime add table public.planner_slices;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Course pages (private files). Val's course pages and their clips, uploaded from the laptop (dev server → Planner →
-- sync → "upload course pages"), so the live site can show them to Val when signed in. Visitors never get them.
-- One private bucket; every file lives under "<your user id>/<course>/…", and only that signed-in person can read,
-- add, change or remove files under their own id.
insert into storage.buckets (id, name, public, file_size_limit)
values ('course-pages', 'course-pages', false, 52428800)   -- 50 MB a file (the free plan's limit)
on conflict (id) do update set public = false;

drop policy if exists "read own course pages" on storage.objects;
create policy "read own course pages" on storage.objects
  for select to authenticated
  using (bucket_id = 'course-pages' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "add own course pages" on storage.objects;
create policy "add own course pages" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'course-pages' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "change own course pages" on storage.objects;
create policy "change own course pages" on storage.objects
  for update to authenticated
  using (bucket_id = 'course-pages' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'course-pages' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "remove own course pages" on storage.objects;
create policy "remove own course pages" on storage.objects
  for delete to authenticated
  using (bucket_id = 'course-pages' and (storage.foldername(name))[1] = (select auth.uid())::text);
