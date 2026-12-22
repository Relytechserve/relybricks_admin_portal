import { NextResponse } from "next/server";
import { requireFieldSession, requireOpsSession } from "@/lib/require-field-session";
import { jsonError, readJson } from "@/lib/field/http";
import { loadFieldZones } from "@/lib/field/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;

  try {
    return NextResponse.json({ zones: await loadFieldZones(auth.session) });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Could not load zones.", 500);
  }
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
