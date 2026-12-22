-- Phase 1a Module 1 + Module 2 tables (spec §3.2). Every new table carries
-- organization_id, created_at, updated_at. Statuses use text + CHECK (no enums).
-- Existing customer_properties / customers / transactions / invoices are untouched.

-- ---------------------------------------------------------------------------
-- zones
-- ---------------------------------------------------------------------------
create table if not exists public.zones (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  name text not null,
  description text null,
  localities text[] not null default '{}'::text[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint zones_pkey primary key (id),
  constraint zones_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint zones_org_name_key unique (organization_id, name)
);

create index if not exists idx_zones_organization_id on public.zones using btree (organization_id);

drop trigger if exists trg_zones_set_updated_at on public.zones;
create trigger trg_zones_set_updated_at
  before update on public.zones
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- property_assignments
-- ---------------------------------------------------------------------------
create table if not exists public.property_assignments (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  customer_property_id uuid not null,
  pm_user_id uuid not null,
  is_primary boolean not null default false,
  starts_at timestamptz not null default now(),
  ends_at timestamptz null,
  reason text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint property_assignments_pkey primary key (id),
  constraint property_assignments_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint property_assignments_customer_property_id_fkey
    foreign key (customer_property_id) references public.customer_properties (id) on delete cascade,
  constraint property_assignments_pm_user_id_fkey
    foreign key (pm_user_id) references auth.users (id) on delete restrict
);

create index if not exists idx_property_assignments_organization_id
  on public.property_assignments using btree (organization_id);
create index if not exists idx_property_assignments_customer_property_id
  on public.property_assignments using btree (customer_property_id);
create index if not exists idx_property_assignments_pm_user_id
  on public.property_assignments using btree (pm_user_id);
create index if not exists idx_property_assignments_active_pm
  on public.property_assignments using btree (pm_user_id, customer_property_id)
  where ends_at is null;
create unique index if not exists idx_property_assignments_one_primary
  on public.property_assignments (customer_property_id)
  where is_primary = true and ends_at is null;

drop trigger if exists trg_property_assignments_set_updated_at on public.property_assignments;
create trigger trg_property_assignments_set_updated_at
  before update on public.property_assignments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- workflow_templates + items
-- ---------------------------------------------------------------------------
create table if not exists public.workflow_templates (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  name text not null,
  stage_key text not null,
  version integer not null default 1,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint workflow_templates_pkey primary key (id),
  constraint workflow_templates_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint workflow_templates_org_stage_version_key unique (organization_id, stage_key, version),
  constraint workflow_templates_stage_key_check check (
    stage_key = any (array[
      'onboarding'::text,
      'marketing'::text,
      'viewing'::text,
      'background_checks'::text,
      'agreement'::text,
      'key_handover'::text,
      'inspection_quarterly'::text,
      'inspection_vacant'::text,
      'move_out'::text
    ])
  )
);

create index if not exists idx_workflow_templates_organization_id
  on public.workflow_templates using btree (organization_id);
create index if not exists idx_workflow_templates_stage_key
  on public.workflow_templates using btree (organization_id, stage_key)
  where is_active = true;

drop trigger if exists trg_workflow_templates_set_updated_at on public.workflow_templates;
create trigger trg_workflow_templates_set_updated_at
  before update on public.workflow_templates
  for each row execute function public.set_updated_at();

create table if not exists public.workflow_template_items (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  template_id uuid not null,
  position integer not null,
  label text not null,
  item_type text not null default 'check',
  is_blocker boolean not null default false,
  reuse_source text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint workflow_template_items_pkey primary key (id),
  constraint workflow_template_items_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint workflow_template_items_template_id_fkey
    foreign key (template_id) references public.workflow_templates (id) on delete cascade,
  constraint workflow_template_items_template_position_key unique (template_id, position),
  constraint workflow_template_items_item_type_check check (
    item_type = any (array['check'::text, 'photo'::text, 'document'::text, 'text'::text, 'number'::text])
  )
);

create index if not exists idx_workflow_template_items_organization_id
  on public.workflow_template_items using btree (organization_id);
create index if not exists idx_workflow_template_items_template_id
  on public.workflow_template_items using btree (template_id);

drop trigger if exists trg_workflow_template_items_set_updated_at on public.workflow_template_items;
create trigger trg_workflow_template_items_set_updated_at
  before update on public.workflow_template_items
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- property_stages
-- ---------------------------------------------------------------------------
create table if not exists public.property_stages (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  customer_property_id uuid not null,
  stage_key text not null,
  status text not null default 'pending',
  started_at timestamptz null,
  completed_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint property_stages_pkey primary key (id),
  constraint property_stages_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint property_stages_customer_property_id_fkey
    foreign key (customer_property_id) references public.customer_properties (id) on delete cascade,
  constraint property_stages_property_stage_key unique (customer_property_id, stage_key),
  constraint property_stages_status_check check (
    status = any (array['pending'::text, 'in_progress'::text, 'completed'::text, 'skipped'::text])
  )
);

create index if not exists idx_property_stages_organization_id
  on public.property_stages using btree (organization_id);
create index if not exists idx_property_stages_customer_property_id
  on public.property_stages using btree (customer_property_id);
create index if not exists idx_property_stages_status
  on public.property_stages using btree (status);

drop trigger if exists trg_property_stages_set_updated_at on public.property_stages;
create trigger trg_property_stages_set_updated_at
  before update on public.property_stages
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- tenants must exist before tenancies; tenancies before tasks.tenancy_id
-- ---------------------------------------------------------------------------
create table if not exists public.tenants (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  auth_user_id uuid null,
  full_name text not null,
  email text null,
  phone text null,
  whatsapp text null,
  invited_at timestamptz null,
  activated_at timestamptz null,
  password_set_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tenants_pkey primary key (id),
  constraint tenants_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint tenants_auth_user_id_fkey
    foreign key (auth_user_id) references auth.users (id) on delete set null
);

create index if not exists idx_tenants_organization_id on public.tenants using btree (organization_id);
create index if not exists idx_tenants_auth_user_id on public.tenants using btree (auth_user_id);
create unique index if not exists idx_tenants_org_auth_user
  on public.tenants (organization_id, auth_user_id)
  where auth_user_id is not null;

drop trigger if exists trg_tenants_set_updated_at on public.tenants;
create trigger trg_tenants_set_updated_at
  before update on public.tenants
  for each row execute function public.set_updated_at();

create table if not exists public.tenancies (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  customer_property_id uuid not null,
  tenant_id uuid not null,
  start_date date null,
  end_date date null,
  move_in_date date null,
  key_handover_date date null,
  rent_amount numeric null,
  rent_due_day integer null,
  deposit_amount numeric null,
  lock_in_months integer null,
  notice_months integer null,
  status text not null default 'upcoming',
  ended_at timestamptz null,
  deposit_settled_at timestamptz null,
  read_only_until date null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tenancies_pkey primary key (id),
  constraint tenancies_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint tenancies_customer_property_id_fkey
    foreign key (customer_property_id) references public.customer_properties (id) on delete restrict,
  constraint tenancies_tenant_id_fkey
    foreign key (tenant_id) references public.tenants (id) on delete restrict,
  constraint tenancies_status_check check (
    status = any (array['upcoming'::text, 'active'::text, 'notice_given'::text, 'ended'::text])
  ),
  constraint tenancies_rent_due_day_check check (
    rent_due_day is null or (rent_due_day >= 1 and rent_due_day <= 28)
  )
);

create index if not exists idx_tenancies_organization_id on public.tenancies using btree (organization_id);
create index if not exists idx_tenancies_customer_property_id on public.tenancies using btree (customer_property_id);
create index if not exists idx_tenancies_tenant_id on public.tenancies using btree (tenant_id);
create index if not exists idx_tenancies_status on public.tenancies using btree (status);
create index if not exists idx_tenancies_read_only_until on public.tenancies using btree (read_only_until);

drop trigger if exists trg_tenancies_set_updated_at on public.tenancies;
create trigger trg_tenancies_set_updated_at
  before update on public.tenancies
  for each row execute function public.set_updated_at();

comment on column public.tenancies.deposit_settled_at is
  'D10: when the outgoing tenant deposit is settled. Used with ended_at to compute read_only_until.';
comment on column public.tenancies.read_only_until is
  'D10: last calendar day the outgoing tenant keeps read-only access. Null while ended and deposit is unsettled.';
comment on column public.tenancies.ended_at is
  'D10: move-out timestamp. Read-only window is 90 days after move-out or until deposit settled, whichever is later.';

-- D10: keep read_only_until in sync when a tenancy ends or the deposit is settled.
create or replace function public.sync_tenancy_read_only_until()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  move_out date;
  settled date;
begin
  if new.status = 'ended' then
    if new.ended_at is null then
      new.ended_at := now();
    end if;
    move_out := (new.ended_at at time zone 'utc')::date;
    if new.deposit_settled_at is null then
      -- Deposit still open: keep access until staff records settlement.
      new.read_only_until := null;
    else
      settled := (new.deposit_settled_at at time zone 'utc')::date;
      new.read_only_until := greatest(move_out + 90, settled);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_tenancies_sync_read_only_until on public.tenancies;
create trigger trg_tenancies_sync_read_only_until
  before insert or update on public.tenancies
  for each row execute function public.sync_tenancy_read_only_until();

-- ---------------------------------------------------------------------------
-- tasks + checklist + attachments
-- ---------------------------------------------------------------------------
create table if not exists public.tasks (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  customer_property_id uuid null,
  tenancy_id uuid null,
  stage_key text null,
  task_type text not null,
  title text not null,
  assignee_id uuid null,
  status text not null default 'open',
  priority text not null default 'normal',
  due_at timestamptz null,
  scheduled_at timestamptz null,
  started_at timestamptz null,
  completed_at timestamptz null,
  internal_notes text null,
  owner_visible_summary text null,
  source text not null default 'manual',
  parent_task_id uuid null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_pkey primary key (id),
  constraint tasks_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint tasks_customer_property_id_fkey
    foreign key (customer_property_id) references public.customer_properties (id) on delete cascade,
  constraint tasks_tenancy_id_fkey
    foreign key (tenancy_id) references public.tenancies (id) on delete set null,
  constraint tasks_assignee_id_fkey
    foreign key (assignee_id) references auth.users (id) on delete set null,
  constraint tasks_parent_task_id_fkey
    foreign key (parent_task_id) references public.tasks (id) on delete set null,
  constraint tasks_task_type_check check (
    task_type = any (array[
      'onboarding'::text, 'listing'::text, 'viewing'::text, 'bgv'::text, 'agreement'::text,
      'handover'::text, 'inspection_quarterly'::text, 'inspection_adhoc'::text,
      'inspection_vacant'::text, 'maintenance'::text, 'follow_up'::text
    ])
  ),
  constraint tasks_status_check check (
    status = any (array['open'::text, 'in_progress'::text, 'blocked'::text, 'completed'::text, 'cancelled'::text])
  ),
  constraint tasks_priority_check check (
    priority = any (array['low'::text, 'normal'::text, 'high'::text, 'urgent'::text])
  ),
  constraint tasks_source_check check (
    source = any (array['manual'::text, 'schedule'::text, 'tenant_request'::text])
  )
);

create index if not exists idx_tasks_organization_id on public.tasks using btree (organization_id);
create index if not exists idx_tasks_customer_property_id on public.tasks using btree (customer_property_id);
create index if not exists idx_tasks_tenancy_id on public.tasks using btree (tenancy_id);
create index if not exists idx_tasks_assignee_id on public.tasks using btree (assignee_id);
create index if not exists idx_tasks_status on public.tasks using btree (status);
create index if not exists idx_tasks_due_at on public.tasks using btree (due_at);
create index if not exists idx_tasks_scheduled_at on public.tasks using btree (scheduled_at);
create index if not exists idx_tasks_parent_task_id on public.tasks using btree (parent_task_id);
create index if not exists idx_tasks_org_assignee_status
  on public.tasks using btree (organization_id, assignee_id, status);

drop trigger if exists trg_tasks_set_updated_at on public.tasks;
create trigger trg_tasks_set_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

create table if not exists public.task_checklist_items (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  task_id uuid not null,
  label text not null,
  item_type text not null default 'check',
  is_blocker boolean not null default false,
  value text null,
  is_done boolean not null default false,
  done_by uuid null,
  done_at timestamptz null,
  reuse_source text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint task_checklist_items_pkey primary key (id),
  constraint task_checklist_items_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint task_checklist_items_task_id_fkey
    foreign key (task_id) references public.tasks (id) on delete cascade,
  constraint task_checklist_items_done_by_fkey
    foreign key (done_by) references auth.users (id) on delete set null,
  constraint task_checklist_items_item_type_check check (
    item_type = any (array['check'::text, 'photo'::text, 'document'::text, 'text'::text, 'number'::text])
  )
);

create index if not exists idx_task_checklist_items_organization_id
  on public.task_checklist_items using btree (organization_id);
create index if not exists idx_task_checklist_items_task_id
  on public.task_checklist_items using btree (task_id);

drop trigger if exists trg_task_checklist_items_set_updated_at on public.task_checklist_items;
create trigger trg_task_checklist_items_set_updated_at
  before update on public.task_checklist_items
  for each row execute function public.set_updated_at();

create table if not exists public.task_attachments (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  task_id uuid not null,
  storage_path text not null,
  kind text not null default 'photo',
  visibility text not null default 'internal',
  share_with_owner boolean not null default false,
  share_with_tenant boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint task_attachments_pkey primary key (id),
  constraint task_attachments_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint task_attachments_task_id_fkey
    foreign key (task_id) references public.tasks (id) on delete cascade,
  constraint task_attachments_kind_check check (
    kind = any (array['photo'::text, 'document'::text, 'video'::text])
  ),
  constraint task_attachments_visibility_check check (
    visibility = any (array['internal'::text, 'owner'::text, 'tenant'::text, 'owner_and_tenant'::text])
  )
);

create index if not exists idx_task_attachments_organization_id
  on public.task_attachments using btree (organization_id);
create index if not exists idx_task_attachments_task_id
  on public.task_attachments using btree (task_id);

drop trigger if exists trg_task_attachments_set_updated_at on public.task_attachments;
create trigger trg_task_attachments_set_updated_at
  before update on public.task_attachments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- visits + visit_schedules
-- ---------------------------------------------------------------------------
create table if not exists public.visits (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  task_id uuid null,
  customer_property_id uuid not null,
  visit_kind text not null,
  scheduled_for timestamptz null,
  started_at timestamptz null,
  completed_at timestamptz null,
  outcome text null,
  internal_notes text null,
  owner_summary text null,
  next_due_after date null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint visits_pkey primary key (id),
  constraint visits_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint visits_task_id_fkey
    foreign key (task_id) references public.tasks (id) on delete set null,
  constraint visits_customer_property_id_fkey
    foreign key (customer_property_id) references public.customer_properties (id) on delete cascade,
  constraint visits_visit_kind_check check (
    visit_kind = any (array['quarterly'::text, 'adhoc'::text, 'vacant_care'::text, 'onboarding'::text])
  )
);

create index if not exists idx_visits_organization_id on public.visits using btree (organization_id);
create index if not exists idx_visits_task_id on public.visits using btree (task_id);
create index if not exists idx_visits_customer_property_id on public.visits using btree (customer_property_id);
create index if not exists idx_visits_scheduled_for on public.visits using btree (scheduled_for);

drop trigger if exists trg_visits_set_updated_at on public.visits;
create trigger trg_visits_set_updated_at
  before update on public.visits
  for each row execute function public.set_updated_at();

create table if not exists public.visit_schedules (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  customer_property_id uuid not null,
  cadence_months integer not null,
  anchor_date date null,
  next_due_date date null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint visit_schedules_pkey primary key (id),
  constraint visit_schedules_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint visit_schedules_customer_property_id_fkey
    foreign key (customer_property_id) references public.customer_properties (id) on delete cascade,
  constraint visit_schedules_cadence_check check (cadence_months in (1, 2, 3))
);

create index if not exists idx_visit_schedules_organization_id
  on public.visit_schedules using btree (organization_id);
create index if not exists idx_visit_schedules_customer_property_id
  on public.visit_schedules using btree (customer_property_id);
create index if not exists idx_visit_schedules_next_due_date
  on public.visit_schedules using btree (next_due_date)
  where is_active = true;
create unique index if not exists idx_visit_schedules_one_active
  on public.visit_schedules (customer_property_id)
  where is_active = true;

drop trigger if exists trg_visit_schedules_set_updated_at on public.visit_schedules;
create trigger trg_visit_schedules_set_updated_at
  before update on public.visit_schedules
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- listings, prospects, pipeline
-- ---------------------------------------------------------------------------
create table if not exists public.listings (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  customer_property_id uuid not null,
  portal_name text not null,
  url text null,
  status text not null default 'draft',
  listed_at timestamptz null,
  visible_to_owner boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint listings_pkey primary key (id),
  constraint listings_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint listings_customer_property_id_fkey
    foreign key (customer_property_id) references public.customer_properties (id) on delete cascade,
  constraint listings_portal_name_check check (
    portal_name = any (array['99acres'::text, 'Magicbricks'::text, 'NoBroker'::text, 'other'::text])
  ),
  constraint listings_status_check check (
    status = any (array['draft'::text, 'live'::text, 'paused'::text, 'closed'::text])
  )
);

create index if not exists idx_listings_organization_id on public.listings using btree (organization_id);
create index if not exists idx_listings_customer_property_id on public.listings using btree (customer_property_id);
create index if not exists idx_listings_status on public.listings using btree (status);

drop trigger if exists trg_listings_set_updated_at on public.listings;
create trigger trg_listings_set_updated_at
  before update on public.listings
  for each row execute function public.set_updated_at();

create table if not exists public.prospects (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  full_name text not null,
  phone text null,
  email text null,
  whatsapp text null,
  budget_min numeric null,
  budget_max numeric null,
  preferred_zones text[] not null default '{}'::text[],
  bhk text null,
  move_in_by date null,
  household_type text null,
  pets boolean null,
  furnishing_pref text null,
  custom_tags jsonb not null default '{}'::jsonb,
  internal_notes text null,
  consent_to_contact boolean not null default false,
  consent_at timestamptz null,
  consent_source text null,
  source text null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint prospects_pkey primary key (id),
  constraint prospects_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint prospects_household_type_check check (
    household_type is null or household_type = any (array['family'::text, 'bachelors'::text])
  ),
  constraint prospects_source_check check (
    source is null or source = any (array['whatsapp'::text, 'phone'::text, 'email'::text, 'portal'::text])
  ),
  constraint prospects_status_check check (
    status = any (array['active'::text, 'placed'::text, 'inactive'::text, 'do_not_contact'::text])
  )
);

create index if not exists idx_prospects_organization_id on public.prospects using btree (organization_id);
create index if not exists idx_prospects_status on public.prospects using btree (status);
create index if not exists idx_prospects_phone on public.prospects using btree (phone);

drop trigger if exists trg_prospects_set_updated_at on public.prospects;
create trigger trg_prospects_set_updated_at
  before update on public.prospects
  for each row execute function public.set_updated_at();

create table if not exists public.prospect_interests (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  prospect_id uuid not null,
  customer_property_id uuid not null,
  pipeline_status text not null default 'enquiry',
  rank integer null,
  background_strength text null,
  offered_rent numeric null,
  deposit_ready boolean null,
  notes text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint prospect_interests_pkey primary key (id),
  constraint prospect_interests_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint prospect_interests_prospect_id_fkey
    foreign key (prospect_id) references public.prospects (id) on delete cascade,
  constraint prospect_interests_customer_property_id_fkey
    foreign key (customer_property_id) references public.customer_properties (id) on delete cascade,
  constraint prospect_interests_prospect_property_key unique (prospect_id, customer_property_id),
  constraint prospect_interests_pipeline_status_check check (
    pipeline_status = any (array[
      'enquiry'::text, 'viewing_scheduled'::text, 'viewed'::text, 'shortlisted'::text,
      'selected'::text, 'backup'::text, 'declined'::text, 'withdrawn'::text
    ])
  )
);

create index if not exists idx_prospect_interests_organization_id
  on public.prospect_interests using btree (organization_id);
create index if not exists idx_prospect_interests_prospect_id
  on public.prospect_interests using btree (prospect_id);
create index if not exists idx_prospect_interests_customer_property_id
  on public.prospect_interests using btree (customer_property_id);
create index if not exists idx_prospect_interests_pipeline_status
  on public.prospect_interests using btree (pipeline_status);

drop trigger if exists trg_prospect_interests_set_updated_at on public.prospect_interests;
create trigger trg_prospect_interests_set_updated_at
  before update on public.prospect_interests
  for each row execute function public.set_updated_at();

create table if not exists public.viewings (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  customer_property_id uuid not null,
  prospect_id uuid null,
  pm_user_id uuid null,
  slot_start timestamptz null,
  slot_end timestamptz null,
  status text not null default 'requested',
  source text null,
  outcome text null,
  internal_notes text null,
  owner_update_text text null,
  owner_update_status text not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint viewings_pkey primary key (id),
  constraint viewings_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint viewings_customer_property_id_fkey
    foreign key (customer_property_id) references public.customer_properties (id) on delete cascade,
  constraint viewings_prospect_id_fkey
    foreign key (prospect_id) references public.prospects (id) on delete set null,
  constraint viewings_pm_user_id_fkey
    foreign key (pm_user_id) references auth.users (id) on delete set null,
  constraint viewings_status_check check (
    status = any (array['requested'::text, 'scheduled'::text, 'completed'::text, 'no_show'::text, 'cancelled'::text])
  ),
  constraint viewings_owner_update_status_check check (
    owner_update_status = any (array['draft'::text, 'pending_approval'::text, 'approved'::text, 'sent'::text])
  )
);

create index if not exists idx_viewings_organization_id on public.viewings using btree (organization_id);
create index if not exists idx_viewings_customer_property_id on public.viewings using btree (customer_property_id);
create index if not exists idx_viewings_prospect_id on public.viewings using btree (prospect_id);
create index if not exists idx_viewings_pm_user_id on public.viewings using btree (pm_user_id);
create index if not exists idx_viewings_status on public.viewings using btree (status);
create index if not exists idx_viewings_slot_start on public.viewings using btree (slot_start);

drop trigger if exists trg_viewings_set_updated_at on public.viewings;
create trigger trg_viewings_set_updated_at
  before update on public.viewings
  for each row execute function public.set_updated_at();

create table if not exists public.negotiations (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  customer_property_id uuid not null,
  prospect_id uuid not null,
  round_no integer not null default 1,
  proposed_by text not null,
  rent numeric null,
  deposit numeric null,
  maintenance numeric null,
  lock_in_months integer null,
  notice_months integer null,
  move_in_date date null,
  other_terms jsonb not null default '{}'::jsonb,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint negotiations_pkey primary key (id),
  constraint negotiations_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint negotiations_customer_property_id_fkey
    foreign key (customer_property_id) references public.customer_properties (id) on delete cascade,
  constraint negotiations_prospect_id_fkey
    foreign key (prospect_id) references public.prospects (id) on delete cascade,
  constraint negotiations_round_key unique (customer_property_id, prospect_id, round_no),
  constraint negotiations_proposed_by_check check (
    proposed_by = any (array['owner'::text, 'tenant'::text, 'relybricks'::text])
  ),
  constraint negotiations_status_check check (
    status = any (array['open'::text, 'accepted'::text, 'rejected'::text, 'superseded'::text])
  )
);

create index if not exists idx_negotiations_organization_id on public.negotiations using btree (organization_id);
create index if not exists idx_negotiations_customer_property_id on public.negotiations using btree (customer_property_id);
create index if not exists idx_negotiations_prospect_id on public.negotiations using btree (prospect_id);

drop trigger if exists trg_negotiations_set_updated_at on public.negotiations;
create trigger trg_negotiations_set_updated_at
  before update on public.negotiations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- approvals + approval_settings (D5, D8)
-- ---------------------------------------------------------------------------
create table if not exists public.approval_settings (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  approval_type text not null,
  auto_approve boolean not null default false,
  threshold_amount numeric null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint approval_settings_pkey primary key (id),
  constraint approval_settings_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint approval_settings_org_type_key unique (organization_id, approval_type),
  constraint approval_settings_approval_type_check check (
    approval_type = any (array[
      'agreed_rent'::text, 'agreement'::text, 'viewing_owner_update'::text,
      'repair_quote'::text, 'repair_advance'::text, 'tenant_selection'::text
    ])
  )
);

create index if not exists idx_approval_settings_organization_id
  on public.approval_settings using btree (organization_id);

drop trigger if exists trg_approval_settings_set_updated_at on public.approval_settings;
create trigger trg_approval_settings_set_updated_at
  before update on public.approval_settings
  for each row execute function public.set_updated_at();

comment on column public.approval_settings.threshold_amount is
  'D5: optional later repair threshold. MVP requires owner approval for every repair quote and advance; keep NULL.';
comment on column public.approval_settings.auto_approve is
  'Default false. viewing_owner_update may be toggled later; MVP stays off.';

create table if not exists public.approvals (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  customer_property_id uuid null,
  tenancy_id uuid null,
  approval_type text not null,
  subject_table text null,
  subject_id uuid null,
  status text not null default 'pending',
  requested_by uuid null,
  decided_by_staff uuid null,
  decided_by_owner uuid null,
  decision_channel text null,
  decision_note text null,
  decided_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint approvals_pkey primary key (id),
  constraint approvals_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint approvals_customer_property_id_fkey
    foreign key (customer_property_id) references public.customer_properties (id) on delete cascade,
  constraint approvals_tenancy_id_fkey
    foreign key (tenancy_id) references public.tenancies (id) on delete set null,
  constraint approvals_requested_by_fkey
    foreign key (requested_by) references auth.users (id) on delete set null,
  constraint approvals_decided_by_staff_fkey
    foreign key (decided_by_staff) references auth.users (id) on delete set null,
  constraint approvals_decided_by_owner_fkey
    foreign key (decided_by_owner) references public.customers (id) on delete set null,
  constraint approvals_approval_type_check check (
    approval_type = any (array[
      'agreed_rent'::text, 'agreement'::text, 'viewing_owner_update'::text,
      'repair_quote'::text, 'repair_advance'::text, 'tenant_selection'::text
    ])
  ),
  constraint approvals_status_check check (
    status = any (array['pending'::text, 'approved'::text, 'rejected'::text, 'changes_requested'::text])
  ),
  constraint approvals_decision_channel_check check (
    decision_channel is null
    or decision_channel = any (array['portal'::text, 'email'::text, 'whatsapp'::text, 'call'::text])
  )
);

create index if not exists idx_approvals_organization_id on public.approvals using btree (organization_id);
create index if not exists idx_approvals_customer_property_id on public.approvals using btree (customer_property_id);
create index if not exists idx_approvals_tenancy_id on public.approvals using btree (tenancy_id);
create index if not exists idx_approvals_status on public.approvals using btree (status);
create index if not exists idx_approvals_approval_type on public.approvals using btree (approval_type);

drop trigger if exists trg_approvals_set_updated_at on public.approvals;
create trigger trg_approvals_set_updated_at
  before update on public.approvals
  for each row execute function public.set_updated_at();

comment on table public.approvals is
  'D8 MVP: team records owner decision, channel (portal/email/whatsapp/call) and timestamp.';

-- ---------------------------------------------------------------------------
-- agreements + versions
-- ---------------------------------------------------------------------------
create table if not exists public.agreements (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  tenancy_id uuid null,
  customer_property_id uuid not null,
  current_version integer not null default 1,
  status text not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint agreements_pkey primary key (id),
  constraint agreements_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint agreements_tenancy_id_fkey
    foreign key (tenancy_id) references public.tenancies (id) on delete set null,
  constraint agreements_customer_property_id_fkey
    foreign key (customer_property_id) references public.customer_properties (id) on delete cascade,
  constraint agreements_status_check check (
    status = any (array['draft'::text, 'in_review'::text, 'approved'::text, 'signed'::text])
  )
);

create index if not exists idx_agreements_organization_id on public.agreements using btree (organization_id);
create index if not exists idx_agreements_tenancy_id on public.agreements using btree (tenancy_id);
create index if not exists idx_agreements_customer_property_id on public.agreements using btree (customer_property_id);

drop trigger if exists trg_agreements_set_updated_at on public.agreements;
create trigger trg_agreements_set_updated_at
  before update on public.agreements
  for each row execute function public.set_updated_at();

create table if not exists public.agreement_versions (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  agreement_id uuid not null,
  version_no integer not null,
  storage_path text null,
  change_summary text null,
  changed_by uuid null,
  approved_by uuid null,
  approved_at timestamptz null,
  signed_by_relybricks_at timestamptz null,
  signed_by_tenant_at timestamptz null,
  signed_by_owner_at timestamptz null,
  visible_to_owner boolean not null default false,
  visible_to_tenant boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint agreement_versions_pkey primary key (id),
  constraint agreement_versions_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint agreement_versions_agreement_id_fkey
    foreign key (agreement_id) references public.agreements (id) on delete cascade,
  constraint agreement_versions_changed_by_fkey
    foreign key (changed_by) references auth.users (id) on delete set null,
  constraint agreement_versions_approved_by_fkey
    foreign key (approved_by) references auth.users (id) on delete set null,
  constraint agreement_versions_agreement_version_key unique (agreement_id, version_no)
);

create index if not exists idx_agreement_versions_organization_id
  on public.agreement_versions using btree (organization_id);
create index if not exists idx_agreement_versions_agreement_id
  on public.agreement_versions using btree (agreement_id);

drop trigger if exists trg_agreement_versions_set_updated_at on public.agreement_versions;
create trigger trg_agreement_versions_set_updated_at
  before update on public.agreement_versions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- key custody
-- ---------------------------------------------------------------------------
create table if not exists public.key_custody (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  customer_property_id uuid not null,
  holder_type text not null,
  holder_user_id uuid null,
  holder_name text null,
  copies_count integer not null default 1,
  since timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint key_custody_pkey primary key (id),
  constraint key_custody_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint key_custody_customer_property_id_fkey
    foreign key (customer_property_id) references public.customer_properties (id) on delete cascade,
  constraint key_custody_holder_user_id_fkey
    foreign key (holder_user_id) references auth.users (id) on delete set null,
  constraint key_custody_property_key unique (customer_property_id),
  constraint key_custody_holder_type_check check (
    holder_type = any (array['office'::text, 'pm'::text, 'owner'::text, 'tenant'::text, 'builder'::text])
  )
);

create index if not exists idx_key_custody_organization_id on public.key_custody using btree (organization_id);
create index if not exists idx_key_custody_customer_property_id on public.key_custody using btree (customer_property_id);
create index if not exists idx_key_custody_holder_user_id on public.key_custody using btree (holder_user_id);

drop trigger if exists trg_key_custody_set_updated_at on public.key_custody;
create trigger trg_key_custody_set_updated_at
  before update on public.key_custody
  for each row execute function public.set_updated_at();

create table if not exists public.key_custody_events (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  customer_property_id uuid not null,
  from_holder text null,
  to_holder text null,
  stage_key text null,
  moved_at timestamptz not null default now(),
  moved_by uuid null,
  note text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint key_custody_events_pkey primary key (id),
  constraint key_custody_events_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint key_custody_events_customer_property_id_fkey
    foreign key (customer_property_id) references public.customer_properties (id) on delete cascade,
  constraint key_custody_events_moved_by_fkey
    foreign key (moved_by) references auth.users (id) on delete set null
);

create index if not exists idx_key_custody_events_organization_id
  on public.key_custody_events using btree (organization_id);
create index if not exists idx_key_custody_events_customer_property_id
  on public.key_custody_events using btree (customer_property_id);

drop trigger if exists trg_key_custody_events_set_updated_at on public.key_custody_events;
create trigger trg_key_custody_events_set_updated_at
  before update on public.key_custody_events
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- rent, maintenance, tickets, requests, notifications, staff messages
-- ---------------------------------------------------------------------------
create table if not exists public.rent_confirmations (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  tenancy_id uuid not null,
  period_month date not null,
  amount numeric null,
  utr_reference text null,
  screenshot_path text null,
  status text not null default 'submitted',
  submitted_at timestamptz not null default now(),
  verified_by uuid null,
  verified_at timestamptz null,
  receipt_path text null,
  owner_visible boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rent_confirmations_pkey primary key (id),
  constraint rent_confirmations_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint rent_confirmations_tenancy_id_fkey
    foreign key (tenancy_id) references public.tenancies (id) on delete cascade,
  constraint rent_confirmations_verified_by_fkey
    foreign key (verified_by) references auth.users (id) on delete set null,
  constraint rent_confirmations_tenancy_period_key unique (tenancy_id, period_month),
  constraint rent_confirmations_status_check check (
    status = any (array['submitted'::text, 'verified'::text, 'rejected'::text])
  ),
  constraint rent_confirmations_period_month_check check (
    period_month = date_trunc('month', period_month::timestamp)::date
  )
);

create index if not exists idx_rent_confirmations_organization_id
  on public.rent_confirmations using btree (organization_id);
create index if not exists idx_rent_confirmations_tenancy_id
  on public.rent_confirmations using btree (tenancy_id);
create index if not exists idx_rent_confirmations_status
  on public.rent_confirmations using btree (status);

drop trigger if exists trg_rent_confirmations_set_updated_at on public.rent_confirmations;
create trigger trg_rent_confirmations_set_updated_at
  before update on public.rent_confirmations
  for each row execute function public.set_updated_at();

create table if not exists public.rent_reminders_log (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  tenancy_id uuid not null,
  period_month date not null,
  kind text not null,
  sent_at timestamptz not null default now(),
  channel text not null default 'email',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rent_reminders_log_pkey primary key (id),
  constraint rent_reminders_log_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint rent_reminders_log_tenancy_id_fkey
    foreign key (tenancy_id) references public.tenancies (id) on delete cascade,
  constraint rent_reminders_log_unique_send unique (tenancy_id, period_month, kind),
  constraint rent_reminders_log_kind_check check (
    kind = any (array['due_soon'::text, 'due'::text, 'overdue'::text])
  ),
  constraint rent_reminders_log_period_month_check check (
    period_month = date_trunc('month', period_month::timestamp)::date
  )
);

create index if not exists idx_rent_reminders_log_organization_id
  on public.rent_reminders_log using btree (organization_id);
create index if not exists idx_rent_reminders_log_tenancy_id
  on public.rent_reminders_log using btree (tenancy_id);

drop trigger if exists trg_rent_reminders_log_set_updated_at on public.rent_reminders_log;
create trigger trg_rent_reminders_log_set_updated_at
  before update on public.rent_reminders_log
  for each row execute function public.set_updated_at();

comment on table public.rent_reminders_log is
  'D9: due_soon / due / overdue. Unique (tenancy_id, period_month, kind) so cron retries never double-send.';

create table if not exists public.maintenance_requests (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  tenancy_id uuid not null,
  task_id uuid null,
  category text null,
  urgency text not null default 'normal',
  description text not null,
  status text not null default 'submitted',
  quote_amount numeric null,
  advance_required numeric null,
  owner_approval_id uuid null,
  resolved_at timestamptz null,
  tenant_confirmed_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint maintenance_requests_pkey primary key (id),
  constraint maintenance_requests_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint maintenance_requests_tenancy_id_fkey
    foreign key (tenancy_id) references public.tenancies (id) on delete cascade,
  constraint maintenance_requests_task_id_fkey
    foreign key (task_id) references public.tasks (id) on delete set null,
  constraint maintenance_requests_owner_approval_id_fkey
    foreign key (owner_approval_id) references public.approvals (id) on delete set null,
  constraint maintenance_requests_urgency_check check (
    urgency = any (array['low'::text, 'normal'::text, 'high'::text, 'emergency'::text])
  ),
  constraint maintenance_requests_status_check check (
    status = any (array[
      'submitted'::text, 'assigned'::text, 'quote_pending'::text, 'awaiting_owner_approval'::text,
      'approved'::text, 'in_progress'::text, 'resolved'::text, 'tenant_confirmed'::text, 'closed'::text
    ])
  )
);

create index if not exists idx_maintenance_requests_organization_id
  on public.maintenance_requests using btree (organization_id);
create index if not exists idx_maintenance_requests_tenancy_id
  on public.maintenance_requests using btree (tenancy_id);
create index if not exists idx_maintenance_requests_task_id
  on public.maintenance_requests using btree (task_id);
create index if not exists idx_maintenance_requests_status
  on public.maintenance_requests using btree (status);
create index if not exists idx_maintenance_requests_owner_approval_id
  on public.maintenance_requests using btree (owner_approval_id);

drop trigger if exists trg_maintenance_requests_set_updated_at on public.maintenance_requests;
create trigger trg_maintenance_requests_set_updated_at
  before update on public.maintenance_requests
  for each row execute function public.set_updated_at();

create table if not exists public.tickets (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  tenancy_id uuid not null,
  subject text not null,
  category text null,
  status text not null default 'open',
  opened_by uuid null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tickets_pkey primary key (id),
  constraint tickets_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint tickets_tenancy_id_fkey
    foreign key (tenancy_id) references public.tenancies (id) on delete cascade,
  constraint tickets_opened_by_fkey
    foreign key (opened_by) references auth.users (id) on delete set null,
  constraint tickets_status_check check (
    status = any (array['open'::text, 'pending'::text, 'resolved'::text, 'closed'::text])
  )
);

create index if not exists idx_tickets_organization_id on public.tickets using btree (organization_id);
create index if not exists idx_tickets_tenancy_id on public.tickets using btree (tenancy_id);
create index if not exists idx_tickets_status on public.tickets using btree (status);

drop trigger if exists trg_tickets_set_updated_at on public.tickets;
create trigger trg_tickets_set_updated_at
  before update on public.tickets
  for each row execute function public.set_updated_at();

create table if not exists public.ticket_messages (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  ticket_id uuid not null,
  sender_type text not null,
  sender_id uuid null,
  body text not null,
  attachment_path text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ticket_messages_pkey primary key (id),
  constraint ticket_messages_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint ticket_messages_ticket_id_fkey
    foreign key (ticket_id) references public.tickets (id) on delete cascade,
  constraint ticket_messages_sender_id_fkey
    foreign key (sender_id) references auth.users (id) on delete set null,
  constraint ticket_messages_sender_type_check check (
    sender_type = any (array['tenant'::text, 'staff'::text])
  )
);

create index if not exists idx_ticket_messages_organization_id
  on public.ticket_messages using btree (organization_id);
create index if not exists idx_ticket_messages_ticket_id
  on public.ticket_messages using btree (ticket_id);

drop trigger if exists trg_ticket_messages_set_updated_at on public.ticket_messages;
create trigger trg_ticket_messages_set_updated_at
  before update on public.ticket_messages
  for each row execute function public.set_updated_at();

create table if not exists public.tenancy_requests (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  tenancy_id uuid not null,
  request_type text not null,
  requested_date date null,
  note text null,
  status text not null default 'submitted',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tenancy_requests_pkey primary key (id),
  constraint tenancy_requests_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint tenancy_requests_tenancy_id_fkey
    foreign key (tenancy_id) references public.tenancies (id) on delete cascade,
  constraint tenancy_requests_request_type_check check (
    request_type = any (array['renewal'::text, 'notice_to_vacate'::text])
  ),
  constraint tenancy_requests_status_check check (
    status = any (array['submitted'::text, 'acknowledged'::text, 'approved'::text, 'declined'::text, 'closed'::text])
  )
);

create index if not exists idx_tenancy_requests_organization_id
  on public.tenancy_requests using btree (organization_id);
create index if not exists idx_tenancy_requests_tenancy_id
  on public.tenancy_requests using btree (tenancy_id);
create index if not exists idx_tenancy_requests_status
  on public.tenancy_requests using btree (status);

drop trigger if exists trg_tenancy_requests_set_updated_at on public.tenancy_requests;
create trigger trg_tenancy_requests_set_updated_at
  before update on public.tenancy_requests
  for each row execute function public.set_updated_at();

create table if not exists public.notifications (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  recipient_user_id uuid not null,
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notifications_pkey primary key (id),
  constraint notifications_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint notifications_recipient_user_id_fkey
    foreign key (recipient_user_id) references auth.users (id) on delete cascade
);

create index if not exists idx_notifications_organization_id on public.notifications using btree (organization_id);
create index if not exists idx_notifications_recipient_user_id
  on public.notifications using btree (recipient_user_id, created_at desc);
create index if not exists idx_notifications_unread
  on public.notifications using btree (recipient_user_id)
  where read_at is null;

drop trigger if exists trg_notifications_set_updated_at on public.notifications;
create trigger trg_notifications_set_updated_at
  before update on public.notifications
  for each row execute function public.set_updated_at();

create table if not exists public.staff_messages (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  from_user_id uuid not null,
  to_user_id uuid not null,
  body text not null,
  meeting_link text null,
  due_at timestamptz null,
  read_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_messages_pkey primary key (id),
  constraint staff_messages_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint staff_messages_from_user_id_fkey
    foreign key (from_user_id) references auth.users (id) on delete cascade,
  constraint staff_messages_to_user_id_fkey
    foreign key (to_user_id) references auth.users (id) on delete cascade
);

create index if not exists idx_staff_messages_organization_id
  on public.staff_messages using btree (organization_id);
create index if not exists idx_staff_messages_from_user_id on public.staff_messages using btree (from_user_id);
create index if not exists idx_staff_messages_to_user_id on public.staff_messages using btree (to_user_id);
create index if not exists idx_staff_messages_due_at on public.staff_messages using btree (due_at);

drop trigger if exists trg_staff_messages_set_updated_at on public.staff_messages;
create trigger trg_staff_messages_set_updated_at
  before update on public.staff_messages
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Remaining helpers that depend on assignments / tenancies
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
    and exists (
      select 1
      from public.property_assignments pa
      where pa.customer_property_id = p_property_id
        and pa.pm_user_id = (select auth.uid())
        and pa.starts_at <= now()
        and (pa.ends_at is null or pa.ends_at > now())
    );
$$;

create or replace function public.tenant_tenancy_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public, auth
as $$
  -- D10: active/upcoming/notice_given, or ended with read-only window still open.
  -- When status = ended and deposit is unsettled, read_only_until stays NULL and
  -- access continues until settlement; after settlement the later of +90 days
  -- or settlement date applies.
  select t.id
  from public.tenancies t
  join public.tenants tn on tn.id = t.tenant_id
  where tn.auth_user_id = (select auth.uid())
    and (
      t.status = any (array['upcoming'::text, 'active'::text, 'notice_given'::text])
      or (
        t.status = 'ended'
        and (
          t.read_only_until is null
          or t.read_only_until >= current_date
        )
      )
    );
$$;

create or replace function public.tenant_property_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public, auth
as $$
  select t.customer_property_id
  from public.tenancies t
  where t.id in (select public.tenant_tenancy_ids());
$$;

revoke all on function public.is_assigned_pm(uuid) from public;
revoke all on function public.tenant_tenancy_ids() from public;
revoke all on function public.tenant_property_ids() from public;
revoke all on function public.sync_tenancy_read_only_until() from public;

grant execute on function public.is_assigned_pm(uuid) to authenticated;
grant execute on function public.tenant_tenancy_ids() to authenticated;
grant execute on function public.tenant_property_ids() to authenticated;

comment on function public.is_assigned_pm(uuid) is
  'True when the signed-in user is an active PM assignee for the property.';
comment on function public.tenant_tenancy_ids() is
  'Tenancy ids visible to the signed-in tenant, including the D10 post-move-out read-only window.';
