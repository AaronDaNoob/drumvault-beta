-- Inspect every trigger currently attached to auth.users.
select
  n.nspname as schema_name,
  c.relname as table_name,
  t.tgname as trigger_name,
  pg_get_triggerdef(t.oid) as trigger_definition,
  p.proname as function_name,
  pg_get_functiondef(p.oid) as function_definition
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
join pg_proc p on p.oid = t.tgfoid
where not t.tgisinternal
  and n.nspname = 'auth'
  and c.relname = 'users';

-- The expected profile-seeding function is INSERT-only and never updates an existing row.
create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_username text;
begin
  base_username := lower(regexp_replace(split_part(coalesce(new.email, 'producer'), '@', 1), '[^a-z0-9_]', '', 'g'));
  if length(base_username) < 3 then base_username := 'producer'; end if;

  insert into public.profiles (id, username, display_name, avatar_url)
  values (
    new.id,
    left(base_username, 30),
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(coalesce(new.email, 'Producer'), '@', 1), 'Producer'),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;

  return new;
exception when unique_violation then
  insert into public.profiles (id, username, display_name, avatar_url)
  values (
    new.id,
    'producer_' || substr(replace(new.id::text, '-', ''), 1, 8),
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(coalesce(new.email, 'Producer'), '@', 1), 'Producer'),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Verify there are no profile-changing auth triggers beyond the safe seeder.
select
  tgname,
  pg_get_triggerdef(oid)
from pg_trigger
where not tgisinternal
  and tgrelid = 'auth.users'::regclass;
