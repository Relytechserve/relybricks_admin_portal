import { NextResponse } from "next/server";
import { requireOpsSession } from "@/lib/require-field-session";
import { isUuid, jsonError, migrationHint, readJson } from "@/lib/field/http";
import { recordAdminActivity } from "@/lib/record-admin-activity";
import { createServiceSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type VisibilityBody = {
  visible_to_owner?: boolean;
  visible_to_tenant?: boolean;
  tenancy_id?: string | null;
};

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid document id.", 400);

  const body = await readJson<VisibilityBody>(request);
  if (!body || (typeof body.visible_to_owner !== "boolean" && typeof body.visible_to_tenant !== "boolean")) {
    return jsonError("Provide visible_to_owner and/or visible_to_tenant.", 400);
  }

  const { data: document, error } = await auth.session.supabase
    .from("property_documents")
    .select("id, customer_property_id, file_name, visible_to_owner, visible_to_tenant, tenancy_id")
    .eq("id", params.id)
    .maybeSingle();
  if (error) return jsonError(migrationHint(error.message), 500);
  if (!document) return jsonError("Document not found.", 404);

  let tenancyId = document.tenancy_id as string | null;
  if (body.tenancy_id !== undefined) {
    if (body.tenancy_id && !isUuid(body.tenancy_id)) return jsonError("Invalid tenancy id.", 400);
    tenancyId = body.tenancy_id;
  } else if (body.visible_to_tenant === true && !tenancyId) {
    const { data: tenancy } = await auth.session.supabase
      .from("tenancies")
      .select("id")
      .eq("customer_property_id", document.customer_property_id)
      .neq("status", "ended")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    tenancyId = tenancy?.id ?? null;
  }

  const patch = {
    visible_to_owner:
      typeof body.visible_to_owner === "boolean" ? body.visible_to_owner : document.visible_to_owner,
    visible_to_tenant:
      typeof body.visible_to_tenant === "boolean" ? body.visible_to_tenant : document.visible_to_tenant,
    tenancy_id: tenancyId,
  };

  const { data: updated, error: updateError } = await auth.session.supabase
    .from("property_documents")
    .update(patch)
    .eq("id", document.id)
    .select(
      "id, customer_property_id, file_name, storage_path, file_size, content_type, created_at, visible_to_owner, visible_to_tenant, tenancy_id, category",
    )
    .single();
  if (updateError) return jsonError(migrationHint(updateError.message), 500);

  const admin = createServiceSupabase() ?? auth.session.supabase;
  await recordAdminActivity(admin, {
    actor_user_id: auth.session.user.id,
    actor_email: auth.session.email,
    action: "document.visibility_updated",
    resource_type: "property_document",
    resource_id: document.id,
    summary: `${auth.session.displayName} updated sharing for "${document.file_name}" (owner: ${patch.visible_to_owner ? "yes" : "no"}, tenant: ${patch.visible_to_tenant ? "yes" : "no"})`,
  });

  return NextResponse.json({ document: updated });
}
