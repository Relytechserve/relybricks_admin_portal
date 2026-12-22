# Relybricks — Staff Task & Lifecycle Management + Tenant Portal
## Product Spec & SaaS Architecture Blueprint (living document)

- Version: v1.0 — Locked for Build (22 December 2026)
- Date: 22 December 2026 (UK time)
- Basis: read-only audit of GitHub Relytechserve/relybricks_admin_portal, Relytechserve/relybricks_website and Supabase project ofkhtpnsagtcemuycmpp (Relybricks_Portal)
- Status: all ten decisions D1–D10 confirmed by Prasanth and locked for build. Specification only; nothing has been built, migrated or changed.

---

## 1. Executive Overview

### 1.1 Core principles (locked 22 Dec 2026)
1. **Capture once, reuse everywhere.** The property master record (amenities, keys, appliances, owner preferences, target rent) is captured once during onboarding and pre-fills the marketplace listing checklist, the agreement annexure and the periodic inspection checklist.
2. **Zero / minimal ongoing cost.** No GPS or paid location APIs (parked to Phase 3). No SMS or WhatsApp OTP charges: email magic link / OTP through Supabase Auth (existing email setup) plus optional password. Free server timestamps for Start / Complete.
3. **SaaS multi-tenant from day 1.** Every new table carries organization_id and tenant-scoped RLS. Relybricks is organisation #1.
4. **SaaS-safe structured filters.** Budget, deposit, lock-in, notice, move-in, family/bachelors, pets, furnishing. No hardcoded religion or protected-class columns; unusual criteria live in per-agency configurable custom tags or internal notes.
5. **Visibility boundary by default.** Internal notes and sensitive documents are admin/staff only; sharing with an owner or tenant is an explicit per-item toggle.

### 1.2 Existing stack reality (what the audit found)

