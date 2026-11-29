begin;

alter table public.kits
  add column if not exists external_url text;

alter table public.kits
  drop constraint if exists kits_archive_or_external_check;

alter table public.kits
  add constraint kits_archive_or_external_check
  check (
    visibility = 'draft'
    or archive_path is null
    or external_url is null
  );

commit;

notify pgrst, 'reload schema';
