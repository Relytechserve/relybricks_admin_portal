-- Phase 1b: additive property-master columns on public.customer_properties,
-- plus visits.counts_as_quarterly for the ad-hoc "counts as quarterly" toggle.
-- Does NOT add organization_id (locked D2). Idempotent. Safe to re-run.

-- ---------------------------------------------------------------------------
-- Property master (capture once, reuse everywhere)
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customer_properties'
      and column_name = 'zone_id'
  ) then
    alter table public.customer_properties
      add column zone_id uuid null;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customer_properties'
      and column_name = 'primary_pm_id'
  ) then
    alter table public.customer_properties
      add column primary_pm_id uuid null;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customer_properties'
      and column_name = 'ops_mode'
  ) then
    alter table public.customer_properties
      add column ops_mode text null;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customer_properties'
      and column_name = 'vacant_since'
  ) then
    alter table public.customer_properties
      add column vacant_since date null;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customer_properties'
      and column_name = 'target_rent'
  ) then
    alter table public.customer_properties
      add column target_rent numeric null;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customer_properties'
      and column_name = 'visit_cadence_months'
  ) then
    alter table public.customer_properties
      add column visit_cadence_months integer null;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customer_properties'
      and column_name = 'next_visit_due'
  ) then
    alter table public.customer_properties
      add column next_visit_due date null;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customer_properties'
      and column_name = 'amenities'
  ) then
    alter table public.customer_properties
      add column amenities jsonb not null default '{}'::jsonb;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customer_properties'
      and column_name = 'appliances'
  ) then
    alter table public.customer_properties
      add column appliances jsonb not null default '[]'::jsonb;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customer_properties'
      and column_name = 'owner_preferences'
  ) then
    alter table public.customer_properties
      add column owner_preferences text null;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'customer_properties_zone_id_fkey'
      and conrelid = 'public.customer_properties'::regclass
  ) then
    alter table public.customer_properties
      add constraint customer_properties_zone_id_fkey
      foreign key (zone_id) references public.zones (id) on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'customer_properties_primary_pm_id_fkey'
      and conrelid = 'public.customer_properties'::regclass
  ) then
    alter table public.customer_properties
      add constraint customer_properties_primary_pm_id_fkey
      foreign key (primary_pm_id) references auth.users (id) on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'customer_properties_ops_mode_check'
      and conrelid = 'public.customer_properties'::regclass
  ) then
    alter table public.customer_properties
      add constraint customer_properties_ops_mode_check
      check (
        ops_mode is null
        or ops_mode = any (array['rented'::text, 'active_letting'::text, 'care_only_vacant'::text])
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'customer_properties_visit_cadence_months_check'
      and conrelid = 'public.customer_properties'::regclass
  ) then
    alter table public.customer_properties
      add constraint customer_properties_visit_cadence_months_check
      check (
        visit_cadence_months is null
        or visit_cadence_months in (1, 2, 3)
      );
  end if;
end $$;

create index if not exists idx_customer_properties_zone_id
  on public.customer_properties using btree (zone_id);
create index if not exists idx_customer_properties_primary_pm_id
  on public.customer_properties using btree (primary_pm_id);
create index if not exists idx_customer_properties_ops_mode
  on public.customer_properties using btree (ops_mode);
create index if not exists idx_customer_properties_next_visit_due
  on public.customer_properties using btree (next_visit_due);

comment on column public.customer_properties.zone_id is
  'Phase 1b ops zone. Existing customer_properties rows stay without organization_id (D2).';
comment on column public.customer_properties.primary_pm_id is
  'Current primary field PM. History lives in property_assignments.';
comment on column public.customer_properties.ops_mode is
  'rented / active_letting / care_only_vacant. Active letting has no routine inspection cadence.';
comment on column public.customer_properties.vacant_since is
  'Date the property became vacant. Days vacant = today - vacant_since.';
comment on column public.customer_properties.target_rent is
  'Target monthly rent captured once and reused on listing / marketing checklists.';
comment on column public.customer_properties.visit_cadence_months is
  '3 for rented; 1 or 2 for care-only vacant; null for active letting.';
comment on column public.customer_properties.next_visit_due is
  'Mirrors the active visit_schedules.next_due_date for staff screens.';
comment on column public.customer_properties.amenities is
  'Property amenities captured once and reused on listing, agreement, and inspection checklists.';
comment on column public.customer_properties.appliances is
  'Appliance / inventory list captured once and reused on handover and inspection checklists.';
comment on column public.customer_properties.owner_preferences is
  'Owner preferences captured once during onboarding.';

-- ---------------------------------------------------------------------------
-- Ad-hoc visit: only advance next_due_date when ops ticks "counts as quarterly"
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'visits'
      and column_name = 'counts_as_quarterly'
  ) then
    alter table public.visits
      add column counts_as_quarterly boolean not null default false;
  end if;
end $$;

comment on column public.visits.counts_as_quarterly is
  'Ad-hoc visits leave visit_schedules.next_due_date unchanged unless ops ticks this flag.';
