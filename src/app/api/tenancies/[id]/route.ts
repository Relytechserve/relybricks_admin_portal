import { NextResponse } from "next/server";
import { requireOpsSession } from "@/lib/require-field-session";
import { isUuid, jsonError, migrationHint, readJson } from "@/lib/field/http";
import { recordAdminActivity } from "@/lib/record-admin-activity";
import { createServiceSupabase } from "@/lib/supabase/server";
import { parseTenancyWrite, tenancyLifecyclePatch, type TenancyWriteBody } from "@/lib/tenants/payload";
import { loadPropertyDocuments, loadTenancyList } from "@/lib/tenants/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: { id: string } }) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid tenancy id.", 400);

  const { data: tenancy, error } = await auth.session.supabase
    .from("tenancies")
    .select("id, customer_property_id")
    .eq("id", params.id)
    .eq("organization_id", auth.session.orgId)
    .maybeSingle();
  if (error) return jsonError(migrationHint(error.message), 500);
  if (!tenancy) return jsonError("Tenancy not found.", 404);

  try {
    const documents = await loadPropertyDocuments(auth.session.supabase, tenancy.customer_property_id);
    return NextResponse.json({ documents });
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not load documents.", 500);
  }
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid tenancy id.", 400);

  const body = await readJson<TenancyWriteBody>(request);
  const parsed = parseTenancyWrite(body);
  if ("error" in parsed) return jsonError(parsed.error ?? "Invalid tenancy details.", 400);

  const { data: existing, error: existingError } = await auth.session.supabase
    .from("tenancies")
    .select("id, tenant_id, customer_property_id, status, ended_at")
    .eq("id", params.id)
    .eq("organization_id", auth.session.orgId)
    .maybeSingle();
  if (existingError) return jsonError(migrationHint(existingError.message), 500);
  if (!existing) return jsonError("Tenancy not found.", 404);

  const tenantPatch: Record<string, string | null> = {
    email: parsed.tenant.email,
    phone: parsed.tenant.phone,
    whatsapp: parsed.tenant.whatsapp,
  };
  if (parsed.fullName) tenantPatch.full_name = parsed.fullName;
  const { error: tenantError } = await auth.session.supabase
    .from("tenants")
    .update(tenantPatch)
    .eq("id", existing.tenant_id);
  if (tenantError) return jsonError(migrationHint(tenantError.message), 500);

  const nextStatus = body?.status ? parsed.tenancy.status : (existing.status as typeof parsed.tenancy.status);
  const lifecycle = tenancyLifecyclePatch({
    nextStatus,
    previousStatus: existing.status,
    previousEndedAt: existing.ended_at,
    depositSettledAt: parsed.tenancy.deposit_settled_at,
  });

  const { error: tenancyError } = await auth.session.supabase
    .from("tenancies")
    .update({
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
    .eq("id", existing.id);
  if (tenancyError) return jsonError(migrationHint(tenancyError.message), 500);

  const admin = createServiceSupabase() ?? auth.session.supabase;
  await recordAdminActivity(admin, {
    actor_user_id: auth.session.user.id,
    actor_email: auth.session.email,
    action: "tenancy.updated",
    resource_type: "tenancy",
    resource_id: existing.id,
    summary: `${auth.session.displayName} updated tenancy ${existing.id}`,
  });

  const rows = await loadTenancyList(auth.session.supabase, auth.session.orgId);
  return NextResponse.json({ tenancies: rows });
}