| Area | Finding |
|---|---|
| Admin portal repo | Relytechserve/relybricks_admin_portal — Next.js 14.2.35 (App Router), React 18, Tailwind CSS 3.4 (no UI component library), @supabase/ssr 0.9, recharts, pdfkit, exceljs, nodemailer |
| Admin routes | /login, /reset-password, /auth/callback, /dashboard (Insight), /dashboard/customers, /dashboard/customers/[id], /dashboard/reports, /dashboard/financial-reconciliation, /dashboard/invoices (+ /new), /dashboard/subscription (+ /mismatches). Sidebar nav: Insight, Customers, Reports, Reconciliation, Invoices, Subscription |
| Admin auth | Browser client via @supabase/ssr; middleware refreshes session only (no route guard). Login is email + password and does not check role in the page code. API routes use requireAdminSession() which checks profiles.role = 'admin'. Customer logins are created/reset by an admin with the service role (/api/customers/[id]/login, setup/reset password) |
| Admin email | Today invoice email goes out via SMTP (nodemailer, SMTP_* env vars); Resend is not used in the admin repo yet. Locked (D7): admin notifications move onto Resend, standard across both apps |
| Admin PWA | Partial: src/app/manifest.ts (name "RelyBricks Admin", display standalone, start_url /login, theme #0f172a). Icons are /logo.png declared as both 192x192 and 512x512. No service worker, no offline support |
| Admin components | No task, tenancy, tenant, visit or prospect components exist. Documents are managed on the customer detail page (property_documents + property-documents bucket) |
| Website repo | Relytechserve/relybricks_website — Next.js 14.2.18, React 18, Tailwind 3.4 (+ typography), @supabase/ssr, vitest. Owner portal at /login → /dashboard (Overview, Properties, Documents, Updates, Communication, Transactions, Services) |
| Website auth | /login allows only profiles.role = 'customer' with a linked customers row, otherwise signs out. /dashboard guard does the same. /auth/callback handles ?code and token_hash recovery/invite links. No middleware file. Owner invite/recovery links must keep redirecting to https://relybricks.com, OTP expiry stays 86400 |
| Website email | Resend (RESEND_API_KEY, default from "Relybricks Team <info@relybricks.com>") used for pricing-breakdown emails |
| Supabase | PostgreSQL 17.12. 19 public tables, all with RLS on. No edge functions. No pg_cron or pg_net extension. One storage bucket: property-documents (private, 10 MB limit, PDF/images/Office/text), 49 objects |

### 1.3 Live tables (exact)

| Table | Rows (live count) | Purpose / key columns | RLS today |
|---|---|---|---|
| customers | 59 (49 not archived) | Owners/clients: auth_user_id, name, email, phone, whatsapp, status (Active/Inactive/Prospect), lifecycle_stage, renewal fields, plan_type, manager_name/email/phone, archived_at, customer_location | Admins all; customer reads own |
| customer_properties | 40 (34 Occupied, 5 Vacant, 1 null) | Properties: customer_id, full_address, city, area, property_type, property_status (Occupied/Vacant), sqft, bhk, furnishing, subscription tier, renewal dates, package_revenue, rental_value | Admins all; customer reads own |
| profiles | 39 (33 customer, 6 admin) | user_id → auth.users, role CHECK in ('customer','admin'), customer_id | User reads own profile |
| customer_documents | 0 | Customer-level files | Admins all; customer reads own |
| property_documents | 49 | customer_property_id, file_name, storage_path, size, content_type | Admins all; **customer reads ALL documents of own properties** |
| customer_notes | 15 | customer_id, customer_property_id, body, is_customer_visible, author_email | Admins all; customer reads own visible notes |
| property_updates | 0 | customer_id, title, body (customer-level, not property-level) | Admins all; customer reads own |
| transactions | 95 | Subscription/payment records per customer/property | Admins all; customer reads own |
| property_renewal_year_status | 9 | Paid/unpaid per property per subscription year | Admins all; customer reads own |
| admin_invites, admin_activity_log | 0 / 18 | Admin invites; append-only audit trail | Admins |
| subscription_tiers, subscription_tier_prices | — | Plans and city pricing (public read of active) | Admins; anon read active |
| financial_reconciliation_transactions, invoices, invoice_line_items, invoice_transaction_links, invoice_sequences, invoice_email_logs | — | Finance and invoicing | Admins only |

Database functions: next_invoice_number, reset_financial_reconciliation_transactions, subscription_year_index. No triggers in public/auth. No Postgres enums in public (statuses are text + CHECK constraints).

### 1.4 Gaps found (nothing exists yet for)
- **No** tasks, visits, viewings, workflow templates, checklists, approvals, key custody, zones, or PM assignment tables.
- **No** tenancies, tenants, rent confirmations, maintenance requests or tenant tickets.
- **No** prospective-tenant (Prospect CRM) table and **no** enquiries table (website enquiries are written into customers as Prospect rows).
- **No** organisation / multi-tenant concept; no organization_id anywhere.
- **Roles are binary** (admin / customer). No Ops Manager vs Field PM distinction; 6 admin profiles today.
- **Document visibility leak risk for the new modules:** owners can currently read every property_documents row and storage object under their property. Tenant KYC / BGV files must never go into property_documents as-is.
- property_updates is customer-level and has no approval state; post-viewing updates need property link + approval.
- No scheduler (no pg_cron, no edge functions) for quarterly visit generation or rent reminders.
- PWA incomplete (no service worker, icon sizes not real).

---

## 2. System & Multi-Tenant Architecture

### 2.1 Recommendation: where each surface lives
- **Staff (Ops Dashboard + Field PWA):** relybricks_admin_portal. Add /ops (Sachith dashboard) and /field (mobile "My Day" PWA). Upgrade the existing manifest and add a service worker.
- **Owner portal:** unchanged at relybricks.com/dashboard. New owner-visible items (listing links, approved viewing updates, shared documents, rent status, repair approvals) surface there.
- **Tenant Portal (locked, D1):** relybricks.com/tenant/* inside relybricks_website. It reuses the customer-site auth callback, keeps all non-staff links on relybricks.com, and keeps tenants off the admin domain. Tenant invite links use redirectTo = https://relybricks.com/tenant/auth/callback?next=/tenant (or /reset-password for password setup). Owner invite redirects stay exactly as today.

### 2.2 Architecture diagram

~~~mermaid
flowchart LR
  subgraph Web["relybricks_website (relybricks.com)"]
    OP["Owner portal /dashboard"]
    TP["Tenant portal /tenant (new)"]
  end
  subgraph Admin["relybricks_admin_portal"]
    OD["Ops dashboard /ops (Sachith)"]
    FP["Field PWA /field — My Day (Abdul+)"]
    EX["Existing: Customers, Reports, Invoices"]
  end
  subgraph SB["Supabase Relybricks_Portal"]
    AUTH["Supabase Auth (email + password / magic link)"]
    DB[("Postgres + RLS scoped by organization_id")]
    ST[("Storage: private buckets + signed URLs")]
  end
  RES["Resend (both apps — D7)"]
  WA["WhatsApp share link wa.me (manual, free)"]

  OP --> AUTH
  TP --> AUTH
  OD --> AUTH
  FP --> AUTH
  AUTH --> DB
  OP --> ST
  TP --> ST
  FP --> ST
  DB --> RES
  OD --> WA
~~~

### 2.3 Multi-tenant model
- New table organizations (Relybricks seeded as org #1) with branding hook columns (display_name, logo_path, primary_color, subdomain) unused until white-label.
- New table org_members (organization_id, user_id, role in org_admin / ops_manager / field_pm, is_active). Staff role lives here, so profiles.role stays 'admin' / 'customer' and existing admin and owner checks keep working.
- profiles.role gains 'tenant' (CHECK widened). Owner portal login already requires role = 'customer', so a tenant cannot enter the owner portal. Admin API guard requires role = 'admin', so tenants cannot use admin APIs.
- tenants.auth_user_id links a tenant login to the tenant record; tenancies link tenant ↔ property.
- Helper functions (SECURITY DEFINER, stable): current_org_ids(), has_org_role(org, roles[]), is_assigned_pm(property_id), owner_property_ids(), tenant_tenancy_ids().
- Existing tables: add organization_id nullable → backfill Relybricks org → set NOT NULL, in a later additive migration (locked, D2: later, once Module 1 is stable). Existing policies stay as they are in MVP.

---

## 3. Database Schema Delta (Reuse vs Add)

### 3.1 Existing tables — reuse

| Existing table | Reuse plan |
|---|---|
| customers | Owner record. Linked from approvals (owner decisions) and owner-visible updates. No change in MVP |
| customer_properties | Property master. Extend additively: organization_id, zone_id, primary_pm_id, ops_mode (rented / active_letting / care_only_vacant), vacant_since, target_rent, visit_cadence_months, next_visit_due, amenities (jsonb), key custody via key_custody table |
| property_documents | Keep for owner-shared property files. Add visible_to_owner and visible_to_tenant boolean flags (default false) with matching RLS and storage policies (D4); backfill the 49 existing files as visible_to_owner = true; all new uploads default to internal/staff-only (false) |
| customer_notes | Pattern to copy: is_customer_visible flag already separates internal vs owner-visible notes |
| property_updates | Owner-visible feed. Optionally add customer_property_id + source_task_id so approved viewing/visit updates can be published here |
| profiles | Add 'tenant' to role check. Staff sub-roles go in org_members |
| admin_activity_log | Reuse for audit of approvals, reassignments, share toggles |
| transactions / invoices | Untouched. Tenant rent confirmations are NOT accounting transactions (rent is paid outside Relybricks) |

### 3.2 New tables (all carry organization_id, created_at, updated_at)

| Table | Key columns | FKs | Who can read/write |
|---|---|---|---|
| organizations | id, name, slug, display_name, logo_path, primary_color, subdomain, settings jsonb | — | Members read own org; org_admin updates |
| org_members | organization_id, user_id, role, display_name, phone, is_active | auth.users | Org staff read; org_admin/ops_manager manage |
| zones | name, description, localities text[] | organizations | Staff read; ops_manager manage |
| property_assignments | customer_property_id, pm_user_id, is_primary, starts_at, ends_at, reason | customer_properties, auth.users | Staff; history kept for leave cover |
| workflow_templates | name, stage_key, version, is_active | organizations | Staff read; ops_manager edit |
| workflow_template_items | template_id, position, label, item_type (check/photo/document/text/number), is_blocker, reuse_source (e.g. property.amenities) | workflow_templates | Same |
| property_stages | customer_property_id, stage_key, status, started_at, completed_at | customer_properties | Staff |
| tasks | customer_property_id, tenancy_id, stage_key, task_type (onboarding, listing, viewing, bgv, agreement, handover, inspection_quarterly, inspection_adhoc, inspection_vacant, maintenance, follow_up), title, assignee_id, status, priority, due_at, scheduled_at, started_at, completed_at, internal_notes, owner_visible_summary, source (manual, schedule, tenant_request), parent_task_id | customer_properties, tenancies | Assigned PM + ops; owner/tenant only via published updates |
| task_checklist_items | task_id, label, item_type, is_blocker, value, is_done, done_by, done_at, reuse_source | tasks | Staff |
| task_attachments | task_id, storage_path, kind (photo/document/video), visibility, share_with_owner, share_with_tenant | tasks | Staff; owner/tenant only when shared |
| visits | task_id, customer_property_id, visit_kind (quarterly/adhoc/vacant_care/onboarding), scheduled_for, started_at, completed_at, outcome, internal_notes, owner_summary, next_due_after | tasks, customer_properties | Staff |
| visit_schedules | customer_property_id, cadence_months (3 rented, 1 or 2 care-only), anchor_date, next_due_date, is_active | customer_properties | Staff |
| listings | customer_property_id, portal_name (99acres/Magicbricks/NoBroker/other), url, status (draft/live/paused/closed), listed_at, visible_to_owner | customer_properties | Staff; owner reads visible rows |
| prospects | full_name, phone, email, whatsapp, budget_min/max, preferred_zones, bhk, move_in_by, household_type (family/bachelors), pets, furnishing_pref, custom_tags jsonb, internal_notes, consent_to_contact, consent_at, consent_source, source (whatsapp/phone/email/portal), status | organizations | Staff only |
| prospect_interests | prospect_id, customer_property_id, pipeline_status (enquiry/viewing_scheduled/viewed/shortlisted/selected/backup/declined/withdrawn), rank, background_strength, offered_rent, deposit_ready, notes | prospects, customer_properties | Staff; owner sees shortlist only via approval record if shared |
| viewings | customer_property_id, prospect_id, pm_user_id, slot_start, slot_end, status (requested/scheduled/completed/no_show/cancelled), source, outcome, internal_notes, owner_update_text, owner_update_status (draft/pending_approval/approved/sent) | customer_properties, prospects | Staff |
| negotiations | customer_property_id, prospect_id, round_no, proposed_by (owner/tenant/relybricks), rent, deposit, maintenance, lock_in_months, notice_months, move_in_date, other_terms jsonb, status | customer_properties, prospects | Staff |
| approvals | customer_property_id, tenancy_id, approval_type (agreed_rent, agreement, viewing_owner_update, repair_quote, repair_advance, tenant_selection), subject_table, subject_id, status (pending/approved/rejected/changes_requested), requested_by, decided_by_staff, decided_by_owner, decision_channel (portal/email/whatsapp/call), decision_note, decided_at (D8: team records owner decision, channel and timestamp in MVP) | customer_properties | Staff; owner sees own pending where exposed |
| approval_settings | approval_type, auto_approve boolean, threshold_amount (optional repair threshold, D5; per-property override on customer_properties later) | organizations | ops_manager/org_admin |
| agreements | tenancy_id (nullable until created), customer_property_id, current_version, status (draft/in_review/approved/signed) | customer_properties | Staff |
| agreement_versions | agreement_id, version_no (1, 2 …), storage_path, change_summary, changed_by, approved_by, approved_at, signed_by_relybricks_at, signed_by_tenant_at, signed_by_owner_at | agreements | Staff; shared PDF via share flags |
| documents (or extended property_documents) | customer_property_id, tenancy_id, prospect_id, category (owner_kyc, tenant_kyc, bgv, agreement, handover, receipt, other), storage_path, visible_to_owner, visible_to_tenant (default false), retention_until | customer_properties, tenancies, prospects | Staff; others only via share flags |
| key_custody | customer_property_id, holder_type (office/pm/owner/tenant/builder), holder_user_id, holder_name, copies_count, since | customer_properties | Staff |
| key_custody_events | customer_property_id, from_holder, to_holder, stage_key, moved_at, moved_by, note | customer_properties | Staff |
| tenants | auth_user_id, full_name, email, phone, whatsapp, invited_at, activated_at, password_set_at | auth.users | Tenant reads own; staff |
| tenancies | customer_property_id, tenant_id, owner customer via property, start_date, end_date, move_in_date, key_handover_date, rent_amount, rent_due_day, deposit_amount, lock_in_months, notice_months, status (upcoming/active/notice_given/ended), ended_at, read_only_until | customer_properties, tenants | Tenant reads own tenancy; owner reads rent status; staff |
| rent_confirmations | tenancy_id, period_month, amount, utr_reference, screenshot_path, status (submitted/verified/rejected), submitted_at, verified_by, verified_at, receipt_path, owner_visible | tenancies | Tenant own; staff verify; owner reads verified |
| rent_reminders_log | tenancy_id, period_month, kind (due_soon/due/overdue), sent_at, channel | tenancies | Staff |
| maintenance_requests | tenancy_id, task_id, category, urgency, description, status (submitted/assigned/quote_pending/awaiting_owner_approval/approved/in_progress/resolved/tenant_confirmed/closed), quote_amount, advance_required, owner_approval_id, resolved_at, tenant_confirmed_at | tenancies, tasks | Tenant own; staff; owner sees approval requests |
| tickets | tenancy_id, subject, category, status, opened_by | tenancies | Tenant own + staff only (never owner) |
| ticket_messages | ticket_id, sender_type (tenant/staff), sender_id, body, attachment_path | tickets | Tenant own + staff only |
| tenancy_requests | tenancy_id, request_type (renewal/notice_to_vacate), requested_date, note, status | tenancies | Tenant own + staff |
| notifications | recipient_user_id, kind, payload jsonb, read_at | auth.users | Recipient |
| staff_messages | from_user_id, to_user_id, body, meeting_link, due_at, read_at | auth.users | Sender/recipient + ops |

### 3.3 Storage bucket plan (all private, served by short-lived signed URLs, e.g. 1 hour as the owner portal does today)

| Bucket | Contents | Default visibility |
|---|---|---|
| property-documents (existing) | Owner-shared property files | Owner-visible only when visible_to_owner = true; tenant-visible only when visible_to_tenant = true |
| ops-internal (new) | Tenant KYC, BGV, internal records, agreement drafts | Staff only (admin + assigned PM) |
| task-media (new) | Visit / viewing / handover photos | Staff; share flags publish copies/links to owner or tenant |
| rent-proofs (new) | Tenant payment screenshots and generated receipts | Tenant (own), staff, owner (verified receipts) |
| org-branding (future) | Agency logos for white-label | Public read later |

Path convention: {organization_id}/{customer_property_id}/{category}/{uuid}-{filename}.

### 3.4 RLS boundary rules
- Every new table: organization_id must be in current_org_ids() for staff.
- Field PM: read/write tasks, visits, viewings assigned to them or on properties assigned to them; read property master for assigned properties; no finance tables.
- Ops Manager / Org Admin: all org operational tables.
- Owner: listing rows marked visible, approved owner updates, documents/photos with share_with_owner, verified rent status, repair approval requests for own properties.
- Tenant: own tenant row, own active (or read-only past) tenancy, own rent confirmations, own maintenance requests, own tickets; shared documents with share_with_tenant; never prospect, BGV or other tenants' data.

---

## 4. End-to-End Lifecycle & Data Flow

~~~mermaid
stateDiagram-v2
  [*] --> Onboarding
  Onboarding --> Marketing: property master captured (amenities, keys, prefs, target rent)
  Marketing --> Viewings: listing live (URL visible to owner)
  Viewings --> Viewings: more viewings / follow-ups
  Viewings --> Shortlisting: prospects interested
  Shortlisting --> Negotiation: owner shortlists
  Negotiation --> RentApproval: terms agreed
  RentApproval --> Negotiation: changes requested
  RentApproval --> BackgroundChecks: agreed rent approved
  BackgroundChecks --> Agreement: KYC / BGV complete
  Agreement --> AgreementApproval: draft v1 / amendments v2..n
  AgreementApproval --> Agreement: amendments requested
  AgreementApproval --> KeyHandover: approved + signed by Relybricks, tenant, owner
  KeyHandover --> ActiveManagement: keys to tenant, tenant invite sent
  ActiveManagement --> QuarterlyVisit: every 3 months (+ ad-hoc anytime)
  QuarterlyVisit --> ActiveManagement: visit completed
  ActiveManagement --> RentConfirmation: tenant uploads proof monthly
  RentConfirmation --> ActiveManagement: verified, owner sees paid
  ActiveManagement --> Maintenance: tenant request creates task
  Maintenance --> ActiveManagement: owner approves quote, fixed, tenant confirms
  ActiveManagement --> MoveOut: notice to vacate / end
  MoveOut --> Marketing: re-let (Active Letting)
  MoveOut --> CareOnlyVacant: owner does not want to let
  CareOnlyVacant --> Marketing: owner agrees to let
~~~

### 4.1 Approval gates
| Gate | Flow | Configurable |
|---|---|---|
| Agreed rent & terms | Negotiation rounds logged → PM/ops submits final terms → Sachith approves (owner decision recorded with channel) | Approver role |
| Tenant selection | Competing prospects side by side → owner picks → runners-up marked Backup | Owner decision channel |
| Tenancy agreement | Draft v1 → amendments v2..n with change summary → approval → signed by all three parties | Approver role |
| Post-viewing owner update | PM submits → pending Sachith approval → approved → Resend email to owner + one-tap WhatsApp share text | auto_approve toggle per org (default off) |
| Repair quote / advance | Tenant request → PM quote (+ advance/deposit if any) → owner approval → work starts | Every quote and any advance/deposit needs owner approval in MVP; optional threshold field kept for later (D5) |

### 4.2 Periodic & vacant visit engine
- Rented: visit_schedules cadence 3 months from last completed quarterly visit. Ad-hoc visits are separate tasks (visit_kind = adhoc) and do not move next_due_date unless ops ticks "counts as quarterly".
- Vacant, Active Letting (default): no routine inspection cadence; priority tasks are dress-up, listing, viewings; KPI days vacant = today − vacant_since.
- Vacant, Care-Only: cadence 1 or 2 months.
- Generation: daily job creates tasks for schedules due within 14 days. Locked (D6): Vercel Cron calls a protected daily API route (CRON_SECRET) for periodic/vacant visit generation, overdue checks and rent reminders (pg_cron not installed).
- Rent reminders (D9): sent 3 days before the due date, on the due date, and 3 days overdue, via Resend (D7); they stop automatically when the tenant uploads proof or the team verifies; timing configurable per org later.
- Post-move-out (D10): outgoing tenant keeps read-only access for 90 days after move-out or until the deposit is settled, whichever is later, and sees only their own past records, never the new tenant's.

### 4.3 Tenant flows
~~~mermaid
sequenceDiagram
  participant PM as Field PM
  participant OPS as Sachith
  participant SYS as Portal
  participant T as Tenant
  participant O as Owner
  PM->>SYS: Confirm tenant + key handover & move-in dates
  SYS->>T: Email invite (magic link / OTP) to relybricks.com/tenant
  T->>SYS: First login, optional password setup
  T->>SYS: Monthly rent proof (month, amount, UTR, screenshot)
  SYS->>OPS: Verify queue
  OPS->>SYS: Mark Verified, receipt stored
  SYS->>O: Owner sees paid status + receipt
  T->>SYS: Maintenance request (photos)
  SYS->>PM: Linked task + notification
  SYS->>OPS: Notification
  PM->>SYS: Quote (+ advance if any)
  SYS->>O: Approval request
  O->>SYS: Approve
  PM->>SYS: Work done
  T->>SYS: Confirm resolved
~~~

---

## 5. Screen-by-Screen UI Blueprint

### 5.1 Field PM mobile PWA — My Day
~~~
┌──────────────────────────────┐
│ Relybricks Field     Abdul ▾ │
│ Tue 22 Dec · Zone: OMR       │
├──────────────────────────────┤
│ TODAY (4)        Overdue (1) │
│ ┌──────────────────────────┐ │
│ │ 10:00 Viewing            │ │
│ │ 2BHK, Perungudi          │ │
│ │ Prospect: R. Kumar       │ │
│ │ [Start]  [Log outcome]   │ │
│ └──────────────────────────┘ │
│ ┌──────────────────────────┐ │
│ │ 12:30 Quarterly visit    │ │
│ │ Villa, ECR · due 20 Dec ⚠│ │
│ │ Keys: PM (Abdul)         │ │
│ │ [Start]                  │ │
│ └──────────────────────────┘ │
│ ┌──────────────────────────┐ │
│ │ Maintenance · tap leak   │ │
│ │ Flat 3B, Velachery       │ │
│ └──────────────────────────┘ │
├──────────────────────────────┤
│ [My Day] [Tasks] [Props] [Me]│
└──────────────────────────────┘
~~~

### 5.2 Visit / viewing screen (mobile)
~~~
┌──────────────────────────────┐
│ ← Quarterly visit · ECR      │
│ Started 12:34 (server time)  │
├──────────────────────────────┤
│ Checklist (from property)    │
│ ☑ Main door & locks          │
│ ☑ Electrical / meter reading │
│ ☐ Plumbing / leakage         │
│ ☐ Amenities present (12)     │
│ [+ Add photo]  ▣ ▣ ▣         │
├──────────────────────────────┤
│ Internal notes (staff only)  │
│ [ ...................... ]   │
│ Owner-visible summary        │
│ [ ...................... ]   │
│ Key holder: [PM (Abdul) ▾]   │
├──────────────────────────────┤
│ [ Save ]   [ Complete visit ]│
└──────────────────────────────┘
Viewing adds: prospect, outcome, owner update text → "Submit for Sachith approval".
~~~

### 5.3 Sachith Operations Manager Dashboard
~~~
┌───────────────────────────────────────────────────────────────────────┐
│ Operations · Monday overview                 [Zone ▾] [PM ▾] [+ Task] │
├──────────────┬──────────────┬───────────────┬─────────────────────────┤
│ Overdue  6   │ Follow-ups 4 │ Vacant 5      │ Pending approvals 7     │
│ tasks        │ viewings     │ avg 23 days   │ rent 2 · agr 1 · upd 3  │
├──────────────┴──────────────┴───────────────┴─────────────────────────┤
│ Workload by PM / zone          │ Approvals queue                     │
│ PM      Zone   Open  Overdue   │ Viewing update · Perungudi [Review] │
│ Abdul   All    18    6         │ Agreed rent · Velachery    [Review] │
│                                │ Agreement v2 · ECR         [Review] │
├────────────────────────────────┼─────────────────────────────────────┤
│ Vacant properties              │ Team                                │
│ Property     Days  Mode  PM    │ [Ping PM] [Add meeting note/link]   │
│ Porur 2BHK   41    Letting Abdul                                     │
└────────────────────────────────┴─────────────────────────────────────┘
Board actions: drag/reassign task to PM, change priority, bulk reassign on leave.
~~~

### 5.4 Property Detail / Prospect Pipeline & Conflict Guard
~~~
┌──────────────────────────────────────────────────────────────────────┐
│ Perungudi · 2BHK · Active Letting · 18 days vacant · PM Abdul · Keys PM│
│ [Overview] [Stages] [Listings] [Prospects] [Viewings] [Docs] [Keys]    │
├──────────────────────────────────────────────────────────────────────┤
│ Stages: Onboarding ✓ → Marketing ✓ → Viewings ● → BGV → Agreement →   │
│         Handover → Active                                             │
│ Listings: 99acres (live) [link] · Magicbricks (live) [link]  ☑ owner  │
├──────────────────────────────────────────────────────────────────────┤
│ Prospect pipeline                                                     │
│ Prospect     BGV    Offer    Deposit  Status       Actions           │
│ R. Kumar     Strong ₹32,000  Ready    Shortlisted  [Select][Backup]  │
│ S. Iyer      Good   ₹31,000  Pending  Shortlisted  [Select][Backup]  │
│ A. Khan      —      —        —        Viewed       [Shortlist]       │
│ Matching past prospects (consented): 5  [View]                        │
├──────────────────────────────────────────────────────────────────────┤
│ Viewing calendar   ⚠ Conflict: Abdul has 2 viewings at 11:00 Sat      │
└──────────────────────────────────────────────────────────────────────┘
~~~

### 5.5 Tenant Portal
~~~
Home                               Rent upload
┌──────────────────────────┐      ┌──────────────────────────┐
│ Hi Priya                 │      │ ← Confirm rent payment   │
│ Flat 3B, Velachery       │      │ Month   [December 2026 ▾]│
│ Rent ₹28,000 · due 5th   │      │ Amount  [28000]          │
│ Lease ends 31 Aug 2027   │      │ UTR/Ref [............]   │
│ Renewal in 252 days      │      │ Screenshot [Upload]      │
├──────────────────────────┤      │ [Submit for verification]│
│ Dec rent: ⏳ Submitted   │      └──────────────────────────┘
│ [Agreement PDF]          │
│ [Rent history & receipts]│      Maintenance & Queries
│ [Move-in photos & items] │      ┌──────────────────────────┐
│ [Request repair]         │      │ New request              │
│ [Ask Relybricks]         │      │ Category [Plumbing ▾]    │
│ [Renewal / Notice]       │      │ Urgency  [Normal ▾]      │
└──────────────────────────┘      │ Photos [+]               │
                                  │ Status: Awaiting owner   │
                                  │ approval of ₹2,500 quote │
                                  ├──────────────────────────┤
                                  │ Query thread (Relybricks)│
                                  │ You: Parking sticker?    │
                                  │ RB: Sent to society…     │
                                  └──────────────────────────┘
~~~

---

## 6. Roles & Permissions Matrix

| Capability | Org Admin (Prasanth) | Ops Manager (Sachith) | Field PM (Abdul+) | Owner | Tenant |
|---|---|---|---|---|---|
| Org settings, approval toggles, templates | Yes | Yes (operational) | No | No | No |
| Assign PMs, zones, reassign | Yes | Yes | No | No | No |
| View all tasks / ops dashboard | Yes | Yes | Own tasks only | No | No |
| Execute tasks, upload photos, check in/out | Yes | Yes | Assigned only | No | No |
| Prospect CRM | Yes | Yes | Assigned properties / own logged | No | No |
| Approve rent / agreement / viewing update | Yes | Yes | Submit only | Records decision (rent, selection, repair) | No |
| Internal notes | Yes | Yes | Assigned | No | No |
| Internal documents (KYC, BGV) | Yes | Yes | Assigned property | Only if shared | Only if shared |
| Owner-visible updates | Publish | Approve/publish | Draft | Read approved | No |
| Rent confirmations | Verify | Verify | View assigned | Read verified + receipt | Upload own, see status |
| Tenant tickets | Yes | Yes | If assigned | **No** | Own threads |
| Finance (invoices, reconciliation) | Yes | As today | No | Own transactions | No |
| After move-out | Yes | Yes | — | — | Read-only own history |

---

## 7. Phased Build Plan (PR-by-PR MVP)

| PR | Slice | Scope | Depends on | Effort (estimate) |
|---|---|---|---|---|
| 1a | Schema, RLS, multi-tenancy | organizations, org_members, zones, new ops tables with organization_id, helper functions, RLS, buckets ops-internal / task-media, seed Relybricks org + workflow templates, widen profiles.role for tenant | D1–D3 locked | M (3–5 days) |
| 1b | Ops tasks + lifecycle + Field PWA | Property master extensions, stage templates & checklists with reuse, tasks, visits, quarterly/ad-hoc/vacant engine, key custody, /field My Day, PWA manifest + service worker + icons, start/complete timestamps | 1a | L (1.5–2.5 weeks) |
| 1c | Prospect CRM, viewings & approvals | Global prospects + consent, pipeline & ranking, viewing quick-log + conflict guard, negotiations, approval gates (rent, agreement versions, viewing update with auto-approve toggle), listings visible to owner, matching past prospects, Sachith ops dashboard | 1b | L (1.5–2 weeks) |
| 1d | Documents & visibility | Visibility flags, share toggles, tighten owner document policy, owner portal surfacing of listings/updates/shared docs | 1c | M (3–4 days) |
| 2a | Tenant login, home, rent confirmation | tenants, tenancies, invite on handover confirmation, /tenant routes + guard, password setup, lease summary, shared agreement, move-in photos, rent upload → verify → owner view + receipt, reminders | 1a, 1d | L (1.5–2 weeks) |
| 2b | Maintenance & queries | Maintenance requests → linked Module 1 task + notifications, quote/advance owner approval, tenant confirm resolved, threaded tickets, renewal/notice requests, post-move-out read-only | 2a | M (1–1.5 weeks) |

Every PR: preview deployment, reviewed by Prasanth, merged only after explicit approval.

### Parked — Phase 3 / Future SaaS (not MVP)
- Multi-currency Payments & Direct-Debit module (subscription model for NRI owners in UK/US/UAE/SG; India cross-border DD considerations; option to deduct management fees from rent collected).
- Business / Executive Dashboard refresh (renewals, sales pipeline, follow-ups, growth).
- Optional one-time tenant onboarding fee.
- Co-tenant / roommate logins.
- GPS / live route tracking.
- SaaS white-label agency branding (schema hook included now on organizations).
- Marketplace API integrations (99acres / Magicbricks / NoBroker) and automated WhatsApp Business inbound viewing logging.

---

## 8. Locked Decisions (confirmed by Prasanth, 22 December 2026)

| # | Decision | Locked outcome | Status |
|---|---|---|---|
| D1 | Tenant Portal location | Tenant Portal lives at relybricks.com/tenant inside relybricks_website (invites stay on the customer domain, away from admin) | Locked |
| D2 | organization_id on existing tables | organization_id on all new tables from Day 1; additive nullable column + backfill on the 19 existing tables later, once Module 1 is stable | Locked |
| D3 | Staff roles | Keep profiles.role as admin / customer, add tenant to profiles.role, and put staff roles (org_admin, ops_manager, field_pm) in a new org_members table | Locked |
| D4 | Property documents visibility | Add visible_to_owner / visible_to_tenant flags on property_documents (matching RLS + storage policies); backfill the 49 existing files as visible_to_owner = true; all new uploads default to internal/staff-only (false) | Locked |
| D5 | Repair approval threshold ₹X | MVP requires owner approval for every repair quote and any advance/deposit; optional per-org / per-property threshold field kept ready for later | Locked |
| D6 | Scheduler for visits and rent reminders | Vercel Cron calling a protected daily API route (CRON_SECRET) for periodic/vacant visit generation, overdue checks and rent reminders (pg_cron not installed) | Locked |
| D7 | Email sender for notifications | Standardize on Resend across both relybricks_website and relybricks_admin_portal (move admin notifications onto Resend, copying the env var during build) | Locked |
| D8 | Owner approvals in portal vs recorded by team | MVP: team records owner decision + channel (email / WhatsApp / call) + timestamp; in-portal owner Approve/Decline buttons arrive in Phase 2b (starting with repairs) | Locked |
| D9 | Rent reminder timing | 3 days before due date, on the due date, and 3 days overdue; auto-stops when tenant uploads proof or team verifies; configurable per org later | Locked |
| D10 | Post-move-out read-only window | 90 days after move-out or until deposit is settled, whichever is later; outgoing tenant sees only their own past records, never the new tenant's | Locked |
