import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { assignedPropertyIds } from "@/lib/field/access";
import { daysVacant } from "@/lib/field/dates";
import { PROPERTY_SUMMARY_SELECT } from "@/lib/field/enrich";
import { jsonError, migrationHint } from "@/lib/field/http";
import { loadOwnerMap } from "@/lib/field/owners";
import { loadKeyMap } from "@/lib/field/enrich";
import { OPEN_TASK_STATUSES } from "@/lib/field/constants";
import { loadActiveTenantMap } from "@/lib/field/tenants";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
  const needsMode = url.searchParams.get("needs_mode") === "1";

  try {
    let query = session.supabase
      .from("customer_properties")
      .select(`${PROPERTY_SUMMARY_SELECT}, amenities, appliances, owner_preferences`)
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

    const owners = await loadOwnerMap(
      session.supabase,
      (data ?? []).map((row) => row.customer_id).filter(Boolean),
    );
    const keys = await loadKeyMap(
      session.supabase,
      (data ?? []).map((row) => row.id),
    );
    let tenants = new Map<string, { full_name: string }>();
    try {
      tenants = await loadActiveTenantMap(
        session.supabase,
        (data ?? []).map((row) => row.id),
      );
    } catch {
      tenants = new Map();
    }

    const propertyIds = (data ?? []).map((row) => row.id);
    const openCounts = new Map<string, number>();
    if (propertyIds.length > 0) {
      const { data: openTasks } = await session.supabase
        .from("tasks")
        .select("customer_property_id")
        .in("customer_property_id", propertyIds)
        .in("status", OPEN_TASK_STATUSES);
      for (const task of openTasks ?? []) {
        if (!task.customer_property_id) continue;
        openCounts.set(task.customer_property_id, (openCounts.get(task.customer_property_id) ?? 0) + 1);
      }
    }

    const { data: staff } = await session.supabase
      .from("org_members")
      .select("user_id, display_name")
      .eq("organization_id", session.orgId);
    const staffNames = new Map((staff ?? []).map((row) => [row.user_id, row.display_name]));

    let properties = (data ?? [])
      .map((row) => {
        const owner = row.customer_id ? owners.get(row.customer_id) ?? null : null;
        return {
          ...row,
          days_vacant: daysVacant(row.vacant_since),
          owner,
          owner_name: owner?.name ?? null,
          tenant_name: tenants.get(row.id)?.full_name ?? null,
          tenant: tenants.get(row.id) ?? null,
          keys: keys.get(row.id) ?? null,
          primary_pm_name: row.primary_pm_id ? staffNames.get(row.primary_pm_id) ?? null : null,
          open_task_count: openCounts.get(row.id) ?? 0,
          display_rent: row.target_rent ?? row.rental_value ?? null,
          needs_mode: row.property_status === "Vacant" && !row.ops_mode,
        };
      })
      .filter((row) => !row.owner?.archived_at);

    if (needsMode) properties = properties.filter((row) => row.needs_mode);
    if (q) {
      properties = properties.filter((row) =>
        [row.full_address, row.city, row.area, row.property_bhk, row.owner_name, row.tenant_name]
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
      needsModeCount: properties.filter((row) => row.needs_mode).length,
    });
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not load properties.", 500);
  }
}
