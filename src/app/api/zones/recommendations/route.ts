import { NextResponse } from "next/server";
import { requireOpsSession } from "@/lib/require-field-session";
import { jsonError, migrationHint } from "@/lib/field/http";
import { loadOwnerMap } from "@/lib/field/owners";
import { loadOrgZones } from "@/lib/zones/apply";
import { missingStarterZones, recommendZone } from "@/lib/zones/recommender";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;

  const includeAssigned = new URL(request.url).searchParams.get("includeAssigned") === "1";

  try {
    const existingZones = await loadOrgZones(auth.session.supabase, auth.session.orgId);
    let propertyQuery = auth.session.supabase
      .from("customer_properties")
      .select("id, customer_id, full_address, area, city, zone_id");
    if (!includeAssigned) propertyQuery = propertyQuery.is("zone_id", null);

    const { data: properties, error } = await propertyQuery;
    if (error) return jsonError(migrationHint(error.message), 500);

    const owners = await loadOwnerMap(
      auth.session.supabase,
      (properties ?? []).map((row) => row.customer_id).filter(Boolean),
      { slim: true },
    );

    const zoneNameById = new Map(existingZones.map((zone) => [zone.id, zone.name]));
    const recommendations = (properties ?? [])
      .filter((property) => {
        const owner = property.customer_id ? owners.get(property.customer_id) : null;
        return !owner?.archived_at;
      })
      .map((property) => {
        const suggestion = recommendZone(property, existingZones);
        const owner = property.customer_id ? owners.get(property.customer_id) : null;
        return {
          propertyId: property.id,
          customerName: owner?.name ?? null,
          fullAddress: property.full_address,
          area: property.area,
          city: property.city,
          currentZoneId: property.zone_id,
          currentZoneName: property.zone_id ? zoneNameById.get(property.zone_id) ?? null : null,
          ...suggestion,
        };
      });

    const summary = {
      total: recommendations.length,
      high: recommendations.filter((row) => row.confidence === "high").length,
      medium: recommendations.filter((row) => row.confidence === "medium").length,
      needsReview: recommendations.filter((row) => row.confidence === "needs_review").length,
    };

    return NextResponse.json({
      starterZonesMissing: missingStarterZones(existingZones),
      existingZones,
      summary,
      recommendations,
    });
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not load zone recommendations.", 500);
  }
}
