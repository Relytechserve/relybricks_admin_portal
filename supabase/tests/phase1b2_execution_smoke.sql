-- Local smoke for Phase 1b.2. Never run against production.

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'tasks' and column_name = 'last_override_reason'
  ) then
    raise exception 'tasks.last_override_reason is missing';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'task_checklist_items' and column_name = 'outcome'
  ) then
    raise exception 'task_checklist_items.outcome is missing';
  end if;
end $$;

insert into public.tasks (id, organization_id, task_type, title, status, source)
select
  '00000000-0000-0000-0000-000000000201',
  o.id,
  'inspection_quarterly',
  'Legacy visit',
  'open',
  'manual'
from public.organizations o
where o.slug = 'relybricks'
on conflict (id) do nothing;

insert into public.task_checklist_items (
  id, organization_id, task_id, label, item_type, is_blocker, value, is_done, outcome
)
select
  '00000000-0000-0000-0000-000000000202',
  o.id,
  '00000000-0000-0000-0000-000000000201',
  'Amenities present',
  'check',
  true,
  '{}',
  true,
  'pending'
from public.organizations o
where o.slug = 'relybricks'
on conflict (id) do nothing;
