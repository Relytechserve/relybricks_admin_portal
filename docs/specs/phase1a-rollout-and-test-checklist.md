# Phase 1a rollout and test checklist

Schema, RLS, multi-tenancy, document visibility, and private buckets only. No app UI, no Vercel changes, and no live apply from this PR.

Locked spec: `docs/specs/relybricks-tasks-tenant-saas-spec.md` (D1–D10).

## What this PR adds

Apply in this order (timestamps are after production’s latest recorded migration `20260830214819`):

1. `supabase/migrations/20261222190000_phase1a_foundations.sql`
2. `supabase/migrations/20261222190100_phase1a_module_tables.sql`
3. `supabase/migrations/20261222190200_phase1a_documents_rls_storage.sql`
4. `supabase/migrations/20261222190300_phase1a_seed.sql`

Do **not** add `organization_id` to the 19 existing tables in this rollout (D2). Existing `customers`, `customer_properties`, `transactions`, `invoices`, and admin API behaviour stay as they are, except:

- `profiles.role` now allows `tenant` (D3).
- `property_documents` gains visibility flags (D4). The 49 existing owner files are backfilled to `visible_to_owner = true`. New uploads default to staff-only (`false`).

## Pre-apply checks

Run these as read-only queries on the target database (staging first, production only after Prasanth signs off):

```sql
-- Confirm current production migration head if you use supabase_migrations.
select version, name
from supabase_migrations.schema_migrations
order by version desc
limit 5;

-- Existing owner files that must remain visible after D4 backfill.
select count(*) as property_documents_count from public.property_documents;

-- Current role check and document policies.
select conname, pg_get_constraintdef(oid)
from pg_constraint
where conname = 'profiles_role_check';

select polname, cmd
from pg_policies
where tablename in ('property_documents', 'objects')
order by tablename, polname;

-- Confirm the 6 admin profiles that will later receive org_members rows.
select p.user_id, p.role, u.email
from public.profiles p
join auth.users u on u.id = p.user_id
where p.role = 'admin'
order by u.email;
```

Also confirm:

- Storage bucket `property-documents` still exists and is private.
- No Phase 1a tables already exist (`organizations`, `tasks`, `tenancies`, …).
- A backup / PITR restore point is available.

## How to apply

Preferred: apply the four SQL files in filename order through the normal Supabase migration path on a **branch or staging** database first.

Local syntax / RLS rehearsal (does not touch live Supabase):

```bash
# After creating a local database and loading supabase/tests/phase1a_local_stub.sql
psql "$LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase1a_local_stub.sql
psql "$LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/20261222190000_phase1a_foundations.sql
psql "$LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/20261222190100_phase1a_module_tables.sql
psql "$LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/20261222190200_phase1a_documents_rls_storage.sql
psql "$LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/20261222190300_phase1a_seed.sql
psql "$LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase1a_rls_smoke_test.sql
```

The smoke test starts a transaction and ends with `ROLLBACK`.

## Seed org_members for the team

The migrations intentionally do **not** invent user UUIDs.

1. Look up the existing admin users:

```sql
select u.id, u.email, p.role
from auth.users u
join public.profiles p on p.user_id = u.id
where p.role = 'admin'
order by u.email;
```

2. Assign roles (replace emails):

```sql
insert into public.org_members (organization_id, user_id, role, display_name, is_active)
select o.id, u.id, 'org_admin', 'Prasanth', true
from public.organizations o
join auth.users u on u.email = '<prasanth-admin-email>'
where o.slug = 'relybricks'
on conflict (organization_id, user_id) do update
  set role = excluded.role,
      is_active = true,
      display_name = excluded.display_name;

-- Repeat with role = 'ops_manager' for Sachith
-- Repeat with role = 'field_pm' for Abdul and other field staff
```

### Fallback while org_members is being populated

If a `profiles.role = 'admin'` user has **no** `org_members` row at all (active or inactive), `current_org_ids()` and `has_org_role()` treat that user as `org_admin` of Relybricks. That keeps the existing admin portal and document access from locking out during rollout.

A deactivated membership (`is_active = false`) does **not** restore the fallback. That user gets no org access until the row is reactivated.

Populate `org_members` promptly. After a user has any membership row, the fallback stops and Field PM restrictions apply.

Existing admin API routes still authorise with `profiles.role = 'admin'`, so they do not depend on `org_members`.

## How to run the smoke test

On local stub or a disposable staging/branch database, **never production**:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase1a_rls_smoke_test.sql
```

The script checks:

- All new tables, helper functions, buckets, and seeds
- D3 `tenant` role
- D4 defaults (`visible_to_owner = false` for new rows)
- `rent_reminders_log` unique `(tenancy_id, period_month, kind)` (D9)
- RLS isolation for `org_admin`, `ops_manager`, `field_pm`, owner, and tenant
- Owners cannot read tickets, prospects, viewings, negotiations, or BGV rows
- D10 read-only window for an ended tenancy

If the target database is a clone of production, fixture inserts into `auth.users` / `customers` may need extra required columns. Prefer the local stub for the first pass.

## Verify existing owner / admin portal flows

After staging apply, before production:

1. Sign in to the **admin portal** as an existing admin. Open Customers, a customer detail page, Reports, Reconciliation, Invoices, Subscription. Confirm lists and saves still work.
2. Upload a property document from the customer detail page and open the signed URL. Admin upload/download/delete must still work.
3. Sign in to the **owner portal** and open Documents. The 49 existing files must still appear.
4. Confirm a **new** admin upload does **not** appear for the owner until `visible_to_owner` is set to true. That is locked D4 behaviour. The current admin UI does not yet expose the share toggle (that lands in a later PR).
5. Confirm owner login still requires `profiles.role = 'customer'`. A future tenant role cannot enter `/dashboard`.
6. Confirm admin APIs still reject non-admin sessions.

## Clean rollback steps

Phase 1a is additive. If staging apply fails or product wants to unwind before UI work:

1. Restore from the pre-apply backup / PITR if available. That is the safest rollback.
2. If a manual unwind is required on a non-production database, drop new objects in reverse dependency order, then restore the previous document policies:

```sql
-- Example unwind for a disposable database only.
drop table if exists
  public.staff_messages, public.notifications, public.tenancy_requests,
  public.ticket_messages, public.tickets, public.maintenance_requests,
  public.rent_reminders_log, public.rent_confirmations, public.agreement_versions,
  public.agreements, public.approval_settings, public.approvals, public.negotiations,
  public.viewings, public.prospect_interests, public.prospects, public.listings,
  public.visit_schedules, public.visits, public.task_attachments, public.task_checklist_items,
  public.tasks, public.property_stages, public.workflow_template_items, public.workflow_templates,
  public.key_custody_events, public.key_custody, public.tenancies, public.tenants,
  public.property_assignments, public.zones, public.org_members, public.organizations
cascade;

alter table public.property_documents
  drop column if exists visible_to_owner,
  drop column if exists visible_to_tenant,
  drop column if exists category,
  drop column if exists tenancy_id,
  drop column if exists prospect_id,
  drop column if exists retention_until;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check
  check (role = any (array['customer'::text, 'admin'::text]));
```

3. Recreate the previous `"Customers read own property documents"` and `"Customers read own property document files"` policies from the pre-apply `pg_policies` snapshot.
4. Leave existing customer, property, transaction, and invoice data untouched.

Do not roll back production without Prasanth’s explicit approval.
