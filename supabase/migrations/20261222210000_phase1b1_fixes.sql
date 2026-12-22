-- Phase 1b.1: live-matching property backfill, checklist sort_order, and RLS
-- alignment so a field PM assigned to a task can execute it. Idempotent.
-- Does not add organization_id to existing tables (D2).
-- Does not change profiles.role.

-- ---------------------------------------------------------------------------
-- Checklist order
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'task_checklist_items'
      and column_name = 'sort_order'
  ) then
    alter table public.task_checklist_items
      add column sort_order integer not null default 0;
  end if;
end $$;

comment on column public.task_checklist_items.sort_order is
  'Template position. Checklists render in this order rather than alphabetically.';

-- Backfill existing rows that still have the default 0, preserving insertion order.
with ranked as (
  select
    id,
    row_number() over (partition by task_id order by created_at, label, id) as rn
  from public.task_checklist_items
)
update public.task_checklist_items t
set sort_order = ranked.rn
from ranked
where t.id = ranked.id
  and t.sort_order = 0;

create index if not exists idx_task_checklist_items_task_sort
  on public.task_checklist_items using btree (task_id, sort_order);

-- ---------------------------------------------------------------------------
-- Allow move_out tasks and an assessment lifecycle stage
-- ---------------------------------------------------------------------------
alter table public.tasks drop constraint if exists tasks_task_type_check;
alter table public.tasks
  add constraint tasks_task_type_check check (
    task_type = any (array[
      'onboarding'::text, 'listing'::text, 'viewing'::text, 'bgv'::text, 'agreement'::text,
      'handover'::text, 'inspection_quarterly'::text, 'inspection_adhoc'::text,
      'inspection_vacant'::text, 'maintenance'::text, 'follow_up'::text, 'move_out'::text
    ])
  );

alter table public.workflow_templates drop constraint if exists workflow_templates_stage_key_check;
alter table public.workflow_templates
  add constraint workflow_templates_stage_key_check check (
    stage_key = any (array[
      'onboarding'::text,
      'assessment'::text,
      'marketing'::text,
      'viewing'::text,
      'background_checks'::text,
      'agreement'::text,
      'key_handover'::text,
      'inspection_quarterly'::text,
      'inspection_vacant'::text,
      'move_out'::text
    ])
  );

-- ---------------------------------------------------------------------------
-- Backfill matching the 22 Dec 2026 live apply on Relybricks_Portal.
-- Occupied -> rented / 3-month cadence. target_rent from rental_value.
-- Vacant stays ops_mode NULL so ops picks Active Letting vs Care-Only.
-- Archived owners are excluded. visit_schedules.next_due_date stays null
-- until ops sets the first date.
-- ---------------------------------------------------------------------------
update public.customer_properties cp
set
  ops_mode = 'rented',
  visit_cadence_months = 3
from public.customers c
where c.id = cp.customer_id
  and c.archived_at is null
  and cp.property_status = 'Occupied'
  and cp.ops_mode is null;

update public.customer_properties cp
set target_rent = cp.rental_value
from public.customers c
where c.id = cp.customer_id
  and c.archived_at is null
  and cp.rental_value is not null
  and cp.rental_value > 0
  and cp.target_rent is null;

insert into public.visit_schedules (
  organization_id, customer_property_id, cadence_months, anchor_date, next_due_date, is_active
)
select
  o.id,
  cp.id,
  3,
  current_date,
  cp.next_visit_due,
  true
from public.customer_properties cp
join public.customers c on c.id = cp.customer_id
join public.organizations o on o.slug = 'relybricks'
where c.archived_at is null
  and cp.ops_mode = 'rented'
  and not exists (
    select 1
    from public.visit_schedules vs
    where vs.customer_property_id = cp.id
      and vs.is_active = true
  );

