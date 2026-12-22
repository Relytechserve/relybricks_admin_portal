import { NextResponse } from "next/server";
import { requireOpsSession } from "@/lib/require-field-session";
import { isUuid, jsonError, readJson } from "@/lib/field/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type AssignBody = {
  pm_user_id?: string;
  reason?: string | null;
};

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid property id.", 400);

  const body = await readJson<AssignBody>(request);
  if (!body?.pm_user_id || !isUuid(body.pm_user_id)) {
    return jsonError("Choose a field PM to assign.", 400);
  }

  const { data: member } = await auth.session.supabase
    .from("org_members")
    .select("user_id, role, is_active")
    .eq("organization_id", auth.session.orgId)
    .eq("user_id", body.pm_user_id)
    .maybeSingle();
  if (!member?.is_active) return jsonError("That staff member is not active in this organisation.", 400);

  const now = new Date().toISOString();
  const { error: closeError } = await auth.session.supabase
    .from("property_assignments")
    .update({ ends_at: now, is_primary: false })
    .eq("customer_property_id", params.id)
    .eq("is_primary", true)
    .is("ends_at", null);
  if (closeError) return jsonError(closeError.message, 500);

  const { data: assignment, error } = await auth.session.supabase
    .from("property_assignments")
    .insert({
      organization_id: auth.session.orgId,
      customer_property_id: params.id,
      pm_user_id: body.pm_user_id,
      is_primary: true,
      starts_at: now,
      reason: body.reason || "Primary PM assignment",
    })
    .select("*")
    .single();
  if (error) return jsonError(error.message, 500);

  const { error: propertyError } = await auth.session.supabase
    .from("customer_properties")
    .update({ primary_pm_id: body.pm_user_id })
    .eq("id", params.id);
  if (propertyError) return jsonError(propertyError.message, 500);

  return NextResponse.json({ assignment }, { status: 201 });
}
