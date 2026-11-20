-- CodeShare: base schema
-- Run with `supabase db push` or paste into the SQL editor in order.

create extension if not exists pgcrypto with schema extensions;
-- Supabase installs pgcrypto in the `extensions` schema, which is not on the
-- default search path for migrations.
set search_path = public, extensions;

-- ---------------------------------------------------------------------------
-- profiles: one row per auth user
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  created_at timestamptz not null default now(),
  constraint profiles_username_length check (char_length(username) between 2 and 32)
);

create unique index if not exists profiles_username_lower_idx
  on public.profiles (lower(username));

-- ---------------------------------------------------------------------------
-- rooms
--   owner_id null  -> anonymous room (expires)
--   ydoc_state     -> encoded Yjs document, only readable by the service role
-- ---------------------------------------------------------------------------
create table if not exists public.rooms (
  id text primary key,
  owner_id uuid references public.profiles (id) on delete set null,
  title text not null default 'Untitled snippet',
  language text not null default 'plaintext',
  visibility text not null default 'public-link',
  read_only_slug text not null default encode(gen_random_bytes(18), 'hex'),
  ydoc_state bytea,
  content_text text not null default '',
  created_ip_hash text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rooms_id_format check (id ~ '^[A-Za-z0-9_-]{6,64}$'),
  constraint rooms_visibility check (visibility in ('public-link', 'private')),
  constraint rooms_title_length check (char_length(title) between 1 and 120),
  constraint rooms_content_length check (char_length(content_text) <= 200000)
);

create unique index if not exists rooms_read_only_slug_idx
  on public.rooms (read_only_slug);

create index if not exists rooms_owner_idx
  on public.rooms (owner_id, updated_at desc);

create index if not exists rooms_expires_idx
  on public.rooms (expires_at)
  where expires_at is not null;

-- Dashboard search over title + code.
create index if not exists rooms_search_idx
  on public.rooms
  using gin (to_tsvector('simple', title || ' ' || content_text));

-- ---------------------------------------------------------------------------
-- snapshots: user-created versions of a room
-- ---------------------------------------------------------------------------
create table if not exists public.snapshots (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references public.rooms (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  label text,
  content_text text not null,
  ydoc_state bytea not null,
  created_at timestamptz not null default now(),
  constraint snapshots_label_length check (label is null or char_length(label) <= 80),
  constraint snapshots_content_length check (char_length(content_text) <= 200000)
);

create index if not exists snapshots_room_idx
  on public.snapshots (room_id, created_at desc);

-- ---------------------------------------------------------------------------
-- ai_requests: rate limiting + cost tracking
--   actor_id is the Supabase user id or the guest id inside the room token
-- ---------------------------------------------------------------------------
create table if not exists public.ai_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  room_id text references public.rooms (id) on delete set null,
  actor_id text not null,
  ip_hash text,
  action text not null,
  model_id text,
  input_chars integer not null default 0,
  tokens_used integer not null default 0,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  constraint ai_requests_action check (action in ('explain', 'bugs', 'comments')),
  constraint ai_requests_status check (status in ('pending', 'ok', 'error', 'rate_limited'))
);

create index if not exists ai_requests_actor_idx
  on public.ai_requests (actor_id, created_at desc);

create index if not exists ai_requests_ip_idx
  on public.ai_requests (ip_hash, created_at desc);

-- ---------------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists rooms_touch_updated_at on public.rooms;
create trigger rooms_touch_updated_at
  before update on public.rooms
  for each row execute function public.touch_updated_at();

-- Create a profile automatically when someone signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base text;
begin
  base := coalesce(new.raw_user_meta_data ->> 'username', split_part(new.email, '@', 1), 'user');
  base := regexp_replace(lower(base), '[^a-z0-9_]+', '', 'g');
  if char_length(base) < 3 then
    base := 'user';
  end if;

  insert into public.profiles (id, username)
  values (new.id, left(base, 24) || '_' || left(new.id::text, 4))
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
