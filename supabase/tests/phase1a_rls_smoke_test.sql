-- Phase 1a RLS / schema smoke test.
-- Safe to run on a local stub or disposable staging/branch DB.
-- Do NOT run against production.
-- The script wraps fixtures in a transaction and ROLLBACKs at the end.

begin;

do $$
declare
  missing text;
begin
  -- Schema objects
  if to_regclass('public.organizations') is null then
    raise exception 'missing table organizations';
  end if;

  select string_agg(t, ', ')
    into missing
  from unnest(array[
    'organizations', 'org_members', 'zones', 'property_assignments',
    'workflow_templates', 'workflow_template_items', 'property_stages',
    'tasks', 'task_checklist_items', 'task_attachments', 'visits', 'visit_schedules',
    'listings', 'prospects', 'prospect_interests', 'viewings', 'negotiations',
    'approvals', 'approval_settings', 'agreements', 'agreement_versions',
    'key_custody', 'key_custody_events', 'tenants', 'tenancies',
    'rent_confirmations', 'rent_reminders_log', 'maintenance_requests',
    'tickets', 'ticket_messages', 'tenancy_requests', 'notifications', 'staff_messages'
  ]) as t
  where to_regclass('public.' || t) is null;

  if missing is not null then
    raise exception 'missing tables: %', missing;
  end if;

  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'current_org_ids'
  ) then
    raise exception 'missing function current_org_ids';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_role_check'
      and pg_get_constraintdef(oid) like '%tenant%'
  ) then
    raise exception 'profiles_role_check does not allow tenant';
  end if;

  if not exists (select 1 from public.organizations where slug = 'relybricks') then
    raise exception 'Relybricks org seed missing';
  end if;

  if (select count(*) from public.approval_settings s
      join public.organizations o on o.id = s.organization_id
      where o.slug = 'relybricks') < 6 then
    raise exception 'approval_settings seed incomplete';
  end if;

  if (select count(*) from public.workflow_templates wt
      join public.organizations o on o.id = wt.organization_id
      where o.slug = 'relybricks' and wt.version = 1) < 9 then
    raise exception 'workflow_templates seed incomplete';
  end if;

  if not exists (
    select 1 from public.workflow_template_items
    where reuse_source = 'property.amenities'
  ) then
    raise exception 'workflow reuse_source property.amenities missing';
  end if;

  -- D4 columns
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'property_documents'
      and column_name = 'visible_to_owner'
  ) then
    raise exception 'property_documents.visible_to_owner missing';
  end if;

  -- Unique reminder guard
  if not exists (
    select 1 from pg_constraint
    where conname = 'rent_reminders_log_unique_send'
  ) then
    raise exception 'rent_reminders_log unique guard missing';
  end if;

  -- Buckets
  if (select count(*) from storage.buckets where id in ('ops-internal', 'task-media', 'rent-proofs')) <> 3 then
    raise exception 'private buckets missing';
  end if;
end $$;

-- Fixture identities
insert into auth.users (id, email) values
  ('10000000-0000-0000-0000-000000000001', 'org-admin@example.test'),
  ('10000000-0000-0000-0000-000000000002', 'ops-manager@example.test'),
  ('10000000-0000-0000-0000-000000000003', 'field-pm@example.test'),
  ('10000000-0000-0000-0000-000000000004', 'owner-a@example.test'),
  ('10000000-0000-0000-0000-000000000005', 'owner-b@example.test'),
  ('10000000-0000-0000-0000-000000000006', 'tenant-a@example.test'),
  ('10000000-0000-0000-0000-000000000007', 'tenant-b@example.test'),
  ('10000000-0000-0000-0000-000000000008', 'legacy-admin-fallback@example.test'),
  ('10000000-0000-0000-0000-000000000009', 'deactivated-admin@example.test')
on conflict (id) do nothing;

insert into public.customers (id, auth_user_id, name, email) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000004', 'Owner A', 'owner-a@example.test'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000005', 'Owner B', 'owner-b@example.test')
on conflict (id) do nothing;

insert into public.profiles (id, user_id, role, customer_id) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'admin', null),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'admin', null),
  ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', 'admin', null),
  ('30000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000004', 'customer', '20000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000005', 'customer', '20000000-0000-0000-0000-000000000002'),
  ('30000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006', 'tenant', null),
  ('30000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000007', 'tenant', null),
  ('30000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000008', 'admin', null),
  ('30000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000009', 'admin', null)
