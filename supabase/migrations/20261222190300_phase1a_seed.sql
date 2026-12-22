-- Phase 1a idempotent seed: Relybricks org (also inserted in foundations),
-- default approval_settings, core workflow templates + items.
-- Does NOT insert org_members user UUIDs. See docs/specs/phase1a-rollout-and-test-checklist.md.

insert into public.organizations (name, slug, display_name, primary_color, settings)
values (
  'Relybricks Property Management',
  'relybricks',
  'Relybricks',
  '#0f172a',
  '{}'::jsonb
)
on conflict (slug) do nothing;

-- D5 / D8: every approval type requires a recorded decision in MVP.
insert into public.approval_settings (organization_id, approval_type, auto_approve, threshold_amount)
select o.id, t.approval_type, false, null
from public.organizations o
cross join (
  values
    ('agreed_rent'),
    ('agreement'),
    ('viewing_owner_update'),
    ('repair_quote'),
    ('repair_advance'),
    ('tenant_selection')
) as t(approval_type)
where o.slug = 'relybricks'
on conflict (organization_id, approval_type) do nothing;

-- Core workflow templates (version 1).
insert into public.workflow_templates (organization_id, name, stage_key, version, is_active)
select o.id, v.name, v.stage_key, 1, true
from public.organizations o
cross join (
  values
    ('Onboarding', 'onboarding'),
    ('Marketing / listing', 'marketing'),
    ('Viewing', 'viewing'),
    ('Background checks', 'background_checks'),
    ('Agreement', 'agreement'),
    ('Key handover', 'key_handover'),
    ('Quarterly inspection', 'inspection_quarterly'),
    ('Vacant care-only inspection', 'inspection_vacant'),
    ('Move-out', 'move_out')
) as v(name, stage_key)
where o.slug = 'relybricks'
on conflict (organization_id, stage_key, version) do nothing;

