-- Local smoke test for Phase 1b property-master columns.
-- Run only after phase1a stub + Phase 1a migrations + Phase 1b migration.
-- Never run against production.

do $$
declare
  missing text;
begin
  foreach missing in array array[
    'zone_id',
    'primary_pm_id',
    'ops_mode',
    'vacant_since',
    'target_rent',
    'visit_cadence_months',
    'next_visit_due',
    'amenities',
    'appliances',
    'owner_preferences'
  ]
  loop
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'customer_properties'
        and column_name = missing
    ) then
      raise exception 'customer_properties.% is missing', missing;
    end if;
  end loop;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customer_properties'
      and column_name = 'organization_id'
  ) then
    raise exception 'D2 violated: customer_properties.organization_id must not be added in Phase 1b';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'visits'
      and column_name = 'counts_as_quarterly'
  ) then
    raise exception 'visits.counts_as_quarterly is missing';
  end if;
end $$;

update public.customer_properties
set
  ops_mode = 'rented',
  visit_cadence_months = 3,
  next_visit_due = current_date,
  amenities = '{"gym": true}'::jsonb,
  appliances = '["geyser"]'::jsonb,
  owner_preferences = 'No pets',
  target_rent = 32000
where id = '00000000-0000-0000-0000-000000000030';

do $$
declare
  mode text;
  org_col integer;
begin
  select ops_mode into mode
  from public.customer_properties
  where id = '00000000-0000-0000-0000-000000000030';
  if mode is distinct from 'rented' then
    raise exception 'ops_mode update failed';
  end if;

  select count(*) into org_col
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'customer_properties'
    and column_name = 'organization_id';
  if org_col <> 0 then
    raise exception 'organization_id unexpectedly present';
  end if;
end $$;
