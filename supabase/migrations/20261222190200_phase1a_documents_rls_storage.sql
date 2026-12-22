-- Phase 1a: D4 property_documents visibility, helper grants already applied,
-- RLS on every new table, private buckets, storage policies.
-- Existing customers / customer_properties / transactions / invoices policies are not rewritten.

-- ---------------------------------------------------------------------------
-- D4: visibility flags + backfill existing owner files
-- ---------------------------------------------------------------------------
do $$
declare
  added_visible_to_owner boolean := false;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'property_documents'
      and column_name = 'visible_to_owner'
  ) then
    alter table public.property_documents
      add column visible_to_owner boolean not null default false;
    added_visible_to_owner := true;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'property_documents'
      and column_name = 'visible_to_tenant'
  ) then
    alter table public.property_documents
      add column visible_to_tenant boolean not null default false;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'property_documents'
      and column_name = 'category'
  ) then
    alter table public.property_documents
      add column category text null;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'property_documents'
      and column_name = 'tenancy_id'
  ) then
    alter table public.property_documents
      add column tenancy_id uuid null;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'property_documents'
      and column_name = 'prospect_id'
  ) then
    alter table public.property_documents
      add column prospect_id uuid null;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'property_documents'
      and column_name = 'retention_until'
  ) then
    alter table public.property_documents
      add column retention_until date null;
  end if;

  -- Backfill only on first add so a re-run cannot flip later staff-only uploads.
  if added_visible_to_owner then
    update public.property_documents
      set visible_to_owner = true
      where visible_to_owner = false;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'property_documents_tenancy_id_fkey'
      and conrelid = 'public.property_documents'::regclass
  ) then
    alter table public.property_documents
      add constraint property_documents_tenancy_id_fkey
      foreign key (tenancy_id) references public.tenancies (id) on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'property_documents_prospect_id_fkey'
      and conrelid = 'public.property_documents'::regclass
  ) then
    alter table public.property_documents
      add constraint property_documents_prospect_id_fkey
      foreign key (prospect_id) references public.prospects (id) on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'property_documents_category_check'
      and conrelid = 'public.property_documents'::regclass
  ) then
    alter table public.property_documents
      add constraint property_documents_category_check
      check (
        category is null
        or category = any (array[
          'owner_kyc'::text, 'tenant_kyc'::text, 'bgv'::text, 'agreement'::text,
          'handover'::text, 'receipt'::text, 'other'::text
        ])
      );
  end if;
end $$;

create index if not exists idx_property_documents_tenancy_id
  on public.property_documents using btree (tenancy_id);
create index if not exists idx_property_documents_prospect_id
  on public.property_documents using btree (prospect_id);
create index if not exists idx_property_documents_visible_to_owner
  on public.property_documents using btree (customer_property_id)
  where visible_to_owner = true;
create index if not exists idx_property_documents_visible_to_tenant
  on public.property_documents using btree (customer_property_id)
  where visible_to_tenant = true;
create index if not exists idx_property_documents_storage_path
  on public.property_documents using btree (storage_path);

comment on column public.property_documents.visible_to_owner is
  'D4: default false for new uploads (staff-only). Pre-existing rows were backfilled to true.';
comment on column public.property_documents.visible_to_tenant is
  'D4: default false. Tenant SELECT requires this flag plus an in-window tenancy.';

-- Storage helpers: SECURITY DEFINER so storage.objects policies do not recurse
-- through property_documents RLS.
create or replace function public.owner_can_read_property_document_file(p_storage_path text)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.property_documents pd
    where pd.storage_path = p_storage_path
      and pd.visible_to_owner = true
      and pd.customer_property_id in (select public.owner_property_ids())
  );
$$;

create or replace function public.tenant_can_read_property_document_file(p_storage_path text)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.property_documents pd
    where pd.storage_path = p_storage_path
      and pd.visible_to_tenant = true
      and (
        pd.tenancy_id in (select public.tenant_tenancy_ids())
        or (
          pd.tenancy_id is null
          and pd.customer_property_id in (select public.tenant_property_ids())
        )
      )
      and coalesce(pd.category, 'other') <> 'bgv'
  );
$$;

create or replace function public.try_uuid(p_value text)
returns uuid
language plpgsql
immutable
as $$
begin
  if p_value is null or p_value = '' then
    return null;
  end if;
  return p_value::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;

revoke all on function public.owner_can_read_property_document_file(text) from public;
revoke all on function public.tenant_can_read_property_document_file(text) from public;
revoke all on function public.try_uuid(text) from public;
grant execute on function public.owner_can_read_property_document_file(text) to authenticated;
grant execute on function public.tenant_can_read_property_document_file(text) to authenticated;
grant execute on function public.try_uuid(text) to authenticated;