on conflict (id) do nothing;

insert into public.customer_properties (id, customer_id, full_address, property_status) values
  ('40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'Owner A Property', 'Occupied'),
  ('40000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'Owner B Property', 'Vacant')
on conflict (id) do nothing;

-- D4: existing-style row backfill check uses a freshly inserted pre-flag row only
-- when the column default is false. Insert one owner-visible and one staff-only doc.
insert into public.property_documents (
  id, customer_property_id, file_name, storage_path, visible_to_owner, visible_to_tenant, category
) values
  (
    '50000000-0000-0000-0000-000000000001',
    '40000000-0000-0000-0000-000000000001',
    'owner-shared.pdf',
    '40000000-0000-0000-0000-000000000001/owner-shared.pdf',
    true, false, 'other'
  ),
  (
    '50000000-0000-0000-0000-000000000002',
    '40000000-0000-0000-0000-000000000001',
    'staff-only.pdf',
    '40000000-0000-0000-0000-000000000001/staff-only.pdf',
    false, false, 'other'
  ),
  (
    '50000000-0000-0000-0000-000000000003',
    '40000000-0000-0000-0000-000000000001',
    'tenant-shared.pdf',
    '40000000-0000-0000-0000-000000000001/tenant-shared.pdf',
    false, true, 'handover'
  ),
  (
    '50000000-0000-0000-0000-000000000004',
    '40000000-0000-0000-0000-000000000001',
    'bgv.pdf',
    '40000000-0000-0000-0000-000000000001/bgv.pdf',
    true, true, 'bgv'
  );

insert into storage.objects (bucket_id, name) values
  ('property-documents', '40000000-0000-0000-0000-000000000001/owner-shared.pdf'),
  ('property-documents', '40000000-0000-0000-0000-000000000001/staff-only.pdf'),
  ('property-documents', '40000000-0000-0000-0000-000000000001/tenant-shared.pdf');

-- Staff memberships. Leave fallback admin without a membership row.
insert into public.org_members (organization_id, user_id, role, display_name, is_active)
select o.id, v.user_id, v.role, v.display_name, true
from public.organizations o
cross join (
  values
    ('10000000-0000-0000-0000-000000000001'::uuid, 'org_admin', 'Org Admin'),
    ('10000000-0000-0000-0000-000000000002'::uuid, 'ops_manager', 'Ops Manager'),
    ('10000000-0000-0000-0000-000000000003'::uuid, 'field_pm', 'Field PM')
) as v(user_id, role, display_name)
where o.slug = 'relybricks'
on conflict (organization_id, user_id) do nothing;

-- Deactivated admin membership must not restore the legacy fallback.
insert into public.org_members (organization_id, user_id, role, display_name, is_active)
select o.id, '10000000-0000-0000-0000-000000000009', 'org_admin', 'Deactivated Admin', false
from public.organizations o
where o.slug = 'relybricks'
on conflict (organization_id, user_id) do update
  set is_active = false, role = excluded.role;

insert into public.property_assignments (organization_id, customer_property_id, pm_user_id, is_primary)
select o.id, '40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', true
from public.organizations o
where o.slug = 'relybricks';

insert into public.tenants (id, organization_id, auth_user_id, full_name, email)
select v.id, o.id, v.auth_user_id, v.full_name, v.email
from public.organizations o
cross join (
  values
    ('60000000-0000-0000-0000-000000000001'::uuid, '10000000-0000-0000-0000-000000000006'::uuid, 'Tenant A', 'tenant-a@example.test'),
    ('60000000-0000-0000-0000-000000000002'::uuid, '10000000-0000-0000-0000-000000000007'::uuid, 'Tenant B', 'tenant-b@example.test')
) as v(id, auth_user_id, full_name, email)
where o.slug = 'relybricks';

insert into public.tenancies (
  id, organization_id, customer_property_id, tenant_id, status, rent_amount, rent_due_day
)
select v.id, o.id, v.property_id, v.tenant_id, 'active', 28000, 5
from public.organizations o
cross join (
  values
    ('70000000-0000-0000-0000-000000000001'::uuid, '40000000-0000-0000-0000-000000000001'::uuid, '60000000-0000-0000-0000-000000000001'::uuid),
    ('70000000-0000-0000-0000-000000000002'::uuid, '40000000-0000-0000-0000-000000000002'::uuid, '60000000-0000-0000-0000-000000000002'::uuid)
) as v(id, property_id, tenant_id)
where o.slug = 'relybricks';

update public.property_documents
  set tenancy_id = '70000000-0000-0000-0000-000000000001'
  where id = '50000000-0000-0000-0000-000000000003';

insert into public.tasks (id, organization_id, customer_property_id, task_type, title, assignee_id, status)
select '80000000-0000-0000-0000-000000000001', o.id, '40000000-0000-0000-0000-000000000001',
       'inspection_quarterly', 'Assigned visit', '10000000-0000-0000-0000-000000000003', 'open'
from public.organizations o where o.slug = 'relybricks';

insert into public.tasks (id, organization_id, customer_property_id, task_type, title, assignee_id, status)
select '80000000-0000-0000-0000-000000000002', o.id, '40000000-0000-0000-0000-000000000002',
       'follow_up', 'Unassigned other property', null, 'open'
from public.organizations o where o.slug = 'relybricks';

insert into public.listings (organization_id, customer_property_id, portal_name, url, status, visible_to_owner)
select o.id, '40000000-0000-0000-0000-000000000001', '99acres', 'https://example.test/listing', 'live', true
from public.organizations o where o.slug = 'relybricks';

insert into public.prospects (id, organization_id, full_name, phone, status)
select '90000000-0000-0000-0000-000000000001', o.id, 'Prospect One', '9999999999', 'active'
from public.organizations o where o.slug = 'relybricks';

insert into public.prospect_interests (organization_id, prospect_id, customer_property_id, pipeline_status)
select o.id, '90000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'shortlisted'
from public.organizations o where o.slug = 'relybricks';

insert into public.tickets (id, organization_id, tenancy_id, subject, status, opened_by)
select 'a0000000-0000-0000-0000-000000000001', o.id, '70000000-0000-0000-0000-000000000001',
       'Parking sticker', 'open', '10000000-0000-0000-0000-000000000006'
from public.organizations o where o.slug = 'relybricks';

insert into public.ticket_messages (organization_id, ticket_id, sender_type, sender_id, body)
select o.id, 'a0000000-0000-0000-0000-000000000001', 'tenant',
       '10000000-0000-0000-0000-000000000006', 'Need a parking sticker'
from public.organizations o where o.slug = 'relybricks';

insert into public.rent_confirmations (
  organization_id, tenancy_id, period_month, amount, status, owner_visible
)
select o.id, '70000000-0000-0000-0000-000000000001', date '2026-12-01', 28000, 'verified', true
from public.organizations o where o.slug = 'relybricks';

insert into public.rent_reminders_log (organization_id, tenancy_id, period_month, kind)
select o.id, '70000000-0000-0000-0000-000000000001', date '2026-12-01', 'due'
from public.organizations o where o.slug = 'relybricks';

-- Unique guard: second insert of the same reminder must fail.
do $$
begin
  begin
    insert into public.rent_reminders_log (organization_id, tenancy_id, period_month, kind)
    select o.id, '70000000-0000-0000-0000-000000000001', date '2026-12-01', 'due'
    from public.organizations o where o.slug = 'relybricks';
    raise exception 'rent_reminders_log unique guard did not fire';
  exception
    when unique_violation then
      null;
  end;
end $$;

-- New property_documents default to staff-only.
insert into public.property_documents (customer_property_id, file_name, storage_path)
values (
  '40000000-0000-0000-0000-000000000001',
  'new-default.pdf',
  '40000000-0000-0000-0000-000000000001/new-default.pdf'
);

do $$
begin
  if exists (
    select 1 from public.property_documents
    where file_name = 'new-default.pdf' and visible_to_owner = true
  ) then
    raise exception 'new property_documents default visible_to_owner is not false';
  end if;
end $$;

-- Helper: assume a JWT subject and authenticated role.
create or replace function pg_temp.as_user(p_uid uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', p_uid::text, 'role', 'authenticated')::text,
    true
  );
  execute 'set local role authenticated';
end;
$$;

create or replace function pg_temp.as_superuser()
returns void
language plpgsql
as $$
begin
  execute 'reset role';
end;
$$;

-- ========== org_admin ==========
select pg_temp.as_user('10000000-0000-0000-0000-000000000001');

do $$
begin
  if (select count(*) from public.tasks) < 2 then
    raise exception 'org_admin should see org tasks';
  end if;
  if (select count(*) from public.prospects) < 1 then
    raise exception 'org_admin should see prospects';
  end if;
  if (select count(*) from public.approval_settings) < 6 then
    raise exception 'org_admin should read approval_settings';
  end if;
end $$;

select pg_temp.as_superuser();

-- ========== ops_manager ==========
select pg_temp.as_user('10000000-0000-0000-0000-000000000002');

do $$
begin
  if (select count(*) from public.tickets) < 1 then
    raise exception 'ops_manager should see tickets';
  end if;
  if (select count(*) from public.negotiations) <> 0 then
    -- none seeded; just ensure select is allowed
    null;
  end if;
  begin
    insert into public.zones (organization_id, name)
    select id, 'OMR' from public.organizations where slug = 'relybricks';
  exception when others then
    raise exception 'ops_manager should manage zones: %', sqlerrm;
  end;
end $$;

select pg_temp.as_superuser();

-- ========== field_pm ==========
select pg_temp.as_user('10000000-0000-0000-0000-000000000003');

do $$
begin
  if (select count(*) from public.tasks where id = '80000000-0000-0000-0000-000000000001') <> 1 then
    raise exception 'field_pm should see assigned task';
  end if;
  if (select count(*) from public.tasks where id = '80000000-0000-0000-0000-000000000002') <> 0 then
    raise exception 'field_pm should not see unassigned task on another property';
  end if;
  if (select count(*) from public.approval_settings) <> 0 then
    raise exception 'field_pm must not read approval_settings';
  end if;
  begin
    insert into public.zones (organization_id, name)
    select id, 'Field Zone' from public.organizations where slug = 'relybricks';
    raise exception 'field_pm must not insert zones';
  exception
    when insufficient_privilege then null;
    when others then
      if sqlerrm like 'field_pm must not insert zones' then
        raise;
      end if;
  end;
end $$;

select pg_temp.as_superuser();

-- ========== owner A ==========
select pg_temp.as_user('10000000-0000-0000-0000-000000000004');

do $$
begin
  if (select count(*) from public.property_documents where file_name = 'owner-shared.pdf') <> 1 then
    raise exception 'owner should read visible_to_owner document';
  end if;
  if (select count(*) from public.property_documents where file_name = 'staff-only.pdf') <> 0 then
    raise exception 'owner must not read staff-only document';
  end if;
  if (select count(*) from public.property_documents where file_name = 'bgv.pdf') <> 0 then
    raise exception 'owner must not read BGV document';
  end if;
  if (select count(*) from public.listings) <> 1 then
    raise exception 'owner should read visible listing';
  end if;
  if (select count(*) from public.rent_confirmations) <> 1 then
    raise exception 'owner should read verified rent confirmation';
  end if;
  if (select count(*) from public.tickets) <> 0 then
    raise exception 'owner must never read tickets';
  end if;
  if (select count(*) from public.ticket_messages) <> 0 then
    raise exception 'owner must never read ticket_messages';
  end if;
  if (select count(*) from public.prospects) <> 0 then
    raise exception 'owner must never read prospects';
  end if;
  if (select count(*) from public.prospect_interests) <> 0 then
    raise exception 'owner must never read prospect_interests';
  end if;
  if (select count(*) from public.viewings) <> 0 then
    raise exception 'owner must never read viewings';
  end if;
  if (select count(*) from public.negotiations) <> 0 then
    raise exception 'owner must never read negotiations';
  end if;
  if (select count(*) from storage.objects where name like '%owner-shared.pdf') <> 1 then
    raise exception 'owner should read visible storage object';
  end if;
  if (select count(*) from storage.objects where name like '%staff-only.pdf') <> 0 then
    raise exception 'owner must not read staff-only storage object';
  end if;
end $$;

select pg_temp.as_superuser();

-- ========== owner B isolation ==========
select pg_temp.as_user('10000000-0000-0000-0000-000000000005');

do $$
begin
  if (select count(*) from public.property_documents where customer_property_id = '40000000-0000-0000-0000-000000000001') <> 0 then
    raise exception 'owner B must not read owner A documents';
  end if;
  if (select count(*) from public.listings) <> 0 then
    raise exception 'owner B must not read owner A listings';
  end if;
end $$;

select pg_temp.as_superuser();

-- ========== tenant A ==========
select pg_temp.as_user('10000000-0000-0000-0000-000000000006');

do $$
begin
  if (select count(*) from public.tenants) <> 1 then
    raise exception 'tenant should read only own tenant row';
  end if;
  if (select count(*) from public.tenancies) <> 1 then
    raise exception 'tenant should read only own tenancy';
  end if;
  if (select count(*) from public.tickets) <> 1 then
    raise exception 'tenant should read own ticket';
  end if;
  if (select count(*) from public.property_documents where file_name = 'tenant-shared.pdf') <> 1 then
    raise exception 'tenant should read visible_to_tenant document';
  end if;
  if (select count(*) from public.property_documents where file_name = 'staff-only.pdf') <> 0 then
    raise exception 'tenant must not read staff-only document';
  end if;
  if (select count(*) from public.property_documents where file_name = 'bgv.pdf') <> 0 then
    raise exception 'tenant must not read BGV document';
  end if;
  if (select count(*) from public.prospects) <> 0 then
    raise exception 'tenant must never read prospects';
  end if;
end $$;

select pg_temp.as_superuser();

-- ========== tenant B isolation ==========
select pg_temp.as_user('10000000-0000-0000-0000-000000000007');

do $$
begin
  if (select count(*) from public.tickets) <> 0 then
    raise exception 'tenant B must not read tenant A tickets';
  end if;
  if (select count(*) from public.tenancies where id = '70000000-0000-0000-0000-000000000001') <> 0 then
    raise exception 'tenant B must not read tenant A tenancy';
  end if;
end $$;

select pg_temp.as_superuser();

-- ========== legacy admin fallback ==========
select pg_temp.as_user('10000000-0000-0000-0000-000000000008');

do $$
begin
  if (select count(*) from public.current_org_ids()) <> 1 then
    raise exception 'legacy admin fallback should resolve Relybricks org';
  end if;
  if not public.has_org_role(public.relybricks_org_id(), array['org_admin']::text[]) then
    raise exception 'legacy admin fallback should act as org_admin';
  end if;
end $$;

select pg_temp.as_superuser();

-- ========== deactivated admin must not regain fallback ==========
select pg_temp.as_user('10000000-0000-0000-0000-000000000009');

do $$
begin
  if (select count(*) from public.current_org_ids()) <> 0 then
    raise exception 'deactivated admin must get zero org ids via fallback';
  end if;
  if public.has_org_role(public.relybricks_org_id(), array['org_admin']::text[]) then
    raise exception 'deactivated admin must not be treated as org_admin';
  end if;
  if (select count(*) from public.tasks) <> 0 then
    raise exception 'deactivated admin must get zero task access via fallback';
  end if;
  if (select count(*) from public.organizations) <> 0 then
    raise exception 'deactivated admin must get zero organization access via fallback';
  end if;
end $$;

select pg_temp.as_superuser();

-- D10 helper: ended tenancy with unsettled deposit remains visible.
update public.tenancies
  set status = 'ended', ended_at = now() - interval '10 days', deposit_settled_at = null
  where id = '70000000-0000-0000-0000-000000000001';

select pg_temp.as_user('10000000-0000-0000-0000-000000000006');
do $$
begin
  if (select count(*) from public.tenancies where id = '70000000-0000-0000-0000-000000000001') <> 1 then
    raise exception 'D10: ended tenancy with unsettled deposit should remain readable';
  end if;
end $$;
select pg_temp.as_superuser();

-- After settlement more than 90 days after move-out, window can close.
update public.tenancies
  set ended_at = now() - interval '120 days',
      deposit_settled_at = now() - interval '100 days'
  where id = '70000000-0000-0000-0000-000000000001';

select pg_temp.as_user('10000000-0000-0000-0000-000000000006');
do $$
begin
  if (select count(*) from public.tenancies where id = '70000000-0000-0000-0000-000000000001') <> 0 then
    raise exception 'D10: expired read-only window should hide ended tenancy';
  end if;
end $$;
select pg_temp.as_superuser();

rollback;
