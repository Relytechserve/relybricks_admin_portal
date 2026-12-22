import { NextResponse } from "next/server";
import { requireOpsSession } from "@/lib/require-field-session";
import { isUuid, jsonError } from "@/lib/field/http";
import { loadOwnerMap } from "@/lib/field/owners";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function localityMatch(property: { area?: string | null; city?: string | null }, localities: string[]) {
  const haystack = [property.area, property.city].filter(Boolean).map((value) => String(value).toLowerCase());
  return localities.some((locality) => {
    const needle = locality.trim().toLowerCase();
    return needle && haystack.some((value) => value.includes(needle) || needle.includes(value));
  });
}

export async function POST(_request: Request, { params }: { params: { id: string } }) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid zone id.", 400);

  const { data: zone, error } = await auth.session.supabase
    .from("zones")
    .select("id, localities")
    .eq("id", params.id)
    .eq("organization_id", auth.session.orgId)
    .maybeSingle();
  if (error) return jsonError(error.message, 500);
  if (!zone) return jsonError("Zone not found.", 404);

  const { data: properties } = await auth.session.supabase
    .from("customer_properties")
    .select("id, customer_id, area, city");
  const owners = await loadOwnerMap(
    auth.session.supabase,
    (properties ?? []).map((row) => row.customer_id).filter(Boolean),
  );
  const matching = (properties ?? []).filter((property) => {
    const owner = property.customer_id ? owners.get(property.customer_id) : null;
    return !owner?.archived_at && localityMatch(property, zone.localities ?? []);
  });

  if (matching.length === 0) return NextResponse.json({ updated: 0 });

  const { error: updateError } = await auth.session.supabase
    .from("customer_properties")
    .update({ zone_id: zone.id })
    .in(
      "id",
      matching.map((row) => row.id),
    );
  if (updateError) return jsonError(updateError.message, 500);
  return NextResponse.json({ updated: matching.length });
}
