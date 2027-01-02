-- DrumVault Direct Messaging (DM) Schema, RPC & Realtime Setup
-- Run once in Supabase Dashboard -> SQL Editor

create extension if not exists pgcrypto;

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.conversations add column if not exists created_by uuid references public.profiles(id) on delete set null;
alter table public.conversations add column if not exists updated_at timestamptz not null default now();

create table if not exists public.conversation_participants (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 2000),
  attachment_type text check (attachment_type in ('image','audio')),
  attachment_url text,
  attachment_name text,
  attachment_size bigint,
  reactions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);
alter table public.messages add column if not exists edited_at timestamptz;
alter table public.messages add column if not exists deleted_at timestamptz;
alter table public.messages add column if not exists reactions jsonb not null default '{}'::jsonb;
alter table public.messages add column if not exists attachment_type text;
alter table public.messages add column if not exists attachment_url text;
alter table public.messages add column if not exists attachment_name text;
alter table public.messages add column if not exists attachment_size bigint;

create table if not exists public.conversation_mutes (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists public.message_reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text,
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists presence_status text;
alter table public.profiles add column if not exists last_seen_at timestamptz;

create index if not exists idx_conv_participants_user on public.conversation_participants (user_id, conversation_id);
create index if not exists idx_messages_conv_created on public.messages (conversation_id, created_at);

insert into storage.buckets (id, name, public)
values ('message-media', 'message-media', false)
on conflict (id) do update set public = false;

create or replace function public.is_conversation_participant(target_conversation_id uuid, target_user_id uuid default auth.uid())
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.conversation_participants cp
    where cp.conversation_id = target_conversation_id
      and cp.user_id = target_user_id
  );
$$;

revoke all on function public.is_conversation_participant(uuid, uuid) from public;
grant execute on function public.is_conversation_participant(uuid, uuid) to authenticated;

drop policy if exists "message media owner upload" on storage.objects;
create policy "message media owner upload" on storage.objects for insert to authenticated
with check (bucket_id = 'message-media' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "message media participants read" on storage.objects;
create policy "message media participants read" on storage.objects for select to authenticated
using (bucket_id = 'message-media' and exists (
  select 1 from public.messages m
  where m.attachment_url = storage.objects.name
    and public.is_conversation_participant(m.conversation_id, auth.uid())
));
drop policy if exists "message media owner delete" on storage.objects;
create policy "message media owner delete" on storage.objects for delete to authenticated
using (bucket_id = 'message-media' and (storage.foldername(name))[1] = auth.uid()::text);

create or replace function public.ensure_sender_is_participant()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1
    from public.conversation_participants cp
    where cp.conversation_id = new.conversation_id
      and cp.user_id = new.sender_id
  ) then
    raise exception 'Sender is not a conversation participant';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_ensure_sender_is_participant on public.messages;
create trigger trg_ensure_sender_is_participant
  before insert on public.messages
  for each row execute function public.ensure_sender_is_participant();

create or replace function public.touch_conversation_updated_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.conversations
  set updated_at = greatest(updated_at, new.created_at)
  where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists trg_touch_conversation_updated_at on public.messages;
create trigger trg_touch_conversation_updated_at
  after insert on public.messages
  for each row execute function public.touch_conversation_updated_at();

