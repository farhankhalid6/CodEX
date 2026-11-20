-- CodeShare: row level security
--
-- The web app talks to Postgres with the service role, so these policies are
-- defence in depth for anything that reaches Supabase directly from a browser.
-- `ydoc_state` and `read_only_slug` are never granted to browser roles.

alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.snapshots enable row level security;
alter table public.ai_requests enable row level security;

-- profiles ------------------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select using (true);

drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- rooms ---------------------------------------------------------------------
drop policy if exists rooms_select_visible on public.rooms;
create policy rooms_select_visible on public.rooms
  for select using (
    owner_id = auth.uid()
    or (
      visibility = 'public-link'
      and (expires_at is null or expires_at > now())
    )
  );

drop policy if exists rooms_insert_own on public.rooms;
create policy rooms_insert_own on public.rooms
  for insert with check (owner_id = auth.uid());

drop policy if exists rooms_update_own on public.rooms;
create policy rooms_update_own on public.rooms
  for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists rooms_delete_own on public.rooms;
create policy rooms_delete_own on public.rooms
  for delete using (owner_id = auth.uid());

-- snapshots -----------------------------------------------------------------
drop policy if exists snapshots_select_visible on public.snapshots;
create policy snapshots_select_visible on public.snapshots
  for select using (
    exists (
      select 1 from public.rooms r
      where r.id = snapshots.room_id
        and (
          r.owner_id = auth.uid()
          or (
            r.visibility = 'public-link'
            and (r.expires_at is null or r.expires_at > now())
          )
        )
    )
  );

drop policy if exists snapshots_insert_own on public.snapshots;
create policy snapshots_insert_own on public.snapshots
  for insert with check (
    created_by = auth.uid()
    and exists (
      select 1 from public.rooms r
      where r.id = snapshots.room_id
        and r.owner_id = auth.uid()
    )
  );

drop policy if exists snapshots_delete_own on public.snapshots;
create policy snapshots_delete_own on public.snapshots
  for delete using (
    exists (
      select 1 from public.rooms r
      where r.id = snapshots.room_id
        and r.owner_id = auth.uid()
    )
  );

-- ai_requests ---------------------------------------------------------------
-- Writes happen with the service role only.
drop policy if exists ai_requests_select_own on public.ai_requests;
create policy ai_requests_select_own on public.ai_requests
  for select using (user_id = auth.uid());

-- column privileges ---------------------------------------------------------
-- Start from nothing, then grant exactly what the browser needs.
revoke all on public.rooms from anon, authenticated;
grant select (
  id, owner_id, title, language, visibility, content_text,
  expires_at, created_at, updated_at
) on public.rooms to anon, authenticated;
grant update (title, language, visibility) on public.rooms to authenticated;
grant delete on public.rooms to authenticated;

revoke all on public.snapshots from anon, authenticated;
grant select (id, room_id, created_by, label, content_text, created_at)
  on public.snapshots to anon, authenticated;
grant delete on public.snapshots to authenticated;

revoke all on public.ai_requests from anon, authenticated;
grant select on public.ai_requests to authenticated;