-- Drop overly-broad early-repo policies if they still exist; they would defeat D4.
drop policy if exists "Authenticated users can manage property_documents" on public.property_documents;
drop policy if exists "Customers read own property documents" on public.property_documents;
drop policy if exists "Tenants read shared property documents" on public.property_documents;
drop policy if exists "Admins manage property documents" on public.property_documents;
drop policy if exists "Staff manage property documents" on public.property_documents;

-- Keep existing admin portal working: profiles.role = admin (D3).
create policy "Admins manage property documents"
  on public.property_documents
  for all
  to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.user_id = (select auth.uid())
        and p.role = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.user_id = (select auth.uid())
        and p.role = 'admin'
    )
  );

create policy "Staff manage property documents"
  on public.property_documents
  for all
  to authenticated
  using (
    public.is_org_ops(public.relybricks_org_id())
    or public.is_assigned_pm(customer_property_id)
  )
  with check (
    public.is_org_ops(public.relybricks_org_id())
    or public.is_assigned_pm(customer_property_id)
  );

create policy "Customers read own property documents"
  on public.property_documents
  for select
  to authenticated
  using (
    visible_to_owner = true
    and customer_property_id in (select public.owner_property_ids())
    and coalesce(category, 'other') <> 'bgv'
  );

create policy "Tenants read shared property documents"
  on public.property_documents
  for select
  to authenticated
  using (
    visible_to_tenant = true
    and coalesce(category, 'other') <> 'bgv'
    and (
      tenancy_id in (select public.tenant_tenancy_ids())
      or (
        tenancy_id is null
        and customer_property_id in (select public.tenant_property_ids())
      )
    )
  );

-- Storage: existing path convention is {customer_property_id}/{uuid}-{filename}
drop policy if exists "Authenticated users can read property documents" on storage.objects;
drop policy if exists "Customers read own property document files" on storage.objects;
drop policy if exists "Tenants read shared property document files" on storage.objects;
drop policy if exists "Admins manage property document files" on storage.objects;
drop policy if exists "Authenticated users can upload property documents" on storage.objects;
drop policy if exists "Authenticated users can delete property documents" on storage.objects;
drop policy if exists "Authenticated users can update property documents" on storage.objects;
drop policy if exists "Admins upload property document files" on storage.objects;
drop policy if exists "Admins update property document files" on storage.objects;
drop policy if exists "Admins delete property document files" on storage.objects;

create policy "Admins manage property document files"
  on storage.objects
  for all
  to authenticated
  using (
    bucket_id = 'property-documents'
    and exists (
      select 1 from public.profiles p
      where p.user_id = (select auth.uid())
        and p.role = 'admin'
    )
  )
  with check (
    bucket_id = 'property-documents'
    and exists (
      select 1 from public.profiles p
      where p.user_id = (select auth.uid())
        and p.role = 'admin'
    )
  );

create policy "Customers read own property document files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'property-documents'
    and public.owner_can_read_property_document_file(name)
  );

create policy "Tenants read shared property document files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'property-documents'
    and public.tenant_can_read_property_document_file(name)
  );

-- ---------------------------------------------------------------------------
-- Private buckets (spec §3.3). Path: {organization_id}/{customer_property_id}/{category}/{uuid}-{filename}
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'ops-internal',
    'ops-internal',
    false,
    10485760,
    array[
      'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain', 'text/csv'
    ]
  ),
  (
    'task-media',
    'task-media',
    false,
    52428800,
    array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'application/pdf']
  ),
  (
    'rent-proofs',
    'rent-proofs',
    false,
    10485760,
    array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
  )
on conflict (id) do nothing;

drop policy if exists "Staff manage ops-internal files" on storage.objects;
drop policy if exists "Staff manage task-media files" on storage.objects;
drop policy if exists "Owners read shared task-media files" on storage.objects;
drop policy if exists "Tenants read shared task-media files" on storage.objects;
drop policy if exists "Staff manage rent-proofs files" on storage.objects;
drop policy if exists "Tenants manage own rent-proofs files" on storage.objects;
drop policy if exists "Owners read verified rent-proofs files" on storage.objects;

