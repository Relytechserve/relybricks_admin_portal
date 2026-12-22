import { NextResponse } from "next/server";
import { requireFieldSession, requireOpsSession } from "@/lib/require-field-session";
import { jsonError, readJson } from "@/lib/field/http";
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

export async function GET() {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.session.supabase
    .from("zones")
    .select("id, name, description, localities, created_at, updated_at")
    .eq("organization_id", auth.session.orgId)
    .order("name");
  if (error) return jsonError(error.message, 500);

  const { data: properties } = await auth.session.supabase
    .from("customer_properties")
    .select("id, customer_id, area, city, zone_id");
  const owners = await loadOwnerMap(
    auth.session.supabase,
    (properties ?? []).map((row) => row.customer_id).filter(Boolean),
  );
  const active = (properties ?? []).filter((row) => {
    const owner = row.customer_id ? owners.get(row.customer_id) : null;
    return !owner?.archived_at;
  });

  return NextResponse.json({
    zones: (data ?? []).map((zone) => ({
      ...zone,
      matching_property_count: active.filter((property) =>
        localityMatch(property, zone.localities ?? []),
      ).length,
    })),
  });
}

type ZoneBody = {
  name?: string;
  description?: string | null;
  localities?: string[] | string;
};

function parseLocalities(value: string[] | string | undefined): string[] {
  if (Array.isArray(value)) return value.map((item) => item.trim()).filter(Boolean);
  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

export async function POST(request: Request) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;
  const body = await readJson<ZoneBody>(request);
  const name = (body?.name ?? "").trim();
  if (!name) return jsonError("Zone name is required.", 400);

  const { data, error } = await auth.session.supabase
    .from("zones")
    .insert({
      organization_id: auth.session.orgId,
      name,
      description: body?.description || null,
      localities: parseLocalities(body?.localities),
    })
    .select("*")
    .single();
  if (error) return jsonError(error.message, 500);
  return NextResponse.json({ zone: data }, { status: 201 });
}
