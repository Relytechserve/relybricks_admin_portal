import { NextResponse } from "next/server";
import { requireOpsSession } from "@/lib/require-field-session";
import { isUuid, jsonError, readJson } from "@/lib/field/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ZoneBody = {
  name?: string;
  description?: string | null;
  localities?: string[] | string;
};

function parseLocalities(value: string[] | string | undefined): string[] | undefined {
  if (value === undefined) return undefined;
  if (Array.isArray(value)) return value.map((item) => item.trim()).filter(Boolean);
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid zone id.", 400);

  const body = await readJson<ZoneBody>(request);
  if (!body) return jsonError("Invalid request body.", 400);

  const updates: Record<string, unknown> = {};
  if (body.name !== undefined) {
    const name = body.name.trim();
    if (!name) return jsonError("Zone name is required.", 400);
    updates.name = name;
  }
  if (body.description !== undefined) updates.description = body.description;
  const localities = parseLocalities(body.localities);
  if (localities) updates.localities = localities;

  const { data, error } = await auth.session.supabase
    .from("zones")
    .update(updates)
    .eq("id", params.id)
    .eq("organization_id", auth.session.orgId)
    .select("*")
    .single();
  if (error) return jsonError(error.message, 500);
  return NextResponse.json({ zone: data });
}
