import { NextResponse } from "next/server";
import { requireOpsSession } from "@/lib/require-field-session";
import { jsonError, migrationHint, readJson } from "@/lib/field/http";
import { recordAdminActivity } from "@/lib/record-admin-activity";
import { createServiceSupabase } from "@/lib/supabase/server";
import { parseTenancyWrite, tenancyLifecyclePatch, type TenancyWriteBody } from "@/lib/tenants/payload";
import { loadTenancyList, loadTenantsDashboard } from "@/lib/tenants/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;
  try {
    const data = await loadTenantsDashboard(auth.session.supabase, auth.session.orgId);
    return NextResponse.json(data);
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not load tenants.", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;

  const parsed = parseTenancyWrite(await readJson<TenancyWriteBody>(request), {
    requireName: true,
    requireProperty: true,
  });
  if ("error" in parsed) return jsonError(parsed.error ?? "Invalid tenancy details.", 400);

  const { data: property, error: propertyError } = await auth.session.supabase
    .from("customer_properties")
    .select("id")
    .eq("id", parsed.propertyId)
    .maybeSingle();
  if (propertyError) return jsonError(migrationHint(propertyError.message), 500);
  if (!property) return jsonError("Property not found.", 404);

  const { data: openTenancy } = await auth.session.supabase
    .from("tenancies")
    .select("id, status")
    .eq("customer_property_id", parsed.propertyId)
    .neq("status", "ended")
    .limit(1)
    .maybeSingle();
  if (openTenancy) {
    return jsonError("This property already has an open tenancy. End it before adding another.", 409);
  }

  const { data: tenant, error: tenantError } = await auth.session.supabase
    .from("tenants")
    .insert({
      organization_id: auth.session.orgId,
      full_name: parsed.fullName,
      email: parsed.tenant.email,
      phone: parsed.tenant.phone,
      whatsapp: parsed.tenant.whatsapp,
    })
    .select("id")
    .single();
  if (tenantError) return jsonError(migrationHint(tenantError.message), 500);

  const lifecycle = tenancyLifecyclePatch({
    nextStatus: parsed.tenancy.status,
    depositSettledAt: parsed.tenancy.deposit_settled_at,
  });

  const { data: tenancy, error: tenancyError } = await auth.session.supabase
    .from("tenancies")
    .insert({
      organization_id: auth.session.orgId,
      customer_property_id: parsed.propertyId,
      tenant_id: tenant.id,
      start_date: parsed.tenancy.start_date,
      end_date: parsed.tenancy.end_date,
      move_in_date: parsed.tenancy.move_in_date,
      key_handover_date: parsed.tenancy.key_handover_date,
      rent_amount: parsed.tenancy.rent_amount,
      rent_due_day: parsed.tenancy.rent_due_day,
      deposit_amount: parsed.tenancy.deposit_amount,
      lock_in_months: parsed.tenancy.lock_in_months,
      notice_months: parsed.tenancy.notice_months,
      ...lifecycle,
    })
    .select("id")
    .single();
  if (tenancyError) return jsonError(migrationHint(tenancyError.message), 500);

  const admin = createServiceSupabase() ?? auth.session.supabase;
  await recordAdminActivity(admin, {
    actor_user_id: auth.session.user.id,
    actor_email: auth.session.email,
    action: "tenancy.created",
    resource_type: "tenancy",
    resource_id: tenancy.id,
    summary: `${auth.session.displayName} added tenant ${parsed.fullName}`,
  });

  const rows = await loadTenancyList(auth.session.supabase, auth.session.orgId);
  return NextResponse.json({ tenancy_id: tenancy.id, tenant_id: tenant.id, tenancies: rows });
}
