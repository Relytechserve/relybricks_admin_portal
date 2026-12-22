-- Local smoke test for Phase 1b.1. Never run against production.
-- Apply 20261222210000_phase1b1_fixes.sql again after the fixture inserts below
-- so the guarded backfill can run on the new rows.

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'task_checklist_items'
      and column_name = 'sort_order'
  ) then
    raise exception 'task_checklist_items.sort_order is missing';
  end if;

  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'is_task_assignee_for_property'
  ) then
    raise exception 'is_task_assignee_for_property is missing';
  end if;
end $$;

insert into public.customers (id, name, email, archived_at)
values
  ('00000000-0000-0000-0000-000000000011', 'Active Owner', 'active@example.test', null),
  ('00000000-0000-0000-0000-000000000012', 'Archived Owner', 'archived@example.test', now())
on conflict (id) do nothing;

insert into public.customer_properties (id, customer_id, full_address, property_status, rental_value)
values
  ('00000000-0000-0000-0000-000000000031', '00000000-0000-0000-0000-000000000011', 'Occupied Flat', 'Occupied', 32000),
  ('00000000-0000-0000-0000-000000000032', '00000000-0000-0000-0000-000000000011', 'Vacant Flat', 'Vacant', 28000),
  ('00000000-0000-0000-0000-000000000033', '00000000-0000-0000-0000-000000000012', 'Archived Flat', 'Occupied', 30000)
on conflict (id) do nothing;
