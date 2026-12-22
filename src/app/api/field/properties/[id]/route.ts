import { NextResponse } from "next/server";
import { requireFieldSession, requireOpsSession } from "@/lib/require-field-session";
import { canAccessProperty } from "@/lib/field/access";
import { OPS_MODES, type OpsMode } from "@/lib/field/constants";
import { daysVacant } from "@/lib/field/dates";
import { isUuid, jsonError, migrationHint, readJson } from "@/lib/field/http";
import { cadenceForOpsMode, syncVisitSchedule } from "@/lib/field/schedules";
import { loadFieldPropertyDetail } from "@/lib/field/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid property id.", 400);

  try {
    const detail = await loadFieldPropertyDetail(auth.session, params.id);
    if (!detail) return jsonError("Property not found.", 404);
    return NextResponse.json(detail);
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not load property.", 500);
  }
}

type PatchBody = {
  ops_mode?: string | null;
  vacant_since?: string | null;
  target_rent?: number | string | null;
  visit_cadence_months?: number | null;
  next_visit_due?: string | null;
  amenities?: unknown;
  appliances?: unknown;
  owner_preferences?: string | null;
  zone_id?: string | null;
  primary_pm_id?: string | null;
};

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid property id.", 400);

  const body = await readJson<PatchBody>(request);
  if (!body) return jsonError("Invalid request body.", 400);

  try {
    const allowed = await canAccessProperty(auth.session, params.id);
    if (!allowed) return jsonError("Property not found.", 404);

    const updates: Record<string, unknown> = {};
    if (body.ops_mode !== undefined) {
      if (body.ops_mode !== null && !(OPS_MODES as readonly string[]).includes(body.ops_mode)) {
        return jsonError("Invalid ops mode.", 400);
      }
      updates.ops_mode = body.ops_mode;
    }
    if (body.vacant_since !== undefined) updates.vacant_since = body.vacant_since || null;
    if (body.target_rent !== undefined) {
      updates.target_rent =
        body.target_rent === null || body.target_rent === "" ? null : Number(body.target_rent);
    }
    if (body.visit_cadence_months !== undefined) updates.visit_cadence_months = body.visit_cadence_months;
    if (body.next_visit_due !== undefined) updates.next_visit_due = body.next_visit_due || null;
    if (body.amenities !== undefined) updates.amenities = body.amenities ?? {};
    if (body.appliances !== undefined) updates.appliances = body.appliances ?? [];
    if (body.owner_preferences !== undefined) updates.owner_preferences = body.owner_preferences;
    if (body.zone_id !== undefined) updates.zone_id = body.zone_id || null;
    if (body.primary_pm_id !== undefined) updates.primary_pm_id = body.primary_pm_id || null;

    if (Object.keys(updates).length === 0) return jsonError("No property fields to update.", 400);

    const { data: property, error } = await auth.session.supabase
      .from("customer_properties")
      .update(updates)
      .eq("id", params.id)
      .select(
        "id, property_status, ops_mode, visit_cadence_months, next_visit_due, vacant_since, target_rent, rental_value, amenities, appliances, owner_preferences, zone_id, primary_pm_id",
      )
      .single();
    if (error) return jsonError(migrationHint(error.message), 500);

    const opsMode = (property.ops_mode as OpsMode | null) ?? null;
    await syncVisitSchedule({
      supabase: auth.session.supabase,
      orgId: auth.session.orgId,
      propertyId: params.id,
      opsMode,
      visitCadenceMonths: cadenceForOpsMode(opsMode, property.visit_cadence_months),
      nextVisitDue: property.next_visit_due,
    });

    return NextResponse.json({
      property: { ...property, days_vacant: daysVacant(property.vacant_since) },
    });
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not update property.", 500);
  }
}
