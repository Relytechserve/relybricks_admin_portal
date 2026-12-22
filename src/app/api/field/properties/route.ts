import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { assignedPropertyIds } from "@/lib/field/access";
import { daysVacant } from "@/lib/field/dates";
import { PROPERTY_SUMMARY_SELECT } from "@/lib/field/enrich";
import { jsonError, migrationHint } from "@/lib/field/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();

  try {
    let query = session.supabase
      .from("customer_properties")
      .select(`${PROPERTY_SUMMARY_SELECT}, customer_id, target_rent, amenities, appliances, owner_preferences`)
      .order("full_address", { ascending: true });

    if (session.isFieldPm) {
      const ids = await assignedPropertyIds(session);
      if (ids.length === 0) {
        query = query.eq("primary_pm_id", session.user.id);
      } else {
        query = query.or(`id.in.(${ids.join(",")}),primary_pm_id.eq.${session.user.id}`);
      }
    }

    const { data, error } = await query;
    if (error) return jsonError(migrationHint(error.message), 500);

    let properties = (data ?? []).map((row) => ({
      ...row,
      days_vacant: daysVacant(row.vacant_since),
    }));
    if (q) {
      properties = properties.filter((row) =>
        [row.full_address, row.city, row.area, row.property_bhk]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(q)),
      );
    }

    const { count: zoneCount } = await session.supabase
      .from("zones")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", session.orgId);

    return NextResponse.json({
      properties,
      zoneCount: zoneCount ?? 0,
    });
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not load properties.", 500);
  }
}