-- Template items. reuse_source tags implement "capture once, reuse everywhere".
insert into public.workflow_template_items (
  organization_id, template_id, position, label, item_type, is_blocker, reuse_source
)
select wt.organization_id, wt.id, i.position, i.label, i.item_type, i.is_blocker, i.reuse_source
from public.workflow_templates wt
join public.organizations o on o.id = wt.organization_id and o.slug = 'relybricks'
join (
  values
    -- onboarding
    ('onboarding', 1, 'Capture property address, BHK, furnishing and sqft', 'check', true, 'property.identity'),
    ('onboarding', 2, 'Capture amenities', 'check', true, 'property.amenities'),
    ('onboarding', 3, 'Capture appliances and inventory', 'check', false, 'property.appliances'),
    ('onboarding', 4, 'Record key copies and current holder', 'check', true, 'property.keys'),
    ('onboarding', 5, 'Record owner preferences', 'text', false, 'property.owner_preferences'),
    ('onboarding', 6, 'Record target rent', 'number', true, 'property.target_rent'),
    ('onboarding', 7, 'Upload owner KYC to ops-internal', 'document', true, null),
    -- marketing
    ('marketing', 1, 'Dress-up / photography complete', 'photo', true, null),
    ('marketing', 2, 'Confirm listing rent from target rent', 'number', true, 'property.target_rent'),
    ('marketing', 3, 'Reuse amenities on listing checklist', 'check', true, 'property.amenities'),
    ('marketing', 4, 'Publish portal listing URL', 'text', true, null),
    ('marketing', 5, 'Mark listing visible to owner', 'check', false, null),
    -- viewing
    ('viewing', 1, 'Confirm prospect consent to contact', 'check', true, null),
    ('viewing', 2, 'Log viewing slot and assigned PM', 'check', true, null),
    ('viewing', 3, 'Record outcome and internal notes', 'text', true, null),
    ('viewing', 4, 'Draft owner-visible viewing update', 'text', false, null),
    ('viewing', 5, 'Submit owner update for approval', 'check', true, null),
    -- background checks
    ('background_checks', 1, 'Collect tenant KYC into ops-internal', 'document', true, null),
    ('background_checks', 2, 'Complete BGV and store report internally', 'document', true, null),
    ('background_checks', 3, 'Record background strength on pipeline', 'text', false, null),
    -- agreement
    ('agreement', 1, 'Prefill annexure from property master', 'check', true, 'property.amenities'),
    ('agreement', 2, 'Upload draft agreement v1', 'document', true, null),
    ('agreement', 3, 'Record amendments as later versions', 'check', false, null),
    ('agreement', 4, 'Obtain agreement approval', 'check', true, null),
    ('agreement', 5, 'Record signatures: Relybricks, tenant, owner', 'check', true, null),
    -- key handover
    ('key_handover', 1, 'Confirm tenant and move-in date', 'check', true, null),
    ('key_handover', 2, 'Hand keys to tenant and log custody', 'check', true, 'property.keys'),
    ('key_handover', 3, 'Capture move-in photos', 'photo', true, null),
    ('key_handover', 4, 'Send tenant invite (Phase 2a)', 'check', false, null),
    -- quarterly inspection
    ('inspection_quarterly', 1, 'Main door and locks', 'check', true, null),
    ('inspection_quarterly', 2, 'Electrical / meter reading', 'check', true, null),
    ('inspection_quarterly', 3, 'Plumbing / leakage', 'check', true, null),
    ('inspection_quarterly', 4, 'Amenities present', 'check', true, 'property.amenities'),
    ('inspection_quarterly', 5, 'Upload visit photos', 'photo', true, null),
    ('inspection_quarterly', 6, 'Owner-visible summary', 'text', false, null),
    -- vacant care-only
    ('inspection_vacant', 1, 'Property secure and locked', 'check', true, null),
    ('inspection_vacant', 2, 'Utilities / leakage check', 'check', true, null),
    ('inspection_vacant', 3, 'Amenities present', 'check', false, 'property.amenities'),
    ('inspection_vacant', 4, 'Upload vacant-care photos', 'photo', true, null),
    -- move-out
    ('move_out', 1, 'Notice / end date confirmed', 'check', true, null),
    ('move_out', 2, 'Move-out inspection photos', 'photo', true, null),
    ('move_out', 3, 'Keys returned and custody updated', 'check', true, 'property.keys'),
    ('move_out', 4, 'Deposit settlement recorded (D10)', 'check', true, null),
    ('move_out', 5, 'Set tenancy ended_at; read-only window starts', 'check', true, null)
) as i(stage_key, position, label, item_type, is_blocker, reuse_source)
  on i.stage_key = wt.stage_key
where wt.version = 1
on conflict (template_id, position) do nothing;

-- ---------------------------------------------------------------------------
-- Post-apply: assign staff roles. Do NOT invent UUIDs in this migration.
-- Run the lookup, then insert memberships for the existing admin auth.users.
--
--   select u.id, u.email, p.role
--   from auth.users u
--   join public.profiles p on p.user_id = u.id
--   where p.role = 'admin'
--   order by u.email;
--
--   insert into public.org_members (organization_id, user_id, role, display_name, is_active)
--   select o.id, u.id, 'org_admin', 'Prasanth', true
--   from public.organizations o
--   join auth.users u on u.email = '<prasanth-admin-email>'
--   where o.slug = 'relybricks'
--   on conflict (organization_id, user_id) do update
--     set role = excluded.role, is_active = true, display_name = excluded.display_name;
--
-- Repeat for ops_manager (Sachith) and field_pm (Abdul and other field staff).
-- Until a given admin has any org_members row (active or inactive), helper
-- fallback treats profiles.role = 'admin' as org_admin of Relybricks so the
-- existing admin portal and document access are not locked out. Deactivating
-- a membership must not restore that fallback.
-- ---------------------------------------------------------------------------
