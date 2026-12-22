-- Local-only stub of the live Relybricks schema facts needed to apply Phase 1a.
-- Do NOT run this against production or the live Supabase project.

create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end $$;

grant usage on schema public to anon, authenticated, service_role;

create schema if not exists auth;
create schema if not exists storage;

create table if not exists auth.users (
  id uuid primary key,
  email text
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid;
$$;

grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant select on auth.users to authenticated, service_role;

create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint null,
  allowed_mime_types text[] null
);

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text not null,
  owner uuid null
);

alter table storage.objects enable row level security;
grant usage on schema storage to authenticated, service_role;
grant select, insert, update, delete on storage.objects to authenticated, service_role;
grant select on storage.buckets to authenticated, service_role;

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid references auth.users (id),
  name text,
  email text,
  phone text,
  whatsapp text,
  preferred_contact text,
  manager_name text,
  manager_email text,
  manager_phone text,
  notes text,
  archived_at timestamptz
);

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id),
  role text,
  customer_id uuid references public.customers (id),
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  constraint profiles_role_check check (role = any (array['customer'::text, 'admin'::text]))
);

create table if not exists public.customer_properties (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  full_address text,
  city text,
  area text,
  property_type text,
  property_status text,
  property_sqft integer,
  property_bhk text,
  property_furnishing text,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  subscription_tier_id uuid,
  plan_type text,
  subscription_date date,
  next_renewal_date date,
  package_revenue numeric,
  rental_value numeric
);

create table if not exists public.admin_activity_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor_user_id uuid not null,
  actor_email text,
  action text not null,
  resource_type text,
  resource_id text,
  summary text not null
);

create table if not exists public.property_documents (
  id uuid primary key default gen_random_uuid(),
  customer_property_id uuid not null references public.customer_properties (id) on delete cascade,
  file_name text not null,
  storage_path text not null,
  file_size bigint,
  content_type text,
  created_at timestamptz default now()
);

alter table public.customers enable row level security;
alter table public.profiles enable row level security;
alter table public.customer_properties enable row level security;
alter table public.property_documents enable row level security;

grant select, insert, update, delete on public.customers to authenticated, service_role;
grant select, insert, update, delete on public.profiles to authenticated, service_role;
grant select, insert, update, delete on public.customer_properties to authenticated, service_role;
grant select, insert, update, delete on public.property_documents to authenticated, service_role;

drop policy if exists "Customers read own profile" on public.profiles;
create policy "Customers read own profile"
  on public.profiles for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Customers read own customer row" on public.customers;
create policy "Customers read own customer row"
  on public.customers for select to authenticated
  using (auth_user_id = auth.uid());

drop policy if exists "Customers read own properties" on public.customer_properties;
create policy "Customers read own properties"
  on public.customer_properties for select to authenticated
  using (
    customer_id in (select c.id from public.customers c where c.auth_user_id = auth.uid())
  );

drop policy if exists "Customers read own property documents" on public.property_documents;
create policy "Customers read own property documents"
  on public.property_documents for select to authenticated
  using (
    customer_property_id in (
      select cp.id
      from public.customer_properties cp
      join public.customers c on c.id = cp.customer_id
      where c.auth_user_id = auth.uid()
    )
  );

drop policy if exists "Admins manage property documents" on public.property_documents;
create policy "Admins manage property documents"
  on public.property_documents for all to authenticated
  using (
    exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'admin')
  )
  with check (
    exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'admin')
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'property-documents',
  'property-documents',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "Customers read own property document files" on storage.objects;
create policy "Customers read own property document files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'property-documents'
    and split_part(name, '/', 1) in (
      select cp.id::text
      from public.customer_properties cp
      join public.customers c on c.id = cp.customer_id
      where c.auth_user_id = auth.uid()
    )
  );

-- Seed one pre-existing owner-visible document so D4 backfill can be asserted.
insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-000000000001', 'legacy-admin@example.test'),
  ('00000000-0000-0000-0000-000000000002', 'legacy-owner@example.test')
on conflict (id) do nothing;

insert into public.customers (id, auth_user_id, name, email)
values (
  '00000000-0000-0000-0000-000000000010',
  '00000000-0000-0000-0000-000000000002',
  'Legacy Owner',
  'legacy-owner@example.test'
)
on conflict (id) do nothing;

insert into public.profiles (id, user_id, role, customer_id)
values
  ('00000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-000000000001', 'admin', null),
  ('00000000-0000-0000-0000-000000000022', '00000000-0000-0000-0000-000000000002', 'customer', '00000000-0000-0000-0000-000000000010')
on conflict (id) do nothing;

insert into public.customer_properties (id, customer_id, full_address, property_status)
values (
  '00000000-0000-0000-0000-000000000030',
  '00000000-0000-0000-0000-000000000010',
  'Legacy Property',
  'Occupied'
)
on conflict (id) do nothing;

insert into public.property_documents (id, customer_property_id, file_name, storage_path)
values (
  '00000000-0000-0000-0000-000000000040',
  '00000000-0000-0000-0000-000000000030',
  'legacy-owner-file.pdf',
  '00000000-0000-0000-0000-000000000030/legacy-owner-file.pdf'
)
on conflict (id) do nothing;