create policy "Staff manage ops-internal files"
  on storage.objects
  for all
  to authenticated
  using (
    bucket_id = 'ops-internal'
    and public.is_org_staff(public.try_uuid(split_part(name, '/', 1)))
    and (
      public.is_org_ops(public.try_uuid(split_part(name, '/', 1)))
      or public.is_assigned_pm(public.try_uuid(split_part(name, '/', 2)))
    )
  )
  with check (
    bucket_id = 'ops-internal'
    and public.is_org_staff(public.try_uuid(split_part(name, '/', 1)))
    and (
      public.is_org_ops(public.try_uuid(split_part(name, '/', 1)))
      or public.is_assigned_pm(public.try_uuid(split_part(name, '/', 2)))
    )
  );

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
    )
  )
  with check (
    bucket_id = 'task-media'
    and public.is_org_staff(public.try_uuid(split_part(name, '/', 1)))
    and (
      public.is_org_ops(public.try_uuid(split_part(name, '/', 1)))
      or public.is_assigned_pm(public.try_uuid(split_part(name, '/', 2)))
    )
  );

create policy "Owners read shared task-media files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'task-media'
    and exists (
      select 1
      from public.task_attachments ta
      join public.tasks t on t.id = ta.task_id
      where ta.storage_path = name
        and ta.share_with_owner = true
        and t.customer_property_id in (select public.owner_property_ids())
    )
  );

create policy "Tenants read shared task-media files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'task-media'
    and exists (
      select 1
      from public.task_attachments ta
      join public.tasks t on t.id = ta.task_id
      where ta.storage_path = name
        and ta.share_with_tenant = true
        and (
          t.tenancy_id in (select public.tenant_tenancy_ids())
          or t.customer_property_id in (select public.tenant_property_ids())
        )
    )
  );

create policy "Staff manage rent-proofs files"
  on storage.objects
  for all
  to authenticated
  using (
    bucket_id = 'rent-proofs'
    and public.is_org_staff(public.try_uuid(split_part(name, '/', 1)))
    and (
      public.is_org_ops(public.try_uuid(split_part(name, '/', 1)))
      or public.is_assigned_pm(public.try_uuid(split_part(name, '/', 2)))
    )
  )
  with check (
    bucket_id = 'rent-proofs'
    and public.is_org_staff(public.try_uuid(split_part(name, '/', 1)))
    and (
      public.is_org_ops(public.try_uuid(split_part(name, '/', 1)))
      or public.is_assigned_pm(public.try_uuid(split_part(name, '/', 2)))
    )
  );

create policy "Tenants manage own rent-proofs files"
  on storage.objects
  for all
  to authenticated
  using (
    bucket_id = 'rent-proofs'
    and public.try_uuid(split_part(name, '/', 2)) in (select public.tenant_property_ids())
  )
  with check (
    bucket_id = 'rent-proofs'
    and public.try_uuid(split_part(name, '/', 2)) in (select public.tenant_property_ids())
  );

create policy "Owners read verified rent-proofs files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'rent-proofs'
    and exists (
      select 1
      from public.rent_confirmations rc
      join public.tenancies ty on ty.id = rc.tenancy_id
      where rc.status = 'verified'
        and rc.owner_visible = true
        and ty.customer_property_id in (select public.owner_property_ids())
        and (rc.receipt_path = name or rc.screenshot_path = name)
    )
  );

-- ---------------------------------------------------------------------------
-- RLS enable + grants
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'organizations', 'org_members', 'zones', 'property_assignments',
    'workflow_templates', 'workflow_template_items', 'property_stages',
    'tasks', 'task_checklist_items', 'task_attachments', 'visits', 'visit_schedules',
    'listings', 'prospects', 'prospect_interests', 'viewings', 'negotiations',
    'approvals', 'approval_settings', 'agreements', 'agreement_versions',
    'key_custody', 'key_custody_events', 'tenants', 'tenancies',
    'rent_confirmations', 'rent_reminders_log', 'maintenance_requests',
    'tickets', 'ticket_messages', 'tenancy_requests', 'notifications', 'staff_messages'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to service_role', t);
    execute format('revoke all on table public.%I from anon', t);
  end loop;
end $$;

-- organizations
drop policy if exists "Members read own organizations" on public.organizations;
drop policy if exists "Org admins update organizations" on public.organizations;
create policy "Members read own organizations"
  on public.organizations for select to authenticated
  using (id in (select public.current_org_ids()));
create policy "Org admins update organizations"
  on public.organizations for update to authenticated
  using (public.has_org_role(id, array['org_admin'::text]))
  with check (public.has_org_role(id, array['org_admin'::text]));

-- org_members
drop policy if exists "Staff read org members" on public.org_members;
drop policy if exists "Ops manage org members" on public.org_members;
create policy "Staff read org members"
  on public.org_members for select to authenticated
  using (organization_id in (select public.current_org_ids()));
create policy "Ops manage org members"
  on public.org_members for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));

-- zones
drop policy if exists "Staff read zones" on public.zones;
drop policy if exists "Ops manage zones" on public.zones;
create policy "Staff read zones"
  on public.zones for select to authenticated
  using (organization_id in (select public.current_org_ids()));