-- ---------------------------------------------------------------------------
-- primary_pm_id counts as assigned PM, alongside active property_assignments
-- ---------------------------------------------------------------------------
create or replace function public.is_assigned_pm(p_property_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select
    (select auth.uid()) is not null
    and p_property_id is not null
    and (
      exists (
        select 1
        from public.property_assignments pa
        where pa.customer_property_id = p_property_id
          and pa.pm_user_id = (select auth.uid())
          and pa.starts_at <= now()
          and (pa.ends_at is null or pa.ends_at > now())
      )
      or exists (
        select 1
        from public.customer_properties cp
        where cp.id = p_property_id
          and cp.primary_pm_id = (select auth.uid())
      )
    );
$$;

create or replace function public.is_task_assignee_for_property(p_property_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select
    (select auth.uid()) is not null
    and p_property_id is not null
    and exists (
      select 1
      from public.tasks t
      where t.customer_property_id = p_property_id
        and t.assignee_id = (select auth.uid())
    );
$$;

revoke all on function public.is_assigned_pm(uuid) from public;
revoke all on function public.is_task_assignee_for_property(uuid) from public;
grant execute on function public.is_assigned_pm(uuid) to authenticated;
grant execute on function public.is_task_assignee_for_property(uuid) to authenticated;

comment on function public.is_assigned_pm(uuid) is
  'True when the signed-in user is an active PM assignee or customer_properties.primary_pm_id.';
comment on function public.is_task_assignee_for_property(uuid) is
  'True when the signed-in user is assignee of at least one task on the property.';

-- ---------------------------------------------------------------------------
-- Field PM task assignees can log visits and key custody for that property.
-- property_documents, ops-internal, and rent-proofs stay unchanged.
-- ---------------------------------------------------------------------------
drop policy if exists "Field PM manage assigned visits" on public.visits;
create policy "Field PM manage assigned visits"
  on public.visits for all to authenticated
  using (
    public.has_org_role(organization_id, array['field_pm'::text])
    and (
      public.is_assigned_pm(customer_property_id)
      or public.is_task_assignee_for_property(customer_property_id)
    )
  )
  with check (
    public.has_org_role(organization_id, array['field_pm'::text])
    and (
      public.is_assigned_pm(customer_property_id)
      or public.is_task_assignee_for_property(customer_property_id)
    )
  );

drop policy if exists "Field PM manage assigned key custody" on public.key_custody;
create policy "Field PM manage assigned key custody"
  on public.key_custody for all to authenticated
  using (
    public.has_org_role(organization_id, array['field_pm'::text])
    and (
      public.is_assigned_pm(customer_property_id)
      or public.is_task_assignee_for_property(customer_property_id)
    )
  )
  with check (
    public.has_org_role(organization_id, array['field_pm'::text])
    and (
      public.is_assigned_pm(customer_property_id)
      or public.is_task_assignee_for_property(customer_property_id)
    )
  );

drop policy if exists "Field PM manage assigned key custody events" on public.key_custody_events;
create policy "Field PM manage assigned key custody events"
  on public.key_custody_events for all to authenticated
  using (
    public.has_org_role(organization_id, array['field_pm'::text])
    and (
      public.is_assigned_pm(customer_property_id)
      or public.is_task_assignee_for_property(customer_property_id)
    )
  )
  with check (
    public.has_org_role(organization_id, array['field_pm'::text])
    and (
      public.is_assigned_pm(customer_property_id)
      or public.is_task_assignee_for_property(customer_property_id)
    )
  );

drop policy if exists "Staff manage task-media files" on storage.objects;
create policy "Staff manage task-media files"
  on storage.objects
  for all
  to authenticated
  using (
    bucket_id = 'task-media'
    and public.is_org_staff(public.try_uuid(split_part(name, '/', 1)))
    and (
      public.is_org_ops(public.try_uuid(split_part(name, '/', 1)))
      or public.is_assigned_pm(public.try_uuid(split_part(name, '/', 2)))
      or public.is_task_assignee_for_property(public.try_uuid(split_part(name, '/', 2)))
    )
  )
  with check (
    bucket_id = 'task-media'
    and public.is_org_staff(public.try_uuid(split_part(name, '/', 1)))
    and (
      public.is_org_ops(public.try_uuid(split_part(name, '/', 1)))
      or public.is_assigned_pm(public.try_uuid(split_part(name, '/', 2)))
      or public.is_task_assignee_for_property(public.try_uuid(split_part(name, '/', 2)))
    )
  );
