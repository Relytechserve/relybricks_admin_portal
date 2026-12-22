import { NextResponse } from "next/server";
import { requireOpsSession } from "@/lib/require-field-session";
import { jsonError, migrationHint, readJson } from "@/lib/field/http";
import { recordAdminActivity } from "@/lib/record-admin-activity";
import { createServiceSupabase } from "@/lib/supabase/server";
import { applyZoneAssignments, type ZoneAssignmentInput } from "@/lib/zones/apply";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ApplyBody = {
  seedStarterZones?: boolean;
  assignments?: ZoneAssignmentInput[];
};

export async function POST(request: Request) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;

  const body = await readJson<ApplyBody>(request);
  if (!body) return jsonError("Invalid request body.", 400);

  const assignments = Array.isArray(body.assignments) ? body.assignments : [];
  const seedStarterZones = body.seedStarterZones === true;
  if (!seedStarterZones && assignments.length === 0) {
    return jsonError("Select at least one property or create the starter zones.", 400);
  }

  try {
    const result = await applyZoneAssignments({
      supabase: auth.session.supabase,
      orgId: auth.session.orgId,
      seedStarterZones,
      assignments,
    });

    const admin = createServiceSupabase();
    if (admin) {
      await recordAdminActivity(admin, {
        actor_user_id: auth.session.user.id,
        actor_email: auth.session.email,
        action: "zones.recommendations_applied",
        resource_type: "zone",
        resource_id: auth.session.orgId,
        summary: `Applied recommended zoning to ${result.updated} propert${result.updated === 1 ? "y" : "ies"}${
          result.createdZones.length
            ? `; created ${result.createdZones.length} starter zone${result.createdZones.length === 1 ? "" : "s"}`
            : ""
        }.`,
      });
    }

    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not apply zone recommendations.", 500);
  }
}