create policy "Ops manage zones"
  on public.zones for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));

-- property_assignments
drop policy if exists "Staff read property assignments" on public.property_assignments;
drop policy if exists "Ops manage property assignments" on public.property_assignments;
create policy "Staff read property assignments"
  on public.property_assignments for select to authenticated
  using (
    organization_id in (select public.current_org_ids())
    and (
      public.is_org_ops(organization_id)
      or pm_user_id = (select auth.uid())
    )
  );
create policy "Ops manage property assignments"
  on public.property_assignments for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));

-- workflow templates: staff read, ops edit
drop policy if exists "Staff read workflow templates" on public.workflow_templates;
drop policy if exists "Ops manage workflow templates" on public.workflow_templates;
create policy "Staff read workflow templates"
  on public.workflow_templates for select to authenticated
  using (organization_id in (select public.current_org_ids()));
create policy "Ops manage workflow templates"
  on public.workflow_templates for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));

drop policy if exists "Staff read workflow template items" on public.workflow_template_items;
drop policy if exists "Ops manage workflow template items" on public.workflow_template_items;
create policy "Staff read workflow template items"
  on public.workflow_template_items for select to authenticated
  using (organization_id in (select public.current_org_ids()));
create policy "Ops manage workflow template items"
  on public.workflow_template_items for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));

-- property_stages
drop policy if exists "Staff read property stages" on public.property_stages;
drop policy if exists "Ops manage property stages" on public.property_stages;
drop policy if exists "Assigned PM update property stages" on public.property_stages;
create policy "Staff read property stages"
  on public.property_stages for select to authenticated
  using (
    organization_id in (select public.current_org_ids())
    and (public.is_org_ops(organization_id) or public.is_assigned_pm(customer_property_id))
  );
create policy "Ops manage property stages"
  on public.property_stages for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Assigned PM update property stages"
  on public.property_stages for update to authenticated
  using (public.is_assigned_pm(customer_property_id))
  with check (public.is_assigned_pm(customer_property_id));

-- tasks
drop policy if exists "Ops manage tasks" on public.tasks;
drop policy if exists "Field PM read assigned tasks" on public.tasks;
drop policy if exists "Field PM write assigned tasks" on public.tasks;
create policy "Ops manage tasks"
  on public.tasks for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM read assigned tasks"
  on public.tasks for select to authenticated
  using (
    public.has_org_role(organization_id, array['field_pm'::text])
    and (
      assignee_id = (select auth.uid())
      or public.is_assigned_pm(customer_property_id)
    )
  );
drop policy if exists "Field PM insert assigned tasks" on public.tasks;
create policy "Field PM write assigned tasks"
  on public.tasks for update to authenticated
  using (
    public.has_org_role(organization_id, array['field_pm'::text])
    and (
      assignee_id = (select auth.uid())
      or public.is_assigned_pm(customer_property_id)
    )
  )
  with check (
    public.has_org_role(organization_id, array['field_pm'::text])
    and (
      assignee_id = (select auth.uid())
      or public.is_assigned_pm(customer_property_id)
    )
  );
create policy "Field PM insert assigned tasks"
  on public.tasks for insert to authenticated
  with check (
    public.has_org_role(organization_id, array['field_pm'::text])
    and (
      assignee_id = (select auth.uid())
      or public.is_assigned_pm(customer_property_id)
    )
  );

-- task_checklist_items
drop policy if exists "Ops manage task checklist items" on public.task_checklist_items;
drop policy if exists "Field PM manage assigned checklist items" on public.task_checklist_items;
create policy "Ops manage task checklist items"
  on public.task_checklist_items for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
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

-- task_attachments
drop policy if exists "Ops manage task attachments" on public.task_attachments;
drop policy if exists "Field PM manage assigned task attachments" on public.task_attachments;
drop policy if exists "Owners read shared task attachments" on public.task_attachments;
drop policy if exists "Tenants read shared task attachments" on public.task_attachments;
create policy "Ops manage task attachments"
  on public.task_attachments for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM manage assigned task attachments"
  on public.task_attachments for all to authenticated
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
create policy "Owners read shared task attachments"
  on public.task_attachments for select to authenticated
  using (
    share_with_owner = true
    and exists (
      select 1 from public.tasks t
      where t.id = task_id
        and t.customer_property_id in (select public.owner_property_ids())
    )
  );
create policy "Tenants read shared task attachments"
  on public.task_attachments for select to authenticated
  using (
    share_with_tenant = true
    and exists (
      select 1 from public.tasks t
      where t.id = task_id
        and (
          t.tenancy_id in (select public.tenant_tenancy_ids())
          or t.customer_property_id in (select public.tenant_property_ids())
        )
    )
  );

