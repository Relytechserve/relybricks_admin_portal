import { NextResponse } from "next/server";
import { publicSessionPayload, requireFieldSession } from "@/lib/require-field-session";
import { assignedPropertyIds } from "@/lib/field/access";
import { jsonError, migrationHint } from "@/lib/field/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  try {
    const propertyIds = session.isOps ? [] : await assignedPropertyIds(session);
    let zoneQuery = session.supabase
      .from("customer_properties")
      .select("zone_id")
      .not("zone_id", "is", null);

    if (!session.isOps) {
      if (propertyIds.length === 0) {
        zoneQuery = zoneQuery.eq("primary_pm_id", session.user.id);
      } else {
        zoneQuery = zoneQuery.or(
          `id.in.(${propertyIds.join(",")}),primary_pm_id.eq.${session.user.id}`,
        );
      }
    }

    const { data: propertyZones, error: zoneError } = await zoneQuery;
    if (zoneError) return jsonError(migrationHint(zoneError.message), 500);

    const zoneIds = Array.from(
      new Set((propertyZones ?? []).map((row) => row.zone_id).filter(Boolean)),
    ) as string[];

    let zones: { id: string; name: string; localities: string[] }[] = [];
    if (zoneIds.length > 0) {
      const { data, error } = await session.supabase
        .from("zones")
        .select("id, name, localities")
        .eq("organization_id", session.orgId)
        .in("id", zoneIds)
        .order("name");
      if (error) return jsonError(error.message, 500);
      zones = data ?? [];
    } else if (session.isOps) {
      const { data, error } = await session.supabase
        .from("zones")
        .select("id, name, localities")
        .eq("organization_id", session.orgId)
        .order("name");
      if (error) return jsonError(error.message, 500);
      zones = data ?? [];
    }

    return NextResponse.json({
      ...publicSessionPayload(session),
      zones,
    });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Could not load profile.", 500);
  }
}
