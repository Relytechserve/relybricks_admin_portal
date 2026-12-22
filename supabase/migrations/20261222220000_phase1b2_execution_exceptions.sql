-- Phase 1b.2: assignee override audit columns, checklist outcomes, and
-- empty JSON cleanup. Additive and idempotent. Does not add organization_id
-- to existing tables (D2) and does not change profiles.role.

-- ---------------------------------------------------------------------------
-- tasks: override / exception / reopen
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'tasks' and column_name = 'last_override_by'
  ) then
    alter table public.tasks add column last_override_by uuid null;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'tasks' and column_name = 'last_override_at'
  ) then
    alter table public.tasks add column last_override_at timestamptz null;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'tasks' and column_name = 'last_override_reason'
  ) then
    alter table public.tasks add column last_override_reason text null;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'tasks' and column_name = 'exception_type'
  ) then
    alter table public.tasks add column exception_type text null;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'tasks' and column_name = 'exception_note'
  ) then
    alter table public.tasks add column exception_note text null;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'tasks' and column_name = 'reopened_at'
  ) then
    alter table public.tasks add column reopened_at timestamptz null;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'tasks' and column_name = 'reopened_by'
  ) then
    alter table public.tasks add column reopened_by uuid null;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'tasks' and column_name = 'reopened_reason'
  ) then
    alter table public.tasks add column reopened_reason text null;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'tasks_last_override_by_fkey' and conrelid = 'public.tasks'::regclass
  ) then
    alter table public.tasks
      add constraint tasks_last_override_by_fkey
      foreign key (last_override_by) references auth.users (id) on delete set null;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'tasks_reopened_by_fkey' and conrelid = 'public.tasks'::regclass
  ) then
    alter table public.tasks
      add constraint tasks_reopened_by_fkey
      foreign key (reopened_by) references auth.users (id) on delete set null;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'tasks_exception_type_check' and conrelid = 'public.tasks'::regclass
  ) then
    alter table public.tasks
      add constraint tasks_exception_type_check
      check (
        exception_type is null
        or exception_type = any (array[
          'tenant_no_show'::text, 'prospect_no_show'::text, 'locked_access'::text,
          'rescheduled'::text, 'owner_hold'::text, 'cancelled_by_owner'::text, 'other'::text
        ])
      );
  end if;
end $$;

comment on column public.tasks.last_override_reason is
  'Last ops override reason when editing a task assigned to someone else.';
comment on column public.tasks.exception_type is
  'Latest block / no-show / reschedule / cancel exception.';

-- ---------------------------------------------------------------------------
-- checklist outcomes
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'task_checklist_items' and column_name = 'outcome'
  ) then
    alter table public.task_checklist_items
      add column outcome text not null default 'pending';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'task_checklist_items' and column_name = 'note'
  ) then
    alter table public.task_checklist_items add column note text null;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'task_checklist_items' and column_name = 'exception_reason'
  ) then
    alter table public.task_checklist_items add column exception_reason text null;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'task_checklist_items_outcome_check'
      and conrelid = 'public.task_checklist_items'::regclass
  ) then
    alter table public.task_checklist_items
      add constraint task_checklist_items_outcome_check
      check (outcome = any (array['pending'::text, 'pass'::text, 'issue'::text, 'na'::text, 'skipped_exception'::text]));
  end if;
end $$;

update public.task_checklist_items
set outcome = 'pass'
where is_done = true
  and outcome = 'pending';

update public.task_checklist_items
set value = null
where value is not null
  and btrim(value) in ('{}', '[]', 'null', '');

-- ---------------------------------------------------------------------------
-- Grants / RLS stay aligned with Phase 1a + 1b.1
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on table public.task_checklist_items to authenticated;
grant select, insert, update, delete on table public.task_checklist_items to service_role;
revoke all on table public.task_checklist_items from anon;

alter table public.task_checklist_items enable row level security;

drop policy if exists "Ops manage task checklist items" on public.task_checklist_items;
create policy "Ops manage task checklist items"
  on public.task_checklist_items for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));

drop policy if exists "Field PM manage assigned checklist items" on public.task_checklist_items;
create policy "Field PM manage assigned checklist items"
  on public.task_checklist_items for all to authenticated
  using (
    exists (
      select 1 from public.tasks t
      where t.id = task_id
        and public.has_org_role(t.organization_id, array['field_pm'::text])
        and (t.assignee_id = (select auth.uid()) or public.is_assigned_pm(t.customer_property_id))
    )
  )
  with check (
    exists (
      select 1 from public.tasks t
      where t.id = task_id
        and public.has_org_role(t.organization_id, array['field_pm'::text])
        and (t.assignee_id = (select auth.uid()) or public.is_assigned_pm(t.customer_property_id))
    )
  );
