-- Assertions after fixtures + re-applied Phase 1b.1 migration.

do $$
declare
  occupied_mode text;
  vacant_mode text;
  archived_mode text;
  occupied_rent numeric;
  schedule_count integer;
  vacant_schedule integer;
begin
  select ops_mode, target_rent into occupied_mode, occupied_rent
  from public.customer_properties
  where id = '00000000-0000-0000-0000-000000000031';
  if occupied_mode is distinct from 'rented' then
    raise exception 'Occupied property was not backfilled to rented';
  end if;
  if occupied_rent is distinct from 32000 then
    raise exception 'target_rent was not copied from rental_value';
  end if;

  select ops_mode into vacant_mode
  from public.customer_properties
  where id = '00000000-0000-0000-0000-000000000032';
  if vacant_mode is not null then
    raise exception 'Vacant property ops_mode should stay null';
  end if;

  select ops_mode into archived_mode
  from public.customer_properties
  where id = '00000000-0000-0000-0000-000000000033';
  if archived_mode is not null then
    raise exception 'Archived owner property should not be backfilled';
  end if;

  select count(*) into schedule_count
  from public.visit_schedules
  where customer_property_id = '00000000-0000-0000-0000-000000000031'
    and is_active = true;
  if schedule_count <> 1 then
    raise exception 'Expected one active visit schedule for rented property';
  end if;

  select count(*) into vacant_schedule
  from public.visit_schedules
  where customer_property_id = '00000000-0000-0000-0000-000000000032';
  if vacant_schedule <> 0 then
    raise exception 'Vacant property should not get a rented visit schedule';
  end if;
end $$;

insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000099', 'pm@example.test')
on conflict (id) do nothing;

update public.customer_properties
set primary_pm_id = '00000000-0000-0000-0000-000000000099'
where id = '00000000-0000-0000-0000-000000000031';

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000099', false);
do $$
begin
  if public.is_assigned_pm('00000000-0000-0000-0000-000000000031') is not true then
    raise exception 'primary_pm_id should count as assigned PM';
  end if;
end $$;

insert into public.tasks (
  organization_id, customer_property_id, task_type, title, assignee_id, status, source
)
select o.id, '00000000-0000-0000-0000-000000000032', 'inspection_adhoc', 'Adhoc', '00000000-0000-0000-0000-000000000099', 'open', 'manual'
from public.organizations o
where o.slug = 'relybricks';

do $$
begin
  if public.is_task_assignee_for_property('00000000-0000-0000-0000-000000000032') is not true then
    raise exception 'task assignee should match property';
  end if;
end $$;
