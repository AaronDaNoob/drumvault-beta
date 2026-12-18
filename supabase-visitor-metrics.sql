create table if not exists public.site_visits (
  id uuid primary key default gen_random_uuid(),
  visitor_id text unique not null,
  last_seen timestamptz not null default now()
);

create table if not exists public.visit_events (
  id uuid primary key default gen_random_uuid(),
  visitor_id text not null,
  visited_at timestamptz not null default now()
);

create index if not exists site_visits_last_seen_idx on public.site_visits (last_seen);
create index if not exists visit_events_visited_at_idx on public.visit_events (visited_at);

alter table public.site_visits enable row level security;
alter table public.visit_events enable row level security;

drop policy if exists "public site visits are readable" on public.site_visits;
drop policy if exists "public site visits are writable" on public.site_visits;
drop policy if exists "public site visits are updatable" on public.site_visits;
drop policy if exists "public visit events are readable" on public.visit_events;
drop policy if exists "public visit events are writable" on public.visit_events;

create policy "public site visits are readable" on public.site_visits for select using (true);
create policy "public site visits are writable" on public.site_visits for insert with check (true);
create policy "public site visits are updatable" on public.site_visits for update using (true) with check (true);
create policy "public visit events are readable" on public.visit_events for select using (true);
create policy "public visit events are writable" on public.visit_events for insert with check (true);

notify pgrst, 'reload schema';