-- visits
drop policy if exists "Ops manage visits" on public.visits;
drop policy if exists "Field PM manage assigned visits" on public.visits;
create policy "Ops manage visits"
  on public.visits for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM manage assigned visits"
  on public.visits for all to authenticated
  using (
    public.has_org_role(organization_id, array['field_pm'::text])
    and public.is_assigned_pm(customer_property_id)
  )
  with check (
    public.has_org_role(organization_id, array['field_pm'::text])
    and public.is_assigned_pm(customer_property_id)
  );

-- visit_schedules
drop policy if exists "Staff read visit schedules" on public.visit_schedules;
drop policy if exists "Ops manage visit schedules" on public.visit_schedules;
create policy "Staff read visit schedules"
  on public.visit_schedules for select to authenticated
  using (
    organization_id in (select public.current_org_ids())
    and (public.is_org_ops(organization_id) or public.is_assigned_pm(customer_property_id))
  );
create policy "Ops manage visit schedules"
  on public.visit_schedules for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));

-- listings
drop policy if exists "Staff manage listings" on public.listings;
drop policy if exists "Owners read visible listings" on public.listings;
create policy "Staff manage listings"
  on public.listings for all to authenticated
  using (
    public.is_org_ops(organization_id)
    or (
      public.has_org_role(organization_id, array['field_pm'::text])
      and public.is_assigned_pm(customer_property_id)
    )
  )
  with check (
    public.is_org_ops(organization_id)
    or (
      public.has_org_role(organization_id, array['field_pm'::text])
      and public.is_assigned_pm(customer_property_id)
    )
  );
create policy "Owners read visible listings"
  on public.listings for select to authenticated
  using (
    visible_to_owner = true
    and customer_property_id in (select public.owner_property_ids())
  );

-- prospects / interests / viewings / negotiations: staff only. NEVER owners or tenants.
drop policy if exists "Ops manage prospects" on public.prospects;
drop policy if exists "Field PM read prospects" on public.prospects;
drop policy if exists "Field PM write prospects" on public.prospects;
create policy "Ops manage prospects"
  on public.prospects for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM read prospects"
  on public.prospects for select to authenticated
  using (
    public.has_org_role(organization_id, array['field_pm'::text])
    and exists (
      select 1 from public.prospect_interests pi
      where pi.prospect_id = prospects.id
        and public.is_assigned_pm(pi.customer_property_id)
    )
  );
create policy "Field PM write prospects"
  on public.prospects for insert to authenticated
  with check (public.has_org_role(organization_id, array['field_pm'::text]));

drop policy if exists "Ops manage prospect interests" on public.prospect_interests;
drop policy if exists "Field PM manage assigned prospect interests" on public.prospect_interests;
create policy "Ops manage prospect interests"
  on public.prospect_interests for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM manage assigned prospect interests"
  on public.prospect_interests for all to authenticated
  using (
    public.has_org_role(organization_id, array['field_pm'::text])
    and public.is_assigned_pm(customer_property_id)
  )
  with check (
    public.has_org_role(organization_id, array['field_pm'::text])
    and public.is_assigned_pm(customer_property_id)
  );

drop policy if exists "Ops manage viewings" on public.viewings;
drop policy if exists "Field PM manage assigned viewings" on public.viewings;
create policy "Ops manage viewings"
  on public.viewings for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM manage assigned viewings"
  on public.viewings for all to authenticated
  using (
    public.has_org_role(organization_id, array['field_pm'::text])
    and (
      pm_user_id = (select auth.uid())
      or public.is_assigned_pm(customer_property_id)
    )
  )
  with check (
    public.has_org_role(organization_id, array['field_pm'::text])
    and (
      pm_user_id = (select auth.uid())
      or public.is_assigned_pm(customer_property_id)
    )
  );

drop policy if exists "Ops manage negotiations" on public.negotiations;
drop policy if exists "Field PM read assigned negotiations" on public.negotiations;
create policy "Ops manage negotiations"
  on public.negotiations for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM read assigned negotiations"
  on public.negotiations for select to authenticated
  using (
    public.has_org_role(organization_id, array['field_pm'::text])
    and public.is_assigned_pm(customer_property_id)
  );

-- approvals
drop policy if exists "Ops manage approvals" on public.approvals;
drop policy if exists "Field PM submit approvals" on public.approvals;
drop policy if exists "Owners read own approvals" on public.approvals;
create policy "Ops manage approvals"
  on public.approvals for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM submit approvals"
  on public.approvals for select to authenticated
  using (
    public.has_org_role(organization_id, array['field_pm'::text])
    and public.is_assigned_pm(customer_property_id)
  );
