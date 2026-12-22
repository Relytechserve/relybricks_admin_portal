import { NextResponse } from "next/server";
import { requireOpsSession } from "@/lib/require-field-session";
import { isUuid, jsonError, migrationHint, readJson } from "@/lib/field/http";
import { recordAdminActivity } from "@/lib/record-admin-activity";
import { createServiceSupabase } from "@/lib/supabase/server";
import { propertyAddressLine } from "@/lib/field/property-label";
import { buildRentReceiptPdf } from "@/lib/tenants/receipt-pdf";
import { loadRentQueue, RENT_PROOFS_BUCKET } from "@/lib/tenants/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type PatchBody = {
  action?: "verify" | "reject";
  reason?: string | null;
};

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid rent confirmation id.", 400);

  const body = await readJson<PatchBody>(request);
  if (body?.action !== "verify" && body?.action !== "reject") {
    return jsonError("Use action 'verify' or 'reject'.", 400);
  }

  const admin = createServiceSupabase() ?? auth.session.supabase;
  const { data: confirmation, error } = await admin
    .from("rent_confirmations")
    .select("id, organization_id, tenancy_id, period_month, amount, utr_reference, status")
    .eq("id", params.id)
    .eq("organization_id", auth.session.orgId)
    .maybeSingle();
  if (error) return jsonError(migrationHint(error.message), 500);
  if (!confirmation) return jsonError("Rent confirmation not found.", 404);

  if (body.action === "reject") {
    const { error: updateError } = await admin
      .from("rent_confirmations")
      .update({
        status: "rejected",
        owner_visible: false,
        verified_by: auth.session.user.id,
        verified_at: new Date().toISOString(),
      })
      .eq("id", confirmation.id);
    if (updateError) return jsonError(updateError.message, 500);

    const reason = (body.reason ?? "").trim();
    await recordAdminActivity(admin, {
      actor_user_id: auth.session.user.id,
      actor_email: auth.session.email,
      action: "rent.rejected",
      resource_type: "rent_confirmation",
      resource_id: confirmation.id,
      summary: reason
        ? `${auth.session.displayName} rejected rent proof and asked for a re-upload: ${reason}`
        : `${auth.session.displayName} rejected rent proof and asked for a re-upload`,
    });

    const rentQueue = await loadRentQueue(admin, auth.session.orgId, { status: "all" });
    return NextResponse.json({ success: true, rentQueue });
  }

  const { data: tenancy } = await admin
    .from("tenancies")
    .select("id, tenant_id, customer_property_id, rent_due_day")
    .eq("id", confirmation.tenancy_id)
    .maybeSingle();
  if (!tenancy) return jsonError("Tenancy not found for this rent confirmation.", 404);

  const [{ data: tenant }, { data: property }] = await Promise.all([
    admin.from("tenants").select("full_name").eq("id", tenancy.tenant_id).maybeSingle(),
    admin
      .from("customer_properties")
      .select("full_address, city, area, customer_id")
      .eq("id", tenancy.customer_property_id)
      .maybeSingle(),
  ]);
  const { data: owner } = property?.customer_id
    ? await admin.from("customers").select("name").eq("id", property.customer_id).maybeSingle()
    : { data: null };

  const verifiedAt = new Date().toISOString();
  const receiptPath = `${confirmation.tenancy_id}/receipt-${confirmation.period_month}.pdf`;
  const pdf = await buildRentReceiptPdf({
    tenantName: tenant?.full_name ?? "Tenant",
    ownerName: owner?.name ?? "Owner",
    propertyAddress: propertyAddressLine({
      full_address: property?.full_address,
      city: property?.city,
      area: property?.area,
    }),
    periodMonth: confirmation.period_month,
    amount: confirmation.amount == null ? null : Number(confirmation.amount),
    utrReference: confirmation.utr_reference,
    verifiedAt,
    rentDueDay: tenancy.rent_due_day,
  });

  const { error: uploadError } = await admin.storage
    .from(RENT_PROOFS_BUCKET)
    .upload(receiptPath, pdf, { contentType: "application/pdf", upsert: true });
  if (uploadError) return jsonError(`Could not store the receipt: ${uploadError.message}`, 500);

  const { error: updateError } = await admin
    .from("rent_confirmations")
    .update({
      status: "verified",
      verified_by: auth.session.user.id,
      verified_at: verifiedAt,
      owner_visible: true,
      receipt_path: receiptPath,
    })
    .eq("id", confirmation.id);
  if (updateError) return jsonError(updateError.message, 500);

  await recordAdminActivity(admin, {
    actor_user_id: auth.session.user.id,
    actor_email: auth.session.email,
    action: "rent.verified",
    resource_type: "rent_confirmation",
    resource_id: confirmation.id,
    summary: `${auth.session.displayName} verified rent for ${tenant?.full_name ?? "tenant"} (${confirmation.period_month})`,
  });

  const rentQueue = await loadRentQueue(admin, auth.session.orgId, { status: "all" });
  return NextResponse.json({ success: true, receipt_path: receiptPath, rentQueue });
}
