-- CodeShare: service-role helpers for the realtime server
--
-- bytea over PostgREST is awkward (it comes back as a hex literal), so state
-- crosses the wire as base64 and is decoded inside Postgres.

create or replace function public.get_room_state(p_room text)
returns table (
  state_b64 text,
  content_text text,
  language text,
  visibility text,
  owner_id uuid,
  expires_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    encode(r.ydoc_state, 'base64'),
    r.content_text,
    r.language,
    r.visibility,
    r.owner_id,
    r.expires_at
  from public.rooms r
  where r.id = p_room;
$$;

create or replace function public.save_room_state(
  p_room text,
  p_state_b64 text,
  p_content text,
  p_language text
)
returns void
language sql
security definer
set search_path = public
as $$
  update public.rooms
  set
    ydoc_state = decode(p_state_b64, 'base64'),
    content_text = left(coalesce(p_content, ''), 200000),
    language = coalesce(p_language, language),
    updated_at = now()
  where id = p_room;
$$;

-- Trim old snapshots, keeping the newest N per room. Called by the cleanup job.
create or replace function public.trim_room_snapshots(p_keep integer default 50)
returns bigint
language sql
security definer
set search_path = public
as $$
  with doomed as (
    select id
    from (
      select id, row_number() over (partition by room_id order by created_at desc) as rn
      from public.snapshots
    ) ranked
    where rn > greatest(p_keep, 1)
  ), deleted as (
    delete from public.snapshots s
    using doomed d
    where s.id = d.id
    returning 1
  )
  select count(*) from deleted;
$$;

-- Token spend since a timestamp, for the daily budget check.
create or replace function public.ai_tokens_since(p_since timestamptz)
returns bigint
language sql
security definer
set search_path = public
as $$
  select coalesce(sum(tokens_used), 0)::bigint
  from public.ai_requests
  where created_at >= p_since;
$$;

-- Snapshot detail for restore. ydoc_state is returned as base64.
create or replace function public.get_snapshot(p_room text, p_id uuid)
returns table (
  id uuid,
  label text,
  content_text text,
  state_b64 text,
  created_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select s.id, s.label, s.content_text, encode(s.ydoc_state, 'base64'), s.created_at
  from public.snapshots s
  where s.room_id = p_room and s.id = p_id;
$$;

-- Create a snapshot with a base64 Yjs state.
create or replace function public.create_snapshot(
  p_room text,
  p_created_by uuid,
  p_label text,
  p_content text,
  p_state_b64 text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
begin
  insert into public.snapshots (room_id, created_by, label, content_text, ydoc_state)
  values (
    p_room,
    p_created_by,
    nullif(p_label, ''),
    left(coalesce(p_content, ''), 200000),
    decode(p_state_b64, 'base64')
  )
  returning id into new_id;

  return new_id;
end;
$$;

revoke all on function public.get_room_state(text) from public, anon, authenticated;
revoke all on function public.save_room_state(text, text, text, text) from public, anon, authenticated;
revoke all on function public.trim_room_snapshots(integer) from public, anon, authenticated;
revoke all on function public.ai_tokens_since(timestamptz) from public, anon, authenticated;
revoke all on function public.get_snapshot(text, uuid) from public, anon, authenticated;
revoke all on function public.create_snapshot(text, uuid, text, text, text) from public, anon, authenticated;

grant execute on function public.get_room_state(text) to service_role;
grant execute on function public.save_room_state(text, text, text, text) to service_role;
grant execute on function public.trim_room_snapshots(integer) to service_role;
grant execute on function public.ai_tokens_since(timestamptz) to service_role;
grant execute on function public.get_snapshot(text, uuid) to service_role;
grant execute on function public.create_snapshot(text, uuid, text, text, text) to service_role;