drop policy if exists "Field PM insert approvals" on public.approvals;
create policy "Field PM insert approvals"
  on public.approvals for insert to authenticated
  with check (
    public.has_org_role(organization_id, array['field_pm'::text])
    and public.is_assigned_pm(customer_property_id)
  );
create policy "Owners read own approvals"
  on public.approvals for select to authenticated
  using (customer_property_id in (select public.owner_property_ids()));

-- approval_settings: ops only
drop policy if exists "Ops manage approval settings" on public.approval_settings;
drop policy if exists "Staff read approval settings" on public.approval_settings;
create policy "Staff read approval settings"
  on public.approval_settings for select to authenticated
  using (organization_id in (select public.current_org_ids()) and public.is_org_ops(organization_id));
create policy "Ops manage approval settings"
  on public.approval_settings for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));

-- agreements
drop policy if exists "Ops manage agreements" on public.agreements;
drop policy if exists "Field PM read assigned agreements" on public.agreements;
drop policy if exists "Tenants read shared signed agreements" on public.agreements;
create policy "Ops manage agreements"
  on public.agreements for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM read assigned agreements"
  on public.agreements for select to authenticated
  using (
    public.has_org_role(organization_id, array['field_pm'::text])
    and public.is_assigned_pm(customer_property_id)
  );
create policy "Tenants read shared signed agreements"
  on public.agreements for select to authenticated
  using (
    tenancy_id in (select public.tenant_tenancy_ids())
    and status = any (array['approved'::text, 'signed'::text])
  );

drop policy if exists "Ops manage agreement versions" on public.agreement_versions;
drop policy if exists "Field PM read assigned agreement versions" on public.agreement_versions;
drop policy if exists "Owners read shared agreement versions" on public.agreement_versions;
drop policy if exists "Tenants read shared agreement versions" on public.agreement_versions;
create policy "Ops manage agreement versions"
  on public.agreement_versions for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM read assigned agreement versions"
  on public.agreement_versions for select to authenticated
  using (
    exists (
      select 1 from public.agreements a
      where a.id = agreement_id
        and public.has_org_role(a.organization_id, array['field_pm'::text])
        and public.is_assigned_pm(a.customer_property_id)
    )
  );
create policy "Owners read shared agreement versions"
  on public.agreement_versions for select to authenticated
  using (
    visible_to_owner = true
    and exists (
      select 1 from public.agreements a
      where a.id = agreement_id
        and a.customer_property_id in (select public.owner_property_ids())
    )
  );
create policy "Tenants read shared agreement versions"
  on public.agreement_versions for select to authenticated
  using (
    visible_to_tenant = true
    and exists (
      select 1 from public.agreements a
      where a.id = agreement_id
        and a.tenancy_id in (select public.tenant_tenancy_ids())
    )
  );

-- key custody: staff only
drop policy if exists "Ops manage key custody" on public.key_custody;
drop policy if exists "Field PM manage assigned key custody" on public.key_custody;
create policy "Ops manage key custody"
  on public.key_custody for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM manage assigned key custody"
  on public.key_custody for all to authenticated
  using (
    public.has_org_role(organization_id, array['field_pm'::text])
    and public.is_assigned_pm(customer_property_id)
  )
  with check (
    public.has_org_role(organization_id, array['field_pm'::text])
    and public.is_assigned_pm(customer_property_id)
  );

drop policy if exists "Ops manage key custody events" on public.key_custody_events;
drop policy if exists "Field PM manage assigned key custody events" on public.key_custody_events;
create policy "Ops manage key custody events"
  on public.key_custody_events for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM manage assigned key custody events"
  on public.key_custody_events for all to authenticated
  using (
    public.has_org_role(organization_id, array['field_pm'::text])
    and public.is_assigned_pm(customer_property_id)
  )
  with check (
    public.has_org_role(organization_id, array['field_pm'::text])
    and public.is_assigned_pm(customer_property_id)
  );

-- tenants / tenancies
drop policy if exists "Ops manage tenants" on public.tenants;
drop policy if exists "Field PM read assigned tenants" on public.tenants;
drop policy if exists "Tenants read own tenant row" on public.tenants;
create policy "Ops manage tenants"
  on public.tenants for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM read assigned tenants"
  on public.tenants for select to authenticated
  using (
    public.has_org_role(organization_id, array['field_pm'::text])
    and exists (
      select 1 from public.tenancies ty
      where ty.tenant_id = tenants.id
        and public.is_assigned_pm(ty.customer_property_id)
    )
  );
create policy "Tenants read own tenant row"
  on public.tenants for select to authenticated
  using (auth_user_id = (select auth.uid()));

