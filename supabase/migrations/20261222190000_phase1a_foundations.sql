-- Phase 1a foundations: updated_at helper, D3 role widen, organizations, org_members,
-- and core RLS helper functions. Additive only. Does not alter the 19 existing tables
-- except widening profiles.role (D3) and later D4 columns on property_documents.
--
-- Locked: D2 (organization_id on NEW tables only), D3 (staff roles live in org_members).

-- ---------------------------------------------------------------------------
-- Reusable updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

comment on function public.set_updated_at() is
  'BEFORE UPDATE trigger: stamps updated_at with now().';

-- ---------------------------------------------------------------------------
-- D3: widen profiles.role to allow tenant. Staff sub-roles stay in org_members.
-- Existing admin/customer checks keep working.
-- ---------------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role = any (array['customer'::text, 'admin'::text, 'tenant'::text]));

-- ---------------------------------------------------------------------------
-- organizations (Relybricks is org #1). Branding hooks unused until white-label.
-- ---------------------------------------------------------------------------
create table if not exists public.organizations (
  id uuid not null default gen_random_uuid(),
  name text not null,
  slug text not null,
  display_name text null,
  logo_path text null,
  primary_color text null,
  subdomain text null,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organizations_pkey primary key (id),
  constraint organizations_slug_key unique (slug),
  constraint organizations_subdomain_key unique (subdomain),
  constraint organizations_slug_format_check check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$')
);

create index if not exists idx_organizations_slug on public.organizations using btree (slug);

drop trigger if exists trg_organizations_set_updated_at on public.organizations;
create trigger trg_organizations_set_updated_at
  before update on public.organizations
  for each row execute function public.set_updated_at();

comment on table public.organizations is
  'SaaS tenant. Relybricks is organisation #1. Branding columns are unused until white-label.';

-- Seed org #1 early so helper fallbacks and later seeds can resolve slug = relybricks.
insert into public.organizations (name, slug, display_name, primary_color, settings)
values (
  'Relybricks Property Management',
  'relybricks',
  'Relybricks',
  '#0f172a',
  '{}'::jsonb
)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- org_members: staff roles (D3). Do not invent user UUIDs here.
-- ---------------------------------------------------------------------------
create table if not exists public.org_members (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  user_id uuid not null,
  role text not null,
  display_name text null,
  phone text null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint org_members_pkey primary key (id),
  constraint org_members_organization_id_fkey
    foreign key (organization_id) references public.organizations (id) on delete restrict,
  constraint org_members_user_id_fkey
    foreign key (user_id) references auth.users (id) on delete cascade,
  constraint org_members_org_user_key unique (organization_id, user_id),
  constraint org_members_role_check
    check (role = any (array['org_admin'::text, 'ops_manager'::text, 'field_pm'::text]))
);

create index if not exists idx_org_members_organization_id on public.org_members using btree (organization_id);
create index if not exists idx_org_members_user_id on public.org_members using btree (user_id);
create index if not exists idx_org_members_org_role_active
  on public.org_members using btree (organization_id, role)
  where is_active = true;

drop trigger if exists trg_org_members_set_updated_at on public.org_members;
create trigger trg_org_members_set_updated_at
  before update on public.org_members
  for each row execute function public.set_updated_at();

comment on table public.org_members is
  'Staff membership and sub-roles (org_admin, ops_manager, field_pm). profiles.role stays admin/customer/tenant.';

-- ---------------------------------------------------------------------------
-- Helper functions (SECURITY DEFINER, STABLE). Always bind to auth.uid().
-- Fallback: while a profiles.role = admin user has no org_members row at all
-- (active or inactive), treat that user as org_admin of Relybricks so existing
-- admins are not locked out. A deactivated membership must not re-elevate them.
-- Populate org_members promptly so field PMs do not keep the fallback.
-- ---------------------------------------------------------------------------
create or replace function public.relybricks_org_id()
returns uuid
language sql
stable
security definer
set search_path = public, auth
as $$
  select o.id
  from public.organizations o
  where o.slug = 'relybricks'
  limit 1;
$$;

create or replace function public.is_legacy_admin_without_org_membership()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select
    (select auth.uid()) is not null
    and exists (
      select 1
      from public.profiles p
      where p.user_id = (select auth.uid())
        and p.role = 'admin'
    )
    and not exists (
      select 1
      from public.org_members m
      where m.user_id = (select auth.uid())
    );
$$;

create or replace function public.current_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public, auth
as $$
  select m.organization_id
  from public.org_members m
  where m.user_id = (select auth.uid())
    and m.is_active = true
  union
  select public.relybricks_org_id()
  where public.is_legacy_admin_without_org_membership()
    and public.relybricks_org_id() is not null;
$$;

create or replace function public.has_org_role(p_org_id uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select
    (select auth.uid()) is not null
    and p_org_id is not null
    and (
      exists (
        select 1
        from public.org_members m
        where m.organization_id = p_org_id
          and m.user_id = (select auth.uid())
          and m.is_active = true
          and m.role = any (p_roles)
      )
      or (
        public.is_legacy_admin_without_org_membership()
        and p_org_id = public.relybricks_org_id()
        and 'org_admin' = any (p_roles)
      )
    );
$$;

create or replace function public.is_org_staff(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select public.has_org_role(
    p_org_id,
    array['org_admin'::text, 'ops_manager'::text, 'field_pm'::text]
  );
$$;

create or replace function public.is_org_ops(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select public.has_org_role(
    p_org_id,
    array['org_admin'::text, 'ops_manager'::text]
  );
$$;

create or replace function public.owner_property_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public, auth
as $$
  select cp.id
  from public.customer_properties cp
  join public.customers c on c.id = cp.customer_id
  where c.auth_user_id = (select auth.uid());
$$;

revoke all on function public.set_updated_at() from public;
revoke all on function public.relybricks_org_id() from public;
revoke all on function public.is_legacy_admin_without_org_membership() from public;
revoke all on function public.current_org_ids() from public;
revoke all on function public.has_org_role(uuid, text[]) from public;
revoke all on function public.is_org_staff(uuid) from public;
revoke all on function public.is_org_ops(uuid) from public;
revoke all on function public.owner_property_ids() from public;

grant execute on function public.current_org_ids() to authenticated;
grant execute on function public.has_org_role(uuid, text[]) to authenticated;
grant execute on function public.is_org_staff(uuid) to authenticated;
grant execute on function public.is_org_ops(uuid) to authenticated;
grant execute on function public.owner_property_ids() to authenticated;
grant execute on function public.relybricks_org_id() to authenticated;

comment on function public.current_org_ids() is
  'Org ids for the signed-in staff user. Legacy admin fallback applies only while that admin has no org_members row at all.';
comment on function public.has_org_role(uuid, text[]) is
  'True when the signed-in user has one of p_roles in the org. Legacy admins with no org_members row are treated as org_admin of Relybricks.';
comment on function public.owner_property_ids() is
  'customer_properties.id values owned by the signed-in owner (customers.auth_user_id).';
