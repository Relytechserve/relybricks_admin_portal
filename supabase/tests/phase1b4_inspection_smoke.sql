-- Local smoke checks for Phase 1b.4. Do not run against live Supabase.

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'visits' and column_name = 'inspection_data'
  ) then
    raise exception 'visits.inspection_data is missing';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'task_attachments' and column_name = 'section_key'
  ) then
    raise exception 'task_attachments.section_key is missing';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'tenants' and policyname = 'Field PM read assigned tenants'
  ) then
    raise exception 'Field PM tenant read policy is missing';
  end if;
end $$;
