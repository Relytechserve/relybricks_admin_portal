import { NextResponse } from "next/server";
import { requireOpsSession } from "@/lib/require-field-session";
import { isUuid, jsonError, migrationHint } from "@/lib/field/http";
import { startOnboardingForProperty } from "@/lib/field/onboarding";
import { loadOwnerMap } from "@/lib/field/owners";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_request: Request, { params }: { params: { id: string } }) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid property id.", 400);

  try {
    const { data: property } = await auth.session.supabase
      .from("customer_properties")
      .select("id, customer_id")
      .eq("id", params.id)
      .maybeSingle();
    if (!property) return jsonError("Property not found.", 404);
    if (property.customer_id) {
      const owners = await loadOwnerMap(auth.session.supabase, [property.customer_id]);
      if (owners.get(property.customer_id)?.archived_at) {
        return jsonError("Archived owners are hidden from field operations.", 400);
      }
    }

    const result = await startOnboardingForProperty({
      supabase: auth.session.supabase,
      orgId: auth.session.orgId,
      propertyId: params.id,
    });
    return NextResponse.json(result, { status: result.created ? 201 : 200 });
  } catch (err) {
    return jsonError(
      err instanceof Error ? migrationHint(err.message) : "Could not start onboarding.",
      500,
    );
  }
}