create or replace function public.get_or_create_direct_conversation(peer_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  existing_id uuid;
  new_id uuid;
begin
  if me is null then
    raise exception 'Authentication required';
  end if;
  if peer_id is null or peer_id = me then
    raise exception 'You cannot message yourself';
  end if;
  if not exists (select 1 from public.profiles where id = peer_id) then
    raise exception 'Producer profile not found';
  end if;

  if not exists (select 1 from public.profiles where id = me) then
    insert into public.profiles (id, username, display_name)
    values (
      me,
      'producer_' || substr(replace(me::text, '-', ''), 1, 10),
      'Producer'
    )
    on conflict (id) do nothing;
  end if;

  select cp1.conversation_id into existing_id
  from public.conversation_participants cp1
  join public.conversation_participants cp2
    on cp1.conversation_id = cp2.conversation_id
  where cp1.user_id = me
    and cp2.user_id = peer_id
    and (select count(*) from public.conversation_participants cp3 where cp3.conversation_id = cp1.conversation_id) = 2
  limit 1;

  if existing_id is not null then
    return existing_id;
  end if;

  insert into public.conversations (created_by)
  values (me)
  returning id into new_id;

  insert into public.conversation_participants (conversation_id, user_id, last_read_at)
  values (new_id, me, now()), (new_id, peer_id, null)
  on conflict do nothing;

  return new_id;
end;
$$;

revoke all on function public.get_or_create_direct_conversation(uuid) from public;
grant execute on function public.get_or_create_direct_conversation(uuid) to authenticated;

create or replace function public.toggle_message_reaction(target_message_id uuid, target_emoji text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  conv_id uuid;
  clean_emoji text := btrim(coalesce(target_emoji, ''));
  current_map jsonb;
  arr jsonb;
  next_arr jsonb;
begin
  if me is null then
    raise exception 'Authentication required';
  end if;
  if clean_emoji = '' or char_length(clean_emoji) > 16 then
    raise exception 'Invalid reaction emoji';
  end if;

  select conversation_id, coalesce(reactions, '{}'::jsonb)
    into conv_id, current_map
  from public.messages
  where id = target_message_id
    and deleted_at is null
  for update;

  if conv_id is null then
    raise exception 'Message not found';
  end if;

  if not public.is_conversation_participant(conv_id, me) then
    raise exception 'Not a conversation participant';
  end if;

  arr := coalesce(current_map -> clean_emoji, '[]'::jsonb);
  if arr ? me::text then
    select coalesce(jsonb_agg(val), '[]'::jsonb)
      into next_arr
    from jsonb_array_elements_text(arr) as t(val)
    where val <> me::text;
  else
    next_arr := arr || jsonb_build_array(me::text);
  end if;

  if jsonb_array_length(next_arr) = 0 then
    current_map := current_map - clean_emoji;
  else
    current_map := jsonb_set(current_map, array[clean_emoji], next_arr, true);
  end if;

  update public.messages
  set reactions = current_map
  where id = target_message_id;

  return current_map;
end;
$$;

revoke all on function public.toggle_message_reaction(uuid, text) from public;
grant execute on function public.toggle_message_reaction(uuid, text) to authenticated;

alter table public.conversations enable row level security;
alter table public.conversation_participants enable row level security;
alter table public.messages enable row level security;
alter table public.conversation_mutes enable row level security;
alter table public.message_reports enable row level security;

do $$
declare
  pol record;
begin
  for pol in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('conversations', 'conversation_participants', 'messages', 'conversation_mutes', 'message_reports')
  loop
    execute format('drop policy if exists %I on %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  end loop;
end $$;

create policy "participants read conversations"
  on public.conversations for select to authenticated
  using (created_by = auth.uid() or public.is_conversation_participant(id, auth.uid()));
create policy "authenticated create conversations"
  on public.conversations for insert to authenticated
  with check (created_by = auth.uid());
create policy "participants update conversations"
  on public.conversations for update to authenticated
  using (public.is_conversation_participant(id, auth.uid()))
  with check (public.is_conversation_participant(id, auth.uid()));
create policy "creators delete empty conversations"
  on public.conversations for delete to authenticated
  using (created_by = auth.uid() and not exists (select 1 from public.messages m where m.conversation_id = conversations.id));

create policy "participants read conversation_participants"
  on public.conversation_participants for select to authenticated
  using (user_id = auth.uid() or public.is_conversation_participant(conversation_id, auth.uid()));
create policy "participants insert conversation_participants"
  on public.conversation_participants for insert to authenticated
  with check (
    exists (select 1 from public.conversations c where c.id = conversation_id and c.created_by = auth.uid())
  );
create policy "participants update own read state"
  on public.conversation_participants for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "participants read messages"
  on public.messages for select to authenticated
  using (public.is_conversation_participant(conversation_id, auth.uid()));
create policy "participants send messages"
  on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and public.is_conversation_participant(conversation_id, auth.uid()));
create policy "senders update own messages"
  on public.messages for update to authenticated
  using (sender_id = auth.uid())
  with check (sender_id = auth.uid() and public.is_conversation_participant(conversation_id, auth.uid()));
create policy "users manage own mutes"
  on public.conversation_mutes for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "users create message reports"
  on public.message_reports for insert to authenticated
  with check (reporter_id = auth.uid());

do $$
begin
  alter publication supabase_realtime add table public.messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.conversation_participants;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

notify pgrst, 'reload schema';