drop policy if exists "Ops manage tenancies" on public.tenancies;
drop policy if exists "Field PM read assigned tenancies" on public.tenancies;
drop policy if exists "Tenants read own tenancies" on public.tenancies;
drop policy if exists "Owners read tenancy rent status" on public.tenancies;
create policy "Ops manage tenancies"
  on public.tenancies for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM read assigned tenancies"
  on public.tenancies for select to authenticated
  using (
    public.has_org_role(organization_id, array['field_pm'::text])
    and public.is_assigned_pm(customer_property_id)
  );
create policy "Tenants read own tenancies"
  on public.tenancies for select to authenticated
  using (id in (select public.tenant_tenancy_ids()));
create policy "Owners read tenancy rent status"
  on public.tenancies for select to authenticated
  using (customer_property_id in (select public.owner_property_ids()));

-- rent_confirmations
drop policy if exists "Ops manage rent confirmations" on public.rent_confirmations;
drop policy if exists "Field PM read assigned rent confirmations" on public.rent_confirmations;
drop policy if exists "Tenants manage own rent confirmations" on public.rent_confirmations;
drop policy if exists "Owners read verified rent confirmations" on public.rent_confirmations;
create policy "Ops manage rent confirmations"
  on public.rent_confirmations for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM read assigned rent confirmations"
  on public.rent_confirmations for select to authenticated
  using (
    exists (
      select 1 from public.tenancies ty
      where ty.id = tenancy_id
        and public.has_org_role(ty.organization_id, array['field_pm'::text])
        and public.is_assigned_pm(ty.customer_property_id)
    )
  );
create policy "Tenants manage own rent confirmations"
  on public.rent_confirmations for all to authenticated
  using (tenancy_id in (select public.tenant_tenancy_ids()))
  with check (tenancy_id in (select public.tenant_tenancy_ids()));
create policy "Owners read verified rent confirmations"
  on public.rent_confirmations for select to authenticated
  using (
    status = 'verified'
    and owner_visible = true
    and exists (
      select 1 from public.tenancies ty
      where ty.id = tenancy_id
        and ty.customer_property_id in (select public.owner_property_ids())
    )
  );

-- rent_reminders_log: staff only
drop policy if exists "Ops manage rent reminders log" on public.rent_reminders_log;
create policy "Ops manage rent reminders log"
  on public.rent_reminders_log for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));

-- maintenance_requests
drop policy if exists "Ops manage maintenance requests" on public.maintenance_requests;
drop policy if exists "Field PM manage assigned maintenance requests" on public.maintenance_requests;
drop policy if exists "Tenants manage own maintenance requests" on public.maintenance_requests;
drop policy if exists "Owners read maintenance approval requests" on public.maintenance_requests;
create policy "Ops manage maintenance requests"
  on public.maintenance_requests for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM manage assigned maintenance requests"
  on public.maintenance_requests for all to authenticated
  using (
    exists (
      select 1 from public.tenancies ty
      where ty.id = tenancy_id
        and public.has_org_role(ty.organization_id, array['field_pm'::text])
        and public.is_assigned_pm(ty.customer_property_id)
    )
  )
  with check (
    exists (
      select 1 from public.tenancies ty
      where ty.id = tenancy_id
        and public.has_org_role(ty.organization_id, array['field_pm'::text])
        and public.is_assigned_pm(ty.customer_property_id)
    )
  );
create policy "Tenants manage own maintenance requests"
  on public.maintenance_requests for all to authenticated
  using (tenancy_id in (select public.tenant_tenancy_ids()))
  with check (tenancy_id in (select public.tenant_tenancy_ids()));
create policy "Owners read maintenance approval requests"
  on public.maintenance_requests for select to authenticated
  using (
    exists (
      select 1 from public.tenancies ty
      where ty.id = tenancy_id
        and ty.customer_property_id in (select public.owner_property_ids())
    )
    and status = any (array[
      'awaiting_owner_approval'::text, 'approved'::text, 'in_progress'::text,
      'resolved'::text, 'tenant_confirmed'::text, 'closed'::text
    ])
  );

-- tickets: tenant + staff only. NEVER owners.
drop policy if exists "Ops manage tickets" on public.tickets;
drop policy if exists "Field PM manage assigned tickets" on public.tickets;
drop policy if exists "Tenants manage own tickets" on public.tickets;
create policy "Ops manage tickets"
  on public.tickets for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM manage assigned tickets"
  on public.tickets for all to authenticated
  using (
    exists (
      select 1 from public.tenancies ty
      where ty.id = tenancy_id
        and public.has_org_role(ty.organization_id, array['field_pm'::text])
        and public.is_assigned_pm(ty.customer_property_id)
    )
  )
  with check (
    exists (
      select 1 from public.tenancies ty
      where ty.id = tenancy_id
        and public.has_org_role(ty.organization_id, array['field_pm'::text])
        and public.is_assigned_pm(ty.customer_property_id)
    )
  );
