-- Phase 1b.4: structured inspection payload, attachment section tags, and
-- field PM tenant contact reads. Additive and idempotent. Does not add
-- organization_id to existing tables (D2) and does not change profiles.role.

-- ---------------------------------------------------------------------------
-- visits: inspection form payload + summary columns
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'visits' and column_name = 'inspection_data'
  ) then
    alter table public.visits add column inspection_data jsonb not null default '{}'::jsonb;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'visits' and column_name = 'overall_condition'
  ) then
    alter table public.visits add column overall_condition text null;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'visits' and column_name = 'property_action_status'
  ) then
    alter table public.visits add column property_action_status text null;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'visits' and column_name = 'follow_up_required'
  ) then
    alter table public.visits add column follow_up_required boolean not null default false;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'visits' and column_name = 'follow_up_date'
  ) then
    alter table public.visits add column follow_up_date date null;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'visits' and column_name = 'estimated_urgency'
  ) then
    alter table public.visits add column estimated_urgency text null;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'visits' and column_name = 'immediate_escalation'
  ) then
    alter table public.visits add column immediate_escalation boolean not null default false;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'visits_overall_condition_check'
      and conrelid = 'public.visits'::regclass
  ) then
    alter table public.visits
      add constraint visits_overall_condition_check
      check (
        overall_condition is null
        or overall_condition in ('excellent', 'good', 'fair', 'poor', 'critical')
      );
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'visits_property_action_status_check'
      and conrelid = 'public.visits'::regclass
  ) then
    alter table public.visits
      add constraint visits_property_action_status_check
      check (
        property_action_status is null
        or property_action_status in (
          'no_action',
          'routine_maintenance',
          'vendor_required',
          'owner_approval',
          'tenant_action',
          'emergency'
        )
      );
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'visits_estimated_urgency_check'
      and conrelid = 'public.visits'::regclass
  ) then
    alter table public.visits
      add constraint visits_estimated_urgency_check
      check (
        estimated_urgency is null
        or estimated_urgency in ('immediate', 'within_48h', 'within_7d', 'within_30d', 'preventive')
      );
  end if;
end $$;

comment on column public.visits.inspection_data is
  'Structured 26-section property inspection payload: section outcomes, flagged items, repeatable rooms, meters, cleanliness, tenant discussion, issue register, and final rating.';

-- ---------------------------------------------------------------------------
-- task_attachments: section tag + caption
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'task_attachments' and column_name = 'section_key'
  ) then
    alter table public.task_attachments add column section_key text null;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'task_attachments' and column_name = 'caption'
  ) then
    alter table public.task_attachments add column caption text null;
  end if;
end $$;

create index if not exists idx_task_attachments_section_key
  on public.task_attachments using btree (task_id, section_key);

-- ---------------------------------------------------------------------------
-- tenants / tenancies RLS
-- Ops keep full read/write. Field PMs can read tenant contact details for
-- properties they are assigned to or currently executing a task on.
-- ---------------------------------------------------------------------------
drop policy if exists "Ops manage tenants" on public.tenants;
create policy "Ops manage tenants"
  on public.tenants for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));

drop policy if exists "Field PM read assigned tenants" on public.tenants;
create policy "Field PM read assigned tenants"
  on public.tenants for select to authenticated
  using (
    public.has_org_role(organization_id, array['field_pm'::text])
    and exists (
      select 1 from public.tenancies ty
      where ty.tenant_id = tenants.id
        and (
          public.is_assigned_pm(ty.customer_property_id)
          or public.is_task_assignee_for_property(ty.customer_property_id)
        )
    )
  );

drop policy if exists "Ops manage tenancies" on public.tenancies;
create policy "Ops manage tenancies"
  on public.tenancies for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));

drop policy if exists "Field PM read assigned tenancies" on public.tenancies;
create policy "Field PM read assigned tenancies"
  on public.tenancies for select to authenticated
  using (
    public.has_org_role(organization_id, array['field_pm'::text])
    and (
      public.is_assigned_pm(customer_property_id)
      or public.is_task_assignee_for_property(customer_property_id)
    )
  );
