import { NextResponse } from "next/server";
import { requireOpsSession } from "@/lib/require-field-session";
import { canAccessProperty } from "@/lib/field/access";
import { isUuid, jsonError, migrationHint, readJson } from "@/lib/field/http";
import { canWriteTenantContact, loadActiveTenant } from "@/lib/field/tenants";
import { createServiceSupabase } from "@/lib/supabase/server";
import { recordAdminActivity } from "@/lib/record-admin-activity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type TenantBody = {
  full_name?: string;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  rent_amount?: number | string | null;
};

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid property id.", 400);
  if (!canWriteTenantContact(auth.session)) {
    return jsonError("Only ops can add or update tenant contact details.", 403);
  }

  const body = await readJson<TenantBody>(request);
  const fullName = (body?.full_name ?? "").trim();
  if (!fullName) return jsonError("Tenant name is required.", 400);

  try {
    const allowed = await canAccessProperty(auth.session, params.id);
    if (!allowed) return jsonError("Property not found.", 404);

    const existing = await loadActiveTenant(auth.session.supabase, params.id);
    let tenantId = existing?.tenant_id ?? null;
    let tenancyId = existing?.tenancy_id ?? null;

    if (tenantId) {
      const { error } = await auth.session.supabase
        .from("tenants")
        .update({
          full_name: fullName,
          phone: body?.phone?.trim() || null,
          whatsapp: body?.whatsapp?.trim() || null,
          email: body?.email?.trim() || null,
        })
        .eq("id", tenantId);
      if (error) return jsonError(migrationHint(error.message), 500);
    } else {
      const { data: tenant, error } = await auth.session.supabase
        .from("tenants")
        .insert({
          organization_id: auth.session.orgId,
          full_name: fullName,
          phone: body?.phone?.trim() || null,
          whatsapp: body?.whatsapp?.trim() || null,
          email: body?.email?.trim() || null,
        })
        .select("id")
        .single();
      if (error) return jsonError(migrationHint(error.message), 500);
      tenantId = tenant.id;
    }

    const rent =
      body?.rent_amount === null || body?.rent_amount === undefined || body?.rent_amount === ""
        ? null
        : Number(body.rent_amount);

    if (tenancyId) {
      const { error } = await auth.session.supabase
        .from("tenancies")
        .update({
          start_date: body?.start_date || null,
          end_date: body?.end_date || null,
          rent_amount: rent,
          status: "active",
        })
        .eq("id", tenancyId);
      if (error) return jsonError(migrationHint(error.message), 500);
    } else {
      const { data: tenancy, error } = await auth.session.supabase
        .from("tenancies")
        .insert({
          organization_id: auth.session.orgId,
          customer_property_id: params.id,
          tenant_id: tenantId,
          start_date: body?.start_date || null,
          end_date: body?.end_date || null,
          rent_amount: rent,
          status: "active",
        })
        .select("id")
        .single();
      if (error) return jsonError(migrationHint(error.message), 500);
      tenancyId = tenancy.id;
    }

    const admin = createServiceSupabase() ?? auth.session.supabase;
    await recordAdminActivity(admin, {
      actor_user_id: auth.session.user.id,
      actor_email: auth.session.email,
      action: existing ? "tenant_updated" : "tenant_created",
      resource_type: "tenancy",
      resource_id: tenancyId,
      summary: `${auth.session.displayName} ${existing ? "updated" : "added"} tenant ${fullName} on property ${params.id}`,
    });

    const tenant = await loadActiveTenant(auth.session.supabase, params.id);
    return NextResponse.json({ tenant });
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not save tenant.", 500);
  }
}