create policy "Tenants manage own tickets"
  on public.tickets for all to authenticated
  using (tenancy_id in (select public.tenant_tenancy_ids()))
  with check (tenancy_id in (select public.tenant_tenancy_ids()));

drop policy if exists "Ops manage ticket messages" on public.ticket_messages;
drop policy if exists "Field PM manage assigned ticket messages" on public.ticket_messages;
drop policy if exists "Tenants manage own ticket messages" on public.ticket_messages;
create policy "Ops manage ticket messages"
  on public.ticket_messages for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM manage assigned ticket messages"
  on public.ticket_messages for all to authenticated
  using (
    exists (
      select 1
      from public.tickets tk
      join public.tenancies ty on ty.id = tk.tenancy_id
      where tk.id = ticket_id
        and public.has_org_role(ty.organization_id, array['field_pm'::text])
        and public.is_assigned_pm(ty.customer_property_id)
    )
  )
  with check (
    exists (
      select 1
      from public.tickets tk
      join public.tenancies ty on ty.id = tk.tenancy_id
      where tk.id = ticket_id
        and public.has_org_role(ty.organization_id, array['field_pm'::text])
        and public.is_assigned_pm(ty.customer_property_id)
    )
  );
create policy "Tenants manage own ticket messages"
  on public.ticket_messages for all to authenticated
  using (
    exists (
      select 1 from public.tickets tk
      where tk.id = ticket_id
        and tk.tenancy_id in (select public.tenant_tenancy_ids())
    )
  )
  with check (
    exists (
      select 1 from public.tickets tk
      where tk.id = ticket_id
        and tk.tenancy_id in (select public.tenant_tenancy_ids())
    )
  );

-- tenancy_requests
drop policy if exists "Ops manage tenancy requests" on public.tenancy_requests;
drop policy if exists "Field PM read assigned tenancy requests" on public.tenancy_requests;
drop policy if exists "Tenants manage own tenancy requests" on public.tenancy_requests;
create policy "Ops manage tenancy requests"
  on public.tenancy_requests for all to authenticated
  using (public.is_org_ops(organization_id))
  with check (public.is_org_ops(organization_id));
create policy "Field PM read assigned tenancy requests"
  on public.tenancy_requests for select to authenticated
  using (
    exists (
      select 1 from public.tenancies ty
      where ty.id = tenancy_id
        and public.has_org_role(ty.organization_id, array['field_pm'::text])
        and public.is_assigned_pm(ty.customer_property_id)
    )
  );
create policy "Tenants manage own tenancy requests"
  on public.tenancy_requests for all to authenticated
  using (tenancy_id in (select public.tenant_tenancy_ids()))
  with check (tenancy_id in (select public.tenant_tenancy_ids()));

-- notifications
drop policy if exists "Recipients read own notifications" on public.notifications;
drop policy if exists "Recipients update own notifications" on public.notifications;
drop policy if exists "Staff insert notifications" on public.notifications;
create policy "Recipients read own notifications"
  on public.notifications for select to authenticated
  using (recipient_user_id = (select auth.uid()));
create policy "Recipients update own notifications"
  on public.notifications for update to authenticated
  using (recipient_user_id = (select auth.uid()))
  with check (recipient_user_id = (select auth.uid()));
create policy "Staff insert notifications"
  on public.notifications for insert to authenticated
  with check (public.is_org_staff(organization_id));

-- staff_messages
drop policy if exists "Staff read own messages" on public.staff_messages;
drop policy if exists "Staff send messages" on public.staff_messages;
drop policy if exists "Ops read org staff messages" on public.staff_messages;
drop policy if exists "Recipients mark staff messages read" on public.staff_messages;
create policy "Staff read own messages"
  on public.staff_messages for select to authenticated
  using (
    from_user_id = (select auth.uid())
    or to_user_id = (select auth.uid())
  );
create policy "Staff send messages"
  on public.staff_messages for insert to authenticated
  with check (
    from_user_id = (select auth.uid())
    and public.is_org_staff(organization_id)
  );
create policy "Ops read org staff messages"
  on public.staff_messages for select to authenticated
  using (public.is_org_ops(organization_id));
create policy "Recipients mark staff messages read"
  on public.staff_messages for update to authenticated
  using (to_user_id = (select auth.uid()))
  with check (to_user_id = (select auth.uid()));
